---
created: 2026-12-29
class: bug
severity: medium
source: .planning/audits/drift-2026-12-29.md (D1, D9)
repo: hectorchanht/starbreaker
---

# Stop the late record card, and correct the outdated gameOver check

- Bug: the record card opens from a 650 ms timer (`index.html:827-837`) that checks the tab but not the run, so a round
  restarted sooner gets the old card over it. Check: `tests/coverage-paths-4.mjs:260`.
- Outdated check: `tests/gameplay.mjs:250` still reports that two bites in the killing frame play the death sound twice.
  `gameOver` has returned early since `2d166a2` (2026-12-08, `index.html:814`). A probe on 2026-12-29 saw two calls, but one
  sound and one saved run. The check counts calls, not effects.

## Done when
- The timer does nothing when a new run has started, and its check is a plain `check` call.
- The gameOver check measures sounds and saved runs, and is a plain `check` call.
