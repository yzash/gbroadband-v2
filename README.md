# Globe · SDAL Platform Demo

A locally-run, production-grade demonstration of the **Sense → Decide → Act → Learn**
closed loop for broadband intelligence, built on a realistic synthetic dataset.

> `GLOBE · GOOGLE CLOUD × DEVX LABS · DEMONSTRATION ENVIRONMENT · SYNTHETIC DATA`

The demo proves four things end-to-end:

1. **Sense** — degradation, repair, and demand signals are detected continuously from telemetry.
2. **Decide** — lines and zones are scored, ranked, and explainable ("why this line").
3. **Act** — the platform proposes; an accountable human approves; the action executes with a full audit trail. Nothing runs ungated.
4. **Learn** — approved outcomes feed back: scores re-rank, lift is measured against a holdout.

Retention & Care is the deep flow; Acquisition is the lighter "same loop, different configuration."

## Quick start

```bash
npm install
npm run seed      # generate the deterministic SQLite dataset at ./data/sdal.db
npm run dev       # http://localhost:3000
```

The app auto-seeds on first access if the database is missing, so `npm run dev`
alone works too. Use **Reset demo data** (Overview / Debug) to regenerate at any time.

Designed for **1280×800** and **1440×900** with no horizontal scroll.

## Screens

| Route | Screen |
|---|---|
| `/` | Overview — KPI strip, SDAL loop status, activity feed |
| `/care` | Care & Retention — ranked intervention queue, line "why" drawer, cabinet panel, gated proposals |
| `/acquisition` | Acquisition — build-propensity zone grid, build-tranche proposals |
| `/ask` | Ask — Gemini-Enterprise-styled chat, grounded on the database |
| `/proposals` | Proposals & Audit — status timelines + immutable, exportable audit log |
| `/learn` | Learn — acted-vs-holdout lift chart, learn cycle |
| `/debug/data` | Row counts & key distributions (post-seed sanity check) |

**Roles** (top-right switcher): CX Ops · Planner · Marketing (read-only). Approve/reject
buttons disable with a tooltip when the role lacks authority for that proposal kind — enforced
both client-side and server-side.

## Gemini integration

The Ask surface runs in one of two modes, switchable from the footer:

- **Canned** (default) — responses served from `data/canned.json` with fuzzy matching,
  pre-generated from the same seed. Survives dead wifi; never runs SQL.
- **Live** — the real Gemini API (`@google/generative-ai`) with function-calling over the
  database. Enabled automatically when `GEMINI_API_KEY` is set. On timeout it falls back to
  canned with a toast.

Copy `.env.local.example` to `.env.local` and set:

```
DEMO_MODE=live            # or canned (default)
GEMINI_API_KEY=your-key   # required for live mode
GEMINI_MODEL=gemini-2.0-flash
```

Tools available to the model: `query_queue`, `get_line`, `get_cabinet`, `query_zones`,
`draft_proposal`, and `run_sql`. The model can only **draft** — execution happens exclusively
through the human Approve button. `run_sql` is read-only and guarded (single `SELECT`,
forbidden-keyword rejection, auto `LIMIT 200`, read-only connection, 2s ceiling); the executed
SQL is shown under the answer.

## Deployment (persistent-disk host)

The app writes SQLite at runtime (proposals, audit, learn cycle, reset), so it needs a
host with a **persistent writable disk** — not a read-only serverless filesystem. Point the
`DATA_DIR` env var at the mounted volume; everything else runs as built. (This is why plain
Vercel serverless doesn't fit without a hosted DB.)

**Render** (`render.yaml` included):
1. Push this repo to GitHub, then in Render: **New → Blueprint** and select it.
2. Render provisions a web service + a 1 GB disk mounted at `/var/data` (`DATA_DIR=/var/data`).
3. Optional: set `GEMINI_API_KEY` (and `DEMO_MODE=live`) in the dashboard for live Gemini.

First request seeds the DB into the volume (~5 s), then it persists across restarts.

**Fly.io / Railway / any container host** (`Dockerfile` + `fly.toml` included):
```bash
fly launch --no-deploy          # or set your own app name in fly.toml
fly volumes create sdal_data --size 1 --region sin
fly deploy
fly secrets set GEMINI_API_KEY=... DEMO_MODE=live   # optional, for live mode
```
The container mounts the volume at `/data` (`DATA_DIR=/data`). The same image runs on
Railway (add a volume, set `DATA_DIR` to its mount path).

`DATA_DIR` defaults to `./data` when unset, so local dev is unaffected.

## Tech

Next.js 14 (App Router, TypeScript) · Tailwind (DevX Doctrine tokens) ·
SQLite via `better-sqlite3` (`./data/sdal.db`) · Recharts · `@google/generative-ai`.
No Docker, no external DB, no map SDK — geography is an SVG zone grid.

## Data

`npm run seed` generates from fixed-seed distributions (RNG seed 42): 4 vendors, ~40 zones,
~60 cabinets, ~2,450 lines, 14 days of hourly telemetry, 90 days of ticket history, a 10%
holdout, and historical outcomes. Injected conditions include a degrading cabinet cluster
(on-site), an upstream fiber-cut zone (no dispatch), scattered single-line degradations, and
unserved build zones with one suppressed by an active outage. The file is a real SQLite
database — queryable directly with any SQLite client.
