// skeleton-core/skills/spirit-scan.js -- the spirit-scan skill, as a core plugin.
// Moved here from app-security-ritual/app.js (round 2) so the detector battery
// is a shared core skill like moon-omen -- and so node:test can import it
// directly. Pure function: no DOM, no browser APIs. Behaviour is identical
// to the original: same patterns, same severities, same evidence truncation.
import { HauntError } from '../errors.js';
import { logger } from '../logger.js';

// --- Detector patterns ------------------------------------------------
// Each detector: { type, severity, pattern, explain, fix }

export const DETECTORS = [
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
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/gi,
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

export const URL_DETECTORS = [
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

export const CONFIG_DETECTORS = [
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

export const ALL_DETECTORS = [...DETECTORS, ...URL_DETECTORS, ...CONFIG_DETECTORS];

// One-click haunted sample: a deploy config with 5 planted issues
// (exposed API key, hardcoded password, debug on, IP-address webhook,
// wildcard CORS) so a first-time visitor sees the value in one click.
// Each line trips exactly one detector: 5 findings, 3 High / 2 Medium.
export const HAUNTED_SAMPLE = [
  '# deploy.conf -- production deploy',
  'api_key = "sk_live_9f8e7d6c5b4a39281706"',
  'password = "hunter2"',
  'debug = true',
  'webhook = https://192.168.0.14/hooks/deploy',
  'Access-Control-Allow-Origin: *',
].join('\n');

// The placeholder --fix writes in place of a quarantined secret. The
// detector battery knows its own sentinel: a match containing it is a
// file that was already cleaned, not a live secret -- otherwise a cleaned
// `password = "***REMOVED-BY-SECURITY-RITUAL***"` would re-trip the
// Hardcoded password detector on every later scan and block forever.
export const REMEDIATION_PLACEHOLDER = '***REMOVED-BY-SECURITY-RITUAL***';

// scanText: run every detector over the text, return the findings list.
// Throws HauntError SCAN_EMPTY for empty input.
export function scanText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new HauntError('Nothing to scan -- the text is empty.', 'SCAN_EMPTY', {});
  }
  const findings = [];
  for (const det of ALL_DETECTORS) {
    const rx = new RegExp(det.pattern.source, det.pattern.flags);
    let m;
    while ((m = rx.exec(text)) !== null) {
      // Already cleaned by --fix: the ritual's own placeholder is not a secret.
      if (m[0].includes(REMEDIATION_PLACEHOLDER)) continue;
      const evidence = m[0].length > 80 ? m[0].slice(0, 77) + '...' : m[0];
      // value: the exact secret substring -- capture group 1 when the
      // pattern has one (API key, password), else the whole match.
      // index: where VALUE starts in the text (not where the whole match
      // starts -- for group-1 patterns the two differ), so --fix can
      // replace exactly the secret and nothing around it.
      const value = m[1] !== undefined ? m[1] : m[0];
      const index = m.index + (m[1] !== undefined ? m[0].indexOf(value) : 0);
      findings.push({
        type: det.type,
        severity: det.severity,
        evidence,
        explain: det.explain,
        fix: det.fix,
        value,
        index,
      });
      if (!det.pattern.global) break;
    }
  }
  logger.info('spirit-scan complete', { count: findings.length });
  return findings;
}

export const spiritScanSkill = {
  name: 'spirit-scan',
  triggers: ['command:scan'],
  async run(payload) {
    const text = (payload && typeof payload.text === 'string') ? payload.text : '';
    const findings = scanText(text);
    return { ok: true, result: findings };
  },
};
