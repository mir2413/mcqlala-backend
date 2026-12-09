# Security test results

## Local test evidence

| Verification | Baseline | Candidate |
| --- | --- | --- |
| Jest regression suite | 139 passed, 8 MongoDB fixture tests skipped, about 2.7 s | 153 passed, 0 failed across 11 suites, about 4.1 s with MongoDB |
| Production npm advisory report | 12 entries: 3 critical, 7 high, 2 moderate | 0 entries |
| Full npm advisory report | 41 entries: 4 critical, 12 high, 25 moderate | 23 moderate entries, zero high or critical |
| Dependency installation | Existing baseline lock | Clean locked installation succeeded, with deprecation warnings for development tooling |
| Secret scan | Two historical generic API-key matches, both test JWT signing values | Zero matches in the exact tracked source snapshot. Tests now generate their keys at runtime. |
| Syntax and configuration | — | Node syntax checks passed on 24 changed JavaScript files. GitHub Actions YAML and Vercel JSON parsed. |

Candidate tests used official Node.js 24.14.0, MongoDB 8.0.40 on loopback, Jest and Supertest on Windows, and disposable synthetic data. npm audit counts are an advisory snapshot by package. Multiple advisory entries may relate to the same underlying issue.

Six new tests cover recovery token hashing and generic responses, token type validation, atomic consumption and session-version invalidation, server-authoritative scores, API oversized body handling and no-store, and explicit proxy hop settings. The eight real MongoDB tests cover quiz snapshots, private answer visibility, guest ownership and account transfer, saved responses and grading, editorial restrictions, catalog display, question links and sitemap inclusion. Public topic study guides and the homepage remain on their existing routes.

The first real MongoDB run failed during Jest's driver handshake. The standalone driver connected successfully. Loading the real Mongoose module outside Jest's VM removed the fixture-specific error and revealed that Mongoose 9 requires explicit permission to use an aggregation-pipeline update. The quiz's server-defined submission pipeline now opts in. The final run passed all eight fixture tests and the rest of the suite.

## Public and deployment evidence

The deployed baseline redirected apex HTTP to HTTPS. Ordinary HTTP checks returned success for the homepage, user guide, subjects, the Stone Age practice page, password reset, the attempt page and API health. SSR pages served defensive headers. The Vercel static reset page lacked explicit no-store and no-referrer. The existing attempt page advertised no-store and noindex. The catalog sitemap included the public Stone Age topic.

The local Express server returned 200 for the homepage, user guide, subjects, robots file, main sitemap, reset page, attempt page and API health. The reset page served no-store and no-referrer, the attempt page served no-store and noindex, and API health served no-store. The frontend is served as static files. The backend starts directly from JavaScript with no compilation step. Local checks cover JavaScript syntax, JSON and application behavior. Vercel build and header application, GitHub Actions execution, a staging inbox, production provider configuration and the cross-provider browser flow require hosted verification.

The baseline and candidate test durations measure different work because the candidate includes real database I/O. Production latency, throughput and visual Web Vitals require a comparable staged measurement. Account requests now check current session version through a database lookup. Monitor authenticated latency and database query volume during staging. No production load test was performed.
