---
created: 2026-12-29
class: bug
severity: medium
source: .planning/audits/coverage-2026-12-29.md (B2)
repo: hectorchanht/starbreaker
---

# A bad release of the shared lock or chrome lib stops the game from booting

`index.html` handles these libs being absent, but calls `DawnFocusLock.mount` and `DawnGameChrome.mount` without a catch.
If either throws, the boot script stops before `applyLang` and the first `requestAnimationFrame(loop)`: the start
button shows, but the run never moves. The glyph lib already has the catch and falls back to words; reuse that pattern.

## Done when
- The two `a broken … lib` known-bug checks in `tests/coverage-paths-7.mjs` pass and are plain `check` calls.
