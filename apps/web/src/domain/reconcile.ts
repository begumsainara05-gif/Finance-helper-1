export type Invoice = {
  id: string;
  supplierGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number;
  taxAmount: number;
  source: "gstr2b" | "purchase";
};

export type MatchCategory = "exact_match" | "partial_match" | "missing_in_purchase" | "missing_in_gstr2b" | "duplicate_candidate";
export type MatchResult = {
  id: string;
  category: MatchCategory;
  gstr2b?: Invoice;
  purchase?: Invoice;
  differences: string[];
  explanation: string;
};

const key = (row: Invoice) => [row.supplierGstin.trim().toUpperCase(), row.invoiceNumber.trim().toUpperCase().replace(/[\s/-]/g, "")].join("|");
const close = (a: number, b: number, tolerance = 0.01) => Math.abs(a - b) <= tolerance;

/** Deterministic and conservative. Duplicate keys are never paired automatically. */
export function reconcile(gstr2b: Invoice[], purchase: Invoice[]): MatchResult[] {
  const left = new Map<string, Invoice[]>();
  const right = new Map<string, Invoice[]>();
  for (const row of gstr2b) left.set(key(row), [...(left.get(key(row)) ?? []), row]);
  for (const row of purchase) right.set(key(row), [...(right.get(key(row)) ?? []), row]);
  const results: MatchResult[] = [];
  for (const itemKey of [...new Set([...left.keys(), ...right.keys()])].sort()) {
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
    results.push({ id: itemKey, category: differences.length ? "partial_match" : "exact_match", gstr2b: a[0], purchase: b[0], differences, explanation: differences.length ? "Supplier and invoice number match, but one or more fields differ. Professional review is required." : "Supplier, invoice number, date and tax values match within the configured numeric tolerance." });
  }
  return results;
}

/** Small RFC-4180-style CSV reader with escaped quotes and embedded newlines. */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { quoted = false; closedQuote = true; }
      else field += ch;
      continue;
    }
    if (closedQuote && ch !== "," && ch !== "\n" && ch !== "\r" && ch !== " " && ch !== "\t") {
      throw new Error("Unexpected character after a quoted CSV value.");
    }
    if (ch === '"' && field.length === 0) { quoted = true; continue; }
    if (ch === ",") { row.push(field); field = ""; closedQuote = false; continue; }
    if (ch === "\n") { row.push(field); if (row.some(v => v.trim())) rows.push(row); row = []; field = ""; closedQuote = false; continue; }
    if (ch === "\r") continue;
    if (closedQuote) continue;
    field += ch;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted value.");
  if (field.length || row.length) { row.push(field); if (row.some(v => v.trim())) rows.push(row); }
  return rows;
}

export function parseInvoiceCsv(text: string, source: Invoice["source"]): Invoice[] {
  if (!text.trim()) throw new Error("The CSV file is empty.");
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new Error("The CSV must include a header and at least one data row.");
  const headers = rows[0].map(v => v.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error("The CSV contains duplicate column names.");
  const required = ["supplier_gstin", "invoice_number", "invoice_date", "taxable_value", "tax_amount"];
  const missing = required.filter(h => !headers.includes(h));
  if (missing.length) throw new Error("Missing required columns: " + missing.join(", "));
  const idx = (name: string) => headers.indexOf(name);
  return rows.slice(1).map((cells, i) => {
    if (cells.length !== headers.length) throw new Error("Unexpected number of columns on CSV row " + (i + 2) + ".");
    const gstin = cells[idx("supplier_gstin")].trim().toUpperCase();
    const invoiceNumber = cells[idx("invoice_number")].trim();
    const invoiceDate = cells[idx("invoice_date")].trim();
    const taxableRaw = cells[idx("taxable_value")].trim();
    const taxRaw = cells[idx("tax_amount")].trim();
    const taxableValue = Number(taxableRaw);
    const taxAmount = Number(taxRaw);
    const dateIsValid = /^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) && !Number.isNaN(Date.parse(invoiceDate)) && new Date(invoiceDate + "T00:00:00Z").toISOString().slice(0, 10) === invoiceDate;
    if (!/^[0-9A-Z]{15}$/.test(gstin) || !invoiceNumber || !dateIsValid || !taxableRaw || !taxRaw || !Number.isFinite(taxableValue) || !Number.isFinite(taxAmount) || taxableValue < 0 || taxAmount < 0) {
      throw new Error("Invalid or incomplete data on CSV row " + (i + 2) + ".");
    }
    return { id: source + "-" + (i + 1), supplierGstin: gstin, invoiceNumber, invoiceDate, taxableValue, taxAmount, source };
  });
}
