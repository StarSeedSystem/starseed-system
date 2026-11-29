#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1128B · Conductor de pruebas de la malla.

Subórdenes:
  listar [--bloque B4] [--ronda 1]
  siguiente
  empezar <id>
  recoger <id> [--captura]
  evaluar <id>
  cerrar <id> --resultado ok|parcial|fallo --nota
  lanzar <id> --duracion <ms> --fuente <auto|proyeccion|malla>
  correr <id> [--espera S] [--nota]
  informe [--ronda N]

La batería por defecto es la 1128 (cuatro neuronas: Mac, Maggabox, tableta y
teléfono). `recoger` usa primero el espejo del `enlaces.log` de la Mac —las
líneas `web (Nombre) …`— y solo cae a SSH/adb cuando un aparato no tiene
ninguna línea. Un aparato sin líneas es «sin dato», nunca un fallo.

Lógica pura (testable): recortar_ventana, evaluar_patrones, formatear_informe,
formatear_informe_pares, filtrar_bateria, linea_registro_inicio,
linea_registro_fin, repartir_espejo, clasificar_paso.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import registro_pruebas_logica as RPL  # noqa: E402


# ──────────────────────────────────────────────────────────────────────────────
# Rutas y constantes
# ──────────────────────────────────────────────────────────────────────────
RAIZ_REPO = Path(__file__).resolve().parents[2]
MEMORIA_ROOT = RAIZ_REPO / "starseed_memory_root"
PRUEBAS_DIR = MEMORIA_ROOT / "pruebas"
BATERIA_JSON = PRUEBAS_DIR / "bateria-1128.json"
BATERIA_ANTERIOR = PRUEBAS_DIR / "bateria-1118.json"
REGISTRO_JSONL = PRUEBAS_DIR / "registro.jsonl"
EVIDENCIAS_DIR = PRUEBAS_DIR / "evidencias"

APARATOS = ("mac", "maggabox", "tableta", "telefono")
ANTenas = ("ble", "wifi", "malla")

MAC_LOGS = Path.home() / "Library/Logs/app.starseed.os"
MAGGABOX_HOST = "maggasukha@starseed-nodo-1.local"
MAGGABOX_KEY = Path.home() / ".ssh/starseed_nodo1"
# Ruta REMOTA: la expande el shell de Maggabox, no esta Mac.
MAGGABOX_LOGS = "$HOME/.local/share/app.starseed.os"
TABLETA_PKG = "app.starseed.os"

# Nombres que aparecen entre paréntesis en el espejo de `enlaces.log`.
NOMBRES_ESPEJO = {
    "maggabook": "mac",
    "mac": "mac",
    "maggabox": "maggabox",
    "maggaboard": "tableta",
    "tableta": "tableta",
    "maggaphone": "telefono",
    "telefono": "telefono",
    "teléfono": "telefono",
}
PRUEBAS_MALLA_DIR = Path(
    os.environ.get("STARSEED_PRUEBAS_MALLA_DIR") or Path.home() / ".starseed" / "pruebas-malla"
)
PRODUCCION_DIR = Path(
    os.environ.get("STARSEED_PRODUCCION_DIR") or Path.home() / ".starseed" / "produccion"
)
ORDENES_PRUEBA_DIR = PRODUCCION_DIR / "ordenes-prueba"
ESPERA_CORRER_S = 20.0

# Rutas y configuración para la orden prueba-control
ORDEN_PRUEBA_CONTROL = "prueba-control"
FUENTES_VALIDAS = ("auto", "proyeccion", "malla")
MAX_DURACION_MS = 120_000
MIN_DURACION_MS = 10_000
CADUCA_ORDEN_MS = 300_000
ESPERA_RESULTADO_S = 30.0

EQUIVALENCIAS_JSON = RAIZ_REPO / "config" / "pruebas-equivalencias.json"
DATOS_APP = Path(os.environ.get("STARSEED_APP_DATOS") or Path.home() / "Library/Application Support/app.starseed.os")
BANCO_DIR = PRODUCCION_DIR / "banco-llamadas"
_RE_HUELLA = re.compile(r"^[0-9a-f]{64}$")
_RE_NOMBRE = re.compile(r"^[^\s/]{1,64}$")
_ERRORES_FUENTE = ("SSH_ERROR", "SSH_TIMEOUT", "SSH_EXCEPTION", "SIN_ACCESO", "ADB_")
_RE_ESPEJO_WEB = re.compile(r"^\S+\s+web\s+\(([^)]{1,40})\)")
_RE_ESPEJO_PREFIJO = re.compile(r"^\(([^)]{1,40})\)\s+\S+")
_PALABRAS_PERSONA = (
    "enciende",
    "encender",
    "acepta",
    "aceptar",
    "apaga",
    "apagar",
    "pulsa",
    "pulsar",
    "confirma",
    "confirmar",
    "elige",
    "selecciona",
    "toca",
    "mantén",
    "mantener",
    "abre la app",
    "abrir la app",
)


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: ventanas de tiempo
# ──────────────────────────────────────────────────────────────────────────────

_RE_FECHA_LINEA = re.compile(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)")
_RE_FECHA_JSON = re.compile(r'"t"\s*:\s*"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)"')


def _parsear_fecha_linea(linea: str) -> datetime | None:
    """Extrae la fecha ISO al inicio de la línea (enlaces.log) o del campo "t" (control-neuronas.log JSON)."""
    ln = linea.strip()
    m = _RE_FECHA_LINEA.match(ln)
    if m:
        try:
            return datetime.fromisoformat(m.group(1).replace("Z", "+00:00"))
        except ValueError:
            pass
    # Intentar extraer del JSON (campo "t")
    m = _RE_FECHA_JSON.search(ln)
    if m:
        try:
            return datetime.fromisoformat(m.group(1).replace("Z", "+00:00"))
        except ValueError:
            pass
    return None


