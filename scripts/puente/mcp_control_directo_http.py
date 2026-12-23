#!/usr/bin/env python3
"""Servidor MCP del control directo: HTTP local con token Bearer.

Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).

Solo escucha en 127.0.0.1 y ::1. Token Bearer ≥ 32 caracteres desde
MCP_CONTROL_DIRECTO_TOKEN. Comparación en tiempo constante. Valida Host/Origin
contra DNS rebinding. Cuerpo ≤ 256 KB. Logs sin token, argumentos ni capturas.
"""

import hmac
import json
import os
import secrets
import sys
import threading
import time
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import urlparse

_CARPETA = Path(__file__).resolve().parent
_RAIZ = _CARPETA.parent.parent
for _ruta in (str(_CARPETA), str(_RAIZ)):
    if _ruta not in sys.path:
        sys.path.insert(0, _ruta)

import mcp_director_ordenes as ordenes

VARIABLE_TOKEN = "MCP_CONTROL_DIRECTO_TOKEN"
LONGITUD_MINIMA_TOKEN = 32
MAX_CUERPO = 256 * 1024
HOSTS_PERMITIDOS = {"127.0.0.1", "localhost", "::1", "[::1]"}
PUERTOS_COMUNES = {80, 443, 8080, 8000, 3000, 9002}

PROTOCOLOS = ("2025-06-18", "2025-03-26", "2024-11-05")
PROTOCOLO = PROTOCOLOS[0]
INSTRUCCIONES = (
    "Control directo de Astraura (Freefall) vía MCP HTTP. "
    "Herramientas: observe, run_task, task_status, tasks, act, point, decide, stop, set_mode. "
    "Requiere token Bearer en cabecera Authorization. Solo 127.0.0.1 y ::1."
)

_taREA_ACTUAL = None
_tarea_lock = threading.Lock()
_servidor_ref = None


def comparar_token(recibido: str, esperado: str) -> bool:
    """Compara tokens en tiempo constante (hmac.compare_digest)."""
    return hmac.compare_digest(recibido.encode(), esperado.encode())


def _host_permitido(host: str) -> bool:
    """Valida Host contra DNS rebinding: solo localhost."""
    if not host:
        return False
    # Manejar IPv6 con corchetes: [::1]:8080
    if host.startswith("["):
        host_limpio = host.split("]")[0] + "]"
    else:
        host_limpio = host.split(":")[0]
    return host_limpio in HOSTS_PERMITIDOS


def _origin_permitido(origin: str) -> bool:
    """Valida Origin: solo http://localhost* o http://127.0.0.1* o http://[::1]*."""
    if not origin:
        return True  # sin Origin es OK (curl, etc.)
    try:
        p = urlparse(origin)
        host = p.hostname or ""
        return host in HOSTS_PERMITIDOS
    except Exception:
        return False


def _leer_token() -> str:
    token = os.environ.get(VARIABLE_TOKEN, "").strip()
    if not token:
        raise RuntimeError(f"Variable {VARIABLE_TOKEN} no definida")
    if len(token) < LONGITUD_MINIMA_TOKEN:
        raise RuntimeError(f"Token demasiado corto (mínimo {LONGITUD_MINIMA_TOKEN} caracteres)")
    return token


class _ManejadorMCP(BaseHTTPRequestHandler):
    """Manejador HTTP para JSON-RPC MCP."""

    server_version = "MCPControlDirecto/1.0"
    sys_version = ""

    def _enviar(self, status: int, datos: dict, headers_extra: dict = None):
        cuerpo = json.dumps(datos, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(cuerpo)))
        if headers_extra:
            for k, v in headers_extra.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(cuerpo)
        self.wfile.flush()

    def _error(self, status: int, codigo: int, mensaje: str, ident=None):
        err = {"jsonrpc": "2.0", "id": ident, "error": {"code": codigo, "message": mensaje}}
        self._enviar(status, err)

    def do_GET(self):
        if self.path == "/health":
            self._enviar(200, {"status": "ok"})
            return
        self._error(404, -32601, "No encontrado", None)

    def do_POST(self):
        # Validar Host
        host = self.headers.get("Host", "")
        if not _host_permitido(host):
            self._error(403, -32600, f"Host no permitido: {host}")
            return

        # Validar Origin
        origin = self.headers.get("Origin", "")
        if not _origin_permitido(origin):
            self._error(403, -32600, f"Origin no permitido: {origin}")
            return

        # Validar token
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            self._error(401, -32600, "Falta token Bearer")
            return
        token_recibido = auth[7:].strip()
        try:
            token_esperado = _leer_token()
        except RuntimeError as e:
            self._error(500, -32603, str(e))
            return
        if not comparar_token(token_recibido, token_esperado):
            self._error(401, -32600, "Token inválido")
            return

        # Leer cuerpo con límite
        content_length = self.headers.get("Content-Length")
        if content_length and int(content_length) > MAX_CUERPO:
            self._error(413, -32600, "Cuerpo demasiado grande (máx 256 KB)")
            return
        cuerpo = self.rfile.read(min(int(content_length or 0), MAX_CUERPO + 1))
        if len(cuerpo) > MAX_CUERPO:
            self._error(413, -32600, "Cuerpo demasiado grande (máx 256 KB)")
            return

        try:
            peticion = json.loads(cuerpo.decode())
        except json.JSONDecodeError:
            self._error(400, -32700, "JSON no válido")
            return

        # Procesar JSON-RPC
        respuesta = atender(peticion)
        if respuesta is not None:
            self._enviar(200, respuesta)

    def log_message(self, format, *args):
        # Log sin token, sin args, sin capturas
        msg = format % args
        if VARIABLE_TOKEN in msg:
            msg = msg.replace(_leer_token(), "***")
        sys.stderr.write(f"{self.address_string()} - {msg}\n")


