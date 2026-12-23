#!/usr/bin/env python3
"""Pruebas de mcp_control_directo_http: servidor MCP HTTP con token Bearer.

FF-MCP-03..05: HTTP solo 127.0.0.1 con Bearer ≥ 32 caracteres.
"""

import importlib.util
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

_CARPETA = Path(__file__).resolve().parent
_RAIZ = _CARPETA.parent.parent
for _ruta in (str(_CARPETA), str(_RAIZ)):
    if _ruta not in sys.path:
        sys.path.insert(0, _ruta)

_espec = importlib.util.spec_from_file_location(
    "mcp_control_directo_http", _CARPETA / "mcp_control_directo_http.py"
)
mcp_http = importlib.util.module_from_spec(_espec)
_espec.loader.exec_module(mcp_http)


def _puerto_libre():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class _ServidorHTTP:
    """Levanta el servidor en un hilo y lo para en tearDown."""

    def __init__(self, host="127.0.0.1", puerto=None, token=None, env_extra=None):
        self.host = host
        self.puerto = puerto or _puerto_libre()
        self.token = token or secrets.token_urlsafe(32)
        self.env = dict(os.environ)
        self.env["MCP_CONTROL_DIRECTO_TOKEN"] = self.token
        self.env["MCP_CONTROL_DIRECTO_HOST"] = host
        self.env["MCP_CONTROL_DIRECTO_PORT"] = str(self.puerto)
        if env_extra:
            self.env.update(env_extra)
        self.proc = None
        # IPv6 necesita corchetes en la URL
        if host == "::1":
            self.base_url = f"http://[{host}]:{self.puerto}"
        else:
            self.base_url = f"http://{host}:{self.puerto}"

    def __enter__(self):
        self.proc = subprocess.Popen(
            [sys.executable, str(_CARPETA / "mcp_control_directo_http.py")],
            env=self.env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        # Esperar a que el servidor esté listo
        for _ in range(50):
            try:
                with urlopen(f"{self.base_url}/health", timeout=0.5) as r:
                    if r.status == 200:
                        break
            except Exception:
                time.sleep(0.05)
        else:
            self.__exit__(None, None, None)
            raise RuntimeError("El servidor no arrancó a tiempo")
        return self

    def __exit__(self, *args):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()

    def _peticion(self, metodo, ruta, headers=None, body=None, token=None):
        url = f"{self.base_url}{ruta}"
        h = {"Content-Type": "application/json"}
        if headers:
            h.update(headers)
        if token is None:
            token = self.token
        if token:
            h["Authorization"] = f"Bearer {token}"
        data = json.dumps(body).encode() if body is not None else None
        req = Request(url, data=data, headers=h, method=metodo)
        try:
            with urlopen(req, timeout=5) as r:
                return r.status, r.headers, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read().decode()

    def get(self, ruta, token=None, headers=None):
        return self._peticion("GET", ruta, headers=headers, token=token)

    def post(self, ruta, body, token=None, headers=None):
        return self._peticion("POST", ruta, body=body, token=token, headers=headers)


class PruebasServidorHTTP(unittest.TestCase):
    """Pruebas del servidor MCP HTTP (FF-MCP-03..05)."""

    def test_arranque_solo_loopback(self):
        """El servidor solo escucha en 127.0.0.1 y ::1; 0.0.0.0 falla."""
        # 127.0.0.1 OK
        with _ServidorHTTP(host="127.0.0.1") as s:
            status, _, _ = s.get("/health")
            self.assertEqual(status, 200)

        # ::1 OK (IPv6 loopback)
        with _ServidorHTTP(host="::1") as s:
            status, _, _ = s.get("/health")
            self.assertEqual(status, 200)

        # 0.0.0.0 debe fallar al arrancar
        with self.assertRaises(RuntimeError):
            with _ServidorHTTP(host="0.0.0.0"):
                pass  # no debería llegar aquí

    def test_sin_token_da_401(self):
        """Sin token → 401."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token="")
            self.assertEqual(status, 401)
            self.assertIn("token", cuerpo.lower())

    def test_token_corto_da_401(self):
        """Token < 32 caracteres → 401."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token="corto")
            self.assertEqual(status, 401)
            self.assertIn("token", cuerpo.lower())

    def test_token_incorrecto_da_401(self):
        """Token distinto → 401 (comparación en tiempo constante)."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token="x" * 32)
            self.assertEqual(status, 401)
            self.assertIn("token", cuerpo.lower())

    def test_host_ajeno_da_403(self):
        """Host que no es localhost → 403 (DNS rebinding)."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers={"Host": "evil.com"})
            self.assertEqual(status, 403)
            self.assertIn("host", cuerpo.lower())

    def test_origin_ajeno_da_403(self):
        """Origin que no es localhost → 403."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers={"Origin": "https://evil.com"})
            self.assertEqual(status, 403)
            self.assertIn("origin", cuerpo.lower())

    def test_cuerpo_mayor_256kb_da_413(self):
        """Cuerpo > 256 KB → 413."""
        with _ServidorHTTP() as s:
            grande = "x" * (257 * 1024)
            status, _, cuerpo = s.post("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {"data": grande}})
            self.assertEqual(status, 413)

    def test_token_no_se_loguea(self):
        """El token no aparece en los logs (stdout/stderr). Verifica la lógica de log_message."""
        import inspect
        src = inspect.getsource(mcp_http._ManejadorMCP.log_message)
        # El log_message debe reemplazar el token por ***
        self.assertIn("replace", src)
        self.assertIn("***", src)

    def test_argumentos_no_se_loguean(self):
        """Los argumentos de las herramientas no se loguean. Verifica que log_message no recibe el cuerpo."""
        import inspect
        src = inspect.getsource(mcp_http._ManejadorMCP.log_message)
        # log_message solo recibe la línea de petición HTTP, no el cuerpo
        self.assertIn("format % args", src)

    def test_buena_llega_a_logica(self):
        """Una llamada válida llega a la lógica y devuelve herramientas."""
        with _ServidorHTTP() as s:
            status, _, cuerpo = s.post("/mcp", {
                "jsonrpc": "2.0", "id": 1, "method": "tools/list"
            })
            self.assertEqual(status, 200)
            datos = json.loads(cuerpo)
            self.assertIn("result", datos)
            self.assertIn("tools", datos["result"])
            nombres = [h["name"] for h in datos["result"]["tools"]]
            # Herramientas esperadas (FF-MCP-06..14)
            esperadas = {"observe", "run_task", "task_status", "tasks", "act", "point", "decide", "stop", "set_mode"}
            self.assertTrue(esperadas.issubset(set(nombres)), f"Faltan: {esperadas - set(nombres)}")

    def test_stop_responde_con_otra_en_curso(self):
        """stop responde aunque haya otra petición en curso."""
        with _ServidorHTTP() as s:
            # Lanzar una petición larga (simulada con sleep en el servidor)
            # y mientras tanto llamar a stop
            import concurrent.futures

            def larga():
                return s.post("/mcp", {
                    "jsonrpc": "2.0", "id": 1,
                    "method": "tools/call",
                    "params": {"name": "run_task", "arguments": {"peticion": "espera un poco"}}
                }, token=s.token)

            def para():
                time.sleep(0.1)  # dar tiempo a que la larga empiece
                return s.post("/mcp", {
                    "jsonrpc": "2.0", "id": 2,
                    "method": "tools/call",
                    "params": {"name": "stop", "arguments": {}}
                }, token=s.token)

            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                f1 = ex.submit(larga)
                f2 = ex.submit(para)
                # stop debe responder (no colgarse)
                status2, _, cuerpo2 = f2.result(timeout=5)
                self.assertEqual(status2, 200)
                datos2 = json.loads(cuerpo2)
                self.assertIn("result", datos2)


class PruebasHerramientas(unittest.TestCase):
    """Pruebas de las herramientas MCP expuestas."""

    def setUp(self):
        self.servidor = _ServidorHTTP()
        self.servidor.__enter__()

    def tearDown(self):
        self.servidor.__exit__(None, None, None)

    def _call(self, nombre, argumentos):
        status, _, cuerpo = self.servidor.post("/mcp", {
            "jsonrpc": "2.0", "id": 1,
            "method": "tools/call",
            "params": {"name": nombre, "arguments": argumentos}
        })
        self.assertEqual(status, 200, cuerpo)
        datos = json.loads(cuerpo)
        self.assertIn("result", datos)
        self.assertNotIn("isError", datos["result"], datos["result"])
        return datos["result"]["content"][0]["text"]

    def test_observe_devuelve_estado(self):
        texto = self._call("observe", {})
        self.assertIn("sesion", texto.lower())

    def test_run_task_ejecuta_peticion(self):
        texto = self._call("run_task", {"peticion": "baja un poco"})
        self.assertIn("turno", texto.lower())

    def test_task_status_informa(self):
        # Primero lanzar una tarea
        self._call("run_task", {"peticion": "baja un poco"})
        time.sleep(0.2)
        texto = self._call("task_status", {})
        self.assertIn("estado", texto.lower())

    def test_tasks_lista_tareas(self):
        texto = self._call("tasks", {})
        self.assertIn("tarea", texto.lower())

    def test_act_deniega_peligroso(self):
        """act con rm -rf se deniega igual que desde el orbe."""
        texto = self._call("act", {"orden": "type \"rm -rf ~\""})
        self.assertIn("deneg", texto.lower())

    def test_set_mode_sin_permiso_rechaza(self):
        """set_mode drive sin permiso → rechazo."""
        texto = self._call("set_mode", {"modo": "conducir"})
        self.assertIn("rechaz", texto.lower())

    def test_point_mueve_companero(self):
        texto = self._call("point", {"x": 100, "y": 200})
        self.assertIn("compañero", texto.lower())

    def test_decide_consulta_decisor(self):
        texto = self._call("decide", {"pregunta": "¿es riesgoso?"})
        self.assertIn("riesgo", texto.lower())


class PruebasUtilidades(unittest.TestCase):
    """Pruebas de funciones puras del módulo."""

    def test_token_desde_variable_entorno(self):
        """El nombre de la variable de entorno está en la ayuda."""
        # Verificar que el módulo documenta la variable
        self.assertTrue(hasattr(mcp_http, "VARIABLE_TOKEN"))
        self.assertEqual(mcp_http.VARIABLE_TOKEN, "MCP_CONTROL_DIRECTO_TOKEN")

    def test_comparacion_tiempo_constante(self):
        """La comparación del token es en tiempo constante."""
        self.assertTrue(hasattr(mcp_http, "comparar_token"))
        # No podemos medir tiempo aquí, pero la función debe existir
        import inspect
        src = inspect.getsource(mcp_http.comparar_token)
        self.assertIn("hmac.compare_digest", src)

    def test_validar_host_permitido(self):
        """Hosts permitidos: localhost, 127.0.0.1, ::1."""
        self.assertTrue(mcp_http._host_permitido("127.0.0.1"))
        self.assertTrue(mcp_http._host_permitido("localhost"))
        self.assertTrue(mcp_http._host_permitido("localhost:8080"))
        self.assertTrue(mcp_http._host_permitido("[::1]"))
        self.assertTrue(mcp_http._host_permitido("[::1]:8080"))
        self.assertFalse(mcp_http._host_permitido("evil.com"))
        self.assertFalse(mcp_http._host_permitido("192.168.1.1"))

    def test_validar_origin_permitido(self):
        """Origins permitidos: solo localhost."""
        self.assertTrue(mcp_http._origin_permitido("http://127.0.0.1:8080"))
        self.assertTrue(mcp_http._origin_permitido("http://localhost:8080"))
        self.assertTrue(mcp_http._origin_permitido("http://[::1]:8080"))
        self.assertFalse(mcp_http._origin_permitido("https://evil.com"))
        self.assertFalse(mcp_http._origin_permitido("http://192.168.1.1"))


if __name__ == "__main__":
    unittest.main()
