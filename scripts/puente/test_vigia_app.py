"""VIG0101A · el vigía de StarSeed OS: qué es una caída, cuánto espera y qué hace con procesos de verdad."""
import importlib.util
import os
import signal
import stat
import subprocess
import sys
import tempfile
import time
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../deploy/nodo/vigia-app.py")
_spec = importlib.util.spec_from_file_location("vigia_app", RUTA)
V = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(V)


class Decisiones(unittest.TestCase):
    def test_solo_una_caida_se_reabre(self):
        for codigo in (1, 134, -signal.SIGKILL, -signal.SIGSEGV, -signal.SIGABRT):
            self.assertTrue(V.se_cayo(codigo), codigo)
        for codigo in (0, -signal.SIGTERM, -signal.SIGINT, -signal.SIGHUP):
            self.assertFalse(V.se_cayo(codigo), codigo)

    def test_cinco_caidas_seguidas_descansan(self):
        self.assertEqual(V.espera([0, 1, 2, 3], 3), V.ESPERA_REABRIR_S)
        self.assertEqual(V.espera([0, 1, 2, 3, 4], 4), V.DESCANSO_S)
        self.assertEqual(V.espera([0, 1, 2, 3, 2000], 2000), V.ESPERA_REABRIR_S)


@unittest.skipUnless(sys.platform.startswith("linux"), "el vigía es de Linux")
class ConProcesos(unittest.TestCase):
    """La app de mentira anota cada apertura y hace lo que diga la línea que le toca del plan."""

    def correr(self, plan, durante=None):
        with tempfile.TemporaryDirectory() as d:
            app = os.path.join(d, V.PROCESO)
            with open(app, "w") as f:
                # Con `#!/bin/sh`, el nombre del proceso es el del archivo, como en la app real.
                f.write('#!/bin/sh\ncd "%s"; echo x >>veces; n=$(wc -l <veces)\n' % d)
                f.write('case "$(sed -n "${n}p" plan)" in\n cae) kill -9 $$;;\n falla) exit 3;;\n'
                        ' actualiza) "$0" & exit 0;;\n vive) sleep 1; exit 0;;\n larga) while :; do sleep 0.1; done;;\nesac\n')
            os.chmod(app, os.stat(app).st_mode | stat.S_IXUSR)
            with open(os.path.join(d, "plan"), "w") as f:
                f.write("\n".join(plan) + "\n")
            env = {**os.environ, "HOME": d, "DISPLAY": "", "VIGIA_ESPERA_REABRIR_S": "0.1", "VIGIA_ESPERA_COPIA_S": "5"}
            p = subprocess.Popen([sys.executable, RUTA, app], env=env)
            try:
                if durante:
                    durante(p.pid)
                self.assertEqual(p.wait(timeout=20), 0)
            finally:
                p.kill()
                p.wait()
            with open(os.path.join(d, "veces")) as f:
                return len(f.readlines())

    def test_se_reabre_tras_caer_y_no_tras_cerrarla(self):
        self.assertEqual(self.correr(["cae", "falla", "vive"]), 3)

    def test_cerrada_a_la_primera_no_se_reabre(self):
        self.assertEqual(self.correr(["vive"]), 1)

    def test_sigue_a_la_copia_que_abre_al_actualizarse(self):
        self.assertEqual(self.correr(["actualiza", "cae", "vive"]), 3)

    def test_con_sigterm_no_se_reabre(self):
        def terminar(vigia):
            for _ in range(100):
                hijos = subprocess.run(["pgrep", "-P", str(vigia), "-x", V.PROCESO], capture_output=True, text=True).stdout.split()
                if hijos:
                    time.sleep(0.3)
                    os.kill(int(hijos[0]), signal.SIGTERM)
                    return
                time.sleep(0.1)
            self.fail("no se abrió")
        self.assertEqual(self.correr(["larga"], terminar), 1)


if __name__ == "__main__":
    unittest.main()
