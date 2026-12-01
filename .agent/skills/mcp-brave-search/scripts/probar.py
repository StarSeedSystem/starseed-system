#!/usr/bin/env python3
"""Prueba de extremo a extremo del MCP brave-search del Chat Director (solo lectura)."""
import argparse, json, os, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

RAIZ = Path(__file__).resolve().parents[4]
MCP = RAIZ / "scripts" / "puente" / "mcp_director.py"
VARIABLES = ("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY")
HERRAMIENTAS = ("brave_estado", "brave_probar", "brave_buscar")

def _peticion(ident, metodo, params=None):
    return {"jsonrpc": "2.0", "id": ident, "method": metodo, "params": params or {}}
def _llamada(ident, nombre, argumentos=None):
    return _peticion(ident, "tools/call", {"name": nombre, "arguments": argumentos or {}})

def _texto(respuesta, secretos):
    if not respuesta:
        return "(sin respuesta)"
    if "error" in respuesta:
        return "Error JSON-RPC: %s" % respuesta["error"].get("message")
    resultado = respuesta.get("result", {})
    texto = str(resultado.get("content", [{}])[0].get("text", ""))
    if resultado.get("isError"):
        raise ValueError(texto)
    for valor in secretos:
        if valor:
            texto = texto.replace(valor, "***")
    return texto

class _BraveFalso(BaseHTTPRequestHandler):
    clave = "clave-de-prueba"
    visto = {}
    log_message = lambda self, format, *args: None

    def do_GET(self):
        partes = urlsplit(self.path)
        tipo = self.headers.get("X-Subscription-Token")
        _BraveFalso.visto = {"ruta": partes.path, "clave": tipo,
                             "q": (parse_qs(partes.query).get("q") or [""])[0]}
        if tipo != _BraveFalso.clave:
            self.send_response(401)
            self.end_headers()
            return
        cuerpo = json.dumps({"web": {"results": [{
            "title": "StarSeed OS", "url": "https://starseed-os.vercel.app",
            "description": "Sistema operativo social"}]}}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

def probar(q="StarSeed OS", simular=False):
    entorno = dict(os.environ)
    secretos, servidor, hilo = [], None, None
    peticiones = [_peticion(1, "initialize", {"protocolVersion": "2025-06-18"}),
                  _peticion(2, "tools/list"), _llamada(3, "brave_estado"),
                  _llamada(4, "brave_buscar", {"q": q, "limite": 3}),
                  _llamada(5, "brave_probar")]
    entrada = "\n".join(json.dumps(p, ensure_ascii=False) for p in peticiones) + "\n"
    try:
        if simular:
            servidor = HTTPServer(("127.0.0.1", 0), _BraveFalso)
            hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
            hilo.start()
            entorno["STARSEED_BRAVE_URL"] = (
                "http://127.0.0.1:%d/res/v1/web/search" % servidor.server_address[1])
            entorno["BRAVE_API_KEY"] = _BraveFalso.clave
            entorno["NO_PROXY"] = entorno["no_proxy"] = "127.0.0.1,localhost"
            secretos = [_BraveFalso.clave]
        hecho = subprocess.run([sys.executable, str(MCP)], input=entrada,
                               capture_output=True, text=True, timeout=30, env=entorno)
    finally:
        if servidor is not None:
            servidor.shutdown()
            if hilo is not None:
                hilo.join(timeout=5)
    if hecho.returncode != 0:
        raise ValueError("el MCP terminó con %d: %s" % (hecho.returncode, hecho.stderr.strip()))
    respuestas = {}
    for linea in hecho.stdout.splitlines():
        try:
            datos = json.loads(linea)
        except json.JSONDecodeError:
            continue
        if isinstance(datos.get("id"), int):
            respuestas[datos["id"]] = datos
    if "protocolVersion" not in respuestas.get(1, {}).get("result", {}):
        raise ValueError("initialize no respondió")
    tools = [h["name"] for h in respuestas.get(2, {}).get("result", {}).get("tools", [])]
    if not all(n in tools for n in HERRAMIENTAS):
        raise ValueError("faltan herramientas: %s" % ", ".join(HERRAMIENTAS))
    estado = json.loads(_texto(respuestas.get(3), secretos))
    if not estado.get("configurada"):
        raise ValueError("sin conexión: define %s" % ", ".join(VARIABLES))
    resultados = json.loads(_texto(respuestas.get(4), secretos))
    prueba = _texto(respuestas.get(5), secretos)
    if "Conexión OK" not in prueba:
        raise ValueError(prueba)
    lineas = ["MCP brave-search OK · variable=%s · modo=%s" % (estado["variable"], estado["modo"]),
              prueba, "Búsqueda «%s»: %d resultado(s)" % (q, len(resultados))]
    return "\n".join(lineas)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--q", default="StarSeed OS", help="consulta de la búsqueda de prueba")
    parser.add_argument("--simular", action="store_true",
                        help="levanta un Brave falso local: prueba el cableado sin credenciales")
    args = parser.parse_args()
    try:
        print(probar(args.q, args.simular))
    except (ValueError, OSError, subprocess.TimeoutExpired) as fallo:
        print("Fallo: %s" % fallo, file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
