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
  matriz generar|lanzar|fallos   (LAB1220G: matriz de pruebas desde la topología que la Mac conoce)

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
import catalogo_malla as CM  # noqa: E402
import matriz_pruebas as MP  # noqa: E402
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
CATALOGO_JSON = CM.CATALOGO_JSON  # CAT1205A: el catálogo completo (la batería de arriba sigue igual)
VIVA_MIN = 15  # minutos: una neurona cuyo espejo llegó hace menos se considera viva
PRIMER_CUADRO_S = 30.0  # el control puede tardar esto en dar el primer cuadro (ejecutores.ts)
PASO_LINEA_S = 3.0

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

# BAT1129S · cada orden espera SU resultado, el buzón se espera libre y el veredicto sale del aparato.
ESPERA_BUZON_S = 12.0  # tope claro para que la app recoja la orden anterior antes de lanzar la siguiente
_RE_PRUEBA_FIN = re.compile(r"prueba-fin id=(\S+) resultado=(\S+) motivo=(\S+)", re.IGNORECASE)
MOTIVOS_PERSONA = ("espera-permiso", "sin-permiso", "no-aceptado", "apagado", "sin-aparato", "sin-controlador")
MOTIVOS_SIN_MEDIR = ("carril-no-disponible", "ocupado", "duracion", "argumentos")


def parsear_prueba_fin(linea: str | None) -> dict[str, str] | None:
    """Lee `prueba-fin id=… resultado=… motivo=…`; el prefijo «fallo:» del motivo no es la causa."""
    m = _RE_PRUEBA_FIN.search(linea or "")
    if not m:
        return None
    return {"id": m.group(1), "resultado": m.group(2).lower(), "motivo": m.group(3).removeprefix("fallo:")}


def frase_pendiente(controlador: str, controlado: str, nombres: dict[str, str] | None = None) -> str:
    """La frase para la persona, con los nombres de los aparatos y sin siglas."""
    n = nombres or {}
    return (f"pendiente de la persona: acepta {n.get(controlador, controlador)} en "
            f"{n.get(controlado, controlado)} con su código")


def veredicto_control(
    linea: str | None, aceptada: bool, motivo: str = "",
    nombres: dict[str, str] | None = None, origen: str = "", destino: str = "",
) -> tuple[str, str]:
    """(estado, texto) de una prueba de control.

    Solo la línea final del aparato que controla decide ok/fallo. «Aceptada» únicamente dice
    que la app entregó la orden: nunca se presenta como prueba superada.
    """
    n = nombres or {}
    causa = str(motivo or "").removeprefix("fallo:")
    if causa in MOTIVOS_PERSONA:
        return "pendiente-persona", frase_pendiente(origen, destino, n)
    datos = parsear_prueba_fin(linea)
    if datos is None:
        if aceptada:
            return "aceptada", (f"la app entregó la orden a {n.get(destino, destino)}; "
                                f"no llegó la línea final de {n.get(origen, origen)}")
        return "sin-dato", "la app no recogió la orden: no se midió nada"
    if datos["motivo"] in MOTIVOS_PERSONA:
        return "pendiente-persona", frase_pendiente(origen, destino, n)
    if datos["resultado"] == "ok":
        return "ok", "el aparato que controla dio la prueba por terminada"
    if datos["motivo"] in MOTIVOS_SIN_MEDIR:
        return "sin-dato", f"no se pudo medir: {datos['motivo']}"
    if datos["resultado"] == "fallo":
        causa_final = datos["motivo"] or "sin-respuesta"
        return "fallo", (f"{n.get(origen, origen)} no pudo con {n.get(destino, destino)}: {causa_final}")
    return "sin-dato", f"resultado del aparato sin regla: {datos['resultado']}"


def _hash_corto(neurona: Any) -> str | None:
    valor = str(neurona or "").lower()
    return valor[:8] if _RE_UUID.match(valor) else None


def parejas_aceptadas_de_lineas(
    lineas: dict[str, list[str]], cfg: dict[str, dict[str, Any]] | None = None
) -> set[tuple[str, str]]:
    """Parejas (controlador, controlado) con `sesion-abierta` en el registro del aparato controlado."""
    cfg = cfg if cfg is not None else cargar_aparatos()
    por_hash = {h: a for a in APARATOS if (h := _hash_corto((cfg.get(a) or {}).get("neurona")))}
    pares: set[tuple[str, str]] = set()
    for controlado, propias in (lineas or {}).items():
        for ln in propias:
            bajo = ln.lower()
            if "sesion-abierta" not in bajo and "estado=abierta" not in bajo:
                continue
            for h in re.findall(r"\bde=([0-9a-f]{8})\b", bajo):
                controlador = por_hash.get(h)
                if controlador and controlador != controlado:
                    pares.add((controlador, controlado))
    return pares


def frase_pareja(
    controlador: str, controlado: str, aceptada: bool, nombres: dict[str, str] | None = None
) -> str:
    """Una frase por pareja: si ya se aceptaron o qué le toca hacer a la persona."""
    n = nombres or {}
    if aceptada:
        return f"{n.get(controlado, controlado)} ya aceptó a {n.get(controlador, controlador)} como controlador."
    return frase_pendiente(controlador, controlado, n) + "."


def formatear_tabla_parejas_previas(
    parejas: list[tuple[str, str]], aceptadas: set[tuple[str, str]],
    nombres: dict[str, str] | None = None,
) -> str:
    """Tabla previa (una frase por pareja) para el informe de personas."""
    if not parejas:
        return ""
    lineas = ["", "### Parejas de control antes de probar", ""]
    for controlador, controlado in parejas:
        lineas.append(f"- {frase_pareja(controlador, controlado, (controlador, controlado) in aceptadas, nombres)}")
    return "\n".join(lineas)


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

