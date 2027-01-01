---
created: 2026-12-29
class: flaky-test
severity: medium
source: .planning/audits/drift-2026-12-29.md (D10)
repo: hectorchanht/starbreaker
---

# Keep a network blip from failing npm test

`screen-first`, `focus-lock`, `game-chrome`, `icon-law`, `buttons` and `design-lint` load the shared libs from the live
`dawnstudio.app`. On 2026-12-29 `screen-first` crashed twice in four runs, once with `ETIMEDOUT` in `route.fetch`
(`tests/screen-first.mjs:70`) and once with a `page.goto` timeout (`:75`). It passed with `DGS_LIB` set to a local copy.
Do this together with `share-test-harness`.

Done 2027-01-01: `download()` in `tests/helpers/harness.mjs`, 4 tries, one download per suite.

## Done when
- The harness downloads each shared lib once, with retries, and serves that copy to every browser suite.
- The MD5 pins still check the downloaded copy, so a changed lib still fails.
- If the download fails after the retries, the message says "network", not a stack trace.
