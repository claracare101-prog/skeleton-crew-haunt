// skeleton-core/core.js -- the shared engine, imported by both apps.
import { logger } from "./logger.js";
import { HauntError, captureError } from "./errors.js";

/**
 * summon(config) -- create a bound agent with its own skill registry and trigger bus.
 * Agent API:
 *   registerSkill(name, skill)      -- add a skill to the registry
 *   summonSkill(name, payload)      -- run a skill directly (wrapped in ritual)
 *   haunt(event, payload)           -- dispatch to all skills listening for the event
 */
export function summon(config) {
  const agent = {
    config: config || {},
    skills: new Map(),
    registerSkill(name, skill) {
      if (!skill || typeof skill.run !== "function") {
        throw new HauntError("Invalid skill: " + name, "SKILL_INVALID");
      }
      this.skills.set(name, skill);
      logger.info("skill registered: " + name);
      return this;
    },
    async summonSkill(name, payload) {
      const skill = this.skills.get(name);
      if (!skill) {
        const safe = captureError(new HauntError("Unknown skill: " + name, "SKILL_UNKNOWN"), "summonSkill");
        return { ok: false, error: safe };
      }
      return ritual(name, () => skill.run(payload));
    },
    async haunt(event, payload) {
      const listeners = [...this.skills.values()].filter(s => s.triggers.includes(event));
      logger.spirit("haunt event dispatched: " + event + " to " + listeners.length + " skill(s)");
      const results = [];
      for (const skill of listeners) {
        results.push(await ritual(skill.name, () => skill.run(payload)));
      }
      return results;
    },
  };
  logger.info("agent summoned: " + (agent.config.agentName || "unnamed"));
  return agent;
}

/**
 * ritual(fn) -- wrap any skill run with logging + error capture.
 * Never lets an exception escape to the caller.
 */
export async function ritual(label, fn) {
  logger.spirit("ritual begins: " + label);
  try {
    const out = await fn();
    logger.spirit("ritual ends: " + label);
    return out && out.ok === true ? out : { ok: false, error: "skill returned no verdict" };
  } catch (err) {
    const safe = captureError(err, label);
    return { ok: false, error: safe };
  }
}

/** Re-export so apps can import everything core-related from core.js if desired. */
export { HauntError, captureError };
