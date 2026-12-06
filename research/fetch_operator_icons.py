"""Install official Siege operator badges locally from Ubisoft's roster pages."""

from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import urlopen

BASE = 'https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/operators/'
OUTPUT = Path(__file__).resolve().parents[1] / 'ui' / 'public' / 'operators'


def fetch(url, limit):
    with urlopen(url, timeout=20) as response:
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


def install(slug):
    try:
        page = BadgeParser()
        page.feed(fetch(BASE + slug, 6_000_000).decode('utf-8'))
        if not page.url:
            raise ValueError('No official badge advertised')
        data = fetch(page.url, 2_000_000)
        if not data.startswith(b'\x89PNG\r\n\x1a\n'):
            raise ValueError('Badge is not PNG')
        (OUTPUT / f'{slug}.png').write_bytes(data)
        return slug, None
    except (OSError, ValueError) as exc:
        return slug, str(exc)


def main():
    roster = fetch(BASE + 'ash', 6_000_000).decode('utf-8')
    slugs = sorted(set(re.findall(r'/game-info/operators/([a-z0-9-]+)(?=["/?#])', roster)))
    if not slugs:
        raise SystemExit('No operator pages found.')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=8) as executor:
        results = list(executor.map(install, slugs))
    failures = [(slug, error) for slug, error in results if error]
    print(f'Installed {len(results) - len(failures)}/{len(results)} official operator badges.')
    for slug, error in failures:
        print(f'{slug}: {error}')
    if len(failures) == len(results):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
