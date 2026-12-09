# MCQLala security audit

The remediation covers six confirmed source findings (three high, three medium). The production dependency audit fell from 12 advisory entries to zero. The full lockfile still has 23 moderate development dependency entries. The changes are local and require staging and owner approval before release.

## Scope and method

Baseline commit `231a115a91867d0744b5d9117ad5fc705cfe6790`. MCQLala uses a static HTML, CSS and JavaScript frontend on Vercel, an Express backend on Render that also serves catalog HTML, MongoDB through Mongoose, JWT account sessions, CSRF protection, SMTP recovery, and public PDF resources. Reviewed account and admin routes, quiz creation and scoring, question visibility, recovery, backups, PDFs, visitor analytics, dependencies, static caching and headers, and deployment configuration. Evidence comes from source review, ordinary public HTTP header checks, dependency and secret reports, and local tests with synthetic data. Severity reflects application impact and the access needed to reach a vulnerable path.

| ID | Severity | Source finding and impact | Local remediation |
| --- | --- | --- | --- |
| MCQ-01 | High | Recovery stored live reset tokens in account documents and completed resets without an atomic consume or session invalidation. Database access could expose reset credentials and old authenticated sessions could survive a reset. | Digest storage, atomic consume, account session version and generic recovery responses. |
| MCQ-02 | High | Rate limiting keyed on a caller-controlled forwarded header and request path. The application could fail to enforce its intended abuse budgets. | Express-managed client IP with explicit trusted hops, IPv6 normalization and route-independent shared budgets. Staging must verify hops. |
| MCQ-03 | High | The legacy score endpoint accepted client-supplied results. Fabricated scores could affect leaderboard integrity. | Both score routes require server-verified practice completion. Historical entries retained. |
| MCQ-04 | Medium | Static recovery responses lacked explicit no-store and no-referrer protection. Shareable links and intermediate storage could expose reset tokens. | Applied explicit restrictions on both hosting paths. |
| MCQ-05 | Medium | Production restore was reachable by an administrator without an operational enable flag. An accidental invocation could replace collections. | Explicit recovery opt-in, private backup access and input checks. |
| MCQ-06 | Medium | Browser PDF rendering interpolated stored filenames into HTML and legacy delivery trusted filesystem metadata. This created script and local-file boundary risk. | DOM text rendering and validated links, regular-file and PDF signature checks. |

Further hardening includes public error redaction, a smaller administrator account-list response, bounded visitor analytics, safer mail transport, Vercel response headers, no-cache API errors and automated checks. [Implementation and compatibility notes](SECURITY_FIXES.md)

## Remaining risks and limits

- Historical leaderboard records retain their existing trust level. Future public practice completions stay outside competitive rankings. Review any historical cleanup separately with an approved policy and backup.
- Rate limits are process-local and require a verified proxy boundary. Multiple backend instances need a shared limiter or edge policy. Recovery responses have the same body, but mail delivery can still affect response time.
- Existing backups may contain plaintext documents and retained historic reset tokens. Restrict access, encrypt protected copies, and apply retention. The application restore can partially apply if a later collection fails. Use provider snapshots for production disaster recovery.
- The Vercel frontend still needs a staging CSP report-only pass for inline scripts, analytics and integrations. Existing private browser token handling and admin MFA need a separate migration and review.
- Production cloud IAM, DNS configuration, origin reachability, MongoDB network/users and snapshots, SMTP delivery, hosted CI, alert delivery and current browser performance require owner-side or staging evidence. Two historical secret-detector hits in unit-test files were identified as test JWT signing values. Those tests now generate keys at runtime. Secret detection is limited to the scanned repository and scanner rules.

References for the review. [OWASP Top 10](https://top10.owasp.org/) · [OWASP ASVS](https://asvs.owasp.org/) · [OWASP API Security](https://owasp.org/projects/api-security-project/)
