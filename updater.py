"""Check GitHub Releases for a newer installer, download and verify it.

The client never supplies a URL, path or file name. The server asks the GitHub
Releases API (or an ``SRL_UPDATE_FEED`` override for offline tests) for the
latest release, picks the installer by its exact expected name, verifies it
against ``SHA256SUMS.txt`` from the same release, then launches it detached and
asks the local server to shut down.

Downloads are checked against an allowlist of GitHub asset hosts. A checksum
from the same release catches corruption or a truncated download, but it cannot
prove that a compromised GitHub account did not publish a matching bad file;
code signing would be the next step (see docs/DISTRIBUTION.md).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Mapping
from urllib.parse import urlsplit

import app_paths

REPO = "MrDesjardins/siege-replay-lab"
RELEASES_URL = f"https://api.github.com/repos/{REPO}/releases/latest"
INSTALLER_PREFIX = "SiegeReplayLab-Setup-"
CHECKSUMS_NAME = "SHA256SUMS.txt"
USER_AGENT = "SiegeReplayLab-Updater"
ACCEPT = "application/vnd.github+json"
ALLOWED_ASSET_HOSTS = frozenset({
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
})
INSTALLER_ARGS = ["/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS", "/SRLRELAUNCH=1"]
NOTES_LIMIT = 4096
REQUEST_TIMEOUT_SECONDS = 5
CHECK_INTERVAL_SECONDS = 6 * 60 * 60
MANUAL_CHECK_INTERVAL_SECONDS = 60
DEFAULT_MAX_INSTALLER_BYTES = 500 * 1024 * 1024
CHECKSUMS_MAX_BYTES = 1024 * 1024
RELEASE_JSON_MAX_BYTES = 1024 * 1024
STRICT_REDIRECT_LIMIT = 5
_RELEASE_DOWNLOAD_PREFIX = f"https://github.com/{REPO}/releases/download/"

_VERSION_RE = re.compile(
    r"^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$"
)
# Only the standard sha256sum forms: "<hex>  <name>" or "<hex> *<name>".
_CHECKSUM_RE = re.compile(r"^([0-9a-fA-F]{64}) (?: |\*)(\S+)$")


class UpdateError(Exception):
    """A readable, expected update failure (no traceback for the client)."""


# ---------------------------------------------------------------------------
# Version comparison


def parse_version(text: str | None) -> tuple[int, int, int, int, tuple] | None:
    """Parse ``v0.2.0`` / ``0.2.0-rc.1`` into a sortable key, else ``None``.

    The fourth item is 1 for a final release and 0 for a prerelease, so a
    release sorts above its own prereleases. Prerelease identifiers follow
    semver: numeric identifiers compare numerically and sort below
    alphanumeric ones, and a shorter list sorts below a longer one.
    """
    if not isinstance(text, str):
        return None
    match = _VERSION_RE.match(text.strip())
    if not match:
        return None
    major, minor, patch = (int(part) for part in match.group(1, 2, 3))
    prerelease_raw = match.group(4)
    if prerelease_raw is None:
        return (major, minor, patch, 1, ())
    identifiers = []
    for part in prerelease_raw.split("."):
        if not part:
            return None
        if part.isdigit():
            identifiers.append((0, int(part), ""))
        else:
            identifiers.append((1, 0, part))
    return (major, minor, patch, 0, tuple(identifiers))


def is_newer(candidate: str | None, current: str | None) -> bool:
    """True when *candidate* is a valid version strictly above *current*."""
    candidate_key = parse_version(candidate)
    current_key = parse_version(current)
    if candidate_key is None or current_key is None:
        return False
    return candidate_key > current_key


def is_dev_build(version: str | None) -> bool:
    """A ``-dev`` build (including the placeholder ``0.0.0-dev``)."""
    return isinstance(version, str) and version.strip().lower().endswith("-dev")


def installer_name_for_tag(tag: str) -> str:
    """The exact installer asset name for a ``v<semver>`` tag."""
    cleaned = tag.strip()
    if cleaned.lower().startswith("v"):
        cleaned = cleaned[1:]
    return f"{INSTALLER_PREFIX}{cleaned}.exe"


# ---------------------------------------------------------------------------
# URL checks


def validate_download_url(url: str, *, allow_override: bool = False) -> str:
    """Return *url* when it may be downloaded, else raise :class:`UpdateError`.

    Without an ``SRL_UPDATE_FEED`` override only HTTPS URLs on GitHub's asset
    hosts are accepted, with no userinfo and no explicit port. With an
    override, ``file://`` and other hosts are allowed for offline tests, but
    only ``http(s)``/``file`` schemes.
    """
    try:
        parts = urlsplit(url)
    except ValueError as exc:
        raise UpdateError(f"Not a valid download URL: {url}") from exc
    scheme = (parts.scheme or "").lower()
    if allow_override:
        if scheme not in ("https", "http", "file"):
            raise UpdateError(f"Unsupported update download URL scheme: {scheme or 'none'}")
        return url
    if scheme != "https":
        raise UpdateError("Update downloads must use HTTPS.")
    if "@" in parts.netloc or parts.username is not None or parts.password is not None:
        raise UpdateError("Update download URLs may not contain user information.")
    try:
        port = parts.port
    except ValueError as exc:
        raise UpdateError("Update download URLs may not specify an explicit port.") from exc
    if port is not None or parts.netloc.endswith(":"):
        raise UpdateError("Update download URLs may not specify an explicit port.")
    host = (parts.hostname or "").lower()
    if host not in ALLOWED_ASSET_HOSTS:
        raise UpdateError(f"Refusing an update download from an untrusted host: {host or 'none'}")
    return url


def validate_asset_url(url: str, *, tag: str, name: str) -> str:
    """Require a GitHub release asset URL bound to *tag* and *name*."""
    validate_download_url(url)
    expected = f"{_RELEASE_DOWNLOAD_PREFIX}{tag}/{name}"
    if url != expected:
        raise UpdateError(
            f"Refusing an update asset URL that is not this release's {name}."
        )
    return url


class _StrictRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Validate every redirect hop before urllib follows it."""

    def __init__(self, *, allow_override: bool = False) -> None:
        super().__init__()
        self.allow_override = allow_override
        self.hops = 0

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.hops += 1
        if self.hops > STRICT_REDIRECT_LIMIT:
            raise UpdateError("The update download redirected too many times.")
        validate_download_url(newurl, allow_override=self.allow_override)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _env_flag(environ: Mapping[str, str], name: str) -> bool:
    value = environ.get(name)
    if value is None:
        return False
    return value.strip().lower() in ("1", "true", "yes", "on")