_ICONO = {"ok": "✅", "parcial": "⚠️", "fallo": "❌", "sin-dato": "➖", "aceptada": "📬", "pendiente-persona": "🙋"}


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
    """La orden automática no se ejecutó (la app no la contestó): nada se probó, así que todo es «sin dato»."""
    motivo = (f"la orden {', '.join(ordenes)} no se ejecutó: la app de la Mac no la contestó "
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


def _lineas_control_locales(cfg: dict[str, dict[str, Any]] | None = None) -> dict[str, list[str]]:
    """Registros de control que ya se pueden leer sin tocar nada: Mac, espejos y copias locales."""
    cfg = cfg if cfg is not None else cargar_aparatos()
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    out: dict[str, list[str]] = {a: [] for a in APARATOS}
    out["mac"].extend(_leer_archivo_log(MAC_LOGS / "control-neuronas.log"))
    for aparato, propias in separar_espejo(_leer_archivo_log(MAC_LOGS / "enlaces.log"), nombres).items():
        out.setdefault(aparato, []).extend(propias)
    for aparato in APARATOS:
        if aparato != "mac":
            out.setdefault(aparato, []).extend(_leer_archivo_log(DATOS_APP / f"espejo-{aparato}.log"))
    return out


def _lineas_control_para_informe(cfg: dict[str, dict[str, Any]] | None = None) -> dict[str, list[str]]:
    """Como `_lineas_control_locales`, más el registro de control de la Maggabox si hay clave SSH."""
    out = _lineas_control_locales(cfg)
    if not MAGGABOX_KEY.exists():
        return out
    try:
        crudo = _recoger_logs_maggabox(
            datetime(1970, 1, 1, tzinfo=timezone.utc), _ahora_utc() + timedelta(seconds=5)
        )
    except Exception:
        return out
    for lineas in crudo.values():
        out.setdefault("maggabox", []).extend(ln for ln in lineas if not ln.startswith(_ERRORES_FUENTE))
    return out


def aviso_pareja(
    origen: str | None, destino: str | None, cfg: dict[str, dict[str, Any]] | None = None
) -> str | None:
    """Aviso previo si todavía no consta que el aparato controlado aceptó al controlador."""
    if not origen or not destino:
        return None
    cfg = cfg if cfg is not None else cargar_aparatos()
    aceptadas = parejas_aceptadas_de_lineas(_lineas_control_locales(cfg), cfg)
    if (origen, destino) in aceptadas:
        return None
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    return (f"AVISO: no consta todavía que {nombres.get(destino, destino)} haya aceptado a "
            f"{nombres.get(origen, origen)}; si falla con «sin-aparato», es cosa de la persona, no un fallo.")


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
    prueba: dict[str, Any], cfg: dict[str, dict[str, Any]], duracion: int | None = None,
    espera_s: float | None = None, espera_buzon_s: float = ESPERA_BUZON_S,
) -> list[dict[str, Any]]:
    """PRU1128B/BAT1129S: lanza SIN manos las órdenes `prueba-control` (buzón único: una cada vez).

    Antes de dejar la orden espera a que la app haya recogido la anterior; si no se libera en el
    tope, lo dice y no lanza. No espera el resultado. Cada elemento: {estado, orden_id, resultado, ...}.
    """
    salida: list[dict[str, Any]] = []
    for i, o in enumerate(ordenes_direccion(prueba)):
        if salida and salida[-1]["estado"] == "lanzada":
            salida.append({"estado": "omitida", "motivo": "el buzón del banco admite una orden a la vez"})
            continue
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
        libre, ocupante = esperar_buzon_libre(espera_buzon_s)
        if not libre:
            salida.append({"estado": "omitida", "motivo": (
                f"el buzón sigue ocupado por la orden {ocupante}: no se lanzó nada; "
                "espera a que la app la recoja o retírala")})
            break
        caduca = int((espera_s + MARGEN_CADUCIDAD_S) * 1000) if espera_s is not None else None
        resultado = _escribir_orden(orden_id, origen, destino, dur, fuente, anotar_inicio=False, caduca_ms=caduca)
        salida.append({"estado": "lanzada", "orden_id": orden_id, "resultado": resultado, "duracion_ms": dur,
                       "lanzada_en": _mtime_o_ahora(BANCO_DIR / "orden.json"),
                       "origen": str(o.get("origen")), "destino": str(o.get("destino")),
                       "tipo": ORDEN_PRUEBA_CONTROL, "destino_id": destino,
                       "aviso_pareja": aviso_pareja(str(o.get("origen")), str(o.get("destino")), cfg),
                       "texto": f"{o.get('origen')}→{o.get('destino')}"})
    return salida


