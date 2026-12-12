# Distribution, data folders and the launcher

This page describes the code that makes Siege Replay Lab run as an installed
app. First-run asset downloads and in-app updates from GitHub Releases are
implemented (below); the PyInstaller bundle, Inno installer and release workflow
are later steps. This page also records what the current checkout implements
and what has not been verified on a machine with a real Ubisoft/Steam install.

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

The public GitHub release cannot redistribute Ubisoft's blueprint sheets or
operator badges. A source checkout and an installed build therefore start with
no artwork; the app keeps working with the explicit "not installed" fallbacks
(floor-plan message and operator initials).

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
- **Serving.** `GET`/`HEAD` `/blueprints/<file>` and `/operators/<file>` are
  checked before the generic static handler. A strict filename pattern allows
  only `slug-N.jpg` / `slug.png`; the installed assets directory wins, then the
  compiled UI (`ui/dist`) is the development/existing-build fallback. Missing or
  invalid names are 404s, never the SPA shell.
- **Verification (2026-12-11).** Automated tests use a local fake zip/image and
  injected downloaders/installers: Pillow output is 1600x900 JPEG, `..` archive
  members and oversize members are rejected, installed assets win over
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
  data directory, log file and the asset-state summary.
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

Every `POST /api/app/*` mutation requires a per-process token generated with
`secrets.token_urlsafe`. The served `index.html` gets
`<meta name="srl-token" content="...">` injected at response time (the file on
disk is unchanged). Requests must send `X-SRL-Token`, use `127.0.0.1:<port>` or
`localhost:<port>` as `Host`, and, when an `Origin` is present, use the exact
loopback origin for that port. `/api/health` identifies the app with
`{"app": "siege-replay-lab"}` for the single-instance check. Existing routes
keep their previous behaviour.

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
- If the port is already in use, the launcher asks `127.0.0.1:<port>/api/health`.
  When it identifies as Siege Replay Lab it opens the existing app and exits 0;
  otherwise it logs the bind error and exits nonzero.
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

**Release contract (step 4 must match).** Each release is tagged `v<semver>`
and contains exactly:

- `SiegeReplayLab-Setup-<version>.exe` — the Inno Setup per-user installer,
  where `<version>` is the tag without the leading `v` (for example
  `v0.2.0` → `SiegeReplayLab-Setup-0.2.0.exe`).
- `SHA256SUMS.txt` — sha256sum lines of `<64 hex>  <filename>`.

The updater selects both assets by exact name. If either is missing the result
is a "no installable update" message with the missing name, not a broken
install. Drafts and prereleases are skipped; prerelease tags sort below the
matching release, and a `-dev` build (including `0.0.0-dev`) is not offered an
update unless `SRL_UPDATE_FORCE_CHECK=1`.

**Flow.** The UI shows a banner when a newer release is available. Clicking
**Download and install** calls `POST /api/app/update/install`; the server
streams the installer to `<data>\updates\<name>.part` (500 MB cap, progress
reported as bytes done/total), downloads `SHA256SUMS.txt`, verifies the
installer's SHA-256 against its exact line (hex compared case-insensitively)
and only then renames the file to its final name. A mismatch deletes the file
and reports an error; nothing launches. On success the app starts the installer
detached and asks the local server to shut down after about a second so the
HTTP response can leave first. The page then polls `/api/health` every two
seconds, reloads when the restarted app answers, and gives up after two minutes
with an instruction to reopen the app from the Start menu.

**Installer CLI contract.** The app launches the downloaded installer with:

```
/SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /SRLRELAUNCH=1
```

The Inno script must treat `/SRLRELAUNCH=1` as a request to relaunch the app
after a silent install. The other flags are standard Inno Setup silent-install
switches.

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

Without `SRL_UPDATE_FEED`, download URLs must be HTTPS on `github.com`,
`objects.githubusercontent.com` or `release-assets.githubusercontent.com`;
redirects are followed and the final host is checked again. The client never
supplies a URL, path or file name to either update endpoint.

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
