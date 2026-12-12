"""Install official Siege operator badges locally from Ubisoft's roster pages.

The CLI writes ``<output>/<slug>.png`` and defaults to
``ui/public/operators``. The service imports :func:`install` to download one
badge at a time into a staging directory.
"""

from __future__ import annotations

import argparse
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable, Iterable, Sequence
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

BASE = 'https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/'
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / 'ui' / 'public' / 'operators'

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


def download(url: str, limit: int, timeout: float = 20) -> bytes:
    """Read at most ``limit`` bytes from ``url`` and reject a larger response."""
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0 (operator icon fetcher)'})
    with urlopen(request, timeout=timeout) as response:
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
        if alt.endswith(' icon') and urlsplit(src).hostname == 'staticctf.ubisoft.com':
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
