# Design — skeleton-crew-haunt

## Shared design tokens (`skeleton-core/tokens.css`)
- `--bg`: very dark violet-black `#120b1a`
- `--ink`: bone white `#e8e2f0`
- `--accent`: Halloween orange `#ff7a1a`
- `--accent-2`: deep purple `#7a3cff` (playful UI emphasis)
- `--muted`: `#8a7f9e`
- `--danger`: `#ff3355`
- `--ok`: `#3ddc84` (doubles as terminal green)
- `--warn`: `#ffb347` (terminal amber)
- Type: display stack `"Copperplate", "Palatino Linotype", serif`; mono stack `"IBM Plex Mono", "Courier New", monospace` (system-installed fonts only, no webfont requests).

## Two faces, one skeleton
- Both apps import the same `tokens.css` and the same core modules; all shared color/spacing comes from tokens, apps add only layout rules.
- **App 1 (terminal)**: mono font everywhere, tokens drive green (`--ok`) and amber (`--warn`) text on `--bg`; sharp 2px borders, no border-radius, blinking block cursor, findings rendered as terminal log lines. Accent orange used only for the scan button and severity markers.
- **App 2 (playful)**: display font for headings, mono for scores; `--accent-2` purple as the dominant hue with `--accent` orange highlights; 16–24px border-radius, soft shadows, 0.25s ease transitions, card-flip style feedback.

## Core architecture
- `config.js` — data only.
- `logger.js` — module singleton: ring buffer (last 200), levels info/warn/spirit, console output.
- `errors.js` — `HauntError extends Error` (code, context); `captureError` logs via logger and returns a safe message string.
- `skills.js` — contract docs + `greeting` skill `{name, triggers, run}`.
- `core.js` — `summon(config)` returns an agent binding a registry + trigger bus: `registerSkill(name, skill)`, `summonSkill(name, payload)` (runs through `ritual`), `haunt(event, payload)` dispatches to skills whose `triggers` include the event. `ritual(fn)` wraps runs: logs start/end, catches errors via `captureError`, returns `{ok:false, error}` instead of throwing to callers.

## App skill flows
- App 1: `spirit-scan` skill, trigger `command:scan`. `run(payload)` = the regex detector battery; returns findings array; app renders.
- App 2: `trivia-ask` (trigger `command:trivia`) returns question + checks answer; `clue-hunt` (trigger `command:clue`) advances the hunt. Question data lives in the app, not the core.
