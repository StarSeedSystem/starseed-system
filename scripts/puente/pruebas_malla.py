#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1128B · Conductor de pruebas de la malla (cuatro neuronas).

Subórdenes:
  listar [--bloque B4] [--ronda 1]
  siguiente
  empezar <id>
  recoger <id> [--captura]
  evaluar <id>
  cerrar <id> --resultado ok|parcial|sin-dato|fallo --nota
  correr <id> [--espera S]      (empezar + esperar + recoger + evaluar + cerrar)
  lanzar <id> --duracion <ms> --fuente <auto|proyeccion|malla>
  informe [--ronda N]

Lógica pura (testable): recortar_ventana, evaluar_patrones, estado_global,
formatear_informe, formatear_por_par, filtrar_bateria, linea_registro_inicio,
linea_registro_fin, nombre_aparato, separar_espejo, construir_ssh,
clasificar_pasos.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import subprocess
import sys
import time
import unicodedata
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
REGISTRO_JSONL = PRUEBAS_DIR / "registro.jsonl"
EVIDENCIAS_DIR = PRUEBAS_DIR / "evidencias"

# Las cuatro neuronas de prueba de la cuenta (PRU1128B). «mac» es MaggaBook.
APARATOS = ("mac", "maggabox", "tableta", "telefono")
ANTenas = ("ble", "wifi", "malla")

# Nombre que la app escribe entre paréntesis en el espejo (`web (Maggaboard) …`).
ALIAS_APARATO = {
    "mac": "mac", "magga book": "mac", "maggabook": "mac", "esta mac": "mac",
    "maggabox": "maggabox", "magga box": "maggabox",
    "maggaboard": "tableta", "tableta": "tableta", "tablet": "tableta", "tab": "tableta",
    "maggaphone": "telefono", "telefono": "telefono", "phone": "telefono", "movil": "telefono",
}

MAC_LOGS = Path.home() / "Library/Logs/app.starseed.os"
MAGGABOX_HOST = "maggasukha@starseed-nodo-1.local"
MAGGABOX_KEY = Path.home() / ".ssh/starseed_nodo1"
MAGGABOX_KNOWN_HOSTS = Path.home() / ".ssh/known_hosts_starseed_nodo"
MAGGABOX_LOGS_REMOTO = "$HOME/.local/share/app.starseed.os"
TABLETA_PKG = "app.starseed.os"
ARCHIVOS_PRUEBA_DIR = Path(os.environ.get("STARSEED_PRUEBAS_MALLA_DIR") or Path.home() / ".starseed" / "pruebas-malla")

# Rutas y configuración para la orden prueba-control
ORDEN_PRUEBA_CONTROL = "prueba-control"
FUENTES_VALIDAS = ("auto", "proyeccion", "malla")
MAX_DURACION_MS = 120_000
MIN_DURACION_MS = 10_000
CADUCA_ORDEN_MS = 300_000
ESPERA_RESULTADO_S = 30.0

EQUIVALENCIAS_JSON = RAIZ_REPO / "config" / "pruebas-equivalencias.json"
DATOS_APP = Path(os.environ.get("STARSEED_APP_DATOS") or Path.home() / "Library/Application Support/app.starseed.os")
BANCO_DIR = Path(os.environ.get("STARSEED_PRODUCCION_DIR") or Path.home() / ".starseed" / "produccion") / "banco-llamadas"
_RE_HUELLA = re.compile(r"^[0-9a-f]{64}$")
_RE_NOMBRE = re.compile(r"^[^\s/]{1,64}$")
_ERRORES_FUENTE = ("SSH_ERROR", "SSH_TIMEOUT", "SSH_EXCEPTION", "SIN_ACCESO", "ADB_")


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
        # Sin dato no es fallo: cero líneas significa que no se pudo medir, no que la prueba fallara.
        "sin_dato": not lineas,
        "lineas": len(lineas),
        "debe_cumplidos": debe_cumplidos,
        "debe_faltantes": debe_faltantes,
        "no_debe_cumplidos": no_debe_cumplidos,
        "no_debe_violados": no_debe_violados,
        "evidencias": evidencias,
    }


def estado_aparato(lineas: list[str], criterios: dict[str, list[str]]) -> str:
    """`ok`, `fallo` o `sin-dato`: sin una sola línea no se puede medir."""
    if not lineas:
        return "sin-dato"
    return "ok" if evaluar_patrones(lineas, criterios)["ok"] else "fallo"


