// app-trivia-haunt/app.js
// Core imported from skeleton-core (shared engine, never copied).
import { summon } from '../skeleton-core/core.js';
import { logger } from '../skeleton-core/logger.js';
import { HauntError } from '../skeleton-core/errors.js';
import { greetingSkill } from '../skeleton-core/skills.js';
import baseConfig from '../skeleton-core/config.js';

const config = { ...baseConfig, agentName: 'Trivia Haunt', skills: ['trivia-ask', 'clue-hunt'] };

// --- Trivia questions (10 real Halloween/folklore/horror facts) -----------
const TRIVIA = [
  { q: 'What is the origin of the jack-o-lantern tradition?',
    opts: ['Ancient Egypt','Irish folklore about Stingy Jack','Roman harvest festival','Medieval English guilds'],
    ans: 1, fact: 'Irish legend tells of Stingy Jack, condemned to wander with a coal inside a carved turnip.' },
  { q: 'In what year was the original Halloween film released?',
    opts: ['1974','1978','1980','1982'],
    ans: 1, fact: 'John Carpenter directed Halloween in 1978 on a budget of roughly $325,000.' },
  { q: 'Which holiday is Halloween historically linked to?',
    opts: ['All Saints Day','Dia de Muertos','Diwali','Guy Fawkes Night'],
    ans: 0, fact: 'Halloween falls on 31 October, the eve of All Saints Day (All Hallows Eve).' },
  { q: 'The Old English ancestor of the word "witch" meant:',
    opts: ['to curse','to divine or prophesy','to fly','to transform'],
    ans: 1, fact: 'Old English wicce (fem.) meant one who practises divination or sorcery.' },
  { q: 'Which country originally carved turnips instead of pumpkins for lanterns?',
    opts: ['Scotland','England','Ireland','Wales'],
    ans: 2, fact: 'Irish immigrants brought the tradition to North America and switched to pumpkins.' },
  { q: 'What term describes the irrational fear of witches?',
    opts: ['Coimetrophobia','Wiccaphobia','Phasmophobia','Nyctophobia'],
    ans: 1, fact: 'Wiccaphobia is the persistent, irrational fear of witches and witchcraft.' },
  { q: 'The Celtic festival Samhain marks the end of which season?',
    opts: ['Winter','Spring','Summer','Harvest/Autumn'],
    ans: 3, fact: 'Samhain (1 November) marked the end of harvest and the start of winter in the Celtic calendar.' },
  { q: 'In Bram Stokers Dracula, how is the vampire ultimately destroyed?',
    opts: ['Sunlight','Holy water','A stake only','Decapitation plus a stake'],
    ans: 3, fact: 'In the novel Dracula is destroyed by decapitation combined with a stake.' },
  { q: 'Which U.S. city held witchcraft trials in 1692?',
    opts: ['Boston','Plymouth','Salem','Providence'],
    ans: 2, fact: 'The Salem witch trials of 1692 resulted in 20 executions in Massachusetts.' },
  { q: 'What does the word Halloween literally mean?',
    opts: ['Night of the dead','Hallowed evening','Harvest feast','Spirit crossing'],
    ans: 1, fact: 'Halloween is a contraction of All Hallows Evening, the night before All Saints Day.' },
];

// Scavenger hunt clues
const HUNT = [
  { clue: "I hang upside down in caves and fly when the sun goes down. What am I?", answer: "bat", hint: "Think cave-dwelling and winged." },
  { clue: "Carved from orange flesh, lit from inside, grinning at your door. What am I?", answer: "pumpkin", hint: "Jack-o... what?" },
  { clue: "Eight legs, silk traps, lurking in corners. What am I?", answer: "spider", hint: "Count the legs." },
  { clue: "I rise from the grave wrapped in ancient bandages. What am I?", answer: "mummy", hint: "Ancient Egyptian undead." },
  { clue: "I fly on a broomstick and brew potions by moonlight. What am I?", answer: "witch", hint: "Pointy hat, cauldron." },
];

