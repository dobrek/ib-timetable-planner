---
change_id: pnpm-audit-fixes-23-12
title: Pnpm audit fixes 23 12
status: archived
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23T10:44:56Z
---

## Notes

Clear every `pnpm audit` finding, the ignored one included. See `research.md`.

Scope decision (2026-12-23): pnpm to 12.30.1 (the latest), remove svgo instead of overriding its dependencies, raise the postcss-selector-parser override, and retire the zod 3 ignore (steiger 0.11, drop `eslint-plugin-react-compiler`).
