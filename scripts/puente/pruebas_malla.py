#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1118A · Conductor de pruebas de la malla.

Subórdenes:
  listar [--bloque B4] [--ronda 1]
  siguiente
  empezar <id>
  recoger <id> [--captura]
  evaluar <id>
  cerrar <id> --resultado ok|parcial|fallo --nota
  lanzar <id> --duracion <ms> --fuente <auto|proyeccion|malla>
  informe [--ronda N]
  correr <id> [--duracion ms] [--espera s]   (PRU1128B: empezar + lanzar lo automático + esperar + recoger + evaluar + cerrar)

Lógica pura (testable): recortar_ventana, evaluar_patrones, formatear_informe,
filtrar_bateria, linea_registro_inicio, linea_registro_fin.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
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
# PRU1128B: la batería por defecto es la de cuatro neuronas; la 1118 queda de respaldo si falta.
BATERIA_DEFECTO = PRUEBAS_DIR / "bateria-1128.json"
BATERIA_RESPALDO = PRUEBAS_DIR / "bateria-1118.json"
BATERIA_JSON = BATERIA_DEFECTO
APARATOS_JSON = PRUEBAS_DIR / "aparatos-1128.json"
REGISTRO_JSONL = PRUEBAS_DIR / "registro.jsonl"
EVIDENCIAS_DIR = PRUEBAS_DIR / "evidencias"

APARATOS = ("mac", "maggabox", "tableta", "telefono")
ANTenas = ("ble", "wifi", "malla")

MAC_LOGS = Path.home() / "Library/Logs/app.starseed.os"
MAGGABOX_HOST = "maggasukha@starseed-nodo-1.local"
MAGGABOX_KEY = Path.home() / ".ssh/starseed_nodo1"
# PRU1128B: la ruta es REMOTA y la expande el shell de la Maggabox. Antes se hacía expanduser() en la
# Mac (/Users/…), una ruta que en Linux no existe: `ls` no listaba nada y «recoger» daba sin-acceso.
MAGGABOX_RUTA_LOGS = "~/.local/share/app.starseed.os"
MAGGABOX_ARCHIVOS = (("enlaces.log", ("enlaces.log.1", "enlaces.log")), ("control-neuronas.log", ("control-neuronas.log",)))
EJECUTOR_SSH = subprocess.run  # sustituible en pruebas
# El espejo de la tableta llega a la Mac con unos 20 s de retraso (y lleva la hora de llegada a la Mac):
# margen por defecto 25 s tras la duración de la orden, nunca más que el presupuesto de `correr`.
ESPERA_ESPEJO_S = 25.0
PRESUPUESTO_CORRER_S = 80.0  # el puente corta a los 140 s; cada orden de terminal debe acabar en < 90 s
MARGEN_CADUCIDAD_S = 20.0  # una orden caduca a la espera + este margen, no a los 300 s
FUENTES_NATIVAS = ("local", "ssh")  # fuentes que traen control-neuronas.log del propio aparato
_RE_CIERRE = re.compile(r"prueba-fin id=\S+ resultado=", re.IGNORECASE)
_RE_PRUEBA_CONTROL_FIN = re.compile(r"prueba-control fin id=(\S+)")
# BAT1129S: el veredicto final es la línea «prueba-fin id=… resultado=… motivo=…» del aparato que controla.
_RE_PRUEBA_FIN = re.compile(r"prueba-fin\s+id=(\S+)\s+resultado=(\S+)(?:\s+motivo=(\S+))?", re.IGNORECASE)
_RE_CONTROL_FIN = re.compile(r"prueba-control\s+fin\s+id=(\S+)(.*)$", re.IGNORECASE)
_RE_CLAVE_VALOR = re.compile(r"([a-zA-Z_]+)=(\S+)")
_RE_ACEPTA_CONTROL = re.compile(
    r"(control-aviso[^\n]*estado=abierta|control-sesion\s*·\s*inicio|\"ev\"\s*:\s*\"sesion-abierta\"|sesion-abierta)",
    re.IGNORECASE,
)
_RE_DE_CONTROL = re.compile(r"(?:de|origen|controlador)=([0-9a-fA-F-]{8,})")
# Antes de lanzar una orden se espera a que el buzón quede libre (la app recogió la anterior). Tope claro.
TOPE_BUZON_S = 30.0
# Instante real de lanzamiento por orden (para rechazar un .resultado.json escrito antes de lanzarla).
_LANZADA_EN: dict[str, float] = {}
TABLETA_PKG = "app.starseed.os"


def _filtrar_cierres_prueba_control(lineas: list[str], prueba_id: str) -> list[str]:
    """Filtra líneas `prueba-control fin` para mantener solo las de esta prueba.

    Los ids de orden empiezan con el id de la prueba (ej: B1-MBMX-WIFI-203501-000-001).
    Líneas de otras pruebas se descartan para evitar ventanas mezcladas.
    """
    prefijo = f"{prueba_id}-"
    filtradas: list[str] = []
    for ln in lineas:
        m = _RE_PRUEBA_CONTROL_FIN.search(ln)
        if m:
            orden_id = m.group(1)
            if orden_id.startswith(prefijo):
                filtradas.append(ln)
        else:
            filtradas.append(ln)
    return filtradas


def _ahora_epoch() -> float:
    """Reloj real para comparar con la fecha de modificación de los archivos (no el reloj simulado de pruebas)."""
    return datetime.now(timezone.utc).timestamp()


def _resultado_es_propio(
    datos: Any, orden_id: str | None, no_antes_de: float | None, mtime: float | None
) -> bool:
    """Un .resultado.json vale solo si es de ESTA orden y se escribió después de lanzarla."""
    if not isinstance(datos, dict):
        return False
    if orden_id:
        declarado = datos.get("id") or datos.get("orden") or datos.get("orden_id")
        if declarado is not None and str(declarado) != orden_id:
            return False
    if no_antes_de is not None and mtime is not None and mtime < no_antes_de - 0.5:
        return False
    return True


def parsear_veredicto(linea: str) -> dict[str, Any] | None:
    """Lee una línea de cierre y dice si es el veredicto FINAL o solo la entrega de la orden.

    Final: `prueba-fin id=… resultado=… motivo=…` o un `prueba-control fin` con `resultado=`.
    No final: `prueba-control fin … motivo=aceptada` (la app solo recogió la orden).
    """
    m = _RE_PRUEBA_FIN.search(linea)
    if m:
        claves = dict(_RE_CLAVE_VALOR.findall(linea))
        return {"id": m.group(1), "resultado": m.group(2).lower(), "motivo": m.group(3), "final": True,
                "destino": claves.get("destino"), "dur": claves.get("dur")}
    m = _RE_CONTROL_FIN.search(linea)
    if not m:
        return None
    resto = m.group(2)
    claves = dict(_RE_CLAVE_VALOR.findall(resto))
    resultado = (claves.get("resultado") or "").lower() or None
    motivo = claves.get("motivo")
    if motivo and motivo.lower() in ("aceptada", "aceptado"):
        return {"id": m.group(1), "resultado": resultado, "motivo": motivo, "final": False,
                "destino": claves.get("destino"), "dur": claves.get("dur")}
    if resultado:
        return {"id": m.group(1), "resultado": resultado, "motivo": motivo, "final": True,
                "destino": claves.get("destino"), "dur": claves.get("dur")}
    if claves.get("ok", "").lower() == "true":
        return {"id": m.group(1), "resultado": "ok", "motivo": motivo, "final": True,
                "destino": claves.get("destino"), "dur": claves.get("dur")}
    return {"id": m.group(1), "resultado": resultado, "motivo": motivo, "final": False,
            "destino": claves.get("destino"), "dur": claves.get("dur")}


def veredicto_para_orden(
    lineas: list[str], orden_id: str, destino: str | None = None, dur_s: float | None = None
) -> dict[str, Any] | None:
    """Busca el veredicto final de una orden concreta (por id; si el id no coincide, por destino y duración)."""
    por_id: dict[str, Any] | None = None
    por_destino: dict[str, Any] | None = None
    for ln in lineas:
        v = parsear_veredicto(ln)
        if not v or not v.get("final"):
            continue
        if v.get("id") == orden_id:
            por_id = v
            continue
        vd = str(v.get("destino") or "")
        mismo_destino = bool(destino and vd and len(vd) >= 8 and (destino.startswith(vd) or vd.startswith(destino)))
        if mismo_destino:
            try:
                misma_duracion = dur_s is not None and v.get("dur") is not None and abs(float(v["dur"]) - dur_s) < 1.5
            except (TypeError, ValueError):
                misma_duracion = False
            if misma_duracion:
                por_destino = v
    return por_id or por_destino


def ids_aceptados(lineas: list[str]) -> set[str]:
    """Ids de los controladores que un aparato ya aceptó, según su registro de control."""
    out: set[str] = set()
    for ln in lineas:
        if _RE_ACEPTA_CONTROL.search(ln):
            out.update(m.group(1).lower() for m in _RE_DE_CONTROL.finditer(ln))
    return out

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
# DIR1128I: el destino es el id de la neurona (UUID) o la huella de 64 hex de uno de sus aparatos.
_RE_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_RE_NOMBRE = re.compile(r"^[^\s/]{1,64}$")
_ERRORES_FUENTE = ("SSH_ERROR", "SSH_TIMEOUT", "SSH_EXCEPTION", "SIN_ACCESO", "ADB_")

