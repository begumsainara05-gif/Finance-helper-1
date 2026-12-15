# Initial threat model

| Asset | Threat | Required control |
|---|---|---|
| Tenant records | Cross-organization IDOR | Server authorization, transaction-scoped RLS, negative tests |
| Sessions | Forged/replayed tokens | OIDC validation, short sessions, revocation |
| Uploaded files | Malware/parser exploit | Private quarantine, size/type limits, scanner, isolated parser |
| Exports | Unauthorized bulk disclosure | Reauthorize every export, audit, bounded output |
| Browser | XSS/token theft | CSP, output encoding, secure session design, no secrets in localStorage |
| Background jobs | Tenant context loss | Explicit tenant-bound job payload, re-resolve membership, isolation tests |
| Logs | PII/financial data leakage | Structured redaction, access controls, retention limits |
| Backups | Unauthorized restore/access | Encryption, key separation, restore drills, least privilege |

Current frontend localStorage is demonstration-only and is not suitable for sensitive records or session tokens. The current API preview is stateless and does not implement identity or tenant authorization. This threat model is an initial design artifact, not a security assessment.
