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
