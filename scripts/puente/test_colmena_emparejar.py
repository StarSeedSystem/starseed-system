# -*- coding: utf-8 -*-
"""Pruebas para colmena_emparejar.py (COL1201E): emparejar un aparato como contenedor de agentes.

Pruebas TDD: escribe primero una prueba que falle y luego solo el código
justo para pasarla. Una costura, una prueba y una implementación mínima
por ciclo.

Red simulada: nada toca red real, SSH, Supabase ni credenciales reales.
"""
import hashlib
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import colmena_emparejar as E  # noqa: E402


class TestCodigoGeneracion(unittest.TestCase):
    """Pruebas puras para la generación y validación del código de emparejado."""

    def test_codigo_formato_valido(self):
        """El código solo contiene letras, números y guiones, 4-40 caracteres."""
        for _ in range(100):
            codigo = E.generar_codigo()
            self.assertRegex(codigo, r"^[A-Za-z0-9-]{4,40}$")

    def test_codigo_unico(self):
        """Cada llamada genera un código distinto (probabilidad de colisión despreciable)."""
        codigos = {E.generar_codigo() for _ in range(1000)}
        self.assertEqual(len(codigos), 1000)

    def test_hash_codigo_no_revela_original(self):
        """El hash no permite recuperar el código original (unidireccional)."""
        codigo = "TEST-CODE-123"
        h = E.hash_codigo(codigo)
        self.assertNotEqual(h, codigo)
        self.assertEqual(len(h), 64)  # SHA256 hex

    def test_mismo_codigo_mismo_hash(self):
        """El mismo código produce siempre el mismo hash."""
        codigo = "TEST-CODE-123"
        self.assertEqual(E.hash_codigo(codigo), E.hash_codigo(codigo))

    def test_distinto_codigo_distinto_hash(self):
        """Códigos distintos producen hashes distintos."""
        self.assertNotEqual(E.hash_codigo("CODIGO-1"), E.hash_codigo("CODIGO-2"))


class TestAlmacenamientoCodigo(unittest.TestCase):
    """Pruebas para el almacenamiento del código con expiración."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.archivo = Path(self.tmp.name) / "codigos.json"

    def tearDown(self):
        self.tmp.cleanup()

    def test_guardar_codigo_crea_archivo(self):
        """guardar_codigo crea el archivo con el hash y la expiración."""
        codigo = "TEST-CODE-123"
        ahora = 1_800_000_000.0
        E.guardar_codigo(codigo, self.archivo, ahora)
        self.assertTrue(self.archivo.exists())

    def test_archivo_contiene_hash_y_expiracion(self):
        """El archivo guarda el hash (no el código) y la expiración (15 min = 900 s)."""
        codigo = "TEST-CODE-123"
        ahora = 1_800_000_000.0
        E.guardar_codigo(codigo, self.archivo, ahora)
        datos = json.loads(self.archivo.read_text(encoding="utf-8"))
        self.assertIn("hash", datos)
        self.assertEqual(datos["hash"], E.hash_codigo(codigo))
        self.assertIn("expira", datos)
        self.assertEqual(datos["expira"], ahora + 900)

    def test_codigo_expirado_no_valido(self):
        """Un código guardado hace más de 15 min no es válido."""
        codigo = "TEST-CODE-123"
        ahora = 1_800_000_000.0
        E.guardar_codigo(codigo, self.archivo, ahora)
        # 16 minutos después
        self.assertFalse(E.codigo_valido(codigo, self.archivo, ahora + 961))

    def test_codigo_vigente_es_valido(self):
        """Un código guardado hace menos de 15 min es válido."""
        codigo = "TEST-CODE-123"
        ahora = 1_800_000_000.0
        E.guardar_codigo(codigo, self.archivo, ahora)
        # 10 minutos después
        self.assertTrue(E.codigo_valido(codigo, self.archivo, ahora + 600))

    def test_codigo_inexistente_no_valido(self):
        """Un código que nunca se guardó no es válido."""
        self.assertFalse(E.codigo_valido("NO-EXISTE", self.archivo, 1_800_000_000.0))

    def test_archivo_inexistente_no_falla(self):
        """Si el archivo no existe, codigo_valido devuelve False sin error."""
        inexistente = Path(self.tmp.name) / "noexiste.json"
        self.assertFalse(E.codigo_valido("CUALQUIERA", inexistente, 1_800_000_000.0))

    def test_archivo_corrupto_no_falla(self):
        """Si el archivo existe pero es JSON inválido, codigo_valido devuelve False."""
        self.archivo.write_text("{", encoding="utf-8")
        self.assertFalse(E.codigo_valido("CUALQUIERA", self.archivo, 1_800_000_000.0))

    def test_un_solo_codigo_a_la_vez(self):
        """Solo se guarda un código: el nuevo reemplaza al anterior."""
        ahora = 1_800_000_000.0
        E.guardar_codigo("CODIGO-1", self.archivo, ahora)
        E.guardar_codigo("CODIGO-2", self.archivo, ahora + 10)
        datos = json.loads(self.archivo.read_text(encoding="utf-8"))
        self.assertEqual(datos["hash"], E.hash_codigo("CODIGO-2"))


class TestComandoCodigo(unittest.TestCase):
    """Pruebas del comando `codigo` (CLI)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.archivo = Path(self.tmp.name) / "codigos.json"

    def tearDown(self):
        self.tmp.cleanup()

    def test_comando_codigo_imprime_codigo_y_expira_en_15_min(self):
        """El comando imprime el código y dice que caduca en 15 min."""
        with patch("colmena_emparejar.ARCHIVO_CODIGOS", self.archivo):
            with patch("colmena_emparejar.reloj", return_value=1_800_000_000.0):
                salida = E.comando_codigo([])
        self.assertIn("Código de emparejado (caduca en 15 min): ", salida)
        codigo = salida.split(": ")[1].strip()
        self.assertRegex(codigo, r"^[A-Za-z0-9-]{4,40}$")

    def test_comando_codigo_guarda_en_archivo(self):
        """El comando guarda el hash en el archivo configurado."""
        with patch("colmena_emparejar.ARCHIVO_CODIGOS", self.archivo):
            with patch("colmena_emparejar.reloj", return_value=1_800_000_000.0):
                E.comando_codigo([])
        self.assertTrue(self.archivo.exists())
        datos = json.loads(self.archivo.read_text(encoding="utf-8"))
        self.assertIn("hash", datos)
        self.assertIn("expira", datos)


