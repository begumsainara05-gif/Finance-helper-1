# System architecture
Modular monolith: React web client → versioned FastAPI API → application/domain services → repository interfaces → PostgreSQL. File intake uses quarantine, validation and scanning before parsing/commit. Background workers own bounded asynchronous tasks. Object storage is private and encrypted.

Processing lifecycle: authorize → quarantine → validate type/size/schema → scan → parse to staging → show preview/errors → human confirms → commit canonical records → enqueue reconciliation → persist immutable run/results → review exceptions → export audited workpaper.

Use idempotency keys, immutable run inputs, bounded retries, visible failure states, transactional changes, versioned migrations and recovery tests. Development, CI, staging and production are isolated; use synthetic fixtures only outside production.
