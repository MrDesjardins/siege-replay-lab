# Distribution, data folders and the launcher

This page describes the code that makes Siege Replay Lab run as an installed
app: first-run asset downloads, in-app updates from GitHub Releases, the
PyInstaller bundle, the Inno Setup installer and the release workflow. See
[Install the Windows app](INSTALL.md) for the end-user steps and
[Releasing](RELEASING.md) for the maintainer steps. This page also records what
the current checkout implements and what has not been verified on a machine
with a real Ubisoft/Steam install.

## Data locations

Development (not frozen) keeps every existing default. An installed
(PyInstaller-frozen) build reads resources from the bundle and writes only to
user data.

| Purpose | Source checkout | Installed app |
| --- | --- | --- |
| Read-only resources (parser, UI, bundled maps) | repo root | PyInstaller bundle |
| Data root | `out/` | `%LOCALAPPDATA%\SiegeReplayLab` |
| Config | `out/config.json` | `%LOCALAPPDATA%\SiegeReplayLab\config.json` |
| Native cache, calibrations | `out/` | user data root |
| Aim store | `out/aim.sqlite` | `<data>\aim.sqlite` |
| Logs | stdout unless `--log-file` | `<data>\logs\server.log` |
| Map track cache / debug images | `out/map3d/` | `<data>\map3d\` |
| Bundled map geometry (read) | `research/map3d/` | bundle `research/map3d/` |
| Map geometry publishing (dev only) | `research/map3d/` | `<data>\map3d\` (builds disabled) |
| First-run Ubisoft assets (downloaded on request) | `out/assets/` | `<data>\assets\` |

`SRL_DATA_DIR` overrides the writable root for tests or a portable setup, even
in a frozen build. The helpers live in `app_paths.py`.

## First-run Ubisoft assets

Since 2026-12-12 the installer **bundles** the map sheets and operator icons
(see [the decision](DECISIONS.md#2026-12-12--bundle-ubisoft-map-sheets-and-operator-icons-in-the-installer)).
`scripts/build-release.ps1` fetches them with `asset_installer.py --fetch
build\assets` and the PyInstaller spec, which refuses to build without
`SRL_ASSETS_DIR`, ships them under `assets\` next to the app. The server
serves a downloaded copy first, then the bundled copy, then `ui/dist`, and the
asset status counts bundled files as installed, so an installed app starts
complete. The download described below remains for a source checkout and for
any file the bundle lacks; without artwork the app keeps working with the
explicit "not installed" fallbacks (floor-plan message and operator initials).

- **Source.** The same Ubisoft endpoints as the research scripts:
  `ubistatic-a.ubisoft.com` blueprint archives (27 maps) and
  `staticctf.ubisoft.com` operator PNGs advertised on the roster pages.
- **Size and files.** About 60 MB in total: roughly 53 MB of map sheets
  (1600x900 JPEGs) and 0.3 MB of operator icons. The expected map-sheet list is
  derived from `map3d.MAPS` (103 files); the expected operator list is the
  known 78-slug roster in `research/fetch_operator_icons.py`.
- **Where it is stored.** `<data>\assets\blueprints` and
  `<data>\assets\operators` (development: `out/assets/...`). Downloads go to a
  `.staging-*` directory inside the assets root and each completed file is moved
  into place with an atomic replace.
- **Missing artwork.** Open **Get map sheets and icons** above the workspace
  to see the installed counts and download option. Expanding the details
  makes no download request. **Not now** dismisses the offer locally.
  [Review 6](reviews/review-6.md) checked that the offer clears the stage.
- **Consent by click.** Nothing is downloaded until the UI sends
  `POST /api/app/assets/install`. The request needs the session token, starts
  one background thread (a second click is a no-op), and never blocks the
  server. `GET /api/app/assets` reports
  `state` (`missing`/`partial`/`downloading`/`ready`/`error`), per-kind
  `have`/`expected` counts, per-file progress, the last error and `lastRun`.
  `GET /api/app/status` includes the same summary under `assets`.
- **Failures.** Per-map and per-operator failures are recorded and the run
  continues. A run that leaves some files present reports `partial`; one that
  leaves none reports `error`. Both carry a readable message and can be retried.
- **Pillow, not ffmpeg.** `research/fetch_blueprints.py` now normalises sheets
  with Pillow (`scale=1600:900:flags=area` was a plain stretch; the Pillow code
  resizes to exactly 1600x900 with the BOX filter and JPEG quality 90). The
  scripts still work from the command line with their old defaults
  (`ui/public/blueprints`, `ui/public/operators`) and flags.
- **Limits and validation.** A blueprint archive is capped at 200 MB of
  uncompressed sheet data and 12 sheets per map; the per-sheet declared and
  actual sizes are still capped separately. Both fetchers set Pillow's
  `MAX_IMAGE_PIXELS` to 40,000,000 and turn `DecompressionBombWarning` into an
  error. Every output is opened with Pillow (`verify()`, then reopen and
  `load()`), including the already-1600x900 JPEG fast path; operator badges must
  be real PNGs no larger than 1024x1024. Archive members must be stored or
deflated; BZIP2/LZMA members are rejected because Python's readers for those
methods can allocate past the declared size before the caps apply. The pixel
limit is a process-wide Pillow setting and the warning filter is not
thread-isolated; the app runs one asset worker and has no other Pillow decode
path, so this is recorded rather than restructured. Both fetchers validate every redirect
  hop for HTTPS and an allowlisted Ubisoft host
  (`ubistatic-a.ubisoft.com`, `www.ubisoft.com`, `staticctf.ubisoft.com`)
  before following it, and the badge parser accepts only HTTPS
  `staticctf.ubisoft.com` images.
- **Serving.** `GET`/`HEAD` `/blueprints/<file>` and `/operators/<file>` are
  checked before the generic static handler. A strict filename pattern allows
  only `slug-N.jpg` / `slug.png`; the installed assets directory wins, then the
  compiled UI (`ui/dist`) is the development/existing-build fallback. Missing or
  invalid names are 404s, never the SPA shell.
- **Verification (2026-12-11).** Automated tests use a local fake zip/image and
  injected downloaders/installers: Pillow output is 1600x900 JPEG, `..` archive
  members and oversize members are rejected, the aggregate uncompressed cap and
  sheet-count cap fire, a decompression-bomb image is rejected, the fast path
  and PNG icons are re-verified with Pillow, redirect hops to other schemes,
  hosts, userinfo or explicit ports are rejected, installed assets win over
  `ui/dist`, and the installer transitions `missing -> downloading -> ready`,
  `partial` and `error`, is idempotent and requires the token. No live download
  of all 181 files was performed.

## Replay folder config and precedence

`config.json` stores `replay_root`. The server resolves the replay root in this
order:

1. `--root` on the command line
2. `R6_REPLAY_ROOT`
3. `replay_root` in `config.json`
4. automatic detection of the usual install folders

A configured folder that no longer exists is still reported (with
`replayRootOk: false`) instead of being silently replaced. The first-run screen
offers detected folders, a paste-a-path field and the server's validation error.
The same panel is reachable later from **Replay folder** in the header.

## Detected replay folders

Only existing directories are returned. Detection checks:

- Ubisoft launcher `games\Tom Clancy's Rainbow Six Siege X\MatchReplay` and the
  pre-X `Tom Clancy's Rainbow Six Siege` name under the default
  `Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games` path.