# PRU1128B: las cuatro neuronas de prueba de la cuenta. El id del teléfono se rellena en aparatos-1128.json.
APARATOS_DEFECTO: dict[str, dict[str, Any]] = {
    "mac": {"nombre": "MaggaBook", "so": "macOS", "neurona": "62d50afc-6354-414c-9835-028f525b9d4a", "acceso": "local"},
    "maggabox": {"nombre": "Maggabox", "so": "Linux", "neurona": "9a543488-7ba5-4a78-aba4-932b0c2aab5f", "acceso": "ssh"},
    "tableta": {"nombre": "Maggaboard", "so": "Android", "neurona": "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7", "acceso": "espejo"},
    "telefono": {"nombre": "Maggaphone", "so": "Android", "neurona": None, "acceso": "espejo"},
}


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
# Lógica pura: formato de informe
# ──────────────────────────────────────────────────────────────────────────────

_ICONO = {"ok": "✅", "parcial": "⚠️", "fallo": "❌", "sin-dato": "➖"}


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


# ──────────────────────────────────────────────────────────────────────────────
# Lógica pura: carga y filtrado de batería
# ──────────────────────────────────────────────────────────────────────────────

def cargar_aparatos() -> dict[str, dict[str, Any]]:
    """PRU1128B: aparatos-1128.json sobre los valores por defecto (un campo que falte no rompe nada)."""
    out = {k: dict(v) for k, v in APARATOS_DEFECTO.items()}
    try:
        datos = json.loads(APARATOS_JSON.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return out
    crudo = datos.get("aparatos") if isinstance(datos, dict) else None
    for clave, valor in (crudo or {}).items():
        if clave in out and isinstance(valor, dict):
            out[clave].update({k: v for k, v in valor.items() if k in ("nombre", "so", "neurona", "acceso")})
    return out


def ids_faltantes(aparatos: list[str], cfg: dict[str, dict[str, Any]] | None = None) -> list[str]:
    """Aparatos de la lista cuya neurona no tiene id (UUID) en la configuración."""
    cfg = cfg if cfg is not None else cargar_aparatos()
    return [a for a in aparatos if not _RE_UUID.match(str((cfg.get(a) or {}).get("neurona") or "").lower())]


def aviso_ids_faltantes(aparatos: list[str]) -> str | None:
    falta = ids_faltantes(aparatos)
    if not falta:
        return None
    cfg = cargar_aparatos()
    nombres = ", ".join(f"{cfg.get(a, {}).get('nombre', a)} ({a})" for a in falta)
    return f"AVISO: falta el id de la neurona de {nombres}. Ponlo en {APARATOS_JSON} (campo «neurona»); sin él no se lanza nada automático hacia ese aparato y no se podrá medir."


def bateria_valida(datos: Any) -> bool:
    """Una batería sirve si trae una lista no vacía de pruebas con id (un resto con forma de tarea no sirve)."""
    pruebas = datos.get("pruebas") if isinstance(datos, dict) else None
    return isinstance(pruebas, list) and bool(pruebas) and all(isinstance(p, dict) and p.get("id") for p in pruebas)


def _leer_json(ruta: Path) -> Any:
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def cargar_bateria() -> dict[str, Any]:
    """La 1128 por defecto; si falta o no es válida (PRU1128B: llegó a ser un resto sin pruebas), la 1118, y lo dice."""
    if BATERIA_JSON == BATERIA_DEFECTO and BATERIA_RESPALDO.exists():
        datos = _leer_json(BATERIA_JSON) if BATERIA_JSON.exists() else None
        if bateria_valida(datos):
            return datos
        if BATERIA_JSON.exists():
            print(f"AVISO: {BATERIA_JSON.name} no trae pruebas válidas; uso {BATERIA_RESPALDO.name}. "
                  "Regenérala con: python3 scripts/puente/generar_bateria_1128.py", file=sys.stderr)
        with BATERIA_RESPALDO.open("r", encoding="utf-8") as f:
            return json.load(f)
    if not BATERIA_JSON.exists():
        raise FileNotFoundError(
            f"Batería no encontrada: {BATERIA_JSON}. "
            f"Genera el archivo con: python3 scripts/puente/generar_bateria_1128.py"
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
# PRU1128B · Lógica pura: espejo por nombre, «sin dato» distinto de «fallo»
# ──────────────────────────────────────────────────────────────────────────────

# `<hora> web (Maggaboard) <hora del aparato> · …` (ble.rs) o `(nombre) <hora> …`
_RE_NOMBRE_ESPEJO = re.compile(r"^\s*(?:\d{4}-\d{2}-\d{2}T[\d:.]+Z\s+\S+\s+)?\(([^)]{1,40})\)\s")
ESTADOS = ("ok", "parcial", "fallo", "sin-dato")


def nombre_de_espejo(linea: str) -> str | None:
    """Nombre entre paréntesis de una línea espejo, o None si la línea es del propio registro."""
    m = _RE_NOMBRE_ESPEJO.match(linea)
    return m.group(1).strip() if m else None


def separar_espejo(lineas: list[str], nombres: dict[str, str], propio: str = "mac") -> dict[str, list[str]]:
    """Reparte las líneas del registro de la Mac por aparato según el nombre entre paréntesis.

    Las líneas sin nombre son del propio aparato (la Mac); las de un nombre no conocido se descartan.
    """
    inverso = {str(n).lower(): a for a, n in nombres.items()}
    por: dict[str, list[str]] = {a: [] for a in nombres}
    por.setdefault(propio, [])
    for ln in lineas:
        nombre = nombre_de_espejo(ln)
        if nombre is None:
            por[propio].append(ln)
            continue
        aparato = inverso.get(nombre.lower())
        if aparato is not None:
            por[aparato].append(ln)
    return por


def lineas_espejo_por_nombre(lineas: list[str], nombre: str) -> list[str]:
    """Filtra líneas del registro de la Mac que pertenecen al espejo del aparato dado.

    Busca el nombre entre paréntesis (case-insensitive) y devuelve solo esas líneas.
    """
    objetivo = nombre.lower()
    out: list[str] = []
    for ln in lineas:
        n = nombre_de_espejo(ln)
        if n and n.lower() == objetivo:
            out.append(ln)
    return out


def clasificar_pasos(prueba: dict[str, Any]) -> dict[str, list[str]]:
    """Clasifica los pasos de una prueba en 'direccion' (sin manos) y 'persona' (requieren acción humana).

    La batería 1128 usa pasos con campo `manos` ('direccion' o 'persona'); la 1118 no lo tiene
    y todos sus pasos son de la persona.
    """
    direccion: list[str] = []
    persona: list[str] = []
    for p in prueba.get("pasos", []):
        if isinstance(p, dict):
            texto = str(p.get("texto", ""))
            manos = p.get("manos")
            if manos == "direccion":
                direccion.append(texto)
            elif manos == "persona":
                persona.append(texto)
            else:
                persona.append(texto)
        else:
            persona.append(str(p))
    return {"direccion": direccion, "persona": persona}


def _lanzar_pasos_direccion(prueba_id: str, pasos: list[str]) -> list[str]:
    """Intenta lanzar los pasos que la dirección puede hacer sin manos.

    Hoy el único con mecanismo real es la orden `prueba-control` (lanzada por `lanzar`/`correr`).
    El resto (mensaje de malla, envío de archivo de `~/.starseed/pruebas-malla/`, llamada del banco)
    no tiene lanzador en el conductor: se devuelven como pendientes.
    """
    pendientes: list[str] = []
    for paso in pasos:
        if "prueba-control" in paso.lower():
            continue  # lo lanza `lanzar`/`correr`, que escribe en el buzón del banco
        pendientes.append(paso)
    return pendientes


def formatear_informe_por_par(filas: list[dict[str, Any]], ronda: int | None = None) -> str:
    """Genera tabla Markdown agrupada por par de aparatos y antena."""
    from collections import defaultdict

    cuenta: dict[tuple[str, str], dict[str, int]] = defaultdict(
        lambda: {"ok": 0, "parcial": 0, "fallo": 0, "sin-dato": 0, "pendiente": 0}
    )
    for f in filas:
        par = str(f.get("par") or "?")
        antena = str(f.get("antena") or "?")
        res = str(f.get("resultado") or "pendiente").replace(" ", "-")
        c = cuenta[(par, antena)]
        c[res if res in c else "pendiente"] += 1

    lineas = ["", "### Por par y antena", "", "| Par | Antena | ok | parcial | fallo | sin dato | pendiente |", "|-----|--------|----|---------|-------|----------|-----------|"]
    for (par, antena), c in sorted(cuenta.items()):
        lineas.append(f"| {par} | {antena} | {c['ok']} | {c['parcial']} | {c['fallo']} | {c['sin-dato']} | {c['pendiente']} |")
    return "\n".join(lineas)


def estado_aparato(res: dict[str, Any], n_lineas: int) -> str:
    """Sin líneas es «sin-dato» (no se pudo medir), nunca «fallo»."""
    if n_lineas <= 0:
        return "sin-dato"
    if res["ok"]:
        return "ok"
    if res["no_debe_violados"] or res["debe_cumplidos"] == 0:
        return "fallo"
    return "parcial"


def estado_global(estados: dict[str, str]) -> str:
    valores = list(estados.values())
    con_dato = [e for e in valores if e != "sin-dato"]
    if not con_dato:
        return "sin-dato"
    if all(e == "ok" for e in con_dato):
        return "ok" if len(con_dato) == len(valores) else "parcial"
    if all(e == "fallo" for e in con_dato):
        return "fallo"
    return "parcial"


def motivo_sin_dato(aparato: str, nombre: str, fuente: str | None, detalle: str | None = None, id_falta: bool = False) -> str:
    """Qué faltó para poder medir un aparato sin líneas."""
    partes: list[str] = []
    if id_falta:
        partes.append(f"falta el id de la neurona de {nombre} en aparatos-1128.json")
    if aparato == "mac":
        partes.append("el registro de la Mac no tiene líneas en la ventana (¿está abierta la app de la Mac?)")
    elif aparato == "maggabox":
        partes.append("no hay líneas de la Maggabox en la ventana (por SSH ni por espejo): enciéndela y comprueba el SSH al nodo")
    else:
        partes.append(
            f"sin líneas «({nombre})» en el registro de la Mac en la ventana: {nombre} debe estar encendida, "
            "con la app abierta y enlazada con la Mac para que su espejo llegue"
        )
    if detalle:
        partes.append(detalle)
    return "; ".join(partes)


# Patrones de "enlace vivo" por antena para B1 (sustituyen a 'abierto|ligado' cuando el enlace ya está abierto)
_ENLACE_VIVO_POR_ANTENA: dict[str, list[str]] = {
    "ble": [
        r"ble-enlace.*escrituras/s=\d+",
    ],
    "wifi": [
        r"control-medio cambio.*a=directo:red-local",
    ],
    "malla": [
        r"relevo.*(entregado destino=|relevo-pasa)",
    ],
}
# Patrones universales (cualquier antena)
_ENLACE_VIVO_UNIVERSAL: list[str] = [
    r"· hola ·.*neurona=",
    r"· llamada ·.*neurona=",
]


def _es_prueba_b1(criterios: dict[str, dict[str, list[str]]]) -> bool:
    """Detecta si los criterios corresponden a una prueba B1 (buscan 'abierto|ligado')."""
    for crit in criterios.values():
        for pat in crit.get("debe", []):
            if r"· \(abierto\|ligado\) ·" in pat or "abierto|ligado" in pat:
                return True
    return False


def _expandir_criterios_b1(
    criterios: dict[str, dict[str, list[str]]], antena: str | None
) -> dict[str, dict[str, list[str]]]:
    """Expande criterios B1: reemplaza 'abierto|ligado' por alternativas de 'enlace vivo' según la antena.

    Si la prueba es B1 y tiene el patrón 'abierto|ligado', lo sustituye por un grupo OR que incluye:
    - El patrón original 'abierto|ligado' (por si el enlace se abre durante la prueba)
    - Patrones específicos de la antena que prueban que el enlace está vivo
    - Patrones universales (hola/llamada)
    """
    if not _es_prueba_b1(criterios) or antena is None:
        return criterios

    patrones_vivos = _ENLACE_VIVO_POR_ANTENA.get(antena, []) + _ENLACE_VIVO_UNIVERSAL
    if not patrones_vivos:
        return criterios

    # Patrón combinado: original O cualquiera de los patrones de enlace vivo
    patron_original = r"· \(abierto\|ligado\) ·"
    alternativas = [patron_original] + patrones_vivos
    patron_combinado = "(" + "|".join(alternativas) + ")"

    expandidos: dict[str, dict[str, list[str]]] = {}
    for aparato, crit in criterios.items():
        nuevo_debe = []
        for pat in crit.get("debe", []):
            if patron_original in pat or "abierto|ligado" in pat:
                nuevo_debe.append(patron_combinado)
            else:
                nuevo_debe.append(pat)
        expandidos[aparato] = {
            "debe": nuevo_debe,
            "no_debe": list(crit.get("no_debe", [])),
        }
        if "debe_nativo" in crit:
            expandidos[aparato]["debe_nativo"] = list(crit.get("debe_nativo", []))
    return expandidos


# Traducción de motivos de fallo técnicos a mensajes accionables por aparato
_MOTIVOS_TRADUCIDOS: dict[str, str] = {
    "espera-permiso": "enciende Control entre mis neuronas en {aparato}",
    "sin-aparato": "{aparato} no tiene vinculada a {otro}",
    "sin-cuenta": "{aparato} no tiene la sesión iniciada",
    "pausa-local": "{aparato} tiene el control en pausa",
}


def _traducir_motivo(motivo: str, aparato: str, otro: str | None = None, nombres: dict[str, str] | None = None) -> str:
    """Traduce un motivo técnico a un mensaje accionable con nombres de aparatos."""
    nombres = nombres or {}
    nombre_aparato = nombres.get(aparato, aparato)
    nombre_otro = nombres.get(otro, otro) if otro else "otro aparato"
    plantilla = _MOTIVOS_TRADUCIDOS.get(motivo)
    if plantilla is None:
        return motivo
    return plantilla.format(aparato=nombre_aparato, otro=nombre_otro)


def evaluar_prueba(
    criterios: dict[str, dict[str, list[str]]],
    lineas_por_aparato: dict[str, list[str]],
    fuentes: dict[str, str] | None = None,
    motivos: dict[str, str] | None = None,
    nombres: dict[str, str] | None = None,
    sin_id: list[str] | None = None,
    antena: str | None = None,
) -> dict[str, Any]:
    """Aplica los criterios por aparato. Devuelve {global, aparatos:{a:{estado,lineas,...}}, faltas}."""
    # Expandir criterios B1 con patrones de "enlace vivo" si corresponde
    criterios = _expandir_criterios_b1(criterios, antena)
    fuentes, motivos, nombres, sin_id = fuentes or {}, motivos or {}, nombres or {}, sin_id or []
    aparatos: dict[str, dict[str, Any]] = {}
    faltas: list[str] = []
    for aparato, crit in criterios.items():
        lineas = lineas_por_aparato.get(aparato, [])
        # `debe_nativo`: patrones que solo existen en el control-neuronas.log del propio aparato (fuente local o
        # ssh). Con otra fuente (espejo) no se pueden medir: no cuentan ni como cumplidos ni como fallo.
        nativo = list(crit.get("debe_nativo", []))
        medible = fuentes.get(aparato) in FUENTES_NATIVAS
        efectivo = {"debe": list(crit.get("debe", [])) + (nativo if medible else []), "no_debe": list(crit.get("no_debe", []))}
        no_medido = [] if medible else nativo
        res = evaluar_patrones(lineas, efectivo)
        estado = estado_aparato(res, len(lineas))
        solo_nativo = bool(lineas) and not efectivo["debe"] and bool(no_medido)
        if solo_nativo:
            estado = "sin-dato"
        info: dict[str, Any] = {
            "estado": estado,
            "lineas": len(lineas),
            "fuente": fuentes.get(aparato),
            "debe": f"{res['debe_cumplidos']}/{res['debe_cumplidos'] + len(res['debe_faltantes'])}",
            "no_debe": f"{res['no_debe_cumplidos']}/{res['no_debe_cumplidos'] + len(res['no_debe_violados'])}",
            "faltan": res["debe_faltantes"],
            "violados": res["no_debe_violados"],
        }
        if no_medido:
            info["no_medido"] = no_medido
        if estado == "sin-dato" and solo_nativo:
            info["motivo"] = (
                f"sus criterios necesitan el control-neuronas.log de {nombres.get(aparato, aparato)} (fuente local o ssh) "
                f"y la fuente de este aparato es «{fuentes.get(aparato) or 'sin-acceso'}»"
            )
            faltas.append(f"{aparato}: {info['motivo']}")
        elif estado == "sin-dato":
            info["motivo"] = motivo_sin_dato(
                aparato, nombres.get(aparato, aparato), fuentes.get(aparato), motivos.get(aparato), aparato in sin_id
            )
            faltas.append(f"{aparato}: {info['motivo']}")
        aparatos[aparato] = info
    return {"global": estado_global({a: i["estado"] for a, i in aparatos.items()}), "aparatos": aparatos, "faltas": faltas}


def marcar_sin_ejecutar(ev: dict[str, Any], ordenes: list[str]) -> dict[str, Any]:
    """La orden automática no se ejecutó (la app no la recogió): nada se probó, así que todo es «sin dato»."""
    motivo = (f"sin-dato: la app no recogió la orden {', '.join(ordenes)} "
              "(¿app abierta, con una versión que atienda prueba-control?)")
    for info in ev["aparatos"].values():
        info["estado"], info["motivo"] = "sin-dato", motivo
    ev["global"] = "sin-dato"
    ev["faltas"] = [motivo] + [f for f in ev["faltas"] if motivo not in f]
    return ev


def _icono(estado: str) -> str:
    return {"ok": "✅", "parcial": "⚠️", "fallo": "❌", "sin-dato": "➖"}.get(estado, "❓")


def formatear_tabla_pares(filas: list[dict[str, Any]]) -> str:
    """Tabla por par/dirección y antena con el recuento de ok, parcial, fallo, sin dato y pendientes."""
    cuenta: dict[tuple[str, str], dict[str, int]] = {}
    for f in filas:
        clave = (str(f.get("par") or "?"), str(f.get("antena") or "?"))
        c = cuenta.setdefault(clave, {"ok": 0, "parcial": 0, "fallo": 0, "sin-dato": 0, "pendiente": 0})
        r = str(f.get("resultado") or "pendiente").replace(" ", "-")
        c[r if r in c else "pendiente"] += 1
    lineas = ["", "### Por par y antena", "", "| Par | Antena | ok | parcial | fallo | sin dato | pendiente |", "|-----|--------|----|---------|-------|----------|-----------|"]
    for (par, antena), c in sorted(cuenta.items()):
        lineas.append(f"| {par} | {antena} | {c['ok']} | {c['parcial']} | {c['fallo']} | {c['sin-dato']} | {c['pendiente']} |")
    return "\n".join(lineas)


def formatear_tabla_detallada(filas: list[dict[str, Any]]) -> str:
    """Tabla detallada (aparato × aparato × medio) con estado por aparato y qué falta.

    Cada fila es una prueba (par + antena). Columnas: par, antena, estado por aparato, qué falta.
    """
    if not filas:
        return "\n### Detalle por aparato y antena\n\nSin pruebas en esta ronda."

    # Recopilar todos los aparatos que aparecen
    todos_aparatos = set()
    for f in filas:
        todos_aparatos.update(f.get("aparatos", []))
    aparatos_ordenados = sorted(todos_aparatos, key=lambda a: APARATOS.index(a) if a in APARATOS else 99)

    # Encabezado
    headers = ["Par", "Antena"] + [a.capitalize() for a in aparatos_ordenados] + ["Qué falta"]
    lineas = ["", "### Detalle por aparato y antena", "", "| " + " | ".join(headers) + " |", "|" + "|".join(["---"] * len(headers)) + "|"]

    for f in filas:
        par = f.get("par", "?")
        antena = f.get("antena", "?")
        # El resultado global de la prueba no basta; necesitamos estado por aparato.
        # Como `filas` solo trae resultado global, usamos "?" para aparatos no en el par.
        celdas = [par, antena]
        faltas: list[str] = []
        for a in aparatos_ordenados:
            if a in f.get("aparatos", []):
                # Aparato participante: estado desconocido a este nivel (solo global)
                # En la práctica, esta función se llamaría con datos de evaluación por aparato.
                # Aquí mostramos el resultado global como aproximación.
                celdas.append(f.get("resultado", "?"))
            else:
                celdas.append("—")
        # Qué falta: si hay nota, úsala; si no, vacío
        nota = f.get("nota")
        if nota:
            faltas.append(nota)
        celdas.append("; ".join(faltas) if faltas else "—")
        lineas.append("| " + " | ".join(celdas) + " |")
    return "\n".join(lineas)


def pasos_persona(prueba: dict[str, Any]) -> list[str]:
    """Pasos que solo puede hacer la persona. Una batería sin `manos` (la 1118) los tiene todos."""
    manos = prueba.get("manos")
    if isinstance(manos, dict):
        return [str(x) for x in manos.get("persona", [])]
    return [str(x) for x in prueba.get("pasos", [])]


def ordenes_direccion(prueba: dict[str, Any]) -> list[dict[str, Any]]:
    manos = prueba.get("manos")
    return [o for o in (manos.get("direccion", []) if isinstance(manos, dict) else []) if isinstance(o, dict)]


# ──────────────────────────────────────────────────────────────────────────────
# Utilidades de E/S (no puras, para los subcomandos reales)
# ──────────────────────────────────────────────────────────────────────────────

_EVIDENCIAS_CONTADOR: dict[str, int] = {}


def _leer_archivo_log(ruta: Path) -> list[str]:
    if not ruta.exists():
        return []
    try:
        return ruta.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []


def _comando_ssh(comando: str) -> list[str]:
    """Orden ssh documentada (BatchMode, clave propia, known_hosts propio) para la Maggabox."""
    return [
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
        "AddressFamily=inet",
        "-o",
        f"UserKnownHostsFile={Path.home() / '.ssh/known_hosts_starseed_nodo'}",
        MAGGABOX_HOST,
        comando,
    ]


def _ejecutar_ssh(comando: str) -> list[str]:
    """Ejecuta comando por SSH en Maggabox. Devuelve líneas de stdout (o un marcador SSH_*)."""
    try:
        res = EJECUTOR_SSH(_comando_ssh(comando), capture_output=True, text=True, timeout=25)
        if res.returncode != 0:
            return [f"SSH_ERROR: rc={res.returncode} {(res.stderr or '').strip()[:200]}"]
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
    """Recoge enlaces.log (+ su rotado .1) y control-neuronas.log de la Maggabox por SSH.

    La ruta se deja SIN expandir: la expande el shell remoto (/home/…), no la Mac.
    Un fallo de SSH se conserva como marcador (SSH_*) para que `recoger` lo cuente como sin-acceso.
    """
    out: dict[str, list[str]] = {}
    for nombre, archivos in MAGGABOX_ARCHIVOS:
        partes = "; ".join(f"cat {MAGGABOX_RUTA_LOGS}/{a} 2>/dev/null" for a in archivos)
        lineas = _ejecutar_ssh("{ " + partes + "; true; }")
        if lineas and lineas[0].startswith(_ERRORES_FUENTE):
            out[nombre] = lineas
        else:
            out[nombre] = recortar_ventana(lineas, inicio, fin)
    return out


def _recoger_logs_tableta(inicio: datetime, fin: datetime) -> dict[str, list[str]]:
    """Recoge logcat de la tableta filtrado por paquete."""
    lineas = _ejecutar_adb()
    if lineas and lineas[0].startswith("SIN_ACCESO"):
        return {"logcat.txt": lineas}
    return {"logcat.txt": recortar_ventana(lineas, inicio, fin)}


def _guardar_evidencias(prueba_id: str, inicio: datetime, logs: dict[str, dict[str, list[str]]]) -> Path:
    """Guarda evidencias en pruebas/evidencias/<id>-<fecha>-<unico>/.

    Cada ejecución tiene su propia carpeta aunque caigan en el mismo segundo:
    se usa microsegundos + contador por id de prueba para garantizar unicidad.
    """
    base = inicio.strftime("%Y%m%d-%H%M%S")
    micro = inicio.strftime("%f")[:3]  # milisegundos
    contador = _EVIDENCIAS_CONTADOR.get(prueba_id, 0) + 1
    _EVIDENCIAS_CONTADOR[prueba_id] = contador
    fecha_str = f"{base}-{micro}-{contador:03d}"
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
        # PRU1128B: los ids de la batería 1128 no están en la tabla de equivalencias: valen por sí mismos
        canon = RPL.id_canonico(str(o.get("id") or ""), EQUIVALENCIAS_JSON) or str(o.get("id") or "").strip()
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
        auto = "  ·  lanza la dirección" if isinstance(p.get("manos"), dict) and p["manos"].get("direccion") else ""
        print(f"{p['id']}  [{ronda}]  {p['titulo']}  ·  {aparatos}  ·  {antena}{auto}")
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


_IDS_USADOS: set[str] = set()


def _ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


def _id_orden(prueba_id: str, i: int = 0) -> str:
    """Id único por ejecución: `<prueba>-<HHMMSS>` (+ número si es la 2.ª orden de la prueba).

    El actor de la app guarda en memoria `prueba:<id>` y no repite una orden con un id ya visto: con un id fijo,
    una segunda ronda o un reintento no se ejecutaba nunca. Dos ids en el mismo segundo avanzan un segundo.
    """
    ahora = _ahora_utc()
    while True:
        candidato = f"{prueba_id}-{ahora:%H%M%S}" + (str(i + 1) if i else "")
        if candidato not in _IDS_USADOS:
            _IDS_USADOS.add(candidato)
            return candidato
        ahora += timedelta(seconds=1)


def _lanzar_automaticos(
    prueba: dict[str, Any], cfg: dict[str, dict[str, Any]], duracion: int | None = None, espera_s: float | None = None,
    esperar_buzon: bool = True, tope_buzon_s: float = TOPE_BUZON_S,
) -> list[dict[str, Any]]:
    """PRU1128B: lanza SIN manos las órdenes `prueba-control` de la prueba (el buzón es único: una cada vez).

    BAT1129S: si `esperar_buzon`, antes de cada orden espera a que la app recoja la anterior; si no se
    libera dentro del tope, lo dice en palabras llanas y NO lanza. No espera el resultado.
    Cada elemento: {estado: lanzada|omitida, orden_id, resultado (ruta), motivo}.
    """
    salida: list[dict[str, Any]] = []
    for i, o in enumerate(ordenes_direccion(prueba)):
        if o.get("tipo") != ORDEN_PRUEBA_CONTROL:
            salida.append({"estado": "omitida", "motivo": f"orden desconocida: {o.get('tipo')}"})
            continue
        faltan = ids_faltantes([str(o.get("origen")), str(o.get("destino"))], cfg)
        if faltan:
            nombres = ", ".join(str(cfg.get(a, {}).get("nombre", a)) for a in faltan)
            salida.append({"estado": "omitida", "motivo": f"falta el id de la neurona de {nombres} en aparatos-1128.json"})
            continue
        orden_id = _id_orden(str(prueba["id"]), i)
        dur = int(duracion if duracion is not None else o.get("duracion", 15_000))
        fuente = str(o.get("fuente", "auto"))
        origen = str(cfg[o["origen"]]["neurona"]).lower()
        destino = str(cfg[o["destino"]]["neurona"]).lower()
        if not (_RE_NOMBRE.match(orden_id) and MIN_DURACION_MS <= dur <= MAX_DURACION_MS and fuente in FUENTES_VALIDAS):
            salida.append({"estado": "omitida", "motivo": "orden no válida (id, duración o fuente)"})
            continue
        if esperar_buzon and not _esperar_buzon_libre(tope_buzon_s):
            ocupada = _orden_en_buzon() or "la anterior"
            salida.append({"estado": "omitida", "motivo": (
                f"el buzón sigue ocupado por la orden {ocupada} tras {tope_buzon_s:.0f} s: no se lanza "
                "(la app no ha recogido la orden anterior)")})
            continue
        caduca = int((espera_s + MARGEN_CADUCIDAD_S) * 1000) if espera_s is not None else None
        resultado = _escribir_orden(orden_id, origen, destino, dur, fuente, anotar_inicio=False, caduca_ms=caduca)
        salida.append({"estado": "lanzada", "orden_id": orden_id, "resultado": resultado, "duracion_ms": dur,
                       "destino": destino, "dur_s": dur / 1000.0,
                       "texto": f"{o.get('origen')}→{o.get('destino')}"})
    return salida


def _empezar(
    prueba: dict[str, Any], lanzar: bool = True, duracion: int | None = None, espera_s: float | None = None,
    esperar_buzon: bool = False, tope_buzon_s: float = TOPE_BUZON_S,
) -> list[dict[str, Any]]:
    """Anota el inicio, lanza lo automático y publica SOLO los pasos de la persona."""
    cfg = cargar_aparatos()
    inicio_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    REGISTRO_JSONL.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_inicio(prueba["id"], inicio_iso) + "\n")
    lanzadas = (
        _lanzar_automaticos(prueba, cfg, duracion, espera_s, esperar_buzon, tope_buzon_s) if lanzar else []
    )
    persona = pasos_persona(prueba)
    pasos = "\n".join(f"  {i+1}. {p}" for i, p in enumerate(persona)) or "  (ninguno: lo hace todo la dirección)"
    auto = "\n".join(
        f"  · {l.get('texto', '')} {l['orden_id']}: lanzada sin manos" if l["estado"] == "lanzada" else f"  · NO lanzada: {l['motivo']}"
        for l in lanzadas
    )
    aviso = aviso_ids_faltantes(list(prueba.get("aparatos", [])))
    msg = (
        f"🧪 **Prueba iniciada**: `{prueba['id']}` — {prueba.get('titulo', '')}\n"
        f"Inicio: {inicio_iso}\n"
        f"Aparatos: {', '.join(prueba.get('aparatos', []))}\n"
        f"Antena: {prueba.get('antena', '?')}\n"
        f"Pasos de la persona:\n{pasos}"
        + (f"\nLo lanza la dirección:\n{auto}" if auto else "")
        + (f"\n{aviso}" if aviso else "")
    )
    _publicar_chat_director(msg, "aviso")
    print(f"Iniciada {prueba['id']} a las {inicio_iso}")
    for l in lanzadas:
        print(f"  automático: {l['orden_id']} lanzada" if l["estado"] == "lanzada" else f"  automático NO lanzado: {l['motivo']}")
    if aviso:
        print(aviso)
    return lanzadas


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
    _empezar(prueba, lanzar=not getattr(args, "sin_lanzar", False))
    return 0


def _sin_marcas(lineas: list[str]) -> list[str]:
    return [x for x in lineas if not x.startswith(_ERRORES_FUENTE)]


def _recoger_aparatos(
    inicio: datetime, fin: datetime, aparatos: list[str] | None = None
) -> tuple[dict[str, dict[str, list[str]]], dict[str, str], dict[str, str]]:
    """Por aparato: espejo-<aparato>.log; la Mac, su registro; la Maggabox, SSH; cualquier neurona sin
    acceso directo (tableta, teléfono), su espejo en el enlaces.log de la Mac separado por el nombre entre
    paréntesis (PRU1128B). Devuelve (logs, fuente real de cada aparato, motivo de los que quedan sin dato)."""
    cfg = cargar_aparatos()
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    claves = [a for a in APARATOS if aparatos is None or a in aparatos]
    en_mac = separar_espejo(recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), inicio, fin), nombres)
    logs: dict[str, dict[str, list[str]]] = {}
    fuentes: dict[str, str] = {}
    motivos: dict[str, str] = {}
    desde, hasta = inicio.isoformat(), fin.isoformat()
    for aparato in claves:
        texto = "\n".join(_leer_archivo_log(DATOS_APP / f"espejo-{aparato}.log"))
        espejo = RPL.lineas_espejo(texto, desde, hasta)
        if espejo:
            logs[aparato], fuentes[aparato] = {"espejo.log": espejo}, "espejo"
            continue
        if aparato == "mac":
            ctl = recortar_ventana(_leer_archivo_log(MAC_LOGS / "control-neuronas.log"), inicio, fin)
            logs[aparato] = {"enlaces.log": en_mac["mac"], "control-neuronas.log": ctl}
            fuentes[aparato] = "local"
            continue
        directo: dict[str, list[str]] = {}
        fuente_directa: str | None = None
        error: str | None = None
        if aparato == "maggabox":
            crudo = _recoger_logs_maggabox(inicio, fin)
            marcas = [x for v in crudo.values() for x in v if x.startswith(_ERRORES_FUENTE)]
            directo = {n: _sin_marcas(v) for n, v in crudo.items()}
            if marcas:
                error = marcas[0]
            else:
                fuente_directa = "ssh"  # se llegó al nodo: sin líneas en la ventana no es falta de acceso
        if any(directo.values()):
            logs[aparato], fuentes[aparato] = directo, "ssh"
            continue
        if en_mac.get(aparato):
            logs[aparato], fuentes[aparato] = {"enlaces.log": en_mac[aparato]}, "espejo-mac"
            continue
        if aparato == "tableta":
            crudo = _recoger_logs_tableta(inicio, fin)
            reales = {n: _sin_marcas(v) for n, v in crudo.items()}
            if any(reales.values()):
                logs[aparato], fuentes[aparato] = reales, "adb"
                continue
            marcas = [x for v in crudo.values() for x in v if x.startswith(_ERRORES_FUENTE)]
            error = error or (marcas[0] if marcas else None)
        logs[aparato] = directo
        fuentes[aparato] = fuente_directa or "sin-acceso"
        motivos[aparato] = motivo_sin_dato(aparato, nombres[aparato], fuentes[aparato], error, bool(ids_faltantes([aparato], cfg)))
    return logs, fuentes, motivos


