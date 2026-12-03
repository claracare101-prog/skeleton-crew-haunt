# skeleton-crew-haunt

**Satu skeleton, tiga wajah berbeda** - one lean agent/bot core template, three completely different Halloween apps.

This project was built with Kiro.

## Architecture

```
skeleton-crew-haunt/
  skeleton-core/              <- shared engine (import, never copy)
    config.js                 base agent config object
    core.js                   summon / registerSkill / haunt / ritual
    logger.js                 ring-buffer logger (info/warn/spirit)
    errors.js                 HauntError + captureError
    skills.js                 skill contract + greeting example
    tokens.css                Halloween theme tokens (shared by all three apps)
    skills/
      moon-omen.js            moon phase omen skill (App 3's skill)

  app-security-ritual/        App 1 - terminal style security scanner
    index.html
    styles.css                extends tokens.css, monospace terminal look
    app.js                    spirit-scan skill, detector battery, UI wiring

  app-trivia-haunt/           App 2 - playful trivia + scavenger hunt
    index.html
    styles.css                extends tokens.css, rounded cards, transitions
    app.js                    trivia-ask + clue-hunt skills, score/streak/best

  app-moon-omen/              App 3 - night-sky moon omen reader
    index.html
    styles.css                extends tokens.css, moon disc + phase strip
    app.js                    moon-omen skill, nightly auto-reading, date picker

  .kiro/hooks/                agent hooks (v1 schema)
    js-syntax-check.json      node --check on every JS file the agent saves/creates
```

### Data flow

```
User action
    |
    v
app.js calls agent.haunt(event, payload)
    |
    v
core.js dispatches to registered skill (ritual wraps it)
    |
    v
skill.run(payload) -> { ok, result }  or throws HauntError
    |                                              |
    v                                              v
result rendered to DOM               captureError -> logger.warn -> safe message
```

## Running

The site is fully static. Serve the repo root with any static server and open the app folders:

```
python3 -m http.server 8000

# App 1 - terminal-style security scan
open http://localhost:8000/app-security-ritual/

# App 2 - playful trivia + scavenger hunt
open http://localhost:8000/app-trivia-haunt/

# App 3 - night-sky moon omen reader
open http://localhost:8000/app-moon-omen/
```

On GitHub Pages the repo root is served, so the same relative paths work from the site root.

## Comparison: one skeleton, two faces

Every row below names the exact same skeleton-core module that both apps import and use.
Verified against the actual import statements in each app.

| Feature | App 1 (app-security-ritual) | App 2 (app-trivia-haunt) | App 3 (app-moon-omen) | Shared module |
|---|---|---|---|---|
| Agent engine (summon) | imports summon, creates agent | imports summon, creates agent | imports summon, creates agent | skeleton-core/core.js |
| Plugin registration (registerSkill) | registers greeting + spirit-scan | registers greeting + trivia-ask + clue-hunt | registers greeting + moon-omen | skeleton-core/core.js |
| Trigger bus (haunt dispatch) | haunt('command:scan', ...) | haunt('command:trivia'/'command:clue', ...) | haunt('command:omen'/'timer:nightly', ...) | skeleton-core/core.js |
| Logging | imports logger, renders ritual log panel | imports logger, renders haunt log panel | imports logger, renders omen log panel | skeleton-core/logger.js |
| Error handling (HauntError, captureError) | imports both, thrown by skill on bad input | imports HauntError, caught by ritual | imports both, thrown by skill on bad date, caught by ritual | skeleton-core/errors.js |
| Skill contract | greetingSkill imported + registered; spirit-scan follows contract | greetingSkill imported + registered; both game skills follow contract | greetingSkill imported + registered; moon-omen follows contract | skeleton-core/skills.js |
| Agent config | imports base config, extends agentName/skills | imports base config, extends agentName/skills | imports base config, extends agentName/skills | skeleton-core/config.js |
| Theme tokens (dark bg, orange, purple) | links tokens.css, terminal face | links tokens.css, playful face | links tokens.css, night-sky face | skeleton-core/tokens.css |

The three apps share the entire engine and differ only in their skills and their UI layer -
one skeleton, three faces.
