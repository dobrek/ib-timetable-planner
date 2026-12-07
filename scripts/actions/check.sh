#!/bin/sh
# The gate on `.github/**`: zizmor, the static security analyser for GitHub Actions, over every
# workflow, composite action and `dependabot.yml` in the repo. This script is the ONE holder of its
# flags, so every caller runs the same check:
#
#   mise run actions:check             # the developer front door (offline)
#   lefthook pre-commit `zizmor` job   # on staged `.github/` YAML (offline)
#   /verify                            # the local CI mirror (offline, through the mise task)
#   sh scripts/actions/check.sh --online   # what CI's `zizmor` job runs, with GH_TOKEN set
#
# **Pedantic, and any finding fails.** zizmor exits 0 when clean and 11–14 on a finding (the highest
# severity sets the code); `--format github` keeps those codes, so the exit status IS the gate. The
# repo starts at zero findings; keep it there.
#
# **Offline locally, online in CI.** The online audits (impostor commits, known-vulnerable actions,
# a `# vX.Y.Z` comment that does not match its SHA) need a GitHub token and the network. A developer's
# commit must not depend on either, and a new advisory must not block a commit that never touched
# the action it names. CI runs them on every push and PR, with a read-only token scoped to that one
# step. Like `pnpm audit`, an online run can turn red on a new advisory against an unchanged tree.
#
# **Suppressions are inline and explained.** Never weaken a flag here to make a finding go away,
# and add no `.github/zizmor.yml` unless a finding genuinely needs config. Where a fix is genuinely
# wrong, the line itself carries `# zizmor: ignore[<rule>]` plus the reason, so the exception is
# read where it applies.
set -eu

cd "$(dirname "$0")/../.." || exit 1

. scripts/solver/common.sh

network="--offline"
case "${1-}" in
  --online)
    # zizmor falls back to offline, with one WARN and exit 0, when it finds no token: CI's online gate
    # would stay green without running a single online audit. Refuse instead.
    [ -n "${GH_TOKEN-}${GITHUB_TOKEN-}${ZIZMOR_GITHUB_TOKEN-}" ] ||
      die "--online needs a GitHub token in GH_TOKEN (or GITHUB_TOKEN / ZIZMOR_GITHUB_TOKEN)."
    network=""
    ;;
  "") ;;
  *) die "usage: sh scripts/actions/check.sh [--online]" ;;
esac

# GitHub annotations in Actions, cargo-style diagnostics everywhere else.
format="plain"
if [ "${GITHUB_ACTIONS-}" = "true" ]; then
  format="github"
fi

# CI puts the locked zizmor on PATH through `.github/actions/mise`; a developer's shell usually has
# it only inside the mise environment. Same preference order as scripts/solver/lint.sh.
if command -v zizmor >/dev/null 2>&1; then
  run_zizmor() { zizmor "$@"; }
elif command -v mise >/dev/null 2>&1; then
  run_zizmor() { mise x -- zizmor "$@"; }
else
  die "zizmor is not installed. It is pinned in mise.toml's [tools] — run 'mise install'," \
    "or install by hand the version mise.lock records (the same one CI installs)."
fi

# `$network` is deliberately unquoted: empty means no argument at all, not an empty one.
# shellcheck disable=SC2086
run_zizmor --persona pedantic $network --format "$format" .
