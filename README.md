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
      spirit-scan.js          detector battery skill (App 1's skill, pure + tested)

  tests/                      node:test suite (no dependencies)
    spirit-scan.test.mjs      6 tests: sample, per-issue, empty, clean
    moon-omen.test.mjs        7 tests: known phases, cycle, bad date
  package.json                { "type": "module", "test": "node --test tests/*.test.mjs" }
  .github/workflows/test.yml  CI: node --check all JS + npm test (push via web UI)

  app-security-ritual/        App 1 - terminal style security scanner
    index.html
    styles.css                extends tokens.css, monospace terminal look
    app.js                    imports spirit-scan skill from core, UI wiring, Markdown export
    pre-commit.mjs            the scanner as a real git pre-commit hook (blocks on High)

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

## Comparison: one skeleton, three faces

Every row below names the exact same skeleton-core module that both apps import and use.
Verified against the actual import statements in each app.

| Feature | App 1 (app-security-ritual) | App 2 (app-trivia-haunt) | App 3 (app-moon-omen) | Shared module |
|---|---|---|---|---|
| Agent engine (summon) | imports summon, creates agent | imports summon, creates agent | imports summon, creates agent | skeleton-core/core.js |
| Plugin registration (registerSkill) | registers greeting + spirit-scan | registers greeting + trivia-ask + clue-hunt | registers greeting + moon-omen | skeleton-core/core.js |
| Trigger bus (haunt dispatch) | haunt('command:scan', ...) | haunt('command:trivia'/'command:clue', ...) | haunt('command:omen'/'timer:nightly', ...) | skeleton-core/core.js |
| Logging | imports logger, renders ritual log panel | imports logger, renders haunt log panel | imports logger, renders omen log panel | skeleton-core/logger.js |
| Error handling (HauntError, captureError) | imports both, thrown by skill on bad input | imports HauntError, caught by ritual | imports both, thrown by skill on bad date, caught by ritual | skeleton-core/errors.js |
| Skill contract | greetingSkill imported + registered; spirit-scan imported from core | greetingSkill imported + registered; both game skills follow contract | greetingSkill imported + registered; moon-omen imported from core | skeleton-core/skills.js + skills/ |
| Agent config | imports base config, extends agentName/skills | imports base config, extends agentName/skills | imports base config, extends agentName/skills | skeleton-core/config.js |
| Theme tokens (dark bg, orange, purple) | links tokens.css, terminal face | links tokens.css, playful face | links tokens.css, night-sky face | skeleton-core/tokens.css |

The three apps share the entire engine and differ only in their skills and their UI layer -
one skeleton, three faces.

## Build a 4th app in 10 minutes

The reusability claim, with real numbers (measured with `wc -l` on 3 Dec 2026).
You do NOT write the engine again. You write one skill and one thin UI shell.

| What it is | Lines | You write it? |
|---|---|---|
| skeleton-core engine: config, summon/registerSkill/haunt/ritual, logger, errors, greeting, theme tokens (6 modules) | 159 | No — import it |
| Core skills: moon-omen (49) + spirit-scan (147) | 196 | No — import them, or copy the pattern |
| App 1 (Security Ritual): app.js + HTML + CSS | 294 | — |
| App 2 (Trivia Haunt): app.js + HTML + CSS | 430 | — |
| App 3 (Moon Omen): app.js + HTML + CSS | 314 | — |

Proof it works: App 1's `app.js` shrank from 223 lines to 148 lines when the
spirit-scan detector battery moved into `skeleton-core/skills/` — the same
147-line skill now powers the scanner UI and the test suite, written once.
App 3 was built the same way: its 49-line moon-omen skill started as a stub
plugin and was promoted into a full app without touching the engine.

Steps (about 10 minutes):

1. Copy `app-moon-omen/` to `app-your-idea/` — the smallest app (314 lines total).
2. Write your skill in `skeleton-core/skills/your-skill.js` following the contract
   in `skeleton-core/skills.js`: `{ name, triggers, run(payload) }` returning
   `{ ok: true, result }` or throwing `HauntError`. Keep it pure (no DOM) so
   `node:test` can import it — see `tests/` for examples.
3. In `app-your-idea/app.js`: import `summon`, `logger`, `greetingSkill` and your
   skill, `summon(config)`, `registerSkill` each skill, then wire 2–3 DOM ids.
4. Skin it: link `../skeleton-core/tokens.css`, then add your own `styles.css`.
5. Serve and test: `python3 -m http.server 8000`, open your folder, add a test
   in `tests/`, run `npm test` (13 tests, no dependencies).

## Tests

```
npm test   # node:test, 13 tests, zero dependencies
```

`tests/spirit-scan.test.mjs` covers the haunted sample (5 findings, 3 High /
2 Medium), each planted issue alone, the other detectors, clean text, and the
empty-input error. `tests/moon-omen.test.mjs` covers known phases (2000-01-06 =
New Moon, 2000-01-21 = Full Moon, 2026-12-03 = Last Quarter), the walk across
one lunar cycle, and the bad-date error. `tests/pre-commit.test.mjs` builds
throwaway git repos and runs the real hook: staged secret blocks (exit 1),
clean passes (exit 0), Medium-only warns (exit 0), installed layout works.
CI runs `node --check` on every JS file
plus `npm test` on every push (`.github/workflows/test.yml`).

## Use App 1 for real: pre-commit hook

The scanner is not just a demo page. `app-security-ritual/pre-commit.mjs`
runs the same 13-detector battery on every `git commit`:

```
cp skeleton-crew-haunt/app-security-ritual/pre-commit.mjs .git/hooks/pre-commit
cp -r skeleton-crew-haunt/skeleton-core .git/hooks/skeleton-core
chmod +x .git/hooks/pre-commit
```

Any High finding (exposed API key, hardcoded password, private key, AWS key,
wildcard CORS, default credentials, TLS off, high-entropy secret) blocks the commit with the file,
finding, and evidence printed. Medium/Low only warn. `node pre-commit.mjs
[file ...]` scans on demand (no args = staged files). Exit codes: 0 clean or
warnings only, 1 blocked, 2 hook failed. A bare random token with no label
is caught by the entropy detector, and `.security-ritual-allowlist` at the
repo root silences known-safe fixture values (one exact value per line) and
whole files (`file:<glob>` lines).

Note: the build VM's `git` wrapper quarantines `.git/hooks` in test repos, so a
live `git commit` demo cannot run there — the hook itself is verified by direct
invocation in both layouts (19/19 tests, including the installed layout).

## Install in one command

No copy-paste — one command installs the hook into the repo you are in:

```
npx github:claracare101-prog/skeleton-crew-haunt#main
```

It finds your repo root, copies the hook + `skeleton-core` into your hooks
directory, makes it executable, and dry-runs it against a fake secret to
prove it blocks (exit 1) before reporting success. No arguments = install.
`security-ritual scan [file ...]` scans on demand; `--help` shows usage. (After npm publish, `npx security-ritual` works directly.)
Zero dependencies, Node >= 18. Full docs: `security-ritual/README.md`.

Other ways in:

- **From GitHub, no npm account needed:** `npx github:claracare101-prog/skeleton-crew-haunt#main`
- **Manual copy:** see "Use App 1 for real: pre-commit hook" above.

Status, honest: `npx security-ritual` from the published npm package is NOT
live yet — the package is not published (name `security-ritual` is available;
publishing needs an npm account + verified email + 2FA, a human step — see
`security-ritual/README.md`). The tarball install was tested locally with
`npm pack` (hook installs, fake-secret commit blocked exit 1, clean commit
passes exit 0). `npx github:claracare101-prog/skeleton-crew-haunt#main` works from `main` (branch merged 3 Dec 2026; `--help` verified exit 0 from the remote).
