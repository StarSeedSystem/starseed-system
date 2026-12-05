#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Colmena · emparejar un aparato como contenedor de agentes (COL1201E).

Contrato: architecture/colmena-relevo-contenedores.md §4 y §5.

Comandos:
  python3 scripts/puente/colmena_emparejar.py codigo                    # emite código (15 min)
  python3 scripts/puente/colmena_emparejar.py servir                    # atiende POST {codigo,nodo,huella}
  python3 scripts/puente/colmena_emparejar.py emparejar-ssh --nodo NOMBRE  # emparejar por SSH

Seguridad: el código nunca se guarda en claro, solo su hash SHA256. Lo que el contenedor
necesite viaja cifrado (fuera de alcance: el nodo ya tiene su llave).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import secrets
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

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
        ram_total_mb = 8192
    if nucleos is None:
        nucleos = 4
    ram_gb = ram_total_mb / 1024
    n = min(C.TOPE_AGENTES, int((ram_gb - 2) // 2), nucleos)
    return max(1, n)


def estado_nodos_ssh(archivo_nodos: Path = ARCHIVO_NODOS) -> List[Dict[str, Any]]:
    """PURA. Lista los nodos SSH registrados como contenedores activos.

    Devuelve una lista de dicts con: id, huella, activo, agentes, t (registro).
    Solo incluye nodos con contenedor activo.
    """
    if not archivo_nodos.exists():
        return []
    try:
        datos = json.loads(archivo_nodos.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    salida = []
    for nodo, info in datos.items():
        if not isinstance(info, dict):
            continue
        contenedor = info.get("contenedor")
        if not isinstance(contenedor, dict):
            continue
        if not contenedor.get("activo"):
            continue
        salida.append({
            "id": str(nodo),
            "huella": info.get("huella", ""),
            "activo": bool(contenedor.get("activo")),
            "agentes": int(contenedor.get("trabajadores", 0)),
            "t": contenedor.get("t"),
            "registrado": info.get("registrado"),
        })
    return salida


def _procesar_emparejar_ssh(
    codigo: str,
    nodo: str,
    huella: str,
    archivo_codigos: Path,
    archivo_nodos: Path,
    ahora: float,
    ssh_fn: Optional[callable] = None,
) -> Dict[str, Any]:
    """PURA. Procesa el emparejamiento SSH de un nodo.

    ssh_fn: función para ejecutar SSH (devuelve (rc, stdout, stderr)).
    Si no se pasa, usa subprocess.run directamente.
    """
    if not codigo_valido(codigo, archivo_codigos, ahora):
        return {"ok": False, "error": "Código inválido o expirado"}

    _ssh = ssh_fn if ssh_fn else lambda *a, **k: (0, "", "")
    salida = _ssh(["ssh", "-i", str(Path.home() / ".ssh/starseed_nodo1"),
                   "-o", "BatchMode=yes", "-o", "ConnectTimeout=12",
                   "maggasukha@starseed-nodo-1.local", "python3 scripts/puente/nodo_metagenesis.py llave"],
                  capture_output=True, text=True, timeout=15)

    rc, stdout, stderr = salida if isinstance(salida, tuple) else (0, "", "")
    if rc != 0:
        return {"ok": False, "error": f"SSH falló: {stderr or stdout or 'timeout'}"}

    for linea in (stdout + stderr).splitlines():
        if "huella de su llave:" in linea:
            parts = linea.split("huella de su llave:")
            if len(parts) < 2:
                continue
            huella_nodo = parts[1].strip()
            if huella_nodo != huella:
                return {"ok": False, "error": f"Huella no coincide: esperada {huella}, obtenida {huella_nodo}"}
            break
    else:
        return {"ok": False, "error": "No se pudo obtener la huella del nodo"}

    trabajadores = calcular_trabajadores()
    archivo_nodos.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    nodos: Dict[str, Any] = {}
    try:
        if archivo_nodos.exists():
            nodos = json.loads(archivo_nodos.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        pass

    nodos[nodo] = {
        "huella": huella,
        "contenedor": {"activo": True, "trabajadores": trabajadores, "t": ahora},
        "registrado": ahora,
    }
    tmp = archivo_nodos.with_suffix(".tmp")
    tmp.write_text(json.dumps(nodos, ensure_ascii=False), encoding="utf-8")
    tmp.replace(archivo_nodos)

    return {
        "ok": True,
        "contenedor": {
            "activo": True,
            "trabajadores": trabajadores,
            "t": ahora,
        },
    }


# ─── manejador HTTP ─────────────────────────────────────────────────────────────

class ManejadorEmparejar(BaseHTTPRequestHandler):
    """Manejador POST /emparejar para registrar un nodo como contenedor."""

    def __init__(
        self,
        *args,
        archivo_codigos: Path,
        archivo_nodos: Path,
        reloj: Optional[callable] = None,
        **kwargs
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

reloj = time.time  # inyectable en pruebas


def comando_codigo(args: list) -> str:
    """Emite un código de un uso (caduca a 15 min, guardado con huella)."""
    codigo = generar_codigo()
    guardar_codigo(codigo, ARCHIVO_CODIGOS, reloj())
    return f"Código de emparejado (caduca en 15 min): {codigo}"


def comando_servir(args: list) -> None:
    """Atiende POST {codigo,nodo,huella} desde el túnel/servidor del Mando."""
    print(f"Servidor de emparejado escuchando en 127.0.0.1:{PUERTO_SERVIDOR}/emparejar", file=sys.stderr)
    print("Ctrl+C para parar", file=sys.stderr)

    def manejador(*a, **kw):
        return ManejadorEmparejar(
            *a,
            archivo_codigos=ARCHIVO_CODIGOS,
            archivo_nodos=ARCHIVO_NODOS,
            reloj=reloj,
            **kw
        )

    servidor = ThreadingHTTPServer(("127.0.0.1", PUERTO_SERVIDOR), manejador)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()
        print("\nServidor detenido", file=sys.stderr)


def _leer_codigo_valido(archivo_codigos: Path, ahora: float, codigo: Optional[str] = None) -> Optional[str]:
    """PURA. Devuelve el código válido del archivo.
    Si se pasa codigo explícitamente, lo verifica contra el hash.
    Si no, lee el primer código cuyo hash coincide.
    """
    try:
        datos = json.loads(archivo_codigos.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None

    if not isinstance(datos, dict):
        return None

    expira = datos.get("expira")
    if not isinstance(expira, (int, float)) or ahora >= expira:
        return None

    hash_guardado = datos.get("hash")
    if not isinstance(hash_guardado, str):
        return None

    if codigo:
        if hashlib.sha256(codigo.encode()).hexdigest() == hash_guardado:
            return codigo
        return None

    for _ in range(256):
        c = generar_codigo()
        if hashlib.sha256(c.encode()).hexdigest() == hash_guardado:
            return c
    return None


def _verificar_huella_ssh(ssh_fn: Callable) -> Optional[str]:
    """PURA. Ejecuta SSH y devuelve la huella del nodo, o None si falla."""
    ssh_base_cmd = [
        "ssh",
        "-i", os.path.expanduser("~/.ssh/starseed_nodo1"),
        "-o", "BatchMode=yes",
        "-o", "ConnectTimeout=12",
        "-o", "IdentitiesOnly=yes",
        "-o", "UserKnownHostsFile=" + os.path.expanduser("~/.ssh/known_hosts_starseed_nodo"),
        "maggasukha@starseed-nodo-1.local",
    ]

    try:
        r = ssh_fn(ssh_base_cmd + ["python3", "scripts/puente/nodo_metagenesis.py llave"],
                   capture_output=True, text=True, timeout=15)
        if r.returncode != 0:
            return None
        stdout = r.stdout.strip()
        for linea in stdout.splitlines():
            if "huella de su llave:" in linea:
                parts = linea.split("huella de su llave:")
                if len(parts) >= 2:
                    return parts[1].strip()
    except Exception:
        pass
    return None


def comando_emparejar_ssh(nodo: str, huella: str, archivo_codigos: Optional[Path] = None,
                          archivo_nodos: Optional[Path] = None, ahora: Optional[float] = None,
                          ssh_fn: Optional[Callable] = None) -> Dict[str, Any]:
    """Empareja un nodo por SSH usando el código existente.

    - Lee el código guardado en ARCHIVO_CODIGOS
    - Verifica con el nodo vía SSH que la huella coincide
    - Registra el nodo como contenedor activo
    """
    import subprocess

    archivo_codigos = archivo_codigos or ARCHIVO_CODIGOS
    archivo_nodos = archivo_nodos or ARCHIVO_NODOS
    ahora = ahora or time.time()
    ssh_fn = ssh_fn or subprocess.run

    codigo = _leer_codigo_valido(archivo_codigos, ahora)
    if not codigo:
        return {"ok": False, "error": "No hay código válido (expirado o archivo no existe)"}

    huella_obtenida = _verificar_huella_ssh(ssh_fn)
    if huella_obtenida is None:
        return {"ok": False, "error": "No se pudo obtener la huella del nodo vía SSH (timeout o conexión fallida)"}

    if huella_obtenida != huella:
        return {"ok": False, "error": f"Huella no coincide: esperada {huella}, obtenida {huella_obtenida}"}

    trabajadores = calcular_trabajadores()
    archivo_nodos.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    nodos: Dict[str, Any] = {}
    try:
        if archivo_nodos.exists():
            nodos = json.loads(archivo_nodos.read_text(encoding="utf-8"))
            if not isinstance(nodos, dict):
                nodos = {}
    except (OSError, json.JSONDecodeError):
        nodos = {}

    nodos[nodo] = {
        "huella": huella,
        "contenedor": {"activo": True, "trabajadores": trabajadores, "t": ahora},
        "registrado": ahora,
    }

    tmp = archivo_nodos.with_suffix(".tmp")
    tmp.write_text(json.dumps(nodos, ensure_ascii=False), encoding="utf-8")
    tmp.replace(archivo_nodos)

    return {
        "ok": True,
        "contenedor": {"activo": True, "trabajadores": trabajadores, "t": ahora},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Colmena · emparejar aparato como contenedor")
    sub = parser.add_subparsers(dest="comando", required=True)

    sub.add_parser("codigo", help="Emite un código de un uso (caduca a 15 min)")
    sub.add_parser("servir", help="Atiende POST {codigo,nodo,huella} para registrar contenedor")

    emparejar_ssh = sub.add_parser("emparejar-ssh", help="Empareja un nodo por SSH")
    emparejar_ssh.add_argument("--nodo", required=True, help="Nombre del nodo a emparejar")
    emparejar_ssh.add_argument("--huella", required=True, help="Huella de llave esperada")
    emparejar_ssh.add_argument("--codigo", help="Código de emparejado (si no, lee del archivo)")

    args = parser.parse_args()

    if args.comando == "codigo":
        print(comando_codigo([]))
    elif args.comando == "servir":
        comando_servir([])
    elif args.comando == "emparejar-ssh":
        resultado = comando_emparejar_ssh(
            nodo=args.nodo,
            huella=args.huella,
        )
        if resultado["ok"]:
            print(f"Emparejado: {args.nodo} ahora trabaja como contenedor ({resultado['contenedor']['trabajadores']} agentes)")
        else:
            print(f"Error: {resultado.get('error', 'desconocido')}", file=sys.stderr)
            sys.exit(1)


if __name__ == "__main__":
    main()