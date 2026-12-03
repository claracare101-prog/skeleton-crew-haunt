# BUILD-LOG.md

Step-by-step journal of the skeleton-crew-haunt build, written as work was completed.

---

## Step 1 — Spec (requirements, design, tasks)

**Why first:** A spec written before any code means the code is verified against explicit
requirements rather than discovered requirements. It also creates the comparison table
contract upfront so there is no risk of writing apps that do not actually satisfy it.

Created `.kiro/specs/skeleton-crew/` with three files:

- `requirements.md`: the core contract, both apps, shared-import rule, README comparison
  table constraint, skill-stub requirement, BUILD-LOG requirement.
- `design.md`: shared design tokens (the exact CSS variable names and values), how the
  two UIs differ (terminal vs playful) while both derive from the same tokens, and how
  the core module graph works (config -> logger -> errors -> skills/core).
- `tasks.md`: ordered checklist from spec through each module, both apps, root files,
  and final verification.

---

## Step 2 — skeleton-core: tokens.css

**Why:** Both apps import this before any JS runs, so it needs to exist and be correct
before either app can be visually tested. Established the full token set:
--bg, --bg-raised, --ink, --accent (orange), --accent-2 (purple), --muted, --danger,
--warn, --ok, --display-font, --mono-font, --radius-sharp, --radius-soft, --speed.

---

## Step 3 — skeleton-core: logger.js

**Why before errors/core:** Errors import the logger (captureError calls logger.warn),
and core imports both. The dependency order is logger -> errors -> core, so logger
had to be written first.

Ring buffer of 200 entries. Three levels: info, warn, spirit. Single exported object
with four methods: info(), warn(), spirit(), getLogs(). The getLogs() accessor is what
both apps use to populate their on-screen log panels.

---

## Step 4 - skeleton-core: errors.js
HauntError extends Error with code and context fields.
captureError() is the single error sink: logs via logger.warn, returns safe string.

## Step 5 - skeleton-core: skills.js
Skill contract documented above greetingSkill so contract and example are co-located.
Both apps import greetingSkill and register it, making the table claim verifiably true.

## Step 6 - skeleton-core: config.js
Plain object: agentName, skills list, triggers list.
Both apps spread it and override agentName and skills for their context.

## Step 7 - skeleton-core: core.js
summon(config) returns an agent object with registerSkill, summonSkill, and haunt.
ritual(label, fn) wraps any skill run: logs start and end, catches errors via
captureError, never throws to callers (returns {ok:false, error} instead).
HauntError and captureError are re-exported from core.js for apps that want one
import point.

## Step 8 - skeleton-core/skills/moon-omen.js
Third-party-style stub. Computes moon phase from a date using a known lunation
origin (2000-01-06) and a 29.53-day cycle, maps phase index to name and omen line.
Throws HauntError for invalid dates.
Not imported by either app; exists purely to demonstrate the plugin API.

## Step 9 - skeleton-core/README.md

Wrote the core README last among the core files, once every module was settled, so the documentation would describe the real API rather than an aspirational one. The file has two main jobs: a compact reference table for each module, and a literal five-step recipe for spawning a new app from this skeleton. The recipe uses concrete code snippets (extend config, call summon, write a skill, registerSkill, haunt) so a developer can go from zero to a working agent-backed app in under ten minutes. Added one line about moon-omen.js in the files table so the third-party-skill concept is discoverable without being over-explained.

---

## Step 10 - app-security-ritual/ (App 1 — terminal style)

This app was designed to feel like a terminal session that happens to live in a browser tab. The design constraint was to use only tokens from tokens.css — no inline colors — and to pick the terminal subset of them: --ok (green) for normal text, --warn (amber) for medium-severity findings, --danger (red) for high-severity ones, --accent (orange) only for the button and severity badges. The result is a dark screen where the text color carries all the semantic weight, exactly the way a real terminal does.

The spirit-scan skill is a battery of eleven regex detectors across three categories. The detector objects carry their own type, severity, plain-language explanation, and fix suggestion, so the skill's run() function is a pure loop — it never hardcodes any UI text. That separation makes it easy to add or remove detectors without touching the rendering code.

Each detector's pattern is cloned with new RegExp() inside run() to reset the lastIndex before every scan; this is a subtle but important correctness point for stateful regexes used in a loop.

The UI was wired after the skill was written and tested in isolation. The haunt('command:scan', payload) call goes through core.js ritual(), which means every scan start and end is automatically logged to the ring buffer and visible in the on-screen ritual-log panel at the bottom of the page.

One deliberate UX decision: the page carries a subtitle reading "Heuristic scan only — not a full audit" in every state. This keeps the app honest about what client-side regex scanning can and cannot do.

---

## Step 11 - app-trivia-haunt/ (App 2 — playful style)

The goal was to make this feel like the opposite of App 1 while sharing every core module. The same tokens.css drives a completely different palette choice: --accent-2 (deep purple) as the dominant hue for borders and progress, --accent (orange) for headings and primary buttons, rounded cards (--radius-soft: 20px), and CSS transitions on hover states. Neither app overrides any token value; they just pick different subsets.

