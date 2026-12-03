#!/usr/bin/env node
// app-security-ritual/pre-commit.mjs -- Security Ritual as a real git pre-commit hook.
//
// The scanner stops being a demo here: install this in any repo and every
// `git commit` scans the staged files with the same 13-detector battery as
// the web app (11 regex detectors + 2 entropy detectors). Any High finding
// BLOCKS the commit; Medium/Low only warn.
//
// A project can keep `.security-ritual-allowlist` at the repo root to
// silence known-safe values: one rule per line, `#` comments ignored,
// a bare line is an exact secret value to ignore, `file:<glob>` silences
// every finding in matching files. An allowlist entry is a trust decision
// -- review changes to the file like code.
//
// --fix (auto-remediation): instead of only blocking, the hook cleans the
// secret for you. For every High finding whose value can be replaced with a
// placeholder (API key, hardcoded password, AWS-style credential, default
// credentials, TLS verification off, debug true), the original value is
// quarantined in a local vault (.git/security-ritual-vault.json, mode 0600,
// inside .git so it can never be committed), the staged file is rewritten
// with a placeholder, re-staged, and the commit goes ahead. The original
// value is NEVER printed. Private key blocks and wildcard CORS cannot be
// auto-cleaned: any file mixing a remediable secret with a non-remediable
// High finding is left completely untouched and the commit stays blocked.
//
// Install (from your repo root):
//   cp skeleton-crew-haunt/app-security-ritual/pre-commit.mjs .git/hooks/pre-commit
//   cp -r skeleton-crew-haunt/skeleton-core .git/hooks/skeleton-core
//   chmod +x .git/hooks/pre-commit
//
// Manual use (no commit needed):
//   node pre-commit.mjs            # scan staged files
//   node pre-commit.mjs --fix      # scan staged files, auto-remediate where safe
//   node pre-commit.mjs file ...   # scan the given files instead
//
// Exit codes: 0 = clean (or only Medium/Low warnings, or all High findings
// auto-remediated), 1 = High finding found (commit blocked), 2 = hook itself
// failed (not a git repo, skill module missing, vault write failed).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// The skill module lives next to this file in the installed layout
// (.git/hooks/skeleton-core/...) and one level up in the repo layout
// (app-security-ritual/ -> skeleton-core/...). Try both.
const CANDIDATES = [
  new URL('./skeleton-core/skills/spirit-scan.js', import.meta.url),
  new URL('../skeleton-core/skills/spirit-scan.js', import.meta.url),
];
let scanText = null;
let parseAllowlist = null;
// The placeholder, single-sourced from the skill: the scanner knows its
// own sentinel, so a cleaned file never re-trips a detector.
let PLACEHOLDER = '***REMOVED-BY-SECURITY-RITUAL***';
export { PLACEHOLDER };
for (const u of CANDIDATES) {
  if (existsSync(fileURLToPath(u))) {
    const mod = await import(u.href);
    scanText = mod.scanText;
    if (typeof mod.parseAllowlist === 'function') parseAllowlist = mod.parseAllowlist;
    if (typeof mod.REMEDIATION_PLACEHOLDER === 'string') PLACEHOLDER = mod.REMEDIATION_PLACEHOLDER;
    break;
  }
}
if (typeof scanText !== 'function') {
  console.error('security-ritual: spirit-scan skill not found next to this hook.');
  console.error('Copy skeleton-core/ next to pre-commit.mjs (see the header comment).');
  process.exit(2);
}

const MAX_BYTES = 200 * 1024;

// What replaces a quarantined secret in the committed file (value taken
// from the skill module above; the literal here is only the fallback).
// The scanner recognises its own placeholder, so a cleaned file never
// re-trips a detector on a later commit.

// High findings of these types have a replaceable value (finding.value):
// the secret can be swapped for PLACEHOLDER and the file stays committable.
// Everything else High -- Private key block, Wildcard CORS -- has no safe
// replacement (a key block cannot be meaningfully placeholdered, and a
// wildcard CORS header is a policy choice, not a secret), so --fix refuses.
const REMEDIABLE_TYPES = new Set([
  'Exposed API key',
  'Hardcoded password',
  'AWS-style credential',
  'Default credentials',
  'TLS verification disabled',
  'Debug mode enabled',
  'High-entropy secret',
]);

