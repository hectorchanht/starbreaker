# Rulings and what guards them

One line per ruling from Hector: the ruling (date, commit) → the test or written rule that goes red if it breaks.

- JadeFall series label: series name first (`JadeFall 系列 — 破軍 STARBREAKER`) in title, og/twitter title, manifest name/description and both READMEs (2026-11-30, e2916a7) → `tests/series-label.test.mjs` (606c684), run by `npm test` in CI on every push. Mutation-checked 2026-12-29: breaking each of the 8 checks in turn makes it exit 1.
