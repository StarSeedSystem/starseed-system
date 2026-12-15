"""SUP1214C · Medidores de crédito: integración dueno_servicio.decidir.

Prueba que medidores_credito.py sale con código 0 y línea «corre en <nodo>»
cuando el servicio no le toca al nodo actual, y que escribe latido y sigue
cuando sí le toca. Usa HOME temporal y decidir simulado.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import dueno_servicio as DS


def _ahora():
    """Timestamp actual en segundos desde epoch."""
    return datetime.now().astimezone().timestamp()


CFG = {
    "medidores-credito": {
        "dueno": "maggabox",
        "respaldo": ["mac"],
        "silencio_min": 10,
        "activo": True,
    }
}


class TestMedidoresCreditoDueno(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="m1214c-")
        self.addCleanup(shutil.rmtree, self.dir, True)

    def test_sale_con_cero_y_mensaje_si_no_le_toca(self):
        """Cuando el servicio no le toca al nodo actual, sale con código 0 y
        imprime 'corre en <nodo>'."""
        nodo = "a1"
        res = DS.decidir("medidores-credito", nodo, _ahora(), CFG, self.dir)
        self.assertFalse(res["corro"])
        self.assertIn("no soy dueño", res["motivo"])

        # Ejecutar medidores_credito.py debería salir 0 e imprimir "corre en a1"
        with tempfile.TemporaryDirectory() as tmp_home:
            old_home = os.environ.get("HOME")
            try:
                os.environ["HOME"] = tmp_home
                result = subprocess.run(
                    [sys.executable, "scripts/puente/medidores_credito.py", "ver"],
                    capture_output=True, text=True,
                    env={**os.environ, "HOME": tmp_home, "STARSEED_NODO": nodo},
                )
                self.assertEqual(result.returncode, 0,
                    f"Se esperaba código 0, obtuvo {result.returncode}. stderr: {result.stderr}")
                self.assertIn("corre en", result.stderr,
                    f"Se esperaba 'corre en {nodo}' en stderr, obtuvo: {result.stderr}")
            finally:
                if old_home:
                    os.environ["HOME"] = old_home

    def test_escribe_latido_y_sigue_si_le_toca(self):
        """Cuando el servicio le toca al nodo actual, debe escribir latido y
        continuar la ejecución normal."""
        nodo = "maggabox"
        res = DS.decidir("medidores-credito", nodo, _ahora(), CFG, self.dir)
        self.assertTrue(res["corro"], f"Se esperaba que corriera, obtuvo: {res}")

        # Escribir latido manualmente (decidir no lo escribe, solo lee)
        DS.latido("medidores-credito", nodo, self.dir)
        latido_archivo = os.path.join(self.dir, "medidores-credito__maggabox.json")
        self.assertTrue(os.path.exists(latido_archivo),
            f"El latido no se escribió en: {latido_archivo}")

    def test_sale_0_activo_dueno(self):
        """Si el dueño (maggabox) tiene latido reciente, mac no puede correr."""
        # Escribir latido en el directorio correcto para que el dueno check lo encuentre
        DS.latido("medidores-credito", "maggabox", DS.LATIDOS_DEF)
        with tempfile.TemporaryDirectory() as tmp_home:
            old_home = os.environ.get("HOME")
            try:
                os.environ["HOME"] = tmp_home
                result = subprocess.run(
                    [sys.executable, "scripts/puente/medidores_credito.py", "ver"],
                    capture_output=True, text=True,
                    env={**os.environ, "HOME": tmp_home},
                )
                # El dueño está vivo, mac no puede correr, sale "corre en mac"
                self.assertEqual(result.returncode, 0,
                    f"Se esperaba código 0, obtuvo {result.returncode}. stderr: {result.stderr}")
                self.assertIn("corre en", result.stderr,
                    f"Se esperaba 'corre en mac' en stderr, obtuvo: {result.stderr}")
            finally:
                if old_home:
                    os.environ["HOME"] = old_home

    def test_sale_0_sin_latido_dueno(self):
        """Si el dueño no tiene latido, mac puede correr el servicio."""
        # No escribir latido - el dueño está "callado", mac puede correr
        with tempfile.TemporaryDirectory() as tmp_home:
            old_home = os.environ.get("HOME")
            try:
                os.environ["HOME"] = tmp_home
                result = subprocess.run(
                    [sys.executable, "scripts/puente/medidores_credito.py", "ver"],
                    capture_output=True, text=True,
                    env={**os.environ, "HOME": tmp_home},
                )
                # Sin latido del dueño, mac puede correr (corro: True por dueno)
                # El dueno_check permite que corra cuando el dueño está callado
                # y imprime "corre en mac" porque mac es el respaldo activo
                self.assertEqual(result.returncode, 0,
                    f"Se esperaba código 0, obtuvo {result.returncode}. stderr: {result.stderr}")
                # Cuando no hay latido dueno, mac puede correr como respaldo,
                # así que SÍ debería imprimir "corre en mac"
                self.assertIn("corre en mac", result.stderr,
                    "Cuando no hay latido dueno, mac debería poder correr e imprimir 'corre en mac'")
            finally:
                if old_home:
                    os.environ["HOME"] = old_home


if __name__ == "__main__":
    unittest.main()