---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (D5)
repo: hectorchanht/starbreaker
---

# Do not let a push to main go live before the tests pass

Cloudflare Pages deploys each push to `main` (`README.md:9`). `tests.yml` starts on the same push and takes about two
minutes, so a red build is already live. The workflow files contain no step that holds the deploy; GitHub branch
protection and Pages settings were not checked.

## Done when
- A commit reaches `main` only after `tests` passed on it (for example a required check), or the README states that the risk is accepted.
