---
created: 2026-12-29
class: bug
severity: low
source: .planning/audits/coverage-2026-12-29.md (B3)
repo: hectorchanht/starbreaker
---

# A best-score save with missing fields never recovers

`loadBest()` accepts any object with a numeric `runs`. With `{"runs":2}` the records card prints `undefined 連` and
`NaN:NaN`, and the next finished run stores `null` for every best. No current code writes such a save, so it needs a
hand edit or a future change of the save format.

## Done when
- The two save known-bug checks in `tests/coverage-paths-7.mjs` pass and are plain `check` calls.
