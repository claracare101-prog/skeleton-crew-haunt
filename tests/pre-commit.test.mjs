// tests/pre-commit.test.mjs -- integration tests for the pre-commit hook.
// Builds throwaway git repos in the OS temp dir and runs the real hook
// (node, no mocks) against staged files. Requires `git` on PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('../app-security-ritual/pre-commit.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-hook-'));
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, 'config', 'user.email', 'test@test.test']);
  execFileSync('git', ['-C', dir, 'config', 'user.name', 'test']);
  return dir;
}

function stage(dir, name, content) {
  fs.writeFileSync(path.join(dir, name), content);
  execFileSync('git', ['-C', dir, 'add', name]);
}

function runHook(cwd, args = []) {
  try {
    const stdout = execFileSync('node', [HOOK, ...args], { cwd, encoding: 'utf8' });
    return { status: 0, stdout };
  } catch (e) {
    return { status: e.status, stdout: e.stdout || '' };
  }
}

test('staged file with an API key blocks the commit (exit 1)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'deploy.conf', 'api_key = "sk_live_9f8e7d6c5b4a39281706"\n');
  const r = runHook(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Exposed API key/);
  assert.match(r.stdout, /BLOCKED/);
  assert.match(r.stdout, /High: 1/);
});

test('staged clean file passes (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'app.js', 'console.log("hello");\n');
  const r = runHook(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Clean/);
});

test('Medium-only finding warns but allows the commit (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'config.txt', 'debug = true\n');
  const r = runHook(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Debug mode enabled/);
  assert.match(r.stdout, /Only Medium\/Low warnings/);
});

test('nothing staged passes (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = runHook(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /nothing staged/);
});

test('explicit file argument scans that file even when unstaged', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'secret.txt');
  fs.writeFileSync(target, 'password = "hunter2"\n');
  const r = runHook(dir, ['secret.txt']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Hardcoded password/);
});

test('installed layout (.git/hooks + skeleton-core next to it) works', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // Stage FIRST: this VM's git wrapper quarantines .git/hooks on git commands,
  // so the hook files must be copied after the last `git add`.
  stage(dir, 'deploy.conf', 'api_key = "sk_live_9f8e7d6c5b4a39281706"\n');
  const hooksDir = path.join(dir, '.git', 'hooks');
  fs.copyFileSync(HOOK, path.join(hooksDir, 'pre-commit'));
  fs.cpSync(path.join(REPO_ROOT, 'skeleton-core'), path.join(hooksDir, 'skeleton-core'), { recursive: true });
  let r;
  try {
    const stdout = execFileSync('node', [path.join(hooksDir, 'pre-commit')], { cwd: dir, encoding: 'utf8' });
    r = { status: 0, stdout };
  } catch (e) {
    r = { status: e.status, stdout: e.stdout || '' };
  }
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Exposed API key/);
});

// --- --fix: auto-remediation -------------------------------------------

const PLACEHOLDER = '***REMOVED-BY-SECURITY-RITUAL***';
const VAULT = dir => path.join(dir, '.git', 'security-ritual-vault.json');

function readVault(dir) {
  return JSON.parse(fs.readFileSync(VAULT(dir), 'utf8'));
}

function commit(dir, msg = 'cleaned') {
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', msg]);
}

test('--fix cleans a staged API key: exit 0, placeholder committed, vault holds the original', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const secret = 'sk_live_9f8e7d6c5b4a39281706';
  stage(dir, 'deploy.conf', `api_key = "${secret}"\n`);
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /AUTO-REMEDIATED/);
  assert.match(r.stdout, /Exposed API key/);
  assert.doesNotMatch(r.stdout, new RegExp(secret)); // the original is never printed
  commit(dir);
  const committed = execFileSync('git', ['-C', dir, 'show', 'HEAD:deploy.conf'], { encoding: 'utf8' });
  assert.match(committed, new RegExp(PLACEHOLDER.replace(/\*/g, '\\*')));
  assert.doesNotMatch(committed, new RegExp(secret));
  const vault = readVault(dir);
  assert.equal(vault.length, 1);
  assert.equal(vault[0].value, secret);
  assert.equal(vault[0].type, 'Exposed API key');
  assert.equal(vault[0].file, 'deploy.conf');
  assert.equal(vault[0].line, 1);
  assert.equal(vault[0].replacement, PLACEHOLDER);
  assert.ok(vault[0].time);
  assert.equal(fs.statSync(VAULT(dir)).mode & 0o777, 0o600);
  // The vault lives inside .git: nothing extra shows up in the working tree.
  assert.equal(execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }), '');
});

test('--fix cleans a password too: the placeholder itself must not re-trip the detector', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const secret = 'sk_live_9f8e7d6c5b4a39281706';
  stage(dir, 'deploy.conf', `api_key = "${secret}"\npassword = "hunter2"\n`);
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /AUTO-REMEDIATED/);
  const cleaned = fs.readFileSync(path.join(dir, 'deploy.conf'), 'utf8');
  assert.equal(cleaned, `api_key = "${PLACEHOLDER}"\npassword = "${PLACEHOLDER}"\n`);
  assert.equal(readVault(dir).length, 2);
  // A later scan of the cleaned file must stay clean: the placeholder is
  // the ritual's own sentinel, not a live secret.
  const r2 = runHook(dir);
  assert.equal(r2.status, 0);
  assert.match(r2.stdout, /Clean/);
});