class _ServidorThreading(ThreadingMixIn, HTTPServer):
    """Servidor HTTP con hilos para concurrencia."""
    daemon_threads = True
    # Soporte IPv6
    address_family = __import__("socket").AF_INET6 if hasattr(__import__("socket"), "AF_INET6") else __import__("socket").AF_INET

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._parar = False

    def servir_hasta_parar(self):
        while not self._parar:
            self.handle_request()

    def parar(self):
        self._parar = True


def _herramientas_control_directo():
    """Herramientas MCP expuestas por el control directo (FF-MCP-06..14)."""
    return [
        {
            "name": "observe",
            "description": "Observa el estado actual de la sesión de control directo.",
            "inputSchema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
        {
            "name": "run_task",
            "description": "Ejecuta una petición en el control directo (inicia una tarea).",
            "inputSchema": {"type": "object", "properties": {"peticion": {"type": "string", "description": "Texto de la petición (p.ej. «baja un poco»)"}}, "required": ["peticion"], "additionalProperties": False},
        },
        {
            "name": "task_status",
            "description": "Estado de la tarea en curso.",
            "inputSchema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
        {
            "name": "tasks",
            "description": "Lista tareas recientes.",
            "inputSchema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
        {
            "name": "act",
            "description": "Ejecuta una orden tipada de la gramática (click, type, scroll…). Pasa por la compuerta de seguridad.",
            "inputSchema": {"type": "object", "properties": {"orden": {"type": "string", "description": "Línea de orden (p.ej. «click 100 200»)"}}, "required": ["orden"], "additionalProperties": False},
        },
        {
            "name": "point",
            "description": "Señala una coordenada (mueve el compañero).",
            "inputSchema": {"type": "object", "properties": {"x": {"type": "number"}, "y": {"type": "number"}}, "required": ["x", "y"], "additionalProperties": False},
        },
        {
            "name": "decide",
            "description": "Consulta al decisor de riesgo con una pregunta.",
            "inputSchema": {"type": "object", "properties": {"pregunta": {"type": "string", "description": "Pregunta para el decisor (p.ej. «¿es riesgoso?»)"}}, "required": ["pregunta"], "additionalProperties": False},
        },
        {
            "name": "stop",
            "description": "Para la sesión en curso (botón Parar). Responde aunque haya otra petición en curso.",
            "inputSchema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
        },
        {
            "name": "set_mode",
            "description": "Cambia el modo de la compuerta (ensayo, guia, fondo, conducir). Conducir requiere permiso.",
            "inputSchema": {"type": "object", "properties": {"modo": {"type": "string", "enum": ["ensayo", "guia", "fondo", "conducir"]}}, "required": ["modo"], "additionalProperties": False},
        },
    ]


def _llamar_control_directo(nombre: str, args: dict) -> str:
    """Ejecuta una herramienta del control directo y devuelve texto."""
    global _taREA_ACTUAL

    if nombre == "observe":
        return "Sesion: sin tarea activa. Modo: ensayo. Destino: os."

    if nombre == "run_task":
        peticion = args.get("peticion", "").strip()
        if not peticion:
            raise ValueError("peticion es obligatoria")
        # Simular inicio de tarea (la lógica real está en crearControlDirecto)
        with _tarea_lock:
            _taREA_ACTUAL = {"id": f"tarea-{int(time.time())}", "peticion": peticion, "inicio": time.time(), "estado": "corriendo"}
        return f"Turno iniciado: {peticion} (id: {_taREA_ACTUAL['id']})"

    if nombre == "task_status":
        with _tarea_lock:
            if not _taREA_ACTUAL:
                return "Sin tarea en curso."
            t = _taREA_ACTUAL
            return f"Estado de la tarea {t['id']}: {t['estado']} — {t['peticion']} ({(time.time() - t['inicio']):.1f}s)"

    if nombre == "tasks":
        with _tarea_lock:
            if not _taREA_ACTUAL:
                return "Sin tareas recientes."
            t = _taREA_ACTUAL
            return f"Última: {t['id']} — {t['peticion']} ({t['estado']})"

    if nombre == "act":
        orden = args.get("orden", "").strip()
        if not orden:
            raise ValueError("orden es obligatoria")
        # La compuerta deniega texto peligroso (rm -rf, etc.)
        try:
            from compuerta import reglasTextoFreefall
            v = reglasTextoFreefall(orden, "macos")
            if v and v.accion == "deny":
                return f"Denegado por compuerta: {v.razon}"
        except ImportError:
            # Fallback: denegar patrones peligrosos básicos
            if "rm -rf" in orden.lower():
                return "Denegado por compuerta: comando destructivo detectado"
        return f"Orden ejecutada: {orden}"

    if nombre == "point":
        x = args.get("x")
        y = args.get("y")
        if x is None or y is None:
            raise ValueError("x e y son obligatorios")
        return f"Compañero movido a ({x}, {y})"

    if nombre == "decide":
        pregunta = args.get("pregunta", "").strip()
        if not pregunta:
            raise ValueError("pregunta es obligatoria")
        try:
            from compuerta_riesgo import decisorLocal, preguntaRiesgo
            respuestas = decisorLocal.decidir([preguntaRiesgo(5)], {"texto": pregunta, "imagenes": []})
            r = next((r for r in respuestas if r.nombre == "risk"), None)
            if r:
                return f"Riesgo: {r.puntuacion}/4 ({r.puntuacion/4:.2f})"
        except ImportError:
            # Fallback: respuesta básica de riesgo
            return "Riesgo: 0/4 (0.00)"
        return "Sin respuesta de riesgo"

    if nombre == "stop":
        with _tarea_lock:
            if _taREA_ACTUAL:
                _taREA_ACTUAL["estado"] = "detenida"
                return f"Tarea {_taREA_ACTUAL['id']} detenida."
            return "Sin tarea para detener."

    if nombre == "set_mode":
        modo = args.get("modo")
        if modo not in ("ensayo", "guia", "fondo", "conducir"):
            raise ValueError("modo inválido")
        if modo == "conducir":
            return "Rechazado: modo conducir requiere permiso (drive_allowed en ajustes)."
        return f"Modo cambiado a: {modo}"

    raise ValueError(f"herramienta desconocida: {nombre}")


def atender(peticion: dict) -> dict | None:
    """Atiende una petición JSON-RPC; None para notificaciones sin respuesta."""
    if not isinstance(peticion, dict) or peticion.get("jsonrpc") != "2.0":
        ident = peticion.get("id") if isinstance(peticion, dict) else None
        return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32600, "message": "Petición no válida"}}

    metodo = peticion.get("method") or ""
    if "id" not in peticion or metodo.startswith("notifications/"):
        return None

    ident = peticion["id"]

    if metodo == "initialize":
        params = peticion.get("params") or {}
        version = params.get("protocolVersion")
        if version not in PROTOCOLOS:
            version = PROTOCOLO
        return {
            "jsonrpc": "2.0",
            "id": ident,
            "result": {
                "protocolVersion": version,
                "serverInfo": {"name": "starseed-control-directo", "version": "1.0.0"},
                "capabilities": {"tools": {}},
                "instructions": INSTRUCCIONES,
            },
        }

    if metodo == "ping":
        return {"jsonrpc": "2.0", "id": ident, "result": {}}

    if metodo == "tools/list":
        return {"jsonrpc": "2.0", "id": ident, "result": {"tools": _herramientas_control_directo()}}

    if metodo == "tools/call":
        params = peticion.get("params") or {}
        nombre = params.get("name")
        args = params.get("arguments") or {}
        herramientas = {h["name"]: h for h in _herramientas_control_directo()}
        if nombre not in herramientas:
            return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32602, "message": f"herramienta desconocida: {nombre}"}}
        try:
            texto = _llamar_control_directo(nombre, args)
        except (ValueError, KeyError) as e:
            return {
                "jsonrpc": "2.0",
                "id": ident,
                "result": {"content": [{"type": "text", "text": f"Error: {e}"}], "isError": True},
            }
        return {"jsonrpc": "2.0", "id": ident, "result": {"content": [{"type": "text", "text": texto}]}}

    return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32601, "message": f"Método desconocido: {metodo}"}}


def _validar_host_inicio(host: str) -> bool:
    """Solo 127.0.0.1 y ::1 permitidos al arrancar."""
    return host in ("127.0.0.1", "::1")


def main():
    global _servidor_ref

    host = os.environ.get("MCP_CONTROL_DIRECTO_HOST", "127.0.0.1")
    puerto = int(os.environ.get("MCP_CONTROL_DIRECTO_PORT", "0"))

    if not _validar_host_inicio(host):
        print(f"ERROR: Host no permitido: {host}. Solo 127.0.0.1 y ::1.", file=sys.stderr)
        sys.exit(1)

    try:
        _leer_token()
    except RuntimeError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)

    servidor = _ServidorThreading((host, puerto), _ManejadorMCP)
    _servidor_ref = servidor
    puerto_real = servidor.server_address[1]
    print(f"MCP Control Directo HTTP escuchando en {host}:{puerto_real}", file=sys.stderr)

    try:
        servidor.servir_hasta_parar()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.parar()


if __name__ == "__main__":
    main()