The two skills — trivia-ask and clue-hunt — are small and symmetrical. Each checks whether the payload includes an answer or a guess; if yes it evaluates and returns feedback, if no it returns the next question or clue. That dual-mode behavior lets the UI call the same skill through the same agent.haunt() path for both fetching content and checking answers, which keeps the app.js event handlers thin.

The question data (10 entries, real Halloween history and folklore facts) and hunt clues (5 entries, single lowercase-word answers) are plain arrays defined at module scope. They were written to be verifiably correct — each fact field states a source-checkable claim rather than a vague assertion.

Score, streak, and best-score tracking are managed in a plain state object. Best score persists via localStorage with a try/catch guard so the app still works in environments where localStorage is blocked. The final verdict screen gives different messages depending on whether the player scored above 70% in trivia or completed all five hunt clues, so there is a real payoff to doing well.

---

## Step 12 - Root README.md

The comparison table was the last thing written, after both apps existed and their imports were confirmed. The temptation with a comparison table is to write what you intend to be true and then not check. Instead, grep was run against the actual import statements in both app.js files before any row was committed to the table. Every claim in the table is true against the real code at time of writing.

The architecture section uses a plain ASCII tree and a data-flow diagram instead of prose because those formats are faster to scan and harder to make vague. The run instructions use the same python3 -m http.server invocation that was used throughout development, so they are tested by definition.

---

## Step 13 - .kiro/steering/design-system.md

Wrote the steering file to match the design-system rule that was already enforced during development: the token palette, the two type stacks, the radii split between apps, and the four hard bans (no emoji, no external requests, no hues outside the token set, no console.log in app code). Having it in steering means any future agent working in this repo will read and follow the same constraints automatically.

---

## Step 14 - Footer credits and final verification

Added a "Built with Kiro for Kiroween 2026" footer to both app pages (index.html in app-security-ritual and app-trivia-haunt). Each footer is styled with tokens only — border-top from --muted or --accent-2, text in --muted — so it is visible but does not compete with the app content. Added a matching statement to the root README.

Ran node --check on every JS file. All passed. Served the repo root with python3 -m http.server and curled both index pages and all app.js files to confirm HTTP 200. No build-breaking errors were found.

---

## Step 15 - Jury-driven revision (3 Dec 2026, after submission)

A judge simulation (skill juri-penilai, rubric Kiroween resmi 5x20%) scored the
submitted entry 4.0/10 and failed it: Presentation 4, Innovation 3, Tech 4.
Three fixes were applied, all inside the same skeleton, no core logic copied:

**App 3 — Moon Omen.** The moon-omen skill (previously a stub showing the plugin
API) became a third full app in `app-moon-omen/`: index.html, styles.css, app.js.
It imports the same five core modules as the other two apps, registers greeting +
moon-omen, and dispatches through `haunt('command:omen')` and `haunt('timer:nightly')`.
On load it auto-reads tonight's omen via the nightly trigger; a date picker reads
any other night; an 8-phase strip lets the visitor explore all phases. Moon disc
rendering is pure CSS (lit fraction from the phase index, waxing lit from the
right, waning from the left). This answers the 2025 winner pattern (Impulse Kit
won Best Skeleton Crew with three apps): the entry now shows three faces, not the
two-app minimum.

**Agent hooks (real, v1 schema).** `.kiro/hooks/js-syntax-check.json` follows the
official Kiro hooks schema (kiro.dev/docs/hooks/, Nov 2026): `version: "v1"`,
two hooks — PostFileSave and PostFileCreate, matcher `\.js$`, action
`command: node --check {{filePath}}`. Honest semantics per the docs: file triggers
fire only on changes made by the agent, not on manual editor saves; command
actions cost no credits. The command itself was verified by running `node --check`
on every JS file in the repo (9/9 pass). The hook file was JSON-validated and its
required fields asserted in code.

**Polish.** `favicon.svg` (crescent moon, token colors) linked from all three apps
— this also removes the only console error anywhere (favicon.ico 404). App 1 got a
one-click "Load a haunted sample" button: a deploy config with 5 planted issues,
each tripping exactly one detector (5 findings: 3 High / 2 Medium), so a first-time
visitor sees the value in seconds. ARIA labels added to buttons and inputs in all
three apps.

**Verification round 2 (all local, 3 Dec ~19:10 WIB).** `node --check` 9/9 JS files
pass. Hook JSON parses and carries the required v1 fields. Local serve + curl: all
19 URLs HTTP 200 (3 app pages, favicon, all core modules, both stylesheets, bonus
blog). Headless Chromium (Playwright, cached chromium-1255) exercised all three
apps end to end, 12/12 checks pass: App 1 sample fills the box and scans to
"Spirits found: 5 (High: 3 / Medium: 2 / Low: 0)", empty input returns the safe
SCAN_EMPTY message; App 2 trivia Q1 correct scores 10 with the Stingy Jack fact,
hunt clue 1 "bat" solves; App 3 auto-reads tonight's omen on load, 2000-01-06
reads New Moon, phase-strip chip selects Full Moon. Zero console errors in all
three apps. README comparison table re-verified by grep against the real imports
before committing (App 3 rows true). Video: frames of the submitted 118 s demo
were read directly from the local file — App 1 live scan (8 spirits), App 2 trivia
correct + hunt "bat" correct, close with both URLs. No re-cut needed; the video
predates App 3 and the new Devpost description says so honestly and points judges
to the App 3 live link.