def recortar_ventana(
    lineas: list[str], inicio: datetime | None, fin: datetime | None
) -> list[str]:
    """Devuelve solo las líneas cuya fecha cae en [inicio, fin] (incluyentes).

    Si inicio es None, no hay límite inferior. Si fin es None, no hay límite superior.
    Líneas sin fecha reconocible se descartan.
    """
    if inicio is None and fin is None:
        return lineas[:]
    out: list[str] = []
    for ln in lineas:
        dt = _parsear_fecha_linea(ln)
        if dt is None:
            continue
        if inicio is not None and dt < inicio:
            continue
        if fin is not None and dt > fin:
            continue
        out.append(ln)
    return out


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: evaluación de patrones
# ──────────────────────────────────────────────────────────────────────────────

def evaluar_patrones(lineas: list[str], criterios: dict[str, list[str]]) -> dict[str, Any]:
    """Aplica listas `debe` (regex que DEBEN aparecer) y `no_debe` (regex que NO deben).

    Retorna dict con:
      ok: bool (True si todos los debe están y ningún no_debe aparece)
      debe_cumplidos: int
      debe_faltantes: list[str] (patrones que no matchearon)
      no_debe_cumplidos: int (patrones que correctamente NO aparecieron)
      no_debe_violados: list[str] (patrones que aparecieron y no debían)
      evidencias: dict[patrón, list[str]] (líneas que matchearon cada patrón)
    """
    debe = criterios.get("debe", [])
    no_debe = criterios.get("no_debe", [])
    evidencias: dict[str, list[str]] = {}
    debe_cumplidos = 0
    debe_faltantes: list[str] = []
    no_debe_cumplidos = 0
    no_debe_violados: list[str] = []

    for pat in debe:
        rx = re.compile(pat, re.IGNORECASE)
        matches = [ln for ln in lineas if rx.search(ln)]
        if matches:
            debe_cumplidos += 1
            evidencias[pat] = matches[:5]  # máx 5 líneas de evidencia
        else:
            debe_faltantes.append(pat)

    for pat in no_debe:
        rx = re.compile(pat, re.IGNORECASE)
        matches = [ln for ln in lineas if rx.search(ln)]
        if matches:
            no_debe_violados.append(pat)
            evidencias[pat] = matches[:5]
        else:
            no_debe_cumplidos += 1

    ok = (len(debe_faltantes) == 0) and (len(no_debe_violados) == 0)
    return {
        "ok": ok,
        "debe_cumplidos": debe_cumplidos,
        "debe_faltantes": debe_faltantes,
        "no_debe_cumplidos": no_debe_cumplidos,
        "no_debe_violados": no_debe_violados,
        "evidencias": evidencias,
    }


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: espejo del registro y pasos sin manos
# ──────────────────────────────────────────────────────────────────────────────

def aparato_de_nombre(nombre: str | None) -> str | None:
    """Nombre entre paréntesis del espejo («Maggaboard») → id de aparato."""
    if not nombre:
        return None
    clave = nombre.strip().lower()
    if clave in NOMBRES_ESPEJO:
        return NOMBRES_ESPEJO[clave]
    if "board" in clave:
        return "tableta"
    if "phone" in clave:
        return "telefono"
    if "box" in clave:
        return "maggabox"
    if "book" in clave or clave.startswith("mac"):
        return "mac"
    return None


def aparato_de_linea(linea: str) -> str | None:
    """Aparato que nombra una línea del espejo; None si no lleva nombre (es de la Mac)."""
    m = _RE_ESPEJO_WEB.match(linea.strip()) or _RE_ESPEJO_PREFIJO.match(linea.strip())
    return aparato_de_nombre(m.group(1)) if m else None


def repartir_espejo(lineas: list[str]) -> dict[str, list[str]]:
    """Separa las líneas del espejo por el nombre entre paréntesis.

    Las líneas sin nombre son de la Mac y se devuelven bajo `mac`; una línea
    con un nombre desconocido no se atribuye a nadie (no se inventa el aparato).
    """
    salida: dict[str, list[str]] = {}
    for linea in lineas:
        aparato = aparato_de_linea(linea)
        if aparato is None and not (
            _RE_ESPEJO_WEB.match(linea.strip()) or _RE_ESPEJO_PREFIJO.match(linea.strip())
        ):
            aparato = "mac"
        if aparato:
            salida.setdefault(aparato, []).append(linea)
    return salida


def clasificar_paso(paso: str) -> str:
    """«persona» si el paso exige manos; «direccion» si la dirección puede lanzarlo."""
    texto = (paso or "").strip().lower()
    return "persona" if any(p in texto for p in _PALABRAS_PERSONA) else "direccion"


def pasos_persona(prueba: dict[str, Any]) -> list[str]:
    """Solo los pasos que tienen que hacer las manos (los publica `empezar`)."""
    if isinstance(prueba.get("pasos_persona"), list):
        return [str(p) for p in prueba["pasos_persona"] if str(p).strip()]
    return [p for p in prueba.get("pasos", []) if clasificar_paso(p) == "persona"]


def pasos_direccion(prueba: dict[str, Any]) -> list[dict[str, Any]]:
    """Pasos que lanza la dirección; acepta la lista explícita o deduce los manuales."""
    if isinstance(prueba.get("pasos_direccion"), list):
        return [p for p in prueba["pasos_direccion"] if isinstance(p, dict)]
    return [
        {"tipo": "mensaje-malla", "descripcion": p}
        for p in prueba.get("pasos", [])
        if clasificar_paso(p) == "direccion"
    ]


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: formato de informe
# ──────────────────────────────────────────────────────────────────────────────

_ICONO = {"ok": "✅", "parcial": "⚠️", "fallo": "❌", "sin-dato": "◻️", "pendiente": "·"}


