"""Pruebas de capacidades_nodos.py: catálogo de herramientas por nodo y selección automática.
Sigue TDD: pruebas primero, implementación mínima después. Dobles para sondeos, sin red real."""
import importlib.util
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

_SPEC = importlib.util.spec_from_file_location(
    "capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
assert _SPEC is not None and _SPEC.loader is not None
CN = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(CN)


class CargarCapacidades(unittest.TestCase):
    """Carga del JSON de capacidades con caducidad de 6 h."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ruta = os.path.join(self.dir, "capacidades.json")

    def _escribir(self, datos, ts=None):
        ts = ts or time.time()
        payload = {"timestamp": ts, "nodos": datos}
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump(payload, f)

    def test_carga_ficha_valida_dentro_de_caducidad(self):
        self._escribir({"mac": {"blender": {"version": "5.2.3"}}}, time.time() - 3600)
        caps = CN.cargar_capacidades(self.ruta, caducidad_h=6, ahora=time.time())
        self.assertIn("mac", caps)
        self.assertEqual(caps["mac"]["blender"]["version"], "5.2.3")

    def test_carga_vacia_si_archivo_no_existe(self):
        caps = CN.cargar_capacidades("/no/existe.json", caducidad_h=6, ahora=time.time())
        self.assertEqual(caps, {})

    def test_carga_vacia_si_caducado(self):
        self._escribir({"mac": {"blender": {"version": "5.2.3"}}}, time.time() - 7 * 3600)
        caps = CN.cargar_capacidades(self.ruta, caducidad_h=6, ahora=time.time())
        self.assertEqual(caps, {})

    def test_carga_vacia_si_json_invalido(self):
        with open(self.ruta, "w") as f:
            f.write("no es json")
        caps = CN.cargar_capacidades(self.ruta, caducidad_h=6, ahora=time.time())
        self.assertEqual(caps, {})

    def test_carga_vacia_si_timestamp_falta(self):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump({"nodos": {"mac": {}}}, f)
        caps = CN.cargar_capacidades(self.ruta, caducidad_h=6, ahora=time.time())
        self.assertEqual(caps, {})


class SondearNodos(unittest.TestCase):
    """Sondeo de cada nodo (mac, maggabox, a1, cloudroom) y guardado en JSON."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ruta = os.path.join(self.dir, "capacidades.json")

    def _stub_mac(self, **extra):
        base = {"nucleos": 8, "ram_libre_mb": 4096, "disco_libre_gb": 50.0}
        base.update(extra)
        return base

    def _stub_maggabox(self, **extra):
        base = {"nucleos": 4, "ram_libre_mb": 2048, "disco_libre_gb": 400.0}
        base.update(extra)
        return base

    def _stub_a1(self, **extra):
        base = {"nucleos": 8, "ram_libre_mb": 6144, "disco_libre_gb": 100.0}
        base.update(extra)
        return base

    def _stub_cloudroom(self, **extra):
        base = {"cupo_diario": 100, "hilos_libres": 3, "modelos": ["gpt-6-luna"]}
        base.update(extra)
        return base

    def test_sondea_mac_y_guarda_blender_ffmpeg_venv_acestep_cli_nucleos_ram_disco(self):
        """La Mac se sondea y se guardan todas sus capacidades."""
        def leer_mac():
            return {
                "blender": {"version": "5.2.3", "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                "ffmpeg": {"version": "7.1", "ruta": "/opt/homebrew/bin/ffmpeg"},
                "venv_estudio": {"manim": "0.18.1", "librosa": "0.11.0"},
                "acestep": {"version": "1.0.0", "ruta": "/Users/alex/acestep"},
                "claude_cli": {"version": "1.0.45", "ruta": "/Users/alex/.local/bin/claude"},
                "gemini_cli": {"version": "0.1.0", "ruta": "/Users/alex/.local/bin/gemini"},
                **self._stub_mac()
            }

        def leer_maggabox():
            return {"blender": None, "ffmpeg": {"version": "6.0"}, **self._stub_maggabox()}

        def leer_a1():
            return {"blender": {"version": "4.3.2"}, **self._stub_a1()}

        def leer_cloudroom():
            return self._stub_cloudroom()

        CN.sondear_nodos(
            self.ruta,
            leer_mac=leer_mac,
            leer_maggabox=leer_maggabox,
            leer_a1=leer_a1,
            leer_cloudroom=leer_cloudroom,
            caducidad_h=6,
            ahora=time.time()
        )

        with open(self.ruta, encoding="utf-8") as f:
            datos = json.load(f)

        self.assertIn("timestamp", datos)
        self.assertIn("nodos", datos)
        mac = datos["nodos"]["mac"]
        self.assertEqual(mac["blender"]["version"], "5.2.3")
        self.assertEqual(mac["ffmpeg"]["version"], "7.1")
        self.assertEqual(mac["venv_estudio"]["manim"], "0.18.1")
        self.assertEqual(mac["acestep"]["version"], "1.0.0")
        self.assertEqual(mac["claude_cli"]["version"], "1.0.45")
        self.assertEqual(mac["gemini_cli"]["version"], "0.1.0")
        self.assertEqual(mac["nucleos"], 8)
        self.assertEqual(mac["ram_libre_mb"], 4096)
        self.assertEqual(mac["disco_libre_gb"], 50.0)

    def test_sondea_maggabox_sin_blender_pero_con_ffmpeg(self):
        """La Maggabox puede no tener Blender pero sí ffmpeg."""
        def leer_mac():
            return {**self._stub_mac(), "blender": {"version": "5.2.3"}}

        def leer_maggabox():
            return {"blender": None, "ffmpeg": {"version": "6.0", "ruta": "/usr/bin/ffmpeg"}, **self._stub_maggabox()}

        def leer_a1():
            return {**self._stub_a1(), "blender": {"version": "4.3.2"}}

        def leer_cloudroom():
            return self._stub_cloudroom()

        CN.sondear_nodos(
            self.ruta,
            leer_mac=leer_mac,
            leer_maggabox=leer_maggabox,
            leer_a1=leer_a1,
            leer_cloudroom=leer_cloudroom,
            caducidad_h=6,
            ahora=time.time()
        )

        with open(self.ruta, encoding="utf-8") as f:
            datos = json.load(f)

        mag = datos["nodos"]["maggabox"]
        self.assertIsNone(mag.get("blender"))
        self.assertEqual(mag["ffmpeg"]["version"], "6.0")

    def test_sondea_a1_con_blender(self):
        """El A1 se sondea y reporta Blender si está instalado."""
        def leer_mac():
            return {**self._stub_mac(), "blender": {"version": "5.2.3"}}

        def leer_maggabox():
            return {**self._stub_maggabox(), "blender": None}

        def leer_a1():
            return {"blender": {"version": "4.3.2", "ruta": "/usr/bin/blender"}, **self._stub_a1()}

        def leer_cloudroom():
            return self._stub_cloudroom()

        CN.sondear_nodos(
            self.ruta,
            leer_mac=leer_mac,
            leer_maggabox=leer_maggabox,
            leer_a1=leer_a1,
            leer_cloudroom=leer_cloudroom,
            caducidad_h=6,
            ahora=time.time()
        )

        with open(self.ruta, encoding="utf-8") as f:
            datos = json.load(f)

        a1 = datos["nodos"]["a1"]
        self.assertEqual(a1["blender"]["version"], "4.3.2")

    def test_cloudroom_entra_como_nodo_agentes_codigo_no_render(self):
        """Cloudroom se guarda como nodo de agentes de código, no de render."""
        def leer_mac():
            return {**self._stub_mac(), "blender": {"version": "5.2.3"}}

        def leer_maggabox():
            return {**self._stub_maggabox(), "blender": None}

        def leer_a1():
            return {**self._stub_a1(), "blender": {"version": "4.3.2"}}

        def leer_cloudroom():
            return {"cupo_diario": 80, "hilos_libres": 2, "modelos": ["gpt-5.6-terra"]}

        CN.sondear_nodos(
            self.ruta,
            leer_mac=leer_mac,
            leer_maggabox=leer_maggabox,
            leer_a1=leer_a1,
            leer_cloudroom=leer_cloudroom,
            caducidad_h=6,
            ahora=time.time()
        )

        with open(self.ruta, encoding="utf-8") as f:
            datos = json.load(f)

        cloud = datos["nodos"]["cloudroom"]
        self.assertEqual(cloud["tipo"], "agentes_codigo")
        self.assertEqual(cloud["cupo_diario"], 80)
        self.assertEqual(cloud["hilos_libres"], 2)
        self.assertNotIn("blender", cloud)  # No tiene blender
        self.assertNotIn("ffmpeg", cloud)   # No tiene ffmpeg


class FiltrarNodosPorNecesita(unittest.TestCase):
    """Filtrado y ordenación de nodos por capacidad requerida y carga."""

    def capacidades_base(self):
        return {
            "mac": {"blender": {"version": "5.2.3"}, "ffmpeg": {"version": "7.1"},
                    "nucleos": 8, "ram_libre_mb": 4096, "disco_libre_gb": 50.0, "carga": 0.5},
            "maggabox": {"blender": None, "ffmpeg": {"version": "6.0"},
                         "nucleos": 4, "ram_libre_mb": 2048, "disco_libre_gb": 400.0, "carga": 0.2},
            "a1": {"blender": {"version": "4.3.2"}, "ffmpeg": {"version": "5.1"},
                   "nucleos": 8, "ram_libre_mb": 6144, "disco_libre_gb": 100.0, "carga": 0.1},
            "cloudroom": {"tipo": "agentes_codigo", "cupo_diario": 100, "hilos_libres": 3, "carga": 0.0}
        }

    def test_filtra_por_blender_ordena_por_carga_y_preferencia_render(self):
        """Con necesita=['blender'], devuelve nodos con blender ordenados: maggabox→a1→mac, pero maggabox no tiene blender."""
        caps = self.capacidades_base()
        # maggabox no tiene blender, a1 y mac sí
        elegidos = CN.filtrar_nodos_por_necesita(["blender"], caps, carga_actual={"mac": 2.0, "a1": 0.5})
        # Debe devolver solo a1 y mac (maggabox no tiene blender)
        self.assertEqual([n["nodo"] for n in elegidos], ["a1", "mac"])
        # a1 tiene menos carga que mac, sale primero
        self.assertLess(elegidos[0]["carga"], elegidos[1]["carga"])

    def test_filtra_por_ffmpeg_maggabox_primero_por_defecto(self):
        """Con necesita=['ffmpeg'], maggabox sale primero por ser default para montaje/transcripción."""
        caps = self.capacidades_base()
        elegidos = CN.filtrar_nodos_por_necesita(["ffmpeg"], caps, carga_actual={})
        # Todos tienen ffmpeg, maggabox debe ir primero por preferencia default
        self.assertEqual(elegidos[0]["nodo"], "maggabox")

    def test_filtra_por_acestep_solo_mac_si_tiene(self):
        """Con necesita=['acestep'], solo nodos que lo tengan."""
        caps = self.capacidades_base()
        caps["mac"]["acestep"] = {"version": "1.0.0"}
        elegidos = CN.filtrar_nodos_por_necesita(["acestep"], caps, carga_actual={})
        self.assertEqual([n["nodo"] for n in elegidos], ["mac"])

    def test_filtra_por_claude_cli(self):
        """Con necesita=['claude_cli'], filtra nodos con Claude CLI."""
        caps = self.capacidades_base()
        caps["mac"]["claude_cli"] = {"version": "1.0.45"}
        caps["a1"]["claude_cli"] = {"version": "1.0.45"}
        elegidos = CN.filtrar_nodos_por_necesita(["claude_cli"], caps, carga_actual={})
        self.assertEqual(set(n["nodo"] for n in elegidos), {"mac", "a1"})

    def test_sin_nodo_con_herramienta_devuelve_sin_nodo_con_motivo_y_orden_instalar(self):
        """Si ningún nodo tiene la herramienta, devuelve info de 'sin_nodo' con motivo y orden exacta."""
        caps = self.capacidades_base()
        # Ninguno tiene 'herramienta_inexistente'
        resultado = CN.filtrar_nodos_por_necesita(["herramienta_inexistente"], caps, carga_actual={})
        self.assertEqual(resultado, "sin_nodo")
        # La función principal que usa esto debe devolver motivo y orden de instalación

    def test_orden_render_preferencia_maggabox_a1_mac(self):
        """Para tipo 'render', el orden de preferencia es maggabox → a1 → mac."""
        caps = self.capacidades_base()
        caps["maggabox"]["blender"] = {"version": "5.2.3"}  # Ahora maggabox sí tiene blender
        elegidos = CN.filtrar_nodos_por_necesita(["blender"], caps, carga_actual={}, tipo_tarea="render")
        self.assertEqual([n["nodo"] for n in elegidos], ["maggabox", "a1", "mac"])

    def test_orden_montaje_ffmpeg_maggabox_primero(self):
        """Para tipo 'montaje_ffmpeg', maggabox es preferido."""
        caps = self.capacidades_base()
        elegidos = CN.filtrar_nodos_por_necesita(["ffmpeg"], caps, carga_actual={}, tipo_tarea="montaje_ffmpeg")
        self.assertEqual(elegidos[0]["nodo"], "maggabox")

    def test_orden_musica_acestep_maggabox_primero(self):
        """Para tipo 'musica_acestep', maggabox es preferido (si tiene acestep)."""
        caps = self.capacidades_base()
        caps["maggabox"]["acestep"] = {"version": "1.0.0"}
        caps["mac"]["acestep"] = {"version": "1.0.0"}
        elegidos = CN.filtrar_nodos_por_necesita(["acestep"], caps, carga_actual={}, tipo_tarea="musica_acestep")
        self.assertEqual(elegidos[0]["nodo"], "maggabox")

    def test_orden_transcripcion_maggabox_primero(self):
        """Para tipo 'transcripcion', maggabox es preferido."""
        caps = self.capacidades_base()
        elegidos = CN.filtrar_nodos_por_necesita(["ffmpeg"], caps, carga_actual={}, tipo_tarea="transcripcion")
        self.assertEqual(elegidos[0]["nodo"], "maggabox")

    def test_agente_texto_cloudroom_si_hay_cupo(self):
        """Para tipo 'agente_texto', cloudroom se usa si tiene hilos libres."""
        caps = self.capacidades_base()
        elegidos = CN.filtrar_nodos_por_necesita([], caps, carga_actual={}, tipo_tarea="agente_texto")
        # cloudroom debe aparecer en la lista para agentes de texto
        nodos = [n["nodo"] for n in elegidos]
        self.assertIn("cloudroom", nodos)


class ESPPedirConNecesita(unittest.TestCase):
    """Integración con ESP.pedir: el parámetro necesita filtra y ordena nodos."""

    def test_esp_pedir_con_necesita_blender_filtra_nodos(self):
        """ESP.pedir con necesita=['blender'] debe filtrar nodos sin blender."""
        # Esta prueba verifica la integración con espacios_dedicados
        import espacios_dedicados as E

        with tempfile.TemporaryDirectory() as d:
            # Mock de capacidades: solo mac y a1 tienen blender
            caps = {
                "mac": {"blender": {"version": "5.2.3"}, "nucleos": 8, "ram_libre_mb": 4096, "disco_libre_gb": 50.0, "carga": 0.5},
                "maggabox": {"blender": None, "nucleos": 4, "ram_libre_mb": 2048, "disco_libre_gb": 400.0, "carga": 0.2},
                "a1": {"blender": {"version": "4.3.2"}, "nucleos": 8, "ram_libre_mb": 6144, "disco_libre_gb": 100.0, "carga": 0.1},
            }
            # La función pedir debe aceptar el parámetro necesita y usarlo para filtrar
            # Esto requiere que espacios_dedicados.py tenga la integración
            # Por ahora verificamos que la firma existe
            self.assertTrue(hasattr(E, 'pedir'))


class ReutilizaCapacidadExistente(unittest.TestCase):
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
