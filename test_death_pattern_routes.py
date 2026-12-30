import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import server


class DeathPatternRouteTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        temp = Path(self._tmp.name)
        self.root = temp / "root"
        self.root.mkdir()
        self.parser = temp / "fake_parser.py"
        self.parser.write_text("", encoding="utf-8")
        library = server.ReplayLibrary(self.root, parser=self.parser, cache_dir=temp / "cache")
        self.srv = server.create_server("127.0.0.1", 0, library, None)
        self.srv.quiet = True
        thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._close, thread)
        self.port = self.srv.server_address[1]
        self.token = self.srv.app_token
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def _close(self, thread):
        self.srv.shutdown()
        self.srv.server_close()
        thread.join(timeout=5)

    def request(self, method, path, token=None):
        headers = {"X-SRL-Token": token} if token is not None else {}
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=headers)
        try:
            with self.opener.open(req, timeout=20) as response:
                return response.status, json.loads(response.read() or b"null")
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read() or b"null")

    def test_get_requires_player_and_does_not_echo_profile_ids(self):
        status, body = self.request("GET", "/api/coaching/death-patterns")
        self.assertEqual(status, 400)
        status, body = self.request("GET", "/api/coaching/death-patterns?player=Me")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["identity"]["status"], "name")
        self.assertEqual(body["matches"]["total"], 0)
        status, body = self.request("GET", "/api/coaching/death-patterns?player=Me&profile=secret-profile")
        self.assertEqual(status, 200, body)
        # Nothing analysed contradicts the profile, so no alert is raised.
        self.assertEqual(body["identity"]["status"], "name")
        self.assertNotIn("secret-profile", json.dumps(body))
        self.assertEqual(body["patterns"], [])

    def test_analyse_post_requires_the_session_token(self):
        status, body = self.request("POST", "/api/coaching/death-patterns/analyse")
        self.assertEqual((status, body.get("code")), (403, "token_required"))
        status, body = self.request("POST", "/api/coaching/death-patterns/analyse", token="wrong")
        self.assertEqual((status, body.get("code")), (403, "token_required"))
        status, body = self.request("POST", "/api/coaching/death-patterns/analyse", token=self.token)
        self.assertEqual(status, 202, body)
        self.assertEqual(body["state"], "done")

    def test_methods_and_unknown_paths(self):
        self.assertEqual(self.request("GET", "/api/coaching/death-patterns/analyse")[0], 405)
        self.assertEqual(self.request("POST", "/api/coaching/death-patterns?player=Me", token=self.token)[0], 405)
        self.assertEqual(self.request("GET", "/api/coaching/unknown")[0], 404)


if __name__ == "__main__":
    unittest.main()
