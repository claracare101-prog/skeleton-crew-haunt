# Requirements — skeleton-crew-haunt

One lean agent/bot core template ("satu skeleton") spawning two different Halloween apps ("dua wajah berbeda"). Static site only: no backend, no login, no secrets, no CDN, no external requests, no audio files. Served from repo root (GitHub Pages).

## Core contract (`skeleton-core/`)
- `config.js`: plain object — agent name, capability/skill name list, trigger/data-source list (message, command, webhook, timer).
- `core.js`: `summon(config)` creates an agent; `registerSkill(name, skill)` / `summonSkill`; trigger bus `haunt(event, payload)` dispatching to skills listening for that trigger; `ritual(fn)` wrapping skill runs with logging + error capture. All exported.
- `logger.js`: timestamped entries, levels info/warn/spirit, in-memory ring buffer + console output, `getLogs()` accessor. All errors flow through logger and core's error handler; no app may use `console.log` directly for its own events.
- `errors.js`: `HauntError` class + `captureError(err, context)` that logs and returns a safe user-facing message.
- `skills.js`: skill contract (name, triggers, `run(payload)` returning `{ok, result}` or throwing `HauntError`) + built-in `greeting` example skill.
- `tokens.css`: dark background, ink, orange accent, muted, danger, ok — shared by both apps.
- `skills/moon-omen.js`: third-party stub skill, pure JS moon-phase omen, not used by either app, registered through the same `registerSkill` API. One line about it in core README.

## Shared-import rule
Apps MUST import `../skeleton-core/core.js`, `logger.js`, `errors.js` (and use the skills contract) via relative ES-module imports. No core logic may be copied into an app.

## App 1 — `/app-security-ritual/` (terminal style)
- Textarea input; "Summon the scan" button; heuristic scan as a registered skill named `spirit-scan`.
- Detectors: exposed secrets (API-key-like tokens, `password = "..."`, private-key blocks, AWS-style keys); suspicious URLs (plain http links, URL-shortener domains, IP-address URLs); weak config (`debug = true`, wildcard CORS `*`, default credentials, disabled TLS verify).
- Output: findings with severity High/Medium/Low, truncated evidence, technical explanation, fix suggestion; summary count line; "clean — no spirits found" state.
- UI: monospace, dark, green/amber text, blinking cursor, no emoji. Log panel showing recent core-logger lines. Honest label: heuristic scan, not a full audit.

## App 2 — `/app-trivia-haunt/` (playful style)
- Trivia skill `trivia-ask` + scavenger skill `clue-hunt`, both registered via core.
- 10 real trivia questions (Halloween history, folklore, horror films), 4 options each, one correct.
- 5-step scavenger hunt: type an answer to advance.
- Score, progress bar, streak, best score in localStorage, per-question feedback, final verdict screen. Rounded cards, purple/orange from shared tokens, transitions, no emoji. All events through core logger.

## Root files
- `README.md`: text architecture diagram, run instructions, comparison table (one row per feature: logging, error handling, plugin registration, skill contract, theme tokens — each naming the exact skeleton-core module both apps import).
- `BUILD-LOG.md`: real step-by-step build journal.
- `.kiro/steering/design-system.md`: tokens + bans (no emoji, no external requests, no other hues).
