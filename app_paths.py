"""Filesystem locations for running Siege Replay Lab as a source checkout or
an installed (PyInstaller-frozen) app.

Development keeps every existing default: the parser, UI and bundled map
geometry sit next to the source files, and caches stay in ``out/``.  In a
frozen build the read-only resources come from the bundle directory while all
writes go under ``%LOCALAPPDATA%\\SiegeReplayLab`` (or ``SRL_DATA_DIR`` when a
test or portable setup overrides it).
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Callable, Mapping, Sequence

_APP_DIR_NAME = "SiegeReplayLab"
# Name shared with the Inno Setup script's AppMutex so the installer can detect
# a running app.  Only created by frozen Windows builds.
INSTANCE_MUTEX_NAME = "SiegeReplayLabMutex"
_SIEGE_FOLDERS = (
    "Tom Clancy's Rainbow Six Siege X",
    "Tom Clancy's Rainbow Six Siege",
)
_UBISOFT_LAUNCHER_KEY = r"HKLM\SOFTWARE\WOW6432Node\Ubisoft\Launcher"
_STEAM_KEY = r"HKCU\Software\Valve\Steam"

RegistryReader = Callable[[str, str], str | None]


def is_frozen() -> bool:
    """True when running from a frozen (installed) executable."""
    return bool(getattr(sys, "frozen", False))


def acquire_instance_mutex(name: str = INSTANCE_MUTEX_NAME):
    """Create the single-instance mutex for frozen Windows builds.

    Returns the ``ctypes`` handle (kept for the process lifetime by the caller)
    or ``None``.  It is a no-op in a source checkout, on non-Windows hosts and
    when the Win32 call is unavailable, so tests and development never depend
    on it.  The mutex name matches Inno Setup's ``AppMutex``.
    """
    if os.name != "nt" or not is_frozen():
        return None
    try:
        import ctypes
        from ctypes import wintypes
    except Exception:  # noqa: BLE001 - missing ctypes just means no mutex
        return None
    try:
        kernel32 = ctypes.windll.kernel32
        kernel32.CreateMutexW.restype = wintypes.HANDLE
        kernel32.CreateMutexW.argtypes = [
            wintypes.LPVOID,
            wintypes.BOOL,
            wintypes.LPCWSTR,
        ]
        handle = kernel32.CreateMutexW(None, False, name)
    except Exception:  # noqa: BLE001 - a mutex is best-effort
        return None
    return handle or None


def release_instance_mutex(handle) -> None:
    """Close a handle from :func:`acquire_instance_mutex` (best effort)."""
    if not handle:
        return
    try:
        import ctypes

        ctypes.windll.kernel32.CloseHandle(handle)
    except Exception:  # noqa: BLE001 - process exit releases it anyway
        pass


def resource_dir() -> Path:
    """Read-only bundle/source directory for the parser, UI and map assets."""
    if is_frozen():
        bundle = getattr(sys, "_MEIPASS", None)
        if bundle:
            return Path(bundle).resolve()
        executable = getattr(sys, "executable", None)
        if executable:
            return Path(executable).resolve().parent
    return Path(__file__).resolve().parent


def user_data_dir() -> Path:
    """Writable data root (``SRL_DATA_DIR`` wins, for tests/portable runs)."""
    override = os.environ.get("SRL_DATA_DIR")
    if override:
        return Path(override).expanduser()
    if is_frozen():
        local = os.environ.get("LOCALAPPDATA")
        if not local:
            local = str(Path.home() / "AppData" / "Local")
        return Path(local) / _APP_DIR_NAME
    return resource_dir() / "out"


# Derived helpers ---------------------------------------------------------

def cache_dir() -> Path:
    return user_data_dir()


def aim_db_path() -> Path:
    return cache_dir() / "aim.sqlite"


def config_path() -> Path:
    return user_data_dir() / "config.json"


def logs_dir() -> Path:
    return user_data_dir() / "logs"


def log_file() -> Path:
    return logs_dir() / "server.log"


def assets_dir() -> Path:
    """Destination for downloaded Ubisoft map sheets and operator icons."""
    return user_data_dir() / "assets"


def bundled_assets_dir() -> Path:
    """Map sheets and operator icons shipped inside the installed app (read-only)."""
    return resource_dir() / "assets"


def dev_public_assets_dir() -> Path:
    """Source-checkout ``ui/public`` artwork, if a developer keeps it there.

    Vite copies this directory into ``ui/dist`` at build time. The server also
    serves it last in development so a source checkout with the gitignored
    artwork present does not prompt for a download it already has.
    """
    return resource_dir() / "ui" / "public"


def parser_path() -> Path:
    return resource_dir() / "r6d.exe"


def ui_dir() -> Path:
    return resource_dir() / "ui" / "dist"


def bundled_map3d_dir() -> Path:
    """Bundled map geometry shipped with the app (read-only when frozen)."""
    return resource_dir() / "research" / "map3d"


def writable_map3d_dir() -> Path:
    """Where map geometry may be published.  Dev keeps ``research/map3d``."""
    if is_frozen():
        return user_data_dir() / "map3d"
    return resource_dir() / "research" / "map3d"


def track_cache_dir() -> Path:
    if is_frozen():
        return user_data_dir() / "map3d" / "tracks"
    return resource_dir() / "out" / "map3d" / "tracks"


def map3d_debug_dir() -> Path:
    if is_frozen():
        return user_data_dir() / "map3d"
    return resource_dir() / "out" / "map3d"


# Config ------------------------------------------------------------------

def load_config(path: os.PathLike[str] | str | None = None) -> dict:
    target = Path(path) if path is not None else config_path()
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def save_config(config: Mapping, path: os.PathLike[str] | str | None = None) -> None:
    target = Path(path) if path is not None else config_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(dict(config), ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, target)


# Replay folder detection -------------------------------------------------

def registry_value(key_path: str, value_name: str) -> str | None:
    """Read a Windows registry string value, or ``None`` off Windows/on error."""
    if os.name != "nt":
        return None
    try:
        import winreg
    except ImportError:  # pragma: no cover - only relevant on non-Windows
        return None
    hives = {
        "HKCU": winreg.HKEY_CURRENT_USER,
        "HKLM": winreg.HKEY_LOCAL_MACHINE,
    }
    parts = key_path.split("\\")
    hive = hives.get(parts[0].upper())
    if hive is None:
        return None
    try:
        with winreg.OpenKey(hive, "\\".join(parts[1:])) as key:
            value, _ = winreg.QueryValueEx(key, value_name)
    except OSError:
        return None
    return str(value) if value not in (None, "") else None


def _read_registry(reader: RegistryReader, key: str, value: str) -> str | None:
    try:
        return reader(key, value)
    except Exception:  # noqa: BLE001 - a broken injected reader just means no path
        return None


def parse_library_folders(path: os.PathLike[str] | str) -> list[Path]:
    """Steam library roots listed in ``steamapps/libraryfolders.vdf``."""
    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    folders: list[Path] = []
    for match in re.finditer(r'"path"\s+"([^"]*)"', text, re.IGNORECASE):
        value = match.group(1).replace("\\\\", "\\")
        if value.strip():
            folders.append(Path(value))
    return folders


def _steam_libraries(registry: RegistryReader) -> list[Path]:
    steam = _read_registry(registry, _STEAM_KEY, "SteamPath")
    if not steam:
        return []
    root = Path(steam)
    libraries = [root]
    for folder in parse_library_folders(root / "steamapps" / "libraryfolders.vdf"):
        if folder not in libraries:
            libraries.append(folder)
    return libraries


def detect_replay_roots(
    *,
    registry: RegistryReader | None = None,
    ubisoft_bases: Sequence[os.PathLike[str] | str] | None = None,
    steam_libraries: Sequence[os.PathLike[str] | str] | None = None,
    environ: Mapping[str, str] | None = None,
) -> list[Path]:
    """Existing ``MatchReplay`` folders found in the usual install locations.

    ``registry``, ``ubisoft_bases`` and ``steam_libraries`` are injectable so
    tests never depend on the host machine.  Only existing directories are
    returned, de-duplicated case-insensitively.
    """
    reader = registry or registry_value
    env = os.environ if environ is None else environ

    if ubisoft_bases is None:
        bases: list[Path] = []
        program_files = (
            env.get("ProgramFiles(x86)")
            or env.get("ProgramFiles")
            or r"C:\Program Files (x86)"
        )
        bases.append(Path(program_files) / "Ubisoft" / "Ubisoft Game Launcher" / "games")
        install = _read_registry(reader, _UBISOFT_LAUNCHER_KEY, "InstallDir")
        if install:
            bases.append(Path(install) / "games")
        ubisoft_bases = bases
    if steam_libraries is None:
        steam_libraries = _steam_libraries(reader)

    candidates: list[Path] = []
    for base in ubisoft_bases:
        for game in _SIEGE_FOLDERS:
            candidates.append(Path(base) / game / "MatchReplay")
    for library in steam_libraries:
        for game in _SIEGE_FOLDERS:
            candidates.append(Path(library) / "steamapps" / "common" / game / "MatchReplay")

    found: list[Path] = []
    seen: set[str] = set()
    for candidate in candidates:
        try:
            key = os.path.normcase(os.path.realpath(os.fspath(candidate)))
        except OSError:
            continue
        if key in seen:
            continue
        seen.add(key)
        try:
            if candidate.is_dir():
                found.append(candidate)
        except OSError:
            continue
    return found


def resolve_replay_root(
    explicit: os.PathLike[str] | str | None = None,
    *,
    environ: Mapping[str, str] | None = None,
    config: Mapping | None = None,
    candidates: Sequence[os.PathLike[str] | str] | None = None,
) -> tuple[Path | None, str | None]:
    """Apply the precedence ``--root`` > env > config.json > auto-detection."""
    if explicit is not None:
        return Path(explicit), "cli"
    env = os.environ if environ is None else environ
    configured = env.get("R6_REPLAY_ROOT")
    if configured and configured.strip():
        return Path(configured), "env"
    cfg = load_config() if config is None else config
    value = cfg.get("replay_root") if isinstance(cfg, Mapping) else None
    if isinstance(value, str) and value.strip():
        return Path(value), "config"
    found = list(candidates) if candidates is not None else detect_replay_roots()
    if found:
        return Path(found[0]), "auto"
    return None, None
