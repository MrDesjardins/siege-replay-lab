"""Download official Ubisoft blueprint reference sheets for the local UI.

Every map's zip is listed explicitly in ``BLUEPRINTS`` (verified against the
map pages on ubisoft.com). ``--discover`` re-scrapes those pages for the zip
link instead, for when Ubisoft renames an archive.

Sheets are written as ``<output>/<slug>-<n>.jpg`` (the CLI defaults to
``ui/public/blueprints``), numbered as in the archive (``map3d.MAPS`` records
which number is which floor). Every sheet is normalised to a 1600x900 JPEG,
because the wall tracer in ``research/map3d/extract.py`` is tuned in pixels at
that size. Sheets that are already 1600x900 JPEGs are copied byte for byte.

The download, extraction and normalisation steps are importable so the local
service can install assets on request. They take an output directory and an
optional progress callback. Pillow performs the resize; ffmpeg is no longer
required.

Slug convention: the map's common short name in lowercase letters only
(``kafe`` for Kafe Dostoyevsky, ``nighthaven`` for Nighthaven Labs, ``plane``
for Presidential Plane).
"""

from __future__ import annotations

import argparse
import re
import warnings
from io import BytesIO
from pathlib import Path, PurePosixPath
from typing import Callable
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

CDN = 'https://ubistatic-a.ubisoft.com/0106/gamesites/rainbow6/blueprints'
PAGES = 'https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps'
SHEET_SIZE = (1600, 900)
MB = 1_000_000
AGGREGATE_LIMIT = 200 * MB
MAX_SHEETS = 12
PIXEL_LIMIT = 40_000_000
MAX_REDIRECTS = 5
ALLOWED_HOSTS = frozenset({
    'ubistatic-a.ubisoft.com',
    'www.ubisoft.com',
    'staticctf.ubisoft.com',
})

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

DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / 'ui' / 'public' / 'blueprints'

# progress(done, total, label) is called after each sheet is written.
Progress = Callable[[int, int, str], None]
Download = Callable[[str, int], bytes]

# Archives that name sheets by floor instead of numbering them: bottom-up order.
_FLOOR_WORDS = ('basement', '1f', '2f', '3f', '4f', 'roof')
_IMAGE = re.compile(r'\.(jpe?g|png)$', re.I)
_ZIP_LINK = re.compile(r'https://ubistatic-a\.ubisoft\.com/0106/gamesites/rainbow6/blueprints/[A-Za-z0-9_.\-]+\.zip')


def validate_download_url(url: str) -> str:
    """Only HTTPS Ubisoft hosts used by the asset fetcher are acceptable."""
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
    return opener.open(Request(url, headers={'User-Agent': 'Mozilla/5.0 (blueprint fetcher)'}),
                       timeout=timeout)


def _pillow_image():
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = PIXEL_LIMIT
    return Image


