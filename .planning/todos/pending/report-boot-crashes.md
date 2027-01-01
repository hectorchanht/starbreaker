---
created: 2027-01-01
class: bug
severity: medium
source: .planning/audits/coverage-2027-01-01.md (B5)
repo: hectorchanht/starbreaker
---

# A crash while the page boots must be reported

The analytics module is the last script in `index.html`, so its error listener does not exist yet while the game boots. A crash
there, such as a broken shared lib (`fix-shared-lib-boot-crash`), leaves the player with a dead game and sends no report: the
visit is counted as a normal one. This is the worst crash a player can have, and the only kind that is never reported.

Load and start the module before the game script, and keep the live-host condition. The module must stay byte-identical to
`dawn-analytics`. Other Dawn games that inline it last may have the same hole (未驗).

## Done when
- The known-bug check in `tests/coverage-paths-9.mjs` section 3 passes and is a plain `check` call.
- The pinned count in `tests/wiring.test.mjs` is lowered.
