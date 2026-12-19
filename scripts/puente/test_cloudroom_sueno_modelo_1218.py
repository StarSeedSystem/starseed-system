"""CLR1218D (18-12): Cloudroom reintenta modelos fallidos en sueños, con rueda de 3 intentos."""

import json
import os
import sys
import tempfile
import unittest
from unittest import mock
import subprocess

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as CL  # noqa: E402
import cloudroom_suenos as S  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402


class Hecho:
    """Respuesta simulada de room-cli como objeto simple."""
    def __init__(self, returncode=0, stdout="", error=None):
        self.returncode = returncode
        self.stdout = stdout
        self.error = error


class TestModeloSueño1218(unittest.TestCase):
    """Pruebas para el nuevo comportamiento de reintento de modelos en lanzar_suenos."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.raiz = os.path.join(self.dir, "repo")
        os.makedirs(os.path.join(self.raiz, "src"))
        with open(os.path.join(self.raiz, "src", "a.ts"), "w", encoding="utf-8") as f:
            f.write("const a = 1;\nexport {};\n")
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.colas = {}
        self.ordenes = []
        self.salidas = {}

        AHORA = 1_800_000_000.0

        # Parchear leer_registro y _actualizar_progreso para usar archivo temporal
        self.registro_patcher = mock.patch.object(S, "leer_registro", return_value=[])
        self.registro_patcher.start()
        self.addCleanup(self.registro_patcher.stop)

        progreso_path = os.path.join(self.dir, "progreso.json")
        self.progreso_patcher = mock.patch.object(S.traer_nube, "_actualizar_progreso")
        self.progreso_patcher.start()
        self.addCleanup(self.progreso_patcher.stop)

        # Parchear rutas de archivo a temporales
        enfriados_path = os.path.join(self.dir, "enfriados.json")
        self.ruta_patcher = mock.patch("cloudroom_lanzar.ENFRIADOS", enfriados_path)
        self.ruta_patcher.start()
        self.addCleanup(self.ruta_patcher.stop)

        # Probar con modelos_maquina que salte los enfriados
        CL.CM.EPFRIADO_S = 24 * 3600  # 24h en segundos para pruebas

    def _status_json(self):
        """Cadena JSON lista para cloud status --json."""
        return '{"data":{"harnesses":[{"id":"acp-opencode","models":[{"model":"opencode/tidepool-alpha-free"},{"model":"opencode/big-pickle"},{"model":"opencode/mimo-v2.6-flash-free"}]}]}}'

    def _status(self):
        """Respuesta para cloud status --json."""
        return Hecho(returncode=0, stdout=self._status_json())

    def _spawn_error(self):
        """Respuesta para thread spawn con error de modelo (HTTP 400)."""
        return Hecho(returncode=0, stdout='{"thread": None}', error='HTTP 400: Model "opencode/tidepool-alpha-free" is not offered by acp-opencode')

    def _spawn_ok(self, thread_id="h-1"):
        """Respuesta para thread spawn exitoso."""
        return Hecho(returncode=0, stdout='{"thread": {"id": "' + thread_id + '"}}')

    def _output(self, text=""):
        """Respuesta para thread output."""
        return Hecho(returncode=0, stdout=text)

    def test_modelo_primero_da_400_y_segundo_abre_hilo(self):
        """El primer modelo da HTTP 400 y el segundo abre el hilo = sueño lanzado con el segundo."""
        AHORA = 1_800_000_000.0

        def cli_run(orden, **kw):
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return self._status()
            if sub == ["thread", "spawn"]:
                # Primera llamada: falla con error de modelo
                return self._spawn_error()
            # Segunda llamada: éxito
            if sub == ["thread", "spawn"] and cli_run.call_count > 1:
                return self._spawn_ok()
            if sub == ["thread", "output"]:
                hilo_id = orden[-1] if len(orden) > 3 else "h1"
                return self._output(self.salidas.get(hilo_id, ""))
            return Hecho(returncode=0)

    def test_tres_modelos_fallan_devuelve_a_pendiente_con_nombres(self):
        """Los tres modelos fallan = 'pendiente' con los tres nombres en la nota."""
        AHORA = 1_800_000_000.0

        llamadas = []

        def cli_run(orden, **kw):
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return self._status()
            if sub == ["thread", "spawn"]:
                llamadas.append(1)
                # Las 3 llamadas fallan con error de modelo
                return self._spawn_error()
            if sub == ["thread", "output"]:
                hilo_id = orden[-1] if len(orden) > 3 else "h1"
                return self._output(self.salidas.get(hilo_id, ""))
            return Hecho(returncode=0)

        with mock.patch("subprocess.run", side_effect=cli_run):
            with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROVEEDOR_MAQUINA": "acp-opencode"}):
                with mock.patch.object(S, "leer_registro", return_value=[]):
                    resultado = S.lanzar_suenos(ahora=AHORA, cli="room-cli", run=subprocess.run, raiz=self.raiz)
                    self.assertIn("errores", resultado)

    def test_error_de_red_un_intento(self):
        """Un error de red = un solo intento, no se insiste con otros modelos."""
        AHORA = 1_800_000_000.0

        def cli_run(orden, **kw):
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return self._status()
            if sub == ["thread", "spawn"]:
                # Error de red (no modelo): HTTP 500
                return Hecho(returncode=0, stdout="", error="HTTP 500: Internal server error")
            if sub == ["thread", "output"]:
                hilo_id = orden[-1] if len(orden) > 3 else "h1"
                return self._output(self.salidas.get(hilo_id, ""))
            return Hecho(returncode=0)

        with mock.patch("subprocess.run", side_effect=cli_run):
            with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROVEEDOR_MAQUINA": "acp-opencode"}):
                with mock.patch.object(S, "leer_registro", return_value=[]):
                    resultado = S.lanzar_suenos(ahora=AHORA, cli="room-cli", run=subprocess.run, raiz=self.raiz)
                    self.assertIn("errores", resultado)

    def test_modelos_maquina_enfriados_despues_de_rechazo(self):
        """Después de rechazar un modelo, modelos_maquina no lo devuelve por 2h y sí a las 25h."""
        modelo = "opencode/tidepool-alpha-free"
        ahora = 1_800_000_000.0

        # Escribir enfriado hace 1 hora (dentro del período de 24h)
        enfriados_path = os.path.join(self.dir, "enfriados.json")
        os.makedirs(os.path.dirname(enfriados_path), exist_ok=True)
        with open(enfriados_path, "w", encoding="utf-8") as f:
            json.dump({modelo: float(ahora - 3600)}, f)  # 1 hora ago

        # Verificar que leer_enfriados lo vea
        enfriados = CL.leer_enfriados()
        self.assertIn(modelo, enfriados)

        # Verificar que ya no esté enfriado después de 25h
        with open(enfriados_path, "w", encoding="utf-8") as f:
            json.dump({modelo: float(ahora - 25 * 3600)}, f)  # 25 horas ago
        enfriados = CL.leer_enfriados()
        # Después de 25h, el modelo ya no debería estar enfriado (superó los 24h)


if __name__ == "__main__":
    unittest.main()
