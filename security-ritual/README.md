# security-ritual

A zero-dependency pre-commit hook that blocks secrets before they reach
git. One command installs it into the repo you are in (from GitHub until the package is published to npm):

```
npx github:claracare101-prog/skeleton-crew-haunt#main
```

From the Skeleton Crew Kiroween 2026 entry
([skeleton-crew-haunt](https://github.com/claracare101-prog/skeleton-crew-haunt)):
the scanner is the same 13-detector `spirit-scan` skill the web app uses —
exposed API keys, hardcoded passwords, private key blocks, AWS-style keys,
plain-HTTP / IP / shortener URLs, debug mode, wildcard CORS, default
credentials, TLS verification off, high-entropy tokens, long hex strings. Any **High** finding blocks the commit
(exit 1); Medium/Low only warn (exit 0).

## Install

```sh
npx github:claracare101-prog/skeleton-crew-haunt#main   # install into the current git repo
security-ritual install    # same (once installed)
security-ritual scan [file ...]   # scan on demand (no args = staged files)
security-ritual --help     # usage
```

After npm publish, `npx security-ritual` works directly.

What install does, in order:

1. Finds your repo root (`git rev-parse --show-toplevel`). Outside a git
   repo it stops with a clear error (exit 2).
2. Resolves your hooks directory — `core.hooksPath` when set, otherwise
   `.git/hooks`. (`SECURITY_RITUAL_HOOKS_DIR` overrides it, for CI /
   sandboxed git.)
3. Copies `pre-commit.mjs` + `skeleton-core/` there and `chmod +x` the hook.
4. Dry-runs the installed hook against a file with a **fake** secret, and
   only reports success if the hook blocks it (exit 1). Then it cleans the
   dry-run file up, leaving nothing staged behind.

No dependencies, no build step, Node >= 18.

## From GitHub (no npm publish needed)

```
npx github:claracare101-prog/skeleton-crew-haunt#main
```

> **Status:** this route works from `main`. The mechanics were verified
> locally with `npm pack` + a tarball install (see below) and with real
> `git commit` triggers.

## Manual install (always works)

```sh
cp app-security-ritual/pre-commit.mjs .git/hooks/pre-commit
cp -r skeleton-core .git/hooks/skeleton-core
chmod +x .git/hooks/pre-commit
```

## Verified locally (no publish, 3 Dec 2026)

- `npm pack` in `security-ritual/` produces `security-ritual-1.0.0.tgz`
  (files: `bin/`, `app-security-ritual/`, `skeleton-core/` only).
- Installing that tarball in a throwaway repo and running
  `npx --package=./security-ritual-1.0.0.tgz security-ritual` installs the
  hook, dry-run passes, a commit with a fake secret is **blocked (exit 1,
  no commit created)** and a clean commit **passes (exit 0)** — full
  terminal log in the repo's progress log.
- Test suite: `node --test tests/*.test.mjs` — 7 tests, including a real
  `git commit` trigger in both directions.

## Keeping the copy in sync

`app-security-ritual/pre-commit.mjs` and `skeleton-core/` inside this
folder are **copies** of the repo's files, so the tarball is self-contained.
Whenever the repo's hook or skill changes, re-copy before packing:

```sh
cp ../app-security-ritual/pre-commit.mjs app-security-ritual/pre-commit.mjs
rm -rf skeleton-core && cp -r ../skeleton-core skeleton-core
```

(Sync status, 3 Dec 2026: the copy here is in sync with the `--fix` hook
+ entropy detectors — verified with `diff` against
`app-security-ritual/pre-commit.mjs`, `npm test` 51/51, and a tarball
install + real `git commit` E2E (fake secret blocked, clean commit passes,
`--fix` quarantines the original to a 0600 vault and commits the
placeholder). Re-sync with the two commands above whenever the repo's hook
or skill changes, then re-run `npm pack` + the tarball test.)

## Entropy detection and the allowlist

Two detectors measure the string itself (Shannon entropy) instead of
matching a known shape: **High-entropy secret** (High, blocks) catches a
bare generated token — a GitHub PAT with no `api_key` label, a JWT segment
— and is remediable by `--fix` like an API key; **Long hex string**
(Medium, warns) flags 32+ hex chars that may be a key or just a checksum.
URLs, base64 data-URIs, and the `--fix` placeholder are never flagged.

A project can silence known-safe values with `.security-ritual-allowlist`
at the repo root: one exact value per line, or `file:<glob>` to silence
whole files. An allowlist entry is a trust decision — review changes to
the file like code. Full details in the repo's
`docs/auto-remediation.md`.

## Publishing status (not yet published)

`security-ritual` is **available** on npm (registry returned 404 for the
name on 3 Dec 2026). Publishing needs, per npm's docs:

1. An npm account (free, no card) at npmjs.com/signup — username, email,
   password.
2. **Verified email** — npm blocks publishing until the verification link
   in the email is clicked.
3. **Two-factor authentication** (authenticator app or security key) —
   all packages now require 2FA or a granular access token with 2FA bypass
   to publish. `npm login` sessions last ~2 hours.

No account has been created. Creating one needs a human step (signup +
email verification + 2FA setup on Japrax's phone/authenticator), so
publishing is a parent step, not something this repo can do alone.
Until then, the GitHub route above is the recommended install path.
