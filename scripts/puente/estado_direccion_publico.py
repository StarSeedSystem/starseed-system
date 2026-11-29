#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Estado público de la dirección - resumen legible sin la Mac.

Funciones puras:
  resumen(progreso, autopublicar, pruebas, ahora) → dict pequeño SIN datos sensibles
  seguro(resumen) → dict sanitizado (lista blanca, recortes, sin rutas/IPs/emails/claves)

Efectos (main --una-pasada):
  Lee starseed_memory_root/olas/progreso.json
  Lee ~/.starseed/produccion/autopublicar-estado.json
  Ejecuta: python3 scripts/puente/director_pruebas.py estado
  Publica UN evento en bus `relevo_eventos` (quien='direccion-estado', tipo='estado-direccion')
  Máximo una vez cada 5 min (marca en ~/.starseed/direccion/estado-publico.json)

NO conecta a ningún servicio en esta tarea: línea para el vigía en docstring.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

# ─── Rutas ────────────────────────────────────────────────────────────────────

REPO_ROOT = Path(__file__).parent.parent.parent
RUTA_PROGRESO = REPO_ROOT / "starseed_memory_root" / "olas" / "progreso.json"
RUTA_AUTOPUBLICAR = Path.home() / ".starseed" / "produccion" / "autopublicar-estado.json"
RUTA_ESTADO_PUBLICO = Path.home() / ".starseed" / "direccion" / "estado-publico.json"
DIRECTOR_PRUEBAS = REPO_ROOT / "scripts" / "puente" / "director_pruebas.py"

INTERVALO_MIN_S = 5 * 60  # 5 minutos


# ─── Utilidades de sistema ────────────────────────────────────────────────────

def disco_libre_gb(ruta: Path = Path("/")) -> float:
    """Espacio libre en GB en la partición de `ruta`."""
    try:
        uso = shutil.disk_usage(ruta)
        return round(uso.free / (1024 ** 3), 1)
    except Exception:
        return 0.0


def ram_libre_mb() -> float:
    """RAM libre en MB (Linux/macOS)."""
    try:
        if sys.platform == "darwin":
            # macOS: usar vm_stat
            out = subprocess.run(["vm_stat"], capture_output=True, text=True, timeout=2).stdout
            paginas_libres = 0
            for linea in out.splitlines():
                if "Pages free" in linea:
                    paginas_libres = int(linea.split(":")[1].strip().rstrip("."))
                    break
            # Tamaño de página suele ser 4096 bytes en macOS
            return round(paginas_libres * 4096 / (1024 ** 2), 1)
        else:
            # Linux: /proc/meminfo
            with open("/proc/meminfo", "r") as f:
                for linea in f:
                    if linea.startswith("MemAvailable:"):
                        kb = int(linea.split()[1])
                        return round(kb / 1024, 1)
    except Exception:
        pass
    return 0.0


# ─── Funciones puras ──────────────────────────────────────────────────────────

def resumen(
    progreso: Optional[Dict[str, Any]],
    autopublicar: Optional[Dict[str, Any]],
    pruebas: Optional[Dict[str, Any]],
    ahora: float,
) -> Dict[str, Any]:
    """Construye el resumen estructurado SIN sanitizar (eso lo hace `seguro`)."""
    # Enjambre
    enj = progreso or {}
    en_curso = int(enj.get("en_curso") or 0)
    pendientes = int(enj.get("pendientes") or 0)
    integradas_24h = int(enj.get("integradas_24h") or 0)
    bloqueantes = int(enj.get("bloqueantes") or 0)
    ultimas_raw = enj.get("ultimas") or []
    ultimas = [
        {"id": str(u.get("id", "")), "estado": str(u.get("estado", ""))}
        for u in ultimas_raw[:8]
        if isinstance(u, dict)
    ]

    # Publicación
    ap = autopublicar or {}
    fase = str(ap.get("fase") or "sin_datos")
    detalle = str(ap.get("detalle") or "")[:120]
    sha8 = str(ap.get("sha8") or "")[:8]
    pendientes_pub = int(ap.get("pendientes") or 0)

    # Pruebas
    pr = pruebas or {}
    numero = int(pr.get("numero") or 0)
    version = str(pr.get("version") or "")
    estado = str(pr.get("estado") or "sin_datos")
    plataformas_raw = pr.get("plataformas") or []
    plataformas = [
        {"id": str(p.get("id", "")), "estado": str(p.get("estado", ""))}
        for p in plataformas_raw
        if isinstance(p, dict)
    ]

    # Mac
    mac_disco = disco_libre_gb()
    mac_ram = ram_libre_mb()

    return {
        "v": 1,
        "t": int(ahora),
        "enjambre": {
            "en_curso": en_curso,
            "pendientes": pendientes,
            "integradas_24h": integradas_24h,
            "bloqueantes": bloqueantes,
            "ultimas": ultimas,
        },
        "publicacion": {
            "fase": fase,
            "detalle": detalle,
            "sha8": sha8,
            "pendientes": pendientes_pub,
        },
        "pruebas": {
            "numero": numero,
            "version": version,
            "estado": estado,
            "plataformas": plataformas,
        },
        "mac": {
            "disco_gb": mac_disco,
            "ram_libre_mb": mac_ram,
        },
    }


