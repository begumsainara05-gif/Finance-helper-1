import { describe, expect, it } from "vitest";
import { reconcile, parseInvoiceCsv } from "../domain/reconcile";
import { demoGstr2b, demoPurchase } from "../data/demo";

describe("deterministic reconciliation", () => {
  it("classifies exact, partial and one-sided rows", () => {
    const result = reconcile(demoGstr2b, demoPurchase);
    expect(result.filter(x => x.category === "exact_match")).toHaveLength(2);
    expect(result.filter(x => x.category === "partial_match")).toHaveLength(1);
    expect(result.filter(x => x.category === "missing_in_purchase")).toHaveLength(1);
  });
  it("never auto-pairs duplicate invoice keys", () => {
    const result = reconcile([demoGstr2b[0], { ...demoGstr2b[0], id: "g-duplicate" }], [demoPurchase[0]]);
    expect(result).toHaveLength(1);
    expect(result[0].category).toBe("duplicate_candidate");
  });
  it("rejects missing CSV headers", () => {
    expect(() => parseInvoiceCsv("invoice_number\nA-1", "gstr2b")).toThrow("Missing required columns");
  });
  it("parses quoted invoice numbers containing commas", () => {
    const rows = parseInvoiceCsv('supplier_gstin,invoice_number,invoice_date,taxable_value,tax_amount\\n18ABCDE1234F1Z5,"INV, 1",2026-11-01,100,18', "gstr2b");
    expect(rows[0].invoiceNumber).toBe("INV, 1");
  });
  it("rejects invalid dates and negative amounts", () => {
    expect(() => parseInvoiceCsv("supplier_gstin,invoice_number,invoice_date,taxable_value,tax_amount\\n18ABCDE1234F1Z5,INV-1,2026-02-31,-1,18", "gstr2b")).toThrow("Invalid or incomplete data");
  });
  it("parses a supported CSV row", () => {
    const rows = parseInvoiceCsv("supplier_gstin,invoice_number,invoice_date,taxable_value,tax_amount\n18ABCDE1234F1Z5,INV-1,2026-11-01,100,18", "gstr2b");
    expect(rows[0].taxAmount).toBe(18);
  });
});