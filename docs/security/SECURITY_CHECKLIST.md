# Security checklist

Passed applies to the local candidate or to the specifically named public observation. Pending items are release or maintenance actions. Not Verified requires access or test evidence outside the local audit.

| Control | Status | Evidence or required action |
| --- | --- | --- |
| Authentication and account recovery | Passed | Digest storage, generic responses, atomic consume and versioned sessions covered by source review and route tests. |
| Authorization and private attempts | Passed | Server checks current role. Automated attempt and editorial tests exercise private content boundaries. |
| API input and score integrity | Passed | Server completion required, oversized API body rejected, API cache policy checked. |
| Backend rate policy | Passed | Framework-derived keys and explicit trust setting tested locally. |
| Production client-IP and proxy topology | Pending | Verify through each deployed ingress and directly confirm origin policy. |
| Frontend PDF rendering | Passed | Labels and URLs constructed through DOM APIs with validated identifiers. |
| Browser and device smoke checks | Pending | Exercise mail recovery and PDFs in the staging frontend, including mobile layout. |
| Database network controls and least privilege | Not Verified | Review Atlas or MongoDB hosting controls with owner access. |
| Backup and provider restore drill | Pending | Confirm recovery point, decrypt a copy and restore into a separate staging database. |
| Production dependency advisories | Passed | npm reports zero production entries in the updated lockfile. |
| Full development dependency review | Pending | Triage 23 moderate package entries and plan tooling upgrades. |
| Repository secret review | Passed | Historical scanner matches trace to two test fixtures. |
| Secret storage, rotation and role access | Not Verified | Inspect Vercel, Render, MongoDB, SMTP and GitHub permissions without exporting values. |
| HTTP and HTTPS | Passed | Public redirect and headers sampled. Candidate headers reviewed locally. |
| Production edge header rollout | Pending | Retest both providers and run CSP report-only before static enforcement. |
| Privacy and logging | Passed | New visitor paths drop query and fragment. API errors and audit logs use limited fields. |
| Throughput, uptime alarms and incident routing | Not Verified | Gather hosted metrics and send a staging test alert. |
| SEO route and index protection | Passed | Public sitemap baseline and catalog test coverage. |
| Deployment readiness | Pending | Complete staging, confirm backup and rollback, then obtain approval. |
