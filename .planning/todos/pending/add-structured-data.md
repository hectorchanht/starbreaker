---
created: 2027-01-01
class: feature
severity: low
source: .planning/audits/coverage-2027-01-01.md (was G6)
repo: hectorchanht/starbreaker
---

# Add structured data to the page

The Dawn SEO rule asks each public page for structured data, and `index.html` has none.

## Done when
- `index.html` carries a JSON-LD block (a `VideoGame`), and `tests/wiring.test.mjs` checks that it parses and agrees with the title,
  description and address.
