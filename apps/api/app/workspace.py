from dataclasses import dataclass
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .db import get_db
from .models import AuditEvent, Client, Membership, Organization, User
from .security import get_claims

router = APIRouter(prefix="/api/v1", tags=["workspace"])

@dataclass(frozen=True)
class WorkspaceContext:
    organization_id: UUID
    user_id: UUID
    role: str

def get_workspace_context(organization_id: str = Header(alias="X-Organization-ID"), claims: dict = Depends(get_claims), db: Session = Depends(get_db)) -> WorkspaceContext:
    try:
        org_uuid = UUID(organization_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="X-Organization-ID must be a UUID.") from exc
    user = db.scalar(select(User).where(User.identity_issuer == claims.get("iss"), User.identity_subject == claims.get("sub")))
    if user is None:
        raise HTTPException(status_code=403, detail="No active workspace membership.")
    membership = db.scalar(select(Membership).where(Membership.organization_id == org_uuid, Membership.user_id == user.id, Membership.status == "active"))
    if membership is None:
        raise HTTPException(status_code=403, detail="No active workspace membership.")
    if db.bind and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT set_config('app.organization_id', :org_id, true)"), {"org_id": str(org_uuid)})
    return WorkspaceContext(org_uuid, user.id, membership.role)

def require_roles(*allowed: str):
    def dependency(context: WorkspaceContext = Depends(get_workspace_context)) -> WorkspaceContext:
        if context.role not in allowed:
            raise HTTPException(status_code=403, detail="Your workspace role cannot perform this action.")
        return context
    return dependency

class ClientCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(min_length=1, max_length=200)
    gstin: str | None = Field(default=None, min_length=15, max_length=15)
    @field_validator("display_name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Client name cannot be blank.")
        return value
    @field_validator("gstin")
    @classmethod
    def validate_gstin_shape(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        if len(value) != 15 or not value.isalnum():
            raise ValueError("GSTIN-shaped identifier must contain 15 alphanumeric characters.")
        return value

class ClientStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str = Field(pattern="^(active|review|onboarding|archived)$")

@router.get("/workspaces")
def list_workspaces(claims: dict = Depends(get_claims), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Organization, Membership)
        .join(Membership, Membership.organization_id == Organization.id)
        .join(User, User.id == Membership.user_id)
        .where(User.identity_issuer == claims.get("iss"), User.identity_subject == claims.get("sub"), Membership.status == "active")
        .order_by(Organization.name)
    ).all()
    return [{"id": str(org.id), "name": org.name, "role": membership.role} for org, membership in rows]

@router.get("/clients")
def list_clients(context: WorkspaceContext = Depends(get_workspace_context), db: Session = Depends(get_db)):
    rows = db.scalars(select(Client).where(Client.organization_id == context.organization_id).order_by(Client.created_at.desc())).all()
    return [{"id": str(x.id), "display_name": x.display_name, "gstin": x.gstin, "status": x.status, "created_at": x.created_at.isoformat()} for x in rows]

@router.post("/clients", status_code=201)
def create_client(payload: ClientCreate, context: WorkspaceContext = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    client = Client(organization_id=context.organization_id, display_name=payload.display_name, gstin=payload.gstin, status="onboarding")
    db.add(client)
    db.flush()
    db.add(AuditEvent(organization_id=context.organization_id, actor_user_id=context.user_id, action="client.created", resource_type="client", resource_id=client.id, event_metadata={"status": client.status}))
    db.commit()
    return {"id": str(client.id), "display_name": client.display_name, "gstin": client.gstin, "status": client.status}

@router.patch("/clients/{client_id}")
def update_client_status(client_id: UUID, payload: ClientStatusUpdate, context: WorkspaceContext = Depends(require_roles("owner", "admin", "reviewer")), db: Session = Depends(get_db)):
    client = db.scalar(select(Client).where(Client.id == client_id, Client.organization_id == context.organization_id))
    if client is None:
        raise HTTPException(status_code=404, detail="Client not found.")
    client.status = payload.status
    db.add(AuditEvent(organization_id=context.organization_id, actor_user_id=context.user_id, action="client.status_changed", resource_type="client", resource_id=client.id, event_metadata={"status": payload.status}))
    db.commit()
    return {"id": str(client.id), "display_name": client.display_name, "gstin": client.gstin, "status": client.status}
