---
created: 2026-12-29
class: drift
severity: low
source: .planning/audits/drift-2026-12-29.md (D7)
repo: hectorchanht/starbreaker
---

# Refresh the line numbers in platform-stores.json

All three references are stale: `starbreaker-lang` says 409 (now 442), `starbreaker-diff` 483 (now 534) and
`starbreaker-best` 507 (now 564). The platform-separation gate still passes.
The file is also served publicly (`_routes.json:20`, HTTP 200) although no page loads it; it holds no secret.

## Done when
- The references match, or name the key constant instead of a line.
- The file is listed under `private` in `dawn-publish.json` and `sync` was run, or the reason for publishing it is recorded.
