# CLAUDE.md

Guidance for AI agents working on TCGPlus. Detail that matters for only part of the repo is in `.claude/rules/` (loaded when you open a matching file) and `.claude/skills/`. Setup and commands are in [docs/development.md](docs/development.md).

## What this project is

> **TCGPlus reduces the friction of using TCGPlayer.com so it's easier to find and buy cards.**

This sentence is the project's mandate. Judge every PR against it. TCGPlus is a usability layer that adds to and removes parts of the TCGplayer UI. If a feature doesn't make finding or buying cards on TCGplayer easier, it's out of scope.

Don't propose:

- Decklist building, collection tracking, sealed product tracking, scrying, or anything else that competes with separate apps.
- Anything that interacts with sites other than `tcgplayer.com`.
- Anything that needs a server, a database or a third party.

## Privacy is non-negotiable

**No analytics. No servers. Ever.**

TCGPlus only makes network calls to TCGplayer's own APIs, the hosts in `manifest.json` `host_permissions`. All state stays in the user's browser: settings in `chrome.storage.local`, plus a short-lived redirect marker in the tab's `sessionStorage`. Nothing is logged outside the browser. Don't add Sentry, a "report a bug" upload, feature flags or a CDN-hosted config.

If an idea needs server-side help (for example, a community price database), it belongs in a separate project.

## How to work

GitHub Issues is the backlog. **Don't propose work out of thin air.** For an open-ended "what's next?", list the open issues and pick from them.

1. **Understand first.** For a bug, find the root cause by reading the code or with a live probe, not from memory. If the diagnosis is a guess, say so. If scope is unclear after re-reading the mandate, ask.
2. **File an issue** if there isn't one, with a short imperative title, one label (`feature`, `bug`, `chore`, `docs`, `tech-debt`), the user-visible symptom or goal, and acceptance criteria. If there is one, comment that you're starting.
3. **Branch off `main`.** `main` is protected, and every change goes through a PR. Use a `feat/`, `fix/`, `chore/`, `docs/`, `ci/`, `refactor/`, `perf/`, `test/` or `style/` prefix, unless your session was given a branch name.
4. **Make the smallest diff that does the job.** No drive-by refactors. File other problems you notice as their own issues.
5. **Test it.** Pure helpers go in `tests/lib.test.js`, DOM and cross-cutting behaviour in `e2e/`. A bug fix needs a test that fails on `main` and passes with the fix; check both directions. A test that passes trivially is worse than none.
6. **Update the docs in the same PR** when the user would notice the change: `README.md`, `docs/store/listing-description.md`, and any screenshot in `docs/images/` that is now stale.
7. **Run `npm run check`.** It covers everything CI does except CodeQL and the PR title. The pre-commit hook runs it too, so don't run it twice on the same tree, and never skip the hook.
8. **Open the PR** with a Conventional Commits title (it becomes the squash commit), a body that explains why, and `Closes #N`. Turn on squash auto-merge straight away. The exception is a demo GIF, which the user reviews by eye.
9. **After it merges**, pull `main`, check that the issue closed (if the work is only partly done, leave it open with a comment on what's left), and look for open PRs the merge left behind or in conflict. `main` only accepts up-to-date branches, and auto-merge doesn't update them for you: use `gh api -X PUT repos/peteb4ker/tcgplus/pulls/<N>/update-branch`. For a Dependabot PR, comment `@dependabot rebase`.
10. **If runtime files changed**, tell the user to run `npm run dev:build` and reload **TCGPlus (dev)** in `chrome://extensions`. If you're on their machine and `.dev/` exists, rebuild it yourself.

Releasing is a separate, user-requested step: use the `release` skill.

### Cloud sessions

- Run `npm ci` first. `node_modules` isn't there at the start.
- `gh pr`, `gh issue` and other GraphQL-based commands may be refused. Use `gh api repos/peteb4ker/tcgplus/...`.
- You can't push tags, see the user's `.dev/`, or reach their signed-in TCGplayer session.
- The user builds locally. To let them try a change, give them the branch name and `npm run dev:build`, not a zip.

## Looking at the live site

- For missing chips, badges or panel, start with `npm run audit:selectors` (the `selector-audit` skill). It checks every selector against live TCGplayer in one command.
- For anything else, write a throwaway Playwright script on `tools/launch-extension.js`, with its `REAL_USER_AGENT`.
- Don't probe with tools that drive the user's own Chrome. Their cookies and saved state make findings unreproducible, and it takes over their window. The one exception is a README screenshot that needs their real session.
- Cart and checkout need a signed-in session, so ask the user to check those.

## Code layout

Plain Manifest V3, **no build step and zero runtime dependencies**: what ships is the source. Content scripts share one global scope, in the order `manifest.json` lists them.

- `lib.js`: pure helpers. No DOM, no fetches, no state. Tests `require()` it. New logic goes here, with a test, whenever it can be pure. A new export also needs its one-line entry in `types/globals.d.ts`; `npm test` prints the line to add.
- `storage.js`: settings over `chrome.storage.local`, with every key in `STORAGE_KEYS`. Also used by the options page. When you rename or remove a key, migrate old values on load. **Only the content script may call `migrateFromLocalStorageIfNeeded`**: the options page has a different `localStorage`, so running it there would set the "migrated" flag and block the real migration (#178).
- `content/`: everything stateful on the page, one file per feature. `main.js` loads last: it rescans when the page changes, applies settings changes and starts everything up. A new file needs an entry in `manifest.json`. A top-level constant that uses another file's name when it loads must come after that file.
- `content.css`: all styling, `tcgplus-` classes only.
- `background.js`: opens the options page. Content scripts can't, so they message it.
- `options/`: the settings page. Settings UI goes here, not in the panel.
- `tools/runtime-files.js`: the shipped file list, derived from the manifest. The release zip and dev build use it.
- `tests/repo.test.js`: the repo's own rules as tests: allowed hosts, load order, CSS scoping, store copy, and more. **When a new rule can be checked by a script, add it there rather than here.**

Dev dependencies are fine when they earn their place. Types are JSDoc checked by `tsc`, which also catches undefined names across files; there are no `.ts` files except the ambient declarations in `types/`.