def estado_global(estados: list[str]) -> str:
    """Nunca «fallo» si algún aparato se quedó sin dato: eso es «parcial» o «sin-dato»."""
    if not estados or all(e == "sin-dato" for e in estados):
        return "sin-dato"
    if any(e == "sin-dato" for e in estados):
        return "parcial"
    if all(e == "ok" for e in estados):
        return "ok"
    if any(e == "ok" for e in estados):
        return "parcial"
    return "fallo"


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: espejo y nombres de aparato
# ──────────────────────────────────────────────────────────────────────────────

_RE_WEB_TAG = re.compile(r"\bweb\s*\((?P<nombre>[^)]{1,40})\)")


def _sin_acentos(texto: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", texto.lower()) if unicodedata.category(c) != "Mn"
    )


def nombre_aparato(nombre: str) -> str | None:
    """`Maggaboard` → `tableta`, `Maggaphone` → `telefono`, `Maggabox` → `maggabox`."""
    clave = re.sub(r"[^a-z0-9]+", " ", _sin_acentos(str(nombre or ""))).strip()
    return ALIAS_APARATO.get(clave)


def separar_espejo(lineas: list[str]) -> dict[str, list[str]]:
    """Separa el registro de la Mac por el nombre entre paréntesis (`web (Maggaboard) …`).

    Las líneas sin paréntesis son de la propia Mac. Un nombre desconocido se queda fuera:
    mejor decir «sin dato» que atribuir una línea al aparato equivocado.
    """
    out: dict[str, list[str]] = {a: [] for a in APARATOS}
    for linea in lineas:
        m = _RE_WEB_TAG.search(linea)
        if not m:
            out["mac"].append(linea)
            continue
        aparato = nombre_aparato(m.group("nombre"))
        if aparato:
            out[aparato].append(linea)
    return out


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: SSH de Maggabox y pasos sin manos
# ──────────────────────────────────────────────────────────────────────────────

def construir_ssh(
    comando: str,
    host: str = MAGGABOX_HOST,
    clave: Path = MAGGABOX_KEY,
    known_hosts: Path = MAGGABOX_KNOWN_HOSTS,
) -> list[str]:
    """La orden SSH documentada por la dirección (misma que usa `captura_aparatos`)."""
    return [
        "ssh",
        "-i", str(clave),
        "-o", "IdentitiesOnly=yes",
        "-o", "BatchMode=yes",
        "-o", "ConnectTimeout=8",
        "-o", "AddressFamily=inet",
        "-o", f"UserKnownHostsFile={known_hosts}",
        host,
        comando,
    ]


# Palabras que delatan un paso que solo puede hacer la persona en el aparato.
_PALABRAS_PERSONA = (
    "mantén", "manten", "envía", "envia", "abre", "pulsa", "confirma", "apaga", "enciende",
    "espera", "acerca", "aleja", "retira", "reanuda", "pausa", "deja de", "controla",
    "repite", "verifica", "comprueba", "acepta", "elige", "cambia", "apunta",
)


def clasificar_pasos(prueba: dict[str, Any]) -> tuple[list[str], list[dict[str, Any]]]:
    """Devuelve `(pasos_persona, pasos_automaticos)`.

    Si la batería trae `pasos_persona`/`pasos_automaticos`, mandan. Si no, se clasifica el
    texto de `pasos`: lo que suena a tocar el aparato es de la persona; el resto, automático.
    """
    persona = prueba.get("pasos_persona")
    automaticos = prueba.get("pasos_automaticos")
    if isinstance(persona, list) or isinstance(automaticos, list):
        return list(persona or []), list(automaticos or [])
    de_persona: list[str] = []
    de_maquina: list[dict[str, Any]] = []
    for paso in prueba.get("pasos", []):
        texto = str(paso)
        if any(p in _sin_acentos(texto) for p in _PALABRAS_PERSONA):
            de_persona.append(texto)
        else:
            de_maquina.append({"tipo": "nota", "descripcion": texto})
    return de_persona, de_maquina


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: formato de informe
# ──────────────────────────────────────────────────────────────────────────────