def _empezar(
    prueba: dict[str, Any], lanzar: bool = True, duracion: int | None = None, espera_s: float | None = None
) -> list[dict[str, Any]]:
    """Anota el inicio, lanza lo automático y publica SOLO los pasos de la persona."""
    cfg = cargar_aparatos()
    inicio_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    REGISTRO_JSONL.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRO_JSONL.open("a", encoding="utf-8") as f:
        f.write(linea_registro_inicio(prueba["id"], inicio_iso) + "\n")
    lanzadas = _lanzar_automaticos(prueba, cfg, duracion, espera_s) if lanzar else []
    persona = pasos_persona(prueba)
    pasos = "\n".join(f"  {i+1}. {p}" for i, p in enumerate(persona)) or "  (ninguno: lo hace todo la dirección)"
    auto = "\n".join(
        f"  · {l.get('texto', '')} {l['orden_id']}: lanzada sin manos" if l["estado"] == "lanzada" else f"  · NO lanzada: {l['motivo']}"
        for l in lanzadas
    )
    aviso_pares = [l["aviso_pareja"] for l in lanzadas if l.get("aviso_pareja")]
    aviso = aviso_ids_faltantes(list(prueba.get("aparatos", [])))
    msg = (
        f"🧪 **Prueba iniciada**: `{prueba['id']}` — {prueba.get('titulo', '')}\n"
        f"Inicio: {inicio_iso}\n"
        f"Aparatos: {', '.join(prueba.get('aparatos', []))}\n"
        f"Antena: {prueba.get('antena', '?')}\n"
        f"Pasos de la persona:\n{pasos}"
        + (f"\nLo lanza la dirección:\n{auto}" if auto else "")
        + "".join(f"\n{a}" for a in aviso_pares)
        + (f"\n{aviso}" if aviso else "")
    )
    _publicar_chat_director(msg, "aviso")
    print(f"Iniciada {prueba['id']} a las {inicio_iso}")
    for l in lanzadas:
        print(f"  automático: {l['orden_id']} lanzada" if l["estado"] == "lanzada" else f"  automático NO lanzado: {l['motivo']}")
        if l.get("aviso_pareja"):
            print(l["aviso_pareja"])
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
    if anotar_inicio:
        _anotar_inicio_si_falta(prueba_id)  # PRU1128A: así `recoger` y `evaluar` encuentran la ventana
    return _dejar_en_buzon({
        "v": 1, "tipo": ORDEN_PRUEBA_CONTROL, "id": prueba_id, "origen": origen, "destino": destino,
        "duracion_ms": duracion, "fuente": fuente,
        "caduca_ms": int(time.time() * 1000) + (CADUCA_ORDEN_MS if caduca_ms is None else int(caduca_ms)),
    })


def _ocupante_buzon() -> str | None:
    """Id de la orden que sigue sin recoger en el buzón (None si está libre)."""
    ruta = BANCO_DIR / "orden.json"
    if not ruta.exists():
        return None
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return "otra orden"
    if not isinstance(datos, dict):
        return "otra orden"
    oid = str(datos.get("id") or "")
    # (BAN1220A) La app deja orden.json tras contestar: con su .resultado.json escrito, el buzón ya está libre.
    if oid and _RE_NOMBRE.match(oid) and (BANCO_DIR / f"{oid}.resultado.json").exists():
        return None
    return oid or "otra orden"


def esperar_buzon_libre(limite_s: float = ESPERA_BUZON_S) -> tuple[bool, str | None]:
    """Espera a que la app recoja la orden anterior antes de dejar la siguiente.

    El buzón del banco admite una orden a la vez. Devuelve (False, id) si al vencer el tope
    sigue ocupado: quien llama avisa en palabras llanas y no lanza.
    """
    fin = time.monotonic() + max(0.0, limite_s)
    while True:
        ocupante = _ocupante_buzon()
        if ocupante is None:
            return True, None
        resto = fin - time.monotonic()
        if resto <= 0:
            return False, ocupante
        time.sleep(min(0.5, max(0.05, resto)))


def _mtime_o_ahora(ruta: Path) -> float:
    """La hora del sistema de archivos de `ruta` (o ahora si la app ya la retiró)."""
    try:
        return ruta.stat().st_mtime
    except OSError:
        return time.time()


def _dejar_en_buzon(orden: dict[str, Any]) -> Path:
    """Escribe `orden.json` de forma atómica y borra un resultado viejo con el mismo id."""
    BANCO_DIR.mkdir(parents=True, exist_ok=True)
    resultado = BANCO_DIR / f"{orden['id']}.resultado.json"
    resultado.unlink(missing_ok=True)
    tmp = BANCO_DIR / f"orden.json.tmp-{os.getpid()}"
    tmp.write_text(json.dumps(orden), encoding="utf-8")
    os.replace(tmp, BANCO_DIR / "orden.json")
    return resultado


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


def _hay_cierre(inicio: datetime) -> bool:
    """¿Ya hay en el registro de la Mac (propio o espejo) una línea `prueba-fin id=… resultado=…` desde `inicio`?"""
    lineas = recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), inicio, None)
    return any(_RE_CIERRE.search(ln) for ln in lineas)


def _esperar_cierre(inicio: datetime, limite_s: float) -> bool:
    """Relee el registro de la Mac hasta que aparezca el cierre de la prueba o venza el límite."""
    fin = time.monotonic() + max(0.0, limite_s)
    while True:
        if _hay_cierre(inicio):
            return True
        resto = fin - time.monotonic()
        if resto <= 0:
            return False
        time.sleep(min(2.0, max(0.05, resto)))


