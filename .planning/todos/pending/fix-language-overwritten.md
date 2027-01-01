---
created: 2027-01-01
class: bug
severity: medium
source: .planning/audits/coverage-2027-01-01.md (B4)
repo: hectorchanht/starbreaker
---

# Opening the game must not overwrite a language it does not have

With `dawn-lang` = `fr` and `starbreaker-lang` = `en`, opening the game changes `dawn-lang` to `en`, and links to other Dawn apps
carry `?lang=en`. With no saved game language it stays `fr`.

Cause, from reading `dawn-lang.js`: `<html lang>` starts as `zh-Hant`, the game sets `en` at boot, and the lib takes that
change for a choice by the visitor. Every Dawn app with a saved language other than its markup's may have the same bug (未驗),
so fix it in `dawn-studio/lib/dawn-lang` if possible.

## Done when
- The known-bug check in `tests/coverage-paths-8.mjs` section 2 passes and is a plain `check` call.
- The pinned count in `tests/wiring.test.mjs` is lowered.
