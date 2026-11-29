#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Estado público de la dirección (DIR1128G): resumen legible sin la Mac.

PURO: resumen(progreso, autopublicar, pruebas, ahora) → dict pequeño SIN datos sensibles.
EFECTOS (main --una-pasada): lee starseed_memory_root/olas/progreso.json,
~/.starseed/produccion/autopublicar-estado.json y
python3 scripts/puente/director_pruebas.py estado,
y publica el resumen como UN evento en el bus relevo_eventos con quien
'direccion-estado' y tipo 'estado-direccion', como mucho una vez cada 5 min
(marca en ~/.starseed/direccion/estado-publico.json).

NO conectar a ningún servicio en esta tarea: línea para el vigía en docstring.
"""

from __future__ import annotations

import calendar
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any


VERSION = 1
INTERVALO_MIN_S = 5 * 60
MARCA_DIR = Path.home() / ".starseed" / "direccion"
MARCA_PATH = MARCA_DIR / "estado-publico.json"


def _leer_json(ruta: Path) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _escribir_json_atomico(ruta: Path, datos: Any) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(f".tmp-{os.getpid()}")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, ruta)


def _recortar(texto: str, max_len: int) -> str:
    if not isinstance(texto, str):
        texto = str(texto)
    return texto[:max_len] if len(texto) > max_len else texto


def _ahora_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _epoch_now() -> float:
    return time.time()


def resumen(progreso: dict, autopublicar: dict, pruebas: dict, ahora: float) -> dict:
    """Construye el resumen público a partir de las tres fuentes."""
    t_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ahora))

    # ── enjambre ─────────────────────────────────────────────────────
    en_curso = 0
    pendientes = 0
    integradas_24h = 0
    bloqueantes = 0
    ultimas = []

    corte_24h = ahora - 24 * 3600
    for tid, val in (progreso or {}).items():
        if not isinstance(val, dict):
            continue
        est = str(val.get("estado") or "")
        if est == "en_curso":
            en_curso += 1
        elif est in ("pendiente", "esperando_aprobacion"):
            pendientes += 1
        if est in ("commit", "integrada", "publicada"):
            ts = val.get("t_fin") or val.get("t_inicio") or ""
            try:
                if ts and calendar.timegm(time.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S")) >= corte_24h:
                    integradas_24h += 1
            except Exception:
                pass
        if est in ("bloqueada", "fallo_tsc", "fallo_tests", "fallo_build", "rechazada"):
            bloqueantes += 1
        if est in ("commit", "integrada", "publicada", "en_curso", "bloqueada", "fallo_tsc", "fallo_tests", "fallo_build", "rechazada"):
            ultimas.append({"id": tid, "estado": est})

    ultimas.sort(key=lambda x: x["id"])
    ultimas = ultimas[-8:]

    # ── publicación ──────────────────────────────────────────────────
    fase = str((autopublicar or {}).get("fase") or "desconocida")
    detalle = _recortar(str((autopublicar or {}).get("detalle") or ""), 120)
    sha8 = str((autopublicar or {}).get("sha") or "")[:8]
    pendientes_pub = int((autopublicar or {}).get("pendientes") or 0)

    # ── pruebas ──────────────────────────────────────────────────────
    numero = int((pruebas or {}).get("numero") or 0)
    version = str((pruebas or {}).get("version") or "")
    estado_pruebas = str((pruebas or {}).get("estado") or "desconocido")
    plataformas = []
    for p in (pruebas or {}).get("plataformas") or []:
        if isinstance(p, dict):
            plataformas.append({"id": str(p.get("id") or ""), "estado": str(p.get("estado") or "")})

    # ── mac ──────────────────────────────────────────────────────────
    disco_gb = 0.0
    ram_libre_mb = 0
    try:
        import shutil
        uso = shutil.disk_usage("/")
        disco_gb = round(uso.free / (1024 ** 3), 1)
    except Exception:
        pass
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for linea in f:
                if linea.startswith("MemAvailable:"):
                    ram_libre_mb = int(linea.split()[1]) // 1024
                    break
    except Exception:
        pass

    return {
        "v": VERSION,
        "t": t_iso,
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
            "estado": estado_pruebas,
            "plataformas": plataformas,
        },
        "mac": {
            "disco_gb": disco_gb,
            "ram_libre_mb": ram_libre_mb,
        },
    }


CAMPOS_PERMITIDOS = {
    "v", "t",
    "enjambre", "publicacion", "pruebas", "mac",
}


def seguro(datos: dict) -> dict:
    """Filtra el resumen: solo lista blanca, recorta textos, nada sensible."""
    if not isinstance(datos, dict):
        return {"v": VERSION, "t": _ahora_iso(), "enjambre": {}, "publicacion": {}, "pruebas": {}, "mac": {}}

    salida = {}
    for k in CAMPOS_PERMITIDOS:
        if k not in datos:
            continue
        v = datos[k]
        if k in ("enjambre", "publicacion", "pruebas", "mac") and isinstance(v, dict):
            salida[k] = _sanitizar_subdict(k, v)
        elif k in ("v", "t"):
            salida[k] = v
    return salida


def _sanitizar_subdict(seccion: str, d: dict) -> dict:
    if seccion == "enjambre":
        return {
            "en_curso": int(d.get("en_curso") or 0),
            "pendientes": int(d.get("pendientes") or 0),
            "integradas_24h": int(d.get("integradas_24h") or 0),
            "bloqueantes": int(d.get("bloqueantes") or 0),
            "ultimas": [
                {"id": _recortar(str(u.get("id") or ""), 60), "estado": _recortar(str(u.get("estado") or ""), 30)}
                for u in (d.get("ultimas") or [])[:8]
                if isinstance(u, dict)
            ],
        }
    if seccion == "publicacion":
        return {
            "fase": _recortar(str(d.get("fase") or ""), 40),
            "detalle": _recortar(str(d.get("detalle") or ""), 120),
            "sha8": _recortar(str(d.get("sha8") or ""), 8),
            "pendientes": int(d.get("pendientes") or 0),
        }
    if seccion == "pruebas":
        return {
            "numero": int(d.get("numero") or 0),
            "version": _recortar(str(d.get("version") or ""), 40),
            "estado": _recortar(str(d.get("estado") or ""), 30),
            "plataformas": [
                {"id": _recortar(str(p.get("id") or ""), 30), "estado": _recortar(str(p.get("estado") or ""), 30)}
                for p in (d.get("plataformas") or [])[:10]
                if isinstance(p, dict)
            ],
        }
    if seccion == "mac":
        return {
            "disco_gb": float(d.get("disco_gb") or 0.0),
            "ram_libre_mb": int(d.get("ram_libre_mb") or 0),
        }
    return {}


def _leer_progreso(raiz: Path) -> dict:
    ruta = raiz / "starseed_memory_root" / "olas" / "progreso.json"
    datos = _leer_json(ruta)
    return datos if isinstance(datos, dict) else {}


def _leer_autopublicar() -> dict:
    ruta = Path.home() / ".starseed" / "produccion" / "autopublicar-estado.json"
    datos = _leer_json(ruta)
    return datos if isinstance(datos, dict) else {}


def _leer_pruebas() -> dict:
    try:
        r = subprocess.run(
            [sys.executable, "scripts/puente/director_pruebas.py", "estado"],
            capture_output=True,
            text=True,
            timeout=30,
            cwd=Path.home() / "Documents" / "starseed-os-main",
        )
        if r.returncode == 0 and r.stdout.strip():
            return json.loads(r.stdout)
    except Exception:
        pass
    return {}


def _debe_publicar() -> bool:
    try:
        if not MARCA_PATH.exists():
            return True
        datos = _leer_json(MARCA_PATH)
        if not isinstance(datos, dict):
            return True
        ultimo = float(datos.get("ultimo") or 0)
        return _epoch_now() - ultimo >= INTERVALO_MIN_S
    except Exception:
        return True


def _marcar_publicado() -> None:
    _escribir_json_atomico(MARCA_PATH, {"ultimo": _epoch_now()})


def _publicar_en_bus(resumen_seguro: dict) -> bool:
    """Publica el resumen en relevo_eventos vía nodo_metagenesis_bus."""
    try:
        sys.path.insert(0, str(Path(__file__).parent))
        import nodo_metagenesis_bus as BUS

        env = BUS.leer_entorno()
        url = env.get("NEXT_PUBLIC_SUPABASE_URL")
        clave = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        if not url or not clave:
            return False

        rest = BUS.Rest(url, clave)
        enlace = BUS.EnlaceBus(rest, "direccion-estado")
        return enlace._insertar(
            "estado-direccion",
            "Estado público de la dirección",
            resumen_seguro,
            tarea="estado-direccion",
        )
    except Exception:
        return False


def main() -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Estado público de la dirección")
    ap.add_argument("--una-pasada", action="store_true", help="Ejecutar una pasada y publicar si toca")
    ap.add_argument("--json", action="store_true", help="Imprimir JSON del resumen (sin publicar)")
    args = ap.parse_args()

    raiz = Path(os.environ.get("STARSEED_ROOT") or Path.home() / "Documents" / "starseed-os-main")
    ahora = _epoch_now()

    progreso = _leer_progreso(raiz)
    autopublicar = _leer_autopublicar()
    pruebas = _leer_pruebas()

    res = resumen(progreso, autopublicar, pruebas, ahora)
    res_seguro = seguro(res)

    if args.json:
        print(json.dumps(res_seguro, ensure_ascii=False, indent=2))
        return 0

    if not args.una_pasada:
        print("Uso: --una-pasada | --json")
        return 2

    if not _debe_publicar():
        print("Intervalo de 5 min no cumplido; no publico.")
        return 0

    ok = _publicar_en_bus(res_seguro)
    if ok:
        _marcar_publicado()
        print("Publicado en bus relevo_eventos (tipo=estado-direccion, quien=direccion-estado)")
        return 0
    else:
        print("No se pudo publicar en el bus.")
        return 1


if __name__ == "__main__":
    sys.exit(main())