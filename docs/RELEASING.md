# Releasing Siege Replay Lab

Releases are built and published by GitHub Actions. The Git tag is the single
source of the version: do not edit `version.py` by hand.

## Publish a release

1. Confirm the tree is clean and tests pass locally (see the checklist below).
2. Decide the version, for example `0.2.0` (or `0.2.0-rc.1` for a
   prerelease). Build metadata such as `+ci` is rejected: GitHub URL-encodes
   `+` in asset URLs and the in-app updater only accepts
   `v<major>.<minor>.<patch>[-prerelease]` tags.
3. Push the tag:

   ```powershell
   git tag v0.2.0
   git push origin v0.2.0
   ```

That is the whole process. The [release workflow](../.github/workflows/release.yml)
runs on the tag as two jobs:

**`build`** (`permissions: contents: read`, with `persist-credentials: false`):

1. checks out the tagged commit and sets up Python 3.12, Node 22 and Go;
2. runs `python -m unittest -v` and `npm test` in `ui`;
3. installs Inno Setup if `ISCC.exe` is not already present, adding the found
   directory to `GITHUB_PATH` (a candidate path is not automatically a command);
4. validates the semver first, then runs
   `scripts/build-release.ps1 -Version <tag without v>`, which builds `r6d.exe`
   from the pinned r6-dissect commit and `parser.patch` (stopping if
   `go test ./dissect` fails), builds the UI, stamps
   `version.py`, runs PyInstaller, runs Inno Setup, and writes
   `SHA256SUMS.txt`;
5. checks that the stamped version and installer name match the tag;
6. uploads `SiegeReplayLab-Setup-<version>.exe` and `SHA256SUMS.txt` as a build
   artifact.

**`publish`** (only on a tag push, `needs: build`,
`permissions: contents: write`):

7. downloads the artifact and runs `gh release create` with
   `--repo "$env:REPOSITORY"`, attaching the two files. It does not check out or
   execute repository code.

GitHub context values (`github.ref_name`, `inputs.version`, `github.repository`
and the token) are passed to the PowerShell scripts through `env:` and read as
`$env:...`, never interpolated into the script text. Tags containing a `-` (for
example `v0.2.0-rc.1`) are published as prereleases. Drafts and prereleases are
skipped by the in-app updater.

The workflow can also be started manually with **Run workflow** and a version
input. A manual run executes the `build` job and uploads its artifact but the
`publish` job is skipped, which is useful for a dry run.

The installer asset name must stay exactly
`SiegeReplayLab-Setup-<version>.exe` (no leading `v`) and `SHA256SUMS.txt` must
stay in `<hex>  <filename>` format; the updater selects both by exact name.

## Build locally

Local builds need Python 3.10 or newer (the release workflow uses 3.12; 3.10 gets older `zstandard` and Pillow pins and has not built the installer), Node.js and npm, Git, Go 1.23+ (unless you pass
`-UseExistingParser`) and Inno Setup 6 (`ISCC.exe` on `PATH` or in the default
Program Files / LocalAppData location).

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version 0.2.0
```

This writes only under the gitignored `build/` and `dist/release/` directories
and restores `version.py` afterwards. To reuse an already built parser without
Go:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version 0.2.0-local.1 -UseExistingParser -R6dSource C:\path\to\r6d.exe
```

Outputs:

- `dist/release/SiegeReplayLab-Setup-<version>.exe`
- `dist/release/SHA256SUMS.txt`
- `build/pyinstaller/dist/SiegeReplayLab/` (the unpacked bundle)

## Test an update before tagging

The updater accepts local feeds for offline tests. Create a JSON file with the
same shape as the GitHub release endpoint (or serve it), where the asset
`browser_download_url` points at a local installer or a `file://` path, then
start the app with:

```powershell
$env:SRL_UPDATE_FEED = "C:\path\to\release-feed.json"
$env:SRL_UPDATE_FORCE_CHECK = "1"
$env:SRL_UPDATE_ALLOW_DEV_INSTALL = "1"
python server.py --no-browser --port 8798
```

Use `SRL_UPDATE_DRY_RUN=1` to log the installer command without launching it.
A full manual check installs the current release, publishes a newer test build,
and lets the banner download, verify and restart the app. The automated
`test_updater.py` suite covers the download, checksum and launch boundaries.

## Checklist before tagging

- [ ] `python -m unittest discover` passes.
- [ ] `npm.cmd --prefix ui test` passes.
- [ ] `npm.cmd --prefix ui run build` passes.
- [ ] `docs/STATUS.md` and [known issues](KNOWN_ISSUES.md) say what was and was
      not verified for this version.
- [ ] No Ubisoft artwork is committed under `ui/public/blueprints` or
      `ui/public/operators` (it is gitignored and stripped from the bundle).
- [ ] `version.py` still says `0.0.0-dev`; the workflow stamps it.
- [ ] The tag is `v<semver>` and matches the intended release version.
- [ ] The change has been merged to the default branch, since the workflow
      builds the tagged commit.