Docs updated in the same commit: root README (tree, run steps, comparison table
now has the App 3 column), skeleton-core README (moon-omen is App 3's skill now),
spec tasks 16-19, this log. Devpost description was rewritten as a draft only
(`~/workspace/bounties-other/kiroween/devpost-description-draft.md`) — the parent
pastes it; the old approved "how Kiro was used" draft (1 Dec) is now outdated
because it says hooks were NOT used, and the new draft supersedes it.

## Step 16 — Jury round 2 fixes (3 Dec, after 5.6/10 verdict, bar 7.0)

1. **Moon Omen clip + screenshots.** Playwright `recordVideo` silently drops the
   file on this VM (its ffmpeg mux writes nothing even though the binary works),
   so the clip was captured as a frame sequence (5 fps target, 90 frames) and
   stitched with system ffmpeg at 3 fps: `moon-omen-clip.mp4`, 30.0 s, 88.9 KB.
   Verified frame by frame: tonight Last Quarter, 2000-01-06 New Moon, Full Moon
   chip, back to tonight. Zero console errors. Three fresh Devpost screenshots
   (`devpost-shot-moon-omen.png`, `devpost-shot-app1-scan.png` with 5 findings,
   `devpost-shot-app2-trivia.png` with Score 10) — all read back visually.
   Clip + screenshots are handed to the parent for the Devpost upload (no login
   from here).
2. **"Build a 4th app in 10 minutes" guide + real LOC.** Measured with `wc -l`:
   core engine 159 lines (6 modules), core skills 196, App 1 294 / App 2 430 /
   App 3 314. Proof: App 1's `app.js` shrank 223 -> 148 lines when spirit-scan
   moved into core. Guide added to README + a section in the bonus blog (which
   now says three apps, not two).
3. **Test suite + CI.** `spirit-scan` moved from App 1's `app.js` into
   `skeleton-core/skills/spirit-scan.js` as a pure function (behaviour identical,
   verified by the same headless checks). `tests/` has 13 node:test tests
   (6 spirit-scan, 7 moon-omen), `npm test` 13/13, zero dependencies.
   `.github/workflows/test.yml` (node --check all JS + npm test) is prepared in
   the working tree but NOT pushed — the gh token has no workflow scope, the
   parent pushes it via the GitHub web UI.
4. **App 1 Markdown export.** "Export report (.md)" button downloads the scan
   as a Markdown report (counts + every finding with evidence, explanation,
   fix). Verified in headless Chromium: downloaded file contains all 5 findings
   and the 3 High / 2 Medium counts.

Verification (local, 3 Dec ~19:50 WIB): node --check all JS files OK, `npm test`
13/13, headless Chromium regression 12/12 (App 1 sample scan + empty-scan safe
error + export button, App 2 Q1 correct + next question + hunt "bat", App 3
tonight + 2000-01-06 + Full Moon chip), zero console errors in all three apps.

## Step 17 — Jury round 3 fixes (3 Dec, after 6.2/10 verdict, bar 7.0)

Round 3 said the polish ceiling is ~6.7 and the only road past 7.0 is a real
problem feature, naming App 1 as a real pre-commit hook. Built exactly that:

- **`app-security-ritual/pre-commit.mjs`** — the scanner as a git pre-commit
  hook. Install: copy the file to `.git/hooks/pre-commit`, copy `skeleton-core/`
  next to it, `chmod +x`. Every `git commit` scans staged files with the same
  11-detector battery; any High finding blocks the commit (exit 1) with file,
  finding, and evidence printed; Medium/Low only warn (exit 0). Manual mode:
  `node pre-commit.mjs [file ...]`. Exit 2 when the hook itself fails. The skill
  module is resolved from two candidate layouts (installed `.git/hooks/` and
  in-repo `app-security-ritual/`), so the same file works in both places.
- **Tests:** `tests/pre-commit.test.mjs` builds throwaway git repos and runs the
  real hook: staged secret blocks (exit 1), clean passes, Medium-only warns,
  nothing staged passes, explicit file arg works, installed layout works.
  `npm test` now 19/19 (13 lama + 6 baru), zero dependencies.
- **Discoverable:** App 1 page now has a "use it for real — pre-commit hook"
  panel with the install commands; README has a matching section.
- **VM limitation, honest:** this VM's `git` wrapper quarantines `.git/hooks`
  in test repos ("repo hooks never run here"), so a live `git commit` demo
  cannot run on this VM — the hook is verified by direct invocation in both
  layouts instead. One test initially failed for exactly this reason (a `git
  add` after the copy moved the hook away); fixed by staging before copying.

Verification (local, 3 Dec ~20:05 WIB): node --check all JS OK, `npm test`
19/19, headless Chromium regression App 1 (sample scan 5 + export button +
hook panel, zero console errors). App 2/3 untouched since round 2 (12/12 then).
