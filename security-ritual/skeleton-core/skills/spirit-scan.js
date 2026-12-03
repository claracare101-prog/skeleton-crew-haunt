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

// --- Entropy analysis -------------------------------------------------
// The 11 regex detectors only catch secrets that wear a known shape: a
// labelled `api_key`, an AKIA prefix, a PEM header. A bare random token --
// a GitHub PAT pasted without its label, a JWT segment, a generated
// password -- matches no pattern at all, so the battery also measures the
// string itself: Shannon entropy, bits of surprise per character. Random
// base64 sits near 5; English prose around 4; a long ordinary word near 3.
//
// Two detectors, both function-based (they need the spans the regex battery
// already claimed, so one secret is never reported twice):
//   * High-entropy secret (High): a long mixed token that looks generated.
//     A digit-bearing token needs entropy >= 4.3 at length >= 20 (a JWT
//     segment measures 4.36); a letters-only token needs length >= 32 and
//     entropy >= 4.5, so a long camelCase identifier (4.18) and the
//     alphabet (4.70, but only 26 chars) stay clean.
//   * Long hex string (Medium): 32+ hex chars at entropy >= 3.8. A hex
//     string is usually a key -- or a checksum, a digest, a git SHA -- and
//     the scanner cannot tell which, so it warns instead of blocking.
// Candidates inside URLs and base64 data-URIs (embedded images) are never
// flagged: a long URL path or a PNG is not a secret.