def resultado_vigente(resultado: Path, no_antes_de: float | None = None) -> dict[str, Any] | None:
    """El resultado de ESTA orden, o None si el archivo no existe o se escribió ANTES de lanzarla."""
    try:
        if no_antes_de is not None and resultado.stat().st_mtime < no_antes_de:
            return None
        datos = json.loads(resultado.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return datos if isinstance(datos, dict) else None


def _esperar_resultado(
    resultado: Path, espera_s: float, no_antes_de: float | None = None
) -> dict[str, Any] | None:
    """Espera el `.resultado.json` propio; un archivo escrito antes de lanzar no vale (no se hereda)."""
    limite = time.monotonic() + espera_s
    while True:
        datos = resultado_vigente(resultado, no_antes_de)
        if datos is not None:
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
    libre, ocupante = esperar_buzon_libre()
    if not libre:
        print(f"No se lanzó nada: el buzón sigue ocupado por la orden {ocupante}; "
              "espera a que la app la recoja o retírala.")
        return 2
    resultado = _escribir_orden(
        args.id, args.origen, args.destino, args.duracion, args.fuente,
        caduca_ms=int((ESPERA_RESULTADO_S + MARGEN_CADUCIDAD_S) * 1000),
    )
    datos = _esperar_resultado(resultado, ESPERA_RESULTADO_S, _mtime_o_ahora(BANCO_DIR / "orden.json"))
    if datos is None:
        retirada = _retirar_orden(args.id)
        print("sin respuesta de la app de dirección" + (" (orden retirada del buzón)" if retirada else ""))
        return 2
    print(f"{'ok' if datos.get('ok') else 'fallo'}: {datos.get('motivo', '')}")
    return 0 if datos.get("ok") else 1


# PSP1224A · tope de cada prueba en la neurona que la ejecuta, en segundos (`topeOrdenMs` en `ordenes-malla.ts`).
TOPES_DENTRO_S = {"mensaje": 90, "archivo": 1230, "llamada": 90, "internet": 90, "lectura": 45, "descarga": 510, "vpn": 120, "colgar": 45}
# Lo que añade pedírsela a otra neurona: insistir si el enlace falla y leer el resultado.
MARGEN_DELEGAR_S = 100


def _id_neurona(quien: str, cfg: dict[str, dict[str, Any]]) -> str | None:
    """Nombre corto (mac, maggabox…) o id de una neurona → su id."""
    q = (quien or "").strip().lower()
    return q if _RE_UUID.match(q) else (str((cfg.get(q) or {}).get("neurona") or "").lower() or None)


def orden_dentro(args: argparse.Namespace, cfg: dict[str, dict[str, Any]]) -> tuple[dict[str, Any], float]:
    """La orden del banco y cuánto esperar su resultado. ValueError con el motivo si no se puede."""
    en = _id_neurona(args.en, cfg)
    if not en:
        raise ValueError(f"no conozco la neurona «{args.en}»: usa su nombre corto o su id")
    con = _id_neurona(args.con, cfg) if args.con else None
    if args.con and not con:
        raise ValueError(f"no conozco la neurona «{args.con}»: usa su nombre corto o su id")
    necesita_otra = args.tipo in ("mensaje", "archivo", "llamada", "internet")
    if necesita_otra and (not con or con == en):
        raise ValueError(f"la prueba de {args.tipo} es entre dos neuronas distintas: di la otra con --con")
    if args.tipo in ("descarga", "vpn", "colgar") and con:
        raise ValueError(f"la prueba de {args.tipo} es de una sola neurona: quita --con")
    orden: dict[str, Any] = {"v": 1, "tipo": f"prueba-{args.tipo}", "origen": "direccion", "desde": en, "destino": con or en}
    if args.tipo == "colgar":
        # PSP0102J: la pide la Mac; la neurona que se quedó en la llamada de prueba no acepta encargos mientras tanto.
        del orden["desde"]
        if args.inicio:
            orden["inicio_ms"] = int(datetime.fromisoformat(args.inicio.replace("Z", "+00:00")).timestamp() * 1000)
    if args.tipo == "internet":
        orden["puerta"] = orden["destino"]
    if args.tipo == "lectura":
        orden["que"] = args.que
    dur = 0.0
    if args.tipo in ("llamada", "vpn"):
        dur = float(args.duracion or (40 if args.tipo == "llamada" else 20))
        orden["duracion_ms"] = int(dur * 1000)
    if args.tipo == "archivo" and args.bytes:
        orden["bytes"] = args.bytes
    espera = TOPES_DENTRO_S[args.tipo] + dur + MARGEN_DELEGAR_S
    orden["id"] = _id_orden(f"dentro-{args.tipo}")
    orden["caduca_ms"] = int((time.time() + espera + MARGEN_CADUCIDAD_S) * 1000)
    return orden, espera


def cmd_dentro(args: argparse.Namespace) -> int:
    """PSP1224A: una prueba en cualquier neurona, sin tocar su pantalla. Imprime la línea final entera."""
    try:
        orden, espera = orden_dentro(args, cargar_aparatos())
    except ValueError as e:
        print(f"No se lanzó nada: {e}.")
        return 1
    libre, ocupante = esperar_buzon_libre()
    if not libre:
        print(f"No se lanzó nada: el buzón sigue ocupado por la orden {ocupante}.")
        return 2
    datos = _esperar_resultado(_dejar_en_buzon(orden), espera)
    if datos is None:
        _retirar_orden(orden["id"])
        print("Sin respuesta de la app de la Mac.")
        return 2
    print(datos.get("linea") or f"{'ok' if datos.get('ok') else 'fallo'}: {datos.get('motivo', '')}")
    return 0 if datos.get("ok") else 1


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
    lanzadas = _empezar(prueba, lanzar=True, duracion=args.duracion, espera_s=args.espera)
    notas: list[str] = []
    sin_ejecutar: list[str] = []
    veredicto_linea: tuple[str, str] | None = None
    orden_control: dict[str, Any] | None = None
    dur_s = 0.0
    cfg = cargar_aparatos()
    nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
    for l in lanzadas:
        if l["estado"] != "lanzada":
            notas.append(f"automático no lanzado: {l['motivo']}")
            if l.get("aviso_pareja"):
                notas.append(l["aviso_pareja"])
            continue
        datos = _esperar_resultado(l["resultado"], args.espera, l.get("lanzada_en"))
        if datos is None:
            retirada = _retirar_orden(l["orden_id"])
            frase = "sin-dato: la app no recogió la orden"
            print(f"  {l['orden_id']}: {frase} en {args.espera:.0f} s "
                  "(sin respuesta de la app de dirección)"
                  + (" · orden retirada del buzón" if retirada else ""))
            notas.append(f"{l['orden_id']} {frase} · sin respuesta"
                         + (" (retirada)" if retirada else ""))
            sin_ejecutar.append(l["orden_id"])
            continue
        aceptada = bool(datos.get("ok"))
        motivo = str(datos.get("motivo") or "")
        print(f"  {l['orden_id']}: {'ok' if aceptada else 'fallo'} {motivo}")
        notas.append(f"{l['orden_id']} {'ok' if aceptada else 'fallo'} {motivo}".strip())
        if aceptada:
            # el .resultado.json sale al ACEPTAR: aún dura la prueba y falta la línea final del aparato
            orden_control = l
            dur_s = max(dur_s, float(l.get("duracion_ms", 0)) / 1000.0)
        else:
            veredicto_linea = veredicto_control(
                None, False, motivo, nombres, l["origen"], l["destino"]
            )
            notas.append(veredicto_linea[1])
    if orden_control is not None and args.margen > 0:
        limite = min(dur_s + args.margen, max(0.0, args.presupuesto - (time.monotonic() - t0) - 15.0))
        linea, _ = _esperar_linea_control(
            inicio, orden_control["origen"], orden_control["orden_id"],
            orden_control["destino_id"], limite,
        )
        if linea:
            time.sleep(min(3.0, args.margen))  # lo que el espejo trae junto al cierre
            print("  cierre de la prueba visto en el registro de la Mac")
        else:
            print(f"  sin línea «prueba-fin» en {limite:.0f} s: se recoge lo que haya (el espejo puede ir con más retraso)")
            notas.append(f"sin prueba-fin en {limite:.0f} s")
        veredicto_linea = veredicto_control(
            linea, True, "", nombres, orden_control["origen"], orden_control["destino"]
        )
        notas.append(veredicto_linea[1])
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
    if veredicto_linea is not None and not sin_ejecutar:
        ev["global"] = veredicto_linea[0]
        ev["veredicto_control"] = {"estado": veredicto_linea[0], "texto": veredicto_linea[1]}
    (dir_ev / "evaluacion.json").write_text(json.dumps(ev, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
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
                "nota": res_info["nota"],
                "par": p.get("par") or "↔".join(p.get("aparatos", [])),
                "antena": p.get("antena", "?"),
            }
        )

    md = formatear_informe(filas, args.ronda)
    if filas:
        md += "\n" + formatear_tabla_pares(filas)
        md += "\n" + formatear_tabla_detallada(filas)
        cfg = cargar_aparatos()
        nombres = {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS}
        parejas: list[tuple[str, str]] = []
        for p in pruebas:
            for o in ordenes_direccion(p):
                if o.get("tipo") == ORDEN_PRUEBA_CONTROL:
                    pareja = (str(o.get("origen")), str(o.get("destino")))
                    if pareja not in parejas:
                        parejas.append(pareja)
        if parejas:
            aceptadas = parejas_aceptadas_de_lineas(_lineas_control_para_informe(cfg), cfg)
            md += "\n" + formatear_tabla_parejas_previas(parejas, aceptadas, nombres)
    print(md)
    if not getattr(args, "sin_publicar", False):
        _publicar_chat_director(md, "hecho")
    return 0


# ──────────────────────────────────────────────────────────────────────────────
# CAT1205A · Catálogo completo de la malla (la lógica pura vive en catalogo_malla.py)
# ──────────────────────────────────────────────────────────────────────────────

def _vivas() -> set[str]:
    """La Mac, y las neuronas cuyo espejo llegó a su registro hace poco."""
    cfg = cargar_aparatos()
    desde = _ahora_utc() - timedelta(minutes=VIVA_MIN)
    lineas = recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), desde, None)
    por = separar_espejo(lineas, {a: str(cfg.get(a, {}).get("nombre") or a) for a in APARATOS})
    return {"mac"} | {a for a, v in por.items() if v}


