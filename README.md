# IB Schedule Planner

Interactive timetable planner for IB (International Baccalaureate) programmes. A plan author drags compatible course groupings onto a two-cohort slot grid with live, sub-200 ms constraint validation — replacing the current "algorithm output + manual spreadsheet" workflow.

## Tech Stack

- [Astro](https://astro.build/) v7 — server-first framework with React islands
- [React](https://react.dev/) v19 — interactive UI components (drag-and-drop grid, validation feedback)
- [TypeScript](https://www.typescriptlang.org/) v6 — strict types across the codebase
- [Tailwind CSS](https://tailwindcss.com/) v4 — utility-first styling
- [Supabase](https://supabase.com/) — Postgres persistence + email/password auth
- [Cloudflare Workers](https://workers.cloudflare.com/) — edge deployment runtime (workerd)

## Prerequisites

- [mise](https://mise.jdx.dev/), at least the `min_version` in `mise.toml` — installs every tool below except Docker, at the versions `mise.lock` records: run `mise install` once in the repo
- Node.js 26.12.1 (pinned by `.node-version`)
- [pnpm](https://pnpm.io/) 12.30.1 (pinned by `packageManager`)
- uv, shellcheck, Deno and zizmor (pinned in `mise.toml`; CI installs the same locked versions)
- [Docker Desktop](https://www.docker.com/) — required by the local Supabase stack

## Getting Started

1. Install dependencies:

```bash
pnpm install
```

2. Start the local Supabase stack (first run pulls Docker images):

```bash
pnpm exec supabase start
```

3. Copy the **Publishable** key printed by the CLI and create your env files:

```bash
mkdir -p .envs
cat > .envs/local.vars <<EOF
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<Publishable key from supabase start>
SOLVER_URL=http://127.0.0.1:8000
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
MAILPIT_URL=http://127.0.0.1:54324
APP_ORIGIN=http://localhost:4321
NOTIFIER_MACHINE_PASSWORD=<what you give provision-notifier-user.mjs in step 7>
EOF
```

> `.envs/` is gitignored, so these files are per-machine — this snippet is the only place their contents are specified. `SOLVER_URL` is optional: leave it out and generation dispatch is simply unavailable (`getSolverTransport()` returns `null`). See [Running the solver service](#running-the-solver-service-dev).
>
> The two `TURNSTILE_*` values are Cloudflare's **public** always-pass test keys, for the bot check on `/auth/forgot`. Leave them out and password reset renders "unavailable" (it fails closed). The app accepts a test key only on a loopback host, so they cannot switch the check off anywhere else; production uses a real widget ([`docs/runbooks/email-delivery.md`](docs/runbooks/email-delivery.md)).
>
> The last three turn on the job email (S-310): locally it goes to Mailpit, links to `localhost`, and is sent by a cron signed in as the notifier's machine user. Leave `NOTIFIER_MACHINE_PASSWORD` out and the job email is off: the Generate dialog offers no checkbox and the cron logs `disabled`. **Never put `RESEND_API_KEY` in any `.envs` profile**: it is a production Worker secret, and setting it beside `MAILPIT_URL` is refused. See [Job emails](#job-emails-dev).

4. Activate the local environment profile:

```bash
pnpm env:local
```

5. Run the dev server:

```bash
pnpm dev
```

The app is served at `http://localhost:4321`. Local Supabase Studio is at `http://127.0.0.1:54323` and Mailpit (email capture) at `http://127.0.0.1:54324`.

6. Create your local account in Studio (**Authentication → Users → Add user**, a password of at least 15 characters — [`docs/runbooks/author-provisioning.md`](docs/runbooks/author-provisioning.md)), then make it the stack's first admin:

```bash
node scripts/assign-role.mjs <email> admin
```

7. Create the job-email notifier's machine user, with the password you put in `.envs/local.vars` (at least 15 characters):

```bash
NOTIFIER_MACHINE_PASSWORD='<at least 15 characters>' node scripts/provision-notifier-user.mjs
```

> Repeat steps 6 and 7 after every `pnpm exec supabase db reset`: a reset leaves no users and no roles. From then on, invite other people from the Users page (`/users`; locally their email lands in Mailpit) and change roles there; the script stays for bootstrap and recovery. It needs the local **Secret** key; it takes `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from your shell, or falls back to `.env.test.local`. Since S-403, an account without a role sees only a "no access yet" notice and its own account page.

## Available Scripts

| Script           | Description                                                                |
| ---------------- | -------------------------------------------------------------------------- |
| `pnpm dev`       | Start the Astro dev server (Cloudflare workerd runtime)                    |
| `pnpm build`     | Production build, then asserts `dist/client` holds no Supabase key or host |
| `pnpm preview`   | Preview the production build locally                                       |
| `pnpm lint`      | ESLint (flat config, type-checked)                                         |
| `pnpm lint:fix`  | Auto-fix lint issues                                                       |
| `pnpm format`    | Prettier across the tree                                                   |
| `pnpm env:local` | Switch `.env.local` + `.dev.vars` to local Supabase                        |
| `pnpm env:prod`  | Switch `.env.local` + `.dev.vars` to hosted Supabase                       |
| `pnpm db:types`  | Regenerate `database.types.ts` from the local stack                        |

Gates that live outside pnpm run through mise: `mise run solver:check` (the solver and the task scripts), `mise run functions:check` (the Edge Function) and `mise run actions:check` (zizmor over `.github/**`, pedantic and offline). lefthook runs the last one as a pre-commit hook whenever a workflow, composite action or `dependabot.yml` is staged, so a commit touching `.github/` needs mise installed. Any zizmor finding fails it, as it fails CI (see [CI / CD](#ci--cd)). A finding that is genuinely wrong for this repo is suppressed on its own line with `# zizmor: ignore[<rule>]` and the reason, never by loosening the check.

## Project Structure

The codebase follows [Feature-Sliced Design](https://feature-sliced.design/) (enforced by `pnpm steiger`). Layers import downward only: `app` → `_pages` → `widgets` → `entities` → `shared`.

```
src/
├── app/            # App shell, layouts, global styles
├── _pages/         # FSD page slices (e.g. plan-detail/, courses/, teachers/)
│   └── <slice>/    #   api/ (Supabase), model/ (domain logic + hooks), lib/, ui/
├── widgets/        # Composed read-only UI shared across page slices (timetable-board)
├── entities/       # Business-domain slices (timetable/ — pure read-side scheduling core)
├── shared/         # Reused across slices: api/ (Supabase client), lib/, config/, ui/
├── actions/        # Astro Actions (thin; logic lives in slice model/api)
├── pages/          # Astro file-routing — routes + API endpoints (src/pages/api/)
└── middleware.ts   # Deny-by-default route protection
contracts/          # The frozen TS↔Python generation wire contract (JSON Schema + goldens)
supabase/           # Local Supabase config, migrations, generated seed.sql
data/               # Reference CSV fixtures (not read at runtime)
context/            # Foundation docs (PRD, tech-stack, infrastructure, deploy plan)
public/             # Static assets
wrangler.jsonc      # Cloudflare Workers configuration
```

> The pure two-cohort (dp1/dp2) constraint/validation core lives in `src/entities/timetable/` (shared by the editing board and the read-only perspective views). Editing orchestration (drag state, optimistic placements, hooks) stays in `src/_pages/plan-detail/model/`.
>
> `contracts/generation-wire.schema.json` is owned by neither the TypeScript nor the Python side: both are projections of it, and both suites byte-gate the same golden fixtures. Read [`contracts/README.md`](contracts/README.md) before changing anything on either side of the wire — it is normative for the canonical JSON form and the `formatVersion` policy.

## Environment Profiles

The project uses three profiles across two Supabase targets — **local** (default for development) and **hosted**. Profile files live in `.envs/`, which is gitignored, so each is per-machine; the fourth file there, `campaign.vars`, is the calibration campaign runner's own and is not a profile:

| File                     | Database          | `SOLVER_URL` | What it is for                                                                                             |
| ------------------------ | ----------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| `.envs/local.vars`       | local             | set          | the default dev loop                                                                                       |
| `.envs/prod.vars`        | hosted            | **unset**    | read-only smoke against hosted                                                                             |
| `.envs/prod-solver.vars` | hosted            | set          | the [hosted-solve campaign](#the-hosted-solve-campaign)                                                    |
| `.envs/campaign.vars`    | hosted (or local) | —            | the [calibration campaign runner](#the-calibration-campaign-runner) — **no `pnpm env:*` script copies it** |

Swap with a single command:

```bash
pnpm env:local         # default dev loop
pnpm env:prod          # read-only smoke against hosted Supabase
pnpm env:prod-solver   # hosted data + a solver on this machine — see the campaign section
```

All three write `.env.local` (for `astro dev`) and `.dev.vars` (for `wrangler dev`) so the two dev commands stay in sync. Always run `pnpm env:local` afterwards; `mise run solver:hosted` does it for you on exit.

> **Switching a profile requires a rebuild before `pnpm preview`.** `astro build` snapshots the root `.dev.vars` into `dist/server/.dev.vars`, and both `astro preview` and `wrangler dev` read _that copy_. A stale build keeps the previous profile's transport, silently — which is exactly the trap `mise run solver:tier3` sequences around.

`.envs/prod-solver.vars` carries a fourth key the other two do not — `SOLVER_MACHINE_PASSWORD` — because `mise run solver:hosted` reads this file to configure the solver process. It is harmless in `.env.local`/`.dev.vars`: `astro:env` ignores keys its schema does not declare.

> **Values are bare literals, dotenv-style** — no quotes, no shell escaping, and no `#` (an unquoted dotenv value is cut at the first `#`). The file is never executed as shell: `scripts/solver/hosted.sh` reads keys with `sed`, and `.dev.vars` / `.env.local` are parsed as dotenv. Provision the machine user with a password that avoids `#`, quotes and whitespace and every reader agrees on it.

```bash
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<hosted publishable key>
SOLVER_URL=http://127.0.0.1:8000
SOLVER_MACHINE_PASSWORD=<hosted machine user password>
```

### Why `prod.vars` has no `SOLVER_URL`

Because the two hosted profiles must stay distinguishable, and the hazard is narrower than "leaking a URL into production". `.envs/*.vars` is copied only to `.env.local` and `.dev.vars` — both gitignored, neither deployed; the Worker's own secrets come from `wrangler secret put`, and production reaches the solver through the container binding regardless. The real risk is the other direction: **a developer running locally against hosted data dispatches production jobs to their own laptop**, and a solve interrupted by a closing lid leaves a production row stuck at `running`.

That mode is legitimate — it is the whole point of the campaign below — but it has to be chosen deliberately rather than inherited from a profile. So `prod.vars` stays the read-only smoke, and the dispatching variant is a separate, louder command.

## Running the solver service (dev)

The daily loop runs the CP-SAT solver as a **native process** — no container, no image, and `pnpm dev` / `pnpm preview` never touch Docker (`dev.enable_containers: false` in `wrangler.jsonc`). Two heavier tiers exist for the things a native process cannot prove. Cross-ecosystem commands go through [mise](https://mise.jdx.dev/) (`mise.toml` pins the whole toolchain, and `mise.lock` locks it for developers and CI alike); pnpm scripts stay the JS-side canon and never gain a solver step.

| Tier                         | Command                                        | Docker | What only this tier proves                                                      |
| ---------------------------- | ---------------------------------------------- | ------ | ------------------------------------------------------------------------------- |
| **1 — native**               | `mise run solver:dev`                          | no     | the daily loop; also what CI's integration lane runs                            |
| **2 — image**                | `mise run solver:image:build` + `:image:smoke` | yes    | the **image** is correct: `contracts/` resolves, uvicorn binds `0.0.0.0`, amd64 |
| **3 — container in workerd** | `mise run solver:tier3`                        | yes    | the **binding** path: `env.SOLVER`, a real container start, `containerFetch`    |

Tiers 1 and 2 both dispatch over a URL, so neither exercises the Durable Object binding at all — that is what tier 3 is for, and why it exists despite being the slowest. Separately, the [hosted-solve campaign](#the-hosted-solve-campaign) points tier 1 at the **hosted** database.

> Every task body lives in `scripts/solver/*.sh`; `mise.toml` is the catalog (a `description`, a `dir` and a one-line `run`). Those scripts are POSIX sh, open with `set -eu`, self-locate to the repo root, and are shellcheck-gated by `mise run solver:check` and CI's `verify` job — shellcheck 0.11.0, from `mise.lock` in both.

### Tier 1 — native (the default)

One-time, per local database: create the machine Auth user the service signs in as.

```bash
SOLVER_MACHINE_PASSWORD='<strong-password>' node scripts/provision-solver-user.mjs
```

The password must be **at least 15 characters**: the local Auth floor (`minimum_password_length` in `supabase/config.toml`) refuses anything shorter, and the script has no check of its own. A stack started before that floor landed needs `pnpm exec supabase stop && pnpm exec supabase start` to pick it up.

Then, with the Supabase stack up:

```bash
mise run solver:dev     # uvicorn on :8000 — needs the env trio below
mise run solver:test    # pytest (engine + contract + HTTP wrapper)
mise run solver:check   # ruff + mypy --strict + shellcheck on scripts/solver — the same gates CI's solver and verify jobs run
```

`solver:dev` reads three variables from **your shell**, and **none of them is privileged** — no secret key, no service-role key (see [`docs/runbooks/solver-credential.md`](docs/runbooks/solver-credential.md)):

| Variable                  | Value                          |
| ------------------------- | ------------------------------ |
| `SUPABASE_URL`            | `http://127.0.0.1:54321`       |
| `SUPABASE_KEY`            | the **publishable** key        |
| `SOLVER_MACHINE_PASSWORD` | whatever you provisioned above |

Two of the three are already in `.envs/local.vars`, so the usual incantation is:

```bash
set -a; . .envs/local.vars; set +a
export SOLVER_MACHINE_PASSWORD='<what you provisioned>'
mise run solver:dev
```

The task **refuses to start** without all three. That guard lives in the launcher script (`scripts/solver/dev.sh`), not the service, on purpose: the service itself boots happily unconfigured, because `/health` must answer on a bare container before secrets are wired. On a developer's machine that same tolerance is a trap — uvicorn looks healthy, and every dispatch is refused with a **503** (`solve` refuses work on an unconfigured service, so the row is marked `failed` and the clone deleted rather than left wedged at `queued`) — a loud failure, but one that costs a build and a click each time. A correctly configured start logs its effective settings and the credential check:

```
solver service starting: workers=8 max_concurrent_jobs=1 stage_targets=<none> stage_budget_s=<engine-default> mode_a_budget_s=<engine-default> ... credential_configured=True wire_contract=loaded
startup credential check passed: the access token carries role=solver_job_writer
```

That second line is a **fail-closed gate**, not decoration: if the Custom Access Token Hook is off, Auth silently issues `role: authenticated`. Since S-403 that token reaches **no data**: every human-facing policy asks for an app role, and the machine user holds none. So the solver could not claim a single job, and the service refuses to start rather than run with it.

Optional: `SOLVER_WORKERS` (default `8`, pinned for reproducibility — never auto), `SOLVER_MAX_CONCURRENT_JOBS` (default `1`; further dispatches get a 503), `SOLVER_LOG_LEVEL` (default `INFO`), `SOLVER_STAGE_TARGETS` (default empty) and the two ladder budgets `SOLVER_STAGE_BUDGET_S` / `SOLVER_MODE_A_BUDGET_S` (default: unset).

`SOLVER_STAGE_TARGETS=tier=value[,tier=value]` — e.g. `3=95,6=900` — stops those ladder stages as soon as the objective reaches the value instead of burning the whole budget; the stage records `stoppedBy: "target"`. Tiers outside 2–10 and malformed entries are dropped with a complaint on stderr rather than refusing to start. **Left unset, behaviour is exactly what it was before S-303**, and production forwards the key empty on purpose: a target is an objective VALUE, so it belongs to a catalog and a planning season rather than to a deployment constant.

`SOLVER_STAGE_BUDGET_S` and `SOLVER_MODE_A_BUDGET_S` are the ladder's time allowances in seconds — one per polishing stage, one for the tier-1 completeness solve that precedes them. **Unset means the engine's own default**, and this is the one place that phrasing is literal: the runner does not pass the field at all, so the literals in `SolveConfig` (`services/solver/src/cpsat_engine/solve.py`) stay the single source of truth and no second copy exists to drift. A malformed or non-positive value degrades back to unset with a complaint, like every other knob here. Setting `SOLVER_STAGE_BUDGET_S=5` is the cheapest way to watch a full ten-stage ladder locally.

> **Production's values live in the Worker, not here.** `src/solver-container-env.ts` pins `CONTAINER_STAGE_BUDGET_S`, `CONTAINER_MODE_A_BUDGET_S` and `CONTAINER_STAGE_TARGETS` and forwards all three into the container, so the deployed configuration is visible in the repo and the container's startup line proves which values a run actually used. A change to one of those constants is a Worker-only deploy and takes effect **at the container's next cold start** — a warm container keeps solving under the values it booted with. Since S-308 they are 240 s stages and 60 s of Mode A on 4 workers, chosen from 13 production runs (`context/archive/2026-09-03-production-calibration-campaign/`, 2026-10-07). The standing rule still binds: an M-series number must never become a container's budget (see the campaign note below).

Endpoints: `GET /health` (dependency-free) and `POST /jobs/{jobId}/solve`, which takes an unmodified contract `SolveRequest`, answers **202**, and reports the outcome by advancing the `generation_jobs` row — the database is the only status channel. Since S-303 the row advances **per ladder stage**: two `running → running` writes per stage (which tier is running; then the transcript so far plus the incumbent `checkpoint` when the stage solved), each renewing `heartbeat_at`. That is what `/plans` polls to show live progress. To exercise the whole chain end to end:

```bash
# the transport alone (queued → running → succeeded), and the full S-301 slice
# (Generate → solve → server-side oracle → id translation → board on the proposal plan)
SOLVER_URL=http://127.0.0.1:8000 pnpm test:integration src/test/solver-transport.integration.test.ts
SOLVER_URL=http://127.0.0.1:8000 pnpm test:integration src/test/generation-proposal.integration.test.ts
```

> Running the **whole** integration lane against the solver needs the job cap raised, because those
> are two suites that dispatch and vitest runs files in parallel: start the service with
> `SOLVER_MAX_CONCURRENT_JOBS=2` (what CI does) or the loser of the race gets a correct-but-unhelpful 503. Both fixtures solve in about a second.

The **E2E** suite needs a solver too, since S-306: `e2e/specs/generation.spec.ts` presses Generate and
waits for the board to land on the proposal plan. Locally that means `mise run solver:dev` up and
`SOLVER_URL` in `.envs/local.vars` — it already is, so `pnpm env:local` is the whole setup:

```bash
mise run solver:dev                            # in one shell, per the env trio above
pnpm test:e2e e2e/specs/generation.spec.ts     # in another
```

Without a solver the spec fails at the Generate click rather than skipping — the dispatch is refused
as "not configured", which is the honest outcome for a lane whose entire subject is that dispatch.
The `SOLVER_URL` value reaches the preview through `.dev.vars`, so a **rebuild** is required after
switching profiles (the standing `.dev.vars` rule — see [Environment Profiles](#environment-profiles)).

### Tier 2 — the container image

Proves the **image**, which the native process cannot: that the Dockerfile reproduces the repo layout `app.py`'s `parents[4]` anchor needs, that uvicorn binds `0.0.0.0` rather than loopback, and that the result is `linux/amd64` (`wrangler containers push` rejects anything else).

```bash
mise run solver:image:build   # ~394 MB, asserts amd64 itself
SOLVER_MACHINE_PASSWORD='…' mise run solver:image:smoke
```

The smoke POSTs a real golden `SolveRequest` and asserts **202** — probing `/health` would not do, because the contract validator **fails open**: with `contracts/` missing from the image, `/health` still answers 200 while every solve 500s. It runs against your local stack via `host.docker.internal`.

> Docker Desktop must be running. On Apple silicon the amd64 image runs under emulation: fine for correctness, **worthless for timing** — never quote a solve duration measured here.

### Tier 3 — the real container inside workerd

The only tier that exercises the production dispatch path: `getSolverTransport()` choosing the **binding** over a URL, `SolverContainer` starting a real container, and `containerFetch` crossing Workers RPC.

```bash
export SOLVER_MACHINE_PASSWORD='<what you provisioned>'
mise run solver:tier3          # TIER3_PORT=8790 to move it off :8787
```

It rewrites `.dev.vars`, rebuilds, then runs `wrangler dev --enable-containers`. **That order is load-bearing** — see the rebuild note under [Environment Profiles](#environment-profiles). Ctrl-C restores `pnpm env:local`. Generate on a local plan, and the POST appears in the container's `docker logs`.

Up to four edits go into `.dev.vars`, all before the build — because **`wrangler dev` builds the Worker's `env` from that file, not from your shell**, and `SolverContainer` can only forward what the Worker actually holds:

- **`SOLVER_URL` removed**, so `getSolverTransport()` falls through to the binding. This is the point of the tier.
- **`SOLVER_SUPABASE_URL` added**, pointing at `host.docker.internal`. The Worker and the container need _different_ Supabase URLs: the Worker runs on the host and reaches the stack at `127.0.0.1`, which inside the container is the container's own loopback — every request refused, the startup check kills the process, and `startAndWaitForPorts` times out 45 s later.
- **`SOLVER_MACHINE_PASSWORD` added** from your shell. In production this is a Worker secret (`wrangler secret put`); locally it has nowhere else to come from.
- **The campaign's control-surface keys added, when your shell sets them** — `CALIBRATION_WORKERS`, `CALIBRATION_STAGE_BUDGET_S`, `CALIBRATION_MODE_A_BUDGET_S`, `SOLVER_OPS_ALLOWED_EMAILS` — so the cell overrides and `/api/solver/container` can be rehearsed against a real container (e.g. `CALIBRATION_STAGE_BUDGET_S=5 SOLVER_OPS_ALLOWED_EMAILS=you@example.test mise run solver:tier3`).

`SOLVER_SUPABASE_URL` has no production counterpart, and the campaign keys exist there only while a calibration campaign sets them; `SOLVER_MACHINE_PASSWORD` is a required production secret (see below). All are dropped again by the exit trap's `pnpm env:local`.

> **The failure this prevents.** Without the password the container still starts: `settings.py` lets an unconfigured service boot so `/health` answers on a bare container, and the credential check _skips itself_. The container then refuses every dispatch with a **503** — the job is marked `failed` and the clone deleted — so tier 3 proves nothing. (Until 2026-08-18 the unconfigured service _accepted_ the job and the row wedged at `queued`; `solve` now refuses work when unconfigured.) The same applies in production if the Worker is missing the `SOLVER_MACHINE_PASSWORD` secret — which is why setting it is a gate in [`docs/runbooks/solver-credential.md`](docs/runbooks/solver-credential.md), not a formality.

> `wrangler dev` reads the generated `dist/server/wrangler.json` through `.wrangler/deploy/config.json`, so it picks up the container config; `--enable-containers` overrides the committed `dev.enable_containers: false` for that session only. No edit to `wrangler.jsonc` is needed, and none should be made.

### The hosted-solve campaign

Local app + **native** solver against the **hosted** database. It exists to compare plan and policy variations against real current data, cheaply and without spending Cloudflare container time.

```bash
mise run solver:hosted         # SOLVER_HOSTED_CONFIRM=yes to skip the prompt
```

It validates `.envs/prod-solver.vars`, prints a confirmation banner, switches the profile, starts the solver under `caffeinate -i`, builds and previews — and on exit stops the solver and restores `pnpm env:local`.

**Prerequisite:** hosted enablement must be done first (the hook enabled and the hosted machine user provisioned — [`docs/runbooks/solver-credential.md`](docs/runbooks/solver-credential.md) § Hosted enablement). Until then, point `.envs/prod-solver.vars` at the local stack to rehearse the command itself.

Know what it costs before running it:

- **It writes to production.** Generation inserts `generation_jobs` rows, calls `clone_plan` (creating real proposal plans that accumulate), and on delivery applies placements **onto the proposal plan** — never onto the source, which a solve does not write to. It is not a smoke test.
- **Do not let the machine sleep.** The claim CAS filters `status=eq.queued`, so a solve interrupted mid-flight leaves a _production_ row stuck at `running`, unclaimable until S-304 widens it — recovery today is manual SQL against hosted. `caffeinate -i` covers idle sleep, not a closed lid or a flat battery.
- **Timing measured here is invalid.** M-series cores plus 8 workers against the container's 4 give a 3–5× wall-clock difference. The shipped budgets came from S-308's production campaign, and the PRD forbids M-series-derived ones. Board **quality** is target-defined and hardware-independent, so policy comparison is legitimate — but worker count changes _which_ equally-good board comes back, so a local board is not what production would emit. `SOLVER_STAGE_TARGETS` may be set in the shell for a comparison run and is genuinely useful here — a target is an objective VALUE, so which board a target yields is hardware-independent — but the wall clock it saves is not, and no number measured on this machine may become a shipped budget.
- **Real names on your machine.** The solver still sees UUIDs only, but the app renders hosted data. Never commit an export.

### The calibration campaign runner

S-308's production calibration campaign — the cell grid, the lifecycle drill, the renewal observation and the cleanup — runs from one resumable command:

```bash
mise run solver:campaign -- status     # journal only; safe at any moment
mise run solver:campaign -- run        # prompts before writing to production
```

It reads `.envs/campaign.vars` (never copied by a `pnpm env:*` script), drives production only through the app's own actions, switches cells through `CALIBRATION_*` Worker secrets, and keeps a write-ahead journal under `.campaign/` (gitignored) so a closed lid costs nothing. `CAMPAIGN_TARGET=local` in the same file rehearses every path against the local stack. The two-day schedule, the setup it needs (a dedicated account, the operator allowlist, an observability API token) and halt recovery are in [`docs/runbooks/calibration-campaign.md`](docs/runbooks/calibration-campaign.md).

## Job emails (dev)

An author who ticks **Email me when it finishes** at Generate gets one email when the job ends, stalls, or is stopped by someone else (S-310). A Worker Cron Trigger (`wrangler.jsonc` `triggers.crons`, every minute) runs `src/job-email-cron.ts`. It signs in as the `job_notifier` machine user and sweeps `generation_jobs` for opted-in jobs whose email is due, then sends each one once. It sends through Resend in production and through Mailpit locally and in CI.

Locally, steps 3 and 7 of [Getting Started](#getting-started) are the whole setup. **Nothing fires the cron locally on its own**: after `pnpm env:local`, a rebuild and a fresh `pnpm preview` (`.dev.vars` is snapshotted into `dist/server/` at build time), fire one run by hand:

```bash
curl 'http://localhost:4321/cdn-cgi/local/scheduled?cron=*+*+*+*+*'
```

The run logs one line to the preview's output: `[job-email] sent=… skipped=… waiting=… deferred=… failed=…`, or `[job-email] disabled: missing …` (once per isolate) when the configuration is incomplete. A sent email lands in Mailpit at `http://127.0.0.1:54324`. Integration tests call the sweep directly (`src/test/job-email.integration.test.ts`), so no test needs the cron.

## Deployment

The app deploys to **Cloudflare Workers**. The full deployment plan is in [`context/deployment/deploy-plan.md`](context/deployment/deploy-plan.md).

- **Production URL:** <https://ib-timetable-planner.dobromir-kropielnicki.workers.dev>
- **Custom domain:** <https://ib-timetable-planner.dev>

Deployment is **automated**: every push to `main` runs the CI pipeline, and once all test jobs pass the `deploy` job applies pending Supabase migrations to the hosted project, then builds and pushes the solver container image and ships the Worker + container in a single `wrangler deploy` (see [CI / CD](#ci--cd)). Merging to `main` is the normal release path — no manual steps required.

> ⚠️ **Do not merge to `main` while a production solve is running.** Every merge deploys, and when the image changes the container rolls out. At `max_instances: 1` the running instance is the one replaced, so a solve in flight can be stopped (22–28 minutes typical, up to 38). S-304's guards should end such a solve `interrupted` with its last checkpoint rather than wedged at `running`. **That rescue path has never run in production**, which is why this rule stands.
>
> `rollout_active_grace_period` is 2280 s, the shipped ladder's worst case (S-308). Per Cloudflare's rollout docs, the window counts **how long the instance has been connected to its Durable Object**, not time since the deploy:
>
> - A cold-started solve is protected for its whole ladder.
> - A warm container older than the window may be replaced: SIGTERM, then up to 15 minutes before SIGKILL.
>
> In the 2026-10-06 drill, a deploy mid-solve did not stop the running container at all. It finished on the old image and was replaced only once it went idle (`context/archive/2026-09-03-production-calibration-campaign/change.md`). That is one observation, not a guarantee.

### Manual deploy (escape hatch)

For out-of-band releases (e.g. CI is unavailable), run the same two steps the `deploy` job runs — schema first, then code:

```bash
pnpm exec supabase db push   # apply pending migrations to the hosted project
pnpm build
pnpm exec wrangler deploy    # ALSO builds + pushes the container image — needs Docker running
```

**`wrangler deploy` needs a Docker daemon**, because `containers[].image` is a Dockerfile path and wrangler builds it locally before pushing. To ship a Worker-only change without touching the container (or from a machine without Docker):

```bash
pnpm exec wrangler deploy --containers-rollout=none
```

The same flag is the only way to make `--dry-run` Docker-free: a plain `wrangler deploy --dry-run` still runs `docker build` (no push).

Production secrets are stored on the Worker via `pnpm exec wrangler secret put`:

| Worker secret                 | Used by                                                                                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`                | the Worker, and forwarded to the container                                                                                                                                    |
| `SUPABASE_KEY`                | the Worker (publishable), and forwarded to the container                                                                                                                      |
| `SOLVER_MACHINE_PASSWORD`     | **the container only** — the Worker is a courier and never uses it itself                                                                                                     |
| `TURNSTILE_SITE_KEY`          | the Worker — rendered into `/auth/forgot`'s bot-check widget (public, but read at runtime)                                                                                    |
| `TURNSTILE_SECRET_KEY`        | the Worker — verifies the widget's token before a password reset; missing either key makes reset unavailable                                                                  |
| `CALIBRATION_WORKERS`         | **campaign-only, normally unset** — overrides `CONTAINER_WORKERS`                                                                                                             |
| `CALIBRATION_STAGE_BUDGET_S`  | **campaign-only, normally unset** — overrides `CONTAINER_STAGE_BUDGET_S`                                                                                                      |
| `CALIBRATION_MODE_A_BUDGET_S` | **campaign-only, normally unset** — overrides `CONTAINER_MODE_A_BUDGET_S`                                                                                                     |
| `SOLVER_OPS_ALLOWED_EMAILS`   | **campaign-only, normally unset** — who may call `/api/solver/container`                                                                                                      |
| `NOTIFIER_MACHINE_PASSWORD`   | the Worker's job-email cron (S-310) — it signs in as the `job_notifier` machine user with it                                                                                  |
| `RESEND_API_KEY`              | the Worker's job-email cron — a sending-only Resend key for this domain, separate from the SMTP key; deleting it is the job email's kill switch. Never in any `.envs` profile |

> The Worker gains no new privilege by carrying the third one: a Cloudflare container cannot read Worker secrets on its own (there is no `containers[].configuration.secrets`), so `SolverContainer` reads them and passes them down through `envVars`. **If `SOLVER_MACHINE_PASSWORD` is missing, every generation fails** — the container still boots (`/health` must answer on a bare container, so its credential check skips itself) but `solve` refuses work with a 503, so the row is marked `failed` and the clone deleted. Loud, but every Generate fails until the secret is set — setting it is a gate in [`docs/runbooks/solver-credential.md`](docs/runbooks/solver-credential.md).

> The job email's origin, `APP_ORIGIN`, is not a secret: it is a `vars` entry in `wrangler.jsonc`. Until both job-email secrets are set, the cron logs `[job-email] disabled` once per isolate and the Generate dialog offers no checkbox. Provisioning, rotation and the kill switch are in [`docs/runbooks/job-email.md`](docs/runbooks/job-email.md).

> **While a `CALIBRATION_*` secret is set, production is not what `main` says.** The overrides exist so S-308's calibration campaign can switch a cell in seconds without a merge (a merge rolls the container). `src/solver-container-env.ts` still pins the production defaults, and an override outside its bounds is ignored. To see what is live: `GET /api/solver/container` as an allowlisted operator reports `effectiveTuning.overridden`, and every job row's `solver_config` records the values that actually solved it. The campaign runner (`mise run solver:campaign -- park` / `cleanup`, [runbook](docs/runbooks/calibration-campaign.md)) deletes the overrides when it parks or cleans up; whenever one outlives the campaign, `pnpm exec wrangler secret delete <name>` removes it. With `SOLVER_OPS_ALLOWED_EMAILS` unset, the route answers 404 to everyone.

### Rollback

**Container deploys are roll-forward-only.** Ship a fix with a new `wrangler deploy`; do not plan around `wrangler rollback`.

Two facts make that the policy rather than a preference:

- **A Durable Object migration between versions blocks `wrangler rollback` outright**, and containers are DO-backed. The `v1` migration that introduces `SolverContainer` is exactly such a change, so rolling back to any pre-container version is refused.
- Even where a rollback is permitted, Cloudflare states that _"resources connected to your Worker will not be changed during a rollback"_ — so it is a Worker-**version** operation, and whether it would restore a previous container image is undocumented. There is no image-rollback command.

The Worker-only rollback below still works between two post-container versions, and is worth knowing for a bad app-code deploy:

```bash
pnpm exec wrangler deployments list
pnpm exec wrangler rollback <deployment-id>
```

> **Operational rule:** never `wrangler containers images delete` an image that is still referenced by a reachable Worker version. Nothing will stop you, and there is no way back.

### Known gaps

- **The container image has no vulnerability scanner.** `verify` runs `pnpm audit` and `solver` runs `uv audit`, but the base image and its OS packages are a third dependency surface with no gate. The base is pinned by tag (`python:3.13-slim`), not by digest, so it also moves under you between builds.
- **Egress is not restricted.** `@cloudflare/containers` exposes `allowedHosts`/`deniedHosts`; pinning outbound traffic to the Supabase host would be a cheap hardening win and is not done.

## CI / CD

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push and PR to `main`. Every job installs its tools from `mise.lock`, in locked mode, through `./.github/actions/mise` (the one wrapper around `jdx/mise-action`). All jobs but `solver` and `zizmor` reach it through the shared `./.github/actions/setup` step, which adds a pnpm-store cache and `pnpm install --frozen-lockfile`; `solver` installs uv alone, and `zizmor` zizmor alone. The three jobs that sync the solver's venv share a uv cache keyed on `uv.lock`, which only `solver` saves (after `uv cache prune --ci`), every job that caches the pnpm store prunes it last, and `deploy` installs cold, with no cache:

1. **`verify` job** — shellcheck over `scripts/{solver,functions,actions}` (the locked shellcheck, not the runner image's) → `deno check` + `deno lint` + `deno test` over `supabase/functions` (`mise run functions:check`) → `astro sync` → `check` → `lint` → `steiger` → `pnpm audit --audit-level=high` → `test` → `build`
2. **`integration` job** — boots a trimmed local Supabase stack on the lockfile's Supabase CLI (`.github/actions/supabase-stack`, which keeps Mailpit so the password-reset suite can read its mail, keeps the edge runtime so the `admin-users` suites can call the function (after a warm-up request), and exports `sb_publishable_` / `sb_secret_` keys and asserts their format before the solver boots), provisions the solver machine user with a per-run password, launches the CP-SAT service (with `SOLVER_MAX_CONCURRENT_JOBS=2`, sized to the worker cap below) and waits on its `/health`, then runs `pnpm test:integration --maxWorkers=2` — which includes both solver-touching suites: the `queued → running → succeeded` proof-of-life, and the full S-301 chain from Generate to a verified board on the proposal plan
3. **`e2e` job** — boots the stack through the same action (the lockfile's CLI, asserted `sb_publishable_` / `sb_secret_` keys), provisions the solver machine user and starts the **native** CP-SAT service (same recipe as `integration`, `SOLVER_MAX_CONCURRENT_JOBS` left at 1), writes `.dev.vars` **including `SOLVER_URL`** and Cloudflare's public Turnstile test keys — before the build that snapshots it — then boots the workerd preview and runs the Playwright suite (`pnpm test:e2e`). The reset and invite specs read their email from the stack's Mailpit and loads the Turnstile widget from `challenges.cloudflare.com`. The solver is what lets `generation.spec.ts` press Generate and drive the result to a board; without `SOLVER_URL` the preview would pick the container binding instead and need Docker for no extra coverage
4. **`solver` job** — from `services/solver`: `uv sync --locked` → `ruff check` → `mypy` (strict, src + tests) → `pytest` → `uv audit`
5. **`zizmor` job** — installs zizmor alone and runs `scripts/actions/check.sh --online`: [zizmor](https://docs.zizmor.sh/) at the pedantic persona over every workflow, composite action and `dependabot.yml`, with its online audits (impostor commits, known-vulnerable actions, a `# vX.Y.Z` comment that does not match its SHA). Any finding fails it. Online audits can turn it red on an unchanged tree when a new advisory lands, the same contract as `pnpm audit` and `uv audit`
6. **`deploy` job** — on push to `main` only, after `verify` + `integration` + `e2e` + `solver` + `zizmor` all pass: applies pending migrations (`supabase db push`), deploys the `admin-users` Edge Function (`supabase functions deploy admin-users --use-api`, named and never `--prune`d, so the migrations it reads are already in place before it ships and the Worker that calls it), checks the Docker daemon, then builds and pushes the solver container image and ships the Worker + container via `cloudflare/wrangler-action` (v4)

**Every job runs with a read-only `GITHUB_TOKEN`.** The workflow declares `permissions: contents: read` once, at workflow level, and no job needs more: mise-action receives the token in every job for its release downloads and keeps it to itself; exactly one `run:` step reads it, the `zizmor` job's check, as a step-scoped `GH_TOKEN` for its online audits, in a job that never runs `pnpm install`; and `deploy` authenticates with its own Cloudflare and Supabase secrets. A job that ever needs a write scope gets a job-level `permissions:` override; the workflow default is never widened for one job. Every checkout also sets `persist-credentials: false`, so no later step — including the lifecycle scripts `pnpm install` runs — can pick up a persisted token.

**Every remote action is pinned to a commit SHA**, written `owner/repo@<40-hex sha> # vX.Y.Z` in `ci.yml` and every composite action under `.github/actions/`, so a moved or compromised tag cannot change what CI runs. [`.github/dependabot.yml`](.github/dependabot.yml) keeps the pins current: once a month, with minor and patch bumps grouped into one PR and each major in a PR of its own. It moves only `uses:` refs — the `wranglerVersion` input and mise-action's `version:` (in `.github/actions/mise/action.yml`) stay in lockstep with `package.json` and `mise.toml`'s `min_version` by hand, and the tools themselves are bumped by hand too (`mise.toml` → `mise lock --platform linux-x64,macos-arm64` → commit; a uv bump also moves the `ghcr.io/astral-sh/uv` tag in `services/solver/Dockerfile`). **A Dependabot PR deploys on merge like any other**, so the no-solve-running rule under [Deployment](#deployment) applies to it too. The repository enforces the rule with `sha_pinning_required` (Settings → Actions → General): a tag ref fails at "Set up job", so never hand-edit a pin back to a tag.

**No path filters anywhere in this workflow**, and that is deliberate rather than an oversight. The five test jobs carry no `needs:` between them, so they run in parallel and the critical path is `e2e` (~393 s then, ~480–520 s by 2026-12); the `solver` job is ~194 s, about 80 s of it S-309's regression baseline (`services/solver/tests/test_baseline.py`) — both measured 2026-10-08 in the same run (PR #135, run 37771005774). Filtering the solver job therefore saves billed minutes and zero wall clock — while requiring a rewrite of `deploy`'s `if:` gate that would switch off the implicit success check on all five needs at once, on the only job that touches production. The accepted cost is that the image build runs on every merge, doc-only merges included. If that becomes a problem the lever is GitHub Actions Docker layer caching (`cache-from`/`cache-to: type=gha`), **never** path filters.

Required **GitHub repository** secrets — exactly the four the `deploy` job reads:

| Secret                  | Read by                                                    |
| ----------------------- | ---------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN` | Supabase CLI access token — `db push` in `deploy`          |
| `SUPABASE_DB_PASSWORD`  | Hosted DB password — `db push` in `deploy`                 |
| `CLOUDFLARE_API_TOKEN`  | Scoped token: **Workers Scripts: Edit + Containers: Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier                              |

> Both token permissions are account-scoped, and the second is easy to miss: Cloudflare's own `Edit Cloudflare Workers` **template does not include Containers**, so a token minted from it deploys the Worker and then 403s on the image push. If that happens, `Cloudchamber: Edit` is the next thing to add — wrangler's OAuth flow requests both. Do not add `Cloudflare Images: Edit`; it is an unrelated product.

`SUPABASE_URL` and `SUPABASE_KEY` are **Worker** secrets, not repository secrets — they are set out-of-band with `pnpm exec wrangler secret put` (see [Deployment](#deployment)) and no CI job reads them. The `integration` and `e2e` jobs get their own values from the ephemeral local stack they boot, never from repository secrets: pointing a CI preview at production is exactly what that separation prevents.

## Supabase

### Local development (default)

Requires Docker. The local stack runs Postgres on `54322`, API on `54321`, Studio on `54323`, and Mailpit on `54324`.

```bash
pnpm exec supabase start    # boot the local stack
pnpm exec supabase stop     # shut it down
```

**Edge Functions.** The stack serves `supabase/functions/` through its edge runtime. An edit is not reliably served at once: under `policy = "per_worker"` a warm worker keeps the code it loaded, even across a run of requests. After editing a function, run `docker restart supabase_edge_runtime_ib-timetable-planner` before trusting a test against it, and confirm the new code by a log line (`docker logs`) when the run is a deliberate-break check. The function list is fixed at bring-up, too: a function added later is served only after `pnpm exec supabase stop && pnpm exec supabase start`. `mise run functions:check` is the function's type-check, lint and test gate (the Node gates exclude it), and `src/test/admin-users.integration.test.ts` calls it through the stack.

**Which images the stack runs.** The stack runs the image tags that the lockfile's Supabase CLI defaults to. CI runs the same CLI through `pnpm exec supabase`, so a stack that has never been linked runs exactly CI's images. Anything that moves `supabase` in `pnpm-lock.yaml` moves those images, on your machine and in CI at once. That includes a `package.json` bump, and also a plain `pnpm update`, because `package.json` gives `supabase` a `^` range.

One thing overrides those defaults, on one machine only. `supabase link` (see [Hosted project](#hosted-project)) writes `supabase/.temp/postgres-version`, `rest-version` and `gotrue-version`, a snapshot of hosted's service versions at the time of the link. From then on, the CLI prefers those files to its own defaults. To check, run `ls supabase/.temp/*-version`. If it lists none of those three (zsh's `no matches found` means the same), there is nothing to do. Otherwise, to get back onto CI's images, move the three files aside and restart. The data volume is kept:

```bash
pnpm exec supabase stop
mkdir -p supabase/.temp/link-snapshot
mv supabase/.temp/{postgres,rest,gotrue}-version supabase/.temp/link-snapshot/
pnpm exec supabase start
```

If Postgres refuses the existing volume, which can happen when the snapshot was newer than the CLI's default, move the files back and start again. Re-linking writes all three files again, and the drift comes back. `storage-version` lives there too, but CI runs no storage container, so leave it.

### Hosted project

| Detail      | Value                  |
| ----------- | ---------------------- |
| Project ref | `hwmuiymhjgewtymymbmb` |
| Region      | Central EU (Frankfurt) |

Link the CLI to the hosted project (one-time):

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref hwmuiymhjgewtymymbmb
```

Linking also pins this machine's local stack to hosted's image versions as they were at link time. See [Which images the stack runs](#local-development-default) for how to undo that.

### Database: migrations & seed

Schema lives in `supabase/migrations/`. The dev seed (`supabase/seed.sql`) is a **generated artifact** — `scripts/gen-seed.mjs` transcodes the `data/dp1/` + `data/dp2/` CSV fixtures into inlined SQL. Both the script and its output are committed.

**Local (default loop).** `db reset` recreates the database, applies every migration, then loads the seed:

```bash
pnpm exec supabase db reset            # migrations + seed, from scratch
```

If you changed a fixture under `data/dp1/` or `data/dp2/`, regenerate the seed first, then reset:

```bash
node scripts/gen-seed.mjs > supabase/seed.sql
pnpm exec supabase db reset
```

The generator aborts loudly on data inconsistencies (e.g. phantom courses) and prints row-count stats to stderr. Add a new migration with:

```bash
pnpm exec supabase migration new <descriptive_name>
```

After a migration that changes a table or column, regenerate the committed types with the stack up and check the diff:

```bash
pnpm db:types   # fail-safe: on any error src/shared/api/database.types.ts is left untouched
```

**Hosted.** On merge to `main`, the CI `deploy` job applies pending **migrations only** via `supabase db push` (the seed is dev-only and is never applied to hosted). To push out-of-band — CI unavailable, or to validate before merge:

```bash
pnpm exec supabase db push             # apply pending migrations to the linked project
pnpm exec supabase db diff             # should report clean afterward
```

> Table reachability is pinned explicitly in migrations, not left to Supabase's legacy auto-grant for new `public` tables (the platform is moving to opt-in grants). `authenticated` and `service_role` are granted DML on the public schema — current and future tables, via `alter default privileges` — while `anon` is revoked (least privilege). When adding a `public` table, the default-privilege rules carry these grants forward automatically; if a table is ever unexpectedly unreachable, run `pnpm exec supabase db advisors` and confirm the Postgres role holds a grant. Grants control whether the table is reachable at all; RLS controls which rows are visible, and since S-403 every human-facing policy also asks for an app role (`private.can_read()` to read, `private.can_edit()` to write, and `private.can_manage_users()` to write `user_roles`). A signed-in user needs all three: the grant, the policy, and a row in `public.user_roles`. A new table also needs its four capability policies (CLAUDE.md § Database & auth).

**Rollback.** Hosted holds real school data, so migrations are **additive only** (nullable new columns, no `DROP`), and hosted is never dropped and re-pushed. A code rollback does not undo an applied migration — recover by rolling forward with a new additive migration.

### Auth routes

| Route           | Description                                                                                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/auth/signin`  | Email/password sign-in                                                                                                                                                                                                                                                   |
| `/auth/forgot`  | Request a password-reset email (public; Turnstile-guarded, one neutral answer)                                                                                                                                                                                           |
| `/auth/confirm` | Scanner-safe landing for an emailed link (password reset or invitation); only its **Continue** button spends it (public)                                                                                                                                                 |
| `/dashboard`    | Protected page (redirects to `/auth/signin` if unauthenticated)                                                                                                                                                                                                          |
| `/users`        | Admin only: every human user, their role, status and latest change; invite a colleague by email, re-send or revoke an invitation, create an account with a temporary password as the fallback and re-issue it, or deactivate or reactivate a person (404 to anyone else) |

There is no self-service signup: accounts are given, and each one holds a role. An admin invites a colleague by email from the Users page with a role chosen up front (S-410). The colleague presses **Continue** on the scanner-safe confirm page, is welcomed on `/account` still without access, and chooses a password, which lands them on `/dashboard` with that role. An unaccepted invitation can be re-sent (at most once a minute) or revoked, an expired or used link says "ask your admin to re-send", and an address that already has an account is refused. As the fallback for someone an invitation cannot reach, an admin creates the account there instead (S-409): the app generates a temporary password and shows it once, the person is held on `/account` until they choose their own, and an admin can re-issue a pending account's password. Roles are changed on the same page (S-406), where every change is recorded with who made it and when. An admin can also deactivate a colleague there (S-408): the person keeps their role and their account, loses data access on their next request, and sees the "no access yet" notice until an admin reactivates them. Every email link, invitation or reset, works once, for 24 hours. The school always keeps at least one admin: demoting the last one is refused, on the page and by `node scripts/assign-role.mjs`, which stays for bootstrap and recovery. See [`docs/runbooks/author-provisioning.md`](docs/runbooks/author-provisioning.md). Password reset by email (S-402) is self-service; its sender, DNS and smoke test are in [`docs/runbooks/email-delivery.md`](docs/runbooks/email-delivery.md), and its hosted Auth values in [`docs/runbooks/hosted-auth-settings.md`](docs/runbooks/hosted-auth-settings.md).

The CP-SAT solver reaches the database as a **machine** Auth user whose token carries a narrow Postgres role (`solver_job_writer`, reaching only `generation_jobs`) via a Custom Access Token Hook — it never holds a secret key. Provisioning, rotation, hosted enablement, and the kill-switch drill are in [`docs/runbooks/solver-credential.md`](docs/runbooks/solver-credential.md).

Route protection is deny-by-default in `src/middleware.ts` — every route requires an authenticated session except the sign-in page, the two password-reset pages (`/auth/confirm` also accepts invitation links, with no widening), the `/api/auth/` endpoints, and static assets. Each public entry carries its reason there. Signed in, a user also needs a role (S-403): without one, the middleware sends them to `/dashboard`, which shows a "no access yet" notice, and a failed role lookup renders a 503 page. Only the role-exempt paths in `src/shared/config/role-gate.ts` (`/account` among them) skip that check, each with its reason.

A viewer reads everything an author can, including exports, comparison and the teacher and student views, with every edit control left out (S-405). Delivery writes the board, so a finished proposal waits for an author or admin to open it: until then a viewer sees "Finished — waiting for an author", and their page turns into the board once one does.

Every plan records who created it, and every generation job who requested it (S-407): a running job can be stopped only by its requester or an admin, and jobs from before S-407 stay stoppable by any author.

## License

MIT