// trivia-ask skill
const triviaAskSkill = {
  name: 'trivia-ask',
  triggers: ['command:trivia'],
  async run(payload) {
    const idx = (payload && payload.index != null) ? payload.index : 0;
    const item = TRIVIA[idx];
    if (!item) { const e = new Error('Question out of range'); throw e; }
    if (payload && payload.answer != null) {
      const correct = payload.answer === item.ans;
      logger.info('trivia answer idx=' + idx + ' correct=' + correct);
      return { ok: true, result: { type: 'answer', correct, fact: item.fact, ansIndex: item.ans } };
    }
    logger.info('trivia question idx=' + idx);
    return { ok: true, result: { type: 'question', idx, q: item.q, opts: item.opts } };
  },
};

// clue-hunt skill
const clueHuntSkill = {
  name: 'clue-hunt',
  triggers: ['command:clue'],
  async run(payload) {
    const step = (payload && payload.step != null) ? payload.step : 0;
    const item = HUNT[step];
    if (!item) { const e = new Error('Hunt step out of range'); throw e; }
    if (payload && typeof payload.guess === 'string') {
      const correct = payload.guess.trim().toLowerCase() === item.answer;
      logger.info('clue answer step=' + step + ' correct=' + correct);
      return { ok: true, result: { type: 'answer', correct, hint: item.hint, answer: item.answer } };
    }
    logger.info('clue step=' + step);
    return { ok: true, result: { type: 'clue', step, clue: item.clue } };
  },
};

// Summon the agent and register both skills
const agent = summon(config);
agent.registerSkill('greeting', greetingSkill);
agent.registerSkill('trivia-ask', triviaAskSkill);
agent.registerSkill('clue-hunt', clueHuntSkill);

// --- App state -------------------------------------------------------
const state = { mode: null, qIndex: 0, score: 0, streak: 0, best: 0, huntStep: 0, huntSolved: 0 };
try { state.best = Number(localStorage.getItem('trivia-haunt-best') || '0'); } catch (e) { state.best = 0; }

// --- DOM references --------------------------------------------------
const $ = id => document.getElementById(id);
const startScreen   = $('start-screen');
const triviaScreen  = $('trivia-screen');
const huntScreen    = $('hunt-screen');
const verdictScreen = $('verdict-screen');
const scoreEl    = $('score');
const streakEl   = $('streak');
const bestEl     = $('best');
const progressEl = $('progress-bar');
const logOutput  = $('log-output');

function showOnly(el) {
  [startScreen, triviaScreen, huntScreen, verdictScreen].forEach(s => s.classList.add('hidden'));
  el.classList.remove('hidden');
}

function updateHeader() {
  scoreEl.textContent  = 'Score: ' + state.score;
  streakEl.textContent = 'Streak: ' + state.streak;
  bestEl.textContent   = 'Best: ' + state.best;
}

function renderLogs() {
  const logs = logger.getLogs().slice(-6);
  logOutput.innerHTML = logs.map(e => '<div>[' + e.level + '] ' + e.msg + '</div>').join('');
}

// --- Trivia UI --------------------------------------------------------
async function loadQuestion() {
  const result = await agent.haunt('command:trivia', { index: state.qIndex });
  const data = result[0] && result[0].ok ? result[0].result : null;
  if (!data) return;
  $('question-num').textContent = 'Question ' + (state.qIndex + 1) + ' of ' + TRIVIA.length;
  $('question-text').textContent = data.q;
  $('trivia-feedback').classList.add('hidden');
  $('next-btn').classList.add('hidden');
  const grid = $('options-grid');
  grid.innerHTML = '';
  data.opts.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn';
    btn.textContent = opt;
    btn.addEventListener('click', () => answerTrivia(i, data.opts.length));
    grid.appendChild(btn);
  });
  progressEl.style.width = (state.qIndex / TRIVIA.length * 100) + '%';
  renderLogs();
}