# Patrones de sanitización
_RE_RUTA = re.compile(r"(?:/Users|/home|/private|/var)/[^\s\"']+")
_RE_IP = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_RE_EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b")
_RE_CLAVE = re.compile(r"(sk-[A-Za-z0-9_\-]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|Bearer\s+\S+|eyJ[\w\-]+\.[\w\-]+\.[\w\-]+)")
_RE_ENV_CLAVE = re.compile(r"\b(?:NEXT_PUBLIC_|SUPABASE_|STARSEED_|API_|KEY_|SECRET_|TOKEN_)[A-Z0-9_]*\s*=\s*\S+")


def _sanitizar_texto(texto: str) -> str:
    """Aplica sanitización a un string individual."""
    if not isinstance(texto, str):
        return str(texto)
    texto = _RE_RUTA.sub("[ruta]", texto)
    texto = _RE_IP.sub("[ip]", texto)
    texto = _RE_EMAIL.sub("[email]", texto)
    texto = _RE_CLAVE.sub("[oculto]", texto)
    texto = _RE_ENV_CLAVE.sub("[oculto]", texto)
    return texto


def _sanitizar_valor(valor: Any) -> Any:
    """Sanitiza recursivamente cualquier valor JSON."""
    if isinstance(valor, str):
        return _sanitizar_texto(valor)
    if isinstance(valor, dict):
        return {k: _sanitizar_valor(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_sanitizar_valor(v) for v in valor]
    return valor


# Lista blanca de claves permitidas por sección
BLANCA = {
    "v", "t",
    "enjambre", "publicacion", "pruebas", "mac",
    # enjambre
    "en_curso", "pendientes", "integradas_24h", "bloqueantes", "ultimas",
    "id", "estado",
    # publicacion
    "fase", "detalle", "sha8", "pendientes",
    # pruebas
    "numero", "version", "estado", "plataformas",
    # mac
    "disco_gb", "ram_libre_mb",
}


def _filtrar_blanca(obj: Any, claves_permitidas: set) -> Any:
    """Filtra un dict/lista recursivamente manteniendo solo claves en la lista blanca."""
    if isinstance(obj, dict):
        return {
            k: _filtrar_blanca(v, claves_permitidas)
            for k, v in obj.items()
            if k in claves_permitidas
        }
    if isinstance(obj, list):
        return [_filtrar_blanca(v, claves_permitidas) for v in obj]
    return obj


def seguro(datos: Dict[str, Any]) -> Dict[str, Any]:
    """Sanitiza el resumen: lista blanca + recortes + sin datos sensibles."""
    if not isinstance(datos, dict):
        return {"v": 1, "t": int(time.time()), "enjambre": {}, "publicacion": {}, "pruebas": {}, "mac": {}}

    # 1. Filtrar por lista blanca
    filtrado = _filtrar_blanca(datos, BLANCA)

    # 2. Sanitizar valores de texto restantes
    sanitizado = _sanitizar_valor(filtrado)

    # 3. Asegurar estructura mínima
    sanitizado.setdefault("v", 1)
    sanitizado.setdefault("t", int(time.time()))
    sanitizado.setdefault("enjambre", {})
    sanitizado.setdefault("publicacion", {})
    sanitizado.setdefault("pruebas", {})
    sanitizado.setdefault("mac", {})

    # 4. Recortes finales de seguridad
    if "publicacion" in sanitizado and isinstance(sanitizado["publicacion"], dict):
        det = sanitizado["publicacion"].get("detalle")
        if isinstance(det, str) and len(det) > 120:
            sanitizado["publicacion"]["detalle"] = det[:120]
        sha = sanitizado["publicacion"].get("sha8")
        if isinstance(sha, str) and len(sha) > 8:
            sanitizado["publicacion"]["sha8"] = sha[:8]

    if "enjambre" in sanitizado and isinstance(sanitizado["enjambre"], dict):
        ult = sanitizado["enjambre"].get("ultimas")
        if isinstance(ult, list) and len(ult) > 8:
            sanitizado["enjambre"]["ultimas"] = ult[:8]

    return sanitizado


# ─── Lectura de fuentes ───────────────────────────────────────────────────────

def leer_progreso() -> Optional[Dict[str, Any]]:
    try:
        with open(RUTA_PROGRESO, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def leer_autopublicar() -> Optional[Dict[str, Any]]:
    try:
        with open(RUTA_AUTOPUBLICAR, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def leer_pruebas() -> Optional[Dict[str, Any]]:
    """Ejecuta `python3 scripts/puente/director_pruebas.py estado` y parsea el JSON."""
    try:
        resultado = subprocess.run(
            [sys.executable, str(DIRECTOR_PRUEBAS), "estado"],
            capture_output=True,
            text=True,
            timeout=10,
            cwd=REPO_ROOT,
        )
        if resultado.returncode == 0 and resultado.stdout.strip():
            return json.loads(resultado.stdout)
    except Exception:
        pass
    return None


# ─── Publicación en el bus ────────────────────────────────────────────────────

def _importar_bus():
    """Importa las clases del bus desde nodo_metagenesis_bus."""
    sys.path.insert(0, str(REPO_ROOT / "scripts" / "puente"))
    from nodo_metagenesis_bus import Rest, EnlaceBus, leer_entorno
    return Rest, EnlaceBus, leer_entorno


def publicar_en_bus(resumen_sanitizado: Dict[str, Any]) -> bool:
    """Publica el resumen como UN evento en relevo_eventos."""
    try:
        Rest, EnlaceBus, leer_entorno = _importar_bus()
        env = leer_entorno()
        url = env.get("NEXT_PUBLIC_SUPABASE_URL")
        clave = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        if not url or not clave:
            return False

        rest = Rest(url, clave)
        enlace = EnlaceBus(rest, "direccion-estado")
        ok = enlace._insertar(
            tipo="estado-direccion",
            texto="Estado público de la dirección",
            datos=resumen_sanitizado,
            tarea="estado-direccion",
        )
        return ok
    except Exception:
        return False


# ─── Control de frecuencia ────────────────────────────────────────────────────

def _debe_publicar() -> bool:
    """True si pasó al menos 5 min desde la última publicación."""
    try:
        with open(RUTA_ESTADO_PUBLICO, "r", encoding="utf-8") as f:
            datos = json.load(f)
        ultima = float(datos.get("ultima_publicacion", 0))
        return time.time() - ultima >= INTERVALO_MIN_S
    except Exception:
        return True  # Primera vez


def _marcar_publicacion():
    """Registra el timestamp de la publicación actual."""
    RUTA_ESTADO_PUBLICO.parent.mkdir(parents=True, exist_ok=True)
    with open(RUTA_ESTADO_PUBLICO, "w", encoding="utf-8") as f:
        json.dump({"ultima_publicacion": time.time()}, f)


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    import argparse

    parser = argparse.ArgumentParser(description="Estado público de la dirección")
    parser.add_argument("--una-pasada", action="store_true", help="Ejecuta una pasada y publica en el bus")
    args = parser.parse_args()

    if not args.una_pasada:
        parser.print_help()
        return

    # Control de frecuencia
    if not _debe_publicar():
        print("Saltando: no han pasado 5 min desde la última publicación")
        return

    ahora = time.time()

    # Leer fuentes
    progreso = leer_progreso()
    autopublicar = leer_autopublicar()
    pruebas = leer_pruebas()

    # Construir y sanitizar resumen
    res = resumen(progreso, autopublicar, pruebas, ahora)
    res_seguro = seguro(res)

    # Publicar en el bus
    if publicar_en_bus(res_seguro):
        _marcar_publicacion()
        print("Publicado evento 'estado-direccion' en el bus")
    else:
        print("No se pudo publicar en el bus", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()