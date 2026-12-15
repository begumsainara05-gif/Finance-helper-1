import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app
from app.models import AuditEvent, Client, Membership, Organization, User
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
    archived = client.patch(f"/api/v1/clients/{created.json()['id']}", headers=headers, json={"status":"archived"})
    assert archived.status_code == 200 and archived.json()["status"] == "archived"
    with Session(engine) as db:
        assert len(db.scalars(select(AuditEvent)).all()) == 2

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


def _invoice(invoice_id, invoice_number, source_value=100.0):
    return {"id": invoice_id, "supplier_gstin": "18ABCDE1234F1Z5", "invoice_number": invoice_number, "invoice_date": "2026-11-15", "taxable_value": source_value, "tax_amount": 18.0}

def test_imports_are_idempotent_and_runs_persist_exceptions(workspace):
    client, org_id, engine = workspace
    headers = {"X-Organization-ID": str(org_id)}
    created = client.post("/api/v1/clients", headers=headers, json={"display_name": "Synthetic Reconcile"})
    assert created.status_code == 201
    client_id = created.json()["id"]
    gstr_payload = {"tax_period": "2026-11", "source_kind": "gstr2b", "idempotency_key": "synthetic-gstr-0001", "rows": [_invoice("g1", "INV-1"), _invoice("g2", "INV-2")]}
    purchase_payload = {"tax_period": "2026-11", "source_kind": "purchase_register", "idempotency_key": "synthetic-purchase-0001", "rows": [_invoice("p1", "INV-1"), _invoice("p2", "INV-3")]}
    first = client.post(f"/api/v1/clients/{client_id}/imports", headers=headers, json=gstr_payload)
    replay = client.post(f"/api/v1/clients/{client_id}/imports", headers=headers, json=gstr_payload)
    second = client.post(f"/api/v1/clients/{client_id}/imports", headers=headers, json=purchase_payload)
    assert first.status_code == 201 and first.json()["replayed"] is False
    assert replay.status_code == 201 and replay.json()["replayed"] is True
    assert first.json()["id"] == replay.json()["id"]
    assert second.status_code == 201
    run = client.post(f"/api/v1/clients/{client_id}/reconciliation-runs", headers=headers, json={"tax_period": "2026-11"})
    assert run.status_code == 201
    assert run.json()["result_count"] == 3
    assert run.json()["exception_count"] == 2
    exceptions = client.get("/api/v1/exceptions", headers=headers)
    assert exceptions.status_code == 200
    assert len(exceptions.json()) == 2
    exception_id = exceptions.json()[0]["id"]
    with Session(engine) as db:
        member_id = db.scalar(select(User.id))
    assigned = client.patch(f"/api/v1/exceptions/{exception_id}", headers=headers, json={"status": "open", "assigned_user_id": str(member_id)})
    assert assigned.status_code == 200 and assigned.json()["assigned_user_id"] == str(member_id)
    listed_exceptions = client.get("/api/v1/exceptions", headers=headers)
    assert listed_exceptions.status_code == 200
    assert listed_exceptions.json()[0]["assigned_user_email"] == "user@example.test"
    updated = client.patch(f"/api/v1/exceptions/{exception_id}", headers=headers, json={"status": "in_review"})
    assert updated.status_code == 200
    assert updated.json()["status"] == "in_review"
    assert updated.json()["assigned_user_id"] == str(member_id)
    invalid_assignee = client.patch(f"/api/v1/exceptions/{exception_id}", headers=headers, json={"status": "in_review", "assigned_user_id": str(uuid.uuid4())})
    assert invalid_assignee.status_code == 422
    results = client.get(f"/api/v1/reconciliation-runs/{run.json()['id']}/results", headers=headers)
    assert results.status_code == 200 and len(results.json()["results"]) == 3
    exported = client.get(f"/api/v1/reconciliation-runs/{run.json()['id']}/export.csv", headers=headers)
    assert exported.status_code == 200 and "text/csv" in exported.headers["content-type"]
    assert "Category,Supplier GSTIN" in exported.text
    runs = client.get(f"/api/v1/clients/{client_id}/reconciliation-runs?tax_period=2026-11", headers=headers)
    assert runs.status_code == 200 and len(runs.json()) == 1

def test_import_rejects_idempotency_key_reuse_for_other_payload(workspace):
    client, org_id, _ = workspace
    headers = {"X-Organization-ID": str(org_id)}
    created = client.post("/api/v1/clients", headers=headers, json={"display_name": "Synthetic Idempotency"})
    client_id = created.json()["id"]
    payload = {"tax_period": "2026-11", "source_kind": "gstr2b", "idempotency_key": "synthetic-key-0001", "rows": [_invoice("g1", "INV-1")]}
    assert client.post(f"/api/v1/clients/{client_id}/imports", headers=headers, json=payload).status_code == 201
    changed = {**payload, "rows": [_invoice("g1", "INV-CHANGED")] }
    assert client.post(f"/api/v1/clients/{client_id}/imports", headers=headers, json=changed).status_code == 409