function usage() {
  console.log('Usage: pre-commit.mjs [--fix] [file ...]');
  console.log('  No files given: scan files staged with `git add` (git diff --cached).');
  console.log('  Files given: scan those files instead.');
  console.log('  --fix: auto-remediate remediable High findings (quarantine the');
  console.log('         original to .git/security-ritual-vault.json, replace it with');
  console.log('         a placeholder, re-stage). Non-remediable High findings');
  console.log('         (private keys, wildcard CORS) still block, untouched.');
  console.log('  Allowlist: .security-ritual-allowlist at the repo root silences');
  console.log('         known-safe values (one exact value per line) and whole');
  console.log('         files (file:<glob> lines).');
  console.log('  Exit 1 when any High finding is found (commit blocked).');
}

// --- Allowlist ---------------------------------------------------------
// Repo root (null outside a git repo) and the parsed allowlist, loaded
// once per run. A missing or unreadable allowlist file means "no
// allowlist", never a failure -- the hook must still scan.

function repoRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function loadAllowlist(root) {
  if (!root || typeof parseAllowlist !== 'function') return null;
  const file = path.join(root, '.security-ritual-allowlist');
  if (!existsSync(file)) return null;
  try {
    return parseAllowlist(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Repo-relative path for allowlist file: rules (used for the `file:` rules).
function relToRepo(root, file) {
  if (!root) return file;
  const rel = path.relative(root, path.resolve(file));
  return rel.startsWith('..') ? file : rel;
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

function scanFile(file, ctx) {
  let buf;
  try {
    buf = readFileSync(file);
  } catch {
    return { file, skipped: 'unreadable (deleted or moved?)' };
  }
  if (buf.length === 0) return { file, skipped: 'empty' };
  if (buf.length > MAX_BYTES) return { file, skipped: `over ${MAX_BYTES / 1024} KB, skipped` };
  if (isBinary(buf)) return { file, skipped: 'binary, skipped' };
  const text = buf.toString('utf8');
  let findings;
  try {
    findings = scanText(text, {
      allowlist: ctx.allowlist,
      filePath: relToRepo(ctx.root, file),
    });
  } catch (err) {
    if (err && err.code === 'SCAN_EMPTY') return { file, skipped: 'empty' };
    throw err;
  }
  return { file, findings, text };
}

// Evidence with the secret value redacted, for --fix output: the original
// must never reach stdout (terminal history, CI logs). Default mode keeps
// the existing unredacted evidence print.
function displayEvidence(f) {
  if (!f.value || !f.evidence.includes(f.value)) return f.evidence;
  return f.evidence.split(f.value).join(PLACEHOLDER);
}

// --- --fix: auto-remediation -------------------------------------------

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function vaultFile() {
  let gitDir;
  try {
    gitDir = execFileSync('git', ['rev-parse', '--git-dir'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
  return path.join(gitDir, 'security-ritual-vault.json');
}

// Append quarantine entries to the vault (JSON array, mode 0600).
// Throws on any failure -- including a pre-existing vault that is not
// valid JSON, so a corrupt vault never silently destroys quarantined
// secrets. The caller must treat a throw as "block, touch nothing".
function quarantine(vault, entries) {
  let existing = [];
  if (existsSync(vault)) {
    existing = JSON.parse(readFileSync(vault, 'utf8'));
    if (!Array.isArray(existing)) throw new Error('vault is not a JSON array');
  }
  writeFileSync(vault, JSON.stringify(existing.concat(entries), null, 2) + '\n', { mode: 0o600 });
  chmodSync(vault, 0o600);
}

// Replace every remediable finding's value with PLACEHOLDER, working from
// the end of the file backwards so earlier indices stay valid. Returns the
// new content plus a report (type/line/value per replacement). A finding
// whose slice no longer matches (overlapping detectors) is skipped -- the
// re-scan below catches anything still High and blocks instead.
function remediateContent(text, findings) {
  const sorted = [...findings].sort((a, b) => b.index - a.index || b.value.length - a.value.length);
  let out = text;
  const report = [];
  for (const f of sorted) {
    if (out.slice(f.index, f.index + f.value.length) !== f.value) continue;
    out = out.slice(0, f.index) + PLACEHOLDER + out.slice(f.index + f.value.length);
    report.push({ type: f.type, line: lineOf(text, f.index), value: f.value });
  }
  return { content: out, report };
}

// Try to auto-remediate. Returns 0 when every High finding was cleaned and
// the commit may proceed, 1 when anything blocks. Guarantees: no file on
// disk is touched unless (a) every High finding is remediable, (b) the
// cleaned content re-scans with zero High findings, and (c) the vault
// write succeeded first. The original secret is never printed.
function tryFix(results, stagedMode, ctx) {
  const allHigh = results.flatMap(r => r.findings || []).filter(f => f.severity === 'High');
  const nonRemediable = allHigh.filter(f => !REMEDIABLE_TYPES.has(f.type));
  if (nonRemediable.length > 0) {
    console.log(`BLOCKED (--fix): ${nonRemediable.length} High finding(s) cannot be auto-remediated:`);
    for (const f of nonRemediable) console.log(`  [High] ${f.type} -- ${displayEvidence(f)}`);
    console.log('Private keys and wildcard CORS cannot be cleaned automatically.');
    console.log('Remove them by hand (and rotate any exposed key) and stage again.');
    console.log('No files were changed.');
    return 1;
  }

  // Compute every cleaned file in memory first; verify before touching disk.
  const plans = [];
  const vaultEntries = [];
  for (const r of results) {
    if (!r.findings) continue;
    const fixable = r.findings.filter(f => REMEDIABLE_TYPES.has(f.type));
    if (fixable.length === 0) continue;
    const { content, report } = remediateContent(r.text, fixable);
    let reFindings = [];
    try {
      reFindings = scanText(content, {
        allowlist: ctx.allowlist,
        filePath: relToRepo(ctx.root, r.file),
      });
    } catch (err) {
      if (!err || err.code !== 'SCAN_EMPTY') throw err;
    }
    if (reFindings.some(f => f.severity === 'High')) {
      console.log(`BLOCKED (--fix): ${r.file} still contains a High finding after cleaning -- refusing partial fixes.`);
      console.log('No files were changed.');
      return 1;
    }
    plans.push({ file: r.file, content, report });
    for (const item of report) {
      vaultEntries.push({
        file: r.file,
        line: item.line,
        type: item.type,
        value: item.value,
        replacement: PLACEHOLDER,
        time: new Date().toISOString(),
      });
    }
  }
  if (plans.length === 0) {
    console.log('BLOCKED (--fix): nothing remediable found, but High findings remain.');
    return 1;
  }

  // Vault FIRST: if this fails, no file is touched.
  const vault = vaultFile();
  if (!vault) {
    console.log('BLOCKED (--fix): could not locate .git, so no vault is available -- refusing to touch files.');
    return 1;
  }
  try {
    quarantine(vault, vaultEntries);
  } catch (err) {
    console.log(`BLOCKED (--fix): could not write the vault (${vault}): ${err.message} -- no files were changed.`);
    return 1;
  }

  // Only now write the cleaned files and re-stage them.
  for (const p of plans) {
    writeFileSync(p.file, p.content);
    if (stagedMode) {
      try {
        execFileSync('git', ['add', p.file]);
      } catch {
        console.log(`WARNING: ${p.file} was cleaned but 'git add' failed -- stage it by hand.`);
      }
    }
  }

  console.log('AUTO-REMEDIATED (--fix): the originals are quarantined locally, the commit goes ahead clean:');
  for (const p of plans) {
    for (const item of p.report) {
      console.log(`  ${p.file}:${item.line} -- ${item.type} -> ${PLACEHOLDER}`);
    }
  }
  console.log(`Quarantined ${vaultEntries.length} secret(s) in ${vault} (mode 0600, inside .git -- never committed).`);
  console.log('Rotate the quarantined secrets, and set them via env vars: the placeholder breaks configs that need the real value to run.');
  return 0;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    usage();
    return 0;
  }
  const fix = args.includes('--fix');
  const fileArgs = args.filter(a => a !== '--fix');
  const stagedMode = fileArgs.length === 0;
  const files = stagedMode ? stagedFiles() : fileArgs;
  if (files.length === 0) {
    console.log('security-ritual: nothing staged, nothing to scan.');
    return 0;
  }
  const ctx = { root: repoRoot(), allowlist: null };
  ctx.allowlist = loadAllowlist(ctx.root);
  let total = 0, high = 0, medium = 0, low = 0;
  let blocked = false;
  const results = [];
  for (const file of files) {
    const r = scanFile(file, ctx);
    results.push(r);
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
      console.log(`  [${f.severity}] ${f.type} -- ${fix ? displayEvidence(f) : f.evidence}`);
    }
  }
  console.log(`Spirits found: ${total} (High: ${high} / Medium: ${medium} / Low: ${low})`);
  if (blocked && fix) return tryFix(results, stagedMode, ctx);
  if (blocked) {
    console.log('BLOCKED: High-severity secret found. Remove it (or move it to env vars) and stage again.');
    console.log('Tip: run with --fix to let the hook quarantine the secret and commit the cleaned file instead.');
    return 1;
  }
  if (total > 0) console.log('Only Medium/Low warnings -- commit allowed, but fix them soon.');
  else console.log('Clean -- no spirits found.');
  return 0;
}

process.exit(main());
