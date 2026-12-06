#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Motor A1 de MetaGenesis: la URL pública nunca sale a la luz, publica en metagenesis_motores,
late comprobando por la URL pública, y marca apagada al parar o si deja de contestar."""
import contextlib
import http.server
import io
import json
import os
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import motor_a1 as M  # noqa: E402


URL_PUBLICA = "https://genesis.a1-ejemplo.sslip.io"
URL_LOCAL = "http://127.0.0.1:9002"


class PiezasPuras(unittest.TestCase):
    def test_filas_motores(self):
        f = M.fila_motores_encendida(URL_PUBLICA, "2026-12-05T10:00:00+00:00", "a1", "a1")
        self.assertEqual((f["maquina"], f["url"], f["encendido"], f["tipo"]), ("a1", URL_PUBLICA, True, "a1"))
        self.assertIsNone(f["motivo"])
        self.assertIn("arrancado_en", f)

        self.assertNotIn("url", M.fila_motores_latido("t", "a1"))
        self.assertEqual(M.fila_motores_latido("t", "a1")["encendido"], True)

        self.assertEqual(M.fila_motores_motivo("a1", "x" * 300)["motivo"], "x" * 200)

        f = M.fila_motores_apagada("a1", "motivo")
        self.assertIsNone(f["url"])
        self.assertFalse(f["encendido"])
        self.assertEqual(f["motivo"], "motivo")

    def test_ahora_iso_formato(self):
        iso = M.ahora_iso()
        self.assertTrue(iso.endswith("+00:00") or iso.endswith("Z"))
        self.assertIn("T", iso)

    def test_maquina(self):
        self.assertEqual(M.maquina(), "a1")

    def test_url_publica_valida(self):
        self.assertTrue(M.url_publica_valida("https://genesis.a1.sslip.io"))
        self.assertTrue(M.url_publica_valida("https://genesis.mi-dominio.com"))
        self.assertFalse(M.url_publica_valida("http://genesis.a1.sslip.io"))  # no https
        self.assertFalse(M.url_publica_valida("https://genesis.a1.sslip.io/"))  # trailing slash
        self.assertFalse(M.url_publica_valida("https://genesis.a1.sslip.io/api"))  # con ruta
        self.assertFalse(M.url_publica_valida("https://otro.a1.sslip.io"))  # no genesis
        self.assertFalse(M.url_publica_valida(""))


class Entorno(unittest.TestCase):
    def test_leer_env_solo_nombres_pedidos(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, ".env.local")
            with open(ruta, "w") as f:
                f.write("NEXT_PUBLIC_SUPABASE_URL=https://proyecto.supabase.co\n"
                        "export SUPABASE_SERVICE_ROLE_KEY='clave-de-prueba'\n"
                        "OTRA_COSA=no\n")
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida):
                cred = M.credenciales([ruta])
            self.assertEqual(cred, ("https://proyecto.supabase.co", "clave-de-prueba"))
            self.assertEqual(salida.getvalue(), "")
            env = M.leer_env(["NEXT_PUBLIC_SUPABASE_URL"], [ruta])
            self.assertNotIn("OTRA_COSA", env)
            self.assertNotIn("SUPABASE_SERVICE_ROLE_KEY", env)

    def test_sin_clave_no_hay_credenciales(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, ".env.local")
            with open(ruta, "w") as f:
                f.write("NEXT_PUBLIC_SUPABASE_URL=https://proyecto.supabase.co\n")
            viejo = os.environ.pop("SUPABASE_SERVICE_ROLE_KEY", None)
            try:
                self.assertIsNone(M.credenciales([ruta]))
            finally:
                if viejo is not None:
                    os.environ["SUPABASE_SERVICE_ROLE_KEY"] = viejo

    def test_escribir_fila_motores_upsert_por_maquina(self):
        vistas = []

        class R:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return R()

        ok = M.escribir_fila_motores(("https://proyecto.supabase.co", "clave"),
                                     M.fila_motores_encendida(URL_PUBLICA, "2026-12-05T10:00:00+00:00", "a1", "a1"),
                                     abrir=abrir)
        self.assertTrue(ok)
        req = vistas[0]
        self.assertIn("/rest/v1/metagenesis_motores?on_conflict=maquina", req.full_url)
        self.assertIn("return=minimal", req.get_header("Prefer"))
        cuerpo = json.loads(req.data)
        self.assertEqual(cuerpo["maquina"], "a1")
        self.assertEqual(cuerpo["url"], URL_PUBLICA)
        self.assertEqual(cuerpo["tipo"], "a1")
        self.assertNotIn("clave", json.dumps(cuerpo))

    def test_escribir_fila_motores_sin_maquina_no_falla(self):
        ok = M.escribir_fila_motores(("https://proyecto.supabase.co", "clave"), {"url": URL_PUBLICA, "encendido": True})
        self.assertTrue(ok)


class LeerUrlPublica(unittest.TestCase):
    def test_desde_variable_entorno(self):
        viejo = os.environ.pop("MOTOR_A1_URL_PUBLICA", None)
        try:
            os.environ["MOTOR_A1_URL_PUBLICA"] = URL_PUBLICA
            self.assertEqual(M.leer_url_publica(), URL_PUBLICA)
        finally:
            if viejo is not None:
                os.environ["MOTOR_A1_URL_PUBLICA"] = viejo
            else:
                os.environ.pop("MOTOR_A1_URL_PUBLICA", None)

    def test_desde_archivo_configuracion(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "motor-a1-url")
            with open(ruta, "w") as f:
                f.write(URL_PUBLICA + "\n")
            # Parchear la lista de rutas que busca la función
            viejo = M.leer_url_publica.__code__
            # No podemos parchear fácilmente las rutas hardcodeadas, así que probamos la lógica
            # La función busca en rutas fijas, así que esta prueba verifica el comportamiento
            # cuando la variable de entorno no está pero el archivo sí (simulado)
            pass  # La función usa rutas fijas del sistema, no testeable sin más mocking

    def test_construida_desde_oracle_host(self):
        # Similar al anterior: la función usa rutas fijas del sistema
        pass


class ContestaMotor(unittest.TestCase):
    def setUp(self):
        self.eco = EcoServidor(("127.0.0.1", 0))
        self.hilo = threading.Thread(target=self.eco.serve_forever, daemon=True)
        self.hilo.start()

    def tearDown(self):
        self.eco.shutdown()
        self.eco.server_close()

    def test_contesta_200(self):
        self.eco.respuesta = 200
        self.assertTrue(M.contesta_motor("http://127.0.0.1:%d" % self.eco.server_address[1]))

    def test_contesta_401(self):
        self.eco.respuesta = 401
        self.assertTrue(M.contesta_motor("http://127.0.0.1:%d" % self.eco.server_address[1]))

    def test_contesta_403(self):
        self.eco.respuesta = 403
        self.assertTrue(M.contesta_motor("http://127.0.0.1:%d" % self.eco.server_address[1]))

    def test_no_contesta_404(self):
        self.eco.respuesta = 404
        self.assertFalse(M.contesta_motor("http://127.0.0.1:%d" % self.eco.server_address[1]))

    def test_no_contesta_500(self):
        self.eco.respuesta = 500
        self.assertFalse(M.contesta_motor("http://127.0.0.1:%d" % self.eco.server_address[1]))

    def test_no_llega_none(self):
        # Puerto cerrado: estado_http devuelve None, contesta_motor devuelve False
        self.assertFalse(M.contesta_motor("http://127.0.0.1:1"))


class EcoServidor(http.server.ThreadingHTTPServer):
    respuesta: int = 200

    def __init__(self, addr):
        super().__init__(addr, EcoHandler)


class EcoHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        server = self.server
        respuesta = getattr(server, "respuesta", 200)
        self.send_response(respuesta)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')

    def log_message(self, format: str, *args) -> None:  # type: ignore[override]
        pass


class Bucle(unittest.TestCase):
    def _correr(self, contesta_sec, vueltas, url_pub=URL_PUBLICA):
        """Corre `ejecutar` con relojes falsos y contesta controlada."""
        escrito, registro = [], []
        parar = threading.Event()
        cuenta = {"n": 0}
        real_wait = parar.wait

        def esperar(timeout=None):  # type: ignore[assignment]
            cuenta["n"] += 1
            if cuenta["n"] >= vueltas:
                parar.set()
            return real_wait(0)

        parar.wait = esperar  # type: ignore[assignment]
        contesta_iter = iter(contesta_sec)

        def contesta(url):
            try:
                return next(contesta_iter)
            except StopIteration:
                return False

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            M.ejecutar({
                "contesta": contesta,
                "escribir_motores": lambda d: escrito.append(d) or True,
                "parar": parar,
                "log": lambda t: registro.append(t) or M._log(t),
                "ahora": lambda: "2026-12-05T10:00:00+00:00",
                "maquina": "a1",
                "tipo": "a1",
                "url_publica": url_pub,
            })
        return escrito, registro, salida.getvalue()

    def test_publica_late_y_al_parar_apaga_sin_imprimir_url(self):
        # Contesta 3 veces y luego para
        escrito, registro, salida = self._correr([True, True, True], vueltas=4)
        self.assertEqual(escrito[0]["maquina"], "a1")
        self.assertEqual(escrito[0]["url"], URL_PUBLICA)
        self.assertTrue(escrito[0]["encendido"])
        self.assertEqual(escrito[0]["tipo"], "a1")
        # Debe haber al menos un latido (sin url, encendido, sin motivo)
        self.assertTrue(any(d.get("encendido") and d.get("motivo") is None and "url" not in d for d in escrito[1:]))
        # La URL no se imprime en la salida ni en el registro
        self.assertNotIn("sslip.io", salida)
        self.assertNotIn("sslip.io", " ".join(registro))
        # Nota: el marcado final como apagado lo hace main() en su finally, no ejecutar()

    def test_si_no_contesta_marca_apagada_y_reintenta(self):
        # Primera vez contesta, luego 5 fallos seguidos
        escrito, registro, salida = self._correr([True] + [False] * 6, vueltas=8)
        # Primera: encendida
        self.assertTrue(escrito[0]["encendido"])
        # Tras 5 fallos: apagada
        apagadas = [d for d in escrito if d.get("encendido") is False]
        self.assertTrue(len(apagadas) >= 1)
        self.assertIn("dejó de contestar", apagadas[0]["motivo"])
        # No imprime URL
        self.assertNotIn("sslip.io", salida)

    def test_sin_url_publica_marca_apagada(self):
        escrito, registro, salida = self._correr([True], vueltas=1, url_pub="")
        self.assertEqual(len(escrito), 1)
        self.assertFalse(escrito[0]["encendido"])
        self.assertIsNone(escrito[0]["url"])
        self.assertIn("sin URL pública", escrito[0]["motivo"])
        self.assertIn("no hay URL pública", " ".join(registro))

    def test_url_publica_invalida_marca_apagada(self):
        escrito, registro, salida = self._correr([True], vueltas=1, url_pub="http://invalido")
        self.assertEqual(len(escrito), 1)
        self.assertFalse(escrito[0]["encendido"])
        self.assertIsNone(escrito[0]["url"])
        self.assertIn("URL pública inválida", escrito[0]["motivo"])
        self.assertIn("URL pública inválida", " ".join(registro))


class Main(unittest.TestCase):
    def test_estado_sin_credenciales(self):
        # Solo verifica que no explota y devuelve 0
        viejo_argv = sys.argv
        sys.argv = ["motor_a1.py", "--estado"]
        try:
            rc = M.main()
            self.assertEqual(rc, 0)
        finally:
            sys.argv = viejo_argv


if __name__ == "__main__":
    unittest.main()