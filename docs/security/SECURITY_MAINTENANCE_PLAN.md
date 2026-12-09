# Security maintenance plan

| Cadence | Owner | Action |
| --- | --- | --- |
| Daily | Hosting operator | Review uptime, auth and reset error rates, unusual admin actions, API 429 and 5xx rates, MongoDB saturation, backup completion and SMTP failures. Restrict log access and keep identifiers out of alert payloads. |
| Weekly | Maintainer | Review dependency advisories and automated check results. Patch compatible updates in a branch, run the full suite, and verify the production lockfile again. Triage the 23 moderate development entries and assign an owner to toolchain upgrades. |
| Monthly | Maintainer and hosting operator | Review new public routes, privilege and ownership checks, bot limits, upload rules, cache headers, and private content indexing. Confirm that protected paths are excluded from public sitemaps. Review actual data retention and remove expired data through approved workflows. |
| Quarterly or after role changes | Site owner | Review GitHub, Vercel, Render, MongoDB, email and DNS access. Remove inactive access and require MFA where supported. Confirm the production database account and network allowlist reflect deployed services. |
| Monthly and before high-risk releases | Database owner | Verify protected snapshots and practice an isolated restore. Document duration, data checks, and whether recovery-point and recovery-time objectives were met. |

## Credentials and incident response

Keep secrets in the provider's restricted secret storage. When rotating a database or mail credential, add the replacement, deploy and verify it, then revoke the old credential. Rotate JWT signing material only with a coordinated account-session plan because users may have to sign in again. For a suspected exposure, revoke affected credentials promptly and review associated audit events. Keep secret values and user records out of issue trackers and logs.

For an incident, record the time and affected services, assign an incident owner, restrict the affected route or account if needed, preserve relevant logs and a protected snapshot, and assess impact. Repair through a reviewed release, verify recovery against the deployment runbook, notify affected parties according to applicable obligations, and record follow-up actions. Establish a monitored private security contact; acknowledge good-faith reports, agree on a disclosure timeline, and request only the minimum information needed to investigate.

Prioritize administrator MFA, centralized audit and alerts, encrypted provider backups, a shared rate limit store if backend capacity grows, privacy retention review and staged frontend CSP. Review the deployment runbook after every material hosting or access-control change. [Release and recovery runbook](SECURITY_DEPLOYMENT_AND_ROLLBACK.md)
