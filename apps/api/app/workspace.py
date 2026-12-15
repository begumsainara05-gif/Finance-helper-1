import csv
import hashlib
import io
import json
import re
from dataclasses import dataclass
from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from .db import get_db
from .models import AuditEvent, Client, ExceptionCase, ImportJob, MatchResult, Membership, Organization, ReconciliationRun, SourceRecord, User
from .reconciliation import Invoice, reconcile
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

class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=160)
    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value: raise ValueError("Workspace name cannot be blank.")
        return value

class ClientCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(min_length=1, max_length=200)
    gstin: str | None = Field(default=None, min_length=15, max_length=15)
    @field_validator("display_name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value: raise ValueError("Client name cannot be blank.")
        return value
    @field_validator("gstin")
    @classmethod
    def validate_gstin_shape(cls, value: str | None) -> str | None:
        if value is None: return None
        value = value.strip().upper()
        if not re.fullmatch(r"[0-9A-Z]{15}", value): raise ValueError("GSTIN-shaped identifier must contain 15 alphanumeric characters.")
        return value

class ClientStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str = Field(pattern="^(active|review|onboarding|archived)$")

class InvoiceRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=80)
    supplier_gstin: str = Field(min_length=15, max_length=15)
    invoice_number: str = Field(min_length=1, max_length=100)
    invoice_date: str = Field(min_length=10, max_length=10)
    taxable_value: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    tax_amount: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    @field_validator("supplier_gstin")
    @classmethod
    def gstin_shape(cls, value: str) -> str:
        value=value.strip().upper()
        if not re.fullmatch(r"[0-9A-Z]{15}",value): raise ValueError("supplier_gstin must be a 15-character alphanumeric identifier")
        return value
    @field_validator("invoice_date")
    @classmethod
    def valid_date(cls,value: str) -> str:
        try: date.fromisoformat(value)
        except ValueError as exc: raise ValueError("invoice_date must be a valid ISO date") from exc
        return value
    @field_validator("invoice_number")
    @classmethod
    def clean_invoice(cls,value: str) -> str:
        value=value.strip()
        if not value: raise ValueError("invoice_number cannot be blank")
        return value

class ImportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tax_period: str = Field(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")
    source_kind: Literal["gstr2b","purchase_register"]
    idempotency_key: str = Field(min_length=8,max_length=120)
    rows: list[InvoiceRow] = Field(min_length=1,max_length=10000)

class RunCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tax_period: str = Field(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")

class ExceptionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["open","in_review","resolved"]
    assigned_user_id: UUID | None = None

class MemberUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["owner","admin","reviewer","preparer","viewer"]
    status: Literal["active","suspended","revoked"]

@router.post("/workspaces",status_code=201)
def create_workspace(payload:WorkspaceCreate,claims:dict=Depends(get_claims),db:Session=Depends(get_db)):
    issuer=claims.get("iss")
    subject=claims.get("sub")
    if not isinstance(issuer,str) or not issuer or not isinstance(subject,str) or not subject:
        raise HTTPException(status_code=401,detail="Verified identity is missing required issuer or subject claims.")
    user=db.scalar(select(User).where(User.identity_issuer==issuer,User.identity_subject==subject))
    if user is None:
        verified_email=claims.get("email") if claims.get("email_verified") is True else None
        user=User(identity_issuer=issuer,identity_subject=subject,email=verified_email)
        db.add(user)
        db.flush()
    organization=Organization(name=payload.name)
    db.add(organization)
    db.flush()
    membership=Membership(organization_id=organization.id,user_id=user.id,role="owner",status="active")
    db.add(membership)
    if db.bind and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT set_config('app.organization_id', :org_id, true)"), {"org_id": str(organization.id)})
    db.add(AuditEvent(organization_id=organization.id,actor_user_id=user.id,action="workspace.created",resource_type="organization",resource_id=organization.id,event_metadata={"name":organization.name}))
    db.commit()
    return {"id":str(organization.id),"name":organization.name,"role":"owner"}

@router.get("/workspaces")
def list_workspaces(claims: dict = Depends(get_claims), db: Session = Depends(get_db)):
    rows = db.execute(select(Organization, Membership).join(Membership, Membership.organization_id == Organization.id).join(User, User.id == Membership.user_id).where(User.identity_issuer == claims.get("iss"), User.identity_subject == claims.get("sub"), Membership.status == "active").order_by(Organization.name)).all()
    return [{"id":str(org.id),"name":org.name,"role":membership.role} for org,membership in rows]

@router.get("/clients")
def list_clients(context: WorkspaceContext = Depends(get_workspace_context), db: Session = Depends(get_db)):
    rows = db.scalars(select(Client).where(Client.organization_id == context.organization_id).order_by(Client.created_at.desc())).all()
    return [{"id":str(x.id),"display_name":x.display_name,"gstin":x.gstin,"status":x.status,"created_at":x.created_at.isoformat()} for x in rows]

@router.post("/clients",status_code=201)
def create_client(payload:ClientCreate,context:WorkspaceContext=Depends(require_roles("owner","admin")),db:Session=Depends(get_db)):
    client=Client(organization_id=context.organization_id,display_name=payload.display_name,gstin=payload.gstin,status="onboarding")
    db.add(client);db.flush()
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="client.created",resource_type="client",resource_id=client.id,event_metadata={"status":client.status}))
    db.commit()
    return {"id":str(client.id),"display_name":client.display_name,"gstin":client.gstin,"status":client.status,"created_at":client.created_at.isoformat()}

