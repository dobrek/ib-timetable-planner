---
change_id: zizmor
title: zizmor gate on a mise-managed CI toolchain
status: plan_reviewed
created: 2026-12-05
updated: 2026-12-06
archived_at: null
---

## Notes

Add static analysis for GitHub Actions with zizmor (https://zizmor.sh/). While planning, the scope widened: CI installs every tool through mise (`jdx/mise-action` + a committed `mise.lock`), so local machines and CI run the same versions. zizmor then lands as one more locked tool.
