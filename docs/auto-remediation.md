# Auto-remediation: `pre-commit.mjs --fix`

The Security Ritual pre-commit hook does not only detect secrets — with
`--fix` it cleans them for you, quarantines the original locally, and lets
the commit go ahead with the cleaned file.

## How to use it

```bash
# Scan staged files and auto-remediate where it is safe:
node pre-commit.mjs --fix

# As an installed hook, every `git commit` does the same automatically
# once the hook is installed with --fix baked in (edit the installed
# .git/hooks/pre-commit, or run the manual command above before committing).
```

Without `--fix` nothing changes: any High finding blocks the commit
(exit 1) and you clean it by hand, exactly as before.

## What happens, step by step

1. **Scan.** Staged files are scanned with the same 13 detectors.
2. **Decide.** If every High finding is remediable, the hook proceeds.
   If even one High finding is non-remediable, **nothing is changed** and
   the commit stays blocked (exit 1), exactly like the default mode.
3. **Quarantine first.** Each original secret value is appended to the
   local vault **before** any file is touched:
   `.git/security-ritual-vault.json` — a JSON array of
   `{ file, line, type, value, replacement, time }`.
   If the vault cannot be written, the run blocks and no file changes.
4. **Cleanse + re-stage.** Each secret value is replaced in place with
   `***REMOVED-BY-SECURITY-RITUAL***`, the file is written back, and
   `git add` re-stages the cleaned version.
5. **Verify.** The cleaned content is re-scanned in memory before anything
   is written; if a High finding somehow survives, the run blocks with
   no files changed.
6. **Report.** The hook prints one line per cleaned secret
   (`file:line — type -> placeholder`) and the vault location.
   **The original secret value is never printed** — not in the report,
   not in the scan output.

## Where the vault lives

`.git/security-ritual-vault.json`, mode `0600` (owner read/write only).
Because it lives inside `.git`, it can never be committed or pushed.
Only the hook (and you, on this machine) can read it.

## What `--fix` cleans

| Finding | What is replaced |
|---|---|
| Exposed API key | the key value |
| Hardcoded password | the password value |
| AWS-style credential | the access key ID |
| Default credentials | the `user:pass` pair |
| TLS verification disabled | the whole `verify = false`-style match |
| Debug mode enabled | the whole `debug = true` match (Medium — cleaned when its file is rewritten for a High finding) |
| High-entropy secret | the token value |

The scanner recognises its own placeholder as a sentinel, not a secret:
a file that was already cleaned scans as clean, so a later commit
touching the same file is never blocked by the placeholder itself.

## What `--fix` does NOT clean, and why

- **Private key block.** A PEM block is not a single replaceable value —
  placeholdering its header would leave a corrupt half-key behind, and
  the only safe action is removal plus rotation. Still blocks (exit 1),
  file untouched.
- **Wildcard CORS.** Not a secret at all, but a policy choice
  (`Access-Control-Allow-Origin: *`). There is no placeholder for a
  policy; a human must pick the allowed origins. Still blocks (exit 1).
- **Any file mixing remediable + non-remediable High findings.** The
  whole file is left untouched — a partial clean would hide the fact
  that a private key is still sitting in the commit.
- **Medium/Low findings on their own** (plain HTTP link, URL shortener,
  IP-address URL). They only warn, with or without `--fix`; the hook does
  not rewrite a file for warnings alone.

## Entropy detection and the allowlist

Two detectors measure the string itself instead of matching a known
shape (Shannon entropy, bits of surprise per character):

- **High-entropy secret (High, blocks).** A long token that looks
  generated: with a digit, entropy >= 4.3 at length >= 20 (a JWT header
  segment measures 4.36); without a digit, length >= 32 and entropy
  >= 4.5. A bare GitHub PAT or a generated password trips it even with
  no `api_key` label anywhere near it. It is remediable by `--fix`
  exactly like an API key: quarantined to the vault, replaced with the
  placeholder.
- **Long hex string (Medium, warns).** 32+ hex chars at entropy >= 3.8.
  A hex string is usually a key -- or a checksum, a digest, a git SHA --
  and the scanner cannot tell which, so it warns instead of blocking.

Deliberately not flagged: strings inside URLs, base64 data-URIs
(embedded images), the `--fix` placeholder itself (3.84 bits/char),
long ordinary words and identifiers, and anything a regex detector
already claimed (one secret is never reported twice).

A project can silence known-safe values with `.security-ritual-allowlist`
at the repo root, one rule per line (`#` comments ignored):

```text
# a test fixture key -- exact value, suppressed everywhere
ghp_aB3x9QzRt7Yw2KmNp5Ls8Vj4Hd6Fg1
# a file full of digests -- every finding in matching files suppressed
file:fixtures/*
```

An allowlist entry is a trust decision: a listed value is never
reported, even if it is a real secret. Use it for test fixtures and
known-safe example values only, and review changes to the file like code.

## Honest limitations

- **The placeholder breaks configs that need the real value to run.**
  A cleaned `api_key = "***REMOVED-BY-SECURITY-RITUAL***"` will not
  authenticate anything. After committing, set the real value via an
  environment variable (or your secrets manager) — the vault entry tells
  you which file and line to wire up.
- **The vault is local.** If the machine is lost, the quarantined
  originals are lost with it — that is by design (they never leave the
  machine), but it means `--fix` is not a backup. **Rotate every
  quarantined secret anyway:** a secret that was staged was one `git
  push` away from exposure, and quarantine does not undo that risk.
- **Detection is heuristic, not a guarantee.** The 13 detectors catch
  common patterns; an unusual secret format can slip through, and the
  placeholder itself is not a valid credential for any service.
- **A secret already committed in an earlier commit is not touched.**
  The hook only sees staged files. Old history needs `git filter-repo`
  (or equivalent) plus rotation — `--fix` cannot rewrite history.