def _version_app(aparato: str) -> str | None:
    """Versión de la app según el último censo del aparato; None si no consta."""
    censo = RPL.ultimo_censo("\n".join(_leer_archivo_log(MAC_LOGS / "enlaces.log")))
    nombre = str(cargar_aparatos().get(aparato, {}).get("nombre") or aparato)
    return (censo.get(nombre) or censo.get(aparato) or {}).get("app")


def _esperar_linea_fin(
    inicio: datetime, origen: str, tipo: str, orden_id: str, destino: str, limite_s: float
) -> tuple[str | None, dict[str, dict[str, list[str]]]]:
    """Relee los registros del aparato que origina hasta ver su `prueba-fin` o agotar el límite."""
    fin = time.monotonic() + max(0.0, limite_s)
    while True:
        logs = _recoger_aparatos(inicio, _ahora_utc() + timedelta(seconds=5), [origen])[0]
        lineas = [ln for v in logs.get(origen, {}).values() for ln in v]
        linea = CM.linea_fin(lineas, tipo, orden_id, destino)
        resto = fin - time.monotonic()
        if linea or resto <= 0:
            return linea, logs
        time.sleep(min(PASO_LINEA_S, max(0.05, resto)))


def _esperar_linea_control(
    inicio: datetime, origen: str, orden_id: str, destino: str, limite_s: float
) -> tuple[str | None, dict[str, dict[str, list[str]]]]:
    """Busca la línea final de una prueba de control en el registro de la Mac.

    Vale la del aparato que la ejecuta (propia) y la reflejada de cualquier otro: el espejo de
    la Mac es donde aterriza la línea `prueba-fin` aunque el aparato que controla sea una neurona.
    """
    fin = time.monotonic() + max(0.0, limite_s)
    while True:
        hasta = _ahora_utc() + timedelta(seconds=5)
        logs = _recoger_aparatos(inicio, hasta, [origen])[0]
        lineas = [ln for v in logs.get(origen, {}).values() for ln in v]
        lineas += recortar_ventana(_leer_archivo_log(MAC_LOGS / "enlaces.log"), inicio, hasta)
        linea = CM.linea_fin(lineas, ORDEN_PRUEBA_CONTROL, orden_id, destino)
        resto = fin - time.monotonic()
        if linea or resto <= 0:
            return linea, logs
        time.sleep(min(PASO_LINEA_S, max(0.05, resto)))


