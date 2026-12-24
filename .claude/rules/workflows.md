---
paths:
  - '.github/workflows/**'
---

# GitHub Actions workflows

- Branch protection on `main` requires five checks: `Validate`, `Test`, `E2E` (`ci.yml`), `Analyze (javascript)` (`codeql.yml`) and `Conventional commits` (`pr-title.yml`). Renaming a job breaks merging until protection is updated with `gh api repos/peteb4ker/tcgplus/branches/main/protection`.
- `npm run check` must keep covering everything CI checks. Put a new check in an npm script or a test, not inline in YAML.
- When you add or rename a workflow that runs on `main` or on tags, add its `name:` to `main-health.yml`, which opens a `main-health` issue when one fails. `tests/repo.test.js` enforces this.
- Give a new workflow a status badge in the README: `https://github.com/peteb4ker/tcgplus/actions/workflows/<file>.yml/badge.svg?branch=main`.
- If you change what CI runs, update the CI section of `docs/development.md`.
- The selector audit hits the live site. Never run it in CI.
