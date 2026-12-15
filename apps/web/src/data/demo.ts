import type { Invoice } from "../domain/reconcile";

export const demoGstr2b: Invoice[] = [
  { id: "g1", supplierGstin: "18AABCU9603R1ZM", invoiceNumber: "INV-1042", invoiceDate: "2026-11-04", taxableValue: 42000, taxAmount: 7560, source: "gstr2b" },
  { id: "g2", supplierGstin: "18AABCU9603R1ZM", invoiceNumber: "INV-1043", invoiceDate: "2026-11-09", taxableValue: 18000, taxAmount: 3240, source: "gstr2b" },
  { id: "g3", supplierGstin: "18AAACB1234F1Z5", invoiceNumber: "B-778", invoiceDate: "2026-11-14", taxableValue: 25000, taxAmount: 4500, source: "gstr2b" },
  { id: "g4", supplierGstin: "18AAACD9988K1Z2", invoiceNumber: "D-091", invoiceDate: "2026-11-19", taxableValue: 12000, taxAmount: 2160, source: "gstr2b" }
];
export const demoPurchase: Invoice[] = [
  { id: "p1", supplierGstin: "18AABCU9603R1ZM", invoiceNumber: "INV-1042", invoiceDate: "2026-11-04", taxableValue: 42000, taxAmount: 7560, source: "purchase" },
  { id: "p2", supplierGstin: "18AABCU9603R1ZM", invoiceNumber: "INV-1043", invoiceDate: "2026-11-10", taxableValue: 18000, taxAmount: 3240, source: "purchase" },
  { id: "p3", supplierGstin: "18AAACB1234F1Z5", invoiceNumber: "B-778", invoiceDate: "2026-11-14", taxableValue: 25000, taxAmount: 4500, source: "purchase" },
  { id: "p4", supplierGstin: "18AAACD9988K1Z2", invoiceNumber: "D-092", invoiceDate: "2026-11-19", taxableValue: 12000, taxAmount: 2160, source: "purchase" }
];