def _verify_image(slug: str, data: bytes, *, expected_format: str,
                  expected_size: tuple[int, int] | None = None,
                  max_dimensions: tuple[int, int] | None = None) -> None:
    """Open, verify, reopen and load an image with Pillow (bomb-safe)."""
    try:
        Image = _pillow_image()
    except ImportError as exc:  # pragma: no cover - requirements.txt installs Pillow
        raise RuntimeError(f'{slug}: Pillow is needed to validate the image') from exc
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as probe:
                probe.verify()
            with Image.open(BytesIO(data)) as probe:
                probe.load()
                if probe.format != expected_format:
                    raise ValueError(f'expected {expected_format}, got {probe.format}')
                width, height = probe.size
                if expected_size is not None and probe.size != expected_size:
                    raise ValueError(f'expected {expected_size}, got {probe.size}')
                if max_dimensions is not None and (
                        width > max_dimensions[0] or height > max_dimensions[1]):
                    raise ValueError(f'image is too large: {probe.size}')
    except Exception as exc:  # noqa: BLE001 - report the slug, not a decoder traceback
        raise ValueError(f'{slug}: invalid image: {exc}') from exc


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
    """The sheets of one blueprint archive, keyed by consecutive sheet number.

    Members are read into memory and written under a generated output name, so
    an archive member name can never choose a path outside the output folder.
    A member that tries to use ``..`` is rejected outright, and the declared
    and actual uncompressed sizes are both capped.
    """
    _, sheet_limit = limits(slug)
    found: dict[int, bytes] = {}
    total_size = 0
    with ZipFile(BytesIO(archive)) as folder:
        for item in folder.infolist():
            path = PurePosixPath(item.filename)
            if '..' in path.parts or path.is_absolute():
                raise ValueError(f'{slug}: unsafe archive member {item.filename!r}')
            if item.is_dir() or '__MACOSX' in path.parts or path.name.startswith('.'):
                continue
            if not _IMAGE.search(path.name):
                continue
            number = sheet_number(path.name)
            if number is None:
                raise ValueError(f'{slug}: cannot number sheet {path.name!r}')
            # Only stored/deflated members: zipfile's BZIP2/LZMA readers can
            # allocate past the declared size before the checks below run.
            if item.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
                raise ValueError(f'{slug}: unsupported compression in archive member {path.name!r}')
            if item.file_size > sheet_limit:
                raise ValueError(f'{slug}: sheet exceeds size limit')
            if total_size + item.file_size > AGGREGATE_LIMIT:
                raise ValueError(f'{slug}: archive exceeds the aggregate size limit')
            if len(found) >= MAX_SHEETS:
                raise ValueError(f'{slug}: archive has more than {MAX_SHEETS} sheets')
            if number in found:
                raise ValueError(f'{slug}: duplicate sheet {number}')
            image = folder.read(item)
            if len(image) > sheet_limit:
                raise ValueError(f'{slug}: sheet exceeds size limit')
            total_size += len(image)
            if total_size > AGGREGATE_LIMIT:
                raise ValueError(f'{slug}: archive exceeds the aggregate size limit')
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
    """Return a 1600x900 JPEG of ``image`` (unchanged if it already is one).

    The former ffmpeg filter was ``scale=1600:900:flags=area``: a plain resize
    to that exact frame with no padding or cropping. Pillow's BOX filter is the
    closest match to ffmpeg's area averaging. Alpha PNGs are composited over
    black, matching the opaque JPEG output.
    """
    if jpeg_size(image) == SHEET_SIZE:
        # The fast path still has to be a real, loadable 1600x900 JPEG.
        _verify_image(slug, image, expected_format='JPEG', expected_size=SHEET_SIZE)
        return image
    try:
        Image = _pillow_image()
    except ImportError as exc:  # pragma: no cover - requirements.txt installs Pillow
        raise RuntimeError(f'{slug}: Pillow is needed to resize this sheet to 1600x900') from exc
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(BytesIO(image)) as source:
                source.load()
                if source.mode in ('RGBA', 'LA', 'P'):
                    converted = source.convert('RGBA')
                    background = Image.new('RGB', converted.size, (0, 0, 0))
                    background.paste(converted, mask=converted.getchannel('A'))
                    resized_source = background
                else:
                    resized_source = source.convert('RGB')
                resized = resized_source.resize(SHEET_SIZE, Image.Resampling.BOX)
                output = BytesIO()
                resized.save(output, 'JPEG', quality=90, optimize=True)
    except Exception as exc:  # noqa: BLE001 - report the slug, not a decoder traceback
        raise ValueError(f'{slug}: cannot normalise sheet to 1600x900 JPEG: {exc}') from exc
    out = output.getvalue()
    if not out.startswith(b'\xff\xd8\xff') or jpeg_size(out) != SHEET_SIZE:
        raise ValueError(f'{slug}: normalised sheet is not a 1600x900 JPEG')
    _verify_image(slug, out, expected_format='JPEG', expected_size=SHEET_SIZE)
    return out


def download(url: str, limit: int, timeout: float = 60) -> bytes:
    """Read at most ``limit`` bytes from ``url`` and reject a larger response.

    Every redirect hop is checked for HTTPS and an allowlisted Ubisoft host
    before it is followed.
    """
    with _open_url(url, timeout) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('response exceeds size limit')
    return data


def discover(slug: str, *, downloader: Download = download) -> str:
    """Scrape the map's ubisoft.com page for its blueprint zip URL."""
    page = f'{PAGES}/{BLUEPRINTS[slug][0]}'
    html = downloader(page, 5 * MB).decode('utf-8', 'replace')
    links = sorted(set(_ZIP_LINK.findall(html)))
    if len(links) != 1:
        raise ValueError(f'{slug}: expected one blueprint zip on {page}, found {links or "none"}')
    return links[0]


def install(slug: str, output: Path, url: str | None = None, *,
            downloader: Download = download, progress: Progress | None = None) -> int:
    """Download one archive and write its normalised sheets into ``output``."""
    archive_limit, _ = limits(slug)
    url = url or f'{CDN}/{BLUEPRINTS[slug][1]}'
    archive = downloader(url, archive_limit)
    if len(archive) > archive_limit:
        raise ValueError(f'{slug}: archive exceeds size limit')
    sheets = {n: normalise(slug, image) for n, image in archive_sheets(slug, archive).items()}
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    for index, (number, image) in enumerate(sheets.items(), start=1):
        name = f'{slug}-{number}.jpg'
        (output / name).write_bytes(image)
        if progress is not None:
            progress(index, len(sheets), name)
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
    output = DEFAULT_OUTPUT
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
