---
created: 2026-12-29
class: bug
severity: high
source: .planning/audits/coverage-2026-12-29.md (B1)
repo: hectorchanht/starbreaker
---

# A phone held sideways cannot start or retry a run by tapping

The card is capped to the stage height and clips what does not fit (`.card{max-height:100%;overflow:hidden}`), and in
landscape the header (96 px) and footer (53 px) leave too little stage. Measured with the real shared libs:

- 568x320 and 640x360: neither 出陣 nor 再戰 can be tapped. 出陣 sits under the footer tabs.
- 844x390 and 932x430: 出陣 works, 再戰 is cut off.

The battle controls themselves work in landscape. Portrait is guarded by `tests/buttons.mjs` (c).

## Done when
- The six `sideways` known-bug checks in `tests/coverage-paths-8.mjs` pass and are plain `check` calls.
