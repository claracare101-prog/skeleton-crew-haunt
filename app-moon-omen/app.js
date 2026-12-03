// app-moon-omen/app.js -- moon-omen skill + night-sky UI wiring.
// Core modules imported from skeleton-core (shared, never copied).
import { summon } from '../skeleton-core/core.js';
import { logger } from '../skeleton-core/logger.js';
import { HauntError, captureError } from '../skeleton-core/errors.js';
import { greetingSkill } from '../skeleton-core/skills.js';
import { moonOmenSkill } from '../skeleton-core/skills/moon-omen.js';
import baseConfig from '../skeleton-core/config.js';

const config = { ...baseConfig, agentName: 'Moon Omen', skills: ['moon-omen'] };

// Summon the agent and register both skills
const agent = summon(config);
agent.registerSkill('greeting', greetingSkill);
agent.registerSkill('moon-omen', moonOmenSkill);

// --- Moon rendering ---------------------------------------------------
// phaseIndex: 0 New, 1 Waxing Crescent, 2 First Quarter, 3 Waxing Gibbous,
// 4 Full, 5 Waning Gibbous, 6 Last Quarter, 7 Waning Crescent.
const PHASE_NAMES = [
  'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
  'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent',
];
const ILLUMINATION = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25];

function moonShadowStyle(phaseIndex) {
  const frac = ILLUMINATION[phaseIndex];
  if (frac >= 1) return 'display:none';
  const cover = Math.round((1 - frac) * 100);
  // Waxing (idx < 4): light grows from the right, shadow sits left.
  // Waning (idx > 4): light shrinks from the right, shadow sits right.
  const side = phaseIndex < 4 ? 'left:0' : 'right:0';
  return side + ';width:' + cover + '%';
}

// --- DOM references ----------------------------------------------------
const $ = id => document.getElementById(id);
const dateEl = $('omen-date');
const btnEl = $('omen-btn');
const phaseEl = $('phase-name');
const omenEl = $('omen-text');
const dateLineEl = $('omen-date-line');
const discEl = $('moon-disc');
const shadowEl = $('moon-shadow');
const stripEl = $('phase-strip');
const logOutput = $('log-output');

function renderLogs() {
  const logs = logger.getLogs().slice(-8);
  logOutput.innerHTML = logs
    .map(e => `<div class="log-${e.level}">[${e.level}] ${e.msg}</div>`)
    .join('');
}

function renderOmen(result) {
  const idx = result.phaseIndex;
  phaseEl.textContent = PHASE_NAMES[idx];
  omenEl.textContent = result.omen;
  dateLineEl.textContent = 'Reading for ' + new Date(result.date).toDateString() + '.';
  shadowEl.style.cssText = moonShadowStyle(idx);
  discEl.setAttribute('aria-label', 'Moon phase: ' + PHASE_NAMES[idx]);
  [...stripEl.children].forEach((chip, i) => {
    chip.classList.toggle('active', i === idx);
  });
  renderLogs();
}

function renderStrip() {
  stripEl.innerHTML = '';
  PHASE_NAMES.forEach((name, i) => {
    const chip = document.createElement('button');
    chip.className = 'phase-chip';
    chip.type = 'button';
    chip.setAttribute('aria-label', name);
    chip.innerHTML = '<span class="mini-moon"><span class="mini-shadow" style="' +
      moonShadowStyle(i) + '"></span></span><span class="mini-name">' + name + '</span>';
    chip.addEventListener('click', () => {
      // Jump the date picker by whole lunar steps is overkill; just show the phase.
      phaseEl.textContent = name;
      omenEl.textContent = 'Phase ' + (i + 1) + ' of 8 in the lunar cycle. Pick a date above to read its omen.';
      dateLineEl.textContent = '';
      shadowEl.style.cssText = moonShadowStyle(i);
      discEl.setAttribute('aria-label', 'Moon phase: ' + name);
      [...stripEl.children].forEach((c, j) => c.classList.toggle('active', j === i));
    });
    stripEl.appendChild(chip);
  });
}

// --- Reveal flow --------------------------------------------------------
async function reveal(dateValue) {
  btnEl.disabled = true;
  btnEl.textContent = 'reading the sky...';
  logger.info('omen requested for ' + dateValue);
  try {
    const result = await agent.haunt('command:omen', { date: dateValue });
    const outcome = result[0];
    if (outcome && outcome.ok) {
      renderOmen(outcome.result);
    } else {
      omenEl.textContent = outcome ? outcome.error : 'Unknown error during the reading.';
    }
  } catch (err) {
    omenEl.textContent = captureError(err, 'moon-omen');
  }
  renderLogs();
  btnEl.disabled = false;
  btnEl.textContent = 'Reveal the Omen';
}

btnEl.addEventListener('click', async () => {
  const value = dateEl.value;
  if (!value) {
    const safe = captureError(new HauntError('Pick a date first.', 'MOON_NO_DATE'), 'moon-omen');
    omenEl.textContent = safe;
    renderLogs();
    return;
  }
  await reveal(value);
});

// --- Tonight's omen on load (timer:nightly trigger) ---------------------
// The moon-omen skill listens for both 'command:omen' and 'timer:nightly';
// loading the page fires the nightly reading for today.
dateEl.valueAsDate = new Date();
renderStrip();
agent.haunt('timer:nightly', {}).then(result => {
  const outcome = result[0];
  if (outcome && outcome.ok) renderOmen(outcome.result);
  renderLogs();
});
renderLogs();
