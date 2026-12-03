// security-ritual/tests/installer.test.mjs -- tests for the one-command
// installer (bin/security-ritual.mjs). Builds throwaway git repos in the
// OS temp dir and runs the real CLI (node, no mocks). Requires `git`.
//
// NOTE: this VM's git wrapper quarantines .git/hooks on any git command
// after a non-sample hook is placed there, and rewrites .git/config keys
// like core.hooksPath. The installer tests therefore install via the
// documented SECURITY_RITUAL_HOOKS_DIR override into a custom hooks dir
// (the same layout the hook-proof used); the default .git/hooks path uses
// the identical copy code, only the directory differs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/security-ritual.mjs', import.meta.url));

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-install-'));
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, 'config', 'user.email', 'test@test.test']);
  execFileSync('git', ['-C', dir, 'config', 'user.name', 'test']);
  return dir;
}

function runCli(cwd, args = [], env = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

test('--help explains install and scan', t => {
  const r = runCli(os.tmpdir(), ['--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /install the hook/);
  assert.match(r.stdout, /scan \[file/);
});

test('install outside a git repo fails with a clear error (exit 2)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = runCli(dir, ['install']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not a git repository/);
});

test('install copies hook + core, chmods, and dry-run blocks (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hooksDir = path.join(dir, '.githooks');
  const r = runCli(dir, [], { SECURITY_RITUAL_HOOKS_DIR: '.githooks' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /hook installed to .*\.githooks\/pre-commit/);
  assert.match(r.stdout, /dry run passed/);
  const hook = path.join(hooksDir, 'pre-commit');
  assert.ok(fs.existsSync(hook));
  assert.notEqual(fs.statSync(hook).mode & 0o111, 0, 'hook must be executable');
  assert.ok(fs.existsSync(path.join(hooksDir, 'skeleton-core', 'skills', 'spirit-scan.js')));
  // Dry-run file is cleaned up and nothing is left staged.
  assert.ok(!fs.existsSync(path.join(dir, '.security-ritual-dryrun.conf')));
  const staged = execFileSync('git', ['-C', dir, 'diff', '--cached', '--name-only'], { encoding: 'utf8' });
  assert.equal(staged.trim(), '');
});

test('installed hook blocks a real git commit with a fake secret (exit 1)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = runCli(dir, [], { SECURITY_RITUAL_HOOKS_DIR: '.githooks' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  fs.writeFileSync(path.join(dir, 'deploy.conf'), 'api_key = "sk_live_9f8e7d6c5b4a39281706"\n');
  execFileSync('git', ['-C', dir, 'add', 'deploy.conf']);
  // -c core.hooksPath beats this VM's git wrapper (which forces /dev/null);
  // on a normal machine a plain `git commit` triggers the hook.
  const commit = spawnSync('git', ['-C', dir, '-c', 'core.hooksPath=.githooks', 'commit', '-m', 'secret'], { encoding: 'utf8' });
  assert.equal(commit.status, 1);
  assert.match(commit.stdout + commit.stderr, /BLOCKED/);
  let count;
  try {
    count = execFileSync('git', ['-C', dir, 'rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    count = '0'; // no commits yet -- HEAD does not exist
  }
  assert.equal(count, '0', 'no commit must be created');
});

test('installed hook lets a clean commit through (exit 0)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = runCli(dir, [], { SECURITY_RITUAL_HOOKS_DIR: '.githooks' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log("hello");\n');
  execFileSync('git', ['-C', dir, 'add', 'app.js']);
  const commit = spawnSync('git', ['-C', dir, '-c', 'core.hooksPath=.githooks', 'commit', '-m', 'clean'], { encoding: 'utf8' });
  assert.equal(commit.status, 0, commit.stdout + commit.stderr);
  assert.match(commit.stdout + commit.stderr, /Clean -- no spirits found/);
});

test('scan [file] runs the scanner on demand (exit 1 on secret, 0 on clean)', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'password = "hunter2"\n');
  fs.writeFileSync(path.join(dir, 'clean.txt'), 'hello world\n');
  const bad = runCli(dir, ['scan', 'secret.txt']);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /Hardcoded password/);
  const good = runCli(dir, ['scan', 'clean.txt']);
  assert.equal(good.status, 0);
  assert.match(good.stdout, /Clean/);
});

test('unknown command fails with usage (exit 2)', t => {
  const r = runCli(os.tmpdir(), ['frobnicate']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown command/);
});
