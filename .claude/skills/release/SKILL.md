---
name: release
description: Cut a TCGPlus release, or recover from a failed Chrome Web Store publish. Use when the user asks to release, ship, publish, bump the version or tag, or when a Release workflow run failed.
---

# release

Releases are tag-driven, with manual version bumps. There is no `CHANGELOG.md`; GitHub generates the notes from merged PR titles.

Pushing a `v*` tag publishes to every user through the Chrome Web Store and can't be undone quickly. Release only when the user asks for it.

## Steps

1. See what's queued: `git log $(git describe --tags --abbrev=0)..origin/main --oneline`. Pick the next version: any `feat:` → minor; otherwise patch; `feat!:` or `BREAKING CHANGE:` → major.
2. Run `npm run audit:selectors` as a live smoke check. Tell the user about any failure before going on.
3. If user-visible behaviour changed, check that `README.md` and `docs/store/listing-description.md` describe it.
4. Run `npm run release -- X.Y.Z`. It changes only the version lines in `manifest.json`, `package.json` and `package-lock.json`. Open a PR titled `chore: release vX.Y.Z` and let it merge.
5. Tag the merge commit on `main`:

   ```sh
   git checkout main && git pull --ff-only
   git tag vX.Y.Z && git push origin vX.Y.Z
   ```

   Cloud sessions can't push tags (403). Give the user these commands instead.

6. The tag runs `.github/workflows/release.yml`. It stops if the tag doesn't match the `manifest.json` version or `npm run check` fails. Otherwise it builds the zip, creates the GitHub Release, and publishes to the Chrome Web Store if all four `CWS_*` secrets are set.

If the listing text changed, remind the user to paste `docs/store/listing-description.md` into the developer dashboard. The workflow only uploads the zip.

## If the Web Store publish fails

`ITEM_NOT_UPDATABLE` means an earlier version is still in review, or is "Ready to publish", which is not the same as "Published".

1. Wait until the dashboard banner says **Published**. Don't go by the email.
2. Rerun the workflow for the same tag:

   ```sh
   gh workflow run release.yml --repo peteb4ker/tcgplus --ref vX.Y.Z -f tag=vX.Y.Z
   ```

   `--ref` uses the workflow as it was at that tag, so it matches the tag's own files. The existing GitHub Release is left alone.

Don't bump to the next patch to recover. Don't delete and recreate the tag; repo rules block that.

## Secrets

`release.yml` skips the publish step if any of these repository secrets is missing. Setup steps are in PR #20.

- `CWS_EXTENSION_ID`: the published extension's ID.
- `CWS_CLIENT_ID` and `CWS_CLIENT_SECRET`: the publisher project's Google OAuth client.
- `CWS_REFRESH_TOKEN`: minted once with `npx chrome-webstore-upload-keys`, signed in as the developer account.
