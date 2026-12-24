---
paths:
  - 'docs/store/**'
  - 'docs/privacy.md'
  - 'manifest.json'
---

# Store listing, privacy policy and permissions

- `docs/store/listing-description.md` is the only source for the Chrome Web Store text. Edit it there and paste it into the dashboard, never the other way round.
- Never name individual games or other trademarks in the listing. The store rejected v0.8.0 for it (keyword spam, "Yellow Argon").
- A new fetch target needs its host in `host_permissions` and an entry in `docs/privacy.md` saying what is sent and why.
- Add a permission when a feature needs it, never for future use.