_ICONO = {"ok": "✅", "parcial": "⚠️", "fallo": "❌", "sin-dato": "⬜", "pendiente": "⬜"}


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

    # PRU1128B: una tabla por par y antena cuando la batería los declara.
    por_par = formatear_por_par(resultados)
    if por_par:
        lineas.append("")
        lineas.append(por_par)
    return "\n".join(lineas)


def formatear_por_par(resultados: list[dict[str, Any]]) -> str:
    """Agrupa las filas por `par` y `antena`: una tabla pequeña por cada combinación."""
    grupos: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for r in resultados:
        par = r.get("par")
        antena = r.get("antena")
        if not par or not antena:
            continue
        clave = (str(par), str(antena))
        grupos.setdefault(clave, []).append(r)
    if not grupos:
        return ""
    lineas: list[str] = []
    for (par, antena) in sorted(grupos):
        lineas.append(f"### {par} · {antena}")
        lineas.append("")
        lineas.append("| ID | Título | Resultado |")
        lineas.append("|----|--------|-----------|")
        for r in grupos[(par, antena)]:
            res = r.get("resultado", "?")
            lineas.append(f"| {r.get('id', '?')} | {r.get('titulo', '')} | {_ICONO.get(res, '❓')} {res} |")
        lineas.append("")
    return "\n".join(lineas).rstrip()


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: carga y filtrado de batería
# ──────────────────────────────────────────────────────────────────────────────