def formatear_informe(resultados: list[dict[str, Any]], ronda: int | None = None) -> str:
    """Genera tabla Markdown para el Chat Director."""
    lineas: list[str] = []
    if ronda is not None:
        lineas.append(f"## Informe de pruebas · Ronda {ronda}")
    else:
        lineas.append("## Informe de pruebas")
    lineas.append("")
    if not resultados:
        lineas.append("Sin pruebas en esta ronda.")
        return "\n".join(lineas)

    lineas.append("| ID | Título | Resultado | Aparatos |")
    lineas.append("|----|--------|-----------|----------|")
    for r in resultados:
        rid = r.get("id", "?")
        titulo = r.get("titulo", "")
        res = r.get("resultado", "?")
        icono = _ICONO.get(res, "❓")
        aparatos = ", ".join(r.get("aparatos", []))
        nota = r.get("nota")
        lineas.append(f"| {rid} | {titulo} | {icono} {res} | {aparatos} |")
        if nota:
            lineas.append(f"| | *Nota:* {nota} | | |")
    return "\n".join(lineas)


def _par_de(aparatos: list[str]) -> str:
    """«mac, tableta» → «mac↔tableta»; un solo aparato se queda tal cual."""
    limpios = [a for a in aparatos if a]
    return "↔".join(limpios) if limpios else "—"


def formatear_informe_pares(resultados: list[dict[str, Any]]) -> str:
    """Una tabla por antena; cada fila es un par de aparatos con su resultado."""
    lineas: list[str] = ["", "## Informe por par y antena", ""]
    if not resultados:
        lineas.append("Sin pruebas en esta ronda.")
        return "\n".join(lineas)
    antenas = sorted({str(r.get("antena") or "sin-antena") for r in resultados})
    for antena in antenas:
        lineas.append(f"### Antena {antena}")
        lineas.append("")
        lineas.append("| Par | ID | Título | Resultado |")
        lineas.append("|-----|----|--------|-----------|")
        for r in resultados:
            if str(r.get("antena") or "sin-antena") != antena:
                continue
            res = r.get("resultado", "?")
            icono = _ICONO.get(res, "❓")
            lineas.append(
                f"| {_par_de(r.get('aparatos', []))} | {r.get('id', '?')} | "
                f"{r.get('titulo', '')} | {icono} {res} |"
            )
        lineas.append("")
    return "\n".join(lineas).rstrip() + "\n"


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: carga y filtrado de batería
# ──────────────────────────────────────────────────────────────────────────────

def cargar_bateria() -> dict[str, Any]:
    if not BATERIA_JSON.exists():
        pista = (
            " Genera el archivo con: python3 scripts/puente/generar_bateria_1118.py"
            if BATERIA_JSON == BATERIA_ANTERIOR
            else " Puedes crear o generar la batería y revisar la ruta."
        )
        raise FileNotFoundError(
            f"Batería no encontrada: {BATERIA_JSON}.{pista}"
        )
    with BATERIA_JSON.open("r", encoding="utf-8") as f:
        return json.load(f)


def filtrar_bateria(
    bateria: dict[str, Any], bloque: str | None = None, ronda: int | None = None
) -> list[dict[str, Any]]:
    """Filtra pruebas por bloque (prefijo ID) y/o número de ronda."""
    pruebas = bateria.get("pruebas", [])
    out = []
    for p in pruebas:
        if bloque and not p.get("id", "").startswith(f"{bloque}-"):
            continue
        if ronda is not None and p.get("ronda") != ronda:
            continue
        out.append(p)
    return out


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: líneas de registro.jsonl
# ──────────────────────────────────────────────────────────────────────────────

def linea_registro_inicio(prueba_id: str, inicio_iso: str) -> str:
    return json.dumps(
        {"tipo": "inicio", "id": prueba_id, "inicio": inicio_iso},
        ensure_ascii=False,
        separators=(",", ":"),
    )


def linea_registro_fin(prueba_id: str, resultado: str, nota: str | None = None) -> str:
    obj: dict[str, Any] = {"tipo": "fin", "id": prueba_id, "resultado": resultado}
    if nota:
        obj["nota"] = nota
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


# ──────────────────────────────────────────────────────────────────────────────
# Utilidades de E/S (no puras, para los subcomandos reales)
# ──────────────────────────────────────────────────────────────────────────────

def _leer_archivo_log(ruta: Path) -> list[str]:
    if not ruta.exists():
        return []
    try:
        return ruta.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []


def _ejecutar_ssh(comando: str) -> list[str]:
    """Ejecuta comando por SSH en Maggabox. Devuelve líneas de stdout.

    Las opciones son EXACTAMENTE las del SSH documentado que funciona desde la
    Mac. No se fuerza `AddressFamily=inet`: `starseed-nodo-1.local` lo resuelve
    mDNS y forzar IPv4 dejaba el enlace sin ruta.
    """
    cmd = [
        "ssh",
        "-i",
        str(MAGGABOX_KEY),
        "-o",
        "IdentitiesOnly=yes",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=8",
        "-o",
        f"UserKnownHostsFile={Path.home() / '.ssh/known_hosts_starseed_nodo'}",
        MAGGABOX_HOST,
        comando,
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        if res.returncode != 0:
            return [f"SSH_ERROR: {res.stderr.strip()}"]
        return res.stdout.splitlines()
    except subprocess.TimeoutExpired:
        return ["SSH_TIMEOUT"]
    except Exception as e:
        return [f"SSH_EXCEPTION: {e}"]


def _ejecutar_adb() -> list[str]:
    """Ejecuta adb logcat para la tableta. Devuelve líneas filtradas."""
    # Primero verificar que hay dispositivo
    try:
        res = subprocess.run(["adb", "devices"], capture_output=True, text=True, timeout=5)
        if "device\n" not in res.stdout and "device\r\n" not in res.stdout:
            return ["SIN_ACCESO: falta emparejar adb"]
    except Exception:
        return ["SIN_ACCESO: adb no disponible"]

    try:
        res = subprocess.run(
            ["adb", "logcat", "-d", "-v", "time", f"{TABLETA_PKG}:V", "*:S"],
            capture_output=True,
            text=True,
            timeout=15,
        )
        return res.stdout.splitlines()
    except subprocess.TimeoutExpired:
        return ["ADB_TIMEOUT"]
    except Exception as e:
        return [f"ADB_EXCEPTION: {e}"]


def _recoger_logs_mac(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """enlaces.log (solo líneas propias) y control-neuronas.log de la Mac, en la ventana."""
    out: dict[str, list[str]] = {}
    enlaces = _leer_archivo_log(MAC_LOGS / "enlaces.log")
    propias = [ln for ln in enlaces if aparato_de_linea(ln) in (None, "mac")]
    out["enlaces.log"] = recortar_ventana(propias, inicio, fin)
    control = _leer_archivo_log(MAC_LOGS / "control-neuronas.log")
    out["control-neuronas.log"] = recortar_ventana(control, inicio, fin)
    return out


def _espejo_de_enlaces(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """Líneas del espejo (`web (Nombre) …`) del enlaces.log de la Mac, separadas por aparato."""
    desde, hasta = inicio.isoformat(), fin.isoformat()
    texto = "\n".join(_leer_archivo_log(MAC_LOGS / "enlaces.log"))
    return repartir_espejo(RPL.lineas_espejo(texto, desde, hasta))


def _recoger_logs_maggabox(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """Recoge logs de Maggabox por SSH. La ruta la expande el shell remoto ($HOME)."""
    out: dict[str, list[str]] = {}
    lista = _ejecutar_ssh(f'ls -1 "{MAGGABOX_LOGS}"/*.log 2>/dev/null || true')
    for linea in lista:
        linea = linea.strip()
        if not linea or linea.startswith(_ERRORES_FUENTE):
            continue
        nombre = Path(linea).name
        lineas = _ejecutar_ssh(f'cat "{linea}"')
        out[nombre] = recortar_ventana(lineas, inicio, fin)
    return out


def _recoger_logs_tableta(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """Recoge logcat de la tableta filtrado por paquete."""
    lineas = _ejecutar_adb()
    if lineas and lineas[0].startswith("SIN_ACCESO"):
        return {"logcat.txt": lineas}
    return {"logcat.txt": recortar_ventana(lineas, inicio, fin)}


def _guardar_evidencias(prueba_id: str, inicio: datetime, logs: dict[str, dict[str, list[str]]]) -> Path:
    """Guarda evidencias en pruebas/evidencias/<id>-<fecha>/."""
    fecha_str = inicio.strftime("%Y%m%d-%H%M%S")
    dir_ev = EVIDENCIAS_DIR / f"{prueba_id}-{fecha_str}"
    dir_ev.mkdir(parents=True, exist_ok=True)
    for aparato, archivos in logs.items():
        for nombre, lineas in archivos.items():
            (dir_ev / f"{aparato}_{nombre}").write_text(
                "\n".join(lineas) + ("\n" if lineas else ""), encoding="utf-8"
            )
    return dir_ev


def _publicar_chat_director(mensaje: str, tipo: str = "aviso") -> None:
    """Publica en el Chat Director vía director_chat.py."""
    try:
        subprocess.run(
            [
                sys.executable,
                "-m",
                "scripts.puente.director_chat",
                "publicar",
                "--de",
                "director-presidente",
                "--tipo",
                tipo,
                mensaje,
            ],
            check=False,
            timeout=10,
        )
    except Exception:
        pass  # no bloquear la prueba por fallo de chat


# ──────────────────────────────────────────────────────────────────────────────
# Subcomandos
# ──────────────────────────────────────────────────────────────────────────────

def _fines_canonicos() -> dict[str, dict[str, Any]]:
    """BAP1127Z: `fin` del registro (también las manuales) por id canónico."""
    fines: dict[str, dict[str, Any]] = {}
    for o in RPL.leer_registro(REGISTRO_JSONL):
        if o.get("tipo") != "fin":
            continue
        canon = RPL.id_canonico(str(o.get("id") or ""), EQUIVALENCIAS_JSON)
        if canon:
            fines[canon] = o
    return fines


def _canon(prueba_id: str) -> str:
    return RPL.id_canonico(prueba_id, EQUIVALENCIAS_JSON) or prueba_id


def cmd_listar(args: argparse.Namespace) -> int:
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    pruebas = filtrar_bateria(bateria, args.bloque, args.ronda)
    if not pruebas:
        print("Sin pruebas que coincidan.")
        return 0
    for p in pruebas:
        aparatos = ", ".join(p.get("aparatos", []))
        antena = p.get("antena", "?")
        ronda = p.get("ronda", "?")
        print(f"{p['id']}  [{ronda}]  {p['titulo']}  ·  {aparatos}  ·  {antena}")
    return 0


def cmd_siguiente(args: argparse.Namespace) -> int:
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    pruebas = bateria.get("pruebas", [])
    if not pruebas:
        print("Batería vacía.")
        return 1
    hechas = set(_fines_canonicos())
    for p in pruebas:
        if _canon(p["id"]) not in hechas:
            print(p["id"])
            return 0
    print("Todas las pruebas tienen registro de fin.")
    return 1


def _escribir_orden(datos: dict[str, Any], nombre: str) -> Path:
    """Escribe una orden en el buzón `ordenes-prueba` de forma atómica."""
    ORDENES_PRUEBA_DIR.mkdir(parents=True, exist_ok=True)
    ruta = ORDENES_PRUEBA_DIR / f"{nombre}.json"
    tmp = ORDENES_PRUEBA_DIR / f"{nombre}.json.tmp-{os.getpid()}"
    tmp.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, ruta)
    return ruta


def _id_orden(prueba_id: str, tipo: str, indice: int) -> str:
    base = re.sub(r"[^a-z0-9-]+", "-", f"{prueba_id}-{tipo}-{indice}".lower()).strip("-")
    return base[:40] or f"prueba-{indice}"


def _orden_comun(prueba_id: str, tipo: str, paso: dict[str, Any], indice: int) -> dict[str, Any]:
    ahora_ms = int(time.time() * 1000)
    return {
        "formato": 1,
        "v": 1,
        "tipo": tipo,
        "accion": tipo,
        "id": _id_orden(prueba_id, tipo, indice),
        "origen": str(paso.get("origen") or paso.get("desde") or "mac"),
        "destino": str(paso.get("destino") or paso.get("hasta") or ""),
        "creado_ms": ahora_ms,
        "caduca_ms": ahora_ms + CADUCA_ORDEN_MS,
    }


def _lanzar_prueba_control(prueba_id: str, paso: dict[str, Any], indice: int) -> dict[str, Any]:
    origen = str(paso.get("origen") or "mac")
    destino = str(paso.get("destino") or "")
    duracion = int(paso.get("duracion_ms", 60_000))
    fuente = str(paso.get("fuente") or "malla")
    if not _RE_NOMBRE.match(origen) or not _RE_NOMBRE.match(destino):
        return {"tipo": "prueba-control", "estado": "no-lanzado", "detalle": "origen o destino no válidos"}
    if not MIN_DURACION_MS <= duracion <= MAX_DURACION_MS:
        return {"tipo": "prueba-control", "estado": "no-lanzado", "detalle": "duración fuera de rango"}
    if fuente not in FUENTES_VALIDAS:
        return {"tipo": "prueba-control", "estado": "no-lanzado", "detalle": "fuente no válida"}
    orden = _orden_comun(prueba_id, ORDEN_PRUEBA_CONTROL, paso, indice)
    orden["duracion_ms"] = duracion
    orden["fuente"] = fuente
    ruta = _escribir_orden(orden, orden["id"])
    return {"tipo": "prueba-control", "estado": "encolada", "detalle": str(ruta)}


def _lanzar_mensaje(prueba_id: str, paso: dict[str, Any], indice: int) -> dict[str, Any]:
    orden = _orden_comun(prueba_id, "mensaje-malla", paso, indice)
    orden["texto"] = str(paso.get("texto") or "prueba de malla 1128")
    ruta = _escribir_orden(orden, orden["id"])
    return {"tipo": "mensaje-malla", "estado": "encolada", "detalle": str(ruta)}


def _lanzar_archivo(prueba_id: str, paso: dict[str, Any], indice: int) -> dict[str, Any]:
    nombre = str(paso.get("archivo") or "prueba-1128.bin")
    ruta_archivo = PRUEBAS_MALLA_DIR / nombre
    if not ruta_archivo.is_file():
        return {
            "tipo": "archivo",
            "estado": "falta-archivo",
            "detalle": f"no está {ruta_archivo}",
        }
    orden = _orden_comun(prueba_id, "archivo", paso, indice)
    orden.update(
        {
            "archivo": nombre,
            "bytes": ruta_archivo.stat().st_size,
            "sha256": hashlib.sha256(ruta_archivo.read_bytes()).hexdigest(),
        }
    )
    ruta = _escribir_orden(orden, orden["id"])
    return {"tipo": "archivo", "estado": "encolada", "detalle": str(ruta)}


def _lanzar_llamada(prueba_id: str, paso: dict[str, Any], indice: int) -> dict[str, Any]:
    orden = _orden_comun(prueba_id, "llamada", paso, indice)
    orden["tipo_llamada"] = str(paso.get("tipo_llamada") or "audio")
    ruta = _escribir_orden(orden, orden["id"])
    return {"tipo": "llamada", "estado": "encolada", "detalle": str(ruta)}


LANZADORES = {
    "prueba-control": _lanzar_prueba_control,
    "mensaje-malla": _lanzar_mensaje,
    "archivo": _lanzar_archivo,
    "llamada": _lanzar_llamada,
}


def _lanzar_pasos_direccion(
    prueba_id: str,
    prueba: dict[str, Any],
    lanzadores: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Lanza (encola) cada paso que no necesita manos; nunca tumba la prueba."""
    mesa = lanzadores if lanzadores is not None else LANZADORES
    salida: list[dict[str, Any]] = []
    for indice, paso in enumerate(pasos_direccion(prueba), 1):
        tipo = str(paso.get("tipo") or "")
        lanzador = mesa.get(tipo)
        if lanzador is None:
            salida.append({"tipo": tipo or "?", "estado": "sin-ejecutor", "detalle": "no hay lanzador para este tipo"})
            continue
        try:
            salida.append(lanzador(prueba_id, paso, indice))
        except Exception as e:  # noqa: BLE001 — un paso no puede tumbar la prueba
            salida.append({"tipo": tipo or "?", "estado": "error", "detalle": str(e)})
    return salida


def cmd_empezar(args: argparse.Namespace) -> int:
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == args.id), None)
    if not prueba:
        print(f"Prueba {args.id} no encontrada en la batería.")
        return 1

    inicio = datetime.now(timezone.utc)
    inicio_iso = inicio.strftime("%Y-%m-%dT%H:%M:%SZ")

    REGISTRO_JSONL.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_inicio(args.id, inicio_iso) + "\n")

    persona = pasos_persona(prueba)
    lanzados = _lanzar_pasos_direccion(args.id, prueba)
    pasos_txt = "\n".join(f"  {i+1}. {p}" for i, p in enumerate(persona)) or "  (ninguno: la dirección lo hace todo)"
    msg = (
        f"🧪 **Prueba iniciada**: `{args.id}` — {prueba.get('titulo', '')}\n"
        f"Inicio: {inicio_iso}\n"
        f"Aparatos: {', '.join(prueba.get('aparatos', []))}\n"
        f"Antena: {prueba.get('antena', '?')}\n"
        f"Lo que hace falta de ti:\n{pasos_txt}\n"
        f"La dirección lanza {len(lanzados)} paso(s) sin manos."
    )
    _publicar_chat_director(msg, "aviso")
    print(f"Iniciada {args.id} a las {inicio_iso}")
    for r in lanzados:
        print(f"  {r.get('tipo')}: {r.get('estado')} — {r.get('detalle', '')}")
    return 0


def _limpiar_errores(logs: dict[str, list[str]]) -> list[str]:
    """Quita las líneas de error de una fuente y devuelve las reales que quedan."""
    reales: list[str] = []
    for nombre in list(logs):
        validas = [x for x in logs[nombre] if not x.startswith(_ERRORES_FUENTE)]
        logs[nombre] = validas
        reales.extend(validas)
    return reales


def _recoger_aparatos(inicio: datetime, fin: datetime) -> tuple[dict[str, dict[str, list[str]]], dict[str, str]]:
    """Espejo primero; SSH/adb solo para el aparato que no tiene ninguna línea.

    Fuentes, en orden: `espejo-<aparato>.log`, las líneas `web (Nombre) …` del
    `enlaces.log` de la Mac (tableta y teléfono sin acceso directo), SSH de
    Maggabox y, por último, adb de la tableta. Cada aparato dice en `resumen.json`
    de dónde salieron sus líneas; si no hay ninguna, `sin-acceso` (no es fallo).
    """
    logs: dict[str, dict[str, list[str]]] = {a: {} for a in APARATOS}
    fuentes: dict[str, str] = {}
    desde, hasta = inicio.isoformat(), fin.isoformat()

    for aparato in APARATOS:
        texto = "\n".join(_leer_archivo_log(DATOS_APP / f"espejo-{aparato}.log"))
        espejo = RPL.lineas_espejo(texto, desde, hasta)
        if espejo:
            logs[aparato]["espejo.log"] = espejo

    mac_logs = _recoger_logs_mac(inicio, fin)
    logs["mac"].update(mac_logs)

    for aparato, lineas in _espejo_de_enlaces(inicio, fin).items():
        if aparato == "mac" or not lineas:
            continue
        logs.setdefault(aparato, {}).setdefault("espejo.log", []).extend(lineas)

    for aparato in APARATOS:
        if _limpiar_errores(logs[aparato]):
            if aparato == "mac":
                fuentes[aparato] = "local"
            elif logs[aparato].get("espejo.log"):
                fuentes[aparato] = "espejo"
            else:
                fuentes[aparato] = "ssh" if aparato == "maggabox" else "adb"
            continue

        if aparato == "mac":
            fuentes[aparato] = "sin-acceso"
        elif aparato == "maggabox":
            logs[aparato].update(_recoger_logs_maggabox(inicio, fin))
            fuentes[aparato] = "ssh" if _limpiar_errores(logs[aparato]) else "sin-acceso"
        elif aparato == "tableta":
            logs[aparato].update(_recoger_logs_tableta(inicio, fin))
            fuentes[aparato] = "adb" if _limpiar_errores(logs[aparato]) else "sin-acceso"
        else:
            fuentes[aparato] = "sin-acceso"
    return logs, fuentes


def cmd_recoger(args: argparse.Namespace) -> int:
    # Leer inicio desde registro.jsonl
    inicio = None
    if REGISTRO_JSONL.exists():
        for linea in REGISTRO_JSONL.read_text(encoding="utf-8").splitlines():
            try:
                obj = json.loads(linea)
                if obj.get("tipo") == "inicio" and obj.get("id") == args.id:
                    inicio = datetime.fromisoformat(obj["inicio"].replace("Z", "+00:00"))
                    break
            except Exception:
                pass
    if inicio is None:
        print(f"No hay registro de inicio para {args.id}. Usa 'empezar' primero.")
        return 1

    fin = datetime.now(timezone.utc)
    print(f"Recogiendo logs entre {inicio.isoformat()} y {fin.isoformat()}...")

    logs, fuentes = _recoger_aparatos(inicio, fin)
    dir_ev = _guardar_evidencias(args.id, inicio, logs)
    por_aparato = {
        a: {
            "lineas": sum(len(v) for v in logs[a].values()),
            "fuente": fuentes[a],
        }
        for a in APARATOS
    }
    resumen = {
        "id": args.id,
        "ventana": {"inicio": inicio.isoformat(), "fin": fin.isoformat()},
        "aparatos": por_aparato,
        "sin_dato": [a for a in APARATOS if fuentes[a] == "sin-acceso"],
    }
    (dir_ev / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Evidencias guardadas en {dir_ev}")

    if getattr(args, "captura", False):
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import captura_aparatos

        for aparato in APARATOS:
            captura_aparatos.capturar(aparato, "foto", 0, args.id)
    return 0


def cmd_lanzar(args: argparse.Namespace) -> int:
    """BAP1127Z: escribe la orden `prueba-control` en el buzón del banco y espera el .resultado.json."""
    if not _RE_NOMBRE.match(args.id or "") or not _RE_NOMBRE.match(args.origen or ""):
        print("id u origen no válidos (sin espacios ni «/», ≤ 64).")
        return 1
    if not _RE_HUELLA.match(args.destino or ""):
        print("destino no válido: se espera la huella de 64 hex.")
        return 1
    if not MIN_DURACION_MS <= args.duracion <= MAX_DURACION_MS:
        print(f"duración fuera de rango ({MIN_DURACION_MS}–{MAX_DURACION_MS} ms).")
        return 1
    if args.fuente not in FUENTES_VALIDAS:
        print(f"fuente no válida: {', '.join(FUENTES_VALIDAS)}.")
        return 1
    BANCO_DIR.mkdir(parents=True, exist_ok=True)
    resultado = BANCO_DIR / f"{args.id}.resultado.json"
    resultado.unlink(missing_ok=True)
    orden = {
        "v": 1, "tipo": ORDEN_PRUEBA_CONTROL, "id": args.id, "origen": args.origen, "destino": args.destino,
        "duracion_ms": args.duracion, "fuente": args.fuente, "caduca_ms": int(time.time() * 1000) + CADUCA_ORDEN_MS,
    }
    tmp = BANCO_DIR / f"orden.json.tmp-{os.getpid()}"
    tmp.write_text(json.dumps(orden), encoding="utf-8")
    os.replace(tmp, BANCO_DIR / "orden.json")
    limite = time.monotonic() + ESPERA_RESULTADO_S
    while True:
        if resultado.exists():
            try:
                datos = json.loads(resultado.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                datos = None
            if isinstance(datos, dict):
                print(f"{'ok' if datos.get('ok') else 'fallo'}: {datos.get('motivo', '')}")
                return 0 if datos.get("ok") else 1
        if time.monotonic() >= limite:
            print("sin respuesta de la app de dirección")
            return 2
        time.sleep(min(0.5, ESPERA_RESULTADO_S / 10))


def _resumen_evidencias(dir_ev: Path) -> dict[str, Any]:
    """Lee el `resumen.json` de una recogida; {} si no existe o está roto."""
    try:
        datos = json.loads((dir_ev / "resumen.json").read_text(encoding="utf-8"))
        return datos if isinstance(datos, dict) else {}
    except (OSError, ValueError):
        return {}


def _evaluar_prueba(prueba_id: str) -> tuple[str | None, dict[str, dict[str, Any]] | None, Path | None, dict[str, Any] | None]:
    """Aplica los criterios a la última recogida. Sin líneas = «sin-dato», nunca «fallo»."""
    bateria = cargar_bateria()
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == prueba_id), None)
    if not prueba:
        return None, None, None, None
    dirs = sorted(EVIDENCIAS_DIR.glob(f"{prueba_id}-*"), reverse=True)
    if not dirs:
        return None, None, None, prueba
    dir_ev = dirs[0]
    resumen = _resumen_evidencias(dir_ev)
    criterios = prueba.get("criterios", {})
    resultados: dict[str, dict[str, Any]] = {}

    for aparato, crit in criterios.items():
        archivos = sorted(dir_ev.glob(f"{aparato}_*"))
        lineas: list[str] = []
        for arch in archivos:
            lineas.extend(_leer_archivo_log(arch))
        fuente = str((resumen.get("aparatos") or {}).get(aparato, {}).get("fuente") or "sin-acceso")
        if not lineas:
            resultados[aparato] = {
                "estado": "sin-dato",
                "ok": False,
                "fuente": fuente,
                "motivo": f"sin líneas de {aparato} en la ventana (fuente: {fuente})",
                "debe_cumplidos": 0,
                "debe_faltantes": list(crit.get("debe", [])),
                "no_debe_cumplidos": 0,
                "no_debe_violados": [],
                "evidencias": {},
            }
            continue
        res = evaluar_patrones(lineas, crit)
        res["estado"] = "ok" if res["ok"] else "fallo"
        res["fuente"] = fuente
        resultados[aparato] = res

    estados = [r["estado"] for r in resultados.values()]
    if "fallo" in estados:
        estado = "fallo"
    elif estados and all(e == "sin-dato" for e in estados):
        estado = "sin-dato"
    elif "sin-dato" in estados:
        estado = "parcial"
    else:
        estado = "ok"
    return estado, resultados, dir_ev, prueba


def _imprimir_evaluacion(estado: str, resultados: dict[str, dict[str, Any]]) -> None:
    print(f"Resultado global: {estado}")
    for aparato, res in resultados.items():
        if res["estado"] == "sin-dato":
            print(f"  {aparato}: ◻️ sin dato — {res['motivo']}")
            print(f"    Para medir falta: {len(res['debe_faltantes'])} patrón(es) y al menos una línea de {aparato}.")
            continue
        ok_str = "✅" if res["ok"] else "❌"
        total_debe = res["debe_cumplidos"] + len(res["debe_faltantes"])
        total_no = res["no_debe_cumplidos"] + len(res["no_debe_violados"])
        print(f"  {aparato}: {ok_str}  debe={res['debe_cumplidos']}/{total_debe}  no_debe={res['no_debe_cumplidos']}/{total_no}  fuente={res.get('fuente', '?')}")
        for pat in res["debe_faltantes"]:
            print(f"    FALTA: {pat}")
        for pat in res["no_debe_violados"]:
            print(f"    VIOLADO: {pat}")


def cmd_evaluar(args: argparse.Namespace) -> int:
    try:
        estado, resultados, dir_ev, prueba = _evaluar_prueba(args.id)
    except FileNotFoundError as e:
        print(str(e))
        return 1
    if prueba is None:
        print(f"Prueba {args.id} no encontrada.")
        return 1
    if dir_ev is None or estado is None or resultados is None:
        print(f"No hay evidencias para {args.id}. Usa 'recoger' primero.")
        return 1
    _imprimir_evaluacion(estado, resultados)
    return 0 if estado != "fallo" else 1


def cmd_cerrar(args: argparse.Namespace) -> int:
    fin = datetime.now(timezone.utc)
    fin_iso = fin.strftime("%Y-%m-%dT%H:%M:%SZ")
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_fin(args.id, args.resultado, args.nota) + "\n")
    msg = f"✅ **Prueba cerrada**: `{args.id}` — resultado: **{args.resultado}**\nNota: {args.nota or '(sin nota)'}"
    _publicar_chat_director(msg, "hecho")
    print(f"Cerrada {args.id} con resultado {args.resultado}")
    return 0


def cmd_correr(args: argparse.Namespace) -> int:
    """Empezar → esperar → recoger → evaluar → cerrar, en una sola orden."""
    rc = cmd_empezar(args)
    if rc != 0:
        return rc
    espera = float(getattr(args, "espera", ESPERA_CORRER_S) or 0)
    if espera > 0:
        print(f"Esperando {espera:g} s a que los aparatos dejen sus líneas...")
        time.sleep(espera)
    rc = cmd_recoger(args)
    if rc != 0:
        return rc
    try:
        estado, resultados, dir_ev, prueba = _evaluar_prueba(args.id)
    except FileNotFoundError as e:
        print(str(e))
        return 1
    if prueba is None or dir_ev is None or estado is None or resultados is None:
        print(f"No se pudo evaluar {args.id}: faltan evidencias.")
        return 1
    _imprimir_evaluacion(estado, resultados)
    resultado = "ok" if estado == "ok" else ("fallo" if estado == "fallo" else "parcial")
    nota = getattr(args, "nota", "") or f"correr: {estado}"
    cmd_cerrar(argparse.Namespace(id=args.id, resultado=resultado, nota=nota))
    return 0 if resultado != "fallo" else 1


def cmd_informe(args: argparse.Namespace) -> int:
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    pruebas = filtrar_bateria(bateria, None, args.ronda)

    resultados_map = {
        k: {"resultado": o.get("resultado") or "pendiente", "nota": o.get("nota")}
        for k, o in _fines_canonicos().items()
    }

    filas = []
    for p in pruebas:
        rid = p["id"]
        res_info = resultados_map.get(_canon(rid), {"resultado": "pendiente", "nota": None})
        filas.append(
            {
                "id": rid,
                "titulo": p.get("titulo", ""),
                "resultado": res_info["resultado"],
                "aparatos": p.get("aparatos", []),
                "antena": p.get("antena", "?"),
                "nota": res_info["nota"],
            }
        )

    md = formatear_informe(filas, args.ronda) + "\n" + formatear_informe_pares(filas)
    print(md)
    if not getattr(args, "sin_publicar", False):
        _publicar_chat_director(md, "hecho")
    return 0


# ──────────────────────────────────────────────────────────────────────────────
# CLI
# ──────────────────────────────────────────────────────────────────────────────

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pruebas_malla", description="Conductor de pruebas de la malla")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_listar = sub.add_parser("listar", help="Lista pruebas de la batería")
    p_listar.add_argument("--bloque", help="Filtrar por bloque (ej. B4)")
    p_listar.add_argument("--ronda", type=int, help="Filtrar por número de ronda")
    p_listar.set_defaults(func=cmd_listar)

    p_sig = sub.add_parser("siguiente", help="Muestra la siguiente prueba pendiente")
    p_sig.set_defaults(func=cmd_siguiente)

    p_empezar = sub.add_parser("empezar", help="Inicia una prueba (anota UTC y publica pasos)")
    p_empezar.add_argument("id", help="ID de la prueba (ej. B4-MT-A1)")
    p_empezar.set_defaults(func=cmd_empezar)

    p_recoger = sub.add_parser("recoger", help="Recoge logs de los cuatro aparatos en la ventana de la prueba")
    p_recoger.add_argument("id", help="ID de la prueba")
    p_recoger.add_argument("--captura", action="store_true", help="Captura también la pantalla de cada aparato")
    p_recoger.set_defaults(func=cmd_recoger)

    p_correr = sub.add_parser("correr", help="Empezar, esperar, recoger, evaluar y cerrar en una sola orden")
    p_correr.add_argument("id", help="ID de la prueba")
    p_correr.add_argument("--espera", type=float, default=ESPERA_CORRER_S, help="Segundos de espera antes de recoger")
    p_correr.add_argument("--nota", default="", help="Nota para el cierre")
    p_correr.set_defaults(func=cmd_correr)

    p_lanzar = sub.add_parser("lanzar", help="Lanza una prueba-control entre neuronas por el buzón del banco")
    p_lanzar.add_argument("id", help="ID de la orden (sin espacios ni «/»)")
    p_lanzar.add_argument("--origen", required=True, help="Neurona que ejecuta la prueba")
    p_lanzar.add_argument("--destino", required=True, help="Huella (64 hex) de la neurona destino")
    p_lanzar.add_argument("--duracion", type=int, default=60_000, help="Duración en ms (10000–120000)")
    p_lanzar.add_argument("--fuente", default="auto", help="auto | proyeccion | malla")
    p_lanzar.set_defaults(func=cmd_lanzar)

    p_eval = sub.add_parser("evaluar", help="Aplica criterios debe/no_debe a las evidencias recogidas")
    p_eval.add_argument("id", help="ID de la prueba")
    p_eval.set_defaults(func=cmd_evaluar)

    p_cerrar = sub.add_parser("cerrar", help="Cierra la prueba con resultado y nota")
    p_cerrar.add_argument("id", help="ID de la prueba")
    p_cerrar.add_argument("--resultado", required=True, choices=["ok", "parcial", "fallo"])
    p_cerrar.add_argument("--nota", default="")
    p_cerrar.set_defaults(func=cmd_cerrar)

    p_inf = sub.add_parser("informe", help="Genera tabla Markdown de resultados para el Chat Director")
    p_inf.add_argument("--ronda", type=int, help="Filtrar por ronda")
    p_inf.add_argument("--sin-publicar", action="store_true", help="No publica en el Chat Director")
    p_inf.set_defaults(func=cmd_informe)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())