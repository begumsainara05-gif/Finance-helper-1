# Product requirements
## Roles
Owner/admin: workspace, members, clients and settings. Reviewer: review runs, assign work and approve closure. Preparer: import files and resolve assigned work. Client viewer: restricted read-only access to approved client information.

## Primary journey
Create workspace → create client → select client and tax period → upload supported GSTR-2B and purchase-register files → validate schema and duplicates → preview → confirm import → run deterministic reconciliation → inspect field-level explanations → assign exceptions → comment/review → export traceable workpaper.

## Functional requirements
Server-side tenant/client authorization on every request; raw and normalized values retained separately; idempotent imports with visible states; immutable versioned runs; every result links to source rows and explains category; exception changes and exports create audit events; exports enforce caller permissions.

## Non-functional requirements
Responsive accessible UI, encryption in transit/at rest, tenant isolation, safe retries, bounded background processing, backups, redacted logs, monitoring and documented retention.
