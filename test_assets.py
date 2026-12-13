"""First-run asset tests: importable fetch helpers, Pillow normalisation,
safe zip extraction, asset routes and the background installer service.

No network is used. Blueprint archives and operator pages are served by injected
fake downloaders, and the installer is driven by injected fake installers.
"""

import json
import struct
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zlib
from io import BytesIO
from pathlib import Path
from unittest import mock
from zipfile import ZipFile

import asset_installer
import server
from asset_installer import AssetInstaller, blueprint_filenames
from research import fetch_blueprints as bp
from research import fetch_operator_icons as icons

try:
    from PIL import Image
except ImportError:  # pragma: no cover - requirements.txt installs Pillow
    Image = None

PNG_HEADER = b'\x89PNG\r\n\x1a\n'


def make_jpeg(size=(120, 80)):
    buffer = BytesIO()
    Image.new('RGB', size, (24, 96, 160)).save(buffer, 'JPEG')
    return buffer.getvalue()


def make_png(size=(48, 48)):
    buffer = BytesIO()
    Image.new('RGBA', size, (200, 60, 40, 255)).save(buffer, 'PNG')
    return buffer.getvalue()


def make_zip(members):
    buffer = BytesIO()
    with ZipFile(buffer, 'w') as archive:
        for name, data in members:
            archive.writestr(name, data)
    return buffer.getvalue()


def png_with_dimensions(width, height):
    def chunk(kind, data):
        return (struct.pack('>I', len(data)) + kind + data
                + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff))
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return PNG_HEADER + chunk(b'IHDR', ihdr) + chunk(b'IEND', b'')


