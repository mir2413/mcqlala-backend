# MCQLALA Deployment Guide

## Folder Structure

```
├── backend/          # Backend API (Node.js + Express + MongoDB)
│   ├── server.js
│   ├── package.json
│   └── .env          # Add MONGODB_URI here
│
├── frontend/         # Frontend (HTML + CSS + JS)
│   ├── index.html
│   ├── admin.html
│   ├── app.js
│   └── vercel.json   # API proxy config
│
└── README.md
```

---

## Deployment

### 1. Backend → Render
- Upload: `backend/` folder contents
- Start Command: `node server.js`
- Env Variable: `MONGODB_URI=mongodb+srv://your-username:your-password@your-cluster.mongodb.net/?retryWrites=true&w=majority`
- URL Example: `https://mcqlala-backend.onrender.com`

### 2. Frontend → Vercel
- Upload: `frontend/` folder contents
- After deploying, update `vercel.json` with your backend URL:
  ```json
  { "rewrites": [{ "source": "/api/(.*)", "destination": "https://YOUR-BACKEND.onrender.com/api/$1" }] }
  ```

### 3. Domain
- Add `mcqlala.in` in Vercel Settings → Domains
- Update DNS at your domain registrar

## Blueprint implementation

This release retains Express, MongoDB and the static frontend. The repository already contained topic quizzes, an untimed client-side setup flow, PDFs, a profile, CSV imports and administrative question editing. The new custom-test flow uses its own server-scored attempts. Legacy quiz scores continue to use the existing profile and leaderboards.

| Blueprint requirements | Delivered in this release | Dependencies and evidence |
| --- | --- | --- |
| IA-01–04, HOME-01–04 | New homepage and mobile navigation. Public exam guides, official paper links, subject and topic collections, and question search. Homepage test builder and question of the day. | `frontend/index.html`, `frontend/practice.css`, `backend/routes/discovery.js`, `backend/config/examPages.js`. Catalog collections reflect database inventory. Exam guides cite official records, and do not imply syllabus-mapped question coverage. |
| TEST-01–04, ENG-02–04 | Guest and account custom tests. Multi-topic and difficulty filters, balanced unique questions, server timers, answer saving, review marks and retry-safe submission. Results include accuracy, explanations and topic breakdown. Snapshots preserve the exact questions and marking settings. | `backend/routes/attempts.js`, `backend/models/index.js`, `backend/utils/questionBank.js`, `frontend/test-builder.js`, `frontend/attempt-session.js`. Route tests cover guest ownership, CSRF, stale responses, expiration, hidden keys and submission retries. Exam mode requires an approved reserved pool. Advanced modes, sharing, per-question time and offline test downloads remain open. |
| LEARN-01 | Account-owned custom attempt history, continue links and recent performance totals. Legacy history is available in the existing profile. | `frontend/learning-history.js`, `/api/attempts/history`. The MongoDB smoke test checks ownership and history. Exam targets, syllabus coverage and study planning remain open. |
| CMS-01–03 | New and imported questions begin as drafts. An authenticated administrator can review and approve questions with an explanation and source or rights note. Reserved questions have an exam-only audience fixed at creation. Approval checks duplicates and records reviewer and version. | `backend/routes/mcqs.js`, `frontend/admin.html`, `frontend/admin_inline.js`. MongoDB checks draft and reserved visibility. Earlier public questions retain practice visibility until reviewed. Additional roles, editorial audit history, report-question intake, and bulk preview and rollback remain open. |
| SEO-01–04, SEO-06 | Canonical HTML routes, home and breadcrumb structured data, public sitemaps and noindex on account and attempt pages. A canonical topic qualifies for indexing with five distinct public practice questions with valid answer choices. Subject hubs qualify when they link to at least one qualifying topic. Drafts, reserved exam questions and later topic sections remain excluded from the catalog sitemap. | `frontend/index.html`, `frontend/sitemap.xml`, `frontend/robots.txt`, `backend/routes/discovery.js`. MongoDB smoke tests check redirects, sitemaps and public HTML. Search Console and field performance require access or sufficient visitor data. |
| ENG-01, ENG-04 | Additive MongoDB schema and indexes. The service worker allowlists public pages and assets, and removes legacy API caches. REST APIs reuse existing authentication and request protections. | `backend/models/index.js`, `backend/middleware/auth.js`, `frontend/service-worker.js`. Public APIs filter drafts and reserved questions. Authenticated legacy score and badge lookups enforce ownership. |

### Local verification

Use an isolated MongoDB database and a development JWT secret. From `backend/`, install locked dependencies with `npm ci --legacy-peer-deps` and run `npm start`. The single server serves the frontend on `http://localhost:3004`. Run `npm test -- --runInBand` for the routine suite. To include the real database smoke tests, set `MCQLALA_TEST_MONGO_URI` to the address of a dedicated loopback MongoDB instance such as `mongodb://127.0.0.1:37094`. The tests create a fresh database containing synthetic fixtures.

### Staging and rollback

1. Back up the staging database with a MongoDB-native backup or provider snapshot. Use a separate staging database, backend origin and credentials. Point every staging frontend proxy destination in `frontend/vercel.json` at the staging backend.
2. Start the backend before the matching frontend. Confirm that MongoDB creates the attempt ownership and guest expiry indexes plus the unique editorial key index. Existing question and score documents need no backfill.
3. Use the staging admin to approve rights-cleared practice questions with sources and explanations. Approve at least ten distinct reserved questions before testing exam mode. Keep the reserved pool available only through scored attempts and authorized administration. The daily challenge draws from publicly approved questions reviewed before midnight India time.
4. Smoke-test guest practice, account history, exam answer visibility, administration, old links, mobile navigation, sitemaps and redirects on staging. Verify the deployment through the frontend proxy as well as the backend. Obtain owner approval before using production data or releasing.
5. To disable the new attempt workflow, set `CUSTOM_TESTS_ENABLED=false` on the backend and retain the editorial filters. A deployment rollback must retain those filters while draft or reserved documents exist in the collection. Verify restore and rollback with the staging snapshot before release.

### Remaining delivery priorities

1. **P0.** Confirm the exam inventory and content rights. Map official syllabuses to reviewed questions, publish useful regional collections, add fixed mocks and finish the workflow for bulk import review and question corrections. Establish a Search Console and performance baseline.
2. **P1.** Add bookmarks, wrong-answer revision, study plans, consent-based instrumentation, readiness and sharing. Review retention and learning outcomes after launch.
3. **P2/P3.** Validate pricing and educator demand before implementing payments, educator tenancy, advanced AI or national expansion. External outreach, analytics administration and release depend on owner access and approval.
