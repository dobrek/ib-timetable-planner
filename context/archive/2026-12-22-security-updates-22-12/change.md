---
change_id: security-updates-22-12
title: Security updates 22 12
status: archived
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22T09:03:13Z
---

## Notes

Clear the `pnpm audit` findings (vite, parse5, astro, semver, css-what); `uv audit` is already clean. See `research.md`.

Scope decision (2026-12-22): also include three small cleanups: remove the stale `braces` audit ignore, correct the zod ignore's comment, and move the `devalue` devDependency to 6 to match Astro. Out of scope: the steiger bump, `@astrojs/cloudflare` 15, `@astrojs/react` 7, vitest 5, jsdom 31.
