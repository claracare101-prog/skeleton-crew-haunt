// skeleton-core/skills/moon-omen.js
// Third-party-style stub skill: moon-phase omen (not used by either app).
// Demonstrates the registerSkill plugin API and skill contract.
import { HauntError } from '../errors.js';

function moonPhase(date) {
  const origin = new Date('2000-01-06T00:00:00Z');
  const diff = (date.getTime() - origin.getTime()) / 86400000;
  const cycle = 29.53058867;
  const pos = ((diff % cycle) + cycle) % cycle;
  return Math.floor(pos / (cycle / 8));
}

const PHASES = [
  'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
  'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent',
];

const OMENS = [
  'A blank slate cloaks the haunt -- new curses may be cast.',
  'The veil thins as the light grows -- beware rising spirits.',
  'Equilibrium. Neither dark nor light shall win tonight.',
  'Power swells. The harvest ritual nears its peak.',
  'The Full Moon tears the veil wide. All spirits walk free.',
  'Strength ebbs. Bind loose spirits before the light fades.',
  'Half the power gone. Rest and reflect on past rituals.',
  'Darkness reclaims the sky. Prepare the next conjuring.',
];

export const moonOmenSkill = {
  name: 'moon-omen',
  triggers: ['command:omen', 'timer:nightly'],
  async run(payload) {
    const date = (payload && payload.date) ? new Date(payload.date) : new Date();
    if (isNaN(date.getTime())) {
      throw new HauntError('Invalid date for moon-omen', 'MOON_BAD_DATE', { payload });
    }
    const idx = moonPhase(date);
    return {
      ok: true,
      result: {
        phase: PHASES[idx],
        phaseIndex: idx,
        omen: OMENS[idx],
        date: date.toISOString(),
      },
    };
  },
};