def _aparatos_de(prueba_id: str) -> list[str] | None:
    """Aparatos de la prueba según la batería (None: todos, p. ej. una prueba lanzada que no está en ella)."""
    try:
        prueba = next((p for p in cargar_bateria().get("pruebas", []) if p.get("id") == prueba_id), None)
    except (FileNotFoundError, ValueError):
        return None
    return list(prueba["aparatos"]) if prueba and prueba.get("aparatos") else None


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

    logs, fuentes, motivos = _recoger_aparatos(inicio, fin, _aparatos_de(args.id))
    dir_ev = _guardar_evidencias(args.id, inicio, logs)
    resumen: dict[str, Any] = {
        "id": args.id,
        "ventana": {"inicio": inicio.isoformat(), "fin": fin.isoformat()},
        "aparatos": {a: {"lineas": sum(len(v) for v in logs[a].values()), "fuente": fuentes[a]} for a in logs},
    }
    if motivos:
        resumen["motivos"] = motivos
    for a in logs:
        print(f"  {a}: {resumen['aparatos'][a]['lineas']} líneas · fuente {fuentes[a]}" + (f" · {motivos[a]}" if a in motivos else ""))
    (dir_ev / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Evidencias guardadas en {dir_ev}")

    if getattr(args, "captura", False):
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import captura_aparatos

        for aparato in APARATOS:
            captura_aparatos.capturar(aparato, "foto", 0, args.id)
    return 0


def _tiene_inicio(prueba_id: str) -> bool:
    if not REGISTRO_JSONL.exists():
        return False
    for linea in REGISTRO_JSONL.read_text(encoding="utf-8").splitlines():
        try:
            obj = json.loads(linea)
        except ValueError:
            continue
        if isinstance(obj, dict) and obj.get("tipo") == "inicio" and obj.get("id") == prueba_id:
            return True
    return False


def _anotar_inicio_si_falta(prueba_id: str) -> None:
    if _tiene_inicio(prueba_id):
        return
    REGISTRO_JSONL.parent.mkdir(parents=True, exist_ok=True)
    inicio_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_inicio(prueba_id, inicio_iso) + "\n")


