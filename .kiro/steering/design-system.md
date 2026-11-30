# Design system (skeleton-crew-haunt)

## Shared tokens (skeleton-core/tokens.css)

- --bg: #120b1a (dark violet-black) / --bg-raised: #1c1226 (panel)
- --ink: #e8e2f0 (bone white text)
- --accent: #ff7a1a (Halloween orange)
- --accent-2: #7a3cff (deep purple, playful UI)
- --muted: #8a7f9e (dim text, borders)
- --danger: #ff3355 (errors, high severity) / --warn: #ffb347 (amber)
- --ok: #3ddc84 (success, terminal green)
- Type: display = Copperplate/Palatino/serif; mono = IBM Plex Mono/Courier.
- Radii: 0 for the terminal app, 20px for the playful app.

## Rules for both apps

- No emoji anywhere in UI or code.
- No external requests: no CDN, no webfonts, no fetch to other origins, no audio files.
- No hues beyond the tokens above. All colors come from tokens.css variables.
- Both apps import the same skeleton-core modules (core, logger, errors, skills contract).
- All events and errors flow through the core logger; no direct console.log in app code.
