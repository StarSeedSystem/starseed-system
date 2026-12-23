#!/usr/bin/env python3
"""
Servidor MCP del control directo (FFS1221-20, FF-CLI-30, FF-MCP-01..14).
Patrón de `scripts/puente/mcp_director_metagenesis.py`: servidor stdio con herramientas
observe, run_task, task_status, tasks, act, point, decide, stop, set_mode.

La lógica pura está en `mcp_control_directo_logica.py`.
No ejecuta nada por sí mismo: entrega la orden al puente inyectado que habla el contrato
de `architecture/control-directo-protocolo.md`, y si no hay ninguna neurona conectada
responde «sin neurona conectada», nunca un éxito.
`act` y `set_mode` pasan además por una comprobación previa con los mismos vectores de
riesgo que `compuerta-riesgo.ts` (portados en `_logica.py`).
El modo de conducir necesita un permiso explícito de la persona que esta herramienta no puede dar.

Aceptación (unittest, sin red):
- `act` con un borrado recursivo escrito se deniega
- `set_mode` a conducir sin permiso se rechaza
- `stop` funciona siempre
- sin neurona no hay éxito
- entradas mal formadas dan error de MCP y no tumban el servidor
"""

import json
import sys
import os
import pathlib
import asyncio
from typing import Any

# Añadir paths para importar la lógica
_CARPETA = pathlib.Path(__file__).resolve().parent
_RAIZ_MOD = _CARPETA.parent.parent
for _ruta_sys in (str(_CARPETA), str(_RAIZ_MOD)):
    if _ruta_sys not in sys.path:
        sys.path.insert(0, _ruta_sys)

import mcp_control_directo_logica as logica


PROTOCOLOS = ("2025-06-18", "2025-03-26", "2024-11-05")
PROTOCOLO = PROTOCOLOS[0]


def _s(tipo: str, descripcion: str, **extra: Any) -> dict[str, Any]:
    return {"type": tipo, "description": descripcion, **extra}


def _esquema(propiedades: dict[str, Any], requeridos: list[str]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": propiedades,
        "required": requeridos,
        "additionalProperties": False,
    }


# Esquemas de las herramientas (basados en los de la lógica)
ESQUEMAS = logica.ESQUEMAS_ENTRADA

_HERR = [
    ("observe", "Solicita una observación del estado actual (cuadro, elementos, foco)."),
    ("run_task", "Inicia una sesión de control directo con la petición dada."),
    ("task_status", "Consulta el estado de una tarea en curso."),
    ("tasks", "Lista las tareas (activas, completadas o todas)."),
    ("act", "Ejecuta una acción (orden) pasando por comprobación de riesgo. Borrado recursivo se deniega."),
    ("point", "Anclaje visual (pointer lane): apunta a un elemento por instrucción en lenguaje natural."),
    ("decide", "Consulta al decisor de riesgo con un texto y niveles."),
    ("stop", "Detiene la sesión de control. Funciona siempre, incluso sin neurona conectada."),
    ("set_mode", "Cambia el modo de la sesión (ensayo/guia/fondo/conducir). Conducir requiere consentimiento explícito."),
]
HERRAMIENTAS = [
    {"name": n, "description": d, "inputSchema": ESQUEMAS[n]} for n, d in _HERR
]


# ── Puente por defecto (para pruebas sin neurona real) ────────────────────────

async def _enviar_nulo(_msg: logica.MensajeProtocolo) -> str | None:
    return None


def _neurona_nula() -> bool:
    return False


_puente: logica.PuenteControlDirecto = logica.PuenteControlDirecto(
    enviar=_enviar_nulo,
    neurona_conectada=_neurona_nula,
)


def establecer_puente(puente: logica.PuenteControlDirecto) -> None:
    """Reemplaza el puente global (para tests o conexión real)."""
    global _puente
    _puente = puente


def obtener_puente() -> logica.PuenteControlDirecto:
    return _puente


# ── Utilidades JSON-RPC ───────────────────────────────────────────────────────

def _error(ident: Any, codigo: int, mensaje: str) -> dict[str, Any]:
    err = {"code": codigo, "message": mensaje}
    return {"jsonrpc": "2.0", "id": ident, "error": err}


