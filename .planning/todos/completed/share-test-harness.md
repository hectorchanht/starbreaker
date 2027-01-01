---
created: 2026-12-29
class: duplicate-code
severity: medium
source: .planning/audits/drift-2026-12-29.md (D6)
repo: hectorchanht/starbreaker
---

# Move the copied browser-test harness into one module

38 clones, 674 duplicated lines of 2,464 scanned (27%). It grew from 31 / 412 at `74ee415` (2026-12-27) and 34 / 534 at
`9ee39c1`. Coverage bursts copied the static server, argument parsing, check / knownBug helpers, frozen rAF and `fresh()` each time:
`tests/coverage-paths-6.mjs:11`, `tests/coverage-paths.mjs:15`, `tests/coverage-paths-3.mjs:16` (60-62 lines per pair).
Reuse: a new `tests/harness.mjs` built from the existing `tests/coverage-paths-6.mjs:11-66`.

Done 2027-01-01: `tests/helpers/harness.mjs`; 9 clones / 89 lines left.

## Done when
- The browser suites import the harness, and `npm test` prints the same number of PASS lines as before.
- `sweep.js repo .` is well below 38 / 674.
