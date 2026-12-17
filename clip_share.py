"""Save exported recap videos where Discord can take them in one step.

The browser cannot put a video file on the clipboard or open the Downloads
folder, but the local service runs as the user. It saves the clip to a fixed
folder, puts the file itself on the Windows clipboard (Ctrl+V in Discord then
attaches it), and opens Explorer with the file selected so it can be dragged.

The folder, file name and extension are chosen here: a request only names a
slug, which is sanitized, so a client can never pick a path.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Callable

# A 120 s reel at the 3 Mbps ceiling is about 45 MB; leave room for WebM.
MAX_CLIP_BYTES = 200 * 1024 * 1024
CLIP_EXTENSIONS = ("mp4", "webm")
NO_WINDOW_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class ClipError(ValueError):
    """A request named an unusable clip or extension."""


def clips_dir() -> Path:
    """``%USERPROFILE%\\Videos\\Siege Replay Lab`` (``~/Videos/...`` elsewhere)."""
    override = os.environ.get("SRL_CLIPS_DIR")
    if override:
        return Path(override)
    return Path.home() / "Videos" / "Siege Replay Lab"


def clip_stem(value: object) -> str:
    """Lowercase ``a-z0-9-`` slug of at most 80 characters, never empty."""
    text = value if isinstance(value, str) else ""
    stem = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:80].strip("-")
    return stem or "siege-clip"


def clip_extension(value: object) -> str:
    ext = value.lower().lstrip(".") if isinstance(value, str) else ""
    if ext not in CLIP_EXTENSIONS:
        raise ClipError("Clips must be MP4 or WebM.")
    return ext


def _copy_file_to_clipboard(path: Path) -> bool:
    """Put the file (not its bytes) on the Windows clipboard, as Explorer's Copy does."""
    if sys.platform != "win32":
        return False
    env = dict(os.environ, SRL_CLIP_PATH=str(path))
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-Command",
             "Set-Clipboard -LiteralPath $env:SRL_CLIP_PATH"],
            env=env, capture_output=True, timeout=15, creationflags=NO_WINDOW_FLAGS, check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return result.returncode == 0


def _reveal_in_explorer(path: Path) -> bool:
    """Open Explorer with the file selected. Explorer exits 1 even on success."""
    if sys.platform != "win32":
        return False
    try:
        # A command string goes to CreateProcess as is; explorer expects
        # /select,"<path>" with the quotes around the path only. The path is
        # built by this module, so it cannot contain a quote.
        subprocess.Popen(f'explorer.exe /select,"{path}"', creationflags=NO_WINDOW_FLAGS)
    except OSError:
        return False
    return True


class ClipShare:
    """Save, copy and reveal clips. The OS hooks are injectable for tests."""

    def __init__(self, folder: Path | None = None, *,
                 copy: Callable[[Path], bool] = _copy_file_to_clipboard,
                 reveal: Callable[[Path], bool] = _reveal_in_explorer):
        self._folder = folder
        self._copy = copy
        self._reveal = reveal

    @property
    def folder(self) -> Path:
        return self._folder if self._folder is not None else clips_dir()

    def _result(self, path: Path, *, copied: bool, revealed: bool) -> dict:
        return {"name": path.name, "path": str(path), "folder": str(path.parent),
                "bytes": path.stat().st_size, "copied": copied, "revealed": revealed}

    def save(self, data: bytes, stem: object, ext: object, *, reveal: bool = True) -> dict:
        extension = clip_extension(ext)
        if not data:
            raise ClipError("The clip is empty.")
        if len(data) > MAX_CLIP_BYTES:
            raise ClipError("The clip is too large.")
        base = clip_stem(stem)
        folder = self.folder
        folder.mkdir(parents=True, exist_ok=True)
        for index in range(1, 1000):
            path = folder / (f"{base}.{extension}" if index == 1 else f"{base}-{index}.{extension}")
            try:
                with open(path, "xb") as handle:
                    handle.write(data)
                break
            except FileExistsError:
                continue
        else:
            raise ClipError("Too many clips share this name.")
        copied = self._copy(path)
        revealed = self._reveal(path) if reveal else False
        return self._result(path, copied=copied, revealed=revealed)

    def _existing(self, name: object) -> Path:
        if not isinstance(name, str) or "." not in name:
            raise ClipError("Unknown clip.")
        stem, _, ext = name.rpartition(".")
        # Only a name this module could have produced is looked up.
        if clip_stem(stem) != stem or not re.fullmatch(r"[a-z0-9-]+", stem):
            raise ClipError("Unknown clip.")
        path = self.folder / f"{stem}.{clip_extension(ext)}"
        if not path.is_file():
            raise FileNotFoundError(path.name)
        return path

    def copy(self, name: object) -> dict:
        path = self._existing(name)
        return self._result(path, copied=self._copy(path), revealed=False)

    def reveal(self, name: object) -> dict:
        path = self._existing(name)
        return self._result(path, copied=False, revealed=self._reveal(path))
