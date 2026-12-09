"""Pruebas para capacidades_nodos.py (NOD1206B): catálogo de capacidades de nodos."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import capacidades_nodos as CN


class CapacidadNodoTests(unittest.TestCase):
    def test_tiene_herramienta(self):
        cap = CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, ffmpeg="7.0")
        self.assertTrue(cap.tiene("blender"))
        self.assertTrue(cap.tiene("ffmpeg"))
        self.assertFalse(cap.tiene("manim"))
        self.assertFalse(cap.tiene("acestep"))

    def test_version_herramienta(self):
        cap = CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, ffmpeg="7.0")
        self.assertEqual(cap.version("blender"), "4.3.2")
        self.assertEqual(cap.version("ffmpeg"), "7.0")
        self.assertIsNone(cap.version("manim"))

    def test_orden_instalacion(self):
        cap_mac = CN.CapacidadNodo(nodo="mac", tipo="mac")
        cap_linux = CN.CapacidadNodo(nodo="maggabox", tipo="linux")
        orden_blender_mac = cap_mac.orden_instalacion("blender")
        orden_blender_linux = cap_linux.orden_instalacion("blender")
        orden_ffmpeg_mac = cap_mac.orden_instalacion("ffmpeg")
        orden_ffmpeg_linux = cap_linux.orden_instalacion("ffmpeg")
        orden_manim_mac = cap_mac.orden_instalacion("manim")
        orden_none = cap_mac.orden_instalacion("herramienta_inexistente")
        self.assertIsNotNone(orden_blender_mac)
        self.assertIn("brew install", orden_blender_mac or "")
        self.assertIsNotNone(orden_blender_linux)
        self.assertIn("snap install", orden_blender_linux or "")
        self.assertIsNotNone(orden_ffmpeg_mac)
        self.assertIn("brew install", orden_ffmpeg_mac or "")
        self.assertIsNotNone(orden_ffmpeg_linux)
        self.assertIn("apt install", orden_ffmpeg_linux or "")
        self.assertIsNotNone(orden_manim_mac)
        self.assertIn("pip install", orden_manim_mac or "")
        self.assertIsNone(orden_none)


class SondeoMacTests(unittest.TestCase):
    @mock.patch("capacidades_nodos.shutil.which", return_value="/usr/bin/blender")
    @mock.patch("capacidades_nodos._ejecutar")
    @mock.patch("capacidades_nodos.os.path.exists", return_value=True)
    def test_sondear_mac_detecta_blender(self, mock_exists, mock_ejecutar, mock_which):
        def side_effect(cmd, timeout=15):
            cmd_str = " ".join(cmd) if isinstance(cmd, list) else str(cmd)
            if "blender" in cmd_str.lower() and "--version" in cmd_str:
                return 0, "Blender 4.3.2"
            if "ffmpeg" in cmd_str:
                return 0, "ffmpeg version 7.0"
            if "manim" in cmd_str:
                return 0, "Manim Community v0.18.0"
            if "librosa" in cmd_str:
                return 0, "0.10.1"
            if "acestep" in cmd_str:
                return 1, ""
            if "claude" in cmd_str:
                return 0, "claude/1.0.0"
            if "gemini" in cmd_str:
                return 0, "gemini/1.0.0"
            return 1, ""
        mock_ejecutar.side_effect = side_effect

        mock_psutil = mock.MagicMock()
        mock_psutil.virtual_memory.return_value = mock.Mock(available=8*1024**3)
        mock_psutil.disk_usage.return_value = mock.Mock(free=100*1024**3)
        with mock.patch("capacidades_nodos.os.cpu_count", return_value=8), \
             mock.patch.dict("sys.modules", {"psutil": mock_psutil}):
            cap = CN._sondear_mac()

        self.assertEqual(cap.nodo, "mac")
        self.assertIsNotNone(cap.blender)
        if cap.blender:
            self.assertEqual(cap.blender["version"], "4.3.2")
        self.assertEqual(cap.ffmpeg, "ffmpeg version 7.0")
        self.assertEqual(cap.manim, "Manim Community v0.18.0")
        self.assertEqual(cap.librosa, "0.10.1")
        self.assertIsNone(cap.acestep)
        self.assertEqual(cap.claude_cli, "claude/1.0.0")
        self.assertEqual(cap.gemini_cli, "gemini/1.0.0")


class SondeoMaggaboxTests(unittest.TestCase):
    def test_sondear_maggabox_ssh_fn(self):
        def ssh_fn(cmd, **kw):
            cmd_str = " ".join(cmd) if isinstance(cmd, list) else str(cmd)
            if "nproc" in cmd_str:
                return 0, "4"
            elif "free -m" in cmd_str:
                return 0, "2048"
            elif "df -BG" in cmd_str:
                return 0, "50"
            elif "blender" in cmd_str:
                return 0, "Blender 5.2.3"
            elif "ffmpeg" in cmd_str:
                return 0, "ffmpeg version 6.0"
            elif "manim" in cmd_str:
                return 0, "Manim Community v0.17.0"
            elif "librosa" in cmd_str:
                return 0, "0.10.0"
            elif "acestep" in cmd_str:
                return 1, ""
            elif "claude" in cmd_str:
                return 0, "claude/1.0.0"
            elif "gemini" in cmd_str:
                return 0, "gemini/1.0.0"
            return 1, ""
        cap = CN._sondear_maggabox(ssh_fn)
        self.assertEqual(cap.nodo, "maggabox")
        self.assertEqual(cap.nucleos, 4)
        self.assertEqual(cap.ram_libre_mb, 2048)
        self.assertEqual(cap.disco_libre_gb, 50.0)
        self.assertIsNotNone(cap.blender)
        if cap.blender:
            self.assertEqual(cap.blender["version"], "5.2.3")
        self.assertEqual(cap.ffmpeg, "ffmpeg version 6.0")
        self.assertEqual(cap.manim, "Manim Community v0.17.0")
        self.assertEqual(cap.librosa, "0.10.0")
        self.assertIsNone(cap.acestep)
        self.assertEqual(cap.claude_cli, "claude/1.0.0")
        self.assertEqual(cap.gemini_cli, "gemini/1.0.0")


class SondeoA1Tests(unittest.TestCase):
    def test_sondear_a1_ssh_fn(self):
        def ssh_fn(cmd, timeout=15):
            if cmd == "nproc":
                return 0, "8"
            elif "free -m" in cmd:
                return 0, "4096"
            elif "df -BG" in cmd:
                return 0, "100"
            elif cmd == "blender --version":
                return 0, "Blender 4.2.0"
            elif cmd == "ffmpeg -version":
                return 0, "ffmpeg version 7.0"
            elif cmd == "python3 -m manim --version":
                return 0, "Manim Community v0.18.0"
            elif "librosa" in cmd:
                return 0, "0.10.1"
            elif "acestep" in cmd:
                return 1, ""
            elif cmd == "claude --version":
                return 0, "claude/1.0.0"
            elif cmd == "gemini --version":
                return 0, "gemini/1.0.0"
            return 1, ""
        cap = CN._sondear_a1(ssh_fn)
        self.assertEqual(cap.nodo, "a1")
        self.assertEqual(cap.nucleos, 8)
        self.assertEqual(cap.ram_libre_mb, 4096)
        self.assertEqual(cap.disco_libre_gb, 100.0)
        self.assertIsNotNone(cap.blender)
        if cap.blender:
            self.assertEqual(cap.blender["version"], "4.2.0")
        self.assertEqual(cap.ffmpeg, "ffmpeg version 7.0")
        self.assertEqual(cap.manim, "Manim Community v0.18.0")
        self.assertEqual(cap.librosa, "0.10.1")
        self.assertIsNone(cap.acestep)
        self.assertEqual(cap.claude_cli, "claude/1.0.0")
        self.assertEqual(cap.gemini_cli, "gemini/1.0.0")


class FiltrarTests(unittest.TestCase):
    def setUp(self):
        self.nodos = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, ffmpeg="7.0",
                                     nucleos=8, ram_libre_mb=8192, disco_libre_gb=100.0),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender={"version": "5.2.3"},
                                          nucleos=4, ram_libre_mb=3072, disco_libre_gb=50.0),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", blender={"version": "4.2.0"}, ffmpeg="7.0",
                                    nucleos=8, ram_libre_mb=6144, disco_libre_gb=200.0),
            "cloudroom": CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10, ram_libre_mb=8192, disco_libre_gb=50.0),
        }

    def test_filtrar_por_herramienta_blender(self):
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["blender"])
        self.assertEqual(len(candidatos), 3)
        # Ordenado por RAM libre descendente: mac (8192), a1 (6144), maggabox (3072)
        self.assertEqual([c.nodo for c in candidatos], ["mac", "a1", "maggabox"])

    def test_filtrar_por_herramienta_ffmpeg(self):
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["ffmpeg"])
        self.assertEqual(len(candidatos), 2)
        self.assertEqual([c.nodo for c in candidatos], ["mac", "a1"])

    def test_filtrar_por_herramienta_multiples(self):
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["blender", "ffmpeg"])
        self.assertEqual(len(candidatos), 2)
        self.assertEqual([c.nodo for c in candidatos], ["mac", "a1"])

    def test_filtrar_herramienta_inexistente(self):
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["acestep"])
        self.assertEqual(len(candidatos), 0)

    def test_mejor_nodo_para(self):
        mejor = CN.mejor_nodo_para(self.nodos, ["blender"])
        self.assertIsNotNone(mejor)
        if mejor:
            self.assertEqual(mejor.nodo, "mac")  # mac tiene más RAM
        mejor = CN.mejor_nodo_para(self.nodos, ["ffmpeg"])
        self.assertIsNotNone(mejor)
        if mejor:
            self.assertEqual(mejor.nodo, "mac")
        mejor = CN.mejor_nodo_para(self.nodos, ["acestep"])
        self.assertIsNone(mejor)

    def test_filtrar_sin_necesita(self):
        candidatos = CN.filtrar_por_herramienta(self.nodos, [])
        self.assertEqual(len(candidatos), 4)


class GuardarCargarTests(unittest.TestCase):
    def test_guardar_y_cargar(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            datos = {"nodos": {
                "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, nucleos=8,
                                         ram_libre_mb=8192, disco_libre_gb=100.0, actualizado=1000.0).__dict__
            }, "actualizado": 1000.0}
            CN.guardar_capacidades(datos, ruta)
            cargado = CN.cargar_capacidades(ruta)
            self.assertEqual(cargado["nodos"]["mac"]["nucleos"], 8)
            self.assertEqual(cargado["nodos"]["mac"]["blender"]["version"], "4.3.2")

    def test_capacidades_vigentes_con_caducidad(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            ahora = 100000.0
            caducidad = CN.CADUCIDAD_S  # 6 horas = 21600s
            datos = {"nodos": {
                "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", nucleos=8, ram_libre_mb=8192,
                                         disco_libre_gb=100.0, actualizado=ahora - 1000).__dict__,  # 1000s atrás, vigente
                "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", nucleos=4, ram_libre_mb=4096,
                                        disco_libre_gb=50.0, actualizado=ahora - caducidad - 1000).__dict__,  # >6h atrás, caducado
            }, "actualizado": ahora}
            CN.guardar_capacidades(datos, ruta)
            vigentes = CN.capacidades_vigentes(ruta, ahora=ahora)
            self.assertIn("mac", vigentes)
            self.assertNotIn("a1", vigentes)


class MainTests(unittest.TestCase):
    @mock.patch("capacidades_nodos.sondear_todos")
    def test_main_actualizar(self, mock_sondear):
        mock_sondear.return_value = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", nucleos=8),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", nucleos=4),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", nucleos=8),
            "cloudroom": CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10),
        }
        with mock.patch("capacidades_nodos.guardar_capacidades"):
            self.assertEqual(CN.main(["actualizar"]), 0)

    def test_main_filtrar(self):
        with mock.patch("capacidades_nodos.capacidades_vigentes") as mock_vigentes:
            mock_vigentes.return_value = {
                "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, nucleos=8, ram_libre_mb=8192),
                "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender={"version": "5.2.3"}, nucleos=4, ram_libre_mb=3072),
            }
            self.assertEqual(CN.main(["filtrar", "blender"]), 0)

    def test_main_mejor(self):
        with mock.patch("capacidades_nodos.capacidades_vigentes") as mock_vigentes:
            mock_vigentes.return_value = {
                "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, nucleos=8, ram_libre_mb=8192),
                "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender={"version": "5.2.3"}, nucleos=4, ram_libre_mb=3072),
            }
            self.assertEqual(CN.main(["mejor", "blender"]), 0)


if __name__ == "__main__":
    unittest.main()