def test_import_cannot_access_another_tenant_client(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        other_org = Organization(name="Other Synthetic Practice")
        db.add(other_org)
        db.flush()
        other_client = Client(organization_id=other_org.id, display_name="Private Other Tenant", gstin=None, status="active")
        db.add(other_client)
        db.commit()
        other_client_id = other_client.id
    response = client.get(f"/api/v1/clients/{other_client_id}/imports?tax_period=2026-11", headers={"X-Organization-ID": str(org_id)})
    assert response.status_code == 404


def test_invalid_organization_header_is_rejected(workspace):
    client, _, _ = workspace
    response = client.get("/api/v1/clients", headers={"X-Organization-ID": "not-a-uuid"})
    assert response.status_code == 400


def test_team_management_is_role_checked_and_audited(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        member = User(identity_issuer="https://identity.example.test", identity_subject="second-user", email="second@example.test")
        db.add(member)
        db.flush()
        db.add(Membership(organization_id=org_id, user_id=member.id, role="viewer", status="active"))
        member_id = member.id
        owner_id = db.scalar(select(User.id).where(User.identity_subject=="synthetic-user"))
        db.commit()
    headers = {"X-Organization-ID": str(org_id)}
    listed = client.get("/api/v1/team", headers=headers)
    assert listed.status_code == 200 and len(listed.json()) == 2
    updated = client.patch(f"/api/v1/team/{member_id}", headers=headers, json={"role":"reviewer","status":"active"})
    assert updated.status_code == 200 and updated.json()["role"] == "reviewer"
    own_change = client.patch(f"/api/v1/team/{owner_id}", headers=headers, json={"role":"viewer","status":"active"})
    assert own_change.status_code == 409
    audit = client.get("/api/v1/audit-events?limit=20", headers=headers)
    assert audit.status_code == 200
    assert any(x["action"]=="team.member_updated" for x in audit.json())

def test_admin_cannot_grant_admin_or_owner_access(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        admin = db.scalar(select(Membership).where(Membership.organization_id==org_id))
        admin.role = "admin"
        member = User(identity_issuer="https://identity.example.test", identity_subject="third-user", email="third@example.test")
        db.add(member)
        db.flush()
        db.add(Membership(organization_id=org_id,user_id=member.id,role="viewer",status="active"))
        member_id = member.id
        db.commit()
    response = client.patch(f"/api/v1/team/{member_id}", headers={"X-Organization-ID":str(org_id)}, json={"role":"owner","status":"active"})
    assert response.status_code == 403


def test_cors_allows_authenticated_workspace_patch_requests(workspace):
    client, _, _ = workspace
    response = client.options(
        "/api/v1/clients/00000000-0000-0000-0000-000000000000",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "authorization,content-type,x-organization-id",
        },
    )
    assert response.status_code == 200
    assert "PATCH" in response.headers["access-control-allow-methods"]
    assert "authorization" in response.headers["access-control-allow-headers"].lower()
    assert "x-organization-id" in response.headers["access-control-allow-headers"].lower()


def test_new_verified_identity_can_create_first_owner_workspace(workspace):
    client, _, engine = workspace
    app.dependency_overrides[get_claims] = lambda: {
        "iss": "https://identity.example.test",
        "sub": "first-time-owner",
        "email": "owner@example.test",
        "email_verified": True,
    }
    created = client.post("/api/v1/workspaces", json={"name": "New Synthetic Practice"})
    assert created.status_code == 201
    assert created.json()["role"] == "owner"
    listed = client.get("/api/v1/workspaces")
    assert listed.status_code == 200
    assert listed.json() == [created.json()]
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.identity_subject=="first-time-owner"))
        assert user is not None and user.email == "owner@example.test"


def test_preparer_can_list_team_for_exception_assignment(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        membership = db.scalar(select(Membership).where(Membership.organization_id == org_id))
        membership.role = "preparer"
        db.commit()
    response = client.get("/api/v1/team", headers={"X-Organization-ID": str(org_id)})
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["role"] == "preparer"


def test_viewer_cannot_list_team_or_update_exceptions(workspace):
    client, org_id, engine = workspace
    with Session(engine) as db:
        membership = db.scalar(select(Membership).where(Membership.organization_id == org_id))
        membership.role = "viewer"
        db.commit()
    headers = {"X-Organization-ID": str(org_id)}
    assert client.get("/api/v1/team", headers=headers).status_code == 403
    denied = client.patch(
        f"/api/v1/exceptions/{uuid.uuid4()}",
        headers=headers,
        json={"status": "in_review"},
    )
    assert denied.status_code == 403