def _evaluar_prueba_control(prueba_id: str, dir_ev: Path) -> int:
    """Una prueba lanzada con `lanzar` no está en la batería: basta la línea `prueba-control fin … ok=true` en algún aparato."""
    patron = rf"prueba-control fin id={re.escape(prueba_id)} ok=true"
    encontrada: list[str] = []
    total = 0
    for arch in sorted(dir_ev.glob("*_*")):
        rx = re.compile(patron, re.IGNORECASE)
        lineas = _leer_archivo_log(arch)
        total += len(lineas)
        encontrada.extend(ln for ln in lineas if rx.search(ln))
    estado = "ok" if encontrada else ("fallo" if total else "sin dato")
    print(f"Resultado global: {estado}")
    for ln in encontrada[:5]:
        print(f"  evidencia: {ln}")
    if not encontrada:
        print(f"  FALTA: {patron}" if total else "  sin líneas en ningún aparato: no se pudo medir")
    return 0


def _dir_evidencias(prueba_id: str) -> Path | None:
    dirs = sorted(EVIDENCIAS_DIR.glob(f"{prueba_id}-*"), reverse=True)
    return dirs[0] if dirs else None


def evaluar_directorio(prueba: dict[str, Any], dir_ev: Path) -> dict[str, Any]:
    """Evalúa los criterios de la prueba contra las evidencias recogidas (sin dato ≠ fallo)."""
    try:
        resumen = json.loads((dir_ev / "resumen.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        resumen = {}
    fuentes = {a: v.get("fuente") for a, v in (resumen.get("aparatos") or {}).items() if isinstance(v, dict)}
    cfg = cargar_aparatos()
    criterios = prueba.get("criterios", {})
    prueba_id = prueba.get("id", "")
    lineas: dict[str, list[str]] = {}
    for aparato in criterios:
        acum: list[str] = []
        for arch in sorted(dir_ev.glob(f"{aparato}_*")):
            acum.extend(_leer_archivo_log(arch))
        # Filtrar cierres de prueba-control de otras pruebas (ventanas mezcladas)
        lineas[aparato] = _filtrar_cierres_prueba_control(acum, prueba_id)
    ev = evaluar_prueba(
        criterios, lineas, fuentes, dict(resumen.get("motivos") or {}),
        {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}, ids_faltantes(list(criterios), cfg),
        antena=prueba.get("antena"),
    )
    (dir_ev / "evaluacion.json").write_text(json.dumps(ev, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return ev


def _imprimir_evaluacion(ev: dict[str, Any], nombres: dict[str, str] | None = None) -> None:
    g = ev["global"]
    print(f"Resultado global: {'sin dato' if g == 'sin-dato' else g}")
    nombres = nombres or {a: a for a in APARATOS}
    # Recopilar violaciones por aparato para mostrar resumen traducido
    violaciones_por_aparato: dict[str, list[str]] = {}
    for aparato, r in ev["aparatos"].items():
        fuente = f" · fuente {r['fuente']}" if r.get("fuente") else ""
        if r["estado"] == "sin-dato":
            print(f"  {aparato}: ➖ sin dato (0 líneas){fuente}")
            print(f"    NO SE PUDO MEDIR: {r['motivo']}")
            continue
        print(f"  {aparato}: {_icono(r['estado'])} {r['estado']}  debe={r['debe']}  no_debe={r['no_debe']}  líneas={r['lineas']}{fuente}")
        for pat in r["faltan"]:
            print(f"    FALTA: {pat}")
        for pat in r["violados"]:
            print(f"    VIOLADO: {pat}")
            # Traducir y agrupar para resumen final
            traducido = _traducir_motivo(pat, aparato, nombres=nombres)
            if traducido != pat:
                violaciones_por_aparato.setdefault(aparato, []).append(traducido)
        for pat in r.get("no_medido", []):
            print(f"    NO MEDIDO (necesita control-neuronas.log, fuente {r.get('fuente') or 'sin-acceso'}): {pat}")
    # Resumen de motivos traducidos agrupados por aparato
    if violaciones_por_aparato:
        print("\n  Qué hacer:")
        for aparato, motivos in violaciones_por_aparato.items():
            nombre = nombres.get(aparato, aparato)
            for m in motivos:
                print(f"    {nombre}: {m}")


def cmd_evaluar(args: argparse.Namespace) -> int:
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == args.id), None)
    lanzada = prueba is None and _tiene_inicio(args.id)
    if not prueba and not lanzada:
        print(f"Prueba {args.id} no encontrada.")
        return 1
    dir_ev = _dir_evidencias(args.id)
    if dir_ev is None:
        print(f"No hay evidencias para {args.id}. Usa 'recoger' primero.")
        return 1
    if lanzada:
        return _evaluar_prueba_control(args.id, dir_ev)
    assert prueba is not None
    cfg = cargar_aparatos()
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    _imprimir_evaluacion(evaluar_directorio(prueba, dir_ev), nombres)
    return 0


def _escribir_orden(
    prueba_id: str, origen: str, destino: str, duracion: int, fuente: str, anotar_inicio: bool = True,
    caduca_ms: int | None = None,
) -> Path:
    """Deja la orden `prueba-control` en el buzón del banco (atómico). Devuelve la ruta del .resultado.json."""
    BANCO_DIR.mkdir(parents=True, exist_ok=True)
    if anotar_inicio:
        _anotar_inicio_si_falta(prueba_id)  # PRU1128A: así `recoger` y `evaluar` encuentran la ventana
    resultado = BANCO_DIR / f"{prueba_id}.resultado.json"
    resultado.unlink(missing_ok=True)
    orden = {
        "v": 1, "tipo": ORDEN_PRUEBA_CONTROL, "id": prueba_id, "origen": origen, "destino": destino,
        "duracion_ms": duracion, "fuente": fuente,
        "caduca_ms": int(time.time() * 1000) + (CADUCA_ORDEN_MS if caduca_ms is None else int(caduca_ms)),
    }
    tmp = BANCO_DIR / f"orden.json.tmp-{os.getpid()}"
    tmp.write_text(json.dumps(orden), encoding="utf-8")
    os.replace(tmp, BANCO_DIR / "orden.json")
    _LANZADA_EN[prueba_id] = _ahora_epoch()
    return resultado


def _buzon_libre() -> bool:
    """El buzón del banco está libre cuando la app ya recogió la orden anterior."""
    return not (BANCO_DIR / "orden.json").exists()


def _orden_en_buzon() -> str | None:
    try:
        datos = json.loads((BANCO_DIR / "orden.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return str(datos.get("id")) if isinstance(datos, dict) and datos.get("id") else None


def _esperar_buzon_libre(tope_s: float) -> bool:
    """Espera a que la app recoja la orden anterior, con un tope claro; si no, no se lanza nada."""
    fin = time.monotonic() + max(0.0, tope_s)
    while True:
        if _buzon_libre():
            return True
        resto = fin - time.monotonic()
        if resto <= 0:
            return False
        time.sleep(min(0.5, max(0.05, resto)))


def _retirar_orden(orden_id: str) -> bool:
    """Borra el buzón solo si la orden que contiene es ESTA (leer, comparar, borrar): así una orden que la app no
    contestó no se ejecuta minutos después, con la prueba ya cerrada, ni pisa en silencio a la siguiente."""
    ruta = BANCO_DIR / "orden.json"
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(datos, dict) or datos.get("id") != orden_id:
        return False
    try:
        ruta.unlink()
    except OSError:
        return False
    return True


def _lineas_cierre(inicio: datetime) -> list[str]:
    """Líneas del registro de la Mac (propio y espejo) y de su control-neuronas.log desde el inicio."""
    return (
        recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), inicio, None)
        + recortar_ventana(_leer_archivo_log(MAC_LOGS / "control-neuronas.log"), inicio, None)
    )


def _veredictos(inicio: datetime, ordenes: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    lineas = _lineas_cierre(inicio)
    out: dict[str, dict[str, Any]] = {}
    for o in ordenes:
        v = veredicto_para_orden(lineas, str(o["orden_id"]), o.get("destino"), o.get("dur_s"))
        if v:
            out[str(o["orden_id"])] = v
    return out


def _hay_cierre(
    inicio: datetime, orden_id: str | None = None, destino: str | None = None, dur_s: float | None = None
) -> bool:
    """¿Ya está el cierre FINAL de esta orden (o, sin id, cualquier `prueba-fin`) desde `inicio`?"""
    lineas = _lineas_cierre(inicio)
    if orden_id is None:
        return any(_RE_CIERRE.search(ln) for ln in lineas)
    return veredicto_para_orden(lineas, orden_id, destino, dur_s) is not None


def _esperar_cierre(
    inicio: datetime, limite_s: float, ordenes: list[dict[str, Any]] | None = None
) -> Any:
    """Relee el registro hasta tener el veredicto final de cada orden (o vencer el límite)."""
    fin = time.monotonic() + max(0.0, limite_s)
    while True:
        if ordenes is None:
            if _hay_cierre(inicio):
                return True
        else:
            vistos = _veredictos(inicio, ordenes)
            if len(vistos) >= len(ordenes):
                return vistos
        resto = fin - time.monotonic()
        if resto <= 0:
            return False if ordenes is None else _veredictos(inicio, ordenes)
        time.sleep(min(2.0, max(0.05, resto)))


def _esperar_resultado(
    resultado: Path, espera_s: float, orden_id: str | None = None, no_antes_de: float | None = None
) -> dict[str, Any] | None:
    """Espera el .resultado.json de ESTA orden; nunca acepta uno escrito antes de lanzarla."""
    limite = time.monotonic() + espera_s
    while True:
        if resultado.exists():
            try:
                mtime = resultado.stat().st_mtime
                datos = json.loads(resultado.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                datos, mtime = None, None
            if _resultado_es_propio(datos, orden_id, no_antes_de, mtime):
                return datos
        if time.monotonic() >= limite:
            return None
        time.sleep(min(0.5, max(espera_s, 0.1) / 10))


def cmd_lanzar(args: argparse.Namespace) -> int:
    """BAP1127Z: escribe la orden `prueba-control` en el buzón del banco y espera el .resultado.json."""
    if not _RE_NOMBRE.match(args.id or "") or not _RE_NOMBRE.match(args.origen or ""):
        print("id u origen no válidos (sin espacios ni «/», ≤ 64).")
        return 1
    args.destino = (args.destino or "").strip().lower()
    if not (_RE_HUELLA.match(args.destino) or _RE_UUID.match(args.destino)):
        print("destino no válido: se espera el id de la neurona (UUID) o la huella de 64 hex.")
        return 1
    if not MIN_DURACION_MS <= args.duracion <= MAX_DURACION_MS:
        print(f"duración fuera de rango ({MIN_DURACION_MS}–{MAX_DURACION_MS} ms).")
        return 1
    if args.fuente not in FUENTES_VALIDAS:
        print(f"fuente no válida: {', '.join(FUENTES_VALIDAS)}.")
        return 1
    resultado = _escribir_orden(
        args.id, args.origen, args.destino, args.duracion, args.fuente,
        caduca_ms=int((ESPERA_RESULTADO_S + MARGEN_CADUCIDAD_S) * 1000),
    )
    datos = _esperar_resultado(resultado, ESPERA_RESULTADO_S, orden_id=args.id, no_antes_de=_LANZADA_EN.get(args.id))
    if datos is None:
        retirada = _retirar_orden(args.id)
        print("sin respuesta de la app de dirección · sin-dato: la app no recogió la orden"
              + (" (orden retirada del buzón)" if retirada else ""))
        return 2
    print(f"{'ok' if datos.get('ok') else 'fallo'}: {datos.get('motivo', '')}")
    return 0 if datos.get("ok") else 1

_SEVERIDAD = {"ok": 0, "sin-dato": 1, "parcial": 2, "fallo": 3}


def _peor_estado(a: str, b: str) -> str:
    return a if _SEVERIDAD.get(a, 1) >= _SEVERIDAD.get(b, 1) else b


def aplicar_veredictos_control(
    ev: dict[str, Any], ordenes: list[dict[str, Any]], veredictos: dict[str, dict[str, Any]]
) -> dict[str, Any]:
    """El veredicto final lo manda la línea «prueba-fin» del aparato que controla; aceptar no es aprobar."""
    presentes: list[str] = []
    faltan: list[str] = []
    for o in ordenes:
        v = veredictos.get(str(o["orden_id"]))
        if v is None:
            faltan.append(str(o["orden_id"]))
        else:
            r = str(v.get("resultado") or "").lower()
            presentes.append(r if r in _SEVERIDAD else "sin-dato")
    if not presentes:
        motivo = ("la orden se entregó, pero no llegó el veredicto final del aparato que controla "
                  "(línea «prueba-fin»): no se puede dar por buena")
        for info in ev.get("aparatos", {}).values():
            info["estado"], info["motivo"] = "sin-dato", motivo
        ev["global"] = "sin-dato"
        ev["faltas"] = [motivo] + [f for f in ev.get("faltas", []) if motivo not in f]
        return ev
    estado = "ok"
    for r in presentes:
        estado = _peor_estado(estado, r)
    if faltan and estado == "ok":
        estado = "sin-dato"
    ev["global"] = _peor_estado(str(ev.get("global") or "ok"), estado)
    for o in ordenes:
        v = veredictos.get(str(o["orden_id"]))
        if v:
            ev.setdefault("faltas", []).append(
                f"veredicto del aparato que controla · {o['orden_id']}: {v.get('resultado')} {v.get('motivo') or ''}".rstrip()
            )
    return ev


def cmd_correr(args: argparse.Namespace) -> int:
    """PRU1128B: empezar + lanzar lo automático + esperar + recoger + evaluar + cerrar, de una vez (< 90 s por defecto)."""
    t0 = time.monotonic()
    try:
        bateria = cargar_bateria()
    except FileNotFoundError as e:
        print(str(e))
        return 1
    prueba = next((p for p in bateria.get("pruebas", []) if p["id"] == args.id), None)
    if not prueba:
        print(f"Prueba {args.id} no encontrada en la batería.")
        return 1
    inicio = _ahora_utc() - timedelta(seconds=1)
    lanzadas = _empezar(prueba, lanzar=True, duracion=args.duracion, espera_s=args.espera,
                        esperar_buzon=True, tope_buzon_s=TOPE_BUZON_S)
    notas: list[str] = []
    sin_ejecutar: list[str] = []
    aceptadas: list[dict[str, Any]] = []
    dur_s = 0.0
    for l in lanzadas:
        if l["estado"] != "lanzada":
            notas.append(f"automático no lanzado: {l['motivo']}")
            continue
        datos = _esperar_resultado(l["resultado"], args.espera, orden_id=l["orden_id"],
                                   no_antes_de=_LANZADA_EN.get(l["orden_id"]))
        if datos is None:
            retirada = _retirar_orden(l["orden_id"])
            motivo = "sin-dato: la app no recogió la orden"
            print(f"  {l['orden_id']}: sin respuesta de la app de dirección · {motivo} en {args.espera:.0f} s"
                  + (" · orden retirada del buzón" if retirada else ""))
            notas.append(f"{l['orden_id']} sin respuesta (retirada): {motivo}" if retirada
                         else f"{l['orden_id']} {motivo}")
            sin_ejecutar.append(l["orden_id"])
            continue
        ok = bool(datos.get("ok"))
        print(f"  {l['orden_id']}: {'ok' if ok else 'fallo'} {datos.get('motivo', '')}")
        notas.append(f"{l['orden_id']} {'aceptada' if ok else 'rechazada'}")
        if ok:  # el .resultado.json sale al ACEPTAR la orden: la prueba dura aún `duracion`
            aceptadas.append(l)
            dur_s = max(dur_s, float(l.get("duracion_ms", 0)) / 1000.0)
    veredictos: dict[str, dict[str, Any]] = {}
    if aceptadas:
        margen = max(0.0, args.margen)
        limite = min(dur_s + margen, max(0.0, args.presupuesto - (time.monotonic() - t0) - 15.0))
        resultado_espera = _esperar_cierre(inicio, limite, aceptadas)
        veredictos = resultado_espera if isinstance(resultado_espera, dict) else {}
        for l in aceptadas:
            v = veredictos.get(l["orden_id"])
            if v:
                print(f"  {l['orden_id']}: veredicto del aparato que controla: "
                      f"{v.get('resultado')} {v.get('motivo') or ''}".rstrip())
            else:
                print(f"  {l['orden_id']}: la app aceptó la orden, pero no llegó la línea «prueba-fin» "
                      f"en {limite:.0f} s")
                notas.append(f"{l['orden_id']} sin veredicto final en {limite:.0f} s")
        if veredictos:
            time.sleep(min(3.0, args.margen))  # lo que el espejo trae junto al cierre
        if len(veredictos) >= len(aceptadas):
            print("  cierre de la prueba visto en el registro de la Mac")
        elif not veredictos:
            print(f"  sin línea «prueba-fin» en {limite:.0f} s: se recoge lo que haya "
                  "(el espejo puede ir con más retraso)")
            notas.append(f"sin prueba-fin en {limite:.0f} s")
    rc = cmd_recoger(argparse.Namespace(id=args.id, captura=False))
    if rc:
        return rc
    dir_ev = _dir_evidencias(args.id)
    if dir_ev is None:
        print("No quedaron evidencias.")
        return 1
    ev = evaluar_directorio(prueba, dir_ev)
    if sin_ejecutar:  # la orden no llegó a ejecutarse: sin dato, no fallo (no se probó nada)
        marcar_sin_ejecutar(ev, sin_ejecutar)
    if aceptadas:
        ev = aplicar_veredictos_control(ev, aceptadas, veredictos)
    if sin_ejecutar or aceptadas:
        (dir_ev / "evaluacion.json").write_text(json.dumps(ev, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    cfg = cargar_aparatos()
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    _imprimir_evaluacion(ev, nombres)
    notas.extend(ev["faltas"])
    if not getattr(args, "sin_cerrar", False):
        cmd_cerrar(argparse.Namespace(id=args.id, resultado=ev["global"], nota=" | ".join(notas)[:600]))
    return {"ok": 0, "fallo": 1}.get(ev["global"], 2)


def cmd_cerrar(args: argparse.Namespace) -> int:
    fin = datetime.now(timezone.utc)
    fin_iso = fin.strftime("%Y-%m-%dT%H:%M:%SZ")
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_fin(args.id, args.resultado, args.nota) + "\n")
    msg = f"✅ **Prueba cerrada**: `{args.id}` — resultado: **{args.resultado}**\nNota: {args.nota or '(sin nota)'}"
    _publicar_chat_director(msg, "hecho")
    print(f"Cerrada {args.id} con resultado {args.resultado}")
    return 0


def _lineas_control_locales() -> dict[str, list[str]]:
    """Registros de control ya legibles sin tocar ningún aparato: Mac, espejos y Maggabox en su espejo."""
    cfg = cargar_aparatos()
    nombres = {str(cfg.get(a, {}).get("nombre") or a): a for a in APARATOS}
    por: dict[str, list[str]] = {a: [] for a in APARATOS}
    por["mac"].extend(_leer_archivo_log(MAC_LOGS / "control-neuronas.log"))
    for ln in _leer_archivo_log(MAC_LOGS / "enlaces.log"):
        nombre = nombre_de_espejo(ln)
        por[nombres.get(nombre or "", "mac")].append(ln)
    for aparato in APARATOS:
        por[aparato].extend(_leer_archivo_log(DATOS_APP / f"espejo-{aparato}.log"))
    return por


def aceptaciones_locales() -> dict[str, set[str]]:
    return {a: ids_aceptados(v) for a, v in _lineas_control_locales().items()}


def pareja_aceptada(
    controlador: str, controlado: str, cfg: dict[str, dict[str, Any]], aceptaciones: dict[str, set[str]]
) -> bool:
    cid = str(cfg.get(controlador, {}).get("neurona") or "").lower()
    return bool(cid) and cid in aceptaciones.get(controlado, set())


def frase_pareja(
    controlador: str, controlado: str, cfg: dict[str, dict[str, Any]], aceptaciones: dict[str, set[str]]
) -> str:
    nombre_c = str(cfg.get(controlador, {}).get("nombre") or controlador)
    nombre_d = str(cfg.get(controlado, {}).get("nombre") or controlado)
    if pareja_aceptada(controlador, controlado, cfg, aceptaciones):
        return f"{nombre_c} → {nombre_d}: sí, {nombre_d} ya aceptó a {nombre_c}."
    return (f"{nombre_c} → {nombre_d}: pendiente de la persona: "
            f"acepta {nombre_c} en {nombre_d} con su código.")


def _pareja_de_control(prueba: dict[str, Any]) -> tuple[str, str] | None:
    for o in ordenes_direccion(prueba):
        if o.get("tipo") == ORDEN_PRUEBA_CONTROL and o.get("origen") and o.get("destino"):
            return str(o["origen"]), str(o["destino"])
    return None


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
    cfg = cargar_aparatos()
    aceptaciones = aceptaciones_locales()
    seccion_parejas = ["", "### Parejas: ¿ya se aceptan?", ""]
    pendientes: dict[tuple[str, str], str] = {}
    for controlador in APARATOS:
        for controlado in APARATOS:
            if controlador == controlado:
                continue
            frase = frase_pareja(controlador, controlado, cfg, aceptaciones)
            seccion_parejas.append(f"- {frase}")
            if not pareja_aceptada(controlador, controlado, cfg, aceptaciones):
                pendientes[(controlador, controlado)] = (
                    f"pendiente de la persona: acepta {cfg[controlador]['nombre']} en "
                    f"{cfg[controlado]['nombre']} con su código"
                )

    filas = []
    for p in pruebas:
        rid = p["id"]
        res_info = resultados_map.get(_canon(rid), {"resultado": "pendiente", "nota": None})
        pareja = _pareja_de_control(p)
        if pareja and pareja in pendientes and str(res_info["resultado"]) in ("fallo", "pendiente"):
            res_info = {"resultado": "pendiente", "nota": pendientes[pareja]}
        filas.append(
            {
                "id": rid,
                "titulo": p.get("titulo", ""),
                "resultado": res_info["resultado"],
                "aparatos": p.get("aparatos", []),
                "nota": res_info["nota"],
                "par": p.get("par") or "↔".join(p.get("aparatos", [])),
                "antena": p.get("antena", "?"),
            }
        )

    md = "\n".join(seccion_parejas) + "\n" + formatear_informe(filas, args.ronda)
    if filas:
        md += "\n" + formatear_tabla_pares(filas)
        md += "\n" + formatear_tabla_detallada(filas)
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
    p_empezar.add_argument("--sin-lanzar", action="store_true", help="No lanza las órdenes automáticas (solo anota y publica)")
    p_empezar.set_defaults(func=cmd_empezar)

    p_recoger = sub.add_parser("recoger", help="Recoge logs de los tres aparatos en la ventana de la prueba")
    p_recoger.add_argument("id", help="ID de la prueba")
    p_recoger.add_argument("--captura", action="store_true", help="Captura también la pantalla de cada aparato")
    p_recoger.set_defaults(func=cmd_recoger)

    p_lanzar = sub.add_parser("lanzar", help="Lanza una prueba-control entre neuronas por el buzón del banco")
    p_lanzar.add_argument("id", help="ID de la orden (sin espacios ni «/»; usa uno nuevo en cada lanzamiento: la app no repite un id ya visto)")
    p_lanzar.add_argument("--origen", required=True, help="Id (UUID) de la neurona que ejecuta la prueba; si es la de esta Mac, se ejecuta aquí")
    p_lanzar.add_argument("--destino", required=True, help="Id de la neurona destino (UUID) o huella de 64 hex de uno de sus aparatos")
    p_lanzar.add_argument("--duracion", type=int, default=60_000, help="Duración en ms (10000–120000)")
    p_lanzar.add_argument("--fuente", default="auto", help="auto | proyeccion | malla")
    p_lanzar.set_defaults(func=cmd_lanzar)

    p_eval = sub.add_parser("evaluar", help="Aplica criterios debe/no_debe a las evidencias recogidas")
    p_eval.add_argument("id", help="ID de la prueba")
    p_eval.set_defaults(func=cmd_evaluar)

    p_cerrar = sub.add_parser("cerrar", help="Cierra la prueba con resultado y nota")
    p_cerrar.add_argument("id", help="ID de la prueba")
    p_cerrar.add_argument("--resultado", required=True, choices=["ok", "parcial", "fallo", "sin-dato"])
    p_cerrar.add_argument("--nota", default="")
    p_cerrar.set_defaults(func=cmd_cerrar)

    p_correr = sub.add_parser("correr", help="empezar + lanzar lo automático + esperar + recoger + evaluar + cerrar")
    p_correr.add_argument("id", help="ID de la prueba de la batería")
    p_correr.add_argument("--duracion", type=int, default=15_000, help="Duración de la orden automática en ms (10000–120000)")
    p_correr.add_argument("--espera", type=float, default=30.0, help="Segundos máximos esperando que la app acepte la orden")
    p_correr.add_argument("--margen", type=float, default=ESPERA_ESPEJO_S,
                          help="Segundos tras la duración de la orden para que llegue el espejo remoto (0: no esperar)")
    p_correr.add_argument("--presupuesto", type=float, default=PRESUPUESTO_CORRER_S,
                          help="Segundos totales que `correr` no debe pasar esperando (el puente corta a los 140 s)")
    p_correr.add_argument("--sin-cerrar", action="store_true", help="No anota el resultado en el registro")
    p_correr.set_defaults(func=cmd_correr)

    p_inf = sub.add_parser("informe", help="Genera tabla Markdown de resultados para el Chat Director")
    p_inf.add_argument("--ronda", type=int, help="Filtrar por ronda")
    p_inf.add_argument("--sin-publicar", action="store_true", help="No publica en el Chat Director")
    p_inf.set_defaults(func=cmd_informe)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())