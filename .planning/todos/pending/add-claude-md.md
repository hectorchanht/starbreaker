---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (D4)
repo: hectorchanht/starbreaker
---

# Add a short CLAUDE.md

The repo has no CLAUDE.md or AGENTS.md. Its rules are spread over the README, CSS comments, test headers and
`.planning/rulings.md`, so a new session has no single place to find them.

## Done when
- CLAUDE.md follows `~/.claude/claude-md-standard.md` and names: the test command, `main` as integration branch and live deploy, the publish allowlist, the shared libs, `.btn` as the only button source, `.planning/rulings.md`, and "a KNOWN-BUG check needs a todo".
