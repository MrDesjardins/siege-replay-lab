"""Install official Siege operator badges locally from Ubisoft's roster pages.

The CLI writes ``<output>/<slug>.png`` and defaults to
``ui/public/operators``. The service imports :func:`install` to download one
badge at a time into a staging directory.
"""

from __future__ import annotations

import argparse
import re
import threading
import warnings
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from typing import Callable, Iterable, Sequence
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = 'https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/'
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / 'ui' / 'public' / 'operators'
MAX_ICON_SIZE = (1024, 1024)
PIXEL_LIMIT = 40_000_000
MAX_REDIRECTS = 5
ALLOWED_HOSTS = frozenset({
    'ubistatic-a.ubisoft.com',
    'www.ubisoft.com',
    'staticctf.ubisoft.com',
})
BADGE_HOST = 'staticctf.ubisoft.com'

# The roster advertised by the operator page on 2026-12-11. Used as the
# expected asset manifest and as a fallback when discovery is unavailable.
OPERATOR_SLUGS: tuple[str, ...] = (
    'ace', 'alibi', 'amaru', 'aruni', 'ash', 'azami', 'bandit', 'blackbeard',
    'blitz', 'brava', 'buck', 'capitao', 'castle', 'caveira', 'clash', 'deimos',
    'denari', 'doc', 'dokkaebi', 'echo', 'ela', 'fenrir', 'finka', 'flores',
    'frost', 'fuze', 'glaz', 'goyo', 'gridlock', 'grim', 'hibana', 'iana', 'iq',
    'jackal', 'jager', 'kaid', 'kali', 'kapkan', 'lesion', 'lion', 'maestro',
    'maverick', 'melusi', 'mira', 'montagne', 'mozzie', 'mute', 'nokk', 'nomad',
    'noor', 'oryx', 'osa', 'pulse', 'ram', 'rauora', 'rook', 'sens', 'sentry',
    'skopos', 'sledge', 'smoke', 'solid-snake', 'solis', 'striker', 'tachanka',
    'thatcher', 'thermite', 'thorn', 'thunderbird', 'tubarao', 'twitch',
    'valkyrie', 'vigil', 'wamai', 'warden', 'ying', 'zero', 'zofia',
)

# progress(done, total, label) is called after each badge is written.
Progress = Callable[[int, int, str], None]
Download = Callable[[str, int], bytes]


def validate_download_url(url: str) -> str:
    """Only HTTPS Ubisoft hosts used by the icon fetcher are acceptable."""
    try:
        parts = urlsplit(url)
    except ValueError as exc:
        raise ValueError(f'not a valid download URL: {url}') from exc
    if (parts.scheme or '').lower() != 'https':
        raise ValueError(f'download must use HTTPS: {url}')
    if '@' in parts.netloc or parts.username is not None or parts.password is not None:
        raise ValueError('download URL may not contain user information')
    if parts.port is not None:
        raise ValueError('download URL may not specify an explicit port')
    host = (parts.hostname or '').lower()
    if host not in ALLOWED_HOSTS:
        raise ValueError(f'refusing a download from an untrusted host: {host or "none"}')
    return url


def _is_badge_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return ((parts.scheme or '').lower() == 'https'
            and '@' not in parts.netloc
            and parts.username is None
            and parts.password is None
            and parts.port is None
            and (parts.hostname or '').lower() == BADGE_HOST)


class _RedirectHandler(HTTPRedirectHandler):
    """Check every redirect hop before urllib follows it."""

    def __init__(self) -> None:
        super().__init__()
        self.hops = 0

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.hops += 1
        if self.hops > MAX_REDIRECTS:
            raise ValueError('too many redirects')
        validate_download_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _open_url(url: str, timeout: float):
    validate_download_url(url)
    opener = build_opener(_RedirectHandler())
    return opener.open(Request(url, headers={'User-Agent': 'Mozilla/5.0 (operator icon fetcher)'}),
                       timeout=timeout)


