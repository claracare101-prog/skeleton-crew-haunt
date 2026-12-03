# skeleton-core

The shared engine. One skeleton, three faces. Import; never copy.

## Files

| File | Purpose |
|------|---------|
| `config.js` | Base agent config object (name, skill list, trigger list) |
| `core.js` | `summon()`, `registerSkill()`, `summonSkill()`, `haunt()`, `ritual()` |
| `logger.js` | Ring-buffer logger: `info`, `warn`, `spirit`, `getLogs()` |
| `errors.js` | `HauntError` class + `captureError()` |
| `skills.js` | Skill contract docs + built-in `greeting` skill |
| `tokens.css` | Dark Halloween theme tokens shared by all apps |
| `skills/moon-omen.js` | Moon phase omen skill: computes the moon phase for a date and returns a one-line omen — App 3's skill, and the example of how any external skill plugs into `registerSkill()` without touching core code |
| `skills/spirit-scan.js` | Detector battery skill: 13 detectors (secrets, URLs, config, entropy) as a pure `scanText()` function + the `spirit-scan` skill — App 1's skill, moved into core in round 2 so the test suite can import it directly. App 1's `app.js` shrank from 223 to 148 lines when it moved here. |

## How it works

```
summon(config)
  -> agent with registerSkill / summonSkill / haunt
       |
       +-- registerSkill(name, skill)  adds to registry
       +-- summonSkill(name, payload)  runs skill via ritual()
       +-- haunt(event, payload)       dispatches to skills whose
                                       triggers include the event
       +-- ritual(label, fn)           wraps run(): logs start/end,
                                       catches errors via captureError
```

All log output goes through `logger.js`. Errors go through `captureError()` in `errors.js`. Apps never call `console.log` directly for their own events.

## Spawning a new app from this skeleton

1. Copy the app-template folder (or start from scratch).
2. Create your app's `config.js` extending the base:
   ```js
   import base from '../skeleton-core/config.js';
   export default { ...base, agentName: 'My App', skills: ['my-skill'] };
   ```
3. Import and summon the agent:
   ```js
   import { summon } from '../skeleton-core/core.js';
   import cfg from './config.js';
   const agent = summon(cfg);
   ```
4. Write your skill following the contract in `skills.js`, then register it:
   ```js
   agent.registerSkill('my-skill', mySkill);
   ```
5. Dispatch events with `agent.haunt('my-trigger', payload)` or call
   `agent.summonSkill('my-skill', payload)` directly.
6. Import `tokens.css` for automatic Halloween theming.

That is all.
