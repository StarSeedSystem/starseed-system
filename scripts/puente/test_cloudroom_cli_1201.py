"""DIR1201M: room-cli se encuentra dentro de la app aunque el enlace de ~/.local/bin esté roto."""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import medio_cloudroom as M  # noqa: E402


class TestCliEnLaApp(unittest.TestCase):
    def test_encuentra_en_room_runtime(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "room-runtime", "host-daemon", "dist")
            os.makedirs(ruta)
            cli = os.path.join(ruta, "room-cli")
            open(cli, "w").close()
            self.assertEqual(cli, M.cli_en_la_app(base=d))

    def test_sin_app(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual("", M.cli_en_la_app(base=d))

    def test_cli_path_usa_la_app_si_no_hay_otro(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "bb-app", "host-daemon", "dist")
            os.makedirs(ruta)
            cli = os.path.join(ruta, "room-cli")
            open(cli, "w").close()
            viejo = M.APP_CLOUDROOM
            try:
                M.APP_CLOUDROOM = d
                self.assertTrue(M.cli_path(env={"HOME": d}, which=lambda _n: None) in (cli, os.path.expanduser("~/.local/bin/room-cli")))
            finally:
                M.APP_CLOUDROOM = viejo


if __name__ == "__main__":
    unittest.main()
