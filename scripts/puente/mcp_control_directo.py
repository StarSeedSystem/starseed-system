#!/usr/bin/env python3
"""Servidor MCP del control directo por stdio (FFS1221-20 · FF-CLI-30, FF-MCP-01..14).

Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).

Solo entrada y salida: lo que hace cada herramienta está en `mcp_control_directo_logica.py`. No ejecuta
nada: entrega las órdenes al puente inyectado en `Servidor`. Hoy no hay puente a una neurona real, así
que al arrancarlo suelto contesta «sin neurona conectada».

Cada orden corre en su hilo para que `stop` no espere a ninguna: al leerlo corta las que estén en curso.
"""

import json
import pathlib
import sys
import threading
import time

_CARPETA = str(pathlib.Path(__file__).resolve().parent)
if _CARPETA not in sys.path:
    sys.path.insert(0, _CARPETA)

import mcp_control_directo_logica as logica

PROTOCOLOS = ("2025-06-18", "2025-03-26", "2024-11-05")
INSTRUCCIONES = (
    "Control directo de una neurona de StarSeed. Las órdenes pasan por la compuerta de esa neurona. "
    "stop funciona siempre. Conducir necesita el permiso de la persona, que aquí no se puede dar."
)
MAX_LINEA = 256 * 1024
MAX_EN_CURSO = 16
ESPERA_CIERRE_S = 5.0


def _error(ident, codigo: int, mensaje: str) -> dict:
    return {"jsonrpc": "2.0", "id": ident, "error": {"code": codigo, "message": mensaje}}


def _resultado(ident, r: logica.Resultado) -> dict:
    cuerpo = {"ok": r.ok, "texto": r.texto}
    if r.fallo:
        cuerpo["fallo"] = r.fallo
    if r.datos is not None:
        cuerpo["datos"] = r.datos
    contenido = {"content": [{"type": "text", "text": json.dumps(cuerpo, ensure_ascii=False)}]}
    if not r.ok:
        contenido["isError"] = True
    return {"jsonrpc": "2.0", "id": ident, "result": contenido}


class Servidor:
    def __init__(self, puente=None):
        self._puente = puente or logica.SinNeurona()
        self._cerrojo = threading.Lock()
        self._salida_cerrojo = threading.Lock()
        self._en_curso: set[threading.Event] = set()

    def cortar(self) -> None:
        """Corta todas las órdenes en curso. No espera a ninguna."""
        with self._cerrojo:
            for corte in self._en_curso:
                corte.set()

    def _preparar(self, peticion):
        """(respuesta, None) si se contesta ya; (None, trabajo) si hay que correr una herramienta."""
        ident = peticion.get("id") if isinstance(peticion, dict) else None
        if isinstance(ident, (dict, list)):
            return _error(None, -32600, "id no válido"), None
        if not isinstance(peticion, dict) or peticion.get("jsonrpc") != "2.0":
            return _error(ident, -32600, "Petición no válida"), None
        metodo, params = peticion.get("method"), peticion.get("params")
        if "id" not in peticion:
            return None, None
        if not isinstance(metodo, str):
            return _error(ident, -32600, "Petición no válida"), None
        params = {} if params is None else params
        if not isinstance(params, dict):
            return _error(ident, -32602, "params debe ser un objeto"), None
        if metodo == "initialize":
            version = params.get("protocolVersion")
            return {"jsonrpc": "2.0", "id": ident, "result": {
                "protocolVersion": version if version in PROTOCOLOS else PROTOCOLOS[0],
                "serverInfo": {"name": "starseed-control-directo", "version": "1.0.0"},
                "capabilities": {"tools": {}},
                "instructions": INSTRUCCIONES,
            }}, None
        if metodo == "ping":
            return {"jsonrpc": "2.0", "id": ident, "result": {}}, None
        if metodo == "tools/list":
            return {"jsonrpc": "2.0", "id": ident, "result": {"tools": logica.HERRAMIENTAS}}, None
        if metodo != "tools/call":
            return _error(ident, -32601, "Método desconocido"), None
        nombre, args = params.get("name"), params.get("arguments")
        if not isinstance(nombre, str) or nombre not in logica.ESQUEMAS:
            return _error(ident, -32602, "herramienta desconocida"), None
        args = {} if args is None else args
        fallo = logica.error_de_entrada(nombre, args)
        if fallo:
            return _error(ident, -32602, fallo), None
        corte = threading.Event()
        if nombre == "stop":
            self.cortar()
        else:
            with self._cerrojo:
                if len(self._en_curso) >= MAX_EN_CURSO:
                    return _error(ident, -32000, "demasiadas órdenes en curso"), None
                self._en_curso.add(corte)
        return None, (ident, nombre, args, corte)

    def _correr(self, trabajo) -> dict:
        ident, nombre, args, corte = trabajo
        try:
            return _resultado(ident, logica.ejecutar(nombre, args, self._puente, corte))
        except Exception as e:
            return _error(ident, -32603, f"error interno ({type(e).__name__})")
        finally:
            with self._cerrojo:
                self._en_curso.discard(corte)

    def atender(self, peticion) -> dict | None:
        """Atiende una petición JSON-RPC y espera su respuesta; None para las notificaciones."""
        respuesta, trabajo = self._preparar(peticion)
        return self._correr(trabajo) if trabajo else respuesta

    def _escribir(self, salida, respuesta: dict | None) -> None:
        if respuesta is None:
            return
        # ASCII: un carácter suelto que no se pueda codificar no debe perder la respuesta.
        linea = json.dumps(respuesta) + "\n"
        with self._salida_cerrojo:
            try:
                salida.write(linea.encode())
                salida.flush()
            except (OSError, ValueError):
                self.cortar()  # quien llamaba ya no está

    def servir(self, entrada, salida) -> None:
        """Lee una petición por línea (binario) hasta el final de la entrada y no deja hilos trabajando."""
        hilos: list[threading.Thread] = []
        try:
            while linea := entrada.readline(MAX_LINEA + 1):
                if len(linea) > MAX_LINEA:
                    while linea and not linea.endswith(b"\n"):
                        linea = entrada.readline(MAX_LINEA)
                    self._escribir(salida, _error(None, -32600, "Petición demasiado grande"))
                    continue
                if not linea.strip():
                    continue
                try:
                    peticion = json.loads(linea)
                except (ValueError, RecursionError):
                    self._escribir(salida, _error(None, -32700, "JSON no válido"))
                    continue
                respuesta, trabajo = self._preparar(peticion)
                if trabajo is None:
                    self._escribir(salida, respuesta)
                    continue
                hilos = [h for h in hilos if h.is_alive()]
                hilo = threading.Thread(
                    target=lambda t=trabajo: self._escribir(salida, self._correr(t)), daemon=True)
                try:
                    hilo.start()
                    hilos.append(hilo)
                except RuntimeError:  # la máquina no da más hilos: se hace aquí mismo
                    self._escribir(salida, self._correr(trabajo))
        finally:
            # Lo que ya se pidió tiene un momento para acabar; después se corta.
            for espera in (ESPERA_CIERRE_S, 1.0):
                limite = time.monotonic() + espera
                for h in hilos:
                    h.join(max(0.0, limite - time.monotonic()))
                self.cortar()


def main() -> None:
    try:
        Servidor().servir(sys.stdin.buffer, sys.stdout.buffer)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
