# Draft PR — `pabloguilherme1121/PG-Bot` (Trava Atômica `PG-LOCK-001`)

- **Repositório remoto:** `https://github.com/pabloguilherme1121/PG-Bot` (default branch: `main`)
- **Workspace local:** `D:\PG-IA-LAB\workspaces\pg-bot` (HEAD `f3ddcb356f1da0d46f53d265608cdaa4e7127191`, `0` alterações)
- **Candidato saneado:** `C:\Users\Pablo\.gemini\antigravity\scratch\pg-free-first-exec-20261130\guard-audit\cli\scripts\` (`local-executor.mjs`, `local-executor-core.mjs`, `git-diagnostic.mjs`, `tree-guard.cs`, `tree-guard.exe`)
- **Diff de saneamento:** `guard-audit\local-executor-cleanup.diff`
- **Evidências:** `7/7` testes do guardião (`bypass`, `timeout`, `tree`, `witness`, `tree-diagnostic`) + `guard-cycle.mjs` (`attempts: 1`, `receiptUnchanged: true`) em `guard-audit\guard-audit-receipt.json`.
- **Pendências antes de merge em produção:** identidade Windows dedicada de menor privilégio, ACL NTFS restrita sobre o diretório de estado real e teste de reinício real do Windows.