test('--fix refuses a private key: exit 1, file and index untouched, no vault', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const content = '-----BEGIN RSA PRIVATE KEY-----\nMIIEFAKEFAKEFAKEFAKEFAKE\n-----END RSA PRIVATE KEY-----\n';
  stage(dir, 'key.pem', content);
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /BLOCKED/);
  assert.match(r.stdout, /Private key block/);
  assert.equal(fs.readFileSync(path.join(dir, 'key.pem'), 'utf8'), content);
  assert.equal(execFileSync('git', ['-C', dir, 'show', ':key.pem'], { encoding: 'utf8' }), content);
  assert.equal(fs.existsSync(VAULT(dir)), false);
});

test('--fix refuses a mixed file (remediable + private key): exit 1, nothing changed', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const content = 'api_key = "sk_live_9f8e7d6c5b4a39281706"\n-----BEGIN RSA PRIVATE KEY-----\nMIIEFAKEFAKEFAKEFAKEFAKE\n-----END RSA PRIVATE KEY-----\n';
  stage(dir, 'mixed.conf', content);
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /BLOCKED/);
  // Even the remediable secret in the same file must NOT be cleaned.
  assert.equal(fs.readFileSync(path.join(dir, 'mixed.conf'), 'utf8'), content);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'mixed.conf'), 'utf8'), new RegExp(PLACEHOLDER.replace(/\*/g, '\\*')));
  assert.equal(fs.existsSync(VAULT(dir)), false);
});

test('without --fix the old behaviour stays: exit 1, file and vault untouched', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const content = 'api_key = "sk_live_9f8e7d6c5b4a39281706"\n';
  stage(dir, 'deploy.conf', content);
  const r = runHook(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /BLOCKED/);
  assert.equal(fs.readFileSync(path.join(dir, 'deploy.conf'), 'utf8'), content);
  assert.equal(fs.existsSync(VAULT(dir)), false);
});

test('clean file with --fix passes (exit 0) and creates no vault', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'app.js', 'console.log("hello");\n');
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Clean/);
  assert.equal(fs.existsSync(VAULT(dir)), false);
});

// --- Entropy detector + allowlist (branch entropy-detector) -----------

const FAKE_PAT = 'ghp_aB3x9QzRt7Yw2KmNp5Ls8Vj4Hd6Fg1';

test('staged file with a bare high-entropy token blocks (exit 1)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'config.txt', `token = "${FAKE_PAT}"\n`);
  const r = runHook(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /High-entropy secret/);
  assert.match(r.stdout, /High: 1/);
});

test('--fix remediates a high-entropy token: exit 0, placeholder, vault 0600', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  stage(dir, 'config.txt', `token = "${FAKE_PAT}"\n`);
  const r = runHook(dir, ['--fix']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /AUTO-REMEDIATED/);
  assert.match(r.stdout, /High-entropy secret/);
  assert.doesNotMatch(r.stdout, new RegExp(FAKE_PAT));
  assert.equal(fs.readFileSync(path.join(dir, 'config.txt'), 'utf8'), `token = "${PLACEHOLDER}"\n`);
  const vault = readVault(dir);
  assert.equal(vault.length, 1);
  assert.equal(vault[0].value, FAKE_PAT);
  assert.equal(vault[0].type, 'High-entropy secret');
  assert.equal(fs.statSync(VAULT(dir)).mode & 0o777, 0o600);
  // A later scan of the cleaned file stays clean: the placeholder is not
  // high-entropy (3.84 bits/char) and is explicitly skipped.
  const r2 = runHook(dir);
  assert.equal(r2.status, 0);
  assert.match(r2.stdout, /Clean/);
});

test('allowlist exact value silences a staged fixture token (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'fixtures'), { recursive: true });
  stage(dir, '.security-ritual-allowlist', `# test fixture\n${FAKE_PAT}\n`);
  stage(dir, 'fixtures/keys.txt', `token = "${FAKE_PAT}"\n`);
  const r = runHook(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Clean/);
  // The allowlist file itself is staged too -- its listed value must not
  // trip the scanner on the allowlist itself.
  assert.doesNotMatch(r.stdout, /High-entropy secret/);
});

test('allowlist file: glob silences a staged fixture file (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'fixtures'), { recursive: true });
  stage(dir, '.security-ritual-allowlist', 'file:fixtures/*\n');
  stage(dir, 'fixtures/keys.txt', `token = "${FAKE_PAT}"\n`);
  const r = runHook(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Clean/);
});

test('allowlist does not silence a token in a non-matching file (exit 1)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  stage(dir, '.security-ritual-allowlist', 'file:fixtures/*\n');
  stage(dir, 'src/app.js', `const token = "${FAKE_PAT}";\n`);
  const r = runHook(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /High-entropy secret/);
});
