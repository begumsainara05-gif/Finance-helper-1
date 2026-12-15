# API contract (development baseline)
Base path: /api/v1

| Method | Route | Purpose |
|---|---|---|
| GET | /health | Liveness |
| POST | /reconciliation/preview | Stateless deterministic preview |

Preview accepts bounded typed invoice arrays, rejects unknown fields and returns rules_version with explainable results. It does not persist imports or runs and must not receive confidential records.

Planned authenticated resources: organizations, clients, imports, reconciliation-runs, exceptions, exports and audit-events. Implement schemas and server permissions before enabling them.
