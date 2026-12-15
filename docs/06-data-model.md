# Data model and tenancy
Core entities: Organization, User, Membership, Client, ImportJob, SourceRecord, ReconciliationRun, MatchResult, ExceptionCase and AuditEvent.

Every tenant-owned row carries organization_id. Client-owned rows also carry client_id and composite foreign keys. The browser never chooses authoritative tenant scope. Resolve authenticated identity and active membership on the server, then set transaction-local tenant context. Apply PostgreSQL RLS and test cross-tenant reads/writes, jobs, search and exports.

Preserve raw and normalized values separately. Match results retain source lineage, rule ID/version, run ID and explanation. Runs are immutable. Retention, deletion, backup expiry and legal holds need category-specific policies and legal review.
