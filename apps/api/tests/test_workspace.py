import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app
from app.models import AuditEvent, Membership, Organization, User
from app.security import get_claims

@pytest.fixture
def workspace():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    org_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(engine) as db:
        db.add(Organization(id=org_id, name="Synthetic Practice"))
        db.add(User(id=user_id, identity_issuer="https://identity.example.test", identity_subject="synthetic-user", email="user@example.test"))
        db.add(Membership(organization_id=org_id, user_id=user_id, role="owner", status="active"))
        db.commit()

    def override_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_claims] = lambda: {"iss": "https://identity.example.test", "sub": "synthetic-user"}
    with TestClient(app) as client:
        yield client, org_id, engine
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()

def test_create_and_list_clients_are_tenant_scoped(workspace):
    client, org_id, engine = workspace
    headers = {"X-Organization-ID": str(org_id)}
    created = client.post("/api/v1/clients", headers=headers, json={"display_name": "Synthetic Books", "gstin": "18ABCDE1234F1Z5"})
    assert created.status_code == 201
    assert created.json()["display_name"] == "Synthetic Books"
    listed = client.get("/api/v1/clients", headers=headers)
    assert listed.status_code == 200
    assert [x["display_name"] for x in listed.json()] == ["Synthetic Books"]
    with Session(engine) as db:
        assert len(db.scalars(select(AuditEvent)).all()) == 1

def test_unknown_organization_is_denied(workspace):
    client, _, _ = workspace
    response = client.get("/api/v1/clients", headers={"X-Organization-ID": str(uuid.uuid4())})
    assert response.status_code == 403

def test_viewer_cannot_create_clients(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        membership = db.scalar(select(Membership).where(Membership.organization_id == org_id))
        membership.role = "viewer"
        db.commit()
    response = client.post("/api/v1/clients", headers={"X-Organization-ID": str(org_id)}, json={"display_name": "Blocked Client"})
    assert response.status_code == 403

def test_invalid_organization_header_is_rejected(workspace):
    client, _, _ = workspace
    response = client.get("/api/v1/clients", headers={"X-Organization-ID": "not-a-uuid"})
    assert response.status_code == 400
