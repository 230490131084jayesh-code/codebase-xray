# Codebase X-Ray

Static analysis + AI-powered intelligence for a codebase: detects language and
backend framework, maps routes/models/middleware, builds a dependency graph,
flags dead code / security / performance issues, matches frontend API calls to
backend routes, and lets you chat with Claude about what it found.

## Structure

- `backend/` — Node/Express API. Upload a zipped codebase, get back a full
  analysis (report, graph, security/performance findings, API mapping).
- `frontend/` — React (Vite) dashboard: health report, dependency graph,
  generated API docs, and a chat panel.

## Running it

### 1. Backend

```bash
cd backend
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY (needed for chat + AI-written docs;
# everything else works without it)
npm install
npm run dev
```

Backend runs on `http://localhost:4000`.

**Using two separate API keys (optional):** by default, one `ANTHROPIC_API_KEY`
powers both the chat panel and AI-written docs. If you want them billed or
rate-limited independently — say, a different Anthropic account for each —
set `ANTHROPIC_API_KEY_CHAT` and/or `ANTHROPIC_API_KEY_DOCS` in `.env`. Each
falls back to the shared `ANTHROPIC_API_KEY` if not set, so you can set just
one of them without touching the other feature.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies `/api/*` to the backend
(see `vite.config.js`).

### 3. Use it

1. Zip the codebase you want to analyze (must contain source files directly,
   e.g. `zip -r myapp.zip . -x "node_modules/*" ".git/*"`).
2. Drop the `.zip` onto the Codebase X-Ray upload screen.
3. Explore the **Health report**, **Dependency graph**, **API docs**, and
   **Ask the codebase** chat panel.

### 4. Run the smoke test (optional but recommended)

```bash
cd backend
npm install
npm test
```

This runs the real analyzer pipeline (Express analyzer, dependency graph,
dead-code detector, security/performance scanners, frontend↔backend API
mapping) against a small bundled fixture app in `backend/test/fixtures/`
and asserts on the output — e.g. that a mounted router's prefix gets applied
to its routes, that a hardcoded secret and a SQL-concatenation vulnerability
are flagged, and that an orphaned file is correctly identified as dead code.
Good first thing to run after making analyzer changes.

## Deploying frontend and backend to Vercel

Create two Vercel projects from this repository:

1. **Backend:** Set the Root Directory to `backend`. Vercel detects the
   Express app. Add an Upstash Redis integration and make sure the backend
   has `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (the legacy
   `KV_REST_API_URL` and `KV_REST_API_TOKEN` names are also accepted). Add
   `ANTHROPIC_API_KEY` if you want AI chat and docs. The backend uses `/tmp`
   for temporary scan files on Vercel. Check
   `https://<backend-deployment>/api/health` after deployment.
2. **Frontend:** Set the Root Directory to `frontend`, select Vite, and use
   `npm run build` with `dist` as the output directory. Set
   `VITE_API_BASE_URL` to the backend deployment origin, without a trailing
   slash or `/api`, then redeploy the frontend.

Scan sessions are compressed and stored in Upstash for 24 hours; one
compressed session is limited to 8 MB. Vercel Functions can still have cold
starts and request/runtime limits. GitHub URL scanning avoids sending a ZIP
through the frontend function request, while direct ZIP uploads may be
limited by Vercel's request-size limits.

## What's implemented

- **Detectors**: language breakdown by file extension/size; framework
  detection via manifest files (`package.json`, `requirements.txt`, `Gemfile`,
  `pom.xml`/`build.gradle`) with an import-sniffing fallback.
- **Framework analyzers** (factory pattern, `BaseAnalyzer` interface):
  Express, FastAPI, Django, Rails, Spring — each extracts routes, models,
  middleware, and entry points via regex-based static analysis (no AST
  parser dependency, so it's fast and dependency-light, at the cost of
  missing some dynamically-constructed routes).
- **Dependency graph**: resolves relative imports/requires between files.
- **Dead code detector**: orphan files (nothing imports them, not an entry
  point) + a heuristic unused-export check.
- **Security analyzer**: pattern rules for hardcoded secrets, SQL string
  concatenation, `eval`, wildcard CORS, disabled TLS verification, debug
  mode left on, unvalidated request input.
- **Performance analyzer**: N+1-query-in-loop, sync fs calls, `SELECT *`,
  unpaginated queries, nested loops.
- **Frontend API scanner + mapping engine**: finds `fetch`/`axios` calls in
  frontend source, normalizes paths, and matches them against detected
  backend routes — surfacing both orphaned frontend calls and unused
  backend routes.
- **Graph builder**: unifies all of the above into one node/edge graph for
  the force-directed visualization.
- **Docs generator**: structural markdown docs from route data, optionally
  enriched with Claude-written plain-English descriptions per route.
- **Chat**: keyword-search over source files pulls relevant snippets into
  context, then Claude answers questions grounded in the actual analysis.

## Known limitations (by design, given regex-based analysis)

- Dynamically constructed routes (e.g. building a path string at runtime)
  won't be detected.
- The dead-code and unused-export checks are heuristics, not a real
  reachability analysis — treat flagged items as "worth a look," not gospel.
- Local development uses in-process session storage. Vercel deployments use
  Upstash Redis so analysis sessions are available across function calls.
- Router mount-prefix resolution (e.g. `app.use('/api/users', router)`)
  is implemented for Express and covered by the smoke test; the other four
  framework analyzers (FastAPI, Django, Rails, Spring) extract routes at
  face value and don't yet chase equivalent prefix/include patterns
  (`APIRouter(prefix=...)`, `include(...)`, Rails `namespace`/`scope`, etc.).
  Worth adding if you lean on those frameworks.
- The backend pipeline (Express analyzer, dependency graph, dead-code,
  security/performance analyzers, API mapping, graph builder, report
  generator) was verified end-to-end with a real fixture app and passing
  assertions — see `backend/test/smoke.js` and `npm test`. The frontend
  couldn't be `npm install`'d / built in this sandbox (no network access);
  the React code follows standard, previously-verified patterns, but run
  `npm install && npm run dev` locally to confirm it builds clean before
  relying on it.