def cmd_catalogo_resumen(args: argparse.Namespace) -> int:
    cat = CM.cargar(CATALOGO_JSON)
    r = CM.resumen(cat)
    for fam, por in r["por_familia"].items():
        detalle = " · ".join(f"{k} {v}" for k, v in por.items())
        print(f"{fam:4} {cat.get('familias', {}).get(fam, ''):36} {sum(por.values()):4}  {detalle}")
    print(f"Total: {r['total']}")
    print("Por quién: " + " · ".join(f"{k} {v}" for k, v in r["por_quien"].items()))
    print("Por estado: " + " · ".join(f"{k} {v}" for k, v in r["por_estado"].items()))
    print(f"Fallos (sin contar lo que no tiene aparato): {r['fallos']}")
    return 0


def cmd_catalogo_siguiente(args: argparse.Namespace) -> int:
    cat = CM.cargar(CATALOGO_JSON)
    vivas = set(args.vivas.split(",")) if args.vivas else _vivas()
    aceptadas = CM.parejas_aceptadas(cat)
    for par in (args.aceptadas or "").split(","):
        origen, _, destino = par.partition(":")
        if origen and destino:
            aceptadas.add((origen, destino))
    prueba = CM.siguiente(cat, vivas, aceptadas)
    print(f"Neuronas vivas: {', '.join(sorted(vivas))}")
    if not prueba:
        print("No hay ninguna prueba que se pueda correr ahora sin manos.")
        return 1
    print(f"{prueba['id']}  ·  {prueba['titulo']}")
    return 0


def cmd_catalogo_correr(args: argparse.Namespace) -> int:
    """Traduce la prueba a su orden del banco, espera la línea del aparato y anota lo que diga."""
    t0 = time.monotonic()
    cat = CM.cargar(CATALOGO_JSON)
    prueba = CM.buscar(cat, args.id)
    if not prueba:
        print(f"La prueba {args.id} no está en el catálogo.")
        return 1
    if prueba["quien"] == "falta-aparato":
        print(f"No es un fallo: falta el aparato. {prueba.get('hace_falta', '')}")
        return 0
    if prueba["quien"] == "persona":
        frase = CM.frase_persona(cat, prueba)
        CM.anotar(CATALOGO_JSON, args.id, "pendiente-persona", frase)
        print(f"Te toca a ti. {frase}")
        return 2
    motivo_no = CM.impedimento(prueba)
    if motivo_no:
        print(f"No se puede lanzar: {motivo_no}.")
        return 1
    cfg = cargar_aparatos()
    origen, destino = prueba["origen"], prueba["destino"]
    if ids_faltantes([origen, destino], cfg):
        print(aviso_ids_faltantes([origen, destino]))
        return 1
    orden = CM.orden_de(prueba)
    assert orden is not None
    es_control = orden["tipo"] == ORDEN_PRUEBA_CONTROL
    dur_s = orden.get("duracion_ms", 0) / 1000.0
    # El control contesta al aceptar; las otras tres contestan al terminar.
    espera = args.espera if es_control else args.espera + dur_s
    if not es_control and origen != "mac":
        orden["desde"] = str(cfg[origen]["neurona"]).lower()  # PSP1224A: la ejecuta esa neurona
        espera += MARGEN_DELEGAR_S
    id_destino = str(cfg[destino]["neurona"]).lower()
    orden.update({
        "v": 1, "id": _id_orden(args.id), "origen": str(cfg[origen]["neurona"]).lower(), "destino": id_destino,
        "caduca_ms": int((time.time() + espera + MARGEN_CADUCIDAD_S) * 1000),
    })
    inicio = _ahora_utc() - timedelta(seconds=1)
    libre, ocupante = esperar_buzon_libre()
    if not libre:
        print(f"No se lanzó nada: el buzón sigue ocupado por la orden {ocupante}; "
              "espera a que la app la recoja o retírala.")
        return 2
    datos = _esperar_resultado(_dejar_en_buzon(orden), espera)
    if datos is None:
        _retirar_orden(orden["id"])
        print("Sin respuesta de la app de la Mac: no se probó nada y el catálogo no cambia.")
        return 2
    aceptada, motivo = bool(datos.get("ok")), str(datos.get("motivo") or "")
    limite = (dur_s + PRIMER_CUADRO_S if es_control else 0.0) + args.margen
    if es_control and not aceptada:
        limite = min(5.0, args.margen)
    # PSP1224A: las otras traen su línea entera en el resultado (el registro de la app la corta).
    entera = None if es_control else CM.linea_fin([str(datos.get("linea") or "")], orden["tipo"], orden["id"], id_destino)
    if entera:
        limite = 0.0
    limite = min(limite, max(0.0, args.presupuesto - (time.monotonic() - t0)))
    linea, logs = _esperar_linea_fin(inicio, origen, orden["tipo"], orden["id"], id_destino, limite)
    linea = entera or linea
    evidencia = _guardar_evidencias(args.id, inicio, logs)
    if linea:
        evidencia = evidencia / "prueba-fin.log"
        evidencia.write_text(linea + "\n", encoding="utf-8")
    estado, nota = CM.veredicto(prueba, linea, aceptada, "" if aceptada else motivo)
    if estado == "pendiente-persona":
        nota = CM.frase_persona(cat, prueba, nota)
    CM.anotar(CATALOGO_JSON, args.id, estado, nota, version=_version_app(origen), evidencia=evidencia)
    print(f"{args.id}: {estado} · {nota}")
    print(f"Evidencia: {evidencia}")
    return {"ok": 0, "fallo": 1}.get(estado, 2)


