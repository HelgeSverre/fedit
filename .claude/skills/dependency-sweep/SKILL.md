---
name: dependency-sweep
description: Dependency sweep for fedit: land Dependabot PRs, prune merged branches, bump the remaining dependencies, verify, push, then offer a patch release. Use when asked to merge Dependabot PRs, clean up merged branches, bump or update dependencies, or cut a maintenance release.
---

# Dependency sweep

One maintenance pass: land the bot PRs, delete dead branches, take the remaining sensible bumps, prove nothing broke, push, and hand Helge the release decision. Precedents: the 1.10.1 (2026-10-07) and 1.10.2 (2026-10-13) maintenance releases. The 2026-12-04 trial run shaped these steps.

Run .NET commands through `just` or the `{{dotnet}}` prefix (`PATH="$PWD/.dotnet:$PATH" dotnet`).

## 1. Baseline

- On `main` with a clean tree: `git fetch --prune origin && git pull --ff-only`.
- Grammars present: `ls src/Fedit/runtimes/osx-arm64/native`. If missing, `just _build-grammar-osx-arm64` (~10 s); without them 30 HighlightTests fail locally.
- `just test` on main gives the **baseline failure set**. Known local-only failure: `LspClientTests.sema lsp cross file…` when Sema 2.x is on PATH. CI has no `sema`, so it skips there.
- `gh run list --branch main --limit 8`: note any red `ci` or scheduled `completions` run.

Done when: the baseline failure set and main's CI state are written down.

## 2. Survey PRs

```bash
gh pr list --state open --json number,title,author,headRefName,headRefOid,mergeable,statusCheckRollup
```

For each Dependabot PR: `gh pr diff N`, then classify it as patch, minor or major and note the files it touches and its CI result. PRs from people are out of scope: list them in the report and leave them alone.

Done when: every open PR has a row: bump, class, files, CI, planned action.

## 3. Land Dependabot PRs

| Situation                                                      | Action                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Green, patch or minor                                          | `gh pr merge N --squash --delete-branch --match-head-commit <headRefOid>`                                                                                                                              |
| Red                                                            | Read the failing job: `gh run view --job <id> --log \| grep -E 'error\|FS[0-9]{4}\|Failed!\|Passed!'`. Same failure on main: pre-existing, merge. Caused by the bump: fix it on the PR branch (below). |
| Major on a shipped dependency (FSharp.Core, TreeSitter.DotNet) | CI builds JIT only, so run the AOT check from step 6 on the bump first. A major tied to a .NET SDK band (FSharp.Core 11 = .NET 11) is Helge's call: ask.                                               |

Squash merge is the repo convention. Merge one PR at a time and re-read state in between: PRs that edit adjacent lines of `Directory.Packages.props` or `.config/dotnet-tools.json` conflict once the first lands. Within minutes of each merge, Dependabot rebases its remaining PRs onto the new main and CI reruns, so for an untouched PR, wait for that fresh green run (`gh pr checks N --watch`) and skip the manual rebase.

**Fixing a red PR** (precedents: Fantomas 8 in 1.10.1, the FsUnit 8 test-deps group in the trial):

1. `git fetch origin && git switch -C deps/<name> origin/<pr-branch> && git rebase origin/main`
2. Reproduce, fix, commit with a body that names the cause.
3. `just check`, judged against the baseline set.
4. `git push --force-with-lease=<pr-branch>:<fetched-head> origin deps/<name>:<pr-branch>`. Dependabot rebases its own branches when main moves; a `stale info` rejection means it did. Fetch, `git switch -C deps/<name> origin/<pr-branch>`, cherry-pick the fix, push again.
5. After the push lands, comment on the PR with cause and fix. Wait for green CI (`gh pr checks N`, ~7 min, Windows finishes last), merge as above, delete `deps/<name>`.

Done when: every Dependabot PR is merged, or held with a reason for the report.

## 4. Prune branches

Squash merges hide merged branches from `git branch --merged`, so judge each branch other than `main` by its PR:

```bash
git fetch --prune origin
gh pr list --state all --head <branch> --json number,state,headRefOid
```

- PR `MERGED` and `headRefOid` equals the branch tip: delete it with `git branch -D <b>` and `git push origin --delete <b>`.
- No PR, an open PR, or a tip past the merged head: keep it, report commits ahead of main and the last commit date, and ask before deleting.
- `git worktree prune`, and remove worktrees this run created.

Done when: `git branch -a` shows only `main`, open-PR branches, and branches Helge chose to keep.

## 5. Bump the rest

Sensible bumps: patch and minor within the current major, plus majors with green CI that need no code or infrastructure migration. Anything needing a migration goes in the report as a recommendation.

| Surface                                             | Check                                                                                                       | Notes                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NuGet (`Directory.Packages.props`)                  | `{{dotnet}} list Fedit.slnx package --outdated`                                                             | Tests run xunit v3 through `xunit.v3.mtp-off`: Testing Platform 2.x rejects VSTest mode on the .NET 10 SDK, and CI coverage relies on VSTest's coverlet.collector. Switching to plain `xunit.v3` means moving `dotnet test` to MTP, a separate task.                     |
| dotnet tools (`.config/dotnet-tools.json`)          | `https://api.nuget.org/v3-flatcontainer/<id>/index.json`                                                    | After a Fantomas bump, `{{dotnet}} fantomas --check .`; on churn, commit `fantomas .` output on its own.                                                                                                                                                                 |
| SDK floor (`global.json`)                           | `https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json` (`latest-sdk`, `security`) | Raise the floor to the latest 10.0 patch after a security release; `just` then installs it into `.dotnet/`. A .NET major (TFM change) is its own task.                                                                                                                   |
| Markdown formatter (`oxfmt :=` in `justfile`)       | `bunx oxfmt@latest --version`                                                                               | Bump the pin, run `bunx --bun oxfmt@<v> "**/*.md"`, commit the reformat with it. CI checks only Fantomas, so this drift shows up only locally.                                                                                                                           |
| Website (`website/`)                                | `cd website && bun outdated`                                                                                | `bun update` takes in-range versions; `npm install --package-lock-only --ignore-scripts` keeps `package-lock.json` in step with `bun.lock`. Verify with `just website::check` and `just website::build`. Majors go in the report. Deploys stay manual (`vercel --prod`). |
| GitHub Actions                                      | grouped weekly Dependabot PRs                                                                               | Covered by step 3.                                                                                                                                                                                                                                                       |
| Completion harness (`tests/completions/Dockerfile`) | only when the scheduled `completions` run is red                                                            | The pins exist to stop upstream drift. Verify bumps with `just test-completions` (Docker, ~10 min).                                                                                                                                                                      |

Done when: every surface is checked and each outdated item is bumped or listed with its reason.

## 6. Verify

- `just check` runs lint, build, test and `website::verify-generated`, stopping at the first failing recipe. When tests fail only on baseline failures, run `just website::verify-generated` separately.
- Pass bar: the failure set is a subset of the baseline set.
- When a shipped dependency or the SDK changed, run the AOT check:

    ```bash
    rm -rf dist-aot && just aot osx-arm64 dist-aot && just verify-dist dist-aot osx-arm64
    python3 -I .claude/skills/dependency-sweep/smoke_edit.py dist-aot/fedit
    ```

    The smoke script opens a file in a PTY under a throwaway `HOME`, types, saves with Ctrl+S, quits with Ctrl+Q and checks the file. IL2104/IL3053 warnings from FSharp.Core and TreeSitter are baseline. To test a bump without touching `main`, use a `git worktree` in the scratchpad, copy `src/Fedit/runtimes/` into it, and symlink `.dotnet`.

Done when: `just check` passes or fails only on baseline tests, and where required the AOT bundle builds, `verify-dist` finds every grammar, and the smoke passes.

## 7. Commit and push

Commit straight to `main`, one commit per concern (SDK, tools, formatter, website…). Messages follow `brand/voice.md`: lead with the verb, and give the reason in the body when the subject can't carry it. Push, then `gh run watch <id> --exit-status` on the `ci` run for the pushed HEAD.

**Shared working tree.** Another Claude session may be editing this checkout at the same time: uncommitted changes you didn't make appear mid-run. Run `ListAgents` to find it. Treat its files as its own:

- Commit by explicit path (`git commit -m … -- <paths>`).
- Move `main` with `git reset --keep origin/main`, then cherry-pick your unpushed commits. Both touch only files that differ between commits, and abort rather than overwrite local edits.
- Message the session with what you are pushing, so it rebases before it commits.

Done when: that `ci` run is green on all three OSes.

## 8. Report, then ask about a release

Report in tables: PRs (merged or held, and why), branches (deleted or kept), bumps applied, bumps deferred with reasons, local-only test failures, follow-ups.

Then ask Helge with AskUserQuestion whether to cut a patch release, with a recommendation:

- **Release** when shipped bits change: a runtime dependency, FSharp.Core, TreeSitter.DotNet, or a .NET security patch newer than the runtime the last release was built with. NativeAOT and self-contained builds embed the runtime, so users get runtime fixes only through a new fedit release. Compare the last tag's date with `security: true` entries in the 10.0 `releases.json`.
- **Can wait** when only tests, tooling or the website changed, though 1.10.1 and 1.10.2 show Helge also ships maintenance-only patches.

On yes, follow [release.md](release.md).

Done when: Helge has answered, and on yes the release checklist's completion criterion holds.