async def _llamar_herramienta(nombre: str, args: dict[str, Any]) -> logica.ResultadoHerramienta:
    """Ejecuta una herramienta y devuelve su resultado; captura errores internos."""
    if nombre not in logica.HERRAMIENTAS_MCP:
        raise ValueError(f"herramienta desconocida: {nombre}")
    try:
        return await logica.HERRAMIENTAS_MCP[nombre](_puente, args)
    except Exception as e:
        # Error interno de la herramienta → error MCP, no tumbar el servidor
        raise RuntimeError(f"error interno en {nombre}: {e}") from e


def _validar_entrada(nombre: str, args: dict[str, Any]) -> None:
    """Valida los argumentos contra el esquema de la herramienta (básico)."""
    # Validación simple: campos requeridos presentes
    esquema = ESQUEMAS.get(nombre, {})
    requeridos = esquema.get("required", [])
    for req in requeridos:
        if req not in args:
            raise ValueError(f"falta campo requerido: {req}")


async def atender(peticion: dict[str, Any]) -> dict[str, Any] | None:
    """Atiende una petición JSON-RPC; None para notificaciones sin respuesta."""
    if not isinstance(peticion, dict) or peticion.get("jsonrpc") != "2.0":
        ident = peticion.get("id") if isinstance(peticion, dict) else None
        return _error(ident, -32600, "Petición no válida")

    metodo = peticion.get("method") or ""
    if "id" not in peticion or metodo.startswith("notifications/"):
        return None

    ident = peticion["id"]

    if metodo == "initialize":
        params = peticion.get("params") or {}
        version = params.get("protocolVersion")
        if version not in PROTOCOLOS:
            version = PROTOCOLO
        resultado = {
            "protocolVersion": version,
            "serverInfo": {"name": "starseed-control-directo", "version": "1.0.0"},
            "capabilities": {"tools": {}},
            "instructions": "MCP control directo: observe, run_task, task_status, tasks, act, point, decide, stop, set_mode",
        }
        return {"jsonrpc": "2.0", "id": ident, "result": resultado}

    if metodo == "ping":
        return {"jsonrpc": "2.0", "id": ident, "result": {}}

    if metodo == "tools/list":
        return {"jsonrpc": "2.0", "id": ident, "result": {"tools": HERRAMIENTAS}}

    if metodo == "tools/call":
        params = peticion.get("params") or {}
        nombre = params.get("name")
        args = params.get("arguments") or {}

        if nombre not in ESQUEMAS:
            return _error(ident, -32602, f"herramienta desconocida: {nombre}")

        try:
            _validar_entrada(nombre, args)
        except ValueError as e:
            return _error(ident, -32602, str(e))

        try:
            resultado = await _llamar_herramienta(nombre, args)
        except RuntimeError as e:
            return _error(ident, -32603, str(e))
        except Exception as e:
            return _error(ident, -32603, f"error inesperado: {type(e).__name__}")

        if resultado.ok:
            contenido = {"content": [{"type": "text", "text": resultado.texto}]}
            if resultado.datos is not None:
                contenido["content"].append({"type": "text", "text": json.dumps(resultado.datos, ensure_ascii=False)})
        else:
            contenido = {"content": [{"type": "text", "text": resultado.texto}], "isError": True}

        return {"jsonrpc": "2.0", "id": ident, "result": contenido}

    return _error(ident, -32601, f"Método desconocido: {metodo}")


async def _bucle_async() -> None:
    loop = asyncio.get_event_loop()
    reader = asyncio.StreamReader()
    protocol = asyncio.StreamReaderProtocol(reader)
    await loop.connect_read_pipe(lambda: protocol, sys.stdin)
    
    while True:
        linea = await reader.readline()
        if not linea:
            break
        linea = linea.decode().strip()
        if not linea:
            continue
        try:
            respuesta = await atender(json.loads(linea))
        except json.JSONDecodeError:
            respuesta = _error(None, -32700, "JSON no válido")
        except Exception as err:
            respuesta = _error(None, -32603, f"error interno: {err}")
        if respuesta is not None:
            sys.stdout.write(json.dumps(respuesta, ensure_ascii=False) + "\n")
            sys.stdout.flush()


def _bucle() -> None:
    asyncio.run(_bucle_async())


if __name__ == "__main__":
    _bucle()