@unittest.skipIf(Image is None, 'Pillow is required for asset normalisation tests')
class BlueprintFetchTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.out = Path(self._tmp.name) / 'blueprints'

    def test_install_normalises_sheets_to_1600x900_jpeg_and_reports_progress(self):
        archive = make_zip([
            ('r6-maps-bank-blueprint-1.jpg', make_jpeg((320, 180))),
            ('r6-maps-bank-blueprint-2.jpg', make_jpeg((100, 100))),
        ])
        seen_urls = []

        def downloader(url, limit):
            seen_urls.append(url)
            self.assertLessEqual(len(archive), limit)
            return archive

        progress = []
        count = bp.install('bank', self.out, downloader=downloader,
                           progress=lambda done, total, label: progress.append((done, total, label)))

        self.assertEqual(count, 2)
        self.assertEqual(seen_urls, [f'{bp.CDN}/{bp.BLUEPRINTS["bank"][1]}'])
        self.assertEqual([name for _, _, name in progress], ['bank-1.jpg', 'bank-2.jpg'])
        self.assertEqual([(done, total) for done, total, _ in progress], [(1, 2), (2, 2)])
        for number in (1, 2):
            with Image.open(self.out / f'bank-{number}.jpg') as image:
                self.assertEqual(image.size, (1600, 900))
                self.assertEqual(image.format, 'JPEG')

    def test_already_normal_sheets_are_copied_unchanged(self):
        image = make_jpeg((1600, 900))
        self.assertIs(bp.normalise('bank', image), image)

    def test_bzip2_and_lzma_members_are_rejected(self):
        import io
        import zipfile
        for method in (zipfile.ZIP_BZIP2, zipfile.ZIP_LZMA):
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, 'w', compression=method) as folder:
                folder.writestr('r6-maps-bank-blueprint-1.jpg', make_jpeg((40, 40)))
            archive = buffer.getvalue()
            with self.assertRaises(ValueError) as caught:
                bp.install('bank', self.out, downloader=lambda url, limit: archive)
            self.assertIn('compression', str(caught.exception))
        self.assertFalse(self.out.exists())

    def test_unsafe_archive_member_is_rejected_without_writing_outside(self):
        archive = make_zip([
            ('../evil.jpg', make_jpeg((40, 40))),
            ('r6-maps-bank-blueprint-1.jpg', make_jpeg((40, 40))),
        ])

        with self.assertRaises(ValueError):
            bp.install('bank', self.out, downloader=lambda url, limit: archive)

        self.assertFalse(self.out.exists())
        self.assertFalse((self.out.parent / 'evil.jpg').exists())

    def test_oversized_member_is_rejected_from_its_declared_size(self):
        oversized = PNG_HEADER + b'\0' * (10 * bp.MB + 1)
        archive = make_zip([('r6-maps-bank-blueprint-1.png', oversized)])

        with self.assertRaisesRegex(ValueError, 'size limit'):
            bp.install('bank', self.out, downloader=lambda url, limit: archive)

    def test_archive_limit_is_enforced(self):
        with self.assertRaisesRegex(ValueError, 'exceeds size limit'):
            bp.install('bank', self.out, downloader=lambda url, limit: b'x' * (limit + 1))

    def test_aggregate_uncompressed_size_is_capped(self):
        archive = make_zip([
            ('r6-maps-bank-blueprint-1.jpg', make_jpeg((40, 40))),
            ('r6-maps-bank-blueprint-2.jpg', make_jpeg((40, 40))),
        ])
        with mock.patch.object(bp, 'AGGREGATE_LIMIT', 100):
            with self.assertRaisesRegex(ValueError, 'aggregate size limit'):
                bp.archive_sheets('bank', archive)

    def test_sheet_count_is_capped(self):
        archive = make_zip([
            (f'r6-maps-bank-blueprint-{number}.jpg', make_jpeg((20, 20)))
            for number in range(1, bp.MAX_SHEETS + 2)
        ])
        with self.assertRaisesRegex(ValueError, 'more than'):
            bp.archive_sheets('bank', archive)

    def test_pixel_bomb_is_rejected(self):
        bomb = png_with_dimensions(20000, 20000)
        with self.assertRaisesRegex(
                ValueError, 'cannot normalise|invalid image|too large|decompression'):
            bp.normalise('bank', bomb)

    def test_fast_path_is_still_verified_with_pillow(self):
        with mock.patch.object(bp, 'jpeg_size', return_value=bp.SHEET_SIZE):
            with self.assertRaisesRegex(ValueError, 'invalid image'):
                bp.normalise('bank', b'not really a jpeg')

    def test_redirect_hops_reject_untrusted_destinations(self):
        request = urllib.request.Request('https://ubistatic-a.ubisoft.com/x')
        for url in ('https://evil.example/x', 'http://ubistatic-a.ubisoft.com/x',
                    'https://user@ubistatic-a.ubisoft.com/x',
                    'https://ubistatic-a.ubisoft.com:443/x'):
            handler = bp._RedirectHandler()
            with self.subTest(url=url), self.assertRaises(ValueError):
                handler.redirect_request(request, None, 302, 'Found', {}, url)


class OperatorFetchTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.out = Path(self._tmp.name) / 'operators'
        self.page = (b'<html><img alt="Ash icon" '
                     b'src="https://staticctf.ubisoft.com/badges/ash.png"></html>')
        self.png = make_png()

    def downloader(self, url, limit):
        if url.endswith('/ash'):
            return self.page
        self.assertEqual(url, 'https://staticctf.ubisoft.com/badges/ash.png')
        return self.png

    def test_install_writes_the_advertised_png(self):
        progress = []
        target = icons.install('ash', self.out, downloader=self.downloader,
                               progress=lambda done, total, label: progress.append(label))
        self.assertEqual(target, self.out / 'ash.png')
        self.assertEqual(target.read_bytes(), self.png)
        self.assertEqual(progress, ['ash.png'])

    def test_missing_badge_is_an_error(self):
        with self.assertRaisesRegex(ValueError, 'no official badge'):
            icons.install('ash', self.out, downloader=lambda url, limit: b'<html></html>')

    def test_known_roster_is_non_empty_and_unique(self):
        self.assertEqual(len(icons.OPERATOR_SLUGS), len(set(icons.OPERATOR_SLUGS)))
        self.assertIn('ash', icons.OPERATOR_SLUGS)
        self.assertIn('solid-snake', icons.OPERATOR_SLUGS)

    def test_badge_parser_requires_https_and_the_badge_host(self):
        self.assertIsNone(icons.badge_url(
            '<img alt="Ash icon" src="http://staticctf.ubisoft.com/ash.png">'))
        self.assertIsNone(icons.badge_url(
            '<img alt="Ash icon" src="https://evil.example/ash.png">'))
        self.assertEqual(
            icons.badge_url('<img alt="Ash icon" '
                            'src="https://staticctf.ubisoft.com/ash.png">'),
            'https://staticctf.ubisoft.com/ash.png',
        )

    def test_invalid_png_icon_is_rejected(self):
        def downloader(url, limit):
            if url.endswith('/ash'):
                return self.page
            return PNG_HEADER + b'not-a-real-png'

        with self.assertRaisesRegex(ValueError, 'invalid badge image'):
            icons.install('ash', self.out, downloader=downloader)
        self.assertFalse((self.out / 'ash.png').exists())

    def test_oversized_icon_is_rejected(self):
        def downloader(url, limit):
            if url.endswith('/ash'):
                return self.page
            return png_with_dimensions(2000, 2000)

        with self.assertRaisesRegex(ValueError, 'invalid badge image'):
            icons.install('ash', self.out, downloader=downloader)

    def test_redirect_hops_reject_untrusted_destinations(self):
        request = urllib.request.Request('https://www.ubisoft.com/x')
        for url in ('https://evil.example/x', 'http://www.ubisoft.com/x',
                    'https://user@www.ubisoft.com/x',
                    'https://www.ubisoft.com:443/x'):
            handler = icons._RedirectHandler()
            with self.subTest(url=url), self.assertRaises(ValueError):
                handler.redirect_request(request, None, 302, 'Found', {}, url)


def wait_until(predicate, timeout=5.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.01)
    return predicate()


class AssetInstallerTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.directory = Path(self._tmp.name) / 'assets'
        self.blueprints = ['bank-1.jpg', 'bank-2.jpg']
        self.operators = ['ash', 'sledge']
        # A developer checkout may keep real artwork in ui/public; tests that
        # assert "missing" must not see it through the default bundled lookup.
        empty_bundle = Path(self._tmp.name) / 'no-bundle'
        patcher = mock.patch.object(asset_installer.app_paths, 'bundled_assets_dir', lambda: empty_bundle)
        patcher.start()
        self.addCleanup(patcher.stop)

    def fake_blueprint(self, source_names=None):
        def install(slug, output):
            output = Path(output)
            output.mkdir(parents=True, exist_ok=True)
            names = source_names if source_names is not None else [f'{slug}-1.jpg', f'{slug}-2.jpg']
            for name in names:
                (output / name).write_bytes(b'blueprint')
        return install

    def fake_operator(self):
        def install(slug, output):
            output = Path(output)
            output.mkdir(parents=True, exist_ok=True)
            (output / f'{slug}.png').write_bytes(b'operator')
        return install

    def test_constructor_downloads_nothing(self):
        AssetInstaller(self.directory)
        self.assertFalse(self.directory.exists())

    def test_start_is_idempotent_and_moves_files_into_place(self):
        started = threading.Event()
        release = threading.Event()
        calls = []

        def blueprint(slug, output):
            started.set()
            release.wait(5)
            calls.append(slug)
            self.fake_blueprint()(slug, output)

        installer = AssetInstaller(
            self.directory,
            blueprint_installer=blueprint,
            operator_installer=self.fake_operator(),
            blueprint_files=self.blueprints,
            operator_slugs=self.operators,
        )
        self.assertEqual(installer.status()['state'], 'missing')

        first = installer.start()
        self.assertEqual(first['state'], 'downloading')
        self.assertTrue(started.wait(2))
        installer.start()
        self.assertEqual(calls, [])  # still blocked inside the one run
        release.set()

        self.assertTrue(wait_until(lambda: installer.status()['state'] == 'ready'))
        self.assertEqual(calls, ['bank'])
        status = installer.status()
        self.assertEqual(status['blueprints'], {'have': 2, 'expected': 2})
        self.assertEqual(status['operators'], {'have': 2, 'expected': 2})
        self.assertEqual(status['progress']['done'], 4)
        self.assertIsNotNone(status['lastRun'])
        self.assertTrue((self.directory / 'blueprints' / 'bank-1.jpg').is_file())
        self.assertTrue((self.directory / 'operators' / 'ash.png').is_file())
        self.assertEqual([p.name for p in self.directory.iterdir() if p.name.startswith('.staging')], [])

    def test_bundled_copy_counts_as_installed_and_is_not_downloaded_again(self):
        bundled = Path(self._tmp.name) / 'bundle'
        (bundled / 'blueprints').mkdir(parents=True)
        (bundled / 'operators').mkdir(parents=True)
        for name in self.blueprints:
            (bundled / 'blueprints' / name).write_bytes(b'bundled')
        (bundled / 'operators' / 'ash.png').write_bytes(b'bundled')
        calls = []
        installer = AssetInstaller(
            self.directory,
            blueprint_installer=lambda slug, output: calls.append(slug),
            operator_installer=lambda slug, output: (calls.append(slug), self.fake_operator()(slug, output)),
            blueprint_files=self.blueprints,
            operator_slugs=self.operators,
            bundled_directory=bundled,
        )
        status = installer.status()
        self.assertEqual(status['blueprints'], {'have': 2, 'expected': 2})
        self.assertEqual(status['operators'], {'have': 1, 'expected': 2})
        installer.start()
        self.assertTrue(wait_until(lambda: installer.status()['state'] == 'ready'))
        self.assertEqual(calls, ['sledge'])  # only the file the bundle lacks
        self.assertFalse((self.directory / 'blueprints').exists())

    def test_fetch_all_fills_a_directory_on_its_own(self):
        bundle = Path(self._tmp.name) / 'build-assets'
        with mock.patch.object(asset_installer.fetch_blueprints, 'install', self.fake_blueprint()), \
                mock.patch.object(asset_installer.fetch_operator_icons, 'install', self.fake_operator()), \
                mock.patch.object(asset_installer, 'blueprint_filenames', lambda: tuple(self.blueprints)), \
                mock.patch.object(asset_installer.fetch_operator_icons, 'OPERATOR_SLUGS', tuple(self.operators)):
            status = asset_installer.fetch_all(bundle).status()
        self.assertEqual(status['state'], 'ready')
        self.assertTrue((bundle / 'blueprints' / 'bank-2.jpg').is_file())
        self.assertTrue((bundle / 'operators' / 'sledge.png').is_file())

    def test_per_item_failure_is_recorded_and_other_items_finish(self):
        def blueprint(slug, output):
            if slug == 'bad':
                raise RuntimeError('boom')
            self.fake_blueprint()(slug, output)

        installer = AssetInstaller(
            self.directory,
            blueprint_installer=blueprint,
            operator_installer=self.fake_operator(),
            blueprint_files=['bank-1.jpg', 'bank-2.jpg', 'bad-1.jpg', 'bad-2.jpg'],
            operator_slugs=['ash'],
        )
        installer.start()
        self.assertTrue(wait_until(lambda: installer.status()['state'] != 'downloading'))

        status = installer.status()
        self.assertEqual(status['state'], 'partial')
        self.assertIn('bad: boom', status['error'])
        self.assertEqual(status['blueprints'], {'have': 2, 'expected': 4})
        self.assertEqual(status['operators'], {'have': 1, 'expected': 1})
        self.assertIsNotNone(status['lastRun'])

    def test_total_failure_reports_error(self):
        def blueprint(slug, output):
            raise OSError('network down')

        installer = AssetInstaller(
            self.directory,
            blueprint_installer=blueprint,
            operator_installer=self.fake_operator(),
            blueprint_files=['bank-1.jpg'],
            operator_slugs=[],
        )
        installer.start()
        self.assertTrue(wait_until(lambda: installer.status()['state'] == 'error'))
        self.assertIn('network down', installer.status()['error'])

    def test_injected_downloader_drives_the_default_fetchers(self):
        archive = make_zip([('r6-maps-bank-blueprint-1.jpg', make_jpeg((80, 60)))])
        png = make_png()
        seen = []

        def downloader(url, limit):
            seen.append(url)
            if url.endswith('.zip'):
                return archive
            if url.endswith('/ash'):
                return b'<img alt="Ash icon" src="https://staticctf.ubisoft.com/ash.png">'
            return png

        installer = AssetInstaller(
            self.directory,
            downloader=downloader,
            blueprint_files=['bank-1.jpg'],
            operator_slugs=['ash'],
        )
        installer.start()
        self.assertTrue(wait_until(lambda: installer.status()['state'] == 'ready'))
        self.assertTrue((self.directory / 'blueprints' / 'bank-1.jpg').is_file())
        self.assertTrue((self.directory / 'operators' / 'ash.png').is_file())
        self.assertTrue(any(url.endswith('.zip') for url in seen))
        self.assertTrue(any(url.endswith('/ash') for url in seen))

    def test_already_present_items_are_skipped(self):
        final = self.directory / 'blueprints'
        final.mkdir(parents=True)
        (final / 'bank-1.jpg').write_bytes(b'old')
        (final / 'bank-2.jpg').write_bytes(b'old')
        calls = []

        def blueprint(slug, output):
            calls.append(slug)

        installer = AssetInstaller(
            self.directory,
            blueprint_installer=blueprint,
            operator_installer=self.fake_operator(),
            blueprint_files=self.blueprints,
            operator_slugs=[],
        )
        installer.start()
        self.assertTrue(wait_until(lambda: installer.status()['state'] == 'ready'))
        self.assertEqual(calls, [])
        self.assertEqual((final / 'bank-1.jpg').read_bytes(), b'old')


class AssetRouteTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.ui = self.temp / 'ui'
        self.assets = self.temp / 'data' / 'assets'
        (self.ui / 'blueprints').mkdir(parents=True)
        (self.assets / 'blueprints').mkdir(parents=True)
        (self.ui / 'blueprints' / 'bank-1.jpg').write_bytes(b'ui-copy')
        (self.ui / 'blueprints' / 'bank-2.jpg').write_bytes(b'ui-only')
        (self.assets / 'blueprints' / 'bank-1.jpg').write_bytes(b'installed-copy')
        (self.assets / 'operators').mkdir(parents=True)
        (self.assets / 'operators' / 'ash.png').write_bytes(b'installed-icon')
        self.installer = AssetInstaller(
            self.assets,
            blueprint_installer=lambda slug, output: None,
            operator_installer=lambda slug, output: None,
            blueprint_files=['bank-1.jpg'],
            operator_slugs=['ash'],
        )
        self.servers = []
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self._start()

    def _start(self):
        parser = self.temp / 'fake_parser.py'
        parser.write_text("print('{}')\n", encoding='utf-8')
        library = server.ReplayLibrary(None, parser=parser, cache_dir=self.temp / 'cache')
        app = server.AppRuntime(
            library, token='test-token', config_path=self.temp / 'config.json',
            data_dir=self.temp / 'data', assets_dir=self.assets,
        )
        instance = server.create_server('127.0.0.1', 0, library, self.ui, None, app, self.installer)
        instance.quiet = True
        thread = threading.Thread(target=instance.serve_forever, daemon=True)
        thread.start()
        self.servers.append((instance, thread))
        self.port = instance.server_address[1]

    def tearDown(self):
        for instance, thread in self.servers:
            if thread.is_alive():
                instance.shutdown()
            instance.server_close()
            thread.join(timeout=5)

    def request(self, method, path, headers=None):
        request = urllib.request.Request(
            f'http://127.0.0.1:{self.port}{path}', data=None, method=method,
            headers=dict(headers or {}),
        )
        try:
            with self.opener.open(request, timeout=20) as response:
                return response.status, {k.lower(): v for k, v in response.headers.items()}, response.read()
        except urllib.error.HTTPError as exc:
            return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()

    def test_bundled_assets_are_served_after_a_downloaded_copy(self):
        bundled = self.temp / 'bundle'
        (bundled / 'blueprints').mkdir(parents=True)
        (bundled / 'blueprints' / 'bank-1.jpg').write_bytes(b'bundled-copy')
        (bundled / 'blueprints' / 'bank-2.jpg').write_bytes(b'bundled-only')
        with mock.patch.object(server.app_paths, 'bundled_assets_dir', lambda: bundled):
            self.assertEqual(self.request('GET', '/blueprints/bank-1.jpg')[2], b'installed-copy')
            self.assertEqual(self.request('GET', '/blueprints/bank-2.jpg')[2], b'bundled-only')

    def test_installed_assets_win_and_ui_is_the_fallback(self):
        status, headers, body = self.request('GET', '/blueprints/bank-1.jpg')
        self.assertEqual(status, 200)
        self.assertEqual(body, b'installed-copy')
        self.assertEqual(headers['content-type'], 'image/jpeg')
        self.assertEqual(headers['cache-control'], 'no-cache')

        status, _, body = self.request('GET', '/blueprints/bank-2.jpg')
        self.assertEqual(status, 200)
        self.assertEqual(body, b'ui-only')

        status, headers, body = self.request('GET', '/operators/ash.png')
        self.assertEqual(status, 200)
        self.assertEqual(body, b'installed-icon')
        self.assertEqual(headers['content-type'], 'image/png')

    def test_bad_or_traversing_names_are_404_not_spa_shells(self):
        for path in (
            '/blueprints/%2e%2e/server.py',
            '/blueprints/../server.py',
            '/blueprints/..%5cserver.py',
            '/blueprints/Bank-1.jpg',
            '/blueprints/bank-1.png',
            '/blueprints/bank.jpg',
            '/operators/Ash.png',
            '/operators/ash.jpg',
            '/operators/../server.py',
        ):
            status, _, body = self.request('GET', path)
            self.assertEqual(status, 404, path)
            self.assertIn('error', json.loads(body))

    def test_missing_asset_is_404_even_though_the_spa_shell_exists(self):
        (self.ui / 'index.html').write_text('<!doctype html><title>shell</title>', encoding='utf-8')
        status, _, body = self.request('GET', '/blueprints/definitely-missing-1.jpg')
        self.assertEqual(status, 404)
        self.assertIn('error', json.loads(body))

    def test_head_returns_headers_without_a_body(self):
        status, headers, body = self.request('HEAD', '/blueprints/bank-1.jpg')
        self.assertEqual(status, 200)
        self.assertEqual(body, b'')
        self.assertEqual(headers['content-length'], str(len(b'installed-copy')))
        self.assertEqual(headers['content-type'], 'image/jpeg')

    def test_asset_status_is_public_but_install_requires_the_token(self):
        status, _, payload = self.request('GET', '/api/app/assets')
        self.assertEqual(status, 200)
        self.assertEqual(payload and json.loads(payload)['state'], 'ready')

        status, _, _ = self.request('POST', '/api/app/assets/install')
        self.assertEqual(status, 403)

        calls = []

        def start():
            calls.append(1)
            return self.installer.status()

        self.installer.start = start
        status, _, payload = self.request(
            'POST', '/api/app/assets/install', {'X-SRL-Token': 'test-token'}
        )
        self.assertEqual(status, 202)
        self.assertEqual(calls, [1])
        self.assertEqual(json.loads(payload)['state'], 'ready')

    def test_app_status_includes_the_asset_summary(self):
        status, _, payload = self.request('GET', '/api/app/status')
        self.assertEqual(status, 200)
        assets = json.loads(payload)['assets']
        self.assertEqual(assets['blueprints'], {'have': 1, 'expected': 1})
        self.assertEqual(assets['operators'], {'have': 1, 'expected': 1})


class BlueprintManifestTest(unittest.TestCase):
    def test_manifest_matches_the_shared_map_catalogue(self):
        import map3d
        expected = sum(len(meta['sheets']) for meta in map3d.MAPS.values())
        filenames = blueprint_filenames()
        self.assertEqual(len(filenames), expected)
        self.assertEqual(len(filenames), len(set(filenames)))
        self.assertIn('coastline-1.jpg', filenames)
        self.assertIn('bank-4.jpg', filenames)


if __name__ == '__main__':
    unittest.main()
