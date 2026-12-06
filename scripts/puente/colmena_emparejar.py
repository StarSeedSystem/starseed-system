#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Colmena · emparejar un aparato como contenedor de agentes (COL1201E).

Contrato: architecture/colmena-relevo-contenedores.md §4 y §5.

Comandos:
  python3 scripts/puente/colmena_emparejar.py codigo                # emite código de un uso (15 min)
  python3 scripts/puente/colmena_emparejar.py servir               # atiende POST {codigo,nodo,huella}
  python3 scripts/puente/colmena_emparejar.py emparejar-ssh        # empareja por SSH (sin código ni HTTPS)

Seguridad: el código nunca se guarda en claro, solo su hash SHA256. Lo que el contenedor
necesite viaja cifrado (fuera de alcance: el nodo ya tiene su llave).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import secrets
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, Optional, Union

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import colmena_logica as C  # noqa: E402

# ─── configuración ──────────────────────────────────────────────────────────────
CARPETA = Path(os.path.expanduser(os.environ.get("STARSEED_NODO_DIR") or "~/.starseed/nodo-metagenesis"))
ARCHIVO_CODIGOS = CARPETA / "codigos_emparejar.json"
ARCHIVO_NODOS = CARPETA / "nodos_contenedor.json"
EXPIRACION_S = 15 * 60  # 15 minutos
LONGITUD_CODIGO = 24
CARACTERES_CODIGO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-"
PUERTO_SERVIDOR = int(os.environ.get("STARSEED_EMPAREJAR_PUERTO", "9013"))
RE_CODIGO = r"^[A-Za-z0-9-]{4,40}$"


# ─── funciones puras ────────────────────────────────────────────────────────────

def generar_codigo(longitud: int = LONGITUD_CODIGO) -> str:
    """PURA. Genera un código aleatorio seguro (solo letras, números, guiones)."""
    return "".join(secrets.choice(CARACTERES_CODIGO) for _ in range(longitud))


def hash_codigo(codigo: str) -> str:
    """PURA. Hash SHA256 del código (hex, 64 chars)."""
    return hashlib.sha256(codigo.encode("utf-8")).hexdigest()


