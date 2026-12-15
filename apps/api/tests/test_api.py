from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)
def row(identifier, source, amount=100):
    return {"id":identifier,"supplier_gstin":"18ABCDE1234F1Z5","invoice_number":"INV-1","invoice_date":"2026-11-01","taxable_value":amount,"tax_amount":18,"source":source}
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
