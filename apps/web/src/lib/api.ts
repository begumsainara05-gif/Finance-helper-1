import type { Invoice, MatchCategory, MatchResult } from "../domain/reconcile";

type ApiInvoice = {
  id: string;
  supplier_gstin: string;
  invoice_number: string;
  invoice_date: string;
  taxable_value: number;
  tax_amount: number;
  source: "gstr2b" | "purchase";
};
type ApiMatch = {
  key: string;
  category: MatchCategory;
  gstr2b: ApiInvoice | null;
  purchase: ApiInvoice | null;
  differences: string[];
  explanation: string;
};
type ApiResponse = { rules_version: string; results: ApiMatch[] };

const toInvoice = (row: ApiInvoice | null): Invoice | undefined => row ? ({
  id: row.id,
  supplierGstin: row.supplier_gstin,
  invoiceNumber: row.invoice_number,
  invoiceDate: row.invoice_date,
  taxableValue: row.taxable_value,
  taxAmount: row.tax_amount,
  source: row.source
}) : undefined;

/** Returns null when no API base URL is configured; throws on server errors. */
export async function previewOnServer(gstr2b: Invoice[], purchase: Invoice[]): Promise<MatchResult[] | null> {
  const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
  if (!base) return null;
  const response = await fetch(base + "/reconciliation/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      gstr2b: gstr2b.map(row => ({ id: row.id, supplier_gstin: row.supplierGstin, invoice_number: row.invoiceNumber, invoice_date: row.invoiceDate, taxable_value: row.taxableValue, tax_amount: row.taxAmount, source: "gstr2b" })),
      purchase: purchase.map(row => ({ id: row.id, supplier_gstin: row.supplierGstin, invoice_number: row.invoiceNumber, invoice_date: row.invoiceDate, taxable_value: row.taxableValue, tax_amount: row.taxAmount, source: "purchase" }))
    })
  });
  if (!response.ok) throw new Error("Preview API returned HTTP " + response.status);
  const data = await response.json() as ApiResponse;
  if (!Array.isArray(data.results)) throw new Error("Preview API returned an invalid response.");
  return data.results.map(row => ({
    id: row.key,
    category: row.category,
    gstr2b: toInvoice(row.gstr2b),
    purchase: toInvoice(row.purchase),
    differences: row.differences,
    explanation: row.explanation
  }));
}
