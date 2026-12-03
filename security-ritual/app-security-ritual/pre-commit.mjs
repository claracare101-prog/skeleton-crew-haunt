#!/usr/bin/env node
// app-security-ritual/pre-commit.mjs -- Security Ritual as a real git pre-commit hook.
//
// The scanner stops being a demo here: install this in any repo and every
// `git commit` scans the staged files with the same 11-detector battery as
// the web app. Any High finding BLOCKS the commit; Medium/Low only warn.
//
// Install (from your repo root):
//   cp skeleton-crew-haunt/app-security-ritual/pre-commit.mjs .git/hooks/pre-commit
//   cp -r skeleton-crew-haunt/skeleton-core .git/hooks/skeleton-core
//   chmod +x .git/hooks/pre-commit
//
// Manual use (no commit needed):
//   node pre-commit.mjs            # scan staged files
//   node pre-commit.mjs file ...   # scan the given files instead
//
// Exit codes: 0 = clean (or only Medium/Low warnings), 1 = High finding found,
// 2 = hook itself failed (not a git repo, skill module missing).
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The skill module lives next to this file in the installed layout
// (.git/hooks/skeleton-core/...) and one level up in the repo layout
// (app-security-ritual/ -> skeleton-core/...). Try both.
const CANDIDATES = [
  new URL('./skeleton-core/skills/spirit-scan.js', import.meta.url),
  new URL('../skeleton-core/skills/spirit-scan.js', import.meta.url),
];
let scanText = null;
for (const u of CANDIDATES) {
  if (existsSync(fileURLToPath(u))) {
    ({ scanText } = await import(u.href));
    break;
  }
}
if (typeof scanText !== 'function') {
  console.error('security-ritual: spirit-scan skill not found next to this hook.');
  console.error('Copy skeleton-core/ next to pre-commit.mjs (see the header comment).');
  process.exit(2);
}

const MAX_BYTES = 200 * 1024;

function usage() {
  console.log('Usage: pre-commit.mjs [file ...]');
  console.log('  No files given: scan files staged with `git add` (git diff --cached).');
  console.log('  Files given: scan those files instead.');
  console.log('  Exit 1 when any High finding is found (commit blocked).');
}

function stagedFiles() {
  let out;
  try {
    out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], { encoding: 'utf8' });
  } catch {
    console.error('security-ritual: not a git repo, or git failed (run inside a repo with staged files).');
    process.exit(2);
  }
  return out.split('\n').map(s => s.trim()).filter(Boolean);
}

function isBinary(buf) {
  return buf.includes(0);
}

function scanFile(file) {
  let buf;
  try {
    buf = readFileSync(file);
  } catch {
    return { file, skipped: 'unreadable (deleted or moved?)' };
  }
  if (buf.length === 0) return { file, skipped: 'empty' };
  if (buf.length > MAX_BYTES) return { file, skipped: `over ${MAX_BYTES / 1024} KB, skipped` };
  if (isBinary(buf)) return { file, skipped: 'binary, skipped' };
  let findings;
  try {
    findings = scanText(buf.toString('utf8'));
  } catch (err) {
    if (err && err.code === 'SCAN_EMPTY') return { file, skipped: 'empty' };
    throw err;
  }
  return { file, findings };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    usage();
    return 0;
  }
  const files = args.length > 0 ? args : stagedFiles();
  if (files.length === 0) {
    console.log('security-ritual: nothing staged, nothing to scan.');
    return 0;
  }
  let total = 0, high = 0, medium = 0, low = 0;
  let blocked = false;
  for (const file of files) {
    const r = scanFile(file);
    if (r.skipped) {
      console.log(`- ${file} (${r.skipped})`);
      continue;
    }
    if (r.findings.length === 0) continue;
    total += r.findings.length;
    console.log(`${file} -- ${r.findings.length} spirit${r.findings.length === 1 ? '' : 's'}:`);
    for (const f of r.findings) {
      if (f.severity === 'High') { high++; blocked = true; }
      else if (f.severity === 'Medium') medium++;
      else low++;
      console.log(`  [${f.severity}] ${f.type} -- ${f.evidence}`);
    }
  }
  console.log(`Spirits found: ${total} (High: ${high} / Medium: ${medium} / Low: ${low})`);
  if (blocked) {
    console.log('BLOCKED: High-severity secret found. Remove it (or move it to env vars) and stage again.');
    return 1;
  }
  if (total > 0) console.log('Only Medium/Low warnings -- commit allowed, but fix them soon.');
  else console.log('Clean -- no spirits found.');
  return 0;
}

process.exit(main());