def cargar_bateria() -> dict[str, Any]:
    if not BATERIA_JSON.exists():
        raise FileNotFoundError(
            f"Batería no encontrada: {BATERIA_JSON}. "
            f"Falta crear starseed_memory_root/pruebas/bateria-1128.json con las cuatro neuronas."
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


def _ssh_ejecutor(cmd: list[str], timeout: float = 15) -> Any:
    """Costura sustituible en las pruebas: el único punto que lanza `ssh`."""
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def _ejecutar_ssh(comando: str) -> list[str]:
    """Ejecuta comando por SSH en Maggabox con la orden documentada por la dirección."""
    cmd = construir_ssh(comando)
    try:
        res = _ssh_ejecutor(cmd)
        if res.returncode != 0:
            detalle = (res.stderr or "").strip() or f"código {res.returncode}"
            return [f"SSH_ERROR: {detalle}"]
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
    """Recoge enlaces.log y control-neuronas.log de la Mac recortados a la ventana."""
    out = {}
    for nombre in ("enlaces.log", "control-neuronas.log"):
        ruta = MAC_LOGS / nombre
        lineas = _leer_archivo_log(ruta)
        out[nombre] = recortar_ventana(lineas, inicio, fin)
    return out


def _recoger_logs_maggabox(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """Recoge logs de Maggabox por SSH.

    La ruta se deja con `$HOME` para que la expanda el shell REMOTO: `Path.home()` aquí es
    la Mac (`/Users/…`) y en Maggabox (Linux) no existe. Ese era el «sin-acceso».
    """
    out: dict[str, list[str]] = {}
    lista = _ejecutar_ssh(f'ls -1 "{MAGGABOX_LOGS_REMOTO}"/*.log 2>/dev/null || true')
    if any(x.startswith(_ERRORES_FUENTE) for x in lista):
        out["_error"] = lista
        return out
    for linea in lista:
        linea = linea.strip()
        if not linea:
            continue
        nombre = Path(linea).name
        lineas = _ejecutar_ssh(f"cat {shlex.quote(linea)}")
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
        propio = str(o.get("id") or "")
        canon = RPL.id_canonico(propio, EQUIVALENCIAS_JSON) or propio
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


def _escribir_orden_control(
    orden_id: str, origen: str, destino: str, duracion_ms: int, fuente: str
) -> tuple[bool, str]:
    """Escribe `orden.json` de `prueba-control` en el buzón del banco (sin esperar resultado)."""
    if not _RE_NOMBRE.match(orden_id or "") or not _RE_NOMBRE.match(origen or ""):
        return False, "id u origen no válidos (sin espacios ni «/», ≤ 64)"
    if not _RE_HUELLA.match(destino or ""):
        return False, f"falta la huella (64 hex) de {destino or 'el destino'}; no se puede lanzar sin manos"
    if not MIN_DURACION_MS <= int(duracion_ms) <= MAX_DURACION_MS:
        return False, f"duración fuera de rango ({MIN_DURACION_MS}–{MAX_DURACION_MS} ms)"
    if fuente not in FUENTES_VALIDAS:
        return False, f"fuente no válida: {', '.join(FUENTES_VALIDAS)}"
    BANCO_DIR.mkdir(parents=True, exist_ok=True)
    orden = {
        "v": 1, "tipo": ORDEN_PRUEBA_CONTROL, "id": orden_id, "origen": origen, "destino": destino,
        "duracion_ms": int(duracion_ms), "fuente": fuente,
        "caduca_ms": int(time.time() * 1000) + CADUCA_ORDEN_MS,
    }
    tmp = BANCO_DIR / f"orden.json.tmp-{os.getpid()}"
    tmp.write_text(json.dumps(orden), encoding="utf-8")
    os.replace(tmp, BANCO_DIR / "orden.json")
    return True, "orden prueba-control escrita en el banco"


def _preparar_orden(paso: dict[str, Any], prueba_id: str) -> dict[str, Any]:
    """Deja en el buzón una orden de mensaje/archivo que la app puede consumir."""
    tipo = str(paso.get("tipo") or "")
    if tipo == "archivo":
        nombre = str(paso.get("archivo") or "")
        if not nombre or not (ARCHIVOS_PRUEBA_DIR / nombre).exists():
            return {"tipo": tipo, "ok": False, "detalle": f"falta el archivo de prueba {nombre or '(sin nombre)'}"}
    BANCO_DIR.mkdir(parents=True, exist_ok=True)
    orden = {"v": 1, "tipo": tipo, "prueba": prueba_id, **{k: v for k, v in paso.items() if k != "tipo"}}
    destino = BANCO_DIR / f"orden-{tipo}-{prueba_id}.json"
    tmp = destino.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(orden, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, destino)
    return {"tipo": tipo, "ok": True, "detalle": f"orden {tipo} preparada en el banco"}


def _lanzar_llamada(paso: dict[str, Any]) -> dict[str, Any]:
    """Lanza la serie de llamadas del banco sin bloquear el conductor."""
    script = Path(__file__).resolve().parent / "banco_llamadas.py"
    escenario = str(paso.get("escenario") or paso.get("esc") or "")
    if not script.exists() or not escenario:
        return {"tipo": "llamada", "ok": False, "detalle": "sin banco_llamadas.py o sin escenario"}
    try:
        rep = max(1, int(paso.get("rep", 1)))
    except (TypeError, ValueError):
        rep = 1
    try:
        subprocess.Popen(
            [sys.executable, str(script), "serie", "--esc", escenario, "--rep", str(rep), "--quien", "pruebas-malla"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True,
        )
        return {"tipo": "llamada", "ok": True, "detalle": f"serie {escenario} ×{rep} lanzada"}
    except Exception as e:  # noqa: BLE001 - se informa, no se esconde
        return {"tipo": "llamada", "ok": False, "detalle": f"no se pudo lanzar la llamada: {e}"}


def _resolver_huella(alias: str) -> str:
    """Busca la huella (64 hex) de un aparato en `~/.starseed/pruebas-malla/huellas.json`."""
    try:
        tabla = json.loads((ARCHIVOS_PRUEBA_DIR / "huellas.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    valor = tabla.get(alias) if isinstance(tabla, dict) else None
    return str(valor) if isinstance(valor, str) and _RE_HUELLA.match(valor) else ""


def _lanzar_paso_automatico(paso: dict[str, Any], prueba_id: str) -> dict[str, Any]:
    """Lanza un paso que la dirección puede hacer sin manos; nunca inventa un éxito."""
    tipo = str(paso.get("tipo") or "")
    if tipo in (ORDEN_PRUEBA_CONTROL, "prueba-control"):
        destino = str(paso.get("destino") or "")
        if not _RE_HUELLA.match(destino):
            destino = _resolver_huella(str(paso.get("destino_alias") or destino))
        ok, detalle = _escribir_orden_control(
            str(paso.get("id") or f"ctrl-{prueba_id}"),
            str(paso.get("origen") or "mac"),
            destino,
            int(paso.get("duracion_ms") or 30_000),
            str(paso.get("fuente") or "auto"),
        )
        return {"tipo": "prueba-control", "ok": ok, "detalle": detalle}
    if tipo == "llamada":
        return _lanzar_llamada(paso)
    if tipo in ("mensaje-malla", "archivo"):
        return _preparar_orden(paso, prueba_id)
    return {"tipo": tipo or "(sin tipo)", "ok": False, "detalle": "tipo de paso sin lanzador sin manos"}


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

    # Anotar inicio en registro.jsonl
    REGISTRO_JSONL.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_inicio(args.id, inicio_iso) + "\n")

    persona, automaticos = clasificar_pasos(prueba)
    lanzados = [_lanzar_paso_automatico(paso, args.id) for paso in automaticos]

    # Publicar SOLO lo que depende de la persona; lo automático se lanza aquí.
    if persona:
        pasos = "\n".join(f"  {i+1}. {p}" for i, p in enumerate(persona))
        bloque_persona = f"Te toca a ti ({len(persona)} paso(s)):\n{pasos}"
    else:
        bloque_persona = "Te toca a ti: nada; esta prueba se lanza sin manos."
    msg = (
        f"🧪 **Prueba iniciada**: `{args.id}` — {prueba.get('titulo', '')}\n"
        f"Inicio: {inicio_iso}\n"
        f"Aparatos: {', '.join(prueba.get('aparatos', []))}\n"
        f"Antena: {prueba.get('antena', '?')}\n"
        f"{bloque_persona}"
    )
    if lanzados:
        resumen = "\n".join(
            f"  {'✅' if r['ok'] else '⬜'} {r['tipo']}: {r['detalle']}" for r in lanzados
        )
        msg += f"\nPasos sin manos ({len(lanzados)}):\n{resumen}"
    _publicar_chat_director(msg, "aviso")

    print(f"Iniciada {args.id} a las {inicio_iso}")
    print(f"  pasos de la persona: {len(persona)}")
    for r in lanzados:
        print(f"  {'ok' if r['ok'] else 'sin-dato'} · {r['tipo']}: {r['detalle']}")
    return 0


def _limpiar_errores(logs: dict[str, list[str]]) -> tuple[dict[str, list[str]], list[str]]:
    """Separa líneas reales de centinelas de error (`SSH_ERROR`, `SIN_ACCESO`, `ADB_`…)."""
    reales: dict[str, list[str]] = {}
    errores: list[str] = []
    for nombre, lineas in logs.items():
        buenas = [x for x in lineas if not x.startswith(_ERRORES_FUENTE)]
        if buenas:
            reales[nombre] = buenas
        errores.extend(x for x in lineas if x.startswith(_ERRORES_FUENTE))
    return reales, errores


def _recoger_aparatos(inicio: datetime, fin: datetime) -> tuple[dict[str, dict[str, list[str]]], dict[str, str]]:
    """Recoge las cuatro neuronas: directo (SSH/adb) y espejo de la Mac para quien no lo tenga.

    `mac` lee su propio registro; `maggabox` intenta SSH y cae al espejo; tableta y teléfono
    usan el espejo (`web (Nombre) …`) y, si no hay, adb en la tableta. La fuente real queda en
    `fuentes` para que `resumen.json` no disfrace un «sin-acceso» de dato.
    """
    logs: dict[str, dict[str, list[str]]] = {}
    fuentes: dict[str, str] = {}
    desde, hasta = inicio.isoformat(), fin.isoformat()
    enlaces_mac = recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), inicio, fin)
    espejo_mac = separar_espejo(enlaces_mac)
    control_mac = recortar_ventana(_leer_archivo_log(MAC_LOGS / "control-neuronas.log"), inicio, fin)

    hay_registro_mac = any((MAC_LOGS / n).exists() for n in ("enlaces.log", "control-neuronas.log"))
    for aparato in APARATOS:
        if aparato == "mac":
            reales, _ = _limpiar_errores(
                {"enlaces.log": espejo_mac["mac"], "control-neuronas.log": control_mac}
            )
            logs[aparato] = reales
            fuentes[aparato] = "registro" if hay_registro_mac else "sin-acceso"
            continue
        texto = "\n".join(_leer_archivo_log(DATOS_APP / f"espejo-{aparato}.log"))
        espejo = RPL.lineas_espejo(texto, desde, hasta)
        if espejo:
            logs[aparato], fuentes[aparato] = {"espejo.log": espejo}, "espejo"
            continue
        acceso = "sin-acceso"
        if aparato == "maggabox":
            # Primero el acceso directo (SSH); el espejo de la Mac queda de respaldo.
            crudo = _recoger_logs_maggabox(inicio, fin)
            reales, _ = _limpiar_errores(crudo)
            if reales:
                logs[aparato], fuentes[aparato] = reales, "ssh"
                continue
            if "_error" not in crudo:
                acceso = "ssh"  # respondió, pero sin líneas en la ventana
        if espejo_mac.get(aparato):
            logs[aparato] = {"enlaces.log": espejo_mac[aparato]}
            fuentes[aparato] = "espejo"
            continue
        if aparato == "tableta":
            crudo = _recoger_logs_tableta(inicio, fin)
            reales, _ = _limpiar_errores(crudo)
            if reales:
                logs[aparato], fuentes[aparato] = reales, "adb"
                continue
            if not any(x.startswith(_ERRORES_FUENTE) for x in crudo.get("logcat.txt", [])):
                acceso = "adb"  # adb respondió, pero sin líneas en la ventana
        logs[aparato] = {}
        fuentes[aparato] = acceso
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
            except Exception:
                pass
    if inicio is None:
        print(f"No hay registro de inicio para {args.id}. Usa 'empezar' primero.")
        return 1

    fin = datetime.now(timezone.utc)
    print(f"Recogiendo logs entre {inicio.isoformat()} y {fin.isoformat()}...")

    logs, fuentes = _recoger_aparatos(inicio, fin)
    dir_ev = _guardar_evidencias(args.id, inicio, logs)
    resumen = {
        "id": args.id,
        "ventana": {"inicio": inicio.isoformat(), "fin": fin.isoformat()},
        "aparatos": {
            a: {
                "lineas": sum(len(v) for v in logs[a].values()),
                "fuente": fuentes[a],
            }
            for a in APARATOS
        },
    }
    (dir_ev / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for aparato in APARATOS:
        datos = resumen["aparatos"][aparato]
        aviso = " · sin dato (no hay líneas que medir)" if datos["lineas"] == 0 else ""
        print(f"  {aparato}: {datos['lineas']} líneas · fuente={datos['fuente']}{aviso}")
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


def _evaluar_prueba(prueba_id: str) -> dict[str, Any]:
    """Evalúa la evidencia más reciente. Sin líneas es «sin-dato», nunca «fallo»."""
    bateria = cargar_bateria()
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == prueba_id), None)
    if not prueba:
        return {"error": f"Prueba {prueba_id} no encontrada."}

    dirs = sorted(EVIDENCIAS_DIR.glob(f"{prueba_id}-*"), reverse=True)
    dir_ev = dirs[0] if dirs else None
    criterios = prueba.get("criterios", {})
    resultados: dict[str, dict[str, Any]] = {}
    faltan: list[str] = []

    for aparato, crit in criterios.items():
        lineas: list[str] = []
        if dir_ev is not None:
            for arch in dir_ev.glob(f"{aparato}_*"):
                lineas.extend(_leer_archivo_log(arch))
        res = evaluar_patrones(lineas, crit)
        resultados[aparato] = res
        if res["sin_dato"]:
            patrones = ", ".join(crit.get("debe", [])) or "(sin patrón)"
            faltan.append(f"{aparato}: 0 líneas en la ventana; faltó medir {patrones}")

    estados = ["sin-dato" if r["sin_dato"] else ("ok" if r["ok"] else "fallo") for r in resultados.values()]
    return {
        "estado": estado_global(estados),
        "dir_ev": dir_ev,
        "prueba": prueba,
        "aparatos": resultados,
        "faltan": faltan,
    }


def cmd_evaluar(args: argparse.Namespace) -> int:
    try:
        evaluacion = _evaluar_prueba(args.id)
    except FileNotFoundError as e:
        print(str(e))
        return 1
    if evaluacion.get("error"):
        print(evaluacion["error"])
        return 1

    estado = evaluacion["estado"]
    print(f"Resultado global: {estado}")
    if evaluacion["dir_ev"] is None:
        print(f"  Sin evidencias para {args.id}: no hay nada que medir todavía. Usa 'recoger' primero.")
    for aparato, res in evaluacion["aparatos"].items():
        if res["sin_dato"]:
            print(f"  {aparato}: ⬜ sin dato · 0 líneas · no se pudo medir")
            for pat in res["debe_faltantes"]:
                print(f"    FALTÓ MEDIR: {pat}")
            continue
        ok_str = "✅" if res["ok"] else "❌"
        total = res["debe_cumplidos"] + len(res["debe_faltantes"])
        no_total = res["no_debe_cumplidos"] + len(res["no_debe_violados"])
        print(f"  {aparato}: {ok_str}  debe={res['debe_cumplidos']}/{total}  no_debe={res['no_debe_cumplidos']}/{no_total}")
        if res["debe_faltantes"]:
            for pat in res["debe_faltantes"]:
                print(f"    FALTA: {pat}")
        if res["no_debe_violados"]:
            for pat in res["no_debe_violados"]:
                print(f"    VIOLADO: {pat}")
    for falta in evaluacion["faltan"]:
        print(f"  sin dato · {falta}")
    return 0


def cmd_cerrar(args: argparse.Namespace) -> int:
    fin = datetime.now(timezone.utc)
    fin_iso = fin.strftime("%Y-%m-%dT%H:%M:%SZ")
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_fin(args.id, args.resultado, args.nota) + "\n")
    msg = f"✅ **Prueba cerrada**: `{args.id}` — resultado: **{args.resultado}**\nNota: {args.nota or '(sin nota)'}"
    _publicar_chat_director(msg, "hecho")
    print(f"Cerrada {args.id} con resultado {args.resultado}")
    return 0


