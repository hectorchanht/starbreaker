---
created: 2027-01-01
class: feature
severity: medium
source: .planning/audits/coverage-2027-01-01.md (was G7)
repo: hectorchanht/starbreaker
---

# Give players a switch to turn analytics off

The analytics module's header says a settings switch must call `DA.setOptOut`, and the game has no such switch. Do-Not-Track works,
and `setOptOut` itself is tested in `tests/coverage-paths-9.mjs`.

## Done when
- A switch in the settings sheet, in all four languages, turns reports off and on and shows the saved state after a reload, with a test.
