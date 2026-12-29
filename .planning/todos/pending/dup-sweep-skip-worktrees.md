---
created: 2026-12-29
class: tooling
severity: low
source: .planning/audits/drift-2026-12-29.md (D11)
repo: hectorchanht/starbreaker
---

# Keep .claude/worktrees out of the duplicate count

`sweep.js repo .` in the main checkout reports 135 clones / 11,124 lines, because it scans the copies of this repo in
`.claude/worktrees/`. A clean worktree reports 38 / 674. The next audit could file that difference as growth.
The `IGNORE` list is in the agent-board repo (`tools/dup-sweep/sweep.js:29`). This repo has no root `.gitignore`, so
`.claude/` also shows as untracked. On 2026-12-29 the six older worktree branches were all merged into `main`.

## Done when
- `IGNORE` in agent-board covers `**/.claude/worktrees/**`, and the main checkout and a clean worktree give the same count.
- `.claude/worktrees/` is git-ignored here.
