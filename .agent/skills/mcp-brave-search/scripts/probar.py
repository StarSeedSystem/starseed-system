#!/usr/bin/env python3
"""Prueba de extremo a extremo del MCP brave-search del Chat Director (solo lectura)."""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
MCP = RAIZ / "scripts" / "puente" / "mcp_director.py"
VARIABLES = ("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY")
HERRAMIENTAS = ("brave_estado", "brave_probar", "brave_buscar")


def _peticion(ident, metodo, params=None):
    return {"jsonrpc": "2.0", "id": ident, "method": metodo, "params": params or {}}


def _llamada(ident, nombre, argumentos=None):
    return _peticion(ident, "tools/call", {"name": nombre, "arguments": argumentos or {}})


def _respuestas(salida):
    encontrados = {}
    for linea in salida.splitlines():
        try:
            datos = json.loads(linea)
        except json.JSONDecodeError:
            continue
        if isinstance(datos.get("id"), int):
            encontrados[datos["id"]] = datos
    return encontrados


def _texto(respuesta, secretos=()):
    if "error" in respuesta:
        return "Error JSON-RPC: %s" % respuesta["error"].get("message")
    resultado = respuesta.get("result", {})
    texto = str(resultado.get("content", [{}])[0].get("text", ""))
    if resultado.get("isError"):
        raise ValueError(texto)
    for valor in secretos:
        texto = texto.replace(valor, "***")
    return texto


def probar(q=None):
    if not MCP.is_file():
        raise ValueError("falta %s" % MCP)
    entorno = dict(os.environ)
    secreto = next((entorno[n].strip() for n in VARIABLES if (entorno.get(n) or "").strip()), "")
    if not secreto:
        raise ValueError("sin conexión: define una de %s" % ", ".join(VARIABLES))
    peticiones = [_peticion(1, "initialize", {"protocolVersion": "2025-06-18"}),
                  _peticion(2, "tools/list"), _llamada(3, "brave_estado"),
                  _llamada(4, "brave_probar")]
    if q:
        peticiones.append(_llamada(5, "brave_buscar", {"q": q, "limite": 3}))
    entrada = "\n".join(json.dumps(p, ensure_ascii=False) for p in peticiones) + "\n"
    hecho = subprocess.run([sys.executable, str(MCP)], input=entrada, capture_output=True,
                           text=True, timeout=30, env=entorno)
    if hecho.returncode != 0:
        raise ValueError("el MCP terminó con %d: %s" % (hecho.returncode, hecho.stderr.strip()))
    respuestas = _respuestas(hecho.stdout)
    if "protocolVersion" not in respuestas.get(1, {}).get("result", {}):
        raise ValueError("initialize no respondió")
    nombres = [h["name"] for h in respuestas.get(2, {}).get("result", {}).get("tools", [])]
    faltan = [n for n in HERRAMIENTAS if n not in nombres]
    if faltan:
        raise ValueError("faltan herramientas: %s" % ", ".join(faltan))
    pasos = {"initialize": respuestas[1]["result"].get("serverInfo", {}).get("name", ""),
             "tools/list": list(HERRAMIENTAS)}
    estado = json.loads(_texto(respuestas.get(3), [secreto]))
    if not estado.get("configurada"):
        raise ValueError("sin conexión: brave_estado dice configurada=false")
    pasos["brave_estado"] = {"variable": estado.get("variable"), "modo": estado.get("modo")}
    prueba = _texto(respuestas.get(4), [secreto])
    if "Conexión OK" not in prueba:
        raise ValueError(prueba)
    pasos["brave_probar"] = prueba
    if q:
        resultados = json.loads(_texto(respuestas.get(5), [secreto]))
        pasos["brave_buscar"] = {"consulta": q, "resultados": len(resultados)}
    return {"ok": True, "pasos": pasos}


def main():
    parser = argparse.ArgumentParser(
        description=(__doc__ or "Prueba MCP brave-search").splitlines()[0])
    parser.add_argument("--q", help="consulta opcional para brave_buscar")
    args = parser.parse_args()
    try:
        datos = probar(args.q)
    except (ValueError, OSError, subprocess.TimeoutExpired) as fallo:
        print(json.dumps({"ok": False, "detalle": str(fallo)}, ensure_ascii=False, indent=2))
        return 1
    print(json.dumps(datos, ensure_ascii=False, indent=2, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
