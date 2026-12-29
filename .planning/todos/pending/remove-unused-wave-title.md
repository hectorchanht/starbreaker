---
created: 2026-12-29
class: dead-code
severity: low
source: .planning/audits/drift-2026-12-29.md (D8)
repo: hectorchanht/starbreaker
---

# Remove waveTitle or use it

`waveTitle()` (`index.html:444-449`) has no caller in the game. Only `tests/gameplay.mjs:241` calls it, so that test pins text no player sees.

## Done when
- The function is gone and the test checks the wave text on the HUD.
