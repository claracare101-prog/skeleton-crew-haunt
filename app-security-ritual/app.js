// app-security-ritual/app.js -- spirit-scan skill + terminal UI wiring.
// Core modules imported from skeleton-core (shared, never copied).
import { summon } from '../skeleton-core/core.js';
import { logger } from '../skeleton-core/logger.js';
import { HauntError, captureError } from '../skeleton-core/errors.js';
import { greetingSkill } from '../skeleton-core/skills.js';
import baseConfig from '../skeleton-core/config.js';

const config = { ...baseConfig, agentName: 'Security Ritual', skills: ['spirit-scan'] };

// --- Detector patterns ------------------------------------------------
// Each detector: { type, severity, pattern, explain, fix }

const DETECTORS = [
  {
    type: 'Exposed API key',
    severity: 'High',
    pattern: /(?:api[_-]?key|apikey|access[_-]?key)\s*[:=]\s*["']?([A-Za-z0-9/+_\-]{20,})["']?/gi,
    explain: 'A credential token that looks like an API key was found embedded in the text.',
    fix: 'Move the key to environment variables or a secrets manager. Never commit credentials.',
  },
  {
    type: 'Hardcoded password',
    severity: 'High',
    pattern: /password\s*[:=]\s*["']([^"'\s]{3,})["']/gi,
    explain: 'A plaintext password assignment was detected.',
    fix: 'Replace with an environment variable reference (e.g. process.env.DB_PASS).',
  },
  {
    type: 'Private key block',
    severity: 'High',
    pattern: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/gi,
    explain: 'A private key PEM block was found in the text.',
    fix: 'Remove the key immediately, rotate it, and store it only in a secrets vault.',
  },
  {
    type: 'AWS-style credential',
    severity: 'High',
    pattern: /(?:AKIA|ASIA|AROA)[A-Z0-9]{16}/g,
    explain: 'A string matching the AWS access key ID format was found.',
    fix: 'Revoke the key in the AWS console and store credentials in environment variables.',
  },
];

const URL_DETECTORS = [
  {
    type: 'Plain HTTP link',
    severity: 'Medium',
    pattern: /http:\/\/[^\s"'<>]{6,}/gi,
    explain: 'A non-HTTPS URL was found. Data in transit would be unencrypted.',
    fix: 'Use https:// everywhere. Many hosts redirect automatically; enforce it on yours too.',
  },
  {
    type: 'URL shortener',
    severity: 'Low',
    pattern: /https?:\/\/(?:bit\.ly|t\.co|tinyurl\.com|goo\.gl|ow\.ly|buff\.ly)\/\S+/gi,
    explain: 'URL shorteners hide the true destination and are often used in phishing.',
    fix: 'Expand and inspect the URL before including it in production code or config.',
  },
  {
    type: 'IP-address URL',
    severity: 'Medium',
    pattern: /https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(?::\d+)?(?:\/\S*)?/gi,
    explain: 'A URL with a bare IP address can bypass hostname-based security controls.',
    fix: 'Use a fully-qualified domain name so TLS certificates can be validated.',
  },
];

const CONFIG_DETECTORS = [
  {
    type: 'Debug mode enabled',
    severity: 'Medium',
    pattern: /debug\s*[:=]\s*true/gi,
    explain: 'Debug mode left on in production can expose stack traces and internal state.',
    fix: 'Set debug to false (or omit it) in production configuration.',
  },
  {
    type: 'Wildcard CORS',
    severity: 'High',
    pattern: /Access-Control-Allow-Origin\s*:\s*\*/gi,
    explain: 'A wildcard CORS header allows any origin to read responses, defeating same-origin policy.',
    fix: 'Restrict to an explicit list of trusted origins.',
  },
  {
    type: 'Default credentials',
    severity: 'High',
    pattern: /(?:admin\s*[:/]\s*admin|root\s*[:/]\s*root|user\s*[:/]\s*password)/gi,
    explain: 'Default username/password pairs are the first thing automated scanners try.',
    fix: 'Change default credentials immediately and enforce strong password policies.',
  },
  {
    type: 'TLS verification disabled',
    severity: 'High',
    pattern: /(?:verify\s*[:=]\s*false|ssl_verify\s*[:=]\s*(?:false|0)|rejectUnauthorized\s*:\s*false)/gi,
    explain: 'Disabling TLS verification makes the connection vulnerable to man-in-the-middle attacks.',
    fix: 'Set verify/rejectUnauthorized to true and fix any certificate issues properly.',
  },
];

const ALL_DETECTORS = [...DETECTORS, ...URL_DETECTORS, ...CONFIG_DETECTORS];

// --- spirit-scan skill ------------------------------------------------

const spiritScanSkill = {
  name: 'spirit-scan',
  triggers: ['command:scan'],
  async run(payload) {
    const text = (payload && typeof payload.text === 'string') ? payload.text : '';
    if (!text.trim()) {
      throw new HauntError('Nothing to scan -- the text is empty.', 'SCAN_EMPTY', {});
    }
    const findings = [];
    for (const det of ALL_DETECTORS) {
      const rx = new RegExp(det.pattern.source, det.pattern.flags);
      let m;
      while ((m = rx.exec(text)) !== null) {
        const evidence = m[0].length > 80 ? m[0].slice(0, 77) + '...' : m[0];
        findings.push({
          type: det.type,
          severity: det.severity,
          evidence,
          explain: det.explain,
          fix: det.fix,
        });
        if (!det.pattern.global) break;
      }
    }
    logger.info('spirit-scan complete', { count: findings.length });
    return { ok: true, result: findings };
  },
};

// --- Summon the agent, register the skill ------------------------------

const agent = summon(config);
agent.registerSkill('greeting', greetingSkill);
agent.registerSkill('spirit-scan', spiritScanSkill);

// --- UI wiring ----------------------------------------------------------

const inputEl = document.getElementById('scan-input');
const btnEl = document.getElementById('scan-btn');
const sampleBtnEl = document.getElementById('sample-btn');
const resultsPanel = document.getElementById('results-panel');
const summaryLine = document.getElementById('summary-line');
const findingsList = document.getElementById('findings-list');
const logOutput = document.getElementById('log-output');

function renderLogs() {
  const logs = logger.getLogs().slice(-8);
  logOutput.innerHTML = logs
    .map(e => `<div class="log-${e.level}">[${e.level}] ${e.msg}</div>`)
    .join('');
}

function renderFindings(findings) {
  if (findings.length === 0) {
    summaryLine.innerHTML = 'clean -- no spirits found. ';
    findingsList.innerHTML = '';
    return;
  }
  const h = findings.filter(f => f.severity === 'High').length;
  const m = findings.filter(f => f.severity === 'Medium').length;
  const l = findings.filter(f => f.severity === 'Low').length;
  summaryLine.textContent = `Spirits found: ${findings.length} (High: ${h} / Medium: ${m} / Low: ${l})`;
  findingsList.innerHTML = findings.map(f => `
    <li class="finding ${f.severity}">
      <div class="finding-header">
        <span class="sev ${f.severity}">${f.severity}</span>
        <span class="finding-type">${f.type}</span>
      </div>
      <div class="evidence">evidence: ${escapeHtml(f.evidence)}</div>
      <div class="explanation">${f.explain}</div>
      <div class="fix">fix: ${f.fix}</div>
    </li>`).join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

btnEl.addEventListener('click', async () => {
  btnEl.disabled = true;
  btnEl.textContent = 'scanning...';
  logger.info('scan triggered by user');
  resultsPanel.classList.remove('hidden');

  const result = await agent.haunt('command:scan', { text: inputEl.value });
  const outcome = result[0];

  if (outcome && outcome.ok) {
    renderFindings(outcome.result);
  } else {
    summaryLine.textContent = outcome ? outcome.error : 'Unknown error during scan.';
    findingsList.innerHTML = '';
  }

  renderLogs();
  btnEl.disabled = false;
  btnEl.textContent = 'Summon the Scan';
});

// One-click haunted sample: a deploy config with 5 planted issues
// (exposed API key, hardcoded password, debug on, IP-address webhook,
// wildcard CORS) so a first-time visitor sees the value in one click.
// Each line trips exactly one detector: 5 findings, 3 High / 2 Medium.
const HAUNTED_SAMPLE = [
  '# deploy.conf -- production deploy',
  'api_key = "sk_live_9f8e7d6c5b4a39281706"',
  'password = "hunter2"',
  'debug = true',
  'webhook = https://192.168.0.14/hooks/deploy',
  'Access-Control-Allow-Origin: *',
].join('\n');

sampleBtnEl.addEventListener('click', () => {
  inputEl.value = HAUNTED_SAMPLE;
  logger.info('haunted sample loaded into the scan box');
  renderLogs();
});

// Initial log render
renderLogs();