class ServidorFalso:
    """Servidor HTTP falso para probar el comando `servir` sin red real."""

    def __init__(self, manejador):
        self.servidor = ThreadingHTTPServer(("127.0.0.1", 0), manejador)
        self.puerto = self.servidor.server_address[1]
        self.hilo = threading.Thread(target=self.servidor.serve_forever, daemon=True)
        self.hilo.start()

    def url(self, ruta="/emparejar"):
        return f"http://127.0.0.1:{self.puerto}{ruta}"

    def cerrar(self):
        self.servidor.shutdown()
        self.servidor.server_close()
        self.hilo.join(timeout=1)


class TestComandoServir(unittest.TestCase):
    """Pruebas del comando `servir` (servidor HTTP que recibe el emparejado)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.archivo_codigos = Path(self.tmp.name) / "codigos.json"
        self.archivo_nodos = Path(self.tmp.name) / "nodos.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_servidor(self, codigo_valido=True):
        """Crea un servidor de prueba con el código guardado si codigo_valido."""
        if codigo_valido:
            E.guardar_codigo("CODIGO-VALIDO", self.archivo_codigos, self.ahora)

        def manejador(*args, **kwargs):
            return E.ManejadorEmparejar(
                *args,
                archivo_codigos=self.archivo_codigos,
                archivo_nodos=self.archivo_nodos,
                reloj=lambda: self.ahora,
                **kwargs
            )

        return ServidorFalso(manejador)

    def test_post_codigo_valido_registra_nodo_y_devuelve_200(self):
        """POST con código válido registra el nodo y devuelve 200 OK."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            cuerpo = json.dumps({"codigo": "CODIGO-VALIDO", "nodo": "nodo-test-1", "huella": "abc123"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                datos = json.loads(resp.read().decode())
                self.assertEqual(datos["ok"], True)
                self.assertIn("contenedor", datos)
        finally:
            servidor.cerrar()

        # Verificar que el nodo se registró
        self.assertTrue(self.archivo_nodos.exists())
        nodos = json.loads(self.archivo_nodos.read_text(encoding="utf-8"))
        self.assertIn("nodo-test-1", nodos)
        self.assertEqual(nodos["nodo-test-1"]["huella"], "abc123")
        self.assertTrue(nodos["nodo-test-1"]["contenedor"]["activo"])

    def test_post_codigo_invalido_devuelve_400(self):
        """POST con código inválido (no existe) devuelve 400."""
        servidor = self._crear_servidor(codigo_valido=False)
        try:
            import urllib.request
            cuerpo = json.dumps({"codigo": "CODIGO-INVALIDO", "nodo": "nodo-test-1", "huella": "abc123"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 400)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        finally:
            servidor.cerrar()

    def test_post_codigo_expirado_devuelve_400(self):
        """POST con código expirado (más de 15 min) devuelve 400."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            # Avanzar 16 minutos
            self.ahora += 961
            cuerpo = json.dumps({"codigo": "CODIGO-VALIDO", "nodo": "nodo-test-1", "huella": "abc123"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 400)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        finally:
            servidor.cerrar()

    def test_post_falta_campo_devuelve_400(self):
        """POST sin campo requerido (codigo/nodo/huella) devuelve 400."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            for falta in ["codigo", "nodo", "huella"]:
                cuerpo = {"codigo": "CODIGO-VALIDO", "nodo": "nodo-test-1", "huella": "abc123"}
                del cuerpo[falta]
                data = json.dumps(cuerpo).encode()
                req = urllib.request.Request(servidor.url(), data=data, headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=5) as resp:
                    self.assertEqual(resp.status, 400)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        finally:
            servidor.cerrar()

    def test_post_json_invalido_devuelve_400(self):
        """POST con JSON malformado devuelve 400."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            req = urllib.request.Request(servidor.url(), data=b"{no es json}", headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 400)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        finally:
            servidor.cerrar()

    def test_post_metodo_no_post_devuelve_405(self):
        """GET u otro método devuelve 405 Method Not Allowed."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            req = urllib.request.Request(servidor.url(), method="GET")
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 405)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 405)
        finally:
            servidor.cerrar()

    def test_nodo_ya_registrado_actualiza_huella_y_contenedor(self):
        """Si el nodo ya existe, se actualiza su huella y estado de contenedor."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            # Primera registro
            cuerpo = json.dumps({"codigo": "CODIGO-VALIDO", "nodo": "nodo-test-1", "huella": "huella-1"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)

            # Segundo registro con misma huella (simula re-emparejado)
            E.guardar_codigo("CODIGO-VALIDO-2", self.archivo_codigos, self.ahora + 10)
            cuerpo = json.dumps({"codigo": "CODIGO-VALIDO-2", "nodo": "nodo-test-1", "huella": "huella-2"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
        finally:
            servidor.cerrar()

        nodos = json.loads(self.archivo_nodos.read_text(encoding="utf-8"))
        self.assertEqual(nodos["nodo-test-1"]["huella"], "huella-2")
        self.assertTrue(nodos["nodo-test-1"]["contenedor"]["activo"])

    def test_respuesta_incluye_tope_agentes_segun_ram(self):
        """La respuesta incluye el tope de agentes calculado según RAM del nodo."""
        servidor = self._crear_servidor(codigo_valido=True)
        try:
            import urllib.request
            cuerpo = json.dumps({"codigo": "CODIGO-VALIDO", "nodo": "nodo-test-1", "huella": "abc123"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                datos = json.loads(resp.read().decode())
                self.assertIn("contenedor", datos)
                self.assertIn("trabajadores", datos["contenedor"])
                self.assertIsInstance(datos["contenedor"]["trabajadores"], int)
                self.assertGreaterEqual(datos["contenedor"]["trabajadores"], 1)
        finally:
            servidor.cerrar()


class TestIntegracionCLI(unittest.TestCase):
    """Pruebas de integración del CLI completo."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.archivo_codigos = Path(self.tmp.name) / "codigos.json"
        self.archivo_nodos = Path(self.tmp.name) / "nodos.json"

    def tearDown(self):
        self.tmp.cleanup()

    def test_flujo_completo_codigo_luego_servir(self):
        """Generar código, luego usarlo para emparejar un nodo."""
        # 1. Generar código
        with patch("colmena_emparejar.ARCHIVO_CODIGOS", self.archivo_codigos):
            with patch("colmena_emparejar.reloj", return_value=1_800_000_000.0):
                salida = E.comando_codigo([])
        self.assertIn("Código de emparejado", salida)
        codigo = salida.split(": ")[1].strip()

        # 2. Servidor recibe el código
        def manejador(*args, **kwargs):
            return E.ManejadorEmparejar(
                *args,
                archivo_codigos=self.archivo_codigos,
                archivo_nodos=self.archivo_nodos,
                reloj=lambda: 1_800_000_000.0,
                **kwargs
            )
        servidor = ServidorFalso(manejador)
        try:
            import urllib.request
            cuerpo = json.dumps({"codigo": codigo, "nodo": "nodo-integracion", "huella": "huella-integracion"}).encode()
            req = urllib.request.Request(servidor.url(), data=cuerpo, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                datos = json.loads(resp.read().decode())
                self.assertTrue(datos["ok"])
        finally:
            servidor.cerrar()

        # 3. Verificar nodo registrado
        nodos = json.loads(self.archivo_nodos.read_text(encoding="utf-8"))
        self.assertIn("nodo-integracion", nodos)
        self.assertEqual(nodos["nodo-integracion"]["huella"], "huella-integracion")


if __name__ == "__main__":
    unittest.main()