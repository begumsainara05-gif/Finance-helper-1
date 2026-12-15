from dataclasses import dataclass, asdict
from typing import Any
import re

@dataclass(frozen=True)
class Invoice:
    id: str
    supplier_gstin: str
    invoice_number: str
    invoice_date: str
    taxable_value: float
    tax_amount: float
    source: str
    @classmethod
    def from_input(cls, data: dict[str, Any]) -> "Invoice":
        return cls(**data)

@dataclass(frozen=True)
class Match:
    key: str
    category: str
    gstr2b: dict[str, Any] | None
    purchase: dict[str, Any] | None
    differences: list[str]
    explanation: str
    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

def invoice_key(row: Invoice) -> str:
    normalized = re.sub(r"[\s/-]", "", row.invoice_number).upper()
    return f"{row.supplier_gstin.strip().upper()}|{normalized}"

def reconcile(gstr2b: list[Invoice], purchase: list[Invoice]) -> list[Match]:
    left: dict[str, list[Invoice]] = {}
    right: dict[str, list[Invoice]] = {}
    for row in gstr2b: left.setdefault(invoice_key(row), []).append(row)
    for row in purchase: right.setdefault(invoice_key(row), []).append(row)
    results: list[Match] = []
    for key in sorted(set(left) | set(right)):
        a, b = left.get(key, []), right.get(key, [])
        if len(a) > 1 or len(b) > 1:
            results.append(Match(key,"duplicate_candidate",asdict(a[0]) if a else None,asdict(b[0]) if b else None,["Duplicate invoice key"],"Duplicate source rows require manual review; no automatic pairing was made."))
        elif not a:
            results.append(Match(key,"missing_in_gstr2b",None,asdict(b[0]),["No GSTR-2B record"],"Purchase-register row has no matching GSTR-2B row."))
        elif not b:
            results.append(Match(key,"missing_in_purchase",asdict(a[0]),None,["No purchase-register record"],"GSTR-2B row has no matching purchase-register row."))
        else:
            differences=[]
            if a[0].invoice_date != b[0].invoice_date: differences.append("Invoice date differs")
            if abs(a[0].taxable_value-b[0].taxable_value)>0.01: differences.append("Taxable value differs")
            if abs(a[0].tax_amount-b[0].tax_amount)>0.01: differences.append("Tax amount differs")
            results.append(Match(key,"partial_match" if differences else "exact_match",asdict(a[0]),asdict(b[0]),differences,"Supplier and invoice key match; differences require professional review." if differences else "Compared fields align within configured numeric tolerance."))
    return results