async function answerTrivia(chosen, total) {
  const result = await agent.haunt('command:trivia', { index: state.qIndex, answer: chosen });
  const data = result[0] && result[0].ok ? result[0].result : null;
  if (!data) return;
  const btns = $('options-grid').querySelectorAll('.opt-btn');
  btns.forEach((b, i) => {
    b.disabled = true;
    if (i === data.ansIndex) b.classList.add('correct');
    else if (i === chosen && !data.correct) b.classList.add('wrong');
  });
  if (data.correct) { state.score += 10; state.streak++; } else { state.streak = 0; }
  if (state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem('trivia-haunt-best', String(state.best)); } catch(e) {}
  }
  updateHeader();
  const fb = $('trivia-feedback');
  fb.className = 'feedback ' + (data.correct ? 'ok-fb' : 'bad-fb');
  fb.textContent = data.correct ? 'Correct. ' + data.fact : 'Wrong. ' + data.fact;
  fb.classList.remove('hidden');
  $('next-btn').classList.remove('hidden');
  renderLogs();
}

$('next-btn').addEventListener('click', () => {
  state.qIndex++;
  if (state.qIndex >= TRIVIA.length) {
    showVerdict('trivia');
  } else {
    loadQuestion();
  }
});

// --- Hunt UI ----------------------------------------------------------
async function loadClue() {
  const result = await agent.haunt('command:clue', { step: state.huntStep });
  const data = result[0] && result[0].ok ? result[0].result : null;
  if (!data) return;
  $('clue-step').textContent = 'Clue ' + (state.huntStep + 1) + ' of ' + HUNT.length;
  $('clue-text').textContent = data.clue;
  $('clue-input').value = '';
  $('hunt-feedback').classList.add('hidden');
  progressEl.style.width = (state.huntStep / HUNT.length * 100) + '%';
  renderLogs();
}

$('clue-btn').addEventListener('click', async () => {
  const guess = $('clue-input').value;
  const result = await agent.haunt('command:clue', { step: state.huntStep, guess });
  const data = result[0] && result[0].ok ? result[0].result : null;
  if (!data) return;
  const fb = $('hunt-feedback');
  if (data.correct) {
    fb.className = 'feedback ok-fb';
    fb.textContent = 'Correct. The answer was: ' + data.answer;
    fb.classList.remove('hidden');
    state.huntStep++;
    state.huntSolved++;
    if (state.huntStep >= HUNT.length) {
      setTimeout(function(){ showVerdict('hunt'); }, 900);
    } else {
      setTimeout(function(){ loadClue(); }, 900);
    }
  } else {
    fb.className = 'feedback bad-fb';
    fb.textContent = 'Not quite. Hint: ' + data.hint;
    fb.classList.remove('hidden');
  }
  renderLogs();
});
$('clue-input').addEventListener('keydown', function(e){ if (e.key === 'Enter') $('clue-btn').click(); });

function showVerdict(mode) {
  progressEl.style.width = '100%';
  if (mode === 'trivia') {
    const pct = Math.round(state.score / (TRIVIA.length * 10) * 100);
    $('verdict-title').textContent = pct >= 70 ? 'The spirits bow to you.' : 'The haunt claims another soul.';
    $('verdict-body').textContent  = 'Score: ' + state.score + ' of ' + (TRIVIA.length * 10) + ' (' + pct + '%)';
  } else {
    $('verdict-title').textContent = state.huntSolved === HUNT.length ? 'Hunt complete.' : 'The hunt remains unfinished.';
    $('verdict-body').textContent  = 'Clues solved: ' + state.huntSolved + ' of ' + HUNT.length;
  }
  showOnly(verdictScreen);
  renderLogs();
}

$('restart-btn').addEventListener('click', function() {
  Object.assign(state, { mode: null, qIndex: 0, score: 0, streak: 0, huntStep: 0, huntSolved: 0 });
  updateHeader();
  progressEl.style.width = '0%';
  showOnly(startScreen);
  renderLogs();
});

$('btn-trivia').addEventListener('click', function() {
  state.mode = 'trivia';
  showOnly(triviaScreen);
  loadQuestion();
});

$('btn-hunt').addEventListener('click', function() {
  state.mode = 'hunt';
  showOnly(huntScreen);
  loadClue();
});

updateHeader();
renderLogs();
