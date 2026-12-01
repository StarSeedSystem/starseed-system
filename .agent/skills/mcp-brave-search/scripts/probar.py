#!/usr/bin/env python3
"""Comprueba la conexión MCP brave-search contra el servidor real por stdio."""

import argparse
import json
import os
import select
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
SERVIDOR = RAIZ / "scripts" / "puente" / "mcp_director.py"
PLAZO_S = 30
HERRAMIENTAS = ("brave_estado", "brave_probar", "brave_buscar")


class MockBraveHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        respuesta = {
            "web": {
                "results": [
                    {
                        "title": "StarSeed OS",
                        "url": "https://starseed-os.vercel.app",
                        "description": "Sistema Operativo Social Descentralizado",
                    }
                ]
            }
        }
        self.wfile.write(json.dumps(respuesta).encode("utf-8"))

    def log_message(self, format, *args):
        pass


class MockBraveServer:
    def __init__(self):
        self.server = HTTPServer(("127.0.0.1", 0), MockBraveHandler)
        self.port = self.server.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}/res/v1/web/search"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        time.sleep(0.1)

    def shutdown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=1)


class Cliente:
    def __init__(self, entorno_extra=None):
        entorno = dict(os.environ)
        if entorno_extra:
            entorno.update(entorno_extra)
        self.proc = subprocess.Popen(
            [sys.executable, str(SERVIDOR)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=entorno,
            text=True,
        )
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.stdin, self.stdout = self.proc.stdin, self.proc.stdout
        self.ident = 0

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        for canal in (self.proc.stdin, self.proc.stdout, self.proc.stderr):
            if canal is not None:
                canal.close()
        self.proc.kill()
        self.proc.wait()

    def enviar(self, metodo, params=None):
        self.ident += 1
        peticion = {
            "jsonrpc": "2.0",
            "id": self.ident,
            "method": metodo,
            "params": params or {},
        }
        self.stdin.write(json.dumps(peticion) + "\n")
        self.stdin.flush()
        if not select.select([self.stdout], [], [], PLAZO_S)[0]:
            raise TimeoutError("el servidor MCP no respondió en %d s" % PLAZO_S)
        respuesta = json.loads(self.stdout.readline())
        if "error" in respuesta:
            raise RuntimeError(str(respuesta["error"]))
        return respuesta["result"]

    def herramienta(self, nombre, argumentos=None):
        r = self.enviar("tools/call", {"name": nombre, "arguments": argumentos or {}})
        if r.get("isError"):
            raise RuntimeError(r["content"][0]["text"])
        return r["content"][0]["text"]


def probar(simular=False):
    pasos = {}
    mock_server = None
    entorno_extra = {}
    try:
        if simular:
            mock_server = MockBraveServer()
            entorno_extra["BRAVE_API_KEY"] = "clave-de-prueba-simulacion"
            entorno_extra["STARSEED_BRAVE_URL"] = mock_server.url

        with Cliente(entorno_extra) as c:
            pasos["initialize"] = c.enviar(
                "initialize", {"protocolVersion": "2025-06-18"}
            )["serverInfo"]["name"]
            nombres = [h["name"] for h in c.enviar("tools/list")["tools"]]
            faltan = [h for h in HERRAMIENTAS if h not in nombres]
            if faltan:
                raise RuntimeError("faltan herramientas brave-search: %s" % faltan)
            pasos["tools/list"] = list(HERRAMIENTAS)
            estado = json.loads(c.herramienta("brave_estado"))
            if not estado.get("configurada"):
                raise RuntimeError("brave no configurado: %s" % estado)
            pasos["brave_estado"] = estado
            probar_texto = c.herramienta("brave_probar")
            pasos["brave_probar"] = probar_texto
            busqueda = json.loads(
                c.herramienta("brave_buscar", {"q": "StarSeed OS", "limite": 2})
            )
            pasos["brave_buscar"] = {
                "resultados": len(busqueda),
                "primer_titulo": busqueda[0]["titulo"] if busqueda else None,
            }
    finally:
        if mock_server:
            mock_server.shutdown()
    return pasos


def main():
    ap = argparse.ArgumentParser(
        description=(__doc__ or "Prueba MCP brave-search").splitlines()[0]
    )
    ap.add_argument(
        "--simular",
        action="store_true",
        help="usa un servidor HTTP falso de Brave (sin credenciales reales)",
    )
    op = ap.parse_args()
    if not SERVIDOR.is_file():
        print(
            json.dumps({"ok": False, "detalle": "falta %s" % SERVIDOR}, ensure_ascii=False)
        )
        return 1
    pasos = {}
    try:
        pasos = probar(op.simular)
        datos, codigo = {"ok": True, "pasos": pasos}, 0
    except (OSError, RuntimeError, TimeoutError, ValueError, KeyError, IndexError) as e:
        datos, codigo = {"ok": False, "detalle": str(e), "pasos": pasos}, 1
    print(json.dumps(datos, ensure_ascii=False, indent=2, default=str))
    return codigo


if __name__ == "__main__":
    sys.exit(main())