def cmd_catalogo_anotar(args: argparse.Namespace) -> int:
    try:
        p = CM.anotar(CATALOGO_JSON, args.id, args.estado, args.nota, version=args.version, evidencia=args.evidencia)
    except KeyError:
        print(f"La prueba {args.id} no está en el catálogo.")
        return 1
    except ValueError as e:
        print(str(e))
        return 1
    print(f"{p['id']}: {p['estado']} · {p['ultimo']}")
    return 0


def _parser_catalogo(sub: Any) -> None:
    p_cat = sub.add_parser("catalogo", help="Catálogo completo de pruebas de la malla")
    acc = p_cat.add_subparsers(dest="accion", required=True)
    acc.add_parser("resumen", help="Cuántas hay por familia, quién y estado").set_defaults(func=cmd_catalogo_resumen)
    p = acc.add_parser("siguiente", help="La siguiente que se puede correr ahora sin manos")
    p.add_argument("--vivas", help="Neuronas vivas, p. ej. mac,tableta (por defecto, según el registro)")
    p.add_argument("--aceptadas", help="Parejas aceptadas además de las ya probadas, p. ej. mac:tableta")
    p.set_defaults(func=cmd_catalogo_siguiente)
    p = acc.add_parser("correr", help="Lanza la prueba y anota lo que diga el aparato")
    p.add_argument("id")
    p.add_argument("--espera", type=float, default=30.0, help="Segundos esperando a la app")
    p.add_argument("--margen", type=float, default=ESPERA_ESPEJO_S, help="Segundos extra para la línea final")
    p.add_argument("--presupuesto", type=float, default=PRESUPUESTO_CORRER_S, help="Segundos totales de espera")
    p.set_defaults(func=cmd_catalogo_correr)
    p = acc.add_parser("anotar", help="Anota un resultado a mano")
    p.add_argument("id")
    p.add_argument("--estado", required=True, choices=list(CM.ESTADOS))
    p.add_argument("--nota", default="")
    p.add_argument("--evidencia", help="Archivo con la prueba; obligatorio para «ok»")
    p.add_argument("--version", help="Versión de la app con la que se probó")
    p.set_defaults(func=cmd_catalogo_anotar)


# ──────────────────────────────────────────────────────────────────────────────
# LAB1220G · matriz de pruebas desde la topología que la Mac ya conoce
# ──────────────────────────────────────────────────────────────────────────────

MATRIZ_HISTORIAL = PRUEBAS_DIR / "matriz-historial.jsonl"


