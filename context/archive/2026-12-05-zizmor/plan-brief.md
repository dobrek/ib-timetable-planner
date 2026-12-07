# zizmor gate on a mise-managed CI toolchain — Plan Brief

> Full plan: `context/changes/zizmor/plan.md`

## What & Why

The change adds [zizmor](https://zizmor.sh/), a static security analyser for GitHub Actions, as a blocking CI gate. The workflows are already hardened (SHA pins, read-only token, no persisted credentials). zizmor checks that this stays true on every change, including Dependabot PRs, which CodeQL skips.

The tool needs the same version locally and in CI. So the change first makes mise the single installer for every tool, on developer machines and in CI. That ends the hand-kept version pairs between `mise.toml` and `ci.yml`.

## Starting Point

CI installs each tool a different way: setup-node, pnpm/action-setup, setup-uv (with `version: "0.12.3"` written three times), and hand-written `curl` + sha256 steps for shellcheck and Deno. `mise.toml` pins the same versions for developers, and records that "CI deliberately does NOT run through mise".

zizmor 1.33.1 finds 8 issues today, at both the regular and pedantic personas:

- 2 × `dependabot-cooldown`: no `cooldown`, so Dependabot waits only 3 days;
- 6 × `self-repository`: `./.github/actions/*` instead of GitHub's new `$/` syntax.

The online audits (impostor commits, vulnerable actions, mismatched `# vX.Y.Z` comments) are clean.

## Desired End State

Every tool version is written once, in `mise.toml`, `.node-version` or `packageManager`, and checksummed in a committed `mise.lock` for linux-x64 and macos-arm64. Every CI job installs in locked mode through `.github/actions/mise`, the one wrapper around SHA-pinned `jdx/mise-action`.

A new `zizmor` job fails CI on any pedantic finding and blocks `deploy`. The same script runs:

- locally, via `mise run actions:check`;
- in `/verify`;
- in a lefthook pre-commit hook on `.github/**` YAML.

The repo starts at zero findings.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Gate mode | Hard gate on the exit code; no SARIF upload | A check that cannot fail is not a gate, and no rulesets exist to make SARIF block. |
| Persona | `pedantic` | The repo already meets it, so the gate locks in today's bar. |
| Online audits | Online in CI (step-scoped read-only token), offline locally | This enforces the repo's own "SHA + exact `# vX.Y.Z`" pin rule statically, Dependabot PRs included. |
| Existing findings | Fix the Dependabot `cooldown.default-days: 7`; suppress `self-repository` inline, with the reason | Start at zero. `$/` would blind CodeQL's `actions` analysis to the local composites (github/codeql#22755), so it waits for that fix (plan review F1). |
| Toolchain | Every CI tool through mise-action + `mise.lock` (Node, pnpm, uv, shellcheck, Deno, zizmor) | Same versions locally and in CI, with only one lockstep pair left: mise's own version. |
| pnpm/Node versions | mise reads `packageManager` and `.node-version` | No new version literals. |
| Sequencing | One change: mise migration (Phase 1), then zizmor (Phase 2) | zizmor lands as one more locked tool. One merge, one deploy, one no-solve window. |
| Dependency caches | Explicit `actions/cache` for the pnpm store and uv in test jobs; `deploy` installs cold | Keeps today's speed and follows mise-action's advice for publishing jobs. |
| zizmor source | `zizmor = "1.33.1"`, mise's default aqua source (checksummed); fallbacks are `github:`, then `pipx:` | The 1.33.x attestation failure was the old mise; under 2026.12.3 aqua and github both install cleanly. |
| CI placement | Its own `zizmor` job, added to `deploy.needs` | The token-bearing step never shares a runner with dependency build scripts. |
| Deploy environment | Follow-up change | Moving prod secrets is a hand-done settings change, out of a tooling change's scope. |
| Local loop | mise task + `/verify` + lefthook pre-commit | Earliest feedback. Accepted cost: commits touching `.github/` need mise. |

## Scope

**In scope:**

- `mise.toml` settings, `mise.lock`, mise-action in every job;
- dependency caches;
- removing setup-node, pnpm/action-setup, setup-uv and the curl installers;
- zizmor tool, script, task, CI job, lefthook hook and `/verify` step;
- Dependabot cooldown, and inline `self-repository` ignores on the local-action refs;
- docs: `mise.toml` header, ci.yml and action comments, `dependabot.yml`, README, CLAUDE.md.

**Out of scope:**

- the deploy environment and auditor persona;
- SARIF and the Security tab;
- automated bumps for `mise.toml` tools (Dependabot has no mise support);
- `wranglerVersion`;
- CodeQL suite, branch protection, rulesets.

## Architecture / Approach

`mise.toml` and `mise.lock` feed one installer: mise-action, referenced only from the `.github/actions/mise` composite, so its `version:` is written once. Every job reaches it through that composite:

- `verify`, `integration`, `e2e` and `deploy`, by way of the `setup` composite;
- `solver`, directly, with uv only.

A new sixth job, `zizmor`, installs only zizmor the same way and runs `scripts/actions/check.sh --online` with a step-scoped token. That script is the single holder of zizmor's flags: pedantic, `--offline` unless `--online`, `--format github` in Actions. The mise task, lefthook and `/verify` call the same script offline.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. mise as CI's toolchain | Locked installs in every job, explicit caches, old installers and literals gone, docs rewritten | pnpm's mise backend may not lock 12.9.1 with checksums for both platforms (fallback: `npm:pnpm`); `deploy` cannot be exercised before merge |
| 2. zizmor gate | Locked zizmor, shared script, CI job in `deploy.needs`, 8 findings fixed, lefthook + `/verify`, three deliberate-break proofs | The aqua lock entry may lack a platform's checksum (fallback: `github:`, then `pipx:`); the new mise-action and cache steps may raise fresh findings |
| 3. Merge & post-merge proof | Green deploy on mise, CodeQL and Dependabot clean after merge (`cooldown` included), follow-ups recorded | `deploy` and Dependabot's `cooldown` handling are only provable after merge |

**Prerequisites:** local mise at the pinned version (upgraded to 2026.12.3 on 2026-12-05); `gh` authenticated as `dobrek`; no production solve running at merge time.
**Estimated effort:** about one session for Phases 1–2 (three or four CI cycles, including a warm-cache rerun and a deliberate red run), plus a short post-merge session for Phase 3.

## Open Risks & Assumptions

- `deploy` first runs on the mise toolchain after merge. If it fails, the old Worker stays live and the fix rolls forward.
- `$/` (GA 2026-07-30) is deferred: CodeQL does not resolve it yet (github/codeql#22755; fix #22802 unmerged). The local-action refs keep `./` with an inline `self-repository` ignore, and switching to `$/` is a recorded follow-up.
- Online audits can turn an unrelated PR red when a new advisory lands. That is the same contract `pnpm audit` and `uv audit` already have.
- Tool bumps stay manual (`mise.toml` → `mise lock` → commit), as they are today, but now in one place.

## Success Criteria (Summary)

- A developer and CI run byte-identical tool versions from one lockfile, and no version literal is written twice.
- Any zizmor pedantic finding in `.github/` fails CI, blocks deploy and is refused at commit time. The repo starts at zero.
- After merge, deploy, CodeQL and Dependabot all run cleanly on the new arrangement.
