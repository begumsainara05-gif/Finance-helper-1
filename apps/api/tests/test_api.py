import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

@pytest.fixture(autouse=True)
def development_preview_mode(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")

def row(identifier, source, amount=100, invoice_date="2026-11-01"):
    return {"id":identifier,"supplier_gstin":"18ABCDE1234F1Z5","invoice_number":"INV-1","invoice_date":invoice_date,"taxable_value":amount,"tax_amount":18,"source":source}

def test_health():
    response=client.get("/api/v1/health")
    assert response.status_code==200 and response.json()["status"]=="ok"

def test_preview_classifies_difference():
    response=client.post("/api/v1/reconciliation/preview",json={"gstr2b":[row("g1","gstr2b")],"purchase":[row("p1","purchase",101)]})
    assert response.status_code==200 and response.json()["results"][0]["category"]=="partial_match"

def test_rejects_unknown_fields():
    item=row("g1","gstr2b"); item["organization_id"]="untrusted"
    response=client.post("/api/v1/reconciliation/preview",json={"gstr2b":[item],"purchase":[]})
    assert response.status_code==422

def test_rejects_invalid_iso_date():
    response=client.post("/api/v1/reconciliation/preview",json={"gstr2b":[row("g1","gstr2b",invoice_date="2026-02-31")],"purchase":[]})
    assert response.status_code==422

def test_rejects_wrong_source_collection():
    response=client.post("/api/v1/reconciliation/preview",json={"gstr2b":[row("g1","purchase")],"purchase":[]})
    assert response.status_code==422


def test_public_preview_is_disabled_outside_development(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    response = client.post("/api/v1/reconciliation/preview", json={"gstr2b": [], "purchase": []})
    assert response.status_code == 404


def test_csv_export_cell_formula_injection_is_neutralized():
    from app.workspace import _safe_csv_cell

    for dangerous in ("=1+1", "+SUM(A1:A2)", "-1+2", "@SUM(A1:A2)", "  =1+1"):
        assert _safe_csv_cell(dangerous).startswith("'")
    assert _safe_csv_cell("ordinary invoice") == "ordinary invoice"
