# Security deployment and rollback

## Release prerequisites

1. Keep GitHub auto-deploy pointed at its current production branch. Review the changes on a separate branch and require owner approval before merging into the deployment branch.
2. Confirm staging and Render use maintained Node 24 and install from the lockfile. Keep staging isolated from production MongoDB, mail credentials, storage and cookies. Point the Vercel preview's backend rewrites at the staging backend. Verify the GitHub security workflow passes.
3. Record known-good Render and Vercel deployment IDs and the baseline Git revision `231a115a91867d0744b5d9117ad5fc705cfe6790`. Take an encrypted provider snapshot, record its recovery point, and verify restore access and a recovery drill in isolation.
4. Verify `NODE_ENV=production`, the private `MONGODB_URI` and `JWT_SECRET`, the intended `FRONTEND_URL` and any extra `CORS_ORIGIN` entries. Confirm SMTP credentials and TLS delivery when recovery or contact email is enabled. Keep `ALLOW_DATABASE_RESTORE=false` for normal operations.
5. Set `TRUST_PROXY_HOPS` only after verifying the number of trusted hops on each reachable ingress and whether a shorter direct path exists. The default is zero. Without a verified provider-specific configuration, a proxy can share a rate budget across users. Validate the deployment path through both services before release. [Express proxy guidance](https://expressjs.com/guide/behind-proxies/) · [Vercel forwarded headers](https://vercel.com/docs/headers/request-headers)

No data migration or backfill is required. Existing accounts without a stored session version behave as version zero. No mandatory credential rotation was identified in the scanned source. Production database and mail credential validity still need owner verification.

## Staging and release sequence

- Test signup, login, password change, password recovery through an isolated inbox, rejection of a reused reset token, old-session invalidation, admin access and content editing. Verify student and admin sessions separately.
- Test practice, per-topic custom test counts, saving answers, scoring after submit, guest transfer, account history, question links, sitemap and robots. Check PDFs, mobile navigation, SEO headers and the home and user guide. Test rate limits using ordinary staging requests from separate clients and confirm audit and outage alert recipients.
- Record comparable latency and error rates for API, content and quiz routes. Confirm Vercel header and rewrite order, reset no-store/no-referrer, attempt noindex and API no-store. Confirm no unintended staging indexing.
- After owner approval, deploy Render and verify database readiness and app smoke checks. Deploy the matching Vercel release and exercise the same paths through the public proxy. If automatic deployment prevents sequencing, coordinate provider release controls before merging.
- Verify HTTPS redirects, public catalog routes, health, reset header behavior, and normal quiz and email traffic. Monitor 4xx/5xx, saturation, MongoDB errors and delivery failures. Escalate unexpected private content visibility or score integrity failures immediately.

## Rollback and emergency recovery

Revert the reviewed application change on the deployment branch through the usual GitHub review process, or use the known-good provider release controls. Roll back the relevant environment changes with the matching revision. Keep production restore disabled and keep database and frontend releases aligned. Recheck health, quiz submission and account behavior after any rollback.

Prefer a forward patch for credential or authentication problems. A pre-remediation build does not enforce session versions and cannot consume newly hashed recovery tokens. If an emergency rollback is necessary, coordinate invalidation of affected sessions and reissue reset links. Reverting also reopens legacy score submission unless it is temporarily blocked at the edge. An application rollback does not require restoring stored educational content or account data.

If data restoration is separately approved, stop writes for the affected service, validate the selected encrypted snapshot, restore into an isolated database and verify users, subjects, questions, attempts and documents before any controlled cutover. The application restore route is opt-in in production and can partially replace collections on failure. Close any recovery window immediately after use.
