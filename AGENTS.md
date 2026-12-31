# AGENTS.md (PG-Bot)

## Stack & Commands
- Stack: Node.js static site + catalog/assistant scripts + Playwright (`npm`).
- Dev: `npm run dev`
- Build/Validate: `rtk npm run build` (`validate-site.mjs` + `audit-catalog.mjs`)
- Test: `rtk npm test` (`node --test tests/*.test.mjs`)

## Working Rules
- Language: write code, identifiers, comments, commits, and docs in English; keep Brazilian user-facing UI copy in PT-BR.
- Reply format: concise PT-BR summary only (changed files, proof/test output, next step).
- Minimal diff (Ponytail): smallest change that solves the task; keep `dist/` out of commits unless intended.
- Context hygiene: read `STATUS.md` first; use isolated Git worktrees; update `STATUS.md` on handoff.
- Real proof only: never claim fixed/done without running `npm test` and `npm run build`.

## Red Lines (Require Human Approval)
- No `git push`, merge to `main`, production deploy, or deleting user data.