- The Ubisoft launcher install path from
  `HKLM\SOFTWARE\WOW6432Node\Ubisoft\Launcher` value `InstallDir`, then `games`
  under it.
- Steam install path from `HKCU\Software\Valve\Steam` value `SteamPath`, every
  library path in `steamapps\libraryfolders.vdf`, then
  `steamapps\common\<Siege folder>\MatchReplay`.

Registry reads are guarded so non-Windows hosts and tests work; tests inject
the registry reader and temporary library roots.

**Verified:** automated tests cover the path combinations, VDF parsing and
deduplication with injected roots. The manual local smoke let auto-detection
find the default
`C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay`
path on this machine (the folder existed; its replay contents were not opened).

**Unverified on this machine:** this checkout was not installed through
Ubisoft Connect or Steam, so the Ubisoft launcher `InstallDir` registry value
and a real Steam `SteamPath`/`libraryfolders.vdf` were not confirmed here. Treat
the registry-derived paths as best-effort until checked on a PC that has the
games installed.

## App API and session token

- `GET /api/app/status` returns the version, frozen state, replay root and its
  source (`cli`/`env`/`config`/`auto`), root/parser health, detected candidates,
  data directory, log file, the asset-state summary and `diagnosticsEnabled`.
- `GET /api/app/assets` returns the first-run asset state; see
  [First-run Ubisoft assets](#first-run-ubisoft-assets).
- `POST /api/app/assets/install` starts (or joins) the background asset
  download. It requires the session token and returns 202 with the state.
- `POST /api/app/replay-root {"path": "..."}` resolves the path, rejects
  non-directories with 400, rebinds the library (clearing caches tied to the
  old root), persists it to `config.json` and returns the new status.
- `GET /api/app/update` returns the current version, update `state`, the
  latest release (version, tag, name, publish time, trimmed notes and GitHub
  URL), download progress, the last error and the check time.
- `POST /api/app/update/check` (token-guarded) forces a check that bypasses the
  six-hour cache but is itself limited to once per minute.
- `POST /api/app/update/install` (token-guarded, no body needed) starts the
  download/verify/launch in one background thread and returns 202. It refuses
  with 409 unless a cached release is newer than the running version.
- `POST /api/app/shutdown` returns 200 and then stops `serve_forever` so the
  process exits 0.
- `GET /api/matches/decode-queue` reports the background Match Review decode
  queue and stays open for status polling. `POST /api/matches/decode-queue`
  with `{"all": true}` or `{"matches": ["<id>", ...]}` starts or retries work
  and requires the session token below.

Every request (API, JSON, HTML shell, static file and asset route) must use a
loopback `Host`: `127.0.0.1`, `localhost` or `[::1]`, on any port. That covers
the production same-origin server and a Vite dev proxy on another loopback
port; any other Host gets a `421` JSON `host_rejected` response and the
connection is closed before routing. The served `index.html` gets
`<meta name="srl-token" content="...">` injected at response time (the file on
disk is unchanged).

Every `POST /api/app/*` mutation, `POST /api/matches/decode-queue`, and the
on-request
[`POST /api/matches/{id}/diagnostics`](DECODE_DIAGNOSTICS.md#endpoint),
additionally requires a per-process token
generated with `secrets.token_urlsafe`, the exact `127.0.0.1:<port>` or
`localhost:<port>` Host, and, when an `Origin` is present, the exact loopback
origin for that port. Token-bearing HTML is sent with `Cache-Control: no-store`;
HTML responses carry `X-Frame-Options: DENY` and
`Content-Security-Policy: frame-ancestors 'none'`. CORS
(`Access-Control-Allow-Origin`) is emitted only for `/api` responses, never for
the HTML shell or static files. `/api/health` identifies the app with
`{"app": "siege-replay-lab"}` for the single-instance check. Other routes keep
their previous behaviour; in particular the decode-queue GET stays open for
status polling through the Vite proxy, while the Vite dev server serves no
injected token, so its guarded POSTs get 403 like the other app mutations.
`--no-diagnostics` turns the diagnostics route and
its panel off.

## Packaging and the installer

`scripts/build-release.ps1` is the only supported release build. After applying
`parser.patch` it runs `go test ./dissect` and stops on a failure. It builds the
parser, UI and bundle under the gitignored `build/` and writes the installer and
checksums to `dist/release/`. `version.py` is stamped from `-Version` only for
the build and is restored afterwards; `python scripts/stamp_version.py` is the
stamping helper and rejects anything that is not semver. The tag `v<semver>` is
the single version source.

**PyInstaller bundle.** `packaging/siege-replay-lab.spec` builds an onedir,
windowed (no console) `SiegeReplayLab.exe`. It bundles:

- `ui/dist` (the compiled UI, without `blueprints` or `operators`; the spec
  refuses to build if either directory is present),
- every `research/map3d/*.json`,
- `r6d.exe` in the PyInstaller data root (from `SRL_R6D_PATH`, built from the
  pinned r6-dissect commit plus `parser.patch`),
- `licenses/` (including the r6-dissect MIT license).

Hidden imports cover the lazily imported `map_autobuild`, the `research.native`
modules, the two asset fetch modules, `zstandard`/its backend and Pillow. The
bundle layout matches `app_paths.resource_dir()`: a PyInstaller 6 onedir build
puts data under `_internal` and sets `sys._MEIPASS` to that directory, so the
runtime reads `ui/dist`, `research/map3d`, `licenses` and `r6d.exe` from
`_internal` with no extra path mapping. `requirements-build.txt` pins
PyInstaller.

**Single-instance mutex and update handoff.** A frozen Windows build creates
the named mutex `SiegeReplayLabMutex` at startup
(`app_paths.acquire_instance_mutex()`, called from `server.main()`), keeps it
for the process lifetime. The installer replaces files once it is gone, so
`main()` first refuses new parsers and decode jobs and stops the running ones
([shutdown](research/DECODE_PERFORMANCE.md#shutdown)). The updater's shutdown path deliberately does not
close it early: `main()` releases it as its last step, after the server socket
and log are closed and just before the process exits (Windows also frees it at
exit), so a waiting installer proceeds only as the old process ends. It is a no-op in a source checkout and on
non-Windows hosts. Inno Setup deliberately does **not** use `AppMutex`: with
`/SUPPRESSMSGBOXES` the built-in "app is running" prompt defaults to cancel and
can abort a silent upgrade before the old app finishes exiting. Instead the
installer's `[Code]` checks `CheckForMutexes('SiegeReplayLabMutex')` in
`InitializeSetup`: a silent `/SRLRELAUNCH=1` update polls every 250 ms for up to
60 s and then continues (logging and aborting if the mutex never disappears),
while an interactive install shows a Retry/Cancel prompt. Any other silent
install, and a silent uninstall, also wait up to 60 s and then abort without a
dialog, because `/SUPPRESSMSGBOXES` cannot suppress script message boxes. An
interactive `InitializeUninstall` shows the Retry/Cancel prompt. `CloseApplications=yes` still lets Setup ask a
running app to close.

**Inno Setup.** `packaging/SiegeReplayLab.iss` installs per user under
`{localappdata}\Programs\SiegeReplayLab` (`PrivilegesRequired=lowest`) with a
fixed AppId so upgrades replace the same installation. It uses LZMA2,
`OutputBaseFilename=SiegeReplayLab-Setup-{#AppVersion}`, a Start menu entry, an
optional desktop shortcut, an uninstaller entry, and `[InstallDelete]` removes
the previous `{app}\_internal` tree so removed modules cannot linger.
`/DAppVersion`, `/DSourceDir` and `/DSetupIconFile` are passed by the build
script. Uninstall deliberately leaves `%LOCALAPPDATA%\SiegeReplayLab` (config,
Aim index, logs, assets, updates) in place; see
[Install](INSTALL.md#uninstall).

`[Run]` has two entries. An interactive install shows the **Launch Siege Replay
Lab** post-install checkbox (`nowait postinstall skipifsilent`). A silent update
that received `/SRLRELAUNCH=1` runs the app after install through the same
`nowait` entry, without `skipifsilent`, gated by a `[Code]` function that reads
`ExpandConstant('{param:SRLRELAUNCH|0}')`. The whole installer runs unelevated,
so the launched app is unelevated too.

## Launcher behaviour

`python server.py` still runs a source checkout; the same entry point is used by
the frozen executable.

- The replay root is no longer required at startup. The server starts with no
  root and/or a missing parser; match routes return a structured
  `replay_root_missing` (409) or `parser_missing` (503) error until they are
  fixed.
- `--no-browser` disables opening the browser. A source checkout defaults to not
  opening; a frozen build defaults to opening. `--open-browser` forces it in a
  checkout.
- `--log-file PATH` writes startup and unhandled errors there. A frozen build
  defaults to `<data>\logs\server.log`; when stdout/stderr are unavailable in a
  windowed build they are redirected to it.
- Without `--port`, the launcher tries 8765 and then 8766-8775. For each busy
  port it asks `127.0.0.1:<port>/api/health`: when that identifies as Siege
  Replay Lab it opens the existing app and exits 0; otherwise it tries the next
  port. If every port is busy (or an explicit `--port` is busy and not this
  app), it logs each bind error and exits nonzero. The installed app also shows
  a Windows error box for this and other startup failures, since it has no
  console. (Before 2026-12-11 a busy 8765 made the installed app exit with only
  a log line, so launching from the Start menu appeared to do nothing.) On Windows the listener
  binds with `SO_EXCLUSIVEADDRUSE` rather than `SO_REUSEADDR`; with
  `SO_REUSEADDR` a second process could listen on the same busy port, so the
  bind never failed and the check never ran (seen in the local silent-update
  test, where the relaunched app shared port 8765 with a dev server).
- The header shows the version (`version.py`, currently `0.0.0-dev`) and a
  **Quit** button. Quit confirms, calls the shutdown route, then replaces the
  page with “Siege Replay Lab has stopped. You can close this tab.” No tray
  icon is added.

## In-app updates from GitHub Releases

`updater.py` checks the public repository
`https://github.com/MrDesjardins/siege-replay-lab` (public GitHub API, generic
`SiegeReplayLab-Updater` user agent, no personal information). The server checks
once in a background thread shortly after startup, caches the result in memory
and in `<data>\update-check.json`, and does not check automatically again for
six hours. Offline or HTTP failures become a readable `error` state; they never
stop the app.

**Release contract.** Each release is tagged `v<semver>` and contains exactly:

- `SiegeReplayLab-Setup-<version>.exe` — the Inno Setup per-user installer,
  where `<version>` is the tag without the leading `v` (for example
  `v0.2.0` → `SiegeReplayLab-Setup-0.2.0.exe`).
- `SHA256SUMS.txt` — sha256sum lines of `<64 hex>  <filename>`.

The updater selects both assets by exact name. If either is missing the result
is a "no installable update" message with the missing name, not a broken
install. Drafts and prereleases are skipped; prerelease tags sort below the
matching release, and a `-dev` build (including `0.0.0-dev`) is not offered an
update unless `SRL_UPDATE_FORCE_CHECK=1`.

**Flow.** The UI shows a banner when a newer release is available. While the
startup check is still `idle` or `checking` the page polls
`/api/app/update` every two seconds, then stops once the state is final (a
manual **Check for updates** resumes the normal state update). Clicking
**Download and install** calls `POST /api/app/update/install`; the server
streams the installer into a fresh private staging directory under
`<data>\updates`, creating the `<name>.part` file exclusively (`x` mode), with a
500 MB cap and progress reported as bytes done/total. It then downloads
`SHA256SUMS.txt`, verifies the installer's SHA-256 against its exact line (hex
compared case-insensitively) and only then renames the file to its final name.
A mismatch deletes the file and reports an error; nothing launches. Immediately
before launch the final file is hashed again from disk, and a different digest
deletes it instead of running it. On success the app starts the installer
detached and asks the local server to shut down after about a second so the
HTTP response can leave first. The page then polls `/api/health` every two
seconds, reloads when the restarted app answers, and gives up after two minutes
with an instruction to reopen the app from the Start menu. A failed install
leaves the cached release in place, so **Retry** may start another attempt from
the `error` state when that cached version is still newer than the running one.

**Residual same-user risk.** The staging directory, final installer path and
application data all live in the same per-user profile. Another process running
as the same Windows user could modify either the staged file or the final file
between the download hash and the launch hash, or in the short interval after
the final re-hash and before Windows opens the file to start it, or replace the
app's files. The re-hash closes the simple check-then-launch gap, but it cannot
defend against a malicious same-user process; that needs a stronger OS boundary or code signing
plus publisher pinning.

**Installer CLI contract.** The app launches the downloaded installer with:

```
/SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /SRLRELAUNCH=1
```

The Inno script must treat `/SRLRELAUNCH=1` as a request to relaunch the app
after a silent install. The running server appends `/SRLPORT=<bound port>`.
Setup passes a valid port through as `--port` so the browser stays on the same
origin. Older clients that omit it get normal port selection. If another app
takes that port during installation, reopen from Start for normal selection.
`/api/health` and `/api/app/status` expose the same public `bootId`, generated
independently of the token. A new ID triggers reload even on a fast restart.

**Environment overrides (offline tests and development):**

- `SRL_UPDATE_FEED` — a local file path or URL returning the same JSON shape as
  the GitHub release endpoint. Asset `browser_download_url`s may then be
  `file://` paths. Only with this override may asset URLs be off GitHub's
  hosts.
- `SRL_UPDATE_FORCE_CHECK=1` — allow a `-dev` build to check for releases.
- `SRL_UPDATE_ALLOW_DEV_INSTALL=1` — allow a development build to run the
  download/verify/launch path (tests normally inject the launcher instead).
- `SRL_UPDATE_DRY_RUN=1` — the launcher logs the exact command instead of
  starting the installer; used by the offline end-to-end smoke. The server
  still performs the download, checksum and shutdown path.

Without `SRL_UPDATE_FEED`, each `browser_download_url` must equal exactly
`https://github.com/MrDesjardins/siege-replay-lab/releases/download/<tag>/<asset-name>`,
where `<tag>` is the release's own `v<semver>` tag and the asset name is the
exact installer or `SHA256SUMS.txt` name. A valid GitHub URL for another
tag or repository is rejected. Redirects are validated hop by hop before they
are followed: HTTPS only, an allowlisted host, no userinfo and no explicit port,
with a five-redirect cap. Cached `update-check.json` metadata is re-validated on
load with the same rules and discarded (forcing a fresh check) if it fails.
The checksum parser accepts only the standard `<hex>  <name>` and
`<hex> *<name>` forms and rejects a file that lists the exact asset name more
than once. The client never supplies a URL, path or file name to either update
endpoint.

**Security boundary.** `SHA256SUMS.txt` from the same release detects a
truncated or corrupted download, but not a compromised GitHub account or a
malicious release: an attacker who can publish the installer can publish a
matching checksum. Code-signing the installer (and pinning the publisher) is the
next step.

## Known boundary: map auto-build

The aim import normally queues a background map build in a child process using
`sys.executable` build scripts. A frozen app has no Python source tree to run,
so `MapAutoBuilder` is disabled there and reports `unavailable` with a clear
reason; bundled `research/map3d` geometry is still read. Development behaviour
is unchanged. See [known issues](KNOWN_ISSUES.md#map-auto-build-is-unavailable-in-the-installed-app).