@router.patch("/clients/{client_id}")
def update_client_status(client_id:UUID,payload:ClientStatusUpdate,context:WorkspaceContext=Depends(require_roles("owner","admin","reviewer")),db:Session=Depends(get_db)):
    client=db.scalar(select(Client).where(Client.id==client_id,Client.organization_id==context.organization_id))
    if client is None: raise HTTPException(status_code=404,detail="Client not found.")
    client.status=payload.status
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="client.status_changed",resource_type="client",resource_id=client.id,event_metadata={"status":payload.status}))
    db.commit()
    return {"id":str(client.id),"display_name":client.display_name,"gstin":client.gstin,"status":client.status,"created_at":client.created_at.isoformat()}

@router.post("/clients/{client_id}/imports",status_code=201)
def create_import(client_id:UUID,payload:ImportCreate,context:WorkspaceContext=Depends(require_roles("owner","admin","reviewer","preparer")),db:Session=Depends(get_db)):
    client=db.scalar(select(Client).where(Client.id==client_id,Client.organization_id==context.organization_id))
    if client is None: raise HTTPException(status_code=404,detail="Client not found.")
    request_fingerprint=hashlib.sha256(json.dumps({"client_id":str(client_id),"period":payload.tax_period,"source_kind":payload.source_kind,"rows":[row.model_dump() for row in payload.rows]},sort_keys=True,separators=(",",":")).encode()).hexdigest()
    existing=db.scalar(select(ImportJob).where(ImportJob.organization_id==context.organization_id,ImportJob.idempotency_key==payload.idempotency_key))
    if existing:
        if existing.client_id!=client_id or existing.tax_period!=payload.tax_period or existing.source_kind!=payload.source_kind or existing.request_fingerprint!=request_fingerprint:
            raise HTTPException(status_code=409,detail="Idempotency key was already used for a different import payload.")
        return {"id":str(existing.id),"status":existing.status,"replayed":True}
    job=ImportJob(organization_id=context.organization_id,client_id=client_id,tax_period=payload.tax_period,source_kind=payload.source_kind,status="committed",idempotency_key=payload.idempotency_key,request_fingerprint=request_fingerprint)
    db.add(job);db.flush()
    source="gstr2b" if payload.source_kind=="gstr2b" else "purchase"
    for index,row in enumerate(payload.rows, start=1):
        normalized=row.model_dump()
        db.add(SourceRecord(organization_id=context.organization_id,client_id=client_id,import_job_id=job.id,source_row_number=index,raw_values=normalized,normalized_values={**normalized,"source":source}))
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="import.committed",resource_type="import_job",resource_id=job.id,event_metadata={"period":payload.tax_period,"source_kind":payload.source_kind,"row_count":len(payload.rows)}))
    db.commit()
    return {"id":str(job.id),"status":job.status,"row_count":len(payload.rows),"replayed":False}

