---
created: 2026-12-29
class: bug
severity: medium
source: .planning/audits/drift-2026-12-29.md (D1, D9)
repo: hectorchanht/starbreaker
---

# Stop the late record card

- Bug: the record card opens from a 650 ms timer (`index.html:827-837`) that checks the tab but not the run, so a round
  restarted sooner gets the old card over it. Check: `tests/coverage-paths-4.mjs:245`.
- The outdated gameOver check (D9) was corrected on 2027-01-01.

## Done when
- The timer does nothing when a new run has started, and its check is a plain `check` call.
