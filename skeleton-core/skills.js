// skeleton-core/skills.js -- skill contract and built-in greeting skill.
// Apps register their own skills through core.js registerSkill().
import { HauntError } from "./errors.js";

/*
  Skill contract -- every skill must follow this shape:
  {
    name: string,         // unique slug
    triggers: string[],   // event names this skill responds to
    run(payload)          // async function -> { ok: true, result: any }
                          // throw HauntError on failure
  }
*/

export const greetingSkill = {
  name: "greeting",
  triggers: ["message:greet"],
  async run(payload) {
    const who = (payload && payload.name) ? String(payload.name) : "stranger";
    if (who.length > 100) {
      throw new HauntError("Name too long", "GREET_TOO_LONG", { payload });
    }
    return { ok: true, result: "Greetings, " + who + ". The haunt welcomes thee." };
  },
};
