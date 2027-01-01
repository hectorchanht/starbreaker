---
created: 2026-12-29
class: bug
severity: medium
source: .planning/audits/drift-2026-12-29.md (D1)
repo: hectorchanht/starbreaker
---

# Keep game keys out of the redeem box and focused buttons

The window `keydown` handler takes every key (`index.html:689`). Typing the redeem code mid-round walks the player, Space in
the box swings the sword and never reaches the box, and Space on the focused 出陣 button does not start the run.
Checks: `tests/coverage-paths-6.mjs:92-93`, `tests/coverage-paths-4.mjs:233`.

## Done when
- The handler ignores events whose target is an input or a button.
- The three related checks pass and are changed from `knownBug` to `check`.
