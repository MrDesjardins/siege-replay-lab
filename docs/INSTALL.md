# Install Siege Replay Lab

Siege Replay Lab is a Windows app that opens saved Rainbow Six Siege X replays
in your browser and keeps everything on your own PC.

## 1. Download the installer

Open the [latest release](https://github.com/MrDesjardins/siege-replay-lab/releases/latest)
and download **`SiegeReplayLab-Setup-<version>.exe`** (for example
`SiegeReplayLab-Setup-0.2.0.exe`). The release also lists `SHA256SUMS.txt`,
which you only need if you want to verify the download yourself.

The app is for 64-bit Windows 10 and 11. It installs for your Windows account
only, so it does not need an administrator password.

## 2. Run it past SmartScreen

The installer is not code-signed yet, so Windows may show a blue
**Windows protected your PC** box the first time you run it.

1. Click **More info**.
2. Click **Run anyway**.

If your antivirus flags the file, that is a false positive from an unsigned,
newly published executable. You can check the download against
`SHA256SUMS.txt` from the same release before running it, or wait for a later
signed release.

## 3. First launch

Double-click **Siege Replay Lab** from the Start menu (or the desktop shortcut
if you asked for one). The app runs in the background and opens its page in your
default browser at `http://127.0.0.1:8765`.

- **Replay folder.** The app looks for the usual Ubisoft Connect and Steam
  replay folders. If it finds one, it is used. If not, the first screen lets you
  pick a detected folder or paste the path to your `MatchReplay` folder. You can
  change it later with **Replay folder** in the header.
- **Map artwork.** Official map sheets and operator icons are included in the
  installer, so there is nothing to download. (Builds before 0.2.4 offered a
  **Download (~60 MB from Ubisoft)** notice instead.)

To try the app without a replay library, use the synthetic Aim fixture
described in the [Aim walkthrough](AIM_REVIEW.md#how-to-test).

## 4. Updates

When a newer release exists, a banner appears in the app. Click **Download and
install**; the app downloads the installer, checks its SHA-256 against the
release, closes itself and installs the new version. The browser tab reloads
when the restarted app answers. If it does not come back within a couple of
minutes, reopen **Siege Replay Lab** from the Start menu.

You can check immediately with **Check for updates** rather than waiting for
the automatic check (it runs at most once every six hours).

If the update fails, choose **Retry** or **Get installer** for the latest
release. Run the new installer under the same Windows account. There is no
need to uninstall first. The page checks for a new service version even if
the entire restart happens between checks. Interrupted reads retry twice;
actions such as installing an update are never automatically resubmitted.
If the service is temporarily unavailable at startup, the page keeps checking
for update status with up to 30 seconds between attempts.

The Circus Maximus badge opens a short introduction to the Siege group.
The Discord link opens the server for existing members. The icon is bundled
locally, so displaying the header does not contact Discord.

## 5. Quit

Use **Quit** in the header and confirm. Closing the browser tab alone does not
stop the app; the local service keeps running until you quit it. Starting the
app again while it is already running just reopens the existing page.

## Where your data lives

Everything writable is under `%LOCALAPPDATA%\SiegeReplayLab`:

| Path | Contents |
| --- | --- |
| `config.json` | Chosen replay folder and other settings |
| `aim.sqlite` | Local Aim index |
| `logs\server.log` | Startup and error log |
| `assets\` | Optional downloaded map sheets and operator icons |
| `updates\` | Downloaded installers |
| `map3d\` | Generated map geometry and caches |

Saved replays are read from your game folder and are never modified.

## Uninstall

Open **Settings → Apps → Installed apps**, find **Siege Replay Lab**, and
choose **Uninstall**. Windows also shows it under **Add or remove programs**.
The uninstaller removes the program files but deliberately keeps your data in
`%LOCALAPPDATA%\SiegeReplayLab`, so a reinstall keeps your settings and Aim
index. Delete that folder yourself if you want a clean slate.

## Troubleshooting

- **The page does not open.** Start the app from the Start menu. It normally
  uses `http://127.0.0.1:8765`; if another program already uses that port, it
  picks the next free one (up to `8775`) and opens that address instead. If none
  is free, a "could not start" message names the ports and the log file. A
  second copy of the app opens the page of the first copy instead of starting a
  new one.
- **Something failed.** Read `%LOCALAPPDATA%\SiegeReplayLab\logs\server.log`.
  The log records startup, replay-folder resolution, parser problems and
  unhandled errors.
- **Replay folder not found.** In the header, choose **Replay folder** and
  paste the `MatchReplay` folder from your install. For Ubisoft Connect this is
  usually under `Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games`;
  for Steam it is under `steamapps\common\<game>\MatchReplay`.
- **Matches show as undecoded.** The app needs its bundled parser and readable
  saved rounds. Finish a match, then use **Decode all maps** in **Match Review** (or choose specific files in the **Advanced picker**).
- **The map looks empty.** Download the optional map artwork, then reopen the
  match.

Still stuck? Open an issue at
<https://github.com/MrDesjardins/siege-replay-lab/issues> and include the log
file.
