---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (D2, D3)
repo: hectorchanht/starbreaker
---

# Correct the test and deploy sections of both READMEs

- "Each takes `--url`" is false for `gameplay.mjs`, which the same paragraph lists. It ignores the flag and tests the local
  file, so a "live" run gives a false pass. `README.md:16`, `README.en.md:16`, `tests/gameplay.mjs:20-23`.
- The paragraph names 6 of the 16 suites that `npm test` runs (`tests/package.json`).
- The `gh-push-dist.py` route (`README.md:11`) uses paths that do not exist on this Mac, and does not mention branches, CI or
  the `_routes.json` allowlist. Confirm whether the VM still uses it before removing it.

## Done when
- Both READMEs say which suites accept `--url`, and list or point to all 16.
- Suites without `--url` exit non-zero when given it.
- The deploy section describes the route in use, including `dawn-publish.mjs sync` for a new site file.
