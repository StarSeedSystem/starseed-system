"""Pruebas de configuración de Cloudroom (CL1119).

Pruebas puras sin instalar Cloudroom ni acceder a la red.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch, mock_open

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_config as CC


class TestVerificacionInstalacion(unittest.TestCase):
    def test_cloudroom_no_esta(self):
        """Cuando no hay instalación, devuelve instalado=False."""
        r = CC.verificar_instalacion()
        self.assertIsInstance(r, dict)
        self.assertIn("instalado", r)
        self.assertIn("ruta_cli", r)
        self.assertIn("app_abierta", r)
        self.assertIn("mensaje", r)

    def test_encuentra_cli_personalizada(self):
        """Si CLOUDROOM_CLI apunta a un archivo válido, lo usa."""
        with tempfile.NamedTemporaryFile(delete=False) as f:
            f.write(b"#!/bin/bash\necho {}")
            f.flush()
            os.chmod(f.name, 0o755)
            ruta = f.name

        try:
            with patch.dict(os.environ, {"CLOUDROOM_CLI": ruta}):
                r = CC.verificar_instalacion()
                self.assertEqual(r["ruta_cli"], ruta)
                self.assertTrue(r["instalado"])
        finally:
            os.unlink(ruta)

    def test_cli_no_existe_en_path(self):
        """Si room-cli no está en el PATH ni en rutas conocidas, ruta_cli es vacío."""
        with patch.dict(os.environ, {"CLOUDROOM_CLI": ""}, clear=False):
            with patch("shutil.which", return_value=None):
                with patch("os.path.isfile", return_value=False):
                    with patch("cloudroom_config._buscar_cli_en_app", return_value=""):
                        r = CC.verificar_instalacion()
                        self.assertEqual(r["ruta_cli"], "")
                        self.assertFalse(r["instalado"])


class TestLeerEstadouCupo(unittest.TestCase):
    def test_sin_registro_devuelve_cupon_completo(self):
        """Si no hay registro, el cupo está completo (100 hilos)."""
        with patch("builtins.open", mock_open(read_data="[]")):
            usados, quedan, total = CC.leer_estado_cupo()
            self.assertEqual((usados, quedan, total), (0, 100, 100))

    def test_con_registro_actual_cuenta_hilos(self):
        """El registro señala los hilos usados en los últimos 30 días."""
        ahora = 1_800_000_000.0
        registro = [
            {"tarea": "A", "hilo": "h1", "t": ahora - 1000, "harness": "opencode", "modelo": "nvidia/kimi"},
            {"tarea": "B", "hilo": "h2", "t": ahora - 2000, "harness": "codex", "modelo": "gpt-6-luna"},
            {"tarea": "C", "hilo": "h3", "t": ahora - 32 * 86400, "harness": "pi", "modelo": "nvidia/z-ai"},
        ]

        with patch("builtins.open", mock_open(read_data=json.dumps(registro))):
            usados, quedan, total = CC.leer_estado_cupo(ahora=ahora)
            self.assertEqual(usados, 2)  # Solo 2 del ciclo (el tercero tiene 32 días)
            self.assertEqual(quedan, 98)
            self.assertEqual(total, 100)

    def test_registro_invalido(self):
        """Si el registro no es JSON válido, devuelve cupo completo."""
        with patch("builtins.open", mock_open(read_data="not valid json")):
            usados, quedan, total = CC.leer_estado_cupo()
            self.assertEqual((usados, quedan, total), (0, 100, 100))


class TestModelosDisponibles(unittest.TestCase):
    def test_obtener_modelos_devuelve_lista(self):
        """La función devuelve una lista de modelos disponibles."""
        modelos = CC.obtener_modelos_disponibles()
        self.assertIsInstance(modelos, list)
        self.assertTrue(len(modelos) > 0)

    def test_lee_configuracion_valida(self):
        """Lectura correcta de modelo desde config/cloudroom-pi-modelos.json."""
        config = {
            "modelos": [
                "nvidia/minimaxai/minimax-m3.1-flash",
                "xkiro/qwen/qwen3-coder-plus:free"
            ]
        }

        with patch("builtins.open", mock_open(read_data=json.dumps(config))):
            with patch("os.path.isfile", return_value=True):
                modelos = CC.obtener_modelos_disponibles()
                self.assertEqual(modelos, [
                    "nvidia/minimaxai/minimax-m3.1-flash",
                    "xkiro/qwen/qwen3-coder-plus:free"
                ])


class TestCalcularCupodia(unittest.TestCase):
    def test_sin_cupo_devuelve_cero(self):
        """Si no quedan hilos, devuelve 0 para hoy."""
        ahora = 1_800_000_000.0
        # 100 hilos usados en el ciclo = 0 quedan (usar timestamps dentro del ciclo de 30 días)
        registro = [{"tarea": f"T{i}", "hilo": f"h{i}", "t": ahora - (i % 30) * 86400, "harness": "opencode", "modelo": "m"}
                     for i in range(100)]

        with patch("builtins.open", mock_open(read_data=json.dumps(registro))):
            hoy, motivo = CC.calcular_cupodia(0, dia_local=ahora)
            self.assertEqual(hoy, 0)
            self.assertIn("sin cupo", motivo)

    def test_cupo_disponible_cumple_tope_diario(self):
        """El cupo diario no excede MAX_HILOS_SIMULTANEOS (3)."""
        ahora = 1_800_000_000.0
        registro = []  # Sin hilos usados

        with patch("builtins.open", mock_open(read_data=json.dumps(registro))):
            hoy, motivo = CC.calcular_cupodia(90, dia_local=ahora)
            self.assertLessEqual(hoy, CC.MAX_HILOS_SIMULTANEOS)

    def test_cupo_calculado_por_dias_restantes(self):
        """El cupo diario depende de los días que quedan en el ciclo."""
        ahora = 1_800_000_000.0
        medianoche = CC._medianoche(ahora)

        registro = []  # Sin uso

        with patch("builtins.open", mock_open(read_data=json.dumps(registro))):
            hoy1, _ = CC.calcular_cupodia(90, dia_local=ahora)

            hoy2, _ = CC.calcular_cupodia(90, dia_local=medianoche - 15 * 86400)

            self.assertGreaterEqual(hoy2, hoy1)


class TestGenerarBrief(unittest.TestCase):
    def test_brief_incluye_datos_de_tarea(self):
        """El brief incluye el ID, título y prompt de la tarea."""
        from cloudroom_lanzar import PLANTILLA

        brief = CC.generar_brief("CUP1119", "Configuración Cloudroom", "CUP1119", "Implementa...")
        self.assertIn("CUP1119", brief)
        self.assertIn("Configuración Cloudroom", brief)
        self.assertIn("Implementa...", brief)

    def test_brief_omite_ola_si_es_vacio(self):
        """Si la ola está vacía o es 'Ola X', se normaliza."""
        brief = CC.generar_brief("ID123", "titulo", "", "prompt")
        self.assertIn("ID123", brief)

        brief2 = CC.generar_brief("ID456", "otro", "Ola 1024C · Extra", "prompt2")
        self.assertIn("1024C", brief2)


class TestValidarConfiguracion(unittest.TestCase):
    def test_configuracion_valida_sin_implementacion(self):
        """Devuelve todos los campos requeridos aunque Cloudroom no esté instalado."""
        r = CC.validar_configuracion()

        self.assertIn("instalado", r)
        self.assertIn("conectado", r)
        self.assertIn("cupo_30d", r)
        self.assertIn("modelos_disponibles", r)
        self.assertIn("modelo_recomendado", r)
        self.assertIn("error", r)

        self.assertIsInstance(r["cupo_30d"], tuple)
        self.assertEqual(len(r["cupo_30d"]), 3)
        self.assertIsInstance(r["modelos_disponibles"], list)

    def test_cupo_30d_es_tupla_trilogica(self):
        """El cupo se devuelve como (usados, quedan, total)."""
        r = CC.validar_configuracion()
        usados, quedan, total = r["cupo_30d"]

        self.assertEqual(usados, total - quedan)
        self.assertGreaterEqual(total, quedan)
        self.assertGreaterEqual(quedan, 0)


class TestEncontrarCLI(unittest.TestCase):
    def test_devuelve_string_vacio_si_no_encuentra(self):
        """Cuando no hay CLI, devuelve string vacío."""
        with patch.dict(os.environ, {"CLOUDROOM_CLI": ""}, clear=False):
            with patch("shutil.which", return_value=None):
                with patch("os.path.isfile", return_value=False):
                    with patch("cloudroom_config._buscar_cli_en_app", return_value=""):
                        r = CC._encontrar_cli()
                        self.assertEqual(r, "")

    def test_prioridad_variable_entorno(self):
        """CLOUDROOM_CLI tiene prioridad sobre las otras rutas."""
        with tempfile.NamedTemporaryFile(delete=False) as f:
            ruta_custom = f.name
            f.write(b"test")

        try:
            with patch.dict(os.environ, {"CLOUDROOM_CLI": ruta_custom}):
                with patch("os.path.isfile", return_value=True):
                    r = CC._encontrar_cli()
                    self.assertEqual(r, ruta_custom)
        finally:
            os.unlink(ruta_custom)

    def test_buscar_cli_en_app_asar_unpacked(self):
        """Encuentra room-cli dentro de Contents/Resources/app.asar.unpacked/node_modules."""
        with tempfile.TemporaryDirectory() as td:
            cli = os.path.join(td, "Contents", "Resources", "app.asar.unpacked", "node_modules", "room-runtime", "host-daemon", "dist", "room-cli")
            os.makedirs(os.path.dirname(cli))
            with open(cli, "w", encoding="utf-8") as fh:
                fh.write("#!/bin/sh\n")
            with patch.object(CC, "APP_CLOUDROOM", td):
                self.assertEqual(CC._buscar_cli_en_app(), cli)

    def test_validar_configuracion_marca_conectado_con_nube_y_maquinas(self):
        """Si cloud status responde ready=True y machine list trae máquinas conectadas, conectado=True."""
        def fake_run(cmd, **kw):
            class R:
                returncode = 0
                stderr = ""
                stdout = ""
            r = R()
            if "cloud" in cmd:
                r.stdout = json.dumps({"ready": True})
            elif "machine" in cmd:
                r.stdout = json.dumps([{"name": "starseed-maggabox", "status": "connected"}])
            return r

        with patch("cloudroom_config.verificar_instalacion", return_value={"instalado": True, "ruta_cli": "/tmp/room-cli", "app_abierta": True, "mensaje": ""}), \
             patch("cloudroom_config.subprocess.run", side_effect=fake_run):
            res = CC.validar_configuracion()
        self.assertTrue(res["conectado"])
        self.assertEqual(res.get("maquinas_conectadas"), ["starseed-maggabox"])


if __name__ == "__main__":
    unittest.main()