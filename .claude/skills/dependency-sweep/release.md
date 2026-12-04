# Patch release

The next version is the latest tag (`git describe --tags --abbrev=0`) plus one patch.

1. Bump `<Version>` in `src/Fedit/Fedit.fsproj` and `src/Fedit.PluginHost/Fedit.PluginHost.fsproj`. `src/Fedit.PluginApi/Fedit.PluginApi.fsproj` changes only when the plugin API does.
2. Changelogs:
    - `CHANGELOG.md`: add a row to the Shipped table under the previous release's row: `| X.Y.Z — <theme> | <what changed, with versions>. Editor + plugin host bumped to X.Y.Z; plugin API unchanged at A.B.C. |`
    - `website/src/content/changelog.md`: a new top section `## vX.Y.Z — YYYY-MM-DD` with user-facing bullets.
3. `just check` (baseline rules from SKILL.md), commit `Release X.Y.Z: <summary>`, push to `main`.
4. Wait for the `ci` run on that commit to pass on all three OSes.
   Also run `gh workflow run aot-build.yml --ref main` and wait for it to pass. `release.yml` pins the same runner images, and this is the only signal before tagging that they still exist: `ci` uses `macos-latest`, and v1.10.3's first run failed because GitHub had retired `macos-14`.
5. `just release X.Y.Z`. It refuses a dirty tree or a branch other than `main`, then tags and pushes `vX.Y.Z`, which starts `release.yml`. When the tree is dirty only with another session's uncommitted work (SKILL.md step 7), check that `HEAD` equals `origin/main` and run the recipe's two commands yourself: `git tag -a vX.Y.Z -m "fedit vX.Y.Z" && git push origin vX.Y.Z`.
6. `gh run watch <release run id> --exit-status` (~25 min; Windows finishes last).
7. Verify:
    - `gh release view vX.Y.Z --json assets` lists 10 archives (`fedit-<triple>` NativeAOT and `fedit-r2r-<triple>`, `.tar.xz` or `.zip`), each with a `.sha256`.
    - The tap has the formula commit: `gh api 'repos/HelgeSverre/homebrew-tap/commits?path=Formula/fedit.rb&per_page=1' --jq '.[0].commit.message'` prints `fedit X.Y.Z`.
    - Download `fedit-aarch64-apple-darwin.tar.xz` and its `.sha256` into the scratchpad, check the checksum, extract, run `fedit --version`.
8. Set the release notes with `gh release edit vX.Y.Z --notes-file <file>`, in the v1.10.2 shape: one framing sentence, bullets, `Editor and plugin host versions are X.Y.Z. The plugin API remains A.B.C.`, then `**Full changelog:** https://github.com/HelgeSverre/fedit/compare/vPREV...vX.Y.Z`.
9. The website changelog goes live only through a manual `vercel --prod` from `website/`. Ask Helge whether to deploy.

Done when: the release is published with all 20 assets, the macOS checksum and `--version` check out, the formula is updated, and the notes are set.
