import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, Bell, Building2, CalendarDays, Check, ChevronDown, CircleHelp, FileSpreadsheet, Filter, LayoutDashboard, Menu, Plus, Search, Settings, ShieldCheck, SlidersHorizontal, Users, WalletCards, X, AlertCircle, CheckCircle2, Clock3, Upload, RefreshCw } from "lucide-react";
import { demoGstr2b, demoPurchase } from "./data/demo";
import { parseInvoiceCsv, reconcile, type Invoice, type MatchResult } from "./domain/reconcile";
import { readStore, writeStore } from "./lib/storage";
import { createClient as createClientApi, updateClientStatus as updateClientStatusApi, createWorkspace as createWorkspaceApi, listClients, listWorkspaces, setActiveWorkspace, type ApiClient, type ApiException, type TeamMember, type Workspace, createImport, createReconciliationRun, exportRun, getRunResults, listExceptions, listImports, listRuns, listTeam, updateException as updateExceptionApi, updateTeamMember as updateTeamMemberApi, previewOnServer } from "./lib/api";
import { clearAuthSession, getAccessToken, getGoogleClientId, renderGoogleSignInButton } from "./lib/auth";

type Client = { id: string; name: string; gstin: string; status: "Active" | "Review" | "Onboarding" | "Archived"; lastActivity: string };
type CaseItem = { id: string; client: string; invoice: string; issue: string; owner: string; assignedUserId?: string | null; status: "Open" | "In review" | "Resolved"; amount: number };
type Page = "Overview" | "Clients" | "Reconciliation" | "Exceptions" | "Reports" | "Team" | "Settings";
type PeriodWorkspace = { gstrRows: Invoice[]; purchaseRows: Invoice[]; results: MatchResult[] };
const emptyPeriodWorkspace: PeriodWorkspace = { gstrRows: [], purchaseRows: [], results: [] };
const initialClients: Client[] = [
  { id: "C-1001", name: "Northstar Traders", gstin: "18AABCU9603R1ZM", status: "Active", lastActivity: "Today" },
  { id: "C-1002", name: "Meadow Retail", gstin: "18AAACB1234F1Z5", status: "Review", lastActivity: "Yesterday" },
  { id: "C-1003", name: "Aster Components", gstin: "18AAACD9988K1Z2", status: "Active", lastActivity: "12 Dec 2026" },
  { id: "C-1004", name: "Bluepeak Services", gstin: "18AABCT7788P1Z8", status: "Onboarding", lastActivity: "10 Dec 2026" }
];
const initialCases: CaseItem[] = [
  { id: "EX-2048", client: "Northstar Traders", invoice: "INV-1043", issue: "Invoice date differs", owner: "Ananya Das", status: "Open", amount: 3240 },
  { id: "EX-2047", client: "Meadow Retail", invoice: "B-778", issue: "Taxable value variance", owner: "Rahul Sen", status: "In review", amount: 4500 },
  { id: "EX-2046", client: "Aster Components", invoice: "D-091", issue: "Missing in purchase register", owner: "Unassigned", status: "Open", amount: 2160 }
];
const nav: { label: Page; icon: typeof LayoutDashboard; section: string }[] = [
  { label: "Overview", icon: LayoutDashboard, section: "WORKSPACE" },
  { label: "Clients", icon: Building2, section: "WORKSPACE" },
  { label: "Reconciliation", icon: FileSpreadsheet, section: "WORKSPACE" },
  { label: "Exceptions", icon: AlertCircle, section: "WORKSPACE" },
  { label: "Reports", icon: Activity, section: "INSIGHTS" },
  { label: "Team", icon: Users, section: "MANAGE" },
  { label: "Settings", icon: Settings, section: "MANAGE" }
];
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const monthLabel = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const currentLocalPeriod = (() => { const now = new Date(); return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0"); })();

export default function App() {
  const [authState, setAuthState] = useState<"checking" | "demo" | "signed-out" | "signed-in">("checking");
  const [authError, setAuthError] = useState("");
  const handleGoogleSignedIn = useCallback(() => { setAuthError(""); setAuthState("signed-in"); }, []);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamError, setTeamError] = useState("");
  const [latestRun, setLatestRun] = useState<{id:string;period:string;clientId:string}|null>(null);
  const [sourceCounts, setSourceCounts] = useState<Record<string,{gstr2b:number;purchase:number}>>({});
  const [page, setPage] = useState<Page>("Overview");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [period, setPeriod] = useState("2026-11");
  const [clients, setClients] = useState<Client[]>(() => readStore("clients", initialClients));
  const [cases, setCases] = useState<CaseItem[]>(() => readStore("cases", initialCases));
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientGstin, setClientGstin] = useState("");
  const [notice, setNotice] = useState("");
  const [periodWorkspaces, setPeriodWorkspaces] = useState<Record<string, PeriodWorkspace>>(() => readStore("periodWorkspaces", { "2026-11": { gstrRows: demoGstr2b, purchaseRows: demoPurchase, results: reconcile(demoGstr2b, demoPurchase) } }));
  const [importError, setImportError] = useState("");

  useEffect(() => { if (authState === "signed-in") setPeriod(currentLocalPeriod); }, [authState]);

  useEffect(() => {
    if (!getGoogleClientId()) { setAuthState("demo"); return; }
    if (!import.meta.env.VITE_API_BASE_URL) { setAuthError("VITE_API_BASE_URL is required when Google sign-in is enabled."); setAuthState("signed-out"); return; }
    setAuthState(getAccessToken() ? "signed-in" : "signed-out");
  }, []);
  useEffect(() => {
    if (authState !== "signed-in") return;
    let current = true;
    setWorkspaceLoading(true);
    listWorkspaces().then(rows => {
      if (!current) return;
      setWorkspaces(rows);
      if (rows.length) setWorkspaceId(rows[0].id);
      else setAuthError("Your account has no active Finance Helper workspace. A workspace owner must provision your membership.");
    }).catch(error => { if (current) setAuthError(error instanceof Error ? error.message : "Unable to load workspaces."); })
      .finally(() => { if (current) setWorkspaceLoading(false); });
    return () => { current = false; };
  }, [authState]);
  useEffect(() => {
    if (authState !== "signed-in" || !workspaceId) return;
    let current = true;
    setActiveWorkspace(workspaceId);
    listClients().then(rows => {
      if (!current) return;
      setClients(rows.map(mapApiClient));
      setSelectedClient(null);
      setLatestRun(null);
    }).catch(error => { if (current) setAuthError(error instanceof Error ? error.message : "Unable to load clients."); });
    listExceptions().then(rows => { if (current) setCases(rows.map(mapApiException)); })
      .catch(error => { if (current) setNotice(error instanceof Error ? error.message : "Unable to load exceptions."); });
    listTeam().then(rows => { if (current) { setTeamMembers(rows); setTeamError(""); } })
      .catch(error => { if (current) setTeamError(error instanceof Error ? error.message : "Team directory is not available for this role."); });
    return () => { current = false; };
  }, [authState, workspaceId]);
  useEffect(() => {
    if (authState !== "signed-in" || !selectedClient) return;
    let current = true;
    const key = selectedClient.id + ":" + period;
    setLatestRun(null);
    Promise.all([listImports(selectedClient.id, period), listRuns(selectedClient.id, period)]).then(async ([imports,runs]) => {
      if (!current) return;
      const counts = {
        gstr2b: imports.find(x => x.source_kind === "gstr2b")?.row_count ?? 0,
        purchase: imports.find(x => x.source_kind === "purchase_register")?.row_count ?? 0
      };
      setSourceCounts(prev => ({ ...prev, [key]: counts }));
      if (runs.length) {
        const latest = runs[0];
        const restored = await getRunResults(latest.id);
        if (current) {
          setPeriodWorkspaces(prev => ({ ...prev, [period]: { ...(prev[period] ?? emptyPeriodWorkspace), results: restored } }));
          setLatestRun({ id: latest.id, period, clientId: selectedClient.id });
        }
      }
    }).catch(error => { if (current) setImportError(error instanceof Error ? error.message : "Unable to restore saved workspace data."); });
    return () => { current = false; };
  }, [authState, selectedClient?.id, period]);
  useEffect(() => { if (authState === "demo") writeStore("clients", clients); }, [authState, clients]);
  useEffect(() => { if (authState === "demo") writeStore("cases", cases); }, [authState, cases]);
  useEffect(() => { if (authState === "demo") writeStore("periodWorkspaces", periodWorkspaces); }, [authState, periodWorkspaces]);
  useEffect(() => { if (!notice) return; const id = window.setTimeout(() => setNotice(""), 3200); return () => window.clearTimeout(id); }, [notice]);

  const filteredClients = useMemo(() => clients.filter(c => (c.name + " " + c.gstin + " " + c.id).toLowerCase().includes(query.toLowerCase()) && (statusFilter === "All" || c.status === statusFilter)), [clients, query, statusFilter]);
  const openCases = cases.filter(c => c.status !== "Resolved").length;
  const activeWorkspace = periodWorkspaces[period] ?? emptyPeriodWorkspace;
  const currentWorkspace = workspaces.find(item => item.id === workspaceId);
  const workspaceName = authState === "signed-in" ? currentWorkspace?.name ?? "Workspace" : "Alpine & Partners";
  const workspaceRole = authState === "signed-in" ? currentWorkspace?.role ?? "member" : "Demo owner";
  const canCreateClients = authState === "demo" || workspaceRole === "owner" || workspaceRole === "admin";
  const canManageClientStatus = authState === "demo" || ["owner","admin","reviewer"].includes(workspaceRole);
  const today = new Date();
  const todayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(today).toUpperCase();
  const fyStart = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  const financialYear = fyStart + "–" + String(fyStart + 1).slice(-2);
  const { gstrRows, purchaseRows, results } = activeWorkspace;
  const visibleResults = authState === "signed-in" ? (selectedClient && latestRun?.clientId === selectedClient.id && latestRun.period === period ? results : []) : selectedClient ? results.filter(r => (r.gstr2b?.supplierGstin ?? r.purchase?.supplierGstin) === selectedClient.gstin) : results;
  const visibleGstrRows = authState === "signed-in" ? gstrRows : selectedClient ? gstrRows.filter(r => r.supplierGstin === selectedClient.gstin) : gstrRows;
  const visiblePurchaseRows = authState === "signed-in" ? purchaseRows : selectedClient ? purchaseRows.filter(r => r.supplierGstin === selectedClient.gstin) : purchaseRows;
  const changePage = (next: Page) => { setPage(next); setMobileOpen(false); setQuery(""); setStatusFilter("All"); };

  async function addClient(e: React.FormEvent) {
    e.preventDefault();
    const name = clientName.trim();
    const gstin = clientGstin.trim().toUpperCase();
    if (!name || !/^[0-9A-Z]{15}$/.test(gstin)) { setNotice("Enter a client name and a 15-character GSTIN-shaped identifier."); return; }
    try {
      if (authState === "signed-in") {
        const created = await createClientApi(name, gstin);
        setClients(prev => [mapApiClient(created), ...prev]);
      } else {
        setClients(prev => [{ id: "C-" + (1000 + prev.length + 1), name, gstin, status: "Onboarding", lastActivity: "Just added" }, ...prev]);
      }
      setClientName(""); setClientGstin(""); setShowClientForm(false); setNotice("Client workspace created.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to create client."); }
  }

  async function importFile(event: React.ChangeEvent<HTMLInputElement>, source: "gstr2b" | "purchase") {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const rows = parseInvoiceCsv(await file.text(), source);
      let successMessage = source === "gstr2b" ? "GSTR-2B file validated." : "Purchase register validated.";
      if (authState === "signed-in") {
        if (!selectedClient) throw new Error("Open a client from the Clients page before importing source files.");
        const result = await createImport(selectedClient.id, period, source, rows);
        const countKey = selectedClient.id + ":" + period;
        setSourceCounts(prev => ({ ...prev, [countKey]: { ...(prev[countKey] ?? {gstr2b:0,purchase:0}), [source === "gstr2b" ? "gstr2b" : "purchase"]: rows.length } }));
        successMessage = result.replayed ? "This import was already received." : rows.length + " validated rows saved to the workspace.";
      }
      setPeriodWorkspaces(prev => {
        const current = prev[period] ?? emptyPeriodWorkspace;
        return { ...prev, [period]: source === "gstr2b" ? { ...current, gstrRows: rows } : { ...current, purchaseRows: rows } };
      });
      setImportError("");
      setNotice(successMessage);
    } catch (error) { setImportError(error instanceof Error ? error.message : "Unable to read this CSV."); }
    event.target.value = "";
  }

  async function runReconciliation() {
    if (authState === "signed-in") {
      if (!selectedClient) { setImportError("Open a client from the Clients page before running reconciliation."); return; }
      try {
        const run = await createReconciliationRun(selectedClient.id, period);
        const serverResults = await getRunResults(run.id);
        setPeriodWorkspaces(prev => ({ ...prev, [period]: { ...(prev[period] ?? emptyPeriodWorkspace), results: serverResults } }));
        setLatestRun({ id: run.id, period, clientId: selectedClient.id });
        setImportError("");
        setNotice("Saved reconciliation run completed with " + run.result_count + " results.");
        setPage("Reconciliation");
      } catch (error) { setImportError(error instanceof Error ? error.message : "Unable to run reconciliation."); }
      return;
    }
    const localResults = reconcile(gstrRows, purchaseRows);
    try {
      const serverResults = await previewOnServer(gstrRows, purchaseRows);
      setPeriodWorkspaces(prev => ({ ...prev, [period]: { ...(prev[period] ?? emptyPeriodWorkspace), results: serverResults ?? localResults } }));
      setImportError("");
      setNotice(serverResults ? "Server reconciliation preview completed." : "Local deterministic preview completed.");
    } catch (error) {
      setPeriodWorkspaces(prev => ({ ...prev, [period]: { ...(prev[period] ?? emptyPeriodWorkspace), results: localResults } }));
      setImportError(error instanceof Error ? error.message + " Local preview shown instead." : "Server preview unavailable. Local preview shown instead.");
      setNotice("Using local preview because the API could not be reached.");
    }
    setPage("Reconciliation");
  }

  async function exportCsv() {
    if (authState === "signed-in") {
      if (!latestRun || latestRun.period !== period) { setNotice("Run reconciliation for this period before exporting."); return; }
      try {
        const blob = await exportRun(latestRun.id);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = "finance-helper-workpaper-" + period + ".csv"; a.click(); URL.revokeObjectURL(url);
        setNotice("Audited server workpaper exported.");
      } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to export workpaper."); }
      return;
    }
    const rows = [["Category", "Supplier GSTIN", "Invoice", "GSTR2B taxable", "Purchase taxable", "Explanation"], ...visibleResults.map(r => [r.category, r.gstr2b?.supplierGstin ?? r.purchase?.supplierGstin ?? "", r.gstr2b?.invoiceNumber ?? r.purchase?.invoiceNumber ?? "", r.gstr2b?.taxableValue ?? "", r.purchase?.taxableValue ?? "", r.explanation])];
    const csv = rows.map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "finance-helper-workpaper-" + period + ".csv"; a.click(); URL.revokeObjectURL(url);
    setNotice("Workpaper CSV exported.");
  }

  const signOut = () => { clearAuthSession(); setActiveWorkspace(null); setWorkspaceId(""); setWorkspaces([]); setAuthState("signed-out"); setAuthError(""); };
  const handleCreateWorkspace = async (name:string) => { try { const created = await createWorkspaceApi(name); setWorkspaces([created]); setWorkspaceId(created.id); setAuthError(""); } catch (error) { setAuthError(error instanceof Error ? error.message : "Unable to create workspace."); } };
  if (authState === "checking") return <div className="auth-screen"><div className="auth-card">Loading Finance Helper…</div></div>;
  if (authState === "signed-out") return <AuthGate error={authError} onSignedIn={handleGoogleSignedIn} onError={setAuthError}/>;
  if (authState === "signed-in" && (workspaceLoading || !workspaceId)) return <WorkspaceGate loading={workspaceLoading} error={authError} onSignOut={signOut} onCreate={handleCreateWorkspace}/>;

  const title = page === "Overview" ? "Practice overview" : page;
  const description: Record<Page, string> = {
    Overview: "A clear view of your practice work and what needs attention.",
    Clients: "Manage client workspaces and their reconciliation activity.",
    Reconciliation: "Review matched records, differences and source lineage.",
    Exceptions: "Assign, investigate and track items that need a human review.",
    Reports: "Explore run summaries and export traceable workpapers.",
    Team: "Workspace members and access responsibilities.",
    Settings: "Workspace preferences and product configuration."
  };

  return <div className="app-shell">
    <aside className={"sidebar " + (mobileOpen ? "sidebar-open" : "")}>
      <div className="brand"><div className="brand-mark"><WalletCards size={20}/></div><div><strong>finance helper</strong><span>Practice workspace</span></div><button className="icon-button sidebar-close" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace-switch"><div className="workspace-avatar">{workspaceName.slice(0,2).toUpperCase()}</div><div><strong>{workspaceName}</strong><span>{workspaceRole}</span></div><ChevronDown size={15}/></div>
      <nav aria-label="Main navigation">{["WORKSPACE", "INSIGHTS", "MANAGE"].map(section => <div className="nav-group" key={section}><p className="nav-label">{section}</p>{nav.filter(n => n.section === section).map(item => { const Icon = item.icon; return <button key={item.label} className={"nav-link " + (page === item.label ? "active" : "")} onClick={() => changePage(item.label)}><Icon size={18}/><span>{item.label}</span>{item.label === "Exceptions" && openCases > 0 && <em>{openCases}</em>}</button>; })}</div>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><strong>Need a hand?</strong><p>Explore the workflow guide and common questions.</p><button onClick={() => setNotice("Help centre is not connected in this local demo.")}>Open help <ArrowRight size={14}/></button></div><div className="profile"><div className="profile-avatar">{authState === "demo" ? "AD" : "FH"}</div><div><strong>{authState === "demo" ? "Arjun Das" : "Signed-in member"}</strong><span>{workspaceRole}</span></div><button className="icon-button" aria-label="Profile options" onClick={() => changePage("Settings")}><Settings size={17}/></button></div></div>
    </aside>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <main className="main-area">
      <header className="topbar"><button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileOpen(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{page}</strong></div><div className="top-actions"><span className="environment-pill"><i/> {authState === "demo" ? "Demo workspace" : workspaces.find(x => x.id === workspaceId)?.name ?? "Workspace"}</span>{authState === "signed-in" && workspaces.length > 1 && <select className="workspace-picker" aria-label="Choose workspace" value={workspaceId} onChange={e => setWorkspaceId(e.target.value)}>{workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}{authState === "signed-in" && <button className="secondary-button small-button" onClick={signOut}>Sign out</button>}<button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotice("You are all caught up.")}><Bell size={18}/><b/></button><div className="top-avatar">{authState === "demo" ? "AD" : "FH"}</div></div></header>
      <div className="page-wrap">
        <div className="page-heading"><div><div className="eyebrow">{todayLabel} <span>•</span> FINANCIAL YEAR {financialYear}</div><h1>{title}</h1><p>{description[page]}</p></div><div className="heading-actions"><label className="period-select"><CalendarDays size={16}/><select aria-label="Tax period" value={period} onChange={e => setPeriod(e.target.value)}>{Array.from({length: 24}, (_,i) => { const startYear = (today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1) - 1; const d = new Date(startYear, 3 + i, 1); const v = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); return <option key={v} value={v}>{monthLabel(v)}</option>; })}</select><ChevronDown size={14}/></label>{page === "Clients" && canCreateClients && <button className="primary-button" onClick={() => setShowClientForm(true)}><Plus size={17}/> Add client</button>}{page === "Reconciliation" && <button className="primary-button" onClick={runReconciliation}><RefreshCw size={16}/> {authState === "signed-in" ? "Run reconciliation" : "Run preview"}</button>}</div></div>

        {page === "Overview" && <Overview clients={clients} cases={cases} results={visibleResults} serverMode={authState === "signed-in"} onNavigate={changePage} onRun={() => { if (authState === "signed-in" && !selectedClient) changePage("Clients"); else runReconciliation(); }}/>}
        {page === "Clients" && <Clients clients={filteredClients} query={query} setQuery={setQuery} status={statusFilter} setStatus={setStatusFilter} serverMode={authState === "signed-in"} canAdd={canCreateClients} canManageStatus={canManageClientStatus} onAdd={() => setShowClientForm(true)} onStatusChange={async (client,status) => { try { if(authState === "signed-in") { const updated=await updateClientStatusApi(client.id,status==="Active"?"active":status==="Review"?"review":status==="Archived"?"archived":"onboarding"); setClients(prev=>prev.map(item=>item.id===client.id?mapApiClient(updated):item)); } else { setClients(prev=>prev.map(item=>item.id===client.id?{...item,status}:item)); } setNotice("Client status updated."); } catch(error) { setNotice(error instanceof Error ? error.message : "Unable to update client status."); } }} onOpen={client => { setSelectedClient(client); setLatestRun(null); setPage("Reconciliation"); setMobileOpen(false); }}/>}
        {page === "Reconciliation" && <Reconciliation results={visibleResults} period={period} clientName={selectedClient?.name} serverMode={authState === "signed-in"} gstrRows={authState === "signed-in" ? (selectedClient ? sourceCounts[selectedClient.id + ":" + period]?.gstr2b ?? 0 : 0) : visibleGstrRows.length} purchaseRows={authState === "signed-in" ? (selectedClient ? sourceCounts[selectedClient.id + ":" + period]?.purchase ?? 0 : 0) : visiblePurchaseRows.length} onExport={exportCsv} onImport={importFile} onRun={runReconciliation} error={importError}/>}
        {page === "Exceptions" && <Exceptions cases={cases} setCases={setCases} serverMode={authState === "signed-in"} members={teamMembers.filter(member => member.status === "active")} canAssign={authState === "signed-in" && ["owner","admin","reviewer","preparer"].includes(workspaceRole)} onAssign={async (id,assignedUserId) => { const item=cases.find(x=>x.id===id); if(!item)return; try { await updateExceptionApi(id,item.status === "Open" ? "open" : item.status === "In review" ? "in_review" : "resolved",assignedUserId); const member=teamMembers.find(x=>x.user_id===assignedUserId); setCases(prev=>prev.map(x=>x.id===id?{...x,assignedUserId,owner:member?.email ?? "Unassigned"}:x)); setNotice("Exception assignment saved."); } catch(error) { setNotice(error instanceof Error ? error.message : "Unable to assign exception."); } }} onStatusChange={authState === "signed-in" ? async (id,status) => { try { await updateExceptionApi(id, status === "Open" ? "open" : status === "In review" ? "in_review" : "resolved"); setCases(prev => prev.map(item => item.id === id ? { ...item, status } : item)); } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to update exception."); } } : undefined}/>}
        {page === "Reports" && <Reports results={visibleResults} cases={cases} period={period} serverMode={authState === "signed-in"} clientName={selectedClient?.name} onExport={exportCsv}/>}
        {page === "Team" && <Team members={authState === "signed-in" ? teamMembers : null} error={teamError} canManage={workspaces.find(w => w.id === workspaceId)?.role === "owner" || workspaces.find(w => w.id === workspaceId)?.role === "admin"} isOwner={workspaces.find(w => w.id === workspaceId)?.role === "owner"} onUpdate={async (member,role,status) => { try { await updateTeamMemberApi(member.user_id,role,status); setTeamMembers(prev => prev.map(x => x.user_id === member.user_id ? { ...x, role, status } : x)); setNotice("Team access updated."); } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to update team access."); } }}/>}
        {page === "Settings" && <SettingsPage serverMode={authState === "signed-in"} workspaceName={workspaceName} role={workspaceRole}/>}
        <footer className="footer"><span>© {today.getFullYear()} Finance Helper</span><span><ShieldCheck size={13}/> {authState === "demo" ? "Synthetic demo data · Not for tax decisions" : "Workspace data · Professional review required"}</span><button onClick={() => setNotice("Product documentation is available in the repository docs folder.")}>Documentation</button></footer>
      </div>
    </main>
    {showClientForm && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setShowClientForm(false); }}><form className="modal" role="dialog" aria-modal="true" aria-labelledby="client-dialog-title" onSubmit={addClient}><div className="modal-head"><div><span className="eyebrow">CLIENT MANAGEMENT</span><h2 id="client-dialog-title">Add a client</h2></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setShowClientForm(false)}><X size={18}/></button></div><label>Client / business name<input autoFocus value={clientName} onChange={e => setClientName(e.target.value)} placeholder="e.g. Riverstone Supplies" required/></label><label>GSTIN-shaped identifier (15 characters)<input value={clientGstin} onChange={e => setClientGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15 characters" required/></label><p className="form-hint">{authState === "signed-in" ? "Enter the client identifier supplied by your practice. Do not use this development deployment for real taxpayer data." : "Use fabricated identifiers only. Demo data is stored in this browser."}</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowClientForm(false)}>Cancel</button><button type="submit" className="primary-button">Create client</button></div></form></div>}
    {notice && <div className="toast" role="status"><CheckCircle2 size={17}/>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15}/></button></div>}
  </div>;
}

function mapApiClient(client: ApiClient): Client {
  const status = client.status === "active" ? "Active" : client.status === "onboarding" ? "Onboarding" : client.status === "archived" ? "Archived" : "Review";
  return { id: client.id, name: client.display_name, gstin: client.gstin ?? "", status, lastActivity: client.created_at ? new Date(client.created_at).toLocaleDateString("en-IN") : "—" };
}

function mapApiException(item: ApiException): CaseItem {
  const left = item.explanation.gstr2b;
  const right = item.explanation.purchase;
  const status = item.status === "in_review" ? "In review" : item.status === "resolved" ? "Resolved" : "Open";
  const amount = left && right ? Math.abs(left.taxable_value - right.taxable_value) : left?.taxable_value ?? right?.taxable_value ?? 0;
  return { id: item.id, client: item.client_name, invoice: left?.invoice_number ?? right?.invoice_number ?? "—", issue: item.explanation.differences.join(", ") || item.category.replaceAll("_", " "), owner: item.assigned_user_email ?? (item.assigned_user_id ? "Assigned member" : "Unassigned"), assignedUserId: item.assigned_user_id, status, amount };
}

function AuthGate({error,onSignedIn,onError}:{error:string;onSignedIn:()=>void;onError:(message:string)=>void}) {
  const buttonHost = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = buttonHost.current;
    if (!host) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    renderGoogleSignInButton(host, onSignedIn, onError)
      .then(dispose => { if (active) cleanup = dispose; else dispose(); })
      .catch(reason => { if (active) onError(reason instanceof Error ? reason.message : "Unable to load Google sign-in."); });
    return () => { active = false; cleanup?.(); };
  }, [onSignedIn, onError]);
  return <div className="auth-screen"><section className="auth-card"><div className="brand-mark"><WalletCards size={22}/></div><span className="eyebrow">FINANCE HELPER</span><h1>Sign in to your practice</h1><p>Continue securely with your Google Account. Finance Helper only requests your basic profile and email identity.</p>{error && <div className="auth-error" role="alert">{error}</div>}<div className="google-signin-host" ref={buttonHost} aria-label="Google sign-in button"/> <small>Your Google identity token is held in memory only and verified by the Finance Helper API. Sign in again after refreshing the page or when your session expires.</small></section></div>;
}

function WorkspaceGate({loading,error,onSignOut,onCreate}:{loading:boolean;error:string;onSignOut:()=>void;onCreate:(name:string)=>void}) {
  const [name,setName]=useState("");
  return <div className="auth-screen"><section className="auth-card"><div className="brand-mark"><Building2 size={22}/></div><span className="eyebrow">WORKSPACE ACCESS</span><h1>{loading ? "Loading your workspace" : "Create your practice workspace"}</h1><p>{loading ? "Checking your active memberships…" : error || "Create a workspace to begin. You will become its first owner."}</p>{!loading && <form className="workspace-create" onSubmit={e=>{e.preventDefault();if(name.trim())onCreate(name.trim());}}><label htmlFor="workspace-name">Practice / workspace name</label><input id="workspace-name" value={name} onChange={e=>setName(e.target.value)} maxLength={160} required placeholder="e.g. Alpine & Partners"/><button className="primary-button auth-submit" type="submit">Create workspace <ArrowRight size={16}/></button></form>}{!loading && <button className="secondary-button" onClick={onSignOut}>Sign out</button>}</section></div>;
}

function Overview({ clients, cases, results, serverMode, onNavigate, onRun }: { clients: Client[]; cases: CaseItem[]; results: MatchResult[]; serverMode:boolean; onNavigate: (p: Page) => void; onRun: () => void }) {
  const exact = results.filter(r => r.category === "exact_match").length;
  const attention = results.filter(r => r.category !== "exact_match").length;
  return <div className="content-stack">
    <div className="welcome-banner"><div><span className="banner-kicker">YOUR PRACTICE AT A GLANCE</span><h2>{serverMode ? "Your workspace overview" : "Good morning, Arjun"} <span>✦</span></h2><p>{serverMode ? "Review client activity, saved reconciliation runs and items needing attention." : "Here’s what’s happening across your sample client workspaces."}</p><button className="banner-button" onClick={() => onNavigate("Reconciliation")}>Open reconciliation <ArrowRight size={15}/></button></div><div className="banner-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-center"><WalletCards size={34}/></div><div className="art-dot dot-one"/><div className="art-dot dot-two"/></div></div>
    <div className="metric-grid"><Metric label="Total clients" value={String(clients.length).padStart(2,"0")} change={serverMode ? "In this workspace" : "Sample practice"} icon={<Building2/>} tone="blue"/><Metric label="Open exceptions" value={String(cases.filter(c=>c.status!=="Resolved").length).padStart(2,"0")} change="Needs attention" icon={<AlertCircle/>} tone="amber"/><Metric label="Invoices matched" value={String(exact).padStart(2,"0")} change={serverMode ? "Saved reconciliation" : "Current demo run"} icon={<CheckCircle2/>} tone="green"/><Metric label="Items to review" value={String(attention).padStart(2,"0")} change={serverMode ? "Current selected run" : "Across all demo categories"} icon={<Clock3/>} tone="purple"/></div>
    <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><div><h3>Recent client activity</h3><p>Latest updates across your workspace</p></div><button className="text-button" onClick={() => onNavigate("Clients")}>View all <ArrowRight size={14}/></button></div><div className="activity-list">{clients.slice(0,4).map((c,i)=><div className="activity-row" key={c.id}><div className={"client-logo logo-"+i}>{c.name.split(" ").map(x=>x[0]).slice(0,2).join("")}</div><div className="activity-main"><strong>{c.name}</strong><span>{c.id} · {c.gstin}</span></div><StatusPill value={c.status}/><small>{c.lastActivity}</small></div>)}</div></section>
    <section className="panel attention-panel"><div className="panel-heading"><div><h3>Needs your attention</h3><p>Items waiting for a decision</p></div><span className="count-badge">{cases.filter(c=>c.status!=="Resolved").length}</span></div>{cases.filter(c=>c.status!=="Resolved").slice(0,3).map(c=><div className="attention-row" key={c.id}><div className="attention-icon"><AlertCircle size={17}/></div><div><strong>{c.invoice}</strong><span>{c.client} · {c.issue}</span></div><b>{money(c.amount)}</b></div>)}<button className="panel-link" onClick={() => onNavigate("Exceptions")}>Review exception queue <ArrowRight size={15}/></button></section></div>
    <section className="panel quick-panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Pick up where you left off</p></div></div><div className="quick-actions"><button onClick={() => onNavigate("Clients")}><span className="quick-icon qi-blue"><Plus/></span><span><strong>Add a client</strong><small>Create a new client workspace</small></span><ArrowRight/></button><button onClick={onRun}><span className="quick-icon qi-green"><RefreshCw/></span><span><strong>Run reconciliation</strong><small>{serverMode ? "Compare the selected client’s imported files" : "Compare the current demo files"}</small></span><ArrowRight/></button><button onClick={() => onNavigate("Reports")}><span className="quick-icon qi-purple"><FileSpreadsheet/></span><span><strong>View reports</strong><small>Review and export workpapers</small></span><ArrowRight/></button></div></section>
  </div>;
}
function Metric({label,value,change,icon,tone}:{label:string;value:string;change:string;icon:React.ReactNode;tone:string}) { return <div className="metric-card"><div className={"metric-icon "+tone}>{icon}</div><span>{label}</span><strong>{value}</strong><small>{change}</small></div>; }
function StatusPill({value}:{value:string}) { return <span className={"status-pill "+value.toLowerCase().replace(" ","-")}>{value}</span>; }

function Clients({clients,query,setQuery,status,setStatus,serverMode,canAdd,canManageStatus,onAdd,onStatusChange,onOpen}:{clients:Client[];query:string;setQuery:(s:string)=>void;status:string;setStatus:(s:string)=>void;serverMode:boolean;canAdd:boolean;canManageStatus:boolean;onAdd:()=>void;onStatusChange:(client:Client,status:Client["status"])=>void;onOpen:(client:Client)=>void}) {
  return <section className="panel table-panel"><div className="toolbar"><div className="search-box"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search client, GSTIN or ID..." aria-label="Search clients"/></div><label className="filter-select"><Filter size={15}/><select value={status} onChange={e=>setStatus(e.target.value)} aria-label="Filter by status"><option>All</option><option>Active</option><option>Review</option><option>Onboarding</option><option>Archived</option></select></label>{canAdd && <button className="primary-button compact" onClick={onAdd}><Plus size={16}/> Add client</button>}</div><div className="table-scroll"><table><thead><tr><th>CLIENT</th><th>GST IDENTIFIER</th><th>STATUS</th><th>{serverMode ? "CREATED" : "LAST ACTIVITY"}</th><th/></tr></thead><tbody>{clients.map((c,i)=><tr key={c.id}><td><div className="table-client"><div className={"client-logo logo-"+(i%4)}>{c.name.split(" ").map(x=>x[0]).slice(0,2).join("")}</div><div><strong>{c.name}</strong><small>{c.id}</small></div></div></td><td className="mono">{c.gstin}</td><td>{canManageStatus ? <select aria-label={"Status for "+c.name} value={c.status} onChange={e=>onStatusChange(c,e.target.value as Client["status"])}><option>Active</option><option>Review</option><option>Onboarding</option><option>Archived</option></select> : <StatusPill value={c.status}/>}</td><td>{c.lastActivity}</td><td><button className="row-action" onClick={() => onOpen(c)}>Open <ArrowRight size={14}/></button></td></tr>)}</tbody></table>{clients.length===0&&<div className="empty-state"><Search size={24}/><strong>No clients found</strong><span>Try another search or status filter.</span></div>}</div><div className="table-foot">Showing {clients.length} client workspace{clients.length===1?"":"s"} <span>{serverMode ? "Workspace records loaded from the API." : "Demo records are saved in this browser."}</span></div></section>;
}
function Reconciliation({results,period,clientName,serverMode,gstrRows,purchaseRows,onExport,onImport,onRun,error}:{results:MatchResult[];period:string;clientName?:string;serverMode:boolean;gstrRows:number;purchaseRows:number;onExport:()=>void;onImport:(e:React.ChangeEvent<HTMLInputElement>,s:"gstr2b"|"purchase")=>void;onRun:()=>void;error:string}) {
  const [filter,setFilter]=useState("All");
  const [search,setSearch]=useState("");
  const labels:Record<string,string>={exact_match:"Exact match",partial_match:"Partial match",missing_in_purchase:"Missing in purchase",missing_in_gstr2b:"Missing in GSTR-2B",duplicate_candidate:"Duplicate candidate"};
  const shown=results.filter(r=>(filter==="All"||r.category===filter)&&((r.gstr2b?.invoiceNumber??r.purchase?.invoiceNumber??"").toLowerCase().includes(search.toLowerCase())||(r.gstr2b?.supplierGstin??r.purchase?.supplierGstin??"").toLowerCase().includes(search.toLowerCase())));
  return <div className="content-stack"><div className="panel import-panel"><div className="panel-heading"><div><h3>Source files · {monthLabel(period)}{clientName ? " · " + clientName : ""}</h3><p>{serverMode && !clientName ? "Open a client from the Clients page before importing or reconciling." : "Upload supported CSV files, then review the validated preview for this period."}</p></div><span className="demo-tag">{serverMode ? "WORKSPACE DATA" : "DEMO DATA"}</span></div><div className="upload-grid"><label className="upload-card"><span className="upload-icon"><FileSpreadsheet/></span><span><strong>GSTR-2B export</strong><small>{gstrRows} rows currently loaded</small></span><span className="upload-cta"><Upload size={15}/> Choose CSV<input type="file" accept=".csv,text/csv" onChange={e=>onImport(e,"gstr2b")}/></span></label><label className="upload-card"><span className="upload-icon purchase"><FileSpreadsheet/></span><span><strong>Purchase register</strong><small>{purchaseRows} rows currently loaded</small></span><span className="upload-cta"><Upload size={15}/> Choose CSV<input type="file" accept=".csv,text/csv" onChange={e=>onImport(e,"purchase")}/></span></label></div>{error&&<p className="inline-error"><AlertCircle size={15}/>{error}</p>}<div className="import-bottom"><span><ShieldCheck size={15}/> {serverMode ? "Validated rows are saved to the selected client workspace." : "Files are parsed in this browser demo; no upload is sent to a server."}</span><button className="primary-button" onClick={onRun}><RefreshCw size={16}/> Run reconciliation</button></div></div><div className="result-summary"><div><span>{serverMode ? "SAVED RESULTS" : "RESULTS PREVIEW"}</span><h2>{results.length} <small>invoice keys reviewed</small></h2></div><button className="secondary-button" onClick={onExport}><ArrowDownToLine size={16}/> Export workpaper</button></div><div className="metric-grid compact-metrics"><Metric label="Exact matches" value={String(results.filter(r=>r.category==="exact_match").length)} change="All compared fields align" icon={<Check/>} tone="green"/><Metric label="Partial matches" value={String(results.filter(r=>r.category==="partial_match").length)} change="Review differences" icon={<SlidersHorizontal/>} tone="amber"/><Metric label="Missing / duplicate" value={String(results.filter(r=>r.category!=="exact_match"&&r.category!=="partial_match").length)} change="Manual review required" icon={<AlertCircle/>} tone="purple"/></div><section className="panel table-panel"><div className="toolbar"><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search invoice or GSTIN" aria-label="Search reconciliation results"/></div><label className="filter-select"><Filter size={15}/><select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter results"><option value="All">All results</option>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div><div className="table-scroll"><table><thead><tr><th>INVOICE</th><th>SUPPLIER GSTIN</th><th>GSTR-2B VALUE</th><th>PURCHASE VALUE</th><th>CLASSIFICATION</th></tr></thead><tbody>{shown.map(r=><tr key={r.id}><td><strong>{r.gstr2b?.invoiceNumber??r.purchase?.invoiceNumber}</strong><small className="cell-sub">{r.gstr2b?.invoiceDate??r.purchase?.invoiceDate}</small></td><td className="mono">{r.gstr2b?.supplierGstin??r.purchase?.supplierGstin}</td><td>{r.gstr2b?money(r.gstr2b.taxableValue):"—"}</td><td>{r.purchase?money(r.purchase.taxableValue):"—"}</td><td><span className={"result-pill "+r.category}>{labels[r.category]}</span><small className="cell-sub">{r.explanation}</small></td></tr>)}</tbody></table>{shown.length===0&&<div className="empty-state">No results match this filter.</div>}</div><div className="table-foot">Ruleset demo-v0.1 · Numeric tolerance ₹0.01 <span>Results are workpaper classifications, not tax conclusions.</span></div></section></div>;
}
function Exceptions({cases,setCases,serverMode,members,canAssign,onAssign,onStatusChange}:{cases:CaseItem[];setCases:React.Dispatch<React.SetStateAction<CaseItem[]>>;serverMode:boolean;members:TeamMember[];canAssign:boolean;onAssign?:(id:string,userId:string|null)=>void;onStatusChange?:(id:string,status:CaseItem["status"])=>void}) {
  const [filter,setFilter]=useState("All");
  const [search,setSearch]=useState("");
  const visible=cases.filter(c=>(filter==="All"||c.status===filter)&&(c.client+" "+c.invoice+" "+c.issue).toLowerCase().includes(search.toLowerCase()));
  function cycle(id:string){const item=cases.find(c=>c.id===id);if(!item)return;const status:CaseItem["status"]=item.status==="Open"?"In review":item.status==="In review"?"Resolved":"Open";if(onStatusChange)onStatusChange(id,status);else setCases(prev=>prev.map(c=>c.id===id?{...c,status}:c));}
  return <section className="panel table-panel"><div className="toolbar"><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search exceptions" aria-label="Search exceptions"/></div><label className="filter-select"><Filter size={15}/><select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter exceptions"><option>All</option><option>Open</option><option>In review</option><option>Resolved</option></select></label></div><div className="exception-list">{visible.map(c=><div className="exception-item" key={c.id}><div className="exception-alert"><AlertCircle size={18}/></div><div className="exception-info"><div><strong>{c.invoice}</strong><span className="muted-id">{c.id}</span></div><p>{c.client} · {c.issue}</p><small>Assigned to {c.owner}</small>{canAssign && onAssign && <select aria-label={"Assignee for "+c.invoice} value={c.assignedUserId ?? ""} onChange={e=>onAssign(c.id,e.target.value || null)}><option value="">Unassigned</option>{members.map(member=><option key={member.user_id} value={member.user_id}>{member.email ?? member.user_id.slice(0,8)}</option>)}</select>}</div><div className="exception-value"><strong>{money(c.amount)}</strong><small>{serverMode ? "Taxable value difference" : "Reference amount"}</small><StatusPill value={c.status}/></div><button className="secondary-button small-button" onClick={()=>cycle(c.id)}>{c.status==="Open"?"Start review":c.status==="In review"?"Resolve":"Reopen"}</button></div>)}</div><div className="table-foot">Status changes are saved to the workspace when signed in; demo changes stay in this browser. <span>{cases.filter(c=>c.status==="Resolved").length} resolved</span></div></section>;
}
function Reports({results,cases,period,serverMode,clientName,onExport}:{results:MatchResult[];cases:CaseItem[];period:string;serverMode:boolean;clientName?:string;onExport:()=>void}) {
  const total=results.length||1; const exact=results.filter(r=>r.category==="exact_match").length; const partial=results.filter(r=>r.category==="partial_match").length; const missing=results.filter(r=>r.category!=="exact_match"&&r.category!=="partial_match").length;
  const runDescription = results.length ? (serverMode ? "Saved workspace run · deterministic-v0.1" : "Synthetic demo preview · demo-v0.1") : (serverMode ? "Select a client and complete a saved reconciliation run for this period." : "No reconciliation preview exists for this period yet.");
  return <div className="content-stack"><section className="panel report-hero"><div><span className="eyebrow">PERIOD SUMMARY · {monthLabel(period).toUpperCase()}</span><h2>Reconciliation workpaper</h2><p>{clientName ? clientName + " · " : ""}{runDescription}</p></div><button className="primary-button" onClick={onExport} disabled={!results.length}><ArrowDownToLine size={16}/> Export CSV</button></section><div className="report-grid"><div className="panel report-card"><span>INVOICE KEYS</span><strong>{results.length}</strong><small>Compared across both source files</small></div><div className="panel report-card"><span>EXACT MATCHES</span><strong>{exact}</strong><small>{Math.round(exact/total*100)}% of current preview</small></div><div className="panel report-card"><span>NEEDS REVIEW</span><strong>{partial+missing}</strong><small>Includes one-sided and partial records</small></div></div><section className="panel"><div className="panel-heading"><div><h3>Classification breakdown</h3><p>Current preview results</p></div></div><div className="bar-list">{[["Exact matches",exact,"bar-green"],["Partial matches",partial,"bar-amber"],["Missing / duplicate",missing,"bar-purple"]].map(([label,value,cls])=><div className="bar-row" key={String(label)}><div><span>{label}</span><strong>{value}</strong></div><div className="bar-track"><i className={String(cls)} style={{width:(Number(value)/total*100)+"%"}}/></div></div>)}</div></section><section className="panel report-footnote"><ShieldCheck size={19}/><div><strong>Review before relying on this workpaper</strong><p>These classifications compare imported fields only. They do not establish ITC eligibility, tax compliance or filing readiness. A qualified professional must validate rules and source data.</p></div></section><section className="panel panel-heading-inline"><div><h3>Exception workflow</h3><p>{cases.filter(c=>c.status==="Resolved").length} resolved · {cases.filter(c=>c.status!=="Resolved").length} open or in review</p></div></section></div>;
}
function Team({members,error,canManage,isOwner,onUpdate}:{members:TeamMember[]|null;error:string;canManage:boolean;isOwner:boolean;onUpdate:(member:TeamMember,role:TeamMember["role"],status:TeamMember["status"])=>void}) {
  if (members === null) return <div className="content-stack"><section className="panel"><div className="panel-heading"><div><h3>Practice team</h3><p>Sample roles for the demonstration workspace</p></div><span className="demo-tag">DEMO</span></div><div className="team-list">{[["AD","Arjun Das","arjun@example.test","Owner","blue"],["AD","Ananya Das","ananya@example.test","Reviewer","green"],["RS","Rahul Sen","rahul@example.test","Preparer","purple"],["MK","Mira Kapoor","mira@example.test","Viewer","amber"]].map(m=><div className="team-row" key={m[2]}><div className={"profile-avatar "+m[4]}>{m[0]}</div><div><strong>{m[1]}</strong><span>{m[2]}</span></div><StatusPill value={m[3]}/><span className="member-state"><i/> Active</span></div>)}</div></section><section className="panel info-panel"><ShieldCheck size={20}/><div><strong>Demo roles only</strong><p>Configure OIDC and an active workspace to use the server-enforced team directory.</p></div></section></div>;
  return <div className="content-stack"><section className="panel"><div className="panel-heading"><div><h3>Practice team</h3><p>Workspace members and server-enforced roles</p></div></div>{error && <p className="form-hint">{error}</p>}<div className="team-list">{members.map(member=><div className="team-row" key={member.user_id}><div className="profile-avatar blue">{(member.email||"U").slice(0,2).toUpperCase()}</div><div><strong>{member.email||"Workspace member"}</strong><span>{member.user_id}</span></div>{canManage ? <><select aria-label={"Role for "+(member.email||member.user_id)} value={member.role} disabled={member.is_current_user} onChange={e=>onUpdate(member,e.target.value as TeamMember["role"],member.status)}><option value="owner" disabled={!isOwner}>Owner</option><option value="admin" disabled={!isOwner}>Admin</option><option value="reviewer">Reviewer</option><option value="preparer">Preparer</option><option value="viewer">Viewer</option></select><select aria-label={"Status for "+(member.email||member.user_id)} value={member.status} disabled={member.is_current_user || (!isOwner && member.role === "owner")} onChange={e=>onUpdate(member,member.role,e.target.value as TeamMember["status"])}><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></> : <><StatusPill value={member.role}/><span className="member-state">{member.status}</span></>}</div>)}</div></section><section className="panel info-panel"><ShieldCheck size={20}/><div><strong>Access changes are audited</strong><p>Role and membership updates are checked by the API. Administrators cannot grant owner or admin privileges.</p></div></section></div>;
}
function SettingsPage({serverMode,workspaceName,role}:{serverMode:boolean;workspaceName:string;role:string}) { const [compact,setCompact]=useState(false); useEffect(() => { document.documentElement.dataset.compactTables = compact ? "true" : "false"; return () => { delete document.documentElement.dataset.compactTables; }; }, [compact]); return <div className="content-stack"><section className="panel settings-section"><div className="panel-heading"><div><h3>Workspace preferences</h3><p>Display preferences apply in this browser</p></div></div><div className="setting-row"><div><strong>Practice name</strong><span>{workspaceName}</span></div><span className="readonly-tag">{serverMode ? "Workspace" : "Demo setting"}</span></div><div className="setting-row"><div><strong>Workspace role</strong><span>{role}</span></div><span className="readonly-tag">{serverMode ? "Server assigned" : "Demo role"}</span></div><div className="setting-row"><div><strong>Default financial year</strong><span>April–March</span></div><span className="readonly-tag">Calendar rule</span></div><div className="setting-row"><div><strong>Compact tables</strong><span>Reduce row spacing in data tables</span></div><button className={"toggle "+(compact?"on":"")} role="switch" aria-label="Compact tables" aria-checked={compact} onClick={()=>setCompact(v=>!v)}><i/></button></div></section><section className="panel info-panel"><ShieldCheck size={20}/><div><strong>{serverMode ? "Workspace security status" : "Demo security boundary"}</strong><p>{serverMode ? "Sign-in, active membership checks, role authorization, tenant-scoped database policies and audit events are implemented. Live provider configuration, production database review, file scanning, retention controls and independent security acceptance are still required." : "This demo uses fabricated records in browser storage. It does not authenticate users or provide server-side access controls."}</p></div></section></div>; }
