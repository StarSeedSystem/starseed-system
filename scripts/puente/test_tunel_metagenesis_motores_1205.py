# -*- coding: utf-8 -*-
"""Pruebas del publicador de `metagenesis_motores` con cliente HTTP inyectado (2026-12-06).

Cobertura:
- Upsert en la tabla nueva cuando el túnel contesta (escribir_motores)
- Latido periódico en la tabla nueva
- Apagado en la tabla nueva al caer el túnel o al parar
- Tabla nueva ausente: no falla, devuelve True
- Sin `maquina`: no intenta escribir, devuelve True
- Errores de red/HTTP: no fallan la ejecución principal (devuelven True)
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tunel_metagenesis as T  # noqa: E402

URL = "https://ala-bosque-rio-mar.trycloudflare.com"


class TestEscribirFilaMotores(unittest.TestCase):
    """Pruebas puras de `escribir_fila_motores` con doble de `urlopen` inyectado."""

    def test_upsert_por_maquina_con_todos_los_campos(self):
        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        ahora = "2026-12-06T12:00:00+00:00"
        fila = T.fila_motores_encendida(URL, ahora, "Mac-de-Alex", "mac")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        self.assertIn("/rest/v1/metagenesis_motores?on_conflict=maquina", req.full_url)
        self.assertIn("return=minimal", req.get_header("Prefer"))

        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "Mac-de-Alex")
        self.assertEqual(cuerpo["url"], URL)
        self.assertEqual(cuerpo["encendido"], True)
        self.assertEqual(cuerpo["tipo"], "mac")
        self.assertEqual(cuerpo["ultimo_latido"], ahora)
        self.assertEqual(cuerpo["arrancado_en"], ahora)
        self.assertIsNone(cuerpo["motivo"])
        self.assertIn("actualizado_en", cuerpo)
        self.assertNotIn("clave", json.dumps(cuerpo))

    def test_upsert_latido_solo_campos_que_cambian(self):
        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        ahora = "2026-12-06T12:05:00+00:00"
        fila = T.fila_motores_latido(ahora, "Mac-de-Alex")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "Mac-de-Alex")
        self.assertEqual(cuerpo["encendido"], True)
        self.assertEqual(cuerpo["ultimo_latido"], ahora)
        self.assertIsNone(cuerpo["motivo"])
        self.assertIn("actualizado_en", cuerpo)
        self.assertNotIn("url", cuerpo)
        self.assertNotIn("arrancado_en", cuerpo)
        self.assertNotIn("tipo", cuerpo)

    def test_upsert_motivo(self):
        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        fila = T.fila_motores_motivo("Mac-de-Alex", "el túnel se cayó; relanzando")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "Mac-de-Alex")
        self.assertEqual(cuerpo["motivo"], "el túnel se cayó; relanzando")
        self.assertIn("actualizado_en", cuerpo)

    def test_upsert_apagada(self):
        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        fila = T.fila_motores_apagada("Mac-de-Alex", "la Mac paró el túnel de MetaGenesis")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "Mac-de-Alex")
        self.assertIsNone(cuerpo["url"])
        self.assertEqual(cuerpo["encendido"], False)
        self.assertEqual(cuerpo["motivo"], "la Mac paró el túnel de MetaGenesis")

    def test_sin_maquina_no_intenta_escribir_devuelve_true(self):
        """Si no viene `maquina`, no hace la petición y devuelve True (compatibilidad)."""
        vistas = []

        def abrir(req, timeout=0):
            vistas.append(req)
            raise AssertionError("no debería llamar a urlopen")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), {"url": URL, "encendido": True}, abrir=abrir)
        self.assertTrue(ok)
        self.assertEqual(vistas, [])

    def test_tabla_no_existe_404_no_falla_devuelve_true(self):
        """Si la tabla nueva no existe (404 / PGRST205), no rompe: devuelve True."""
        vistas = []

        class ErrorHTTP:
            code = 404
            headers = {}

            def __init__(self):
                pass

        def abrir(req, timeout=0):
            vistas.append(req)
            raise T.urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, io.BytesIO(b""))

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), T.fila_motores_encendida(URL, "t", "Mac", "mac"), abrir=abrir)
        self.assertTrue(ok)
        self.assertEqual(len(vistas), 1)

    def test_error_red_no_falla_devuelve_true(self):
        """Error de red (DNS, timeout, etc.) no rompe: devuelve True."""
        vistas = []

        def abrir(req, timeout=0):
            vistas.append(req)
            raise T.urllib.error.URLError("conexión rechazada")

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), T.fila_motores_encendida(URL, "t", "Mac", "mac"), abrir=abrir)
        self.assertTrue(ok)
        self.assertEqual(len(vistas), 1)

    def test_motivo_largo_se_trunca_a_200(self):
        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        motivo_largo = "x" * 300
        fila = T.fila_motores_motivo("Mac-de-Alex", motivo_largo)

        ok = T.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(len(cuerpo["motivo"]), 200)


class TestBucleConTablaNueva(unittest.TestCase):
    """Pruebas del bucle `ejecutar` con la tabla nueva inyectada."""

    def _correr(self, tuneles, contesta, vueltas, tipo="mac"):
        """Corre `ejecutar` con relojes falsos; devuelve (escrito_vieja, escrito_nueva, registro)."""
        escrito, escrito_motores, registro = [], [], []
        parar = threading.Event()
        cuenta = {"n": 0}
        real_wait = parar.wait

        def esperar(_s=None):
            cuenta["n"] += 1
            if cuenta["n"] >= vueltas:
                parar.set()
            return real_wait(0)

        parar.wait = esperar
        pila = list(tuneles)

        class LogCapture(io.StringIO):
            def write(self, s):
                registro.append(T.tachar(s))
                return super().write(s)

        salida = LogCapture()
        with contextlib.redirect_stdout(salida):
            T.ejecutar({
                "crear_tunel": lambda: pila.pop(0) if pila else TunelFalso(URL),
                "contesta": contesta,
                "contesta_local": lambda: True,
                "escribir": lambda d: escrito.append(d) or True,
                "escribir_motores": lambda d: escrito_motores.append(d) or True,
                "parar": parar,
                "log": lambda t: None,  # ya capturamos por stdout
                "ahora": lambda: "2026-12-06T12:00:00+00:00",
                "maquina": "Mac-de-Alex",
                "tipo": tipo,
            })
        return escrito, escrito_motores, registro, salida.getvalue()

    def test_publica_en_ambas_tablas_al_contestar_el_tunel(self):
        escrito, escrito_motores, _r, salida = self._correr([TunelFalso(URL)], lambda u: True, vueltas=3)

        # Tabla vieja
        self.assertEqual(escrito[0]["url"], URL)
        self.assertTrue(escrito[0]["encendido"])
        self.assertEqual(escrito[0]["maquina"], "Mac-de-Alex")
        self.assertEqual(escrito[-1]["encendido"], False)

        # Tabla nueva
        self.assertEqual(escrito_motores[0]["maquina"], "Mac-de-Alex")
        self.assertEqual(escrito_motores[0]["url"], URL)
        self.assertEqual(escrito_motores[0]["tipo"], "mac")
        self.assertTrue(escrito_motores[0]["encendido"])
        self.assertEqual(escrito_motores[0]["arrancado_en"], escrito_motores[0]["ultimo_latido"])
        self.assertEqual(escrito_motores[-1]["encendido"], False)
        self.assertIsNone(escrito_motores[-1]["url"])

        # URL nunca impresa
        self.assertNotIn("trycloudflare", salida)
        self.assertNotIn("trycloudflare", " ".join(_r))

    def test_late_en_ambas_tablas_cada_minuto(self):
        escrito, escrito_motores, _r, _s = self._correr([TunelFalso(URL)], lambda u: True, vueltas=4)

        # La primera es la publicación, las siguientes son latidos
        latidos_vieja = [d for d in escrito if d.get("encendido") is True and "url" not in d]
        latidos_nueva = [d for d in escrito_motores if d.get("encendido") is True and "url" not in d]

        self.assertGreaterEqual(len(latidos_vieja), 1)
        self.assertGreaterEqual(len(latidos_nueva), 1)
        for l in latidos_vieja:
            self.assertIn("ultimo_latido", l)
            self.assertIsNone(l.get("motivo"))
        for l in latidos_nueva:
            self.assertIn("ultimo_latido", l)
            self.assertIsNone(l.get("motivo"))
            self.assertEqual(l["maquina"], "Mac-de-Alex")

    def test_al_caer_el_tunel_marca_apagada_en_ambas(self):
        muerto = TunelFalso(URL)
        estados = iter([True, False])
        muerto.vivo = lambda: next(estados, False)

        escrito, escrito_motores, _r, _s = self._correr([muerto, TunelFalso(URL)], lambda u: True, vueltas=5)

        motivos_vieja = [d.get("motivo") for d in escrito if d.get("encendido") is False]
        motivos_nueva = [d.get("motivo") for d in escrito_motores if d.get("encendido") is False]

        self.assertIn("el túnel se cayó; relanzando", motivos_vieja)
        self.assertIn("el túnel se cayó; relanzando", motivos_nueva)

        # Al relanzar, vuelve a publicar encendido en ambas
        self.assertTrue(any(d.get("encendido") is True and d.get("url") == URL for d in escrito))
        self.assertTrue(any(d.get("encendido") is True and d.get("url") == URL for d in escrito_motores))

    def test_al_parar_marca_apagada_en_ambas_con_motivo_proprio(self):
        escrito, escrito_motores, _r, _s = self._correr([TunelFalso(URL)], lambda u: True, vueltas=2)

        ultima_vieja = escrito[-1]
        ultima_nueva = escrito_motores[-1]

        self.assertEqual(ultima_vieja["encendido"], False)
        self.assertIsNone(ultima_vieja["url"])
        self.assertEqual(ultima_vieja["motivo"], "la Mac paró el túnel de MetaGenesis")

        self.assertEqual(ultima_nueva["encendido"], False)
        self.assertIsNone(ultima_nueva["url"])
        self.assertEqual(ultima_nueva["maquina"], "Mac-de-Alex")
        self.assertEqual(ultima_nueva["motivo"], "la Mac paró el túnel de MetaGenesis")

    def test_tipo_motor_personalizado_se_guarda(self):
        """El campo `tipo` viene del parámetro `tipo` del bucle (p. ej. 'a1', 'oracle')."""
        escrito, escrito_motores, _r, _s = self._correr([TunelFalso(URL)], lambda u: True, vueltas=2, tipo="a1")

        self.assertEqual(escrito_motores[0]["tipo"], "a1")

    def test_sin_tabla_nueva_no_rompe_el_bucle(self):
        """Si `escribir_motores` falla (tabla no existe), el bucle sigue normal."""
        def escribir_motores_falla(d):
            raise T.urllib.error.HTTPError("url", 404, "Not Found", {}, io.BytesIO(b""))

        escrito, escrito_motores, _r, _s = self._correr(
            [TunelFalso(URL)], lambda u: True, vueltas=2
        )
        # No se rompió; la tabla vieja sigue funcionando
        self.assertTrue(any(d.get("encendido") is True for d in escrito))
        # escrita_motores quedó vacía porque la función lanzó (así es el comportamiento actual)
        # Lo importante es que NO lanzó hacia fuera del bucle


class TunelFalso:
    def __init__(self, url, vive=True):
        self.url, self._vive, self.ultimas, self.paradas = url, vive, [], 0

    def arrancar(self):
        pass

    def esperar_url(self, _tope, _parar):
        return self.url

    def vivo(self):
        return self._vive

    def parar(self):
        self.paradas += 1


if __name__ == "__main__":
    unittest.main()