@router.get("/clients/{client_id}/imports")
def list_imports(client_id:UUID,tax_period:str,context:WorkspaceContext=Depends(get_workspace_context),db:Session=Depends(get_db)):
    client=db.scalar(select(Client.id).where(Client.id==client_id,Client.organization_id==context.organization_id))
    if client is None: raise HTTPException(status_code=404,detail="Client not found.")
    if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])",tax_period): raise HTTPException(status_code=422,detail="tax_period must use YYYY-MM.")
    row_count=select(func.count(SourceRecord.id)).where(SourceRecord.import_job_id==ImportJob.id).scalar_subquery()
    rows=db.execute(select(ImportJob,row_count).where(ImportJob.organization_id==context.organization_id,ImportJob.client_id==client_id,ImportJob.tax_period==tax_period).order_by(ImportJob.created_at.desc())).all()
    return [{"id":str(job.id),"source_kind":job.source_kind,"status":job.status,"row_count":count,"created_at":job.created_at.isoformat()} for job,count in rows]

@router.post("/clients/{client_id}/reconciliation-runs",status_code=201)
def create_run(client_id:UUID,payload:RunCreate,context:WorkspaceContext=Depends(require_roles("owner","admin","reviewer","preparer")),db:Session=Depends(get_db)):
    client=db.scalar(select(Client.id).where(Client.id==client_id,Client.organization_id==context.organization_id))
    if client is None: raise HTTPException(status_code=404,detail="Client not found.")
    jobs=db.scalars(select(ImportJob).where(ImportJob.organization_id==context.organization_id,ImportJob.client_id==client_id,ImportJob.tax_period==payload.tax_period,ImportJob.status=="committed").order_by(ImportJob.created_at.desc())).all()
    latest={}
    for job in jobs:
        latest.setdefault(job.source_kind,job)
    if "gstr2b" not in latest or "purchase_register" not in latest:
        raise HTTPException(status_code=409,detail="A committed GSTR-2B import and purchase-register import are both required.")
    def load(job):
        rows=db.scalars(select(SourceRecord).where(SourceRecord.import_job_id==job.id,SourceRecord.organization_id==context.organization_id,SourceRecord.client_id==client_id).order_by(SourceRecord.source_row_number)).all()
        return [Invoice.from_input(x.normalized_values) for x in rows]
    gstr=load(latest["gstr2b"]); purchase=load(latest["purchase_register"])
    results=reconcile(gstr,purchase)
    fingerprint=hashlib.sha256(json.dumps({"gstr":[x.__dict__ for x in gstr],"purchase":[x.__dict__ for x in purchase]},sort_keys=True,separators=(",",":")).encode()).hexdigest()
    run=ReconciliationRun(organization_id=context.organization_id,client_id=client_id,tax_period=payload.tax_period,rules_version="deterministic-v0.1",input_fingerprint=fingerprint,status="completed")
    db.add(run);db.flush()
    created_exceptions=0
    for result in results:
        detail=result.to_dict()
        match=MatchResult(organization_id=context.organization_id,run_id=run.id,category=result.category,rule_id="invoice-key-v1",explanation=detail)
        db.add(match);db.flush()
        if result.category!="exact_match":
            db.add(ExceptionCase(organization_id=context.organization_id,run_id=run.id,match_result_id=match.id,status="open"))
            created_exceptions+=1
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="reconciliation.completed",resource_type="reconciliation_run",resource_id=run.id,event_metadata={"period":payload.tax_period,"result_count":len(results),"exception_count":created_exceptions,"rules_version":run.rules_version}))
    db.commit()
    return {"id":str(run.id),"status":run.status,"tax_period":run.tax_period,"rules_version":run.rules_version,"result_count":len(results),"exception_count":created_exceptions,"input_fingerprint":fingerprint}

@router.get("/clients/{client_id}/reconciliation-runs")
def list_runs(client_id:UUID,tax_period:str|None=None,context:WorkspaceContext=Depends(get_workspace_context),db:Session=Depends(get_db)):
    query=select(ReconciliationRun).where(ReconciliationRun.organization_id==context.organization_id,ReconciliationRun.client_id==client_id)
    if tax_period:
        if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])",tax_period): raise HTTPException(status_code=422,detail="tax_period must use YYYY-MM.")
        query=query.where(ReconciliationRun.tax_period==tax_period)
    rows=db.scalars(query.order_by(ReconciliationRun.created_at.desc()).limit(100)).all()
    if not db.scalar(select(Client.id).where(Client.id==client_id,Client.organization_id==context.organization_id)): raise HTTPException(status_code=404,detail="Client not found.")
    return [{"id":str(x.id),"tax_period":x.tax_period,"status":x.status,"rules_version":x.rules_version,"created_at":x.created_at.isoformat()} for x in rows]

