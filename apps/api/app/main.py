from datetime import date
import os
import re
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .reconciliation import Invoice, reconcile
from .workspace import router as workspace_router

app = FastAPI(title="Finance Helper API", version="0.1.0", docs_url="/api/docs")
app.include_router(workspace_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Organization-ID"],
)

class InvoiceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=80)
    supplier_gstin: str = Field(min_length=15, max_length=15)
    invoice_number: str = Field(min_length=1, max_length=100)
    invoice_date: str = Field(min_length=10, max_length=10)
    taxable_value: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    tax_amount: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    source: Literal["gstr2b", "purchase"]

    @field_validator("supplier_gstin")
    @classmethod
    def validate_gstin_shape(cls, value: str) -> str:
        normalized = value.strip().upper()
        if not re.fullmatch(r"[0-9A-Z]{15}", normalized):
            raise ValueError("supplier_gstin must be a 15-character alphanumeric identifier")
        return normalized

    @field_validator("invoice_date")
    @classmethod
    def validate_invoice_date(cls, value: str) -> str:
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("invoice_date must be a valid ISO date (YYYY-MM-DD)") from exc
        return value

class PreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    gstr2b: list[InvoiceInput] = Field(max_length=10000)
    purchase: list[InvoiceInput] = Field(max_length=10000)

    @model_validator(mode="after")
    def validate_source_sides(self):
        if any(row.source != "gstr2b" for row in self.gstr2b):
            raise ValueError("gstr2b entries must use source='gstr2b'")
        if any(row.source != "purchase" for row in self.purchase):
            raise ValueError("purchase entries must use source='purchase'")
        return self

@app.get("/api/v1/health")
def health():
    return {"status": "ok", "service": "finance-helper-api", "mode": "workspace-api"}

@app.post("/api/v1/reconciliation/preview")
def preview(payload: PreviewRequest):
    if os.getenv("APP_ENV", "production").strip().lower() != "development":
        raise HTTPException(status_code=404, detail="Stateless preview is disabled outside development.")
    left = [Invoice.from_input(x.model_dump()) for x in payload.gstr2b]
    right = [Invoice.from_input(x.model_dump()) for x in payload.purchase]
    return {"rules_version": "demo-v0.1", "results": [r.to_dict() for r in reconcile(left, right)]}
