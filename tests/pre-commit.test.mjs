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