def _feed_url(raw: str) -> str:
    if "://" in raw:
        return raw
    return Path(raw).expanduser().resolve().as_uri()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _checksum_for(name: str, text: str) -> str | None:
    """The checksum for *name*, rejecting an ambiguous duplicate listing."""
    matches = [
        match.group(1).lower()
        for match in (_CHECKSUM_RE.match(line) for line in text.splitlines())
        if match is not None and match.group(2) == name
    ]
    if len(matches) > 1:
        raise UpdateError(
            f"{CHECKSUMS_NAME} lists {name} more than once; refusing the ambiguous checksum."
        )
    return matches[0] if matches else None


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


# ---------------------------------------------------------------------------
# Service


class UpdateService:
    """One process-wide update checker and installer.

    The GitHub release assets are chosen by exact name:
    ``SiegeReplayLab-Setup-<version>.exe`` and ``SHA256SUMS.txt``. The service
    caches its last check under ``<user data>/update-check.json`` and only
    checks automatically about once every six hours.
    """

    def __init__(
        self,
        data_dir: Path | str | None = None,
        *,
        current_version: str | None = None,
        environ: Mapping[str, str] | None = None,
        launcher: Callable[[list[str]], object] | None = None,
        shutdown: Callable[[], None] | None = None,
        shutdown_delay: float = 1.0,
        opener: Callable[..., object] | None = None,
        clock: Callable[[], float] | None = None,
        max_installer_bytes: int = DEFAULT_MAX_INSTALLER_BYTES,
        cache_filename: str = "update-check.json",
    ):
        self.data_dir = Path(data_dir) if data_dir is not None else app_paths.user_data_dir()
        self.updates_dir = self.data_dir / "updates"
        self.cache_path = self.data_dir / cache_filename
        self.current_version = current_version or _current_version()
        self.environ = os.environ if environ is None else environ
        self.feed = (self.environ.get("SRL_UPDATE_FEED") or "").strip() or None
        self._allow_dev_install = _env_flag(self.environ, "SRL_UPDATE_ALLOW_DEV_INSTALL")
        self._force_check = _env_flag(self.environ, "SRL_UPDATE_FORCE_CHECK")
        self._dry_run = _env_flag(self.environ, "SRL_UPDATE_DRY_RUN")
        self._launcher = launcher
        self.relaunch_port: int | None = None
        self._shutdown = shutdown
        self._shutdown_delay = max(0.0, float(shutdown_delay))
        self._opener = opener
        self._clock = clock or time.time
        self._max_installer_bytes = int(max_installer_bytes)
        self._lock = threading.RLock()
        self._thread: threading.Thread | None = None
        self._state = "idle"
        self._latest: dict | None = None
        self._release: dict | None = None
        self._error: str | None = None
        self._progress: dict | None = None
        self._checked_at: str | None = None
        self._checked_ts: float | None = None
        self._last_manual_ts: float | None = None
        self._checking = False
        self._disabled = is_dev_build(self.current_version) and not self._force_check
        if self._disabled:
            self._state = "disabled_dev"
        else:
            try:
                self._load_cache()
            except Exception:  # noqa: BLE001 - a bad cache must never stop the app starting
                self._state = "idle"
                self._latest = None
                self._release = None
                self._error = None
                self._checked_ts = None
                self._checked_at = None

    # -- cache -------------------------------------------------------------

    def _load_cache(self) -> None:
        try:
            data = json.loads(self.cache_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        if not isinstance(data, dict):
            return
        checked_ts = data.get("checkedTs")
        if not isinstance(checked_ts, (int, float)):
            checked_ts = None
        self._checked_ts = float(checked_ts) if checked_ts is not None else None
        checked_at = data.get("checkedAt")
        self._checked_at = checked_at if isinstance(checked_at, str) else None
        latest = data.get("latest")
        self._latest = latest if isinstance(latest, dict) else None
        release = data.get("release")
        self._release = release if isinstance(release, dict) else None
        error = data.get("error")
        self._error = error if isinstance(error, str) else None
        state = data.get("state")
        if state not in ("idle", "up_to_date", "available", "error"):
            self._state = "idle"
            self._latest = None
            self._release = None
            return
        if state == "available":
            if not self._cached_release_is_valid(self._latest, self._release):
                # A tampered or stale cache must never become an install source.
                self._state = "idle"
                self._latest = None
                self._release = None
                self._error = None
                self._checked_ts = None
                self._checked_at = None
            else:
                self._state = "available"
        else:
            self._state = state
            if state == "error" and self._release is not None:
                # Retry from error is allowed only for a still-valid cached
                # release (for example after a failed download or checksum).
                if not self._cached_release_is_valid(self._latest, self._release):
                    self._latest = None
                    self._release = None
            elif state != "error":
                self._release = None

    def _cached_release_is_valid(self, latest: dict | None,
                                 release: dict | None) -> bool:
        """Re-run the release/asset URL rules on metadata loaded from disk."""
        if not isinstance(latest, dict) or not isinstance(release, dict):
            return False
        tag = latest.get("tag")
        version = latest.get("version")
        if not isinstance(tag, str) or not tag.startswith("v"):
            return False
        parsed = parse_version(tag)
        if parsed is None or version != tag[1:]:
            return False
        if not is_newer(version, self.current_version):
            return False
        installer = release.get("installer")
        checksums = release.get("checksums")
        if not isinstance(installer, dict) or not isinstance(checksums, dict):
            return False
        installer_name = installer_name_for_tag(tag)
        if installer.get("name") != installer_name:
            return False
        if checksums.get("name") != CHECKSUMS_NAME:
            return False
        installer_url = installer.get("url")
        checksums_url = checksums.get("url")
        if not isinstance(installer_url, str) or not isinstance(checksums_url, str):
            return False
        try:
            if self.feed is not None:
                validate_download_url(installer_url, allow_override=True)
                validate_download_url(checksums_url, allow_override=True)
            else:
                validate_asset_url(installer_url, tag=tag, name=installer_name)
                validate_asset_url(checksums_url, tag=tag, name=CHECKSUMS_NAME)
        except (UpdateError, ValueError, TypeError):
            # Cached metadata is untrusted: anything malformed is discarded.
            return False
        return True

    def _write_cache(self) -> None:
        payload = {
            "checkedAt": self._checked_at,
            "checkedTs": self._checked_ts,
            "state": self._state,
            "latest": self._latest,
            "release": self._release,
            "error": self._error,
            "currentVersion": self.current_version,
        }
        try:
            self.data_dir.mkdir(parents=True, exist_ok=True)
            tmp = self.cache_path.with_name(f".{self.cache_path.name}.{os.getpid()}.tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.cache_path)
        except OSError:
            # A read-only or busy data folder only loses the cache, not the app.
            pass

    # -- status ------------------------------------------------------------

    def _state_locked(self) -> str:
        return "disabled_dev" if self._disabled else self._state

    def status(self) -> dict:
        with self._lock:
            state = self._state_locked()
            return {
                "currentVersion": self.current_version,
                "state": state,
                "updateCheck": state,
                "latest": self._latest,
                "installable": self._installable_locked(),
                "progress": self._progress,
                "error": self._error,
                "checkedAt": self._checked_at,
            }

    def summary(self) -> dict:
        """Compact copy for ``GET /api/app/status``."""
        with self._lock:
            state = self._state_locked()
            return {
                "state": state,
                "updateCheck": state,
                "latestVersion": (self._latest or {}).get("version"),
                "error": self._error,
            }

    def _installable_locked(self) -> bool:
        """True when ``start_install`` would accept a request right now."""
        return (not self._disabled
                and self._release is not None
                and self._state in ("available", "error")
                and is_newer((self._latest or {}).get("version"), self.current_version))

    def _checking_locked(self) -> bool:
        return self._checking or (self._thread is not None and self._thread.is_alive())

    # -- checking ----------------------------------------------------------

    def maybe_check_on_startup(self) -> None:
        """Background check when the cached result is older than six hours."""
        with self._lock:
            if self._disabled or self._checking_locked():
                return
            if (self._checked_ts is not None
                    and self._clock() - self._checked_ts < CHECK_INTERVAL_SECONDS):
                return
            thread = threading.Thread(target=self._run_check, name="srl-update-check", daemon=True)
            self._thread = thread
            thread.start()

    def force_check(self) -> dict:
        """Manual check: bypass the six-hour throttle, at most once per minute."""
        with self._lock:
            if self._disabled or self._checking_locked():
                return self.status()
            now = self._clock()
            if (self._last_manual_ts is not None
                    and now - self._last_manual_ts < MANUAL_CHECK_INTERVAL_SECONDS):
                return self.status()
            self._last_manual_ts = now
        self._run_check()
        return self.status()

    def _run_check(self) -> None:
        with self._lock:
            if self._checking:
                return
            self._checking = True
            self._state = "checking"
            self._error = None
        try:
            release = self._fetch_release()
            self._apply_release(release)
        except UpdateError as exc:
            with self._lock:
                self._state = "error"
                self._error = str(exc)
                self._release = None
        except Exception as exc:  # noqa: BLE001 - never crash the app on update check
            with self._lock:
                self._state = "error"
                self._error = f"Could not check for updates: {exc}"
                self._release = None
        finally:
            with self._lock:
                self._checking = False
                self._thread = None
                self._checked_ts = self._clock()
                self._checked_at = _now_iso()
                self._write_cache()

    def _fetch_release(self) -> dict:
        source = _feed_url(self.feed) if self.feed else RELEASES_URL
        request = urllib.request.Request(
            source,
            headers={"Accept": ACCEPT, "User-Agent": USER_AGENT},
        )
        opener = self._opener or urllib.request.urlopen
        try:
            # ``timeout`` must be a keyword: urlopen's second positional
            # argument is the request body, which would turn this into a POST.
            with opener(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
                raw = response.read(RELEASE_JSON_MAX_BYTES + 1)
        except urllib.error.HTTPError as exc:
            if exc.code == 403:
                raise UpdateError(
                    "GitHub rate limit reached while checking for updates. Try again later."
                ) from exc
            if exc.code == 404:
                raise UpdateError("No published release was found for this app.") from exc
            raise UpdateError(f"GitHub returned HTTP {exc.code} while checking for updates.") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise UpdateError(f"Could not reach the update server: {exc}") from exc
        if len(raw) > RELEASE_JSON_MAX_BYTES:
            raise UpdateError("The update server returned an unexpectedly large release.")
        try:
            data = json.loads(raw)
        except (ValueError, UnicodeDecodeError) as exc:
            raise UpdateError("The update server returned invalid JSON.") from exc
        if not isinstance(data, dict):
            raise UpdateError("The update server returned an unexpected release.")
        return self._normalise_release(data)

    def _normalise_release(self, data: dict) -> dict:
        tag = data.get("tag_name")
        if not isinstance(tag, str) or parse_version(tag) is None:
            raise UpdateError(f"The latest release tag is not a version: {tag!r}")
        if not tag.startswith("v"):
            raise UpdateError(f"The latest release tag is not a v<semver> tag: {tag!r}")
        version = tag[1:]
        body = data.get("body")
        notes = body[:NOTES_LIMIT] if isinstance(body, str) else ""
        html_url = data.get("html_url")
        name = data.get("name")
        published = data.get("published_at")
        display = {
            "version": version,
            "tag": tag,
            "name": name if isinstance(name, str) else tag,
            "publishedAt": published if isinstance(published, str) else None,
            "notes": notes,
            "htmlUrl": html_url if isinstance(html_url, str) else None,
        }
        if data.get("draft") or data.get("prerelease"):
            return {"display": display, "installer": None, "checksums": None,
                    "reason": "The latest release is a draft or prerelease; no installable update."}
        if not is_newer(version, self.current_version):
            return {"display": display, "installer": None, "checksums": None, "reason": None}
        installer_name = installer_name_for_tag(tag)
        assets = data.get("assets")
        by_name: dict[str, dict] = {}
        if isinstance(assets, list):
            for asset in assets:
                if isinstance(asset, dict) and isinstance(asset.get("name"), str):
                    by_name[asset["name"]] = asset
        installer = by_name.get(installer_name)
        checksums = by_name.get(CHECKSUMS_NAME)
        missing = []
        if installer is None:
            missing.append(installer_name)
        if checksums is None:
            missing.append(CHECKSUMS_NAME)
        if missing:
            reason = ("No installable update: the release is missing "
                      + " and ".join(missing) + ".")
            return {"display": display, "installer": None, "checksums": None, "reason": reason}
        installer_url = installer.get("browser_download_url")
        checksums_url = checksums.get("browser_download_url")
        if not isinstance(installer_url, str) or not isinstance(checksums_url, str):
            raise UpdateError("The release assets do not include downloadable URLs.")
        if self.feed is not None:
            validate_download_url(installer_url, allow_override=True)
            validate_download_url(checksums_url, allow_override=True)
        else:
            # Bind each asset to this exact release and name: a valid GitHub
            # URL for another tag or repository is not acceptable.
            validate_asset_url(installer_url, tag=tag, name=installer_name)
            validate_asset_url(checksums_url, tag=tag, name=CHECKSUMS_NAME)
        return {
            "display": display,
            "installer": {"name": installer_name, "url": installer_url},
            "checksums": {"name": CHECKSUMS_NAME, "url": checksums_url},
            "reason": None,
        }

    def _apply_release(self, release: dict) -> None:
        display = release.get("display") or {}
        with self._lock:
            self._latest = display
            if release.get("reason"):
                self._state = "up_to_date"
                self._error = release["reason"]
                self._release = None
            elif release.get("installer") and is_newer(
                    display.get("version"), self.current_version):
                self._state = "available"
                self._error = None
                self._release = release
            else:
                self._state = "up_to_date"
                self._error = None
                self._release = None

    # -- installing --------------------------------------------------------

    def start_install(self) -> dict:
        """Download, verify and launch the cached latest release (idempotent)."""
        with self._lock:
            if self._checking_locked():
                return self.status()
            if self._disabled:
                raise UpdateError("Updates are disabled for this development build.")
            if is_dev_build(self.current_version) and not self._allow_dev_install:
                raise UpdateError(
                    "Installing updates from a development build is disabled. "
                    "Set SRL_UPDATE_ALLOW_DEV_INSTALL=1 to test the updater."
                )
            release = self._release
            # Retry after a failed install: the cached release is still valid,
            # so a click on Retry may run again from the error state.
            if (not release
                    or self._state not in ("available", "error")
                    or not is_newer((self._latest or {}).get("version"), self.current_version)):
                raise UpdateError("No newer release is available to install.")
            self._error = None
            self._progress = {"done": 0, "total": 0}
            self._state = "downloading"
            thread = threading.Thread(target=self._run_install, args=(release,),
                                      name="srl-update-install", daemon=True)
            self._thread = thread
            thread.start()
        return self.status()

    def wait(self, timeout: float | None = None) -> None:
        """Join the install/check thread (used by tests and shutdown paths)."""
        thread = self._thread
        if thread is not None:
            thread.join(timeout)

    def _open_asset(self, url: str):
        allow_override = self.feed is not None
        validate_download_url(url, allow_override=allow_override)
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        if self._opener is not None:
            response = self._opener(request, timeout=REQUEST_TIMEOUT_SECONDS)
        elif allow_override:
            response = urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS)
        else:
            # Validate every redirect hop before urllib follows it.
            opener = urllib.request.build_opener(
                _StrictRedirectHandler(allow_override=False)
            )
            response = opener.open(request, timeout=REQUEST_TIMEOUT_SECONDS)
        final_url = response.geturl() if hasattr(response, "geturl") else url
        try:
            validate_download_url(final_url, allow_override=allow_override)
        except UpdateError:
            response.close()
            raise
        return response

    def _run_install(self, release: dict) -> None:
        part: Path | None = None
        staging_dir: Path | None = None
        try:
            installer = release["installer"]
            name = installer["name"]
            self.updates_dir.mkdir(parents=True, exist_ok=True)
            # Stage in a fresh private directory and create the .part file
            # exclusively, so another local process cannot pre-place it.
            staging_dir = Path(tempfile.mkdtemp(prefix="download-", dir=self.updates_dir))
            part = staging_dir / f"{name}.part"
            final = self.updates_dir / name
            digest = hashlib.sha256()
            done = 0
            with self._open_asset(installer["url"]) as response:
                total = self._content_length(response)
                if total is not None and total > self._max_installer_bytes:
                    raise UpdateError("The update installer is larger than the allowed size.")
                with open(part, "xb") as handle:
                    while True:
                        chunk = response.read(64 * 1024)
                        if not chunk:
                            break
                        done += len(chunk)
                        if done > self._max_installer_bytes:
                            raise UpdateError("The update installer is larger than the allowed size.")
                        digest.update(chunk)
                        handle.write(chunk)
                        with self._lock:
                            self._progress = {"done": done, "total": total or 0}
            checksums_text = self._download_checksums(release["checksums"]["url"])
            expected = _checksum_for(name, checksums_text)
            if expected is None:
                raise UpdateError(f"{CHECKSUMS_NAME} does not list {name}.")
            with self._lock:
                self._state = "verifying"
            actual = digest.hexdigest()
            if actual != expected:
                try:
                    part.unlink()
                except OSError:
                    pass
                raise UpdateError(
                    f"The downloaded installer failed its SHA-256 check "
                    f"(expected {expected}, got {actual}). The file was deleted."
                )
            os.replace(part, final)
            part = None
            with self._lock:
                self._state = "launching"
                self._progress = {"done": done, "total": done}
            # Re-hash the file we are about to launch. The stream hash above
            # proves what was downloaded; this proves what is on disk now.
            if _file_sha256(final) != expected:
                try:
                    final.unlink()
                except OSError:
                    pass
                raise UpdateError(
                    "The verified installer changed on disk before launch. "
                    "The file was deleted."
                )
            command = [str(final), *INSTALLER_ARGS]
            if self.relaunch_port is not None:
                command.append(f"/SRLPORT={self.relaunch_port}")
            self._launch(command)
            self._schedule_shutdown()
        except UpdateError as exc:
            self._fail(part, str(exc))
        except Exception as exc:  # noqa: BLE001 - keep the app alive with a readable state
            self._fail(part, f"Could not install the update: {exc}")
        finally:
            if staging_dir is not None:
                shutil.rmtree(staging_dir, ignore_errors=True)
            with self._lock:
                self._thread = None
                if self._state in ("downloading", "verifying"):
                    self._progress = None

    def _fail(self, part: Path | None, message: str) -> None:
        if part is not None:
            try:
                part.unlink()
            except OSError:
                pass
        with self._lock:
            self._state = "error"
            self._error = message
            self._progress = None

    @staticmethod
    def _content_length(response) -> int | None:
        headers = getattr(response, "headers", None)
        if headers is None:
            return None
        value = headers.get("Content-Length") if hasattr(headers, "get") else None
        try:
            number = int(value)
        except (TypeError, ValueError):
            return None
        return number if number >= 0 else None

    def _download_checksums(self, url: str) -> str:
        with self._open_asset(url) as response:
            data = response.read(CHECKSUMS_MAX_BYTES + 1)
        if len(data) > CHECKSUMS_MAX_BYTES:
            raise UpdateError("The checksum file is larger than expected.")
        try:
            return data.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise UpdateError("The checksum file is not UTF-8 text.") from exc

    # -- launching ---------------------------------------------------------

    def _launch(self, command: list[str]) -> None:
        if self._dry_run:
            print("update dry run: " + subprocess.list2cmdline(command), flush=True)
            return
        launcher = self._launcher or _default_launcher
        launcher(command)

    def _schedule_shutdown(self) -> None:
        if self._shutdown is None:
            return
        timer = threading.Timer(self._shutdown_delay, self._shutdown)
        timer.daemon = True
        timer.start()


def _default_launcher(command: list[str]) -> None:
    creationflags = 0
    if os.name == "nt":
        creationflags = (getattr(subprocess, "DETACHED_PROCESS", 0)
                         | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
    subprocess.Popen(command, creationflags=creationflags, close_fds=True)


def _current_version() -> str:
    try:
        from version import __version__
    except Exception:  # noqa: BLE001 - a missing version module must not block the app
        return "dev"
    return str(__version__)
