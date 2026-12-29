# Branch protection & contribution flow

`main` is protected. **No direct commits or pushes to `main` — every change lands through a pull request.** This is enforced at two layers.

## Layer 1 — GitHub branch protection (server-side, authoritative)

Configured on `anothernocoder/moderno-ds` → `main`:

| Rule                                  | Value                                                          |
| ------------------------------------- | -------------------------------------------------------------- |
| Require a pull request before merging | on                                                             |
| Required approving reviews            | 0 (open a PR, you may self-merge)                              |
| Required status checks                | every CI job, listed below (the branch need not be up to date) |
| Force pushes                          | blocked                                                        |
| Branch deletion                       | blocked                                                        |
| Include administrators                | off (admins may push directly in emergencies)                  |

The required checks are `lint`, `checks`, `docs-simplicity`, `tests-changed`, `test (1)`, `test (2)`, `e2e (1)` to `e2e (4)` and `react-first`. If you rename a job or change its number of shards, update this list on GitHub too: a required check that never reports blocks every PR.

`react-first` fails on an edit to Vue, Svelte or Solid unless the PR has the `frozen-fix` label (ADR-0013). Only the maintainer adds that label.

GitHub rejects any non-PR push to `main` for non-admins regardless of local setup. This is the real gate.

The "version packages" PR is opened with `GITHUB_TOKEN`, which does not trigger CI, so the required checks never report on it. An admin merges it with a bypass.

Inspect or change it with the GitHub CLI:

```bash
# view current protection
gh api repos/anothernocoder/moderno-ds/branches/main/protection

# remove protection (admin only)
gh api -X DELETE repos/anothernocoder/moderno-ds/branches/main/protection
```

## Layer 2 — Local pre-commit hook (fail-fast)

[`.githooks/pre-commit`](../.githooks/pre-commit) blocks `git commit` while you are on `main`, so you never build up commits on the wrong branch before discovering the server-side push is rejected.

The hook is wired via `core.hooksPath` (versioned in the repo, unlike `.git/hooks`). The `prepare` npm script sets it automatically on `pnpm install`. To wire it manually:

```bash
git config core.hooksPath .githooks
```

Escape hatch (discouraged): `git commit --no-verify`, or `MODERNO_ALLOW_MAIN_COMMIT=1 git commit ...`.

## Standard flow

```bash
git switch -c mi-cambio        # branch off main
git commit ...                 # commit on the branch
git push -u origin mi-cambio
gh pr create --fill
gh pr merge --squash           # merge once checks pass
```
