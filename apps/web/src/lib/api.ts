import type { Invoice, MatchCategory, MatchResult } from "../domain/reconcile";
import { getAccessToken } from "./auth";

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
export type Workspace = { id: string; name: string; role: "owner" | "admin" | "reviewer" | "preparer" | "viewer" };
export type ApiClient = { id: string; display_name: string; gstin: string | null; status: "active" | "review" | "onboarding" | "archived"; created_at?: string };
export type ApiImport = { id:string; source_kind:"gstr2b"|"purchase_register"; status:string; row_count:number; created_at:string };
export type ApiRun = { id:string; tax_period:string; status:string; rules_version:string; created_at:string };
export type ApiException = {
  id: string; client_id: string; client_name: string; run_id: string; period: string;
  category: string; explanation: ApiMatch; status: "open" | "in_review" | "resolved";
  assigned_user_id: string | null; assigned_user_email: string | null; created_at: string;
};
export type TeamMember = { user_id: string; email: string | null; role: Workspace["role"]; status: "active" | "suspended" | "revoked"; is_current_user: boolean };
let activeWorkspaceId: string | null = null;

export function setActiveWorkspace(id: string | null): void { activeWorkspaceId = id; }

function apiRoot(): string | null {
  const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
  if (!base) return null;
  return base.endsWith("/api/v1") ? base : base + "/api/v1";
}

async function request<T>(path: string, init: RequestInit = {}, workspaceRequired = true): Promise<T> {
  const base = apiRoot();
  if (!base) throw new Error("VITE_API_BASE_URL is not configured.");
  const token = getAccessToken();
  if (!token) throw new Error("Your sign-in session expired. Sign in again.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (workspaceRequired) {
    if (!activeWorkspaceId) throw new Error("Choose a workspace first.");
    headers.set("X-Organization-ID", activeWorkspaceId);
  }
  const response = await fetch(base + path, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    let detail = "Request failed (HTTP " + response.status + ").";
    try { const body = await response.json() as { detail?: string }; if (body.detail) detail = body.detail; } catch { /* keep status fallback */ }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

const toInvoice = (row: ApiInvoice | null): Invoice | undefined => row ? ({
  id: row.id,
  supplierGstin: row.supplier_gstin,
  invoiceNumber: row.invoice_number,
  invoiceDate: row.invoice_date,
  taxableValue: row.taxable_value,
  taxAmount: row.tax_amount,
  source: row.source
}) : undefined;

const toMatch = (row: ApiMatch): MatchResult => ({
  id: row.key,
  category: row.category,
  gstr2b: toInvoice(row.gstr2b),
  purchase: toInvoice(row.purchase),
  differences: row.differences,
  explanation: row.explanation
});

export async function listWorkspaces(): Promise<Workspace[]> {
  return request<Workspace[]>("/workspaces", {}, false);
}

export async function createWorkspace(name: string): Promise<Workspace> {
  return request<Workspace>("/workspaces", { method: "POST", body: JSON.stringify({ name }) }, false);
}

export async function listClients(): Promise<ApiClient[]> {
  return request<ApiClient[]>("/clients");
}

export async function createClient(name: string, gstin: string): Promise<ApiClient> {
  return request<ApiClient>("/clients", { method: "POST", body: JSON.stringify({ display_name: name, gstin }) });
}

export async function updateClientStatus(id: string, status: ApiClient["status"]): Promise<ApiClient> {
  return request<ApiClient>("/clients/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ status }) });
}

export async function listImports(clientId:string,period:string): Promise<ApiImport[]> {
  return request<ApiImport[]>("/clients/"+encodeURIComponent(clientId)+"/imports?tax_period="+encodeURIComponent(period));
}

export async function listRuns(clientId:string,period:string): Promise<ApiRun[]> {
  return request<ApiRun[]>("/clients/"+encodeURIComponent(clientId)+"/reconciliation-runs?tax_period="+encodeURIComponent(period));
}

export async function listExceptions(): Promise<ApiException[]> {
  return request<ApiException[]>("/exceptions");
}

export async function updateException(id: string, status: ApiException["status"], assignedUserId?: string | null): Promise<void> {
  const body: { status: ApiException["status"]; assigned_user_id?: string | null } = { status };
  if (assignedUserId !== undefined) body.assigned_user_id = assignedUserId;
  await request("/exceptions/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(body) });
}

export async function listTeam(): Promise<TeamMember[]> {
  return request<TeamMember[]>("/team");
}

export async function updateTeamMember(id: string, role: TeamMember["role"], status: TeamMember["status"]): Promise<void> {
  await request("/team/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ role, status }) });
}

export async function createImport(clientId: string, period: string, source: "gstr2b" | "purchase", rows: Invoice[]): Promise<{ id: string; status: string; row_count?: number; replayed: boolean }> {
  const normalizedRows = rows.map(row => ({
    id: row.id, supplier_gstin: row.supplierGstin, invoice_number: row.invoiceNumber,
    invoice_date: row.invoiceDate, taxable_value: row.taxableValue, tax_amount: row.taxAmount
  }));
  const fingerprintInput = JSON.stringify({ client_id: clientId, period, source_kind: source, rows: normalizedRows });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintInput));
  const idempotencyKey = "fh-" + Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, "0")).join("");
  return request("/clients/" + encodeURIComponent(clientId) + "/imports", {
    method: "POST",
    body: JSON.stringify({
      tax_period: period,
      source_kind: source === "gstr2b" ? "gstr2b" : "purchase_register",
      idempotency_key: idempotencyKey,
      rows: normalizedRows
    })
  });
}

export async function createReconciliationRun(clientId: string, period: string): Promise<{ id: string; status: string; result_count: number; exception_count: number }> {
  return request("/clients/" + encodeURIComponent(clientId) + "/reconciliation-runs", {
    method: "POST", body: JSON.stringify({ tax_period: period })
  });
}

export async function getRunResults(runId: string): Promise<MatchResult[]> {
  const data = await request<{ results: ApiMatch[] }>("/reconciliation-runs/" + encodeURIComponent(runId) + "/results");
  if (!Array.isArray(data.results)) throw new Error("Server returned an invalid reconciliation result.");
  return data.results.map(toMatch);
}

export async function exportRun(runId: string): Promise<Blob> {
  const base = apiRoot();
  const token = getAccessToken();
  if (!base || !token || !activeWorkspaceId) throw new Error("A valid sign-in and workspace are required to export.");
  const response = await fetch(base + "/reconciliation-runs/" + encodeURIComponent(runId) + "/export.csv", {
    headers: { Authorization: "Bearer " + token, "X-Organization-ID": activeWorkspaceId },
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Export failed (HTTP " + response.status + ").");
  return response.blob();
}

/** Returns null when no API base URL is configured; throws on server errors. */
export async function previewOnServer(gstr2b: Invoice[], purchase: Invoice[]): Promise<MatchResult[] | null> {
  const base = apiRoot();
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
  const data = await response.json() as { results?: ApiMatch[] };
  if (!Array.isArray(data.results)) throw new Error("Preview API returned an invalid response.");
  return data.results.map(toMatch);
}