@router.get("/exceptions")
def list_exceptions(status:Literal["open","in_review","resolved"]|None=None,context:WorkspaceContext=Depends(get_workspace_context),db:Session=Depends(get_db)):
    query=select(ExceptionCase,MatchResult,ReconciliationRun,Client,User.email).join(MatchResult,MatchResult.id==ExceptionCase.match_result_id).join(ReconciliationRun,ReconciliationRun.id==ExceptionCase.run_id).join(Client,Client.id==ReconciliationRun.client_id).outerjoin(User,User.id==ExceptionCase.assigned_user_id).where(ExceptionCase.organization_id==context.organization_id)
    if status: query=query.where(ExceptionCase.status==status)
    rows=db.execute(query.order_by(ExceptionCase.created_at.desc()).limit(250)).all()
    return [{"id":str(case.id),"client_id":str(client.id),"client_name":client.display_name,"run_id":str(run.id),"period":run.tax_period,"category":match.category,"explanation":match.explanation,"status":case.status,"assigned_user_id":str(case.assigned_user_id) if case.assigned_user_id else None,"assigned_user_email":assignee_email,"created_at":case.created_at.isoformat()} for case,match,run,client,assignee_email in rows]

@router.patch("/exceptions/{exception_id}")
def update_exception(exception_id:UUID,payload:ExceptionUpdate,context:WorkspaceContext=Depends(require_roles("owner","admin","reviewer","preparer")),db:Session=Depends(get_db)):
    case=db.scalar(select(ExceptionCase).where(ExceptionCase.id==exception_id,ExceptionCase.organization_id==context.organization_id))
    if case is None: raise HTTPException(status_code=404,detail="Exception not found.")
    case.status=payload.status
    if "assigned_user_id" in payload.model_fields_set:
        if payload.assigned_user_id is not None:
            member=db.scalar(select(Membership).where(Membership.organization_id==context.organization_id,Membership.user_id==payload.assigned_user_id,Membership.status=="active"))
            if member is None: raise HTTPException(status_code=422,detail="Assignee must be an active member of this workspace.")
        case.assigned_user_id=payload.assigned_user_id
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="exception.updated",resource_type="exception_case",resource_id=case.id,event_metadata={"status":case.status,"assigned_user_id":str(case.assigned_user_id) if case.assigned_user_id else None}))
    db.commit()
    return {"id":str(case.id),"status":case.status,"assigned_user_id":str(case.assigned_user_id) if case.assigned_user_id else None}


@router.get("/reconciliation-runs/{run_id}/results")
def get_run_results(run_id:UUID,context:WorkspaceContext=Depends(get_workspace_context),db:Session=Depends(get_db)):
    run=db.scalar(select(ReconciliationRun).where(ReconciliationRun.id==run_id,ReconciliationRun.organization_id==context.organization_id))
    if run is None: raise HTTPException(status_code=404,detail="Reconciliation run not found.")
    rows=db.scalars(select(MatchResult).where(MatchResult.run_id==run.id,MatchResult.organization_id==context.organization_id).order_by(MatchResult.created_at)).all()
    return {"run_id":str(run.id),"tax_period":run.tax_period,"rules_version":run.rules_version,"results":[x.explanation for x in rows]}

def _safe_csv_cell(value):
    text_value="" if value is None else str(value)
    if text_value.lstrip(" \t\r\n").startswith(("=","+","-","@")):
        return "'" + text_value
    return text_value