def _matriz_de_la_mac(args: argparse.Namespace) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Reúne catálogo, enlaces.log y tabla de relevo de la Mac y genera la matriz (no lanza nada)."""
    cfg = cargar_aparatos()
    ids = MP.ids_de_aparatos(cfg)
    lineas = _leer_archivo_log(MAC_LOGS / "enlaces.log.1") + _leer_archivo_log(MAC_LOGS / "enlaces.log")
    directos = MP.parsear_enlaces_probados(lineas, ids)
    try:
        directos |= MP.enlaces_del_catalogo(CM.cargar(CATALOGO_JSON), cfg)
    except (OSError, ValueError):
        pass
    puertas = {ids[p] for p in (args.puertas or "").split(",") if p.strip() and p.strip() in ids}
    origen = ids.get("mac", "")
    m = MP.generar(
        origen=origen, ids=ids, directos=directos, tabla=MP.parsear_tabla_relevo(lineas, ids), puertas=puertas,
        historial=MP.leer_historial(MATRIZ_HISTORIAL), ahora=time.time(),
        max_ordenes=args.max, max_bytes=args.max_mb * MP.BYTES_ARCHIVO, modos_ble=MP.parsear_modos_ble(lineas, ids),
    )
    if not origen:
        m["entradas"] = []
        m["avisos"].append("Falta el id de la Mac en aparatos-1128.json: no se genera nada.")
    return m, cfg


def _nombres_cortos(cfg: dict[str, dict[str, Any]]) -> dict[str, str]:
    return {str(a.get("neurona") or "")[:8].lower(): str(a.get("nombre") or k) for k, a in cfg.items() if a.get("neurona")}


def _linea_entrada(e: dict[str, Any], nombres: dict[str, str]) -> str:
    ruta = f"por {nombres.get(e['relevo'][:8], e['relevo'][:8])} (directo vetado)" if e["relevo"] and e["vetar_directo"] else \
        (f"por {nombres.get(e['relevo'][:8], e['relevo'][:8])}" if e["relevo"] else e["carril"])
    return f"  {e['carga']:<8} → {nombres.get(e['destino'][:8], e['destino'][:8]):<12} {ruta:<28} [{e['porque']}]"


def cmd_matriz_generar(args: argparse.Namespace) -> int:
    m, cfg = _matriz_de_la_mac(args)
    if args.json:
        print(json.dumps(m, ensure_ascii=False, indent=1))
        return 0
    nombres = _nombres_cortos(cfg)
    print(f"Matriz: {len(m['entradas'])} prueba(s), {m['bytes_totales'] // MP.BYTES_ARCHIVO} MB; fuera: {len(m['omitidas'])}.")
    for e in m["entradas"]:
        print(_linea_entrada(e, nombres))
    for a in m["avisos"]:
        print(f"Aviso: {a}")
    return 0


def cmd_matriz_lanzar(args: argparse.Namespace) -> int:
    m, cfg = _matriz_de_la_mac(args)
    nombres = _nombres_cortos(cfg)
    if not m["entradas"]:
        print("Nada que lanzar." + "".join(f" {a}" for a in m["avisos"]))
        return 0
    if args.seco:
        for i, e in enumerate(m["entradas"]):
            print(json.dumps(MP.orden_banco(e, f"LAB-G-seco-{i}", ahora_ms=int(time.time() * 1000), vida_s=args.espera), ensure_ascii=False))
        return 0
    regs = MP.lanzar(m["entradas"], sys.modules[__name__], historial=MATRIZ_HISTORIAL, espera_s=args.espera,
                     version=_version_app("mac") or "sin-medir")
    for e, r in zip(m["entradas"], regs):
        print(f"{r['estado']:<14}{_linea_entrada(e, nombres).strip()} · {r['motivo']}")
    if len(regs) < len(m["entradas"]):
        print(f"Parada: el buzón del banco sigue ocupado por otra orden; quedan {len(m['entradas']) - len(regs)} sin lanzar.")
        return 2
    return 0 if all(r["estado"] == "ok" for r in regs) else 1


def cmd_matriz_fallos(args: argparse.Namespace) -> int:
    print(MP.texto_fallos(MP.leer_fallos(BANCO_DIR / "fallos-matriz.json"), _nombres_cortos(cargar_aparatos())))
    return 0


def _parser_matriz(sub: Any) -> None:
    p_m = sub.add_parser("matriz", help="Matriz de pruebas desde la topología que conoce la Mac (LAB1220G)")
    acc = p_m.add_subparsers(dest="accion", required=True)
    for nombre, func, ayuda in (("generar", cmd_matriz_generar, "Muestra la matriz sin lanzar nada"),
                                ("lanzar", cmd_matriz_lanzar, "Lanza la matriz como órdenes del banco, una a una")):
        p = acc.add_parser(nombre, help=ayuda)
        p.add_argument("--puertas", help="Neuronas que comparten internet, p. ej. maggabox (para prueba-internet)")
        p.add_argument("--max", type=int, default=MP.TOPE_ORDENES, help="Órdenes como mucho en la tanda")
        p.add_argument("--max-mb", type=int, default=MP.TOPE_BYTES // MP.BYTES_ARCHIVO, help="MB de archivos como mucho")
        if nombre == "generar":
            p.add_argument("--json", action="store_true", help="Salida en JSON")
        else:
            p.add_argument("--seco", action="store_true", help="Solo imprime las órdenes, sin lanzarlas")
            p.add_argument("--espera", type=float, default=60.0, help="Segundos esperando el resultado de cada orden")
        p.set_defaults(func=func)
    acc.add_parser("fallos", help="Resumen de fallos que dejó la app (fallos-matriz.json)").set_defaults(func=cmd_matriz_fallos)


# ──────────────────────────────────────────────────────────────────────────────
# CLI
# ──────────────────────────────────────────────────────────────────────────────

def construir_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="pruebas_malla", description="Conductor de pruebas de la malla")
    sub = parser.add_subparsers(dest="cmd", required=True)
    _parser_catalogo(sub)
    _parser_matriz(sub)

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

    p_dentro = sub.add_parser("dentro", help="Una prueba en cualquier neurona, sin tocar su pantalla (PSP1224A)")
    p_dentro.add_argument("tipo", choices=sorted(TOPES_DENTRO_S))
    p_dentro.add_argument("--en", required=True, help="Neurona que la ejecuta: nombre corto (mac, maggabox…) o id")
    p_dentro.add_argument("--con", help="La otra neurona (mensaje, archivo, llamada, internet; en lectura, la que se lee)")
    p_dentro.add_argument("--que", default="permisos", choices=["permisos", "vpn", "medios", "bateria"], help="Qué leer")
    p_dentro.add_argument("--duracion", type=int, help="Segundos (llamada y vpn)")
    p_dentro.add_argument("--bytes", type=int, help="Tamaño del archivo de prueba")
    p_dentro.add_argument("--inicio", help="colgar: cuándo empezó la llamada de prueba (UTC, 2027-01-02T15:06:00Z), si la web de esa neurona aún no dice que es de prueba")
    p_dentro.set_defaults(func=cmd_dentro)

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
    return parser


def main(argv: list[str] | None = None) -> int:
    args = construir_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())