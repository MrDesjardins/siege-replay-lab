"""Download official Ubisoft blueprint reference sheets for the local UI.

Every map's zip is listed explicitly in ``BLUEPRINTS`` (verified against the
map pages on ubisoft.com). ``--discover`` re-scrapes those pages for the zip
link instead, for when Ubisoft renames an archive.

Sheets are written as ``ui/public/blueprints/<slug>-<n>.jpg``, numbered as in
the archive (``map3d.MAPS`` records which number is which floor). Every sheet
is normalised to a 1600x900 JPEG, because the wall tracer in
``research/map3d/extract.py`` is tuned in pixels at that size. Sheets that are
already 1600x900 JPEGs are copied byte for byte.

Slug convention: the map's common short name in lowercase letters only
(``kafe`` for Kafe Dostoyevsky, ``nighthaven`` for Nighthaven Labs, ``plane``
for Presidential Plane).
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path, PurePosixPath
from urllib.request import Request, urlopen
from zipfile import ZipFile

CDN = 'https://ubistatic-a.ubisoft.com/0106/gamesites/rainbow6/blueprints'
PAGES = 'https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps'
SHEET_SIZE = (1600, 900)
MB = 1_000_000

# slug -> (ubisoft.com map page slug, zip name[, archive MB limit, sheet MB limit])
BLUEPRINTS: dict[str, tuple] = {
    'bank': ('bank', 'r6-maps-bank-blueprints.zip'),
    'border': ('border', 'r6-maps-border-blueprints.zip'),
    # Calypso Casino ships four 3840x2160 PNGs (about 11 MB each).
    'calypso': ('calypso-casino', 'r6-maps-calypso-casino-blueprints.zip', 60, 16),
    'chalet': ('chalet', 'r6-maps-chalet-blueprints.zip'),
    'closequarter': ('close-quarter', 'r6-maps-closequarter-blueprints_june22.zip'),
    'clubhouse': ('clubhouse', 'r6-maps-clubhouse-blueprints.zip'),
    'coastline': ('coastline', 'r6-maps-coastline-blueprints.zip'),
    'consulate': ('consulate', 'r6-maps-consulate-blueprints_may23.zip'),
    'emeraldplains': ('emerald-plains', 'r6-maps-emeraldplains-blueprints.zip'),
    'favela': ('favela', 'r6-maps-favela-blueprints.zip'),
    'fortress': ('fortress', 'r6-maps-fortress-blueprints.zip'),
    'hereford': ('hereford-base', 'r6-maps-hereford-blueprints.zip'),
    'house': ('house', 'r6-maps-house-blueprints.zip'),
    'kafe': ('kafe-dostoyevsky', 'r6-maps-kafe-blueprints.zip'),
    'kanal': ('kanal', 'r6-maps-kanal-blueprints.zip'),
    'lair': ('lair', 'r6-maps-lair-blueprints.zip'),
    'nighthaven': ('nighthaven-labs', 'r6-maps-nighthavenlabs-blueprints.zip'),
    'oregon': ('oregon', 'r6-maps-oregon-blueprints.zip'),
    'outback': ('outback', 'r6-maps-outback-blueprints.zip'),
    'plane': ('presidential-plane', 'r6-maps-plane-blueprints.zip'),
    'skyscraper': ('skyscraper', 'r6-maps-skyscraper-blueprints.zip'),
    'stadiumalpha': ('stadium-alpha', 'r6-maps-stadiumalpha-blueprints.zip'),
    'stadiumbravo': ('stadium-bravo', 'r6-maps-stadiumbravo-blueprints.zip'),
    'themepark': ('theme-park', 'r6-maps-themepark-blueprints.zip'),
    'tower': ('tower', 'r6-maps-tower-blueprints.zip'),
    'villa': ('villa', 'r6-maps-villa-blueprints.zip'),
    'yacht': ('yacht', 'r6-maps-yacht-blueprints.zip'),
}
SLUGS = tuple(BLUEPRINTS)
DEFAULT_ARCHIVE_MB = 20
DEFAULT_SHEET_MB = 10

# Archives that name sheets by floor instead of numbering them: bottom-up order.
_FLOOR_WORDS = ('basement', '1f', '2f', '3f', '4f', 'roof')
_IMAGE = re.compile(r'\.(jpe?g|png)$', re.I)
_ZIP_LINK = re.compile(r'https://ubistatic-a\.ubisoft\.com/0106/gamesites/rainbow6/blueprints/[A-Za-z0-9_.\-]+\.zip')


def limits(slug: str) -> tuple[int, int]:
    entry = BLUEPRINTS[slug]
    archive = entry[2] if len(entry) > 2 else DEFAULT_ARCHIVE_MB
    sheet = entry[3] if len(entry) > 3 else DEFAULT_SHEET_MB
    return archive * MB, sheet * MB


def sheet_number(name: str) -> int | None:
    """Sheet number from an archive member's base name, or ``None``.

    ``r6-maps-bank-blueprint-3.jpg`` -> 3 and ``StadiumA_01.jpg`` -> 1.
    Floor-named files (``..._Basement.png``, ``..._2F.png``) get 101 + their
    bottom-up rank; ``archive_sheets`` renumbers those 1..n.
    """
    stem = _IMAGE.sub('', name)
    if m := re.search(r'(?:^|[^0-9a-z])0*(\d{1,2})$', stem, re.I):
        return int(m[1])
    word = re.split(r'[^0-9a-z]+', stem.lower())[-1]
    if word in _FLOOR_WORDS:
        return 101 + _FLOOR_WORDS.index(word)  # ordered, renumbered by archive_sheets
    return None


def archive_sheets(slug: str, archive: bytes) -> dict[int, bytes]:
    """The sheets of one blueprint archive, keyed by consecutive sheet number."""
    _, sheet_limit = limits(slug)
    found: dict[int, bytes] = {}
    with ZipFile(BytesIO(archive)) as folder:
        for item in folder.infolist():
            path = PurePosixPath(item.filename)
            if item.is_dir() or '__MACOSX' in path.parts or path.name.startswith('.'):
                continue
            if not _IMAGE.search(path.name):
                continue
            number = sheet_number(path.name)
            if number is None:
                raise ValueError(f'{slug}: cannot number sheet {path.name!r}')
            if item.file_size > sheet_limit:
                raise ValueError(f'{slug}: sheet exceeds size limit')
            if number in found:
                raise ValueError(f'{slug}: duplicate sheet {number}')
            image = folder.read(item)
            if not (image.startswith(b'\xff\xd8\xff') or image.startswith(b'\x89PNG\r\n\x1a\n')):
                raise ValueError(f'{slug}: expected a JPEG or PNG sheet')
            found[number] = image
    if not found:
        raise ValueError(f'{slug}: no sheets in archive')
    if max(found) <= 9 and sorted(found) != list(range(1, len(found) + 1)):
        raise ValueError(f'{slug}: missing or non-consecutive sheets')
    # Floor-named sheets (numbers 101+) keep their bottom-up order, renumbered 1..n.
    return {i + 1: found[k] for i, k in enumerate(sorted(found))}


def jpeg_size(image: bytes) -> tuple[int, int] | None:
    """(width, height) of a baseline/progressive JPEG, or ``None``."""
    if not image.startswith(b'\xff\xd8'):
        return None
    i = 2
    while i + 9 < len(image):
        if image[i] != 0xFF:
            i += 1
            continue
        marker = image[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        length = int.from_bytes(image[i + 2:i + 4], 'big')
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return int.from_bytes(image[i + 7:i + 9], 'big'), int.from_bytes(image[i + 5:i + 7], 'big')
        i += 2 + length
    return None


def normalise(slug: str, image: bytes) -> bytes:
    """Return a 1600x900 JPEG of ``image`` (unchanged if it already is one)."""
    if jpeg_size(image) == SHEET_SIZE:
        return image
    if shutil.which('ffmpeg') is None:
        raise RuntimeError(f'{slug}: ffmpeg is needed to resize this sheet to 1600x900')
    w, h = SHEET_SIZE
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / ('in.png' if image.startswith(b'\x89PNG') else 'in.jpg')
        dst = Path(tmp) / 'out.jpg'
        src.write_bytes(image)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src),
                        '-vf', f'scale={w}:{h}:flags=area', '-q:v', '2', str(dst)], check=True)
        out = dst.read_bytes()
    if not out.startswith(b'\xff\xd8\xff') or jpeg_size(out) != SHEET_SIZE:
        raise ValueError(f'{slug}: normalised sheet is not a 1600x900 JPEG')
    return out


def discover(slug: str) -> str:
    """Scrape the map's ubisoft.com page for its blueprint zip URL."""
    page = f'{PAGES}/{BLUEPRINTS[slug][0]}'
    req = Request(page, headers={'User-Agent': 'Mozilla/5.0 (blueprint fetcher)'})
    with urlopen(req, timeout=25) as response:
        html = response.read(5 * MB).decode('utf-8', 'replace')
    links = sorted(set(_ZIP_LINK.findall(html)))
    if len(links) != 1:
        raise ValueError(f'{slug}: expected one blueprint zip on {page}, found {links or "none"}')
    return links[0]


def install(slug: str, output: Path, url: str | None = None) -> int:
    archive_limit, _ = limits(slug)
    url = url or f'{CDN}/{BLUEPRINTS[slug][1]}'
    with urlopen(url, timeout=60) as response:
        archive = response.read(archive_limit + 1)
    if len(archive) > archive_limit:
        raise ValueError(f'{slug}: archive exceeds size limit')
    sheets = {n: normalise(slug, image) for n, image in archive_sheets(slug, archive).items()}
    output.mkdir(parents=True, exist_ok=True)
    for number, image in sheets.items():
        (output / f'{slug}-{number}.jpg').write_bytes(image)
    print(f'{slug}: {len(sheets)} official sheets')
    return len(sheets)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('map', nargs='*', metavar='MAP', help='Optional map slugs; defaults to every map')
    ap.add_argument('--discover', action='store_true',
                    help='find each zip link on its ubisoft.com map page instead of using the table')
    args = ap.parse_args()
    if set(args.map) - set(SLUGS):
        ap.error('Supported maps: ' + ', '.join(SLUGS))
    output = Path(__file__).resolve().parents[1] / 'ui' / 'public' / 'blueprints'
    failed = []
    for slug in dict.fromkeys(args.map or SLUGS):
        try:
            url = discover(slug) if args.discover else None
            if url and url.rsplit('/', 1)[-1] != BLUEPRINTS[slug][1]:
                print(f'{slug}: page links {url.rsplit("/", 1)[-1]} (table has {BLUEPRINTS[slug][1]})')
            install(slug, output, url)
        except Exception as exc:  # keep going; report at the end
            print(f'{slug}: FAILED {exc}')
            failed.append(slug)
    if failed:
        raise SystemExit(f'failed: {", ".join(failed)}')


if __name__ == '__main__':
    main()
