# Distribution, data folders and the launcher

This page describes the code that makes Siege Replay Lab run as an installed
app. Packaging, first-run asset downloads, updates and the release workflow are
later steps; this page records what the current checkout implements and what
has not been verified on a machine with a real Ubisoft/Steam install.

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
| First-run assets (later step) | `out/assets/` | `<data>\assets\` |

`SRL_DATA_DIR` overrides the writable root for tests or a portable setup, even
in a frozen build. The helpers live in `app_paths.py`.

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
  data directory and log file.
- `POST /api/app/replay-root {"path": "..."}` resolves the path, rejects
  non-directories with 400, rebinds the library (clearing caches tied to the
  old root), persists it to `config.json` and returns the new status.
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

## Known boundary: map auto-build

The aim import normally queues a background map build in a child process using
`sys.executable` build scripts. A frozen app has no Python source tree to run,
so `MapAutoBuilder` is disabled there and reports `unavailable` with a clear
reason; bundled `research/map3d` geometry is still read. Development behaviour
is unchanged. See [known issues](KNOWN_ISSUES.md#map-auto-build-is-unavailable-in-the-installed-app).
