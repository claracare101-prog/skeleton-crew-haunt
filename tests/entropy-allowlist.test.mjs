// tests/entropy-allowlist.test.mjs -- node:test for the entropy detectors
// (12th + 13th detector: Shannon entropy on candidate strings) and the
// `.security-ritual-allowlist` support. Pure functions, so plain node.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scanText,
  shannonEntropy,
  parseAllowlist,
  isAllowlisted,
  ALL_DETECTORS_WITH_ENTROPY,
  HAUNTED_SAMPLE,
} from '../skeleton-core/skills/spirit-scan.js';

// Fake GitHub PAT shape (random-looking, never a real credential).
const PAT = 'ghp_aB3x9QzRt7Yw2KmNp5Ls8Vj4Hd6Fg1';

test('shannonEntropy: known values', () => {
  assert.equal(shannonEntropy('aaaa'), 0);
  assert.equal(shannonEntropy('ab'), 1);
  assert.ok(Math.abs(shannonEntropy('abc') - Math.log2(3)) < 1e-9);
  // A generated token measures near 5 bits per character.
  assert.ok(shannonEntropy(PAT) >= 4.9);
  // The --fix placeholder is low-entropy prose, not a secret.
  assert.ok(shannonEntropy('REMOVED-BY-SECURITY-RITUAL') < 4.3);
});

test('bare high-entropy token is flagged High, with exact value + index', () => {
  const line = `token = "${PAT}"`;
  const [f] = scanText(line);
  assert.equal(f.type, 'High-entropy secret');
  assert.equal(f.severity, 'High');
  assert.equal(f.value, PAT);
  assert.equal(f.index, line.indexOf(PAT));
  assert.equal(line.slice(f.index, f.index + f.value.length), PAT);
  assert.ok(f.evidence && f.explain && f.fix);
});

test('JWT: header + signature flagged, low-entropy payload not', () => {
  // The payload segment is base64 of structured JSON ({"sub":"1234567890"})
  // and measures 4.28 -- below the 4.3 bar, so it is correctly left alone.
  const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsRRk';
  const findings = scanText(`Authorization: Bearer ${jwt}`);
  assert.equal(findings.length, 2);
  assert.ok(findings.every(f => f.type === 'High-entropy secret' && f.severity === 'High'));
  assert.ok(findings.some(f => f.value.startsWith('eyJhbGciOi')));
  assert.ok(findings.some(f => f.value.startsWith('dozjgNryP4')));
});

test('long hex string warns Medium, does not block', () => {
  const hex = '9f8e7d6c5b4a39281706f3a2b1c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2';
  const [f] = scanText(`checksum = "${hex}"`);
  assert.equal(f.type, 'Long hex string');
  assert.equal(f.severity, 'Medium');
  assert.equal(f.value, hex);
});

test('no false positives: long word, camel identifier, placeholder, URL, data URI, clean text', () => {
  const clean = [
    'const ThisIsAVeryLongVariableNameForReal = computeThing();',
    'internationalization',
    'abcdefghijklmnopqrstuvwxyz',
    'password = "***REMOVED-BY-SECURITY-RITUAL***"',
    'see https://example.com/docs/aB3x9QzRt7Yw2KmNp5Ls8Vj4Hd6Fg1 for details',
    'const img = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";',
    'https://example.com/docs\nport = 8080',
    // A UUID is hex with dashes -- its segments stay under 20 chars.
    'see commit 550e8400-e29b-41d4-a716-446655440000 for the fix',
  ];
  for (const text of clean) assert.deepEqual(scanText(text), [], text.slice(0, 60));
});

test('no double-count: a regex-caught secret is reported once', () => {
  const findings = scanText('api_key = "sk_live_9f8e7d6c5b4a39281706"');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].type, 'Exposed API key');
  assert.equal(scanText(HAUNTED_SAMPLE).length, 5);
});

test('parseAllowlist: comments, blanks, exact values, file: globs', () => {
  const al = parseAllowlist('# a comment\n\n  ghp_abc123  \nfile:tests/fixtures/*\nfile:**/CHANGELOG.md\n');
  assert.deepEqual(al.values, ['ghp_abc123']);
  assert.deepEqual(al.fileGlobs, ['tests/fixtures/*', '**/CHANGELOG.md']);
  assert.deepEqual(parseAllowlist(null), { values: [], fileGlobs: [] });
  assert.deepEqual(parseAllowlist(''), { values: [], fileGlobs: [] });
});

test('allowlist exact value suppresses only that value', () => {
  const al = parseAllowlist(`# test fixture\n${PAT}\n`);
  assert.deepEqual(scanText(`token = "${PAT}"`, { allowlist: al }), []);
  assert.equal(scanText(`token = "${PAT}"`).length, 1); // without allowlist it fires
  const other = scanText('token = "x7Kq9mZ2vB4nL8wR5tY1uI3oP6aS0dF"', { allowlist: al });
  assert.equal(other.length, 1); // a different token is NOT suppressed
});

test('allowlist file: glob suppresses only matching files', () => {
  const al = parseAllowlist('file:tests/fixtures/*\n');
  const line = `token = "${PAT}"`;
  assert.deepEqual(scanText(line, { allowlist: al, filePath: 'tests/fixtures/keys.txt' }), []);
  assert.equal(scanText(line, { allowlist: al, filePath: 'src/app.js' }).length, 1);
  assert.equal(scanText(line, { allowlist: al, filePath: 'tests/other/keys.txt' }).length, 1);
});

test('allowlist ** glob crosses directories', () => {
  const al = parseAllowlist('file:**/CHANGELOG.md\n');
  const line = `token = "${PAT}"`;
  assert.deepEqual(scanText(line, { allowlist: al, filePath: 'docs/CHANGELOG.md' }), []);
  assert.equal(scanText(line, { allowlist: al, filePath: 'docs/README.md' }).length, 1);
});

test('isAllowlisted: value match wins regardless of file', () => {
  const al = parseAllowlist(`${PAT}\n`);
  assert.ok(isAllowlisted({ value: PAT }, al, 'src/app.js'));
  assert.ok(!isAllowlisted({ value: 'other' }, al, 'src/app.js'));
  assert.ok(!isAllowlisted({ value: PAT }, null, 'src/app.js'));
});

test('battery: 13 detectors (11 regex + 2 entropy)', () => {
  assert.equal(ALL_DETECTORS_WITH_ENTROPY.length, 13);
});
