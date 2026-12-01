#!/usr/bin/env python3
"""Prueba de extremo a extremo del MCP brave-search del Chat Director (solo lectura)."""

import argparse
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
MCP = RAIZ / "scripts" / "puente" / "mcp_director.py"
VARIABLES = ("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY")
HERRAMIENTAS = ("brave_estado", "brave_probar", "brave_buscar")
CLAVE_FALSA = "clave-de-prueba-no-real"
RESULTADO_FALSO = {"title": "StarSeed OS", "url": "https://starseed-os.vercel.app",
                   "description": "<b>hogar</b> del OS"}


class _BraveFalso(BaseHTTPRequestHandler):
    """Sirve una respuesta web mínima con la forma real de la API de Brave."""

    def do_GET(self):
        cuerpo = json.dumps({"web": {"results": [RESULTADO_FALSO]}}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, format, *args):
        return

def _llamada(ident, nombre, argumentos=None):
    params = {"name": nombre, "arguments": argumentos or {}}
    return {"jsonrpc": "2.0", "id": ident, "method": "tools/call", "params": params}

def _texto(respuesta, secretos):
    respuesta = respuesta or {}
    resultado = respuesta.get("result", {})
    if "error" in respuesta:
        return "Error JSON-RPC: %s" % respuesta["error"].get("message")
    texto = str(resultado.get("content", [{}])[0].get("text", ""))
    if resultado.get("isError"):
        raise ValueError(texto)
    for valor in secretos:
        texto = texto.replace(valor, "***") if valor else texto
    return texto

def probar(q=None, simular=False):
    entorno = dict(os.environ)
    secretos = []
    peticiones = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize",
         "params": {"protocolVersion": "2025-06-18"}},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        _llamada(3, "brave_estado"),
        _llamada(4, "brave_probar"),
    ]
    if q:
        peticiones.append(_llamada(5, "brave_buscar", {"q": q, "limite": 2}))
    entrada = "\n".join(json.dumps(p, ensure_ascii=False) for p in peticiones) + "\n"
    servidor = None
    if simular:
        servidor = HTTPServer(("127.0.0.1", 0), _BraveFalso)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        entorno = dict(entorno, BRAVE_API_KEY=CLAVE_FALSA)
        entorno["STARSEED_BRAVE_URL"] = "http://127.0.0.1:%d/res/v1/web/search" % servidor.server_port
        secretos = [CLAVE_FALSA]
    try:
        hecho = subprocess.run(
            [sys.executable, str(MCP)], input=entrada, capture_output=True, text=True,
            timeout=30, env=entorno,
        )
    finally:
        if servidor is not None:
            servidor.shutdown()
            servidor.server_close()
    if hecho.returncode != 0:
        raise ValueError("el MCP terminó con %d: %s" % (hecho.returncode, hecho.stderr.strip()))
    respuestas = {d["id"]: d for d in (
        json.loads(l) for l in hecho.stdout.splitlines() if l.strip())
        if isinstance(d.get("id"), int)}
    if "protocolVersion" not in respuestas.get(1, {}).get("result", {}):
        raise ValueError("initialize no respondió")
    nombres = {h["name"] for h in respuestas.get(2, {}).get("result", {}).get("tools", [])}
    if not set(HERRAMIENTAS) <= nombres:
        raise ValueError("faltan herramientas brave-search")
    estado = json.loads(_texto(respuestas.get(3), secretos))
    if not estado.get("configurada"):
        raise ValueError("sin conexión: define %s" % ", ".join(VARIABLES))
    prueba = _texto(respuestas.get(4), secretos)
    if "Conexión OK" not in prueba:
        raise ValueError(prueba)
    lineas = ["MCP brave-search OK · variable=%s · modo=%s" % (
        estado["variable"], estado["modo"]), prueba]
    if q:
        lineas.append("Búsqueda: " + _texto(respuestas.get(5), secretos))
    return "\n".join(lineas)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--q", help="búsqueda web opcional de comprobación")
    parser.add_argument("--simular", action="store_true",
                        help="prueba el cableado con un Brave falso local, sin credenciales reales")
    args = parser.parse_args()
    try:
        print(probar(args.q, args.simular))
    except (ValueError, OSError, subprocess.TimeoutExpired) as fallo:
        print("Fallo: %s" % fallo, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
