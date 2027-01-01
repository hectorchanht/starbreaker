---
created: 2026-12-29
class: bug
severity: high
source: .planning/audits/drift-2026-12-29.md (D1)
repo: hectorchanht/starbreaker
---

# Release held input when a touch is cancelled or focus is lost

Five KNOWN-BUG checks share one cause: input state is cleared only by the matching end event on the same element.
`touchcancel` leaves the stick walking, the turn finger claimed (turning is dead afterwards) and 疾走 held; a mouse released
off the 疾走 button leaves it held; `blur` leaves keys held. Handlers: `index.html:688-713`.
Checks: `tests/gameplay.mjs:223`, `tests/coverage-paths-4.mjs:222-225`.

## Done when
- One release function runs on `touchcancel`, window `blur` and window `mouseup`.
- The five related checks print PASS under `--strict`, and are changed from `knownBug` to `check`.
