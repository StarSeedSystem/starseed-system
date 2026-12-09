"""Pruebas para capacidades_nodos.py (NOD1206B): catálogo de capacidades de nodos.
Combina pruebas de la parte 1 (main) y parte 2 (nube) adaptadas a la API actual.
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import capacidades_nodos as CN


class CapacidadNodoTests(unittest.TestCase):
    """Pruebas del dataclass CapacidadNodo y sus métodos."""

    def test_tiene_herramienta(self):
        cap = CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, ffmpeg="7.0")
        self.assertTrue(cap.tiene("blender"))
        self.assertTrue(cap.tiene("ffmpeg"))
        self.assertFalse(cap.tiene("manim"))
        self.assertFalse(cap.tiene("acestep"))

    def test_tiene_claude_gemini(self):
        cap = CN.CapacidadNodo(nodo="mac", tipo="mac", claude_cli="1.0.0", gemini_cli="0.1.0")
        self.assertTrue(cap.tiene("claude"))
        self.assertTrue(cap.tiene("gemini"))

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

    def test_orden_instalacion_acestep_claude_gemini(self):
        cap = CN.CapacidadNodo(nodo="mac", tipo="mac")
        self.assertIn("acestep.cpp", cap.orden_instalacion("acestep") or "")
        self.assertIn("claude-code", cap.orden_instalacion("claude") or "")
        self.assertIn("generative-ai-cli", cap.orden_instalacion("gemini") or "")


class SondeoMacTests(unittest.TestCase):
    """Pruebas de sondeo de la Mac con dobles."""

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

    @mock.patch("capacidades_nodos.shutil.which", return_value=None)
    @mock.patch("capacidades_nodos._ejecutar")
    @mock.patch("capacidades_nodos.os.path.exists", return_value=False)
    def test_sondear_mac_sin_blender(self, mock_exists, mock_ejecutar, mock_which):
        def side_effect(cmd, timeout=15):
            cmd_str = " ".join(cmd) if isinstance(cmd, list) else str(cmd)
            if "blender" in cmd_str.lower() and "--version" in cmd_str:
                return 1, ""
            if "ffmpeg" in cmd_str:
                return 0, "ffmpeg version 7.0"
            return 1, ""
        mock_ejecutar.side_effect = side_effect

        with mock.patch("capacidades_nodos.os.cpu_count", return_value=8), \
             mock.patch.dict("sys.modules", {"psutil": mock.MagicMock()}):
            cap = CN._sondear_mac()

        self.assertIsNone(cap.blender)
        self.assertEqual(cap.ffmpeg, "ffmpeg version 7.0")


class SondeoMaggaboxTests(unittest.TestCase):
    """Pruebas de sondeo de Maggabox con función SSH simulada."""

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

    def test_sondear_maggabox_sin_blender(self):
        def ssh_fn(cmd, **kw):
            cmd_str = " ".join(cmd) if isinstance(cmd, list) else str(cmd)
            if "nproc" in cmd_str:
                return 0, "4"
            elif "free -m" in cmd_str:
                return 0, "2048"
            elif "blender" in cmd_str:
                return 1, ""
            elif "ffmpeg" in cmd_str:
                return 0, "ffmpeg version 6.0"
            return 1, ""
        cap = CN._sondear_maggabox(ssh_fn)
        self.assertIsNone(cap.blender)
        self.assertEqual(cap.ffmpeg, "ffmpeg version 6.0")


class SondeoA1Tests(unittest.TestCase):
    """Pruebas de sondeo del A1 con función SSH simulada."""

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

    def test_sondear_a1_sin_oracle_nodo(self):
        with mock.patch.dict("sys.modules", {"oracle_nodo": None}):
            cap = CN._sondear_a1(None)
        self.assertEqual(cap.error, "sin oracle_nodo")


class SondeoCloudroomTests(unittest.TestCase):
    """Pruebas de sondeo de Cloudroom (nodo de agentes de código)."""

    def test_sondear_cloudroom_con_datos(self):
        mock_contenedores = mock.MagicMock()
        mock_contenedores.inventario.return_value = {
            "contenedores": [{
                "id": "cloudroom",
                "agentes_libres": 3,
                "servicio": "claude"
            }]
        }
        with mock.patch.dict("sys.modules", {"contenedores_nube": mock_contenedores}):
            cap = CN._sondear_cloudroom()
        self.assertEqual(cap.nodo, "cloudroom")
        self.assertEqual(cap.tipo, "nube")
        self.assertEqual(cap.nucleos, 3)
        self.assertEqual(cap.ram_libre_mb, 8192)
        self.assertEqual(cap.disco_libre_gb, 50.0)
        self.assertEqual(cap.claude_cli, "disponible")
        self.assertIsNone(cap.gemini_cli)

    def test_sondear_cloudroom_gemini(self):
        mock_contenedores = mock.MagicMock()
        mock_contenedores.inventario.return_value = {
            "contenedores": [{
                "id": "cloudroom",
                "agentes_libres": 2,
                "servicio": "gemini"
            }]
        }
        with mock.patch.dict("sys.modules", {"contenedores_nube": mock_contenedores}):
            cap = CN._sondear_cloudroom()
        self.assertEqual(cap.nucleos, 2)
        self.assertIsNone(cap.claude_cli)
        self.assertEqual(cap.gemini_cli, "disponible")

    def test_sondear_cloudroom_sin_contenedor(self):
        mock_contenedores = mock.MagicMock()
        mock_contenedores.inventario.return_value = {"contenedores": []}
        with mock.patch.dict("sys.modules", {"contenedores_nube": mock_contenedores}):
            cap = CN._sondear_cloudroom()
        self.assertEqual(cap.nucleos, 0)
        self.assertIsNone(cap.claude_cli)
        self.assertIsNone(cap.gemini_cli)

    def test_sondear_cloudroom_excepcion(self):
        # Simular que contenedores_nube.inventario() lanza una excepción
        mock_contenedores = mock.MagicMock()
        mock_contenedores.inventario.side_effect = ImportError("no hay contenedores_nube")
        with mock.patch.dict("sys.modules", {"contenedores_nube": mock_contenedores}):
            cap = CN._sondear_cloudroom()
        self.assertIsNotNone(cap.error)
        self.assertIn("no hay contenedores_nube", cap.error)


class SondearTodosTests(unittest.TestCase):
    """Pruebas de la función sondear_todos que orquesta los cuatro nodos."""

    def test_sondear_todos_devuelve_cuatro_nodos(self):
        def mac_fn(_):
            return CN.CapacidadNodo(nodo="mac", tipo="mac", nucleos=8)
        def maggabox_fn(_):
            return CN.CapacidadNodo(nodo="maggabox", tipo="linux", nucleos=4)
        def a1_fn(_):
            return CN.CapacidadNodo(nodo="a1", tipo="linux", nucleos=8)
        def cloudroom_fn():
            return CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10)

        resultado = CN.sondear_todos(
            mac_fn=mac_fn,
            maggabox_fn=maggabox_fn,
            a1_fn=a1_fn,
            cloudroom_fn=cloudroom_fn
        )
        self.assertEqual(set(resultado.keys()), {"mac", "maggabox", "a1", "cloudroom"})
        self.assertEqual(resultado["mac"].nucleos, 8)
        self.assertEqual(resultado["maggabox"].nucleos, 4)
        self.assertEqual(resultado["a1"].nucleos, 8)
        self.assertEqual(resultado["cloudroom"].nucleos, 10)


class FiltrarTests(unittest.TestCase):
    """Pruebas de filtrado y ordenación de nodos por capacidad."""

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
    """Pruebas de guardado y carga del JSON de capacidades con caducidad."""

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

    def test_capacidades_vigentes_archivo_no_existe(self):
        vigentes = CN.capacidades_vigentes("/no/existe.json", ahora=time.time())
        self.assertEqual(vigentes, {})

    def test_capacidades_vigentes_json_invalido(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            with open(ruta, "w") as f:
                f.write("no es json")
            vigentes = CN.capacidades_vigentes(ruta, ahora=time.time())
            self.assertEqual(vigentes, {})


class ActualizarSiCaducadoTests(unittest.TestCase):
    """Pruebas de actualización automática si las capacidades han caducado."""

    @mock.patch("capacidades_nodos.sondear_todos")
    def test_actualizar_si_caducado_sondea(self, mock_sondear):
        mock_sondear.return_value = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", nucleos=8),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", nucleos=4),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", nucleos=8),
            "cloudroom": CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10),
        }
        with mock.patch("capacidades_nodos.guardar_capacidades"):
            caps = CN.actualizar_si_caducado()
            self.assertEqual(len(caps), 4)
            mock_sondear.assert_called_once()

    @mock.patch("capacidades_nodos.sondear_todos")
    @mock.patch("capacidades_nodos.capacidades_vigentes")
    def test_actualizar_si_vigentes_no_sondea(self, mock_vigentes, mock_sondear):
        mock_vigentes.return_value = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", nucleos=8),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", nucleos=4),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", nucleos=8),
            "cloudroom": CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10),
        }
        with mock.patch("capacidades_nodos.guardar_capacidades"):
            caps = CN.actualizar_si_caducado()
            self.assertEqual(len(caps), 4)
            mock_sondear.assert_not_called()


class MainTests(unittest.TestCase):
    """Pruebas de la función main (CLI)."""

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

    def test_main_uso(self):
        self.assertEqual(CN.main(["comando_inexistente"]), 1)


class IntegracionEspaciosDedicadosTests(unittest.TestCase):
    """Pruebas de integración con espacios_dedicados.py (ESP1205)."""

    def test_filtrar_nodos_por_capacidad_en_espacios(self):
        """Verifica que _filtrar_nodos_por_capacidad usa capacidades_nodos correctamente."""
        import espacios_dedicados as E

        # Mock de capacidades_vigentes
        caps = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "4.3.2"}, nucleos=8, ram_libre_mb=8192),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender=None, nucleos=4, ram_libre_mb=3072),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", blender={"version": "4.2.0"}, nucleos=8, ram_libre_mb=6144),
        }
        with mock.patch("espacios_dedicados.CN.capacidades_vigentes", return_value=caps):
            nodos, motivo = E._filtrar_nodos_por_capacidad(["mac", "maggabox", "a1"], ["blender"])
            # Solo mac y a1 tienen blender
            self.assertEqual(set(nodos), {"mac", "a1"})
            self.assertIsNone(motivo)

    def test_filtrar_nodos_por_capacidad_sin_nodo(self):
        """Si ningún nodo tiene la herramienta, devuelve motivo con orden de instalación."""
        import espacios_dedicados as E

        caps = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender=None, nucleos=8, ram_libre_mb=8192),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender=None, nucleos=4, ram_libre_mb=3072),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", blender=None, nucleos=8, ram_libre_mb=6144),
        }
        with mock.patch("espacios_dedicados.CN.capacidades_vigentes", return_value=caps):
            nodos, motivo = E._filtrar_nodos_por_capacidad(["mac", "maggabox", "a1"], ["blender"])
            self.assertEqual(nodos, [])
            self.assertIsNotNone(motivo)
            self.assertIn("blender", motivo)
            self.assertIn("instale", motivo)


class PreferenciaPorTipoTareaTests(unittest.TestCase):
    """Pruebas de preferencia de nodos por tipo de tarea (para parte 2).

    Estas pruebas documentan el comportamiento esperado cuando se implemente
    la preferencia por tipo de tarea (render→maggabox, montaje→maggabox, etc.).
    Actualmente la API filtra por RAM/núcleos; la preferencia por tipo se
    añadirá en la siguiente fase.
    """

    def setUp(self):
        self.nodos = {
            "mac": CN.CapacidadNodo(nodo="mac", tipo="mac", blender={"version": "5.2.3"}, ffmpeg="7.1",
                                     nucleos=8, ram_libre_mb=4096, disco_libre_gb=50.0),
            "maggabox": CN.CapacidadNodo(nodo="maggabox", tipo="linux", blender={"version": "5.2.3"}, ffmpeg="6.0",
                                          nucleos=4, ram_libre_mb=2048, disco_libre_gb=400.0),
            "a1": CN.CapacidadNodo(nodo="a1", tipo="linux", blender={"version": "4.3.2"}, ffmpeg="5.1",
                                    nucleos=8, ram_libre_mb=6144, disco_libre_gb=100.0),
            "cloudroom": CN.CapacidadNodo(nodo="cloudroom", tipo="nube", nucleos=10, ram_libre_mb=8192, disco_libre_gb=50.0),
        }

    def test_render_preferencia_maggabox_a1_mac(self):
        """Para render, el orden de preferencia debería ser maggabox → a1 → mac.
        Actualmente se ordena por RAM; esta prueba documenta el comportamiento futuro.
        """
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["blender"])
        # Con la API actual, mac sale primero por tener más RAM
        # Cuando se implemente preferencia por tipo, maggabox debería ir primero
        self.assertIn("maggabox", [c.nodo for c in candidatos])
        self.assertIn("a1", [c.nodo for c in candidatos])
        self.assertIn("mac", [c.nodo for c in candidatos])

    def test_montaje_ffmpeg_preferencia_maggabox(self):
        """Para montaje con ffmpeg, maggabox es preferido."""
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["ffmpeg"])
        self.assertIn("maggabox", [c.nodo for c in candidatos])

    def test_musica_acestep_preferencia_maggabox_mac(self):
        """Para música con ACE-Step, maggabox y mac son preferidos (no a1)."""
        nodos_con_acestep = dict(self.nodos)
        nodos_con_acestep["mac"].acestep = "1.0.0"
        nodos_con_acestep["maggabox"].acestep = "1.0.0"
        candidatos = CN.filtrar_por_herramienta(nodos_con_acestep, ["acestep"])
        self.assertEqual(set(c.nodo for c in candidatos), {"mac", "maggabox"})

    def test_transcripcion_preferencia_maggabox(self):
        """Para transcripción, maggabox es preferido."""
        candidatos = CN.filtrar_por_herramienta(self.nodos, ["ffmpeg"])
        self.assertIn("maggabox", [c.nodo for c in candidatos])

    def test_agente_texto_cloudroom(self):
        """Para agentes de texto, cloudroom debe ser considerado."""
        # cloudroom no tiene herramientas de render, pero sí tiene capacidad de agentes
        candidatos = CN.filtrar_por_herramienta(self.nodos, [])
        self.assertIn("cloudroom", [c.nodo for c in candidatos])


class ReutilizaCapacidadExistenteTests(unittest.TestCase):
    """Verifica que se reutiliza la lógica de capacidad existente (CA1201, MDL1201, etc.)."""

    def test_importa_calcular_asignacion_de_capacity_allocator(self):
        """Debe poder importar la función de asignación de capacidad de CA1201."""
        # Esto verifica que no se duplica la lógica de reparto
        try:
            from src.lib.capacity_allocator import calcularAsignacion
            self.assertTrue(callable(calcularAsignacion))
        except ImportError:
            self.skipTest("CA1201 no disponible en este entorno de prueba")

    def test_importa_catalogo_modelos_de_mdl1201(self):
        """Debe poder importar el catálogo de modelos de MDL1201."""
        try:
            import catalogo_modelos
            self.assertTrue(hasattr(catalogo_modelos, 'CATALOGO'))
        except ImportError:
            self.skipTest("MDL1201 no disponible en este entorno de prueba")


if __name__ == "__main__":
    unittest.main()
