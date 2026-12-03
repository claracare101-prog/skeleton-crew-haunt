// tests/spirit-scan.test.mjs -- node:test for the spirit-scan core skill.
// The skill is a pure function (no DOM), so it runs in plain node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scanText, HAUNTED_SAMPLE, ALL_DETECTORS, ALL_DETECTORS_WITH_ENTROPY } from '../skeleton-core/skills/spirit-scan.js';
import { HauntError } from '../skeleton-core/errors.js';

test('haunted sample: exactly 5 findings, 3 High / 2 Medium', () => {
  const findings = scanText(HAUNTED_SAMPLE);
  assert.equal(findings.length, 5);
  assert.equal(findings.filter(f => f.severity === 'High').length, 3);
  assert.equal(findings.filter(f => f.severity === 'Medium').length, 2);
  assert.equal(findings.filter(f => f.severity === 'Low').length, 0);
  const types = findings.map(f => f.type).sort();
  assert.deepEqual(types, [
    'Debug mode enabled',
    'Exposed API key',
    'Hardcoded password',
    'IP-address URL',
    'Wildcard CORS',
  ].sort());
});

test('each planted issue alone trips exactly one detector', () => {
  const cases = [
    ['api_key = "sk_live_9f8e7d6c5b4a39281706"', 'Exposed API key', 'High'],
    ['password = "hunter2"', 'Hardcoded password', 'High'],
    ['debug = true', 'Debug mode enabled', 'Medium'],
    ['webhook = https://192.168.0.14/hooks/deploy', 'IP-address URL', 'Medium'],
    ['Access-Control-Allow-Origin: *', 'Wildcard CORS', 'High'],
  ];
  for (const [line, type, severity] of cases) {
    const findings = scanText(line);
    assert.equal(findings.length, 1, line);
    assert.equal(findings[0].type, type);
    assert.equal(findings[0].severity, severity);
    assert.ok(findings[0].evidence.length > 0);
    assert.ok(findings[0].explain.length > 0);
    assert.ok(findings[0].fix.length > 0);
  }
});

test('other detectors fire: private key, AWS key, plain HTTP, shortener, default creds, TLS off', () => {
  const cases = [
    ['-----BEGIN RSA PRIVATE KEY-----', 'Private key block', 'High'],
    ['AKIAIOSFODNN7EXAMPLE', 'AWS-style credential', 'High'],
    ['see http://example.com/docs for details', 'Plain HTTP link', 'Medium'],
    ['share https://bit.ly/abc123 with the team', 'URL shortener', 'Low'],
    ['login admin:admin to continue', 'Default credentials', 'High'],
    ['rejectUnauthorized: false', 'TLS verification disabled', 'High'],
  ];
  for (const [line, type, severity] of cases) {
    const findings = scanText(line);
    assert.ok(findings.some(f => f.type === type && f.severity === severity), line);
  }
});

test('findings carry value + index: the exact replaceable secret substring', () => {
  const line = 'api_key = "sk_live_9f8e7d6c5b4a39281706"';
  const [f] = scanText(line);
  assert.equal(f.value, 'sk_live_9f8e7d6c5b4a39281706');
  assert.equal(f.index, line.indexOf(f.value));
  assert.equal(line.slice(f.index, f.index + f.value.length), f.value);
  // No capture group: value is the whole match.
  const [aws] = scanText('key AKIAIOSFODNN7EXAMPLE here');
  assert.equal(aws.value, 'AKIAIOSFODNN7EXAMPLE');
  assert.equal(aws.index, 4);
});

test('clean text: zero findings', () => {
  assert.deepEqual(scanText('https://example.com/docs\nport = 8080'), []);
});

test('the --fix placeholder is a known sentinel, not a secret', () => {
  assert.deepEqual(scanText('password = "***REMOVED-BY-SECURITY-RITUAL***"'), []);
  assert.deepEqual(scanText('api_key = "***REMOVED-BY-SECURITY-RITUAL***"'), []);
});

test('empty input throws HauntError SCAN_EMPTY', () => {
  assert.throws(() => scanText(''), err => err instanceof HauntError && err.code === 'SCAN_EMPTY');
  assert.throws(() => scanText('   \n  '), err => err.code === 'SCAN_EMPTY');
});

test('detector battery: 13 detectors (11 regex + 2 entropy), every finding carries evidence + explain + fix', () => {
  assert.equal(ALL_DETECTORS.length, 11);
  assert.equal(ALL_DETECTORS_WITH_ENTROPY.length, 13);
  const findings = scanText(HAUNTED_SAMPLE + '\n-----BEGIN PRIVATE KEY-----\nAKIAIOSFODNN7EXAMPLE');
  assert.ok(findings.length >= 7);
  for (const f of findings) {
    assert.ok(f.type && f.severity && f.evidence && f.explain && f.fix);
  }
});