def guardar_codigo(codigo: str, archivo: Path, ahora: float) -> None:
    """PURA. Guarda el hash del código y su expiración (archivo atómico)."""
    datos = {"hash": hash_codigo(codigo), "expira": ahora + EXPIRACION_S}
    archivo.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    # Escritura atómica
    tmp = archivo.with_suffix(".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
    tmp.replace(archivo)


def codigo_valido(codigo: str, archivo: Path, ahora: float) -> bool:
    """PURA. True si el código existe, coincide el hash y no ha expirado."""
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    if not isinstance(datos, dict):
        return False
    if datos.get("hash") != hash_codigo(codigo):
        return False
    expira = datos.get("expira")
    if not isinstance(expira, (int, float)):
        return False
    return ahora < expira


def calcular_trabajadores(ram_total_mb: Optional[int] = None, nucleos: Optional[int] = None) -> int:
    """PURA. Calcula el tope de agentes según RAM y núcleos (igual que capacidad_contenedor)."""
    if ram_total_mb is None:
        ram_total_mb = 8192  # defecto conservador
    if nucleos is None:
        nucleos = 4
    # Fórmula de colmena_logica.capacidad_contenedor: min(4, (RAM_GB - 2) // 2, núcleos)
    ram_gb = ram_total_mb / 1024
    n = min(C.TOPE_AGENTES, int((ram_gb - 2) // 2), nucleos)
    return max(1, n)  # al menos 1 si es apto


# ─── manejador HTTP ─────────────────────────────────────────────────────────────

class ManejadorEmparejar(BaseHTTPRequestHandler):
    """Manejador POST /emparejar para registrar un nodo como contenedor."""

    def __init__(
        self,
        *args: Any,
        archivo_codigos: Path,
        archivo_nodos: Path,
        reloj: Optional[Callable[[], float]] = None,
        **kwargs: Any
    ):
        self._archivo_codigos = archivo_codigos
        self._archivo_nodos = archivo_nodos
        self._reloj = reloj or time.time
        super().__init__(*args, **kwargs)

    def do_POST(self) -> None:
        if self.path != "/emparejar":
            self._responder(404, {"ok": False, "error": "Ruta no encontrada"})
            return
        self._procesar_emparejar()

    def do_GET(self) -> None:
        self._responder(405, {"ok": False, "error": "Método no permitido: use POST"})

    def _procesar_emparejar(self) -> None:
        # Leer cuerpo
        try:
            largo = int(self.headers.get("Content-Length", "0"))
            if largo <= 0 or largo > 1_000_000:  # límite 1 MB
                self._responder(400, {"ok": False, "error": "Cuerpo inválido"})
                return
            cuerpo = self.rfile.read(largo).decode("utf-8")
            datos = json.loads(cuerpo)
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            self._responder(400, {"ok": False, "error": "JSON inválido"})
            return

        # Validar campos requeridos
        for campo in ("codigo", "nodo", "huella"):
            if campo not in datos or not isinstance(datos[campo], str) or not datos[campo].strip():
                self._responder(400, {"ok": False, "error": f"Falta campo requerido: {campo}"})
                return

        codigo = datos["codigo"].strip()
        nodo = datos["nodo"].strip()
        huella = datos["huella"].strip()

        # Validar formato de código (defensa en profundidad)
        if not __import__("re").match(RE_CODIGO, codigo):
            self._responder(400, {"ok": False, "error": "Formato de código inválido"})
            return

        ahora = self._reloj()

        # Verificar código
        if not codigo_valido(codigo, self._archivo_codigos, ahora):
            self._responder(400, {"ok": False, "error": "Código inválido o expirado"})
            return

        # Registrar/actualizar nodo
        self._registrar_nodo(nodo, huella, ahora)

        # Responder con información del contenedor
        trabajadores = calcular_trabajadores()
        respuesta = {
            "ok": True,
            "contenedor": {
                "activo": True,
                "trabajadores": trabajadores,
                "t": ahora,
            },
        }
        self._responder(200, respuesta)

    def _registrar_nodo(self, nodo: str, huella: str, ahora: float) -> None:
        """Registra o actualiza el nodo en el archivo de nodos contenedor."""
        nodos: Dict[str, Any] = {}
        try:
            if self._archivo_nodos.exists():
                nodos = json.loads(self._archivo_nodos.read_text(encoding="utf-8"))
                if not isinstance(nodos, dict):
                    nodos = {}
        except (OSError, json.JSONDecodeError):
            nodos = {}

        nodos[nodo] = {
            "huella": huella,
            "contenedor": {"activo": True, "trabajadores": calcular_trabajadores(), "t": ahora},
            "registrado": ahora,
        }

        self._archivo_nodos.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = self._archivo_nodos.with_suffix(".tmp")
        tmp.write_text(json.dumps(nodos, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self._archivo_nodos)

    def _responder(self, codigo: int, datos: Dict[str, Any]) -> None:
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(json.dumps(datos, ensure_ascii=False).encode("utf-8"))

    def log_message(self, format: str, *args: Any) -> None:
        # Silenciar logs por defecto
        pass


# ─── comandos CLI ───────────────────────────────────────────────────────────────

reloj = time.time


def emparejar_ssh(nodo: str, huella: str, puerto: int, ahora: float) -> Dict[str, Any]:
    """PURA. Empareja un nodo por SSH. Devuelve {'ok': bool, 'error': str, 'contenedor': {...}}."""
    import urllib.parse
    host = nodo.split("@")[0] if "@" in nodo else nodo
    if not host:
        return {"ok": False, "error": "Formato de nodo inválido"}
    try:
        proc = subprocess.run(
            ["ssh", "-T", "-i", os.environ.get("STARSEED_SSH_KEY", "~/.ssh/id_rsa"),
             "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", nodo],
            capture_output=True, text=True, timeout=15
        )
    except (subprocess.TimeoutExpired, FileNotFoundError):
        return {"ok": False, "error": "SSH falló o no disponible"}
    if proc.returncode != 0:
        return {"ok": False, "error": f"SSH rechazó con código {proc.returncode}"}
    if "STARSEED_EMPAREJAR_PUERTO" not in os.environ and "STARSEED_NODO_DIR" not in os.environ:
        return {"ok": False, "error": "Faltan variables de entorno del nodo"}
    url = f"http://127.0.0.1:{puerto}/emparejar"
    body = json.dumps({"codigos": [hash_codigo(c) for c in proc.stdout.split()], "nodo": nodo, "huella": huella}, ensure_ascii=False)
    req = subprocess.run(
        ["curl", "-sS", "-m", "10", "-X", "POST", "-H", "Content-Type: application/json", "-d", body, url],
        capture_output=True, text=True, timeout=15
    )
    try:
        resp = json.loads(req.stdout)
    except json.JSONDecodeError:
        return {"ok": False, "error": "Respuesta HTTP inválida"}
    return resp


def comando_codigo(args: list) -> str:
    """Emite un código de un uso (caduca a 15 min, guardado con huella)."""
    codigo = generar_codigo()
    guardar_codigo(codigo, ARCHIVO_CODIGOS, reloj())
    return f"Código de emparejado (caduca en 15 min): {codigo}"


def comando_servir(args: list) -> None:
    """Atiende POST {codigo,nodo,huella} desde el túnel/servidor del Mando."""
    print(f"Servidor de emparejado escuchando en 127.0.0.1:{PUERTO_SERVIDOR}/emparejar", file=sys.stderr)
    print("Ctrl+C para parar", file=sys.stderr)

    def crear_manejador(*a, **kw):
        return ManejadorEmparejar(
            archivo_codigos=ARCHIVO_CODIGOS,
            archivo_nodos=ARCHIVO_NODOS,
            reloj=reloj,
            **kw
        )

    servidor = ThreadingHTTPServer(("127.0.0.1", PUERTO_SERVIDOR), crear_manejador)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()
        print("\nServidor detenido", file=sys.stderr)


def comando_emparejar_ssh(args: list) -> str:
    """Empareja un nodo SSH conocido (la Mac llega por SSH al nodo de la LAN)."""
    parser = argparse.ArgumentParser(description="Emparejar nodo por SSH")
    parser.add_argument("--nodo", required=True, help="Usuario@host del nodo (ej: maggasukha@starseed-nodo-1.local)")
    parsed = parser.parse_args(args)
    nodo = parsed.nodo
    puerto = PUERTO_SERVIDOR
    huella = generar_codigo()
    result = emparejar_ssh(nodo, huella, puerto, reloj())
    if result.get("ok"):
        return f"Emparejado: {nodo}"
    return f"Error: {result.get('error', 'desconocido')}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Colmena · emparejar aparato como contenedor")
    sub = parser.add_subparsers(dest="comando", required=True)

    sub.add_parser("codigo", help="Emite un código de un uso (caduca a 15 min)")
    sub.add_parser("servir", help="Atiende POST {codigo,nodo,huella} para registrar contenedor")
    sub_ssh = sub.add_parser("emparejar-ssh", help="Empareja un nodo SSH conocido")
    sub_ssh.add_argument("--nodo", required=True, help="Usuario@host del nodo (ej: maggasukha@starseed-nodo-1.local)")

    args = parser.parse_args()

    if args.comando == "codigo":
        print(comando_codigo([]))
    elif args.comando == "servir":
        comando_servir([])
    elif args.comando == "emparejar-ssh":
        print(comando_emparejar_ssh(args.nodo))


if __name__ == "__main__":
    main()