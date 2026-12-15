# Data dictionary (initial)

| Entity | Important fields | Notes |
|---|---|---|
| Organization | id, name | Tenant boundary |
| User | id, identity_issuer, identity_subject | External identity mapping; no passwords stored |
| Membership | organization_id, user_id, role, status | Active membership required |
| Client | id, organization_id, display_name, gstin, status | GSTIN format and validation need domain review |
| ImportJob | id, client_id, tax_period, source_kind, status, idempotency_key | Tracks intake lifecycle |
| SourceRecord | import_job_id, source_row_number, raw_values, normalized_values | Preserve source lineage |
| ReconciliationRun | client_id, tax_period, rules_version, input_fingerprint, status | Immutable input/rules snapshot |
| MatchResult | run_id, category, rule_id, explanation | Explainable classification |
| ExceptionCase | run_id, match_result_id, assigned_user_id, status | Human workflow |
| AuditEvent | actor_user_id, action, resource_type, resource_id, metadata | Append-only application history required |

Exact invoice/tax fields and retention periods require CA and legal review before implementation for real records.