def _verify_png(slug: str, data: bytes) -> None:
    """Verify a badge is a real PNG of sane dimensions (bomb-safe)."""
    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = PIXEL_LIMIT
    except ImportError as exc:  # pragma: no cover - requirements.txt installs Pillow
        raise RuntimeError(f'{slug}: Pillow is needed to validate the badge') from exc
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as probe:
                probe.verify()
            with Image.open(BytesIO(data)) as probe:
                probe.load()
                if probe.format != 'PNG':
                    raise ValueError(f'expected PNG, got {probe.format}')
                width, height = probe.size
                if width < 1 or height < 1 or width > MAX_ICON_SIZE[0] or height > MAX_ICON_SIZE[1]:
                    raise ValueError(f'badge has an unsupported size {probe.size}')
    except Exception as exc:  # noqa: BLE001 - report the slug, not a decoder traceback
        raise ValueError(f'{slug}: invalid badge image: {exc}') from exc


def download(url: str, limit: int, timeout: float = 20) -> bytes:
    """Read at most ``limit`` bytes from ``url`` and reject a larger response.

    Every redirect hop is checked for HTTPS and an allowlisted Ubisoft host
    before it is followed.
    """
    with _open_url(url, timeout) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('response exceeds size limit')
    return data


class BadgeParser(HTMLParser):
    url = None

    def handle_starttag(self, tag, attrs):
        if tag != 'img' or self.url:
            return
        image = dict(attrs)
        src = image.get('src') or ''
        alt = (image.get('alt') or '').strip().lower()
        if alt.endswith(' icon') and _is_badge_url(src):
            self.url = src


def badge_url(page_html: str) -> str | None:
    parser = BadgeParser()
    parser.feed(page_html)
    return parser.url


def discover_slugs(*, downloader: Download = download) -> list[str]:
    """Operator slugs linked from the roster page (empty when unavailable)."""
    roster = downloader(BASE + 'ash', 6_000_000).decode('utf-8')
    return sorted(set(re.findall(r'/game-info/operators/([a-z0-9-]+)(?=["/?#])', roster)))


def install(slug: str, output: Path, *, page_url: str | None = None,
            image_url: str | None = None, downloader: Download = download,
            progress: Progress | None = None) -> Path:
    """Download one operator badge and write ``<output>/<slug>.png``."""
    page = page_url or (BASE + slug)
    html = downloader(page, 6_000_000).decode('utf-8')
    url = image_url or badge_url(html)
    if not url:
        raise ValueError(f'{slug}: no official badge advertised')
    data = downloader(url, 2_000_000)
    if len(data) > 2_000_000:
        raise ValueError(f'{slug}: badge exceeds size limit')
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError(f'{slug}: badge is not PNG')
    _verify_png(slug, data)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    target = output / f'{slug}.png'
    target.write_bytes(data)
    if progress is not None:
        progress(1, 1, f'{slug}.png')
    return target


def install_all(output: Path, slugs: Sequence[str], *, workers: int = 8,
                downloader: Download = download,
                progress: Progress | None = None) -> tuple[int, list[tuple[str, str]]]:
    """Install several badges; per-operator failures are returned, not raised."""
    results: list[tuple[str, str | None]] = []
    lock = threading.Lock()
    done = 0
    total = len(slugs)

    def one(slug: str):
        nonlocal done
        try:
            install(slug, output, downloader=downloader)
        except Exception as exc:  # noqa: BLE001 - report every failure at the end
            return slug, str(exc)
        if progress is not None:
            with lock:
                done += 1
                progress(done, total, f'{slug}.png')
        return slug, None

    with ThreadPoolExecutor(max_workers=workers) as executor:
        results = list(executor.map(one, slugs))
    failures = [(slug, error) for slug, error in results if error]
    return total - len(failures), failures


def main(argv: Iterable[str] | None = None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('operator', nargs='*', metavar='OPERATOR',
                    help='Optional operator slugs; defaults to the advertised roster')
    ap.add_argument('--output', type=Path, default=DEFAULT_OUTPUT,
                    help=f'Output directory (default: {DEFAULT_OUTPUT})')
    args = ap.parse_args(list(argv) if argv is not None else None)
    if args.operator:
        slugs = sorted(set(args.operator))
    else:
        try:
            slugs = discover_slugs()
        except Exception as exc:  # noqa: BLE001 - fall back to the known roster
            print(f'Could not read the roster ({exc}); using the known list.')
            slugs = list(OPERATOR_SLUGS)
    if not slugs:
        raise SystemExit('No operator pages found.')
    args.output.mkdir(parents=True, exist_ok=True)
    installed, failures = install_all(args.output, slugs)
    print(f'Installed {installed}/{len(slugs)} official operator badges.')
    for slug, error in failures:
        print(f'{slug}: {error}')
    if failures and not installed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