export function shannonEntropy(s) {
  const freq = new Map();
  for (const c of s) freq.set(c, (freq.get(c) || 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const TOKEN_RE = /[A-Za-z0-9_\-+/=]{20,}/g;
const URL_RE = /https?:\/\/[^\s"'<>]+/gi;
const DATA_URI_RE = /data:[^\s;,]+;base64,[A-Za-z0-9+/=]+/gi;
const ENTROPY_HIGH_THRESHOLD = 4.3;
const ENTROPY_LETTERS_ONLY_MIN_LEN = 32;
const ENTROPY_LETTERS_ONLY_THRESHOLD = 4.5;
const HEX_MIN_LEN = 32;
const HEX_THRESHOLD = 3.8;

function matchSpans(text, re) {
  const spans = [];
  for (const m of text.matchAll(re)) spans.push({ start: m.index, end: m.index + m[0].length });
  return spans;
}

function truncateEvidence(value) {
  return value.length > 80 ? value.slice(0, 77) + '...' : value;
}

// Shared scan for both entropy detectors: returns { kind, value, index,
// evidence } hits. `occupied` are the value spans the regex battery
// already claimed -- a secret caught by a pattern is not re-reported here.
function entropyHits(text, occupied) {
  const blocked = [
    ...matchSpans(text, URL_RE),
    ...matchSpans(text, DATA_URI_RE),
    ...(occupied || []),
  ];
  const overlaps = (start, end) => blocked.some(s => start < s.end && end > s.start);
  const hits = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    const value = m[0];
    const start = m.index;
    // Already cleaned by --fix: the ritual's own placeholder is not a secret.
    if (value.includes('REMOVED-BY-SECURITY-RITUAL')) continue;
    if (overlaps(start, start + value.length)) continue;
    const h = shannonEntropy(value);
    if (/^[0-9a-fA-F]+$/.test(value)) {
      if (value.length >= HEX_MIN_LEN && h >= HEX_THRESHOLD) {
        hits.push({ kind: 'hex', value, index: start, evidence: truncateEvidence(value) });
      }
      continue;
    }
    const hasDigit = /[0-9]/.test(value);
    const classes = [/[A-Z]/, /[a-z]/, /[0-9]/].filter(rx => rx.test(value)).length;
    const isSecret = hasDigit
      ? h >= ENTROPY_HIGH_THRESHOLD && classes >= 2
      : value.length >= ENTROPY_LETTERS_ONLY_MIN_LEN && h >= ENTROPY_LETTERS_ONLY_THRESHOLD && classes >= 2;
    if (isSecret) {
      hits.push({ kind: 'token', value, index: start, evidence: truncateEvidence(value) });
    }
  }
  return hits;
}

export const ENTROPY_DETECTORS = [
  {
    type: 'High-entropy secret',
    severity: 'High',
    scan: (text, ctx) => entropyHits(text, ctx.spans).filter(h => h.kind === 'token'),
    explain: 'A long string with near-random character distribution was found -- it looks like a generated token or key, even though it matches no known secret format.',
    fix: 'If this is a real credential, move it to an environment variable or a secrets manager and rotate it. If it is a test fixture, add the exact value to .security-ritual-allowlist.',
  },
  {
    type: 'Long hex string',
    severity: 'Medium',
    scan: (text, ctx) => entropyHits(text, ctx.spans).filter(h => h.kind === 'hex'),
    explain: 'A long hexadecimal string was found. It may be a key -- or a checksum, a digest, or a git SHA, which the scanner cannot tell apart.',
    fix: 'Check whether this is a credential. If it is only a hash or digest, suppress the file with a file: rule in .security-ritual-allowlist.',
  },
];

// The full battery: 11 regex detectors + 2 entropy detectors = 13.
export const ALL_DETECTORS_WITH_ENTROPY = [...ALL_DETECTORS, ...ENTROPY_DETECTORS];

// --- Allowlist --------------------------------------------------------
// A project can keep `.security-ritual-allowlist` at the repo root, one
// rule per line. `#` comments and blank lines are ignored.
//   <exact secret value>  -- suppress any finding whose value equals it
//   file:<glob>           -- suppress every finding in files matching the
//                            glob (repo-relative; * = any chars except /,
//                            ** = any chars, ? = one char except /)
// An allowlist is a trust decision: a value listed here is never reported,
// even if it is a real secret. Use it for test fixtures and known-safe
// example values only, and review changes to the file like code. The
// allowlist file itself is scanned like any other file -- its listed values
// are suppressed by the value rule, so listing a fixture does not trip the
// scanner on the allowlist itself.
export function parseAllowlist(content) {
  const values = [];
  const fileGlobs = [];
  if (typeof content !== 'string') return { values, fileGlobs };
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('file:')) {
      const glob = line.slice(5).trim();
      if (glob) fileGlobs.push(glob);
    } else {
      values.push(line);
    }
  }
  return { values, fileGlobs };
}

function globToRegExp(glob) {
  let out = '^';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { out += '.*'; i++; }
      else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(out + '$');
}

export function isAllowlisted(finding, allowlist, filePath) {
  if (!allowlist) return false;
  if (Array.isArray(allowlist.values) && allowlist.values.includes(finding.value)) return true;
  if (filePath && Array.isArray(allowlist.fileGlobs)) {
    const rel = String(filePath).replace(/^\.\//, '');
    if (allowlist.fileGlobs.some(g => globToRegExp(g).test(rel))) return true;
  }
  return false;
}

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
// options: { allowlist, filePath } -- the hook passes the parsed
// `.security-ritual-allowlist` plus the file's repo-relative path; findings
// the allowlist covers are never returned.
export function scanText(text, options = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new HauntError('Nothing to scan -- the text is empty.', 'SCAN_EMPTY', {});
  }
  const allowlist = options.allowlist || null;
  const filePath = options.filePath || '';
  const findings = [];
  for (const det of ALL_DETECTORS_WITH_ENTROPY) {
    if (typeof det.scan === 'function') {
      // Entropy detectors run after the regex battery, with its claimed
      // value spans, so one secret is never reported twice.
      const spans = findings.map(f => ({ start: f.index, end: f.index + f.value.length }));
      for (const hit of det.scan(text, { spans })) {
        findings.push({
          type: det.type,
          severity: det.severity,
          evidence: hit.evidence,
          explain: det.explain,
          fix: det.fix,
          value: hit.value,
          index: hit.index,
        });
      }
      continue;
    }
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
  if (allowlist) return findings.filter(f => !isAllowlisted(f, allowlist, filePath));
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
