import unittest
from unittest import mock
from unittest.mock import MagicMock, Mock

from run_local import already_serving, supervise


class LocalLauncherTests(unittest.TestCase):
    def test_existing_server_is_detected(self):
        with mock.patch('run_local.urlopen') as open_url:
            open_url.return_value.__enter__.return_value.status = 200
            self.assertTrue(already_serving())
    def launch(self, exits, times):
        processes = []
        for code in exits:
            child = MagicMock()
            child.__enter__.return_value = child
            child.wait.return_value = code
            processes.append(child)
        spawn = Mock(side_effect=processes)
        wait = Mock()
        result = supervise(['server'], Mock(), spawn=spawn, clock=Mock(side_effect=times), wait=wait)
        return result, [call.args[0] for call in wait.call_args_list]

    def test_clean_exit_stays_stopped_and_long_run_resets_delay(self):
        self.assertEqual(self.launch([1, 1, 1, 0], [0, 1, 2, 3, 5, 70, 71]), (0, [1, 2, 1]))

    def test_repeated_startup_failure_stops(self):
        self.assertEqual(self.launch([1] * 5, range(10)), (1, [1, 2, 4, 8]))
        self.assertEqual(self.launch([1] * 6, [0, *range(60, 71)]), (1, [1, 1, 2, 4, 8]))
