# Release checklist

## Engineering
- [ ] Main-branch CI green on exact release commit.
- [ ] Dependency lockfile committed and dependency audit reviewed.
- [ ] Backend authentication and active membership checks implemented.
- [ ] Tenant-scoped persistence and negative cross-tenant tests pass.
- [ ] File quarantine, scanning and private object storage implemented.
- [ ] Idempotent import and immutable reconciliation run persistence implemented.
- [ ] Audit history, export authorization and retention controls verified.
- [ ] Monitoring, alerts, backups and restore drill completed.
- [ ] Physical-device, responsive and assistive-technology QA completed.
- [ ] Independent security review completed.

## Domain and governance
- [ ] CA validates supported formats, mapping, rules and edge-case corpus.
- [ ] Privacy notice, terms and retention policy reviewed by qualified Indian counsel.
- [ ] Provider contracts, region, subprocessors and costs reviewed.
- [ ] Adult business owner accepts operational responsibility and authorizes release.

## Release decision
Any unchecked critical item means NO-GO for real data or production onboarding.