@router.get("/reconciliation-runs/{run_id}/export.csv")
def export_run_csv(run_id:UUID,context:WorkspaceContext=Depends(get_workspace_context),db:Session=Depends(get_db)):
    run=db.scalar(select(ReconciliationRun).where(ReconciliationRun.id==run_id,ReconciliationRun.organization_id==context.organization_id))
    if run is None: raise HTTPException(status_code=404,detail="Reconciliation run not found.")
    rows=db.scalars(select(MatchResult).where(MatchResult.run_id==run.id,MatchResult.organization_id==context.organization_id).order_by(MatchResult.created_at)).all()
    output=io.StringIO(newline="")
    writer=csv.writer(output)
    writer.writerow(["Category","Supplier GSTIN","Invoice number","GSTR-2B taxable value","Purchase taxable value","Differences","Explanation"])
    for item in rows:
        detail=item.explanation
        left=detail.get("gstr2b") or {}
        right=detail.get("purchase") or {}
        writer.writerow([_safe_csv_cell(item.category),_safe_csv_cell(left.get("supplier_gstin") or right.get("supplier_gstin")),_safe_csv_cell(left.get("invoice_number") or right.get("invoice_number")),_safe_csv_cell(left.get("taxable_value")),_safe_csv_cell(right.get("taxable_value")),_safe_csv_cell("; ".join(detail.get("differences",[]))),_safe_csv_cell(detail.get("explanation"))])
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="reconciliation.exported",resource_type="reconciliation_run",resource_id=run.id,event_metadata={"row_count":len(rows),"format":"csv"}))
    db.commit()
    filename=f"finance-helper-{run.tax_period}-{run.id}.csv"
    return Response(content="\ufeff"+output.getvalue(),media_type="text/csv; charset=utf-8",headers={"Content-Disposition":f'attachment; filename="{filename}"',"Cache-Control":"no-store"})


@router.get("/team")
def list_team(context:WorkspaceContext=Depends(require_roles("owner","admin","reviewer","preparer")),db:Session=Depends(get_db)):
    rows=db.execute(select(User,Membership).join(Membership,Membership.user_id==User.id).where(Membership.organization_id==context.organization_id).order_by(User.email,User.id)).all()
    return [{"user_id":str(user.id),"email":user.email,"role":membership.role,"status":membership.status,"is_current_user":user.id==context.user_id} for user,membership in rows]

@router.patch("/team/{user_id}")
def update_team_member(user_id:UUID,payload:MemberUpdate,context:WorkspaceContext=Depends(require_roles("owner","admin")),db:Session=Depends(get_db)):
    membership=db.scalar(select(Membership).where(Membership.organization_id==context.organization_id,Membership.user_id==user_id))
    if membership is None: raise HTTPException(status_code=404,detail="Workspace member not found.")
    if user_id==context.user_id: raise HTTPException(status_code=409,detail="You cannot change your own workspace role or membership status.")
    if context.role!="owner" and (membership.role in {"owner","admin"} or payload.role in {"owner","admin"}):
        raise HTTPException(status_code=403,detail="Only an owner can change owner or admin access.")
    if membership.role=="owner" and (payload.role!="owner" or payload.status!="active"):
        owner_count=len(db.scalars(select(Membership.user_id).where(Membership.organization_id==context.organization_id,Membership.role=="owner",Membership.status=="active")).all())
        if owner_count<=1: raise HTTPException(status_code=409,detail="The last active owner cannot be demoted or suspended.")
    membership.role=payload.role
    membership.status=payload.status
    db.add(AuditEvent(organization_id=context.organization_id,actor_user_id=context.user_id,action="team.member_updated",resource_type="membership",resource_id=user_id,event_metadata={"role":payload.role,"status":payload.status}))
    db.commit()
    return {"user_id":str(user_id),"role":membership.role,"status":membership.status}

@router.get("/audit-events")
def list_audit_events(limit:int=100,context:WorkspaceContext=Depends(require_roles("owner","admin")),db:Session=Depends(get_db)):
    if limit<1 or limit>200: raise HTTPException(status_code=422,detail="limit must be between 1 and 200.")
    rows=db.scalars(select(AuditEvent).where(AuditEvent.organization_id==context.organization_id).order_by(AuditEvent.created_at.desc()).limit(limit)).all()
    return [{"id":str(x.id),"actor_user_id":str(x.actor_user_id) if x.actor_user_id else None,"action":x.action,"resource_type":x.resource_type,"resource_id":str(x.resource_id) if x.resource_id else None,"metadata":x.event_metadata,"created_at":x.created_at.isoformat()} for x in rows]
