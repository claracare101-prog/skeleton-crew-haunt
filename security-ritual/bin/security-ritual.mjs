#!/usr/bin/env node
// bin/security-ritual.mjs -- one-command installer for the Security Ritual
// pre-commit hook (Skeleton Crew, Kiroween 2026).
//
// Zero dependencies, plain Node (>= 18). The hook itself is
// app-security-ritual/pre-commit.mjs + skeleton-core/ (the same 13-detector
// spirit-scan skill the web app uses); this CLI only installs it and can
// run it on demand.
//
//   security-ritual            install the hook into the current git repo
//   security-ritual install    same as above
//   security-ritual scan [file ...]
//                              run the scanner now (no args = staged files)
//   security-ritual --help     usage
//
// Install steps: find the repo root (git rev-parse), resolve the hooks
// directory (core.hooksPath when set, else .git/hooks), copy the hook +
// skeleton-core there, chmod +x, then dry-run: stage a file with a FAKE
// secret, run the installed hook, expect it to block (exit 1), clean up.
// The dry run proves the hook really fires before we report success.
//
// Exit codes: 0 ok, 1 install verification failed / scan found High,
// 2 usage error, not a git repo, or broken package.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve through the npx symlink: the real package root is two levels up
// from this file (bin/security-ritual.mjs -> <package root>).
const PKG_ROOT = path.dirname(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))));
const HOOK_SRC = path.join(PKG_ROOT, 'app-security-ritual', 'pre-commit.mjs');
const CORE_SRC = path.join(PKG_ROOT, 'skeleton-core');
const DRYRUN_FILE = '.security-ritual-dryrun.conf';
// Fake credentials from the documented haunted sample (see
// skeleton-core/skills/spirit-scan.js HAUNTED_SAMPLE). Not real secrets.
const DRYRUN_CONTENT = 'api_key = "sk_live_9f8e7d6c5b4a39281706"\npassword = "hunter2"\n';

function usage() {
  console.log('security-ritual -- install the Security Ritual pre-commit hook');
  console.log('');
  console.log('Usage:');
  console.log('  security-ritual            install the hook into the current git repo');
  console.log('  security-ritual install    same as above');
  console.log('  security-ritual scan [file ...]');
  console.log('                             run the scanner now (no args = staged files)');
  console.log('  security-ritual --help     show this help');
  console.log('');
  console.log('Install copies pre-commit.mjs + skeleton-core/ into your hooks');
  console.log('directory, makes the hook executable, and dry-runs it against a');
  console.log('fake secret to prove it blocks (exit 1) before reporting success.');
  console.log('Env override (CI / sandboxed git): SECURITY_RITUAL_HOOKS_DIR');
}

function fail(msg, code = 2) {
  console.error(`security-ritual: ${msg}`);
  process.exit(code);
}

function gitRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function rawHooksPath(root) {
  try {
    return execFileSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

function resolveHooksDir(root) {
  // Explicit override first (CI / sandboxed git wrappers).
  if (process.env.SECURITY_RITUAL_HOOKS_DIR) {
    return { dir: path.resolve(root, process.env.SECURITY_RITUAL_HOOKS_DIR), note: null };
  }
  const raw = rawHooksPath(root);
  if (raw && raw !== '/dev/null') {
    return { dir: path.isAbsolute(raw) ? raw : path.join(root, raw), note: null };
  }
  // '/dev/null' is what a sandboxed git wrapper reports when hooks are
  // force-disabled; it is not a real user setting, so fall back to the
  // standard location and say so.
  return {
    dir: path.join(root, '.git', 'hooks'),
    note: raw === '/dev/null'
      ? 'note: core.hooksPath is /dev/null here (sandboxed git disables hooks); installed to .git/hooks instead.'
      : null,
  };
}

function runNode(script, args, cwd) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function git(args, cwd) {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function install() {
  const root = gitRoot();
  if (!root) {
    fail('not a git repository. Run this inside a git repo (where `git rev-parse --show-toplevel` works).');
  }
  if (!fs.existsSync(HOOK_SRC) || !fs.existsSync(CORE_SRC)) {
    fail(`broken package: ${HOOK_SRC} or ${CORE_SRC} is missing. Reinstall security-ritual.`);
  }
  const { dir: hooksDir, note } = resolveHooksDir(root);
  const hookDest = path.join(hooksDir, 'pre-commit');
  const coreDest = path.join(hooksDir, 'skeleton-core');
  fs.mkdirSync(hooksDir, { recursive: true });
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.rmSync(coreDest, { recursive: true, force: true });
  fs.cpSync(CORE_SRC, coreDest, { recursive: true });
  fs.chmodSync(hookDest, 0o755);

  // Verify the install: hook present + executable, skill present.
  const mode = fs.statSync(hookDest).mode;
  const skillOk = fs.existsSync(path.join(coreDest, 'skills', 'spirit-scan.js'));
  if ((mode & 0o111) === 0 || !skillOk) {
    fail(`installed files look wrong (executable: ${Boolean(mode & 0o111)}, skill present: ${skillOk}).`, 1);
  }

  // Dry run: stage a file with a FAKE secret, run the installed hook,
  // expect it to block (exit 1). Clean up even on failure.
  const dryPath = path.join(root, DRYRUN_FILE);
  let dry;
  try {
    fs.writeFileSync(dryPath, DRYRUN_CONTENT);
    git(['add', DRYRUN_FILE], root);
    dry = runNode(hookDest, [], root);
  } finally {
    try { git(['reset', '-q'], root); } catch { /* already failing; report below */ }
    try { fs.rmSync(dryPath, { force: true }); } catch { /* best effort */ }
  }
  if (!dry || dry.status !== 1 || !/BLOCKED/.test(dry.stdout)) {
    console.error('--- hook output during dry run ---');
    console.error(dry ? dry.stdout + dry.stderr : '(hook did not run)');
    fail('hook installed, but the dry run did NOT block the fake secret as expected. Remove .git/hooks/pre-commit and retry, or install manually (see README).', 1);
  }

  console.log(`security-ritual: hook installed to ${hookDest}`);
  console.log('security-ritual: dry run passed -- fake secret blocked (exit 1), hook really fires.');
  if (note) console.log(`security-ritual: ${note}`);
  console.log('security-ritual: done. Your next `git commit` scans staged files; High findings block it.');
  return 0;
}

function scan(args) {
  if (!fs.existsSync(HOOK_SRC)) {
    fail(`broken package: ${HOOK_SRC} is missing. Reinstall security-ritual.`);
  }
  const r = spawnSync(process.execPath, [HOOK_SRC, ...args], { stdio: 'inherit' });
  return r.status === null ? 2 : r.status;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h') || args[0] === 'help') {
    usage();
    return 0;
  }
  if (args.length === 0 || args[0] === 'install') {
    if (args.length > 1) {
      console.error(`security-ritual: unexpected argument after 'install': ${args.slice(1).join(' ')}`);
      usage();
      return 2;
    }
    return install();
  }
  if (args[0] === 'scan') return scan(args.slice(1));
  console.error(`security-ritual: unknown command: ${args[0]}`);
  usage();
  return 2;
}

process.exit(main());