def _espera_de_prueba(prueba: dict[str, Any]) -> float:
    """Segundos a esperar antes de recoger: lo que declare la batería o la orden más larga."""
    espera = prueba.get("espera_s")
    if isinstance(espera, (int, float)) and not isinstance(espera, bool):
        return max(0.0, float(espera))
    duracion = 0
    for paso in prueba.get("pasos_automaticos", []) or []:
        if isinstance(paso, dict):
            try:
                duracion = max(duracion, int(paso.get("duracion_ms") or 0))
            except (TypeError, ValueError):
                pass
    return (duracion / 1000.0 + 5.0) if duracion else 0.0


def cmd_correr(args: argparse.Namespace) -> int:
    """Un solo comando: empezar → esperar → recoger → evaluar → cerrar."""
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == args.id), None)
    if not prueba:
        print(f"Prueba {args.id} no encontrada en la batería.")
        return 1

    if cmd_empezar(argparse.Namespace(id=args.id)) != 0:
        return 1
    espera = args.espera if args.espera is not None else _espera_de_prueba(prueba)
    if espera > 0:
        print(f"Esperando {espera:g} s a que corra la prueba…")
        time.sleep(espera)
    if cmd_recoger(argparse.Namespace(id=args.id, captura=False)) != 0:
        return 1

    evaluacion = _evaluar_prueba(args.id)
    if evaluacion.get("error"):
        print(evaluacion["error"])
        return 1
    cmd_evaluar(argparse.Namespace(id=args.id))
    estado = evaluacion["estado"]
    nota = f"correr {args.id}: {estado}"
    if evaluacion["faltan"]:
        nota += " · sin dato: " + "; ".join(evaluacion["faltan"])
    cmd_cerrar(argparse.Namespace(id=args.id, resultado=estado, nota=nota))
    return 0 if estado in ("ok", "parcial", "sin-dato") else 1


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
        par = p.get("par")
        if isinstance(par, list):
            par = "↔".join(str(x) for x in par)
        filas.append(
            {
                "id": rid,
                "titulo": p.get("titulo", ""),
                "resultado": res_info["resultado"],
                "aparatos": p.get("aparatos", []),
                "nota": res_info["nota"],
                "par": par or p.get("direccion"),
                "antena": p.get("antena"),
            }
        )

    md = formatear_informe(filas, args.ronda)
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

    p_recoger = sub.add_parser("recoger", help="Recoge las cuatro neuronas (SSH, adb y espejo) en la ventana")
    p_recoger.add_argument("id", help="ID de la prueba")
    p_recoger.add_argument("--captura", action="store_true", help="Captura también la pantalla de cada aparato")
    p_recoger.set_defaults(func=cmd_recoger)

    p_correr = sub.add_parser("correr", help="empezar + esperar + recoger + evaluar + cerrar en un paso")
    p_correr.add_argument("id", help="ID de la prueba")
    p_correr.add_argument("--espera", type=float, help="Segundos a esperar (por defecto, lo que declare la batería)")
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
    p_cerrar.add_argument("--resultado", required=True, choices=["ok", "parcial", "sin-dato", "fallo"])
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