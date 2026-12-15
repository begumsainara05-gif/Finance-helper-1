export type Invoice = {
  id: string;
  supplierGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number;
  taxAmount: number;
  source: "gstr2b" | "purchase";
};

export type MatchCategory =
  | "exact_match"
  | "partial_match"
  | "missing_in_purchase"
  | "missing_in_gstr2b"
  | "duplicate_candidate";

export type MatchResult = {
  id: string;
  category: MatchCategory;
  gstr2b?: Invoice;
  purchase?: Invoice;
  differences: string[];
  explanation: string;
};

const key = (row: Invoice) =>
  [row.supplierGstin.trim().toUpperCase(), row.invoiceNumber.trim().toUpperCase().replace(/[\s/-]/g, "")].join("|");

const close = (a: number, b: number, tolerance = 0.01) => Math.abs(a - b) <= tolerance;

/**
 * Conservative deterministic matcher. Duplicate keys are never paired automatically.
 * This engine is a workpaper aid, not an ITC eligibility or tax decision.
 */
export function reconcile(gstr2b: Invoice[], purchase: Invoice[]): MatchResult[] {
  const left = new Map<string, Invoice[]>();
  const right = new Map<string, Invoice[]>();
  for (const row of gstr2b) left.set(key(row), [...(left.get(key(row)) ?? []), row]);
  for (const row of purchase) right.set(key(row), [...(right.get(key(row)) ?? []), row]);
  const keys = [...new Set([...left.keys(), ...right.keys()])].sort();
  const results: MatchResult[] = [];
  for (const itemKey of keys) {
    const a = left.get(itemKey) ?? [];
    const b = right.get(itemKey) ?? [];
    if (a.length > 1 || b.length > 1) {
      results.push({ id: itemKey, category: "duplicate_candidate", gstr2b: a[0], purchase: b[0], differences: ["Duplicate invoice key"], explanation: "More than one source row shares this supplier and invoice key. Review manually; no automatic pairing was made." });
      continue;
    }
    if (!a.length) {
      results.push({ id: itemKey, category: "missing_in_gstr2b", purchase: b[0], differences: ["No GSTR-2B record"], explanation: "A purchase-register row has no matching GSTR-2B row." });
      continue;
    }
    if (!b.length) {
      results.push({ id: itemKey, category: "missing_in_purchase", gstr2b: a[0], differences: ["No purchase-register record"], explanation: "A GSTR-2B row has no matching purchase-register row." });
      continue;
    }
    const differences: string[] = [];
    if (a[0].invoiceDate !== b[0].invoiceDate) differences.push("Invoice date differs");
    if (!close(a[0].taxableValue, b[0].taxableValue)) differences.push("Taxable value differs");
    if (!close(a[0].taxAmount, b[0].taxAmount)) differences.push("Tax amount differs");
    results.push({
      id: itemKey,
      category: differences.length ? "partial_match" : "exact_match",
      gstr2b: a[0], purchase: b[0], differences,
      explanation: differences.length ? "Supplier and invoice number match, but one or more fields differ. Professional review is required." : "Supplier, invoice number, date and tax values match within the configured numeric tolerance."
    });
  }
  return results;
}

export function parseInvoiceCsv(text: string, source: Invoice["source"]): Invoice[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error("The CSV must include a header and at least one data row.");
  const headers = lines[0].split(",").map(v => v.trim().toLowerCase());
  const required = ["supplier_gstin", "invoice_number", "invoice_date", "taxable_value", "tax_amount"];
  const missing = required.filter(h => !headers.includes(h));
  if (missing.length) throw new Error("Missing required columns: " + missing.join(", "));
  const idx = (name: string) => headers.indexOf(name);
  return lines.slice(1).filter(Boolean).map((line, i) => {
    const cells = line.split(",").map(v => v.trim());
    const taxableValue = Number(cells[idx("taxable_value")]);
    const taxAmount = Number(cells[idx("tax_amount")]);
    if (!cells[idx("supplier_gstin")] || !cells[idx("invoice_number")] || !cells[idx("invoice_date")] || !Number.isFinite(taxableValue) || !Number.isFinite(taxAmount)) {
      throw new Error("Invalid or incomplete data on CSV row " + (i + 2) + ".");
    }
    return { id: source + "-" + (i + 1), supplierGstin: cells[idx("supplier_gstin")], invoiceNumber: cells[idx("invoice_number")], invoiceDate: cells[idx("invoice_date")], taxableValue, taxAmount, source };
  });
}