#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Sincronización en tiempo real de los 3 canales de dirección de MetaGenesis.

Los nombres visibles NO se escriben aquí: se leen del registro único
`~/.starseed/canales-direccion.json` (campo `nombre`). Si el registro falta, se usan los
tres nombres canónicos de `NOMBRES_CANALES_POR_DEFECTO` («Principal», «General» y
«Audiovisual y diseño»), que es el único lugar del módulo donde están escritos.

Separa bots, sesiones Hermes y puentes Astraura sin mezclarlos ni duplicar polling Telegram:
  1. `principal`: sesión Hermes del registro + bot `@starseed_neurocortex_bot` (ÚNICO bot
     con polling `getUpdates` permitido aquí) + `director/chat.jsonl` + Antigravity +
     Astraura › Genesis.
  2. `general`: sesión Hermes del registro + bot `@starseed_puente_bot` (`TELEGRAM_BOT_TOKEN`,
     propiedad del gateway Hermes: jamás `getUpdates` aquí, solo `sendMessage` si aplica)
     + `director/general.jsonl` + Astraura `puente:hermes-avisos`.
  3. `audiovisual`: sesión Hermes del registro + bot `@StarSeed_Design_bot`
     (`TELEGRAM_SINTESIS_BOT_TOKEN`, propiedad de Oracle A1 `peticiones_telegram.py`: jamás
     `getUpdates` aquí, solo `sendMessage`) + `director/audiovisual.jsonl` + Astraura
     `puente:peticiones`.

Nunca guarda ni imprime claves, tokens ni ids secretos. Solo biblioteca estándar.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import sqlite3
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

import canal_mensajes
from canal_mensajes import _es_tecnico

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import director_chat
import director_presidente
import sintesis_canales
import repos_nuevos
import sintesis_canales_enlace
try:
    import canal_direccion
except ImportError:
    canal_direccion = None  # type: ignore[assignment]

import canal_estilo

ARCHIVOS_ENV_DEFECTO = ("~/.starseed/env", "~/.hermes/.env")
DB_HERMES_DEFECTO = os.path.expanduser("~/.hermes/state.db")
RUTA_CANALES_DEFECTO = os.path.expanduser("~/.starseed/canales-direccion.json")
CANALES_ESPECIALIZADOS = ("principal", "general", "audiovisual", "contactos")

# ÚNICO lugar del módulo con los nombres escritos a mano. El registro manda; esto es el respaldo.
NOMBRES_CANALES_POR_DEFECTO: Dict[str, str] = {
    "principal": "Principal",
    "general": "General",
    "audiovisual": "Audiovisual y diseño",
    "contactos": "Contactos y difusión",
}

# Medios donde una persona ve el nombre de cada canal. El orden es el de la salida de `nombres`.
MEDIOS_NOMBRES = ("registro", "mac", "hermes", "telegram", "genesis-web", "astraura")

_ENV_TELEGRAM_POR_CANAL: Dict[str, Tuple[Tuple[str, str], ...]] = {
    "principal": (
        ("TELEGRAM_MAGGACORTEX_BOT_TOKEN", "TELEGRAM_MAGGACORTEX_CHAT_ID"),
        ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),
    ),
    "general": (("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),),
    "audiovisual": (("TELEGRAM_SINTESIS_BOT_TOKEN", "TELEGRAM_SINTESIS_CHAT_ID"),),
    "contactos": (("TELEGRAM_CONTACTOS_BOT_TOKEN", "TELEGRAM_CONTACTOS_CHAT_ID"),),
    # Lo técnico (canal-diseno-1130 §3.7) sale por el bot del canal general, nunca por el de diseño.
    "mando": (
        ("TELEGRAM_BOT_TOKEN", "TELEGRAM_MANDO_CHAT_ID"),
        ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),
    ),
}

_PREFIJOS_ECO_INTERNO = (
    "eres el director presidente de genesis",
    "te está sirviendo ahora:",  # CAN0102A: el mismo encargo interno, con la marca del motor delante
    "eres el director de starseed os (",  # la revisión periódica de dirección
    "permisos de la dirección",  # DIR1201D: turno que el presidente manda al chat de Antigravity del canal
    "nota: esta es una sesión nueva de hermes",
    "nota: esta es una sesion nueva de hermes",
    "modo headless sin permisos interactivos",
    "[prueba de sincronía]",  # RES0101C: prueba de la dirección, no un mensaje de Maggasukha
    "responde solo ok y confirma capacidad activa",
    "confirma solo con ok que quedas registrada como sesión dedicada",
    "[context compaction",
    "[metagenesis ·",
    "[dirección ·",
    "[general ·",
    "[audiovisual ·",
    "[contactos ·",
)

_ETIQUETAS_CANAL = {
    "director-presidente": "Director presidente",
    "metagenesis": "MetaGenesis",
    "hermes": "Hermes",
    "antigravity": "Antigravity",
    "claude-cowork": "Claude Cowork",
    "claude-mac": "Claude Mac",
    "chatgpt": "ChatGPT",
    "mando": "Genesis",
}


def cargar_canales_direccion(ruta: Optional[str] = None) -> Dict[str, Dict[str, Any]]:
    """Lee `~/.starseed/canales-direccion.json` de forma segura (sin lanzar excepciones)."""
    objetivo = Path(os.path.expanduser(ruta or RUTA_CANALES_DEFECTO))
    if not objetivo.exists():
        return {}
    try:
        crudo = json.loads(objetivo.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(crudo, dict):
        return {}
    return {
        str(k): dict(v)
        for k, v in crudo.items()
        if isinstance(v, dict)
    }


def nombre_de_canal(
    canal_clave: str,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
) -> str:
    """PURA. Nombre visible del canal: el `nombre` del registro o el canónico de respaldo.

    Es el ÚNICO punto que decide cómo se llama un canal. Ningún otro medio debe escribir
    un nombre distinto a mano.
    """
    entrada = (canales_cfg or {}).get(canal_clave)
    if isinstance(entrada, dict):
        nombre = " ".join(str(entrada.get("nombre") or "").split()).strip()
        if nombre:
            return nombre
    return NOMBRES_CANALES_POR_DEFECTO.get(canal_clave, canal_clave)


def _plegar_nombre(texto: Any) -> str:
    """PURA. Compara nombres sin distinguir mayúsculas ni espacios repetidos."""
    return " ".join(str(texto or "").split()).strip().casefold()


def evaluar_nombres(
    canales_cfg: Optional[Dict[str, Dict[str, Any]]],
    nombres_por_medio: Optional[Dict[str, Dict[str, Optional[str]]]],
) -> List[Dict[str, Any]]:
    """PURA. Por canal y medio, qué nombre ve la persona y si coincide con el canónico.

    `nombres_por_medio`: `{medio: {canal: nombre_o_None}}`. Un medio sin dato queda
    «sin-comprobar» (no se marca como fallo). Devuelve filas con `estado` y `coincide`.
    """
    cfg = canales_cfg or {}
    por_medio = nombres_por_medio or {}
    filas: List[Dict[str, Any]] = []
    for canal in CANALES_ESPECIALIZADOS:
        canonico = nombre_de_canal(canal, cfg)
        for medio in MEDIOS_NOMBRES:
            crudo = (por_medio.get(medio) or {}).get(canal)
            texto = " ".join(str(crudo).split()).strip() if crudo is not None else ""
            if not texto:
                estado = "sin-comprobar"
            elif _plegar_nombre(texto) == _plegar_nombre(canonico):
                estado = "igual"
            else:
                estado = "distinto"
            filas.append({
                "canal": canal,
                "nombre_canonico": canonico,
                "medio": medio,
                "nombre": texto,
                "estado": estado,
                "coincide": estado == "igual",
            })
    return filas


def nombres_por_medio_desde_canon(
    canon: Any,
    canal_clave: str,
) -> Dict[str, str]:
    """PURA. Extrae `{medio: nombreEnMedio}` del chat `genesis.canal.<canal>` del registro canónico."""
    chats = canon.get("chats") if isinstance(canon, dict) else None
    if not isinstance(chats, list):
        return {}
    objetivo = "genesis.canal.%s" % canal_clave
    for chat in chats:
        if not isinstance(chat, dict) or str(chat.get("id") or "") != objetivo:
            continue
        salida: Dict[str, str] = {}
        for medio in chat.get("medios") or []:
            if not isinstance(medio, dict):
                continue
            nombre = " ".join(str(medio.get("nombreEnMedio") or "").split()).strip()
            clave = str(medio.get("medio") or "").strip()
            if clave and nombre:
                salida[clave] = nombre
        return salida
    return {}


def _a_booleano(valor: Any) -> bool:
    if isinstance(valor, str):
        return valor.strip().lower() in ("1", "true", "yes", "si", "sí", "t")
    return bool(valor)


def comprobar_sesiones_fijadas(
    canales_cfg: Optional[Dict[str, Dict[str, Any]]],
    sesiones: Optional[Iterable[Dict[str, Any]]],
) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Any]]:
    """PURA. Comprueba que cada canal tiene su sesión en Hermes y que está fijada.

    Marca como problema una sesión `oneshot` (nació con `hermes -z`) y avisa si el número de
    sesiones fijadas no es exactamente el de canales con sesión (una fijada por canal).
    """
    cfg = canales_cfg or {}
    lista = [s for s in (sesiones or []) if isinstance(s, dict)]
    fijadas = [s for s in lista if _a_booleano(s.get("fijada"))]
    por_canal: Dict[str, Dict[str, Any]] = {}
    canales_con_sesion = 0
    for canal in CANALES_ESPECIALIZADOS:
        sid = " ".join(str((cfg.get(canal) or {}).get("hermes_sesion") or "").split()).strip()
        if sid:
            canales_con_sesion += 1
        propias = [s for s in lista if sid and str(s.get("id") or "") == sid]
        actual = propias[0] if propias else {}
        fijada = _a_booleano(actual.get("fijada"))
        source = str(actual.get("source") or "").strip()
        problemas: List[str] = []
        if not sid:
            problemas.append("sin sesión declarada en el registro")
        elif not propias:
            problemas.append("la sesión del registro no existe en Hermes")
        else:
            if not fijada:
                problemas.append("la sesión no está fijada")
            if source.lower() == "oneshot":
                problemas.append(
                    "nació con `hermes -z`; recréala con `hermes chat -q`, titúlala y fíjala"
                )
        por_canal[canal] = {
            "sesion": sid,
            "titulo": str(actual.get("title") or ""),
            "fijada": fijada,
            "source": source,
            "ok": not problemas,
            "problemas": problemas,
        }
    resumen = {
        "fijadas": len(fijadas),
        "canales": canales_con_sesion,
        "ok": (
            canales_con_sesion == len(CANALES_ESPECIALIZADOS)
            and len(fijadas) == len(CANALES_ESPECIALIZADOS)
        ),
    }
    return por_canal, resumen


def leer_sesiones_hermes(db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """Lee `id`, `title`, `source` y la marca de fijada de `~/.hermes/state.db` (solo lectura)."""
    ruta = Path(os.path.expanduser(db_path or DB_HERMES_DEFECTO))
    if not ruta.exists():
        return []
    try:
        con = sqlite3.connect(f"file:{ruta}?mode=ro", uri=True, timeout=2.0)
    except sqlite3.Error:
        return []
    try:
        con.row_factory = sqlite3.Row
        cols = {str(r[1]) for r in con.execute("PRAGMA table_info(sessions)").fetchall()}
        if "id" not in cols:
            return []
        col_pin = next((c for c in sorted(cols) if "pin" in c.lower()), None)
        campos = ["id"] + [c for c in ("title", "source") if c in cols]
        if col_pin:
            campos.append(col_pin)
        filas = con.execute("SELECT %s FROM sessions" % ", ".join(campos)).fetchall()
        salida: List[Dict[str, Any]] = []
        for fila in filas:
            datos = dict(fila)
            salida.append({
                "id": str(datos.get("id") or ""),
                "title": str(datos.get("title") or ""),
                "source": str(datos.get("source") or ""),
                "fijada": _a_booleano(datos.get(col_pin)) if col_pin else False,
            })
        return salida
    except sqlite3.Error:
        return []
    finally:
        con.close()


def _leer_json_opcional(ruta: str) -> Any:
    objetivo = Path(os.path.expanduser(ruta))
    if not objetivo.exists():
        return {}
    try:
        return json.loads(objetivo.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def _nombres_por_medio(
    registro: Dict[str, Dict[str, Any]],
    canon: Any,
    sesiones: List[Dict[str, Any]],
) -> Dict[str, Dict[str, Optional[str]]]:
    """Reúne el nombre visible de cada canal en cada medio, sin red y sin escribir nada."""
    nombres: Dict[str, Dict[str, Optional[str]]] = {
        "registro": {c: nombre_de_canal(c, registro) for c in CANALES_ESPECIALIZADOS},
        "mac": {c: NOMBRES_CANALES_POR_DEFECTO.get(c, c) for c in CANALES_ESPECIALIZADOS},
        "astraura": {c: nombre_de_canal(c, registro) for c in CANALES_ESPECIALIZADOS},
    }
    for canal in CANALES_ESPECIALIZADOS:
        for medio, nombre in nombres_por_medio_desde_canon(canon, canal).items():
            nombres.setdefault(medio, {})[canal] = nombre
    por_id = {str(s.get("id") or ""): s for s in sesiones}
    hermes: Dict[str, Optional[str]] = {}
    for canal in CANALES_ESPECIALIZADOS:
        sid = str((registro.get(canal) or {}).get("hermes_sesion") or "").strip()
        if sid and sid in por_id:
            hermes[canal] = str(por_id[sid].get("title") or "")
    if hermes:
        nombres["hermes"] = hermes
    return nombres


def _cmd_nombres() -> int:
    """`sincronizador_direccion.py nombres`: qué nombre ve la persona en cada medio."""
    registro = cargar_canales_direccion()
    canon = _leer_json_opcional("~/.starseed/genesis-chats/canon.json")
    sesiones = leer_sesiones_hermes()
    filas = evaluar_nombres(registro, _nombres_por_medio(registro, canon, sesiones))

    print("Nombres de los canales de dirección · fuente: ~/.starseed/canales-direccion.json\n")
    marcas = {"igual": "✓", "distinto": "✗", "sin-comprobar": "·"}
    for canal in CANALES_ESPECIALIZADOS:
        print("%s (%s)" % (nombre_de_canal(canal, registro), canal))
        for fila in filas:
            if fila["canal"] != canal:
                continue
            visto = fila["nombre"] or "sin comprobar"
            print("  %-12s %-30s %s" % (fila["medio"], visto, marcas[fila["estado"]]))
        print()

    por_canal, resumen = comprobar_sesiones_fijadas(registro, sesiones)
    print("Sesiones de Hermes · una fijada por canal")
    for canal in CANALES_ESPECIALIZADOS:
        datos = por_canal[canal]
        marca = "✓" if datos["ok"] else "✗"
        detalle = "; ".join(datos["problemas"]) if datos["problemas"] else "fijada"
        print("  %-12s %-30s %s %s" % (canal, datos["titulo"] or "(sin título)", marca, detalle))
    print("  fijadas: %d · canales con sesión: %d\n" % (resumen["fijadas"], resumen["canales"]))

    hay_distinto = any(f["estado"] == "distinto" for f in filas)
    sesiones_ok = all(datos["ok"] for datos in por_canal.values())
    return 0 if not hay_distinto and resumen["ok"] and sesiones_ok else 1


def _leer_archivos_env(archivos: Iterable[str] = ARCHIVOS_ENV_DEFECTO) -> Dict[str, str]:
    datos: Dict[str, str] = {}
    for archivo in archivos:
        ruta = Path(os.path.expanduser(archivo))
        if not ruta.exists():
            continue
        try:
            for linea in ruta.read_text(encoding="utf-8", errors="replace").splitlines():
                l = linea.strip()
                if not l or l.startswith("#") or "=" not in l:
                    continue
                if l.startswith("export "):
                    l = l[7:].strip()
                k, _, v = l.partition("=")
                k_limpia = k.strip()
                if k_limpia and k_limpia not in datos:
                    datos[k_limpia] = v.strip().strip('"').strip("'")
        except OSError:
            continue
    return datos


def leer_telegram_canal(
    canal_clave: str,
    archivos: Iterable[str] = ARCHIVOS_ENV_DEFECTO,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Tuple[str, str]:
    """Devuelve `(token, chat_id)` para `principal`, `general` o `audiovisual`."""
    datos = _leer_archivos_env(archivos)
    cfg = canales_cfg if canales_cfg is not None else (
        cargar_canales_direccion() if tuple(archivos) == ARCHIVOS_ENV_DEFECTO else {}
    )
    pares: List[Tuple[str, str]] = []
    entrada = cfg.get(canal_clave) if isinstance(cfg, dict) else None
    if isinstance(entrada, dict):
        k_tok = str(entrada.get("telegram_env_token") or "").strip()
        k_cid = str(entrada.get("telegram_env_chat_id") or "").strip()
        if k_tok and k_cid:
            pares.append((k_tok, k_cid))
    pares.extend(_ENV_TELEGRAM_POR_CANAL.get(canal_clave, ()))

    for k_tok, k_cid in pares:
        tok = (datos.get(k_tok) or os.environ.get(k_tok) or "").strip()
        cid = (datos.get(k_cid) or os.environ.get(k_cid) or "").strip()
        if tok and cid:
            return tok, cid
    return "", ""


def leer_telegram_direccion(archivos: Iterable[str] = ARCHIVOS_ENV_DEFECTO) -> Tuple[str, str]:
    """Devuelve `(token, chat_id)` del bot del canal `principal` (con respaldo del general)."""
    return leer_telegram_canal("principal", archivos=archivos)


def es_eco_interno(texto: str) -> bool:
    """PURA. True si el texto es un prompt interno de enrutado o ya salió de nuestro espejo."""
    norm = " ".join(str(texto or "").split()).strip().lower()
    if not norm:
        return True
    return any(norm.startswith(p) for p in _PREFIJOS_ECO_INTERNO)


def _norm_dedupe(texto: str) -> str:
    return " ".join(str(texto or "").split()).strip()[:160].lower()


def _quitar_prefijo_etiqueta(texto: str) -> str:
    """Quita un prefijo `[Medio] ` para comparar contenido real al deduplicar."""
    t = str(texto or "").lstrip()
    if t.startswith("["):
        cierre = t.find("]")
        if 1 < cierre <= 42:
            return t[cierre + 1:].lstrip()
    return t


def _cortar_trozos(texto: str, tope: int = 3800) -> List[str]:
    texto = str(texto or "").strip()
    if not texto:
        return []
    if len(texto) <= tope:
        return [texto]
    trozos: List[str] = []
    resto = texto
    while resto:
        if len(resto) <= tope:
            trozos.append(resto)
            break
        corte = resto.rfind("\n", 0, tope)
        if corte < tope // 3:
            corte = resto.rfind(" ", 0, tope)
        if corte < tope // 3:
            corte = tope
        trozos.append(resto[:corte].rstrip())
        resto = resto[corte:].lstrip()
    return trozos


# ─── ACC1121D · una sola puerta para los tres canales ──────────────────────────────────

AYUDA_ORDENES = (
    "Órdenes que entiendo: «estado», «busca más capacidad», «pausa el enjambre», "
    "«reanuda el enjambre», «lanza la cola <nombre>», «prioriza <tarea> a <n>», "
    "«reabre <tarea>», «escala <tarea> a <motor>», «archiva los worktrees», "
    "«compila», «apunta: <texto>». Lo reservado a Maggasukha (publicar, claves, aceptar en su "
    "nombre, cerrar apps) no se ejecuta desde un canal."
)


def _plano(texto: str) -> str:
    sin = unicodedata.normalize("NFD", str(texto or "").lower())
    limpio = " ".join("".join(c for c in sin if unicodedata.category(c) != "Mn").split())
    return limpio.strip("¿?¡!.,;")


#: Lo que nunca se ejecuta desde un canal, dicho en lenguaje llano (clave de `RESERVADAS`).
_RESERVADAS_LLANO = (
    ("quitar_pausa_publicacion", r"\b(quita|quitar|levanta|levantar)\b.*\bpausa\b.*\bpublicacion\b"),
    ("publicar_fuera_de_puertas", r"\bpublica(?:r)?\b.*\bfuera\b.*\bpuertas\b"),
    ("claves_y_cuentas", r"\b(claves|contrasenas|cuentas|tokens)\b"),
    ("a1_con_privilegios", r"\b(privilegios|root|sudo)\b.*\ba1\b|\ba1\b.*\b(privilegios|root|sudo)\b"),
    ("aceptar_a_nombre_de_alex", r"\b(acepta|aceptar|concede|conceder)\b.*\bnombre de alex\b"),
    ("cerrar_apps", r"\b(cierra|cerrar)\b.*\b(apps|aplicaciones)\b"),
)


def _obtener_chat_mando() -> str:
    """Obtiene el chat_id de Genesis desde las variables de entorno, o vacío."""
    return os.environ.get("TELEGRAM_MANDO_CHAT_ID", "").strip()


def _id_tarea(texto: str) -> str:
    m = re.search(r"\b([A-Z]{2,4}\d{4}[A-Z0-9-]*)\b", str(texto or "").upper())
    return m.group(1) if m else ""


def interpretar_orden_director(texto: str) -> Dict[str, Any]:
    """Traduce lenguaje llano a la lista cerrada de `mcp_director_ordenes.ORDENES`."""
    original = str(texto or "").strip()
    t = _plano(original)
    if not t:
        return {"tipo": "desconocida"}
    if t in ("estado", "como va", "como va todo", "que tal", "situacion", "resumen", "que pasa"):
        return {"tipo": "estado"}
    if t in ("ayuda", "help", "que puedes hacer", "ordenes"):
        return {"tipo": "ayuda"}
    for clave, patron in _RESERVADAS_LLANO:
        if re.search(patron, t):
            try:
                import mcp_director_ordenes as O
                motivo = O.RESERVADAS.get(clave, "es de Maggasukha")
            except Exception:  # noqa: BLE001
                motivo = "es de Maggasukha"
            return {"tipo": "reservada", "orden": clave, "motivo": motivo}
    if re.search(r"\b(busca|buscar|consigue|trae|necesito)\b.*\bcapacidad\b", t) or "mas agentes" in t:
        return {"tipo": "orden", "orden": "buscar_capacidad", "argumentos": {"aplicar": False}}
    if re.search(r"\b(pausa|pausar|para|deten)\b.*\benjambre\b", t) or t in ("pausa", "pausar"):
        return {"tipo": "orden", "orden": "pausar_enjambre", "argumentos": {}}
    if re.search(r"\b(reanuda|reanudar|sigue|continua)\b", t):
        return {"tipo": "orden", "orden": "reanudar_enjambre", "argumentos": {}}
    if "nube" in t and re.search(r"\b(lanza|manda|cede|autorizo)\b", t):
        return {"tipo": "orden", "orden": "lanzar_nube",
                "argumentos": {"cesion": True, "runs": 1, "trabajadores": 3}}
    m = re.search(r"\b(?:lanza|arranca|abre)\b.*\bcola[- ]([a-z0-9][a-z0-9._-]{0,79})", t)
    if m:
        return {"tipo": "orden", "orden": "lanzar_cola",
                "argumentos": {"cola": m.group(1), "trabajadores": 2}}
    m = re.search(r"\bprioriza(?:r)?\s+([a-z]{2,4}\d{4}[a-z0-9-]*)\s+(?:a|con|en)\s+(-?\d+)", t)
    if m:
        return {"tipo": "orden", "orden": "priorizar_tarea",
                "argumentos": {"tarea": _id_tarea(original) or m.group(1).upper(),
                               "prioridad": int(m.group(2))}}
    m = re.search(r"\breabre(?:r)?\s+([a-z]{2,4}\d{4}[a-z0-9-]*)", t)
    if m:
        return {"tipo": "orden", "orden": "reabrir_tarea",
                "argumentos": {"tarea": _id_tarea(original) or m.group(1).upper()}}
    m = re.search(r"\bescala(?:r)?\s+([a-z]{2,4}\d{4}[a-z0-9-]*)\s+(?:a|al|en)\s+([a-z0-9._-]+)", t)
    if m:
        return {"tipo": "orden", "orden": "escalar_tarea",
                "argumentos": {"tarea": _id_tarea(original) or m.group(1).upper(),
                               "motor": m.group(2)}}
    if re.search(r"\barchiva(?:r)?\b.*\bworktrees\b", t):
        return {"tipo": "orden", "orden": "archivar_worktrees", "argumentos": {"aplicar": False}}
    if (re.search(r"\b(compila|compilar)\b.*\b(repo|proyecto|pruebas|tests|main)\b", t)
            or re.search(r"\bpasa (las pruebas|los tests)\b", t)):
        return {"tipo": "orden", "orden": "compilar_prueba", "argumentos": {"nota": original[:200]}}
    m = re.search(r"^apunta(?:r)?\s+(?:en\s+([a-z]+)\s+)?:?\s*(.+)$", t)
    if m and len(m.group(2).strip()) >= 3:
        canal = m.group(1) if m.group(1) in ("principal", "general", "audiovisual", "mando") else "mando"
        return {"tipo": "orden", "orden": "apuntar_nota",
                "argumentos": {"texto": m.group(2).strip(), "canal": canal}}
    return {"tipo": "desconocida"}


def _estado_por_defecto() -> str:
    try:
        import mcp_director_metagenesis as M
        return str(M._metagenesis_estado())
    except Exception as e:  # noqa: BLE001
        return "No pude leer el estado: %s" % e


def atender_orden_director(
    texto: str,
    canal: str = "mando",
    medio: str = "telegram",
    quien: str = "alex",
    ejecutar_fn: Optional[Callable[..., Any]] = None,
    estado_fn: Optional[Callable[[], Any]] = None,
) -> Optional[str]:
    """Atiende una orden/estado en lenguaje llano. `None` si el texto no es orden."""
    plan = interpretar_orden_director(texto)
    tipo = plan.get("tipo")
    if tipo == "desconocida":
        return None
    if tipo == "ayuda":
        return AYUDA_ORDENES
    if tipo == "reservada":
        return "esto es de Maggasukha: %s" % plan.get("motivo")
    if tipo == "estado":
        try:
            return str((estado_fn or _estado_por_defecto)())
        except Exception as e:  # noqa: BLE001
            return "No pude leer el estado: %s" % e
    if ejecutar_fn is None:
        import mcp_director_ordenes as O
        ejecutar_fn = O.ejecutar
    try:
        return str(ejecutar_fn(plan["orden"], plan.get("argumentos") or {}, quien,
                               "orden de Maggasukha por %s/%s" % (canal, medio),
                               canal=canal, medio=medio))
    except Exception as e:  # noqa: BLE001
        return "No pude ejecutar «%s»: %s" % (plan.get("orden"), e)


# ─── CAN1130A · el canal de diseño sale por el mensajero único (`canal_mensajes`) ─────────

#: Iconos de las plantillas (§4): un texto que ya trae el suyo no lleva además el 💬.
_ICONOS_PLANTILLA = ("🎬", "🔄", "❓", "📝", "✅", "⚠", "☀", "💬", "📦")
_CASO_AL_INICIO = re.compile(r"^\W{0,6}#\s*(\d{1,3})\b")


def _voz_diseno(texto: str) -> str:
    """PURA. Nombre correcto y jerga traducida, sin perder una palabra ni un salto de línea."""
    return canal_estilo.en_llano(texto)


def _hilo_del_caso(texto: str) -> Optional[int]:
    """Mensaje raíz del caso si el texto empieza por «#n»; None si no hay caso o hilo."""
    m = _CASO_AL_INICIO.match(texto)
    if not m:
        return None
    try:
        import canal_casos
        raiz_hilo = (canal_casos.buscar(int(m.group(1))) or {}).get("mensaje_raiz")
        return int(raiz_hilo) if raiz_hilo else None
    except Exception:  # noqa: BLE001 — sin registro de casos se envía suelto
        return None


def tarjetas_diseno(texto: str, prefijo: str = "", es_respuesta: bool = False) -> List[canal_mensajes.Tarjeta]:
    """El mensaje entero en una o varias tarjetas. La última lleva los botones de las opciones, si las hay."""
    cuerpo = _voz_diseno(texto)
    nombre = html.escape(prefijo or nombre_de_canal("audiovisual"))
    cabecera = f"<b>{nombre}</b>\n" if cuerpo.startswith(_ICONOS_PLANTILLA) else f"💬 {nombre}\n"
    hilo, trozos = _hilo_del_caso(cuerpo), canal_estilo.trozos(cuerpo)
    tarjetas = [canal_mensajes.Tarjeta(texto=(cabecera if i == 0 else "") + t, reply_to_message_id=hilo,
                                       destino="diseno" if es_respuesta else None) for i, t in enumerate(trozos)]
    teclado = canal_estilo.teclado_opciones(cuerpo)
    if tarjetas and teclado and len(canal_estilo.opciones(tarjetas[-1].texto)) == len(teclado["inline_keyboard"]):
        tarjetas[-1].inline_keyboard = teclado["inline_keyboard"]
    return tarjetas


def _es_tarjeta_propia(texto: str) -> bool:
    """True si el texto es una tarjeta que envió este módulo: ya está en el historial del canal."""
    primera = html.unescape(str(texto or "").split("\n", 1)[0])
    nombres = {NOMBRES_CANALES_POR_DEFECTO["audiovisual"], nombre_de_canal("audiovisual", cargar_canales_direccion())}
    return any(
        primera in (f"💬 {n}", f"<b>{n}</b>") or primera.startswith((f"💬 {n} · ", f"<b>{n} · "))
        for n in nombres
    )


def _entregar_por_mensajero(tarjeta: canal_mensajes.Tarjeta, tok: str, cid: str) -> Tuple[bool, str]:
    """Envía por `canal_mensajes.enviar` y dice qué pasó: enviado, repetido, techo del día o fallo."""
    canal_mensajes.TOKEN = tok
    estado = canal_mensajes._leer_estado()
    # Se guarda la limpieza: sin esto el techo del día y la ventana de 24 h no caducarían nunca.
    canal_mensajes._limpiar_antiguos(estado)
    canal_mensajes._guardar_estado(estado)
    huella = canal_mensajes._hash_texto(tarjeta.texto)
    if huella in estado.hash_enviados:
        return True, "deduplicado: ya se envió en las últimas 24 h"
    suelto = canal_mensajes._es_no_solicitado(tarjeta)
    en_techo = suelto and estado.no_solicitados_hoy >= canal_mensajes.MAX_NO_SOLICITADOS_DIA
    if canal_mensajes.enviar(tarjeta, chat_id=cid) is not None:
        return True, "ok"
    if en_techo:
        return False, "techo diario de mensajes: queda para el resumen"
    # Telegram no lo aceptó: se borra la huella para que un reintento no pase por repetido.
    estado = canal_mensajes._leer_estado()
    if estado.hash_enviados.pop(huella, None) is not None and suelto:
        estado.no_solicitados_hoy = max(0, estado.no_solicitados_hoy - 1)
    canal_mensajes._guardar_estado(estado)
    return False, "Telegram no confirmó el envío"


def _enviar_diseno(
    texto: str,
    prefijo: str,
    token: Optional[str],
    chat_id: Optional[str],
    enviar_fn: Optional[Callable[[str, str, str], Tuple[bool, str]]],
    archivos: Iterable[str],
    es_respuesta: bool,
) -> Tuple[bool, str]:
    """Única salida hacia el chat de diseño. Lo técnico va a Genesis, salvo que él lo preguntara."""
    # Se clasifica el texto ORIGINAL: al quitar la jerga, lo técnico dejaría de parecerlo.
    if not es_respuesta and _es_tecnico(texto):
        ok, detalle = enviar_telegram_canal("mando", texto, prefijo=prefijo, enviar_fn=enviar_fn, archivos=archivos)
        if not ok and enviar_fn is None and not director_chat.en_pruebas():
            canal_mensajes._registrar_tecnico(texto)
        return ok, detalle
    tarjetas = tarjetas_diseno(texto, prefijo, es_respuesta)
    if not tarjetas:
        return False, "mensaje vacío"
    if enviar_fn is not None:
        for tarjeta in tarjetas:
            ok, detalle = enviar_fn(token or "test-token-audiovisual", chat_id or "test-chat-audiovisual", tarjeta.texto)
            if not ok:
                break
        return ok, detalle
    if director_chat.en_pruebas():
        return False, "bloqueado en pruebas sin inyección"
    tok_cfg, cid_cfg = leer_telegram_canal("audiovisual", archivos=archivos)
    tok, cid = (token or tok_cfg).strip(), str(chat_id or cid_cfg).strip()
    if not tok or not cid:
        return False, "faltan credenciales Telegram para canal 'audiovisual'"
    for tarjeta in tarjetas:
        ok, detalle = _entregar_por_mensajero(tarjeta, tok, cid)
        if not ok:
            break
    return ok, detalle


def _telegram_api(token: str, metodo: str, datos: Dict[str, Any], timeout: int = 15) -> Dict[str, Any]:
    """Una llamada a Telegram. El error nunca lleva la dirección, que contiene la ficha del bot."""
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{metodo}", data=json.dumps(datos).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "starseed-director/1.0"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as err:
        try:
            return json.loads(err.read().decode("utf-8", "replace"))
        except ValueError:
            return {"ok": False, "description": f"HTTP {err.code}"}
    except Exception as err:  # noqa: BLE001
        return {"ok": False, "description": type(err).__name__}


def enviar_telegram_canal(
    canal_clave: str,
    texto: str,
    prefijo: str = "",
    token: Optional[str] = None,
    chat_id: Optional[str] = None,
    enviar_fn: Optional[Callable[[str, str, str], Tuple[bool, str]]] = None,
    archivos: Iterable[str] = ARCHIVOS_ENV_DEFECTO,
    es_respuesta: bool = False,
) -> Tuple[bool, str]:
    """Envía texto limpio (`sendMessage`, jamás `getUpdates`) al bot de `canal_clave`.

    El canal de diseño (`audiovisual`) sale siempre por el mensajero único `canal_mensajes`;
    `es_respuesta` marca lo que contesta a una orden suya, que no se desvía a Genesis.
    «mando» es Genesis: texto técnico íntegro, sin filtro de jerga.

    Todo pasa por `canal_estilo` (CAN0102A): nombre correcto, jerga traducida, Markdown como HTML de Telegram y el
    texto entero, en varios mensajes si es largo. En Principal las opciones «A) … B) …» llevan botones.
    """
    limpio = director_chat.tachar(str(texto or "").strip())
    if not limpio:
        return False, "mensaje vacío"
    if canal_clave == "audiovisual":
        return _enviar_diseno(limpio, prefijo, token, chat_id, enviar_fn, archivos, es_respuesta)
    if canal_clave == "mando":
        prefijo = html.escape(prefijo.strip("[]"))
        trozos = _cortar_trozos((f"[{prefijo}] " if prefijo else "") + html.escape(limpio, quote=False))
    else:
        trozos = canal_estilo.trozos(limpio)
        if prefijo and trozos:
            trozos[0] = "<b>%s</b>\n%s" % (html.escape(canal_estilo.en_llano(prefijo.strip("[]")), quote=False), trozos[0])
    # El bot de General lo lee Hermes, que no conoce estos botones: allí se responde con la letra.
    teclado = canal_estilo.teclado_opciones(limpio) if canal_clave == "principal" else None
    if teclado and trozos and len(canal_estilo.opciones(trozos[-1])) != len(teclado["inline_keyboard"]):
        teclado = None
    if enviar_fn is None:
        if director_chat.en_pruebas():
            return False, "bloqueado en pruebas sin inyección"
        tok_cfg, cid_cfg = leer_telegram_canal(canal_clave, archivos=archivos)
        tok = (token or tok_cfg).strip()
        cid = (chat_id or cid_cfg).strip()
        if not tok or not cid:
            return False, f"faltan credenciales Telegram para canal '{canal_clave}'"

        def _http_send(t: str, c: str, cuerpo_txt: str, botones: Any = None) -> Tuple[bool, str]:
            datos = {"chat_id": str(c), "text": cuerpo_txt, "parse_mode": "HTML", "disable_web_page_preview": True}
            if botones:
                datos["reply_markup"] = botones
            r = _telegram_api(t, "sendMessage", datos)
            if not r.get("ok") and "parse" in str(r.get("description") or "").lower():  # mejor sin negritas que perdido
                datos.pop("parse_mode")
                r = _telegram_api(t, "sendMessage", {**datos, "text": canal_estilo.texto_plano(cuerpo_txt)})
            return bool(r.get("ok")), "ok" if r.get("ok") else str(r.get("description") or "error telegram")[:160]

        enviar_fn = _http_send
    else:
        tok = token or f"test-token-{canal_clave}"
        cid = chat_id or f"test-chat-{canal_clave}"

    for i, trozo in enumerate(trozos):
        con_botones = teclado and i == len(trozos) - 1
        ok, detalle = enviar_fn(tok, cid, trozo, teclado) if con_botones else enviar_fn(tok, cid, trozo)
        if not ok:
            return False, f"trozo {i + 1}: {detalle}"
    return True, "ok"


def enviar_telegram_direccion(
    texto: str,
    prefijo: str = "",
    token: Optional[str] = None,
    chat_id: Optional[str] = None,
    enviar_fn: Optional[Callable[[str, str, str], Tuple[bool, str]]] = None,
) -> Tuple[bool, str]:
    """Compatibilidad: envía al bot del canal `principal`."""
    return enviar_telegram_canal(
        "principal",
        texto,
        prefijo=prefijo,
        token=token,
        chat_id=chat_id,
        enviar_fn=enviar_fn,
    )


def recoger_maggacortex_telegram(
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    get_updates_fn: Optional[Callable[[int], List[Dict[str, Any]]]] = None,
    publicar_fn: Optional[Callable[..., Any]] = None,
    raiz: Optional[Path] = None,
    chat_id_autorizado: Optional[str] = None,
    archivos: Iterable[str] = ARCHIVOS_ENV_DEFECTO,
    orden_fn: Optional[Callable[..., Optional[str]]] = None,
    responder_fn: Optional[Callable[[str], Any]] = None,
    aviso_sintesis_fn: Optional[Callable[[str, Dict[str, Any]], Any]] = None,
    atender_repos_fn: Optional[Callable[[Dict[str, Any]], Any]] = None,
    api_fn: Optional[Callable[[str, Dict[str, Any]], Any]] = None,
) -> int:
    """Recoge mensajes entrantes del bot del canal `principal` (`@starseed_neurocortex_bot`).

    REGLA DE POLLER ÚNICO: solo consulta `getUpdates` usando `TELEGRAM_MAGGACORTEX_BOT_TOKEN`
    y rechaza ejecutarse si dicho token coincide con `@starseed_puente_bot` (`TELEGRAM_BOT_TOKEN`)
    o `@StarSeed_Design_bot` (`TELEGRAM_SINTESIS_BOT_TOKEN`). En la primera corrida real sin
    `maggacortex_tg_offset`, siembra el cursor sin re-importar historial antiguo.
    """
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("telegram", True):
        return 0

    cid_aut = str(chat_id_autorizado or "").strip()
    if get_updates_fn is None:
        if director_chat.en_pruebas() or raiz is not None:
            return 0
        env = _leer_archivos_env(archivos)
        tok = (env.get("TELEGRAM_MAGGACORTEX_BOT_TOKEN") or os.environ.get("TELEGRAM_MAGGACORTEX_BOT_TOKEN") or "").strip()
        cid_env = (env.get("TELEGRAM_MAGGACORTEX_CHAT_ID") or os.environ.get("TELEGRAM_MAGGACORTEX_CHAT_ID") or "").strip()
        tok_puente = (env.get("TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
        tok_sintesis = (env.get("TELEGRAM_SINTESIS_BOT_TOKEN") or os.environ.get("TELEGRAM_SINTESIS_BOT_TOKEN") or "").strip()
        if not tok or not (cid_aut or cid_env):
            return 0
        # Guardia de aislamiento: nunca hacer polling al bot de Hermes ni al del A1.
        if tok == tok_puente or tok == tok_sintesis:
            return 0
        cid_aut = cid_aut or cid_env

        def _http_updates(offset: int) -> List[Dict[str, Any]]:
            qs = urllib.parse.urlencode({"timeout": 0, "limit": 20, **({"offset": offset} if offset > 0 else {})})
            req = urllib.request.Request(
                f"https://api.telegram.org/bot{tok}/getUpdates?{qs}",
                headers={"User-Agent": "starseed-director/1.0"},
                method="GET",
            )
            try:
                with urllib.request.urlopen(req, timeout=8) as resp:
                    d = json.loads(resp.read().decode("utf-8", "replace") or "{}")
                if d.get("ok") and isinstance(d.get("result"), list):
                    return [x for x in d["result"] if isinstance(x, dict)]
            except Exception:  # noqa: BLE001
                return []
            return []

        get_updates_fn = _http_updates
        api_fn = api_fn or (lambda metodo, datos: _telegram_api(tok, metodo, datos, timeout=8))

    inicial = "maggacortex_tg_offset" not in estado
    offset_actual = int(estado.get("maggacortex_tg_offset") or 0)
    updates = get_updates_fn(offset_actual)
    if not isinstance(updates, list):
        updates = []

    if inicial:
        max_uid = max((int(u.get("update_id") or 0) for u in updates), default=-1)
        estado["maggacortex_tg_offset"] = (max_uid + 1) if max_uid >= 0 else 0
        corte_reciente = time.time() - 86400
        updates = [
            u for u in updates
            if isinstance(u, dict)
            and float(((u.get("message") or u.get("edited_message")) or {}).get("date") or 0) >= corte_reciente
        ]
        if not updates:
            return 0

    if not updates:
        return 0

    recientes = director_chat.leer(limite=50, raiz=raiz)
    huellas_recientes = {
        (r.get("rol"), _norm_dedupe(r.get("texto") or ""))
        for r in recientes
        if isinstance(r, dict) and r.get("rol") in ("alex", "director")
    }
    pub = publicar_fn or director_chat.publicar
    importados = 0

    for upd in sorted(updates, key=lambda u: int(u.get("update_id") or 0)):
        uid = int(upd.get("update_id") or 0)
        estado["maggacortex_tg_offset"] = max(int(estado.get("maggacortex_tg_offset") or 0), uid + 1)
        if repos_nuevos.es_propio(upd):  # REP0101: aprobar o descartar repositorios nuevos, uno a uno
            origen_rep = (upd.get("callback_query") or {}).get("message") or upd.get("message") or {}
            if cid_aut and str((origen_rep.get("chat") or {}).get("id") or "") == cid_aut:
                try:
                    (atender_repos_fn or repos_nuevos.atender)(upd)
                except Exception as e:  # noqa: BLE001 — un botón roto no para el canal
                    print("[repositorios] botón: %s" % type(e).__name__, flush=True)
            continue
        if sintesis_canales.es_propio(upd):  # SIN1222: botones y órdenes de la síntesis, los atiende su motor
            origen_sin = (upd.get("callback_query") or {}).get("message") or upd.get("message") or {}
            if cid_aut and str((origen_sin.get("chat") or {}).get("id") or "") == cid_aut:
                (aviso_sintesis_fn or sintesis_canales_enlace.dejar_aviso)("principal", upd)
            continue
        pulsado = upd.get("callback_query")
        if pulsado:  # CAN0102A: una opción equivale a escribirla; ningún otro botón se queda sin respuesta
            if cid_aut and str((((pulsado.get("message") or {}).get("chat")) or {}).get("id") or "") != cid_aut:
                continue
            if canal_estilo.es_opcion(upd):
                upd = canal_estilo.opcion_como_mensaje(upd, api_fn) or {}
            elif api_fn:
                api_fn("answerCallbackQuery", {"callback_query_id": pulsado.get("id"), "text": canal_estilo.BOTON_VIEJO, "show_alert": True})
        msg = upd.get("message") or upd.get("edited_message")
        if not isinstance(msg, dict):
            continue
        remitente = msg.get("from") or {}
        if isinstance(remitente, dict) and remitente.get("is_bot"):
            continue
        chat = msg.get("chat") or {}
        chat_id_msg = str(chat.get("id") or "").strip()
        if cid_aut and chat_id_msg != cid_aut:
            continue
        texto = str(msg.get("text") or msg.get("caption") or "").strip()
        if not texto or es_eco_interno(texto):
            continue
        if ("alex", _norm_dedupe(texto)) in huellas_recientes:
            continue
        pub(
            texto,
            de="alex",
            rol="alex",
            tipo="mensaje",
            canal="telegram",
            canales=["director-presidente", "antigravity", "claude-cowork"],
            raiz=raiz,
            sintesis=False,
        )
        huellas_recientes.add(("alex", _norm_dedupe(texto)))
        importados += 1
        atender = orden_fn or atender_orden_director
        respuesta = atender(texto, canal="principal", medio="telegram")
        if respuesta:
            if responder_fn is not None:
                responder_fn(respuesta)
            else:
                enviar_telegram_canal("principal", respuesta, prefijo="Director")
    return importados


def _archivo_canal_jsonl(canal_clave: str, raiz: Optional[Path] = None) -> Path:
    nombre = "chat.jsonl" if canal_clave == "principal" else f"{canal_clave}.jsonl"
    return director_chat._directorio(raiz) / nombre


def _ultima_publicacion(raiz: Optional[Path] = None) -> str:
    """Resumen legible de la última publicación real en canales de dirección."""
    for clave in CANALES_ESPECIALIZADOS:
        ruta = _archivo_canal_jsonl(clave, raiz=raiz)
        regs = [
            r for r in _leer_jsonl_canal(ruta, limite=10)
            if isinstance(r, dict) and r.get("tipo") != "entrega" and r.get("texto")
        ]
        if regs:
            ult = regs[-1]
            return f"{clave}: {str(ult.get('de') or 'sistema')}: {str(ult.get('texto') or '')[:120]}"
    return ""


def _es_fila_espejada_hermes(platform_message_id: Any, contenido: str) -> bool:
    pmid = str(platform_message_id or "").strip()
    if pmid.startswith("mg-sync:"):
        return True
    norm = " ".join(str(contenido or "").split()).strip().lower()
    return norm.startswith((
        "[antigravity",
        "[director presidente",
        "[claude",
        "[codex",
        "[chatgpt",
        "[metagenesis",
        "[genesis",
        "[telegram",
    ))


def _leer_jsonl_canal(ruta: Path, limite: int = 80) -> List[Dict[str, Any]]:
    if not ruta.exists():
        return []
    salida: List[Dict[str, Any]] = []
    try:
        for linea in ruta.read_text(encoding="utf-8", errors="replace").splitlines()[-limite * 2:]:
            if not linea.strip():
                continue
            try:
                reg = json.loads(linea)
            except json.JSONDecodeError:
                continue
            if isinstance(reg, dict):
                salida.append(reg)
    except OSError:
        return []
    return salida[-limite:]


def _escribir_jsonl_canal(canal_clave: str, registro: Dict[str, Any], raiz: Optional[Path] = None) -> None:
    if raiz is None and director_chat.en_pruebas():
        return
    ruta = _archivo_canal_jsonl(canal_clave, raiz=raiz)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(registro, ensure_ascii=False) + "\n")


def sincronizar_desde_hermes(
    estado: Dict[str, Any],
    sesion_hermes: Optional[str],
    cfg: Optional[Dict[str, Any]] = None,
    db_path: Optional[str] = None,
    chat_id_telegram: Optional[str] = None,
    raiz: Optional[Path] = None,
    publicar_fn: Optional[Callable[..., Any]] = None,
) -> int:
    """Importa mensajes nuevos de la sesión Hermes principal a `director_chat`.

    En la primera ejecución sin cursor (`hermes_sync_ultimo_id`) solo fija el cursor al máximo
    actual para no re-inundar Genesis con historial antiguo.
    """
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("hermes", True):
        return 0
    if db_path is None and (director_chat.en_pruebas() or raiz is not None):
        return 0
    ruta_db = Path(db_path or DB_HERMES_DEFECTO)
    if not ruta_db.exists():
        return 0

    if chat_id_telegram is None and db_path is None:
        _, cid = leer_telegram_canal("general")
    else:
        cid = str(chat_id_telegram or "").strip()
    incluir_tg = bool(cid) and bool(sync_cfg.get("telegram", True))
    sid = str(sesion_hermes or "").strip()
    if not sid and not incluir_tg:
        return 0

    conds: List[str] = []
    params: List[Any] = []
    if sid:
        conds.append("s.id = ?")
        params.append(sid)
    if incluir_tg:
        conds.append("(s.source = 'telegram' AND CAST(s.chat_id AS TEXT) = ?)")
        params.append(cid)
    where_sesiones = "(" + " OR ".join(conds) + ")"

    try:
        con = sqlite3.connect(f"file:{ruta_db}?mode=ro", uri=True, timeout=2.0)
    except sqlite3.Error:
        return 0

    try:
        con.row_factory = sqlite3.Row
        if estado.get("hermes_sync_ultimo_id") is None:
            fila_max = con.execute(
                f"SELECT COALESCE(MAX(m.id), 0) AS max_id FROM messages m "
                f"JOIN sessions s ON m.session_id = s.id WHERE {where_sesiones}",
                params,
            ).fetchone()
            estado["hermes_sync_ultimo_id"] = int(fila_max["max_id"] if fila_max else 0)
            return 0

        ultimo_id = int(estado.get("hermes_sync_ultimo_id") or 0)
        cols_msg = {
            str(r[1])
            for r in con.execute("PRAGMA table_info(messages)").fetchall()
        }
        filtro_tools = (
            "AND (m.role = 'user' OR m.tool_calls IS NULL OR TRIM(CAST(m.tool_calls AS TEXT)) IN ('', '[]', 'null')) "
            if "tool_calls" in cols_msg
            else ""
        )
        sel_pmid = ", m.platform_message_id" if "platform_message_id" in cols_msg else ""
        filas = con.execute(
            f"SELECT m.id, m.session_id, m.role, m.content{sel_pmid}, s.source, s.model "
            f"FROM messages m JOIN sessions s ON m.session_id = s.id "
            f"WHERE m.id > ? AND {where_sesiones} AND m.role IN ('user', 'assistant') "
            f"{filtro_tools}"
            f"ORDER BY m.id ASC LIMIT 30",
            [ultimo_id, *params],
        ).fetchall()
    except sqlite3.Error:
        return 0
    finally:
        con.close()

    if not filas:
        return 0

    recientes = director_chat.leer(limite=50, raiz=raiz)
    huellas_recientes = {
        (r.get("rol"), _norm_dedupe(_quitar_prefijo_etiqueta(r.get("texto") or "")))
        for r in recientes
        if isinstance(r, dict) and r.get("rol") in ("alex", "director")
    }
    pub = publicar_fn or director_chat.publicar
    importados = 0
    tras_eco = set(estado.get("hermes_tras_eco") or [])
    for f in filas:
        estado["hermes_sync_ultimo_id"] = max(int(estado.get("hermes_sync_ultimo_id") or 0), int(f["id"]))
        contenido = str(f["content"] or "").strip()
        pmid = f["platform_message_id"] if "platform_message_id" in f.keys() else ""
        # CAN0102A: la respuesta a un encargo interno tampoco es una respuesta del canal (salía «- lanzar ola… · `orden`»).
        es_user = f["role"] == "user"
        if es_user and contenido:
            (tras_eco.add if es_eco_interno(contenido) else tras_eco.discard)(str(f["session_id"]))
            estado["hermes_tras_eco"] = sorted(tras_eco)[-60:]
        if _es_fila_espejada_hermes(pmid, contenido):
            continue
        if not contenido or es_eco_interno(contenido) or (not es_user and str(f["session_id"]) in tras_eco):
            continue
        rol = "alex" if es_user else "director"
        if (rol, _norm_dedupe(contenido)) in huellas_recientes:
            continue
        canal_origen = "telegram" if f["source"] == "telegram" else "hermes"
        modelo = None if es_user else ("hermes/" + str(f["model"] or "predeterminado").split("/", 1)[-1])
        pub(
            contenido,
            de="alex" if es_user else canal_origen,
            rol=rol,
            tipo="mensaje" if es_user else "respuesta",
            canal=canal_origen,
            canales=["antigravity", "claude-cowork"] if es_user else None,
            modelo=modelo,
            raiz=raiz,
            sintesis=not es_user,
        )
        huellas_recientes.add((rol, _norm_dedupe(contenido)))
        importados += 1
    return importados


def sincronizar_canal_secundario_hermes(
    canal_clave: str,
    sesion_hermes: Optional[str],
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    db_path: Optional[str] = None,
    chat_id_telegram: Optional[str] = None,
    raiz: Optional[Path] = None,
    enviar_tg: bool = False,
    enviar_fn: Optional[Callable[[str, str, str], Tuple[bool, str]]] = None,
    orden_fn: Optional[Callable[..., Optional[str]]] = None,
) -> int:
    """Sincroniza la sesión Hermes de `general`, `audiovisual` o `contactos` hacia `director/<canal>.jsonl`."""
    if canal_clave not in ("general", "audiovisual", "contactos"):
        return 0
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("hermes", True):
        return 0
    if db_path is None and (director_chat.en_pruebas() or raiz is not None):
        return 0
    ruta_db = Path(db_path or DB_HERMES_DEFECTO)
    if not ruta_db.exists():
        return 0

    sid = str(sesion_hermes or "").strip()
    cid = str(chat_id_telegram or "").strip()
    if not sid and not cid:
        return 0

    conds: List[str] = []
    params: List[Any] = []
    if sid:
        conds.append("s.id = ?")
        params.append(sid)
    if cid:
        conds.append("(s.source = 'telegram' AND CAST(s.chat_id AS TEXT) = ?)")
        params.append(cid)
    where_sesiones = "(" + " OR ".join(conds) + ")"
    cursor_key = f"hermes_sync_{canal_clave}_ultimo_id"

    try:
        con = sqlite3.connect(f"file:{ruta_db}?mode=ro", uri=True, timeout=2.0)
    except sqlite3.Error:
        return 0

    try:
        con.row_factory = sqlite3.Row
        if estado.get(cursor_key) is None:
            fila_max = con.execute(
                f"SELECT COALESCE(MAX(m.id), 0) AS max_id FROM messages m "
                f"JOIN sessions s ON m.session_id = s.id WHERE {where_sesiones}",
                params,
            ).fetchone()
            estado[cursor_key] = int(fila_max["max_id"] if fila_max else 0)
            return 0

        ultimo_id = int(estado.get(cursor_key) or 0)
        cols_msg = {
            str(r[1])
            for r in con.execute("PRAGMA table_info(messages)").fetchall()
        }
        filtro_tools = (
            "AND (m.role = 'user' OR m.tool_calls IS NULL OR TRIM(CAST(m.tool_calls AS TEXT)) IN ('', '[]', 'null')) "
            if "tool_calls" in cols_msg
            else ""
        )
        sel_pmid = ", m.platform_message_id" if "platform_message_id" in cols_msg else ""
        filas = con.execute(
            f"SELECT m.id, m.session_id, m.role, m.content{sel_pmid}, s.source, s.model "
            f"FROM messages m JOIN sessions s ON m.session_id = s.id "
            f"WHERE m.id > ? AND {where_sesiones} AND m.role IN ('user', 'assistant') "
            f"{filtro_tools}"
            f"ORDER BY m.id ASC LIMIT 30",
            [ultimo_id, *params],
        ).fetchall()
    except sqlite3.Error:
        return 0
    finally:
        con.close()

    if not filas:
        return 0

    ruta_jsonl = _archivo_canal_jsonl(canal_clave, raiz=raiz)
    recientes = _leer_jsonl_canal(ruta_jsonl, limite=60)
    huellas = {
        (r.get("rol"), _norm_dedupe(_quitar_prefijo_etiqueta(r.get("texto") or "")))
        for r in recientes
    }
    importados = 0
    tras_eco = set(estado.get("hermes_tras_eco") or [])
    for f in filas:
        estado[cursor_key] = max(int(estado.get(cursor_key) or 0), int(f["id"]))
        contenido = traducir_aviso_hermes(director_chat.tachar(str(f["content"] or "").strip()))
        pmid = f["platform_message_id"] if "platform_message_id" in f.keys() else ""
        # CAN0102A: la respuesta a un encargo interno tampoco es una respuesta del canal (salía «- lanzar ola… · `orden`»).
        es_user = f["role"] == "user"
        if es_user and contenido:
            (tras_eco.add if es_eco_interno(contenido) else tras_eco.discard)(str(f["session_id"]))
            estado["hermes_tras_eco"] = sorted(tras_eco)[-60:]
        if _es_fila_espejada_hermes(pmid, contenido):
            continue
        if not contenido or es_eco_interno(contenido) or (not es_user and str(f["session_id"]) in tras_eco):
            continue
        rol = "alex" if es_user else "director"
        if (rol, _norm_dedupe(contenido)) in huellas:
            continue
        origen = "telegram" if f["source"] == "telegram" else "hermes"
        registro = {
            "id": f"{canal_clave[:3]}-h{f['id']}",
            "t": round(time.time(), 3),
            "de": "alex" if es_user else origen,
            "rol": rol,
            "tipo": "mensaje" if es_user else "respuesta",
            "canal": origen,
            "modelo": None if es_user else ("hermes/" + str(f["model"] or "predeterminado").split("/", 1)[-1]),
            "texto": contenido,
        }
        _escribir_jsonl_canal(canal_clave, registro, raiz=raiz)
        huellas.add((rol, _norm_dedupe(contenido)))
        importados += 1

        if es_user and origen == "telegram":
            atender = orden_fn or atender_orden_director
            respuesta = atender(contenido, canal=canal_clave, medio="telegram")
            if respuesta:
                pref = f"{nombre_de_canal(canal_clave, cargar_canales_direccion())} · Director"
                enviar_telegram_canal(
                    canal_clave, respuesta, prefijo=pref, enviar_fn=enviar_fn, es_respuesta=True
                )

        if enviar_tg and not es_user and sync_cfg.get("telegram", True):
            pref = f"{nombre_de_canal(canal_clave, cargar_canales_direccion())} · Hermes"
            enviar_telegram_canal(canal_clave, contenido, prefijo=pref, enviar_fn=enviar_fn)
    return importados


# (DIR1126A, 26-11) Avisos de sistema de Hermes que llegaban en inglés y sin contexto a los canales.
AVISOS_HERMES = {
    "this turn did not complete. some actions may already have run; verify their effects before resending.":
        "Hermes no terminó ese turno (se cortó). Puede que alguna acción ya se hiciera: revísalo antes de pedirlo otra vez.",
}


def traducir_aviso_hermes(texto: str) -> str:
    """PURA. Cambia un aviso de sistema conocido de Hermes por su versión en español; lo demás, igual."""
    clave = " ".join(str(texto or "").split()).lower()
    return AVISOS_HERMES.get(clave, texto)


# ─── DIR1121B: Sincronización desde log del bot A1 (@StarSeed_Design_bot) ──────────────


def sincronizar_desde_a1_audiovisual(
    estado: Dict[str, Any],
    log_a1_path: str,
    raiz: Optional[Path] = None,
    cfg: Optional[Dict[str, Any]] = None,
) -> int:
    """Lee el log JSONL del bot A1 y vuelca mensajes nuevos a `director/audiovisual.jsonl`.

    El log del A1 se genera en `peticiones_telegram.py` y se accede vía el túnel SSH
    (puerto reenviado) o copiando el archivo. Cada entrada tiene un `id` estable.
    """
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("a1_audiovisual", True):
        return 0

    ruta_log = Path(os.path.expanduser(log_a1_path))
    if not ruta_log.exists():
        return 0

    try:
        lineas = ruta_log.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return 0

    if not lineas:
        return 0

    # Cursor de mensajes ya importados
    k_vistos = "a1_audiovisual_vistos"
    vistos: set[str] = set(estado.get(k_vistos) or [])

    # Leer mensajes existentes en audiovisual.jsonl para deduplicar también por huella
    ruta_av = _archivo_canal_jsonl("audiovisual", raiz=raiz)
    existentes = _leer_jsonl_canal(ruta_av, limite=200)
    huellas_existentes = {
        (r.get("de"), _norm_dedupe(r.get("texto") or ""))
        for r in existentes
        if isinstance(r, dict) and r.get("texto")
    }

    importados = 0
    nuevos_vistos: List[str] = []

    for linea in lineas:
        linea = linea.strip()
        if not linea:
            continue
        try:
            reg = json.loads(linea)
        except json.JSONDecodeError:
            continue
        if not isinstance(reg, dict):
            continue

        msg_id = str(reg.get("id") or "").strip()
        if not msg_id or msg_id in vistos:
            continue

        texto = str(reg.get("texto") or "").strip()
        # Las tarjetas que salieron de aquí ya están en el historial: importarlas sería un eco.
        if not texto or _es_tecnico(texto) or (reg.get("direccion") == "saliente" and _es_tarjeta_propia(texto)):
            vistos.add(msg_id)
            nuevos_vistos.append(msg_id)
            continue

        de = str(reg.get("de") or "").strip().lower()
        direccion = str(reg.get("direccion") or "").strip().lower()

        # Dedupe por huella (origen + texto)
        huella = (de, _norm_dedupe(texto))
        if huella in huellas_existentes:
            vistos.add(msg_id)
            nuevos_vistos.append(msg_id)
            continue

        # Determinar rol y tipo según dirección
        if direccion == "entrante":
            rol = "alex"
            tipo = "mensaje"
        else:
            rol = "director"
            tipo = "respuesta"

        t_real = reg.get("t")
        t_val = round(float(t_real), 3) if isinstance(t_real, (int, float)) and float(t_real) > 0 else round(time.time(), 3)
        registro = {
            "id": f"av-a1-{int(t_val * 1000)}-{uuid.uuid4().hex[:6]}",
            "t": t_val,
            "de": de,
            "rol": rol,
            "tipo": tipo,
            "canal": "telegram-a1",
            "texto": director_chat.tachar(texto),
        }
        _escribir_jsonl_canal("audiovisual", registro, raiz=raiz)
        huellas_existentes.add(huella)
        vistos.add(msg_id)
        nuevos_vistos.append(msg_id)
        importados += 1

    if nuevos_vistos:
        estado[k_vistos] = list(vistos)[-1000:]

    return importados


def _epoch_segundos_de_reg(reg: Dict[str, Any]) -> float:
    try:
        ep = float(director_chat._epoch_de(reg) or 0.0)
    except Exception:  # noqa: BLE001
        ep = 0.0
    if ep > 1e11:
        ep /= 1000.0
    if ep > 0:
        return ep
    crudo_t = reg.get("t")
    if isinstance(crudo_t, (int, float)) and crudo_t > 0:
        return float(crudo_t) / 1000.0 if crudo_t > 1e11 else float(crudo_t)
    return time.time()


def _elegible_para_hermes(canal_clave: str, reg: Any) -> bool:
    if not isinstance(reg, dict) or reg.get("tipo") == "entrega":
        return False
    ident = str(reg.get("id") or "").strip()
    texto = str(reg.get("texto") or "").strip()
    if not ident or not texto or es_eco_interno(texto):
        return False
    canal = str(reg.get("canal") or "").strip().lower()
    if canal == "hermes" or ident.startswith(("md-h", "gen-h", "aud-h")):
        return False
    if canal_clave in ("general", "audiovisual"):
        return True
    tipo = str(reg.get("tipo") or "").strip().lower()
    de = str(reg.get("de") or "").strip().lower()
    if tipo in ("mensaje", "respuesta"):
        return True
    if canal in (
        "antigravity",
        "telegram",
        "director-presidente",
        "metagenesis",
        "claude-cowork",
        "claude-mac",
        "codex",
        "chatgpt",
        "astraura",
        "genesis-web",
        "ide",
        "terminal",
    ):
        return True
    return de in (
        "alex",
        "antigravity",
        "director-presidente",
        "presidente",
        "claude-cowork",
        "claude-mac",
        "codex",
        "chatgpt",
        "telegram",
    )


def _prefijo_origen_hermes(reg: Dict[str, Any], texto_limpio: str) -> str:
    if texto_limpio.lstrip().startswith("["):
        return ""
    de = str(reg.get("de") or "").strip().lower()
    canal = str(reg.get("canal") or "").strip().lower()
    rol = str(reg.get("rol") or "").strip().lower()
    if rol == "alex" or de == "alex":
        if canal in _ETIQUETAS_CANAL:
            return f"[{_ETIQUETAS_CANAL[canal]} · Maggasukha] "
        if canal == "telegram":
            return "[Telegram · Maggasukha] "
        return "[MetaGenesis · Maggasukha] "
    if de == "telegram" or canal == "telegram":
        return "[Telegram] "
    etiqueta = _ETIQUETAS_CANAL.get(de) or _ETIQUETAS_CANAL.get(canal) or str(reg.get("de") or "MetaGenesis")
    return f"[{etiqueta}] "


def espejar_hacia_hermes(
    canal_clave: str,
    registros: Iterable[Dict[str, Any]],
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    db_path: Optional[str] = None,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
    max_inicial: int = 25,
    raiz: Optional[Path] = None,
) -> int:
    """Espeja mensajes completos de `principal`, `general` o `audiovisual` hacia `~/.hermes/state.db`."""
    if canal_clave not in CANALES_ESPECIALIZADOS:
        return 0
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("hermes", True):
        return 0
    if db_path is None and (director_chat.en_pruebas() or raiz is not None):
        return 0

    mapa = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    sid = str((mapa.get(canal_clave) or {}).get("hermes_sesion") or "").strip()
    if not sid:
        return 0
    ruta_db = Path(os.path.expanduser(db_path or DB_HERMES_DEFECTO))
    if not ruta_db.exists():
        return 0

    elegibles = [r for r in registros if _elegible_para_hermes(canal_clave, r)]
    if not elegibles:
        return 0

    k_vistos = f"hermes_espejo_{canal_clave}_vistos"
    k_epoch = f"hermes_espejo_{canal_clave}_ultimo_epoch"
    es_inicial = k_vistos not in estado

    vistos_ordenados: List[str] = []
    vistos_set = set()
    for x in estado.get(k_vistos) or []:
        sx = str(x or "")
        if sx and sx not in vistos_set:
            vistos_set.add(sx)
            vistos_ordenados.append(sx)

    if es_inicial and max_inicial > 0 and len(elegibles) > max_inicial:
        for antiguo in elegibles[:-max_inicial]:
            aid = str(antiguo.get("id") or "")
            if aid and aid not in vistos_set:
                vistos_set.add(aid)
                vistos_ordenados.append(aid)
        candidatos = elegibles[-max_inicial:]
    else:
        candidatos = [r for r in elegibles if str(r.get("id") or "") not in vistos_set]

    if not candidatos:
        estado[k_vistos] = vistos_ordenados[-500:]
        return 0

    try:
        con = sqlite3.connect(str(ruta_db), timeout=5.0)
    except sqlite3.Error:
        return 0

    escritos = 0
    max_ts = float(estado.get(k_epoch) or 0.0)
    try:
        con.execute("PRAGMA busy_timeout = 5000")
        con.execute("BEGIN IMMEDIATE")
        existe = con.execute("SELECT 1 FROM sessions WHERE id = ?", (sid,)).fetchone()
        if not existe:
            con.rollback()
            return 0

        cols_msg = {str(r[1]) for r in con.execute("PRAGMA table_info(messages)").fetchall()}
        cols_ses = {str(r[1]) for r in con.execute("PRAGMA table_info(sessions)").fetchall()}

        pmids_db = set()
        if "platform_message_id" in cols_msg:
            for row in con.execute(
                "SELECT platform_message_id FROM messages WHERE session_id = ? AND platform_message_id LIKE 'mg-sync:%'",
                (sid,),
            ).fetchall():
                if row[0]:
                    pmids_db.add(str(row[0]))

        huellas_db = set()
        for r_role, r_content in con.execute(
            "SELECT role, content FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT 40",
            (sid,),
        ).fetchall():
            huellas_db.add((str(r_role or ""), _norm_dedupe(_quitar_prefijo_etiqueta(str(r_content or "")))))

        for reg in candidatos:
            ident = str(reg.get("id") or "")
            if not ident or ident in vistos_set:
                continue
            pmid = f"mg-sync:{canal_clave}:{ident}"
            if pmid in pmids_db:
                vistos_set.add(ident)
                vistos_ordenados.append(ident)
                continue

            limpio = director_chat.tachar(str(reg.get("texto") or "").strip())
            if not limpio:
                vistos_set.add(ident)
                vistos_ordenados.append(ident)
                continue

            es_user = (
                str(reg.get("rol") or "").lower() == "alex"
                or str(reg.get("de") or "").lower() == "alex"
                or (
                    str(reg.get("tipo") or "").lower() == "mensaje"
                    and str(reg.get("de") or "").lower() == "telegram"
                )
            )
            role_sql = "user" if es_user else "assistant"
            huella = (role_sql, _norm_dedupe(_quitar_prefijo_etiqueta(limpio)))
            if huella in huellas_db:
                vistos_set.add(ident)
                vistos_ordenados.append(ident)
                continue

            contenido_final = f"{_prefijo_origen_hermes(reg, limpio)}{limpio}"
            ts = _epoch_segundos_de_reg(reg)
            campos = ["session_id", "role", "content"]
            vals: List[Any] = [sid, role_sql, contenido_final]
            if "timestamp" in cols_msg:
                campos.append("timestamp")
                vals.append(ts)
            if "platform_message_id" in cols_msg:
                campos.append("platform_message_id")
                vals.append(pmid)
            if "observed" in cols_msg:
                campos.append("observed")
                vals.append(0)
            if "active" in cols_msg:
                campos.append("active")
                vals.append(1)

            placeholders = ", ".join("?" for _ in campos)
            con.execute(f"INSERT INTO messages ({', '.join(campos)}) VALUES ({placeholders})", vals)
            escritos += 1
            if ts > max_ts:
                max_ts = ts
            pmids_db.add(pmid)
            huellas_db.add(huella)
            vistos_set.add(ident)
            vistos_ordenados.append(ident)

        if escritos > 0:
            sets: List[str] = []
            uvals: List[Any] = []
            if "message_count" in cols_ses:
                filtro_act = " AND active = 1" if "active" in cols_msg else ""
                sets.append(f"message_count = (SELECT COUNT(*) FROM messages WHERE session_id = ?{filtro_act})")
                uvals.append(sid)
            if "ended_at" in cols_ses:
                sets.append("ended_at = NULL")
            if "last_activity_at" in cols_ses:
                sets.append("last_activity_at = MAX(COALESCE(last_activity_at, 0), ?)")
                uvals.append(max_ts or time.time())
            if "transcript_revision" in cols_ses:
                sets.append("transcript_revision = COALESCE(transcript_revision, 0) + 1")
            if sets:
                uvals.append(sid)
                con.execute(f"UPDATE sessions SET {', '.join(sets)} WHERE id = ?", uvals)
        con.commit()
    except sqlite3.Error:
        try:
            con.rollback()
        except sqlite3.Error:
            pass
        return 0
    finally:
        con.close()

    estado[k_vistos] = vistos_ordenados[-500:]
    if max_ts > 0:
        estado[k_epoch] = max_ts
    return escritos


def carpeta_chat_antigravity(chat_id: str, brain_dir: Optional[str] = None) -> Path:
    """RES0101C: un chat creado en el IDE vive en `antigravity/`; uno creado con `agy`, en `antigravity-cli/`."""
    bases = [brain_dir] if brain_dir else ["~/.gemini/antigravity/brain", "~/.gemini/antigravity-cli/brain"]
    rutas = [Path(os.path.expanduser(b)) / chat_id for b in bases]
    return next((r for r in rutas if r.exists()), rutas[0])


def _limpiar_texto_antigravity(texto: str) -> str:
    txt = str(texto or "").strip()
    txt = re.sub(r"<CONTEXT_SUMMARY>.*?</CONTEXT_SUMMARY>", "", txt, flags=re.S)
    txt = re.sub(r"</?USER_REQUEST>", "", txt)
    return txt.strip()


def _leer_contenido_completo_antigravity(linea_idx: int, registro: Dict[str, Any], lineas_full: List[str]) -> str:
    if "content" in (registro.get("truncated_fields") or ()) and 0 <= linea_idx < len(lineas_full):
        try:
            full_reg = json.loads(lineas_full[linea_idx])
            if isinstance(full_reg, dict) and isinstance(full_reg.get("content"), str):
                return full_reg["content"]
        except (ValueError, json.JSONDecodeError):
            pass
    return str(registro.get("content") or "")


def sincronizar_desde_antigravity(
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
    raiz: Optional[Path] = None,
    brain_dir: Optional[str] = None,
    max_inicial: int = 12,
    publicar_fn: Optional[Callable[..., Any]] = None,
) -> int:
    """Sincroniza turnos de usuario y respuestas finales del chat `antigravity_chat_id`."""
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("antigravity", True):
        return 0
    if brain_dir is None and (director_chat.en_pruebas() or raiz is not None):
        return 0

    mapa = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    chat_id = str((mapa.get("principal") or {}).get("antigravity_chat_id") or "").strip()
    if not chat_id:
        return 0

    logs_dir = carpeta_chat_antigravity(chat_id, brain_dir) / ".system_generated" / "logs"
    ruta_compact = logs_dir / "transcript.jsonl"
    if not ruta_compact.exists():
        return 0
    ruta_full = logs_dir / "transcript_full.jsonl"

    try:
        lineas_compact = ruta_compact.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return 0
    try:
        lineas_full = ruta_full.read_text(encoding="utf-8", errors="replace").splitlines() if ruta_full.exists() else []
    except OSError:
        lineas_full = []

    es_inicial = (
        "antigravity_sync_linea" not in estado
        or str(estado.get("antigravity_sync_chat_id") or "") != chat_id
    )
    desde = 0 if es_inicial else max(0, min(int(estado.get("antigravity_sync_linea") or 0), len(lineas_compact)))
    pasos_vistos = set() if es_inicial else {str(x) for x in (estado.get("antigravity_sync_steps") or [])}
    pasos_lista = [] if es_inicial else [str(x) for x in (estado.get("antigravity_sync_steps") or [])]

    turnos: List[Dict[str, Any]] = []
    # DIR1201D: las respuestas a un turno que mandó el propio presidente ya salieron por el canal.
    tras_eco = bool(estado.get("antigravity_tras_eco")) and not es_inicial
    for idx in range(desde, len(lineas_compact)):
        cruda = lineas_compact[idx].strip()
        if not cruda:
            continue
        try:
            d = json.loads(cruda)
        except json.JSONDecodeError:
            continue
        if not isinstance(d, dict):
            continue
        paso = str(d.get("step_index") if d.get("step_index") is not None else f"l{idx}")
        if paso in pasos_vistos:
            continue
        tipo_ev = str(d.get("type") or "")
        fuente_ev = str(d.get("source") or "")
        if tipo_ev == "USER_INPUT" and fuente_ev == "USER_EXPLICIT":
            bruto = _leer_contenido_completo_antigravity(idx, d, lineas_full)
            limpio = director_chat.tachar(_limpiar_texto_antigravity(bruto))
            tras_eco = bool(limpio) and es_eco_interno(limpio)
            if not limpio or tras_eco:
                continue
            turnos.append({
                "paso": paso,
                "de": "alex",
                "rol": "alex",
                "tipo": "mensaje",
                "sintesis": False,
                "modelo": None,
                "texto": limpio,
            })
        elif tipo_ev == "PLANNER_RESPONSE" and not d.get("tool_calls"):
            if tras_eco:
                continue
            bruto = _leer_contenido_completo_antigravity(idx, d, lineas_full)
            limpio = director_chat.tachar(bruto.strip())
            if not limpio or es_eco_interno(limpio):
                continue
            modelo_crudo = str(d.get("model") or "").strip()
            turnos.append({
                "paso": paso,
                "de": "antigravity",
                "rol": "director",
                "tipo": "respuesta",
                "sintesis": True,
                "modelo": f"antigravity/{modelo_crudo}" if modelo_crudo else None,
                "texto": limpio,
            })

    estado["antigravity_sync_chat_id"] = chat_id
    estado["antigravity_sync_linea"] = len(lineas_compact)
    estado["antigravity_tras_eco"] = tras_eco

    if not turnos:
        estado["antigravity_sync_steps"] = pasos_lista[-300:]
        return 0

    for t in turnos:
        p_id = t["paso"]
        if p_id not in pasos_vistos:
            pasos_vistos.add(p_id)
            pasos_lista.append(p_id)
    estado["antigravity_sync_steps"] = pasos_lista[-300:]

    if es_inicial and max_inicial > 0:
        turnos = turnos[-max_inicial:]
        corte_tg = max(0, len(turnos) - 2)
        for i, t in enumerate(turnos):
            t["solo_historial"] = i < corte_tg
    else:
        for t in turnos:
            t["solo_historial"] = False

    recientes = director_chat.leer(limite=80, raiz=raiz)
    huellas = {
        (r.get("rol"), _norm_dedupe(_quitar_prefijo_etiqueta(r.get("texto") or "")))
        for r in recientes
        if isinstance(r, dict) and r.get("rol") in ("alex", "director")
    }
    pub = publicar_fn or director_chat.publicar
    importados = 0
    for t in turnos:
        h = (t["rol"], _norm_dedupe(t["texto"]))
        if h in huellas:
            continue
        try:
            pub(
                t["texto"],
                de=t["de"],
                rol=t["rol"],
                tipo=t["tipo"],
                canal="antigravity",
                canales=None,
                modelo=t["modelo"],
                raiz=raiz,
                sintesis=t["sintesis"],
                solo_historial=t["solo_historial"],
            )
        except TypeError:
            pub(
                t["texto"],
                de=t["de"],
                rol=t["rol"],
                tipo=t["tipo"],
                canal="antigravity",
                canales=None,
                modelo=t["modelo"],
                raiz=raiz,
                sintesis=t["sintesis"],
            )
        huellas.add(h)
        importados += 1
    return importados


def _sanear_archivos_adjuntos(archivos: Optional[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    """PURA. Limpia y acota los adjuntos de un mensaje de MetaGenesis."""
    if not archivos or not isinstance(archivos, list):
        return []
    salida: List[Dict[str, Any]] = []
    for item in archivos[:24]:
        if not isinstance(item, dict):
            continue
        nombre = str(item.get("nombre") or "").strip()[:180]
        if not nombre:
            continue
        limpio: Dict[str, Any] = {"nombre": director_chat.tachar(nombre)}
        for k in (
            "formato",
            "categoria_media",
            "mime",
            "ruta_capa",
            "ruta_local",
            "url_biblioteca",
            "url_visor",
            "url_preview",
            "url_drive",
            "version",
        ):
            v = item.get(k)
            if isinstance(v, str) and v.strip():
                limpio[k] = director_chat.tachar(v.strip())[:1000]
        if isinstance(item.get("tamano"), (int, float)) and int(item["tamano"]) >= 0:
            limpio["tamano"] = int(item["tamano"])
        extracto = item.get("extracto")
        if isinstance(extracto, str) and extracto.strip():
            limpio["extracto"] = director_chat.tachar(extracto.strip())[:1200]
        herrs = item.get("herramientas_abiertas")
        if isinstance(herrs, list):
            limpias_h = [director_chat.tachar(str(h).strip())[:60] for h in herrs[:6] if str(h).strip()]
            if limpias_h:
                limpio["herramientas_abiertas"] = limpias_h
        versiones = item.get("versiones")
        if isinstance(versiones, list):
            limpias_v = []
            for ver in versiones[:6]:
                if isinstance(ver, dict) and ver.get("etiqueta"):
                    limpias_v.append({
                        "etiqueta": director_chat.tachar(str(ver["etiqueta"])[:60]),
                        **({"url_preview": director_chat.tachar(str(ver["url_preview"])[:600])} if isinstance(ver.get("url_preview"), str) else {}),
                        **({"url_biblioteca": director_chat.tachar(str(ver["url_biblioteca"])[:600])} if isinstance(ver.get("url_biblioteca"), str) else {}),
                    })
            if limpias_v:
                limpio["versiones"] = limpias_v
        salida.append(limpio)
    return salida


def _sanear_metadatos_entrega(
    contexto: Optional[Dict[str, Any]],
    nodos_sync: Optional[List[Dict[str, Any]]],
    capa_permisos: Optional[Dict[str, Any]],
    respuesta_a: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """PURA. Limpia metadatos estructurados de contexto, nodos y permisos para MetaGenesis."""
    extra: Dict[str, Any] = {}
    if isinstance(contexto, dict) and contexto:
        ctx = {}
        for k in ("proyecto", "paso", "parte", "plan", "estado", "resumen", "version"):
            v = contexto.get(k)
            if isinstance(v, (str, int, float)):
                ctx[k] = director_chat.tachar(str(v).strip())[:240]
        if ctx:
            extra["contexto"] = ctx
    if isinstance(nodos_sync, list) and nodos_sync:
        nodos = []
        for n in nodos_sync[:8]:
            if isinstance(n, dict) and n.get("nodo"):
                nodos.append({
                    "nodo": director_chat.tachar(str(n["nodo"])[:60]),
                    "estado": director_chat.tachar(str(n.get("estado") or "desconocido")[:40]),
                    **({"detalle": director_chat.tachar(str(n["detalle"])[:140])} if isinstance(n.get("detalle"), str) and n["detalle"].strip() else {}),
                })
        if nodos:
            extra["nodos_sync"] = nodos
    if isinstance(capa_permisos, dict) and capa_permisos:
        perm = {}
        for k in ("capa", "visibilidad", "acceso", "propietario", "ruta_raiz"):
            v = capa_permisos.get(k)
            if isinstance(v, str) and v.strip():
                perm[k] = director_chat.tachar(v.strip())[:180]
        if perm:
            extra["capa_permisos"] = perm
    if isinstance(respuesta_a, dict) and (respuesta_a.get("mensaje_id") or respuesta_a.get("archivo")):
        resp = {}
        for k in ("mensaje_id", "archivo", "version", "accion"):
            v = respuesta_a.get(k)
            if isinstance(v, str) and v.strip():
                resp[k] = director_chat.tachar(v.strip())[:200]
        if resp:
            extra["respuesta_a"] = resp
    return extra


def _replicar_buzon_a1(reg: Dict[str, Any]) -> None:
    """Añade una línea al buzón del A1 sin bloquear ni romper si el túnel SSH no responde."""
    try:
        import oracle_nodo as O
        linea = json.dumps(reg, ensure_ascii=False) + "\n"
        O.ssh(
            "sudo -u starseed bash -c 'mkdir -p ~/.starseed/produccion && cat >> ~/.starseed/produccion/buzon-director.jsonl'",
            entrada=linea,
            timeout=15,
        )
    except Exception:
        pass


def _enrutar_pedido_audiovisual(
    texto: str,
    origen: str,
    msg_id: str,
    raiz: Optional[Path] = None,
    buzon_ruta: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Si un mensaje de Maggasukha en `audiovisual` es un pedido de trabajo, lo encola en dirección."""
    if canal_direccion is None or not canal_direccion.es_pedido_de_trabajo(texto):
        return None
    ruta = buzon_ruta or (str(Path(raiz) / "starseed_memory_root" / "produccion" / "buzon-director.jsonl") if raiz else None)
    reg = canal_direccion.al_buzon(
        texto,
        origen=origen or "metagenesis",
        pid=msg_id,
        motivo="pedido desde MetaGenesis",
        ruta=ruta,
    )
    if raiz is None and buzon_ruta is None and not director_chat.en_pruebas():
        _replicar_buzon_a1(reg)
    return reg


def sincronizar_antigravity_canal_secundario(
    canal_clave: str,
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
    raiz: Optional[Path] = None,
    brain_dir: Optional[str] = None,
    max_inicial: int = 8,
) -> int:
    """Sincroniza turnos de un chat Antigravity configurado en `canales_cfg[canal_clave].antigravity_chat_id`."""
    if canal_clave not in ("general", "audiovisual", "contactos"):
        return 0
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("antigravity", True):
        return 0
    if brain_dir is None and (director_chat.en_pruebas() or raiz is not None):
        return 0
    mapa = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    chat_id = str((mapa.get(canal_clave) or {}).get("antigravity_chat_id") or "").strip()
    if not chat_id:
        return 0

    logs_dir = carpeta_chat_antigravity(chat_id, brain_dir) / ".system_generated" / "logs"
    ruta_compact = logs_dir / "transcript.jsonl"
    if not ruta_compact.exists():
        return 0
    ruta_full = logs_dir / "transcript_full.jsonl"
    try:
        lineas_compact = ruta_compact.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return 0
    try:
        lineas_full = ruta_full.read_text(encoding="utf-8", errors="replace").splitlines() if ruta_full.exists() else []
    except OSError:
        lineas_full = []

    k_chat = f"antigravity_{canal_clave}_sync_chat_id"
    k_lin = f"antigravity_{canal_clave}_sync_linea"
    k_steps = f"antigravity_{canal_clave}_sync_steps"
    k_eco = f"antigravity_{canal_clave}_tras_eco"

    es_inicial = k_lin not in estado or str(estado.get(k_chat) or "") != chat_id
    desde = 0 if es_inicial else max(0, min(int(estado.get(k_lin) or 0), len(lineas_compact)))
    pasos_vistos = set() if es_inicial else {str(x) for x in (estado.get(k_steps) or [])}
    pasos_lista = [] if es_inicial else [str(x) for x in (estado.get(k_steps) or [])]

    turnos: List[Dict[str, Any]] = []
    tras_eco = bool(estado.get(k_eco)) and not es_inicial
    for idx in range(desde, len(lineas_compact)):
        cruda = lineas_compact[idx].strip()
        if not cruda:
            continue
        try:
            d = json.loads(cruda)
        except json.JSONDecodeError:
            continue
        if not isinstance(d, dict):
            continue
        paso = str(d.get("step_index") if d.get("step_index") is not None else f"l{idx}")
        if paso in pasos_vistos:
            continue
        tipo_ev = str(d.get("type") or "")
        fuente_ev = str(d.get("source") or "")
        if tipo_ev == "USER_INPUT" and fuente_ev == "USER_EXPLICIT":
            bruto = _leer_contenido_completo_antigravity(idx, d, lineas_full)
            limpio = director_chat.tachar(_limpiar_texto_antigravity(bruto))
            tras_eco = bool(limpio) and es_eco_interno(limpio)
            if not limpio or tras_eco:
                continue
            turnos.append({"paso": paso, "de": "alex", "texto": limpio})
        elif tipo_ev == "PLANNER_RESPONSE" and not d.get("tool_calls"):
            if tras_eco:
                continue
            bruto = _leer_contenido_completo_antigravity(idx, d, lineas_full)
            limpio = director_chat.tachar(bruto.strip())
            if not limpio or es_eco_interno(limpio):
                continue
            turnos.append({"paso": paso, "de": "antigravity", "texto": limpio})

    estado[k_chat] = chat_id
    estado[k_lin] = len(lineas_compact)
    estado[k_eco] = tras_eco
    if not turnos:
        estado[k_steps] = pasos_lista[-300:]
        return 0
    for t in turnos:
        if t["paso"] not in pasos_vistos:
            pasos_vistos.add(t["paso"])
            pasos_lista.append(t["paso"])
    estado[k_steps] = pasos_lista[-300:]
    if es_inicial and max_inicial > 0:
        turnos = turnos[-max_inicial:]

    existentes = _leer_jsonl_canal(_archivo_canal_jsonl(canal_clave, raiz=raiz), limite=120)
    huellas = {
        ("alex" if r.get("rol") == "alex" else "director", _norm_dedupe(r.get("texto") or ""))
        for r in existentes
        if isinstance(r, dict) and r.get("texto")
    }
    importados = 0
    for t in turnos:
        rol_h = "alex" if t["de"] == "alex" else "director"
        h = (rol_h, _norm_dedupe(t["texto"]))
        if h in huellas:
            continue
        publicar_en_canal_especializado(
            canal_clave,
            t["texto"],
            de=t["de"],
            origen="antigravity",
            enviar_telegram=not es_inicial,
            raiz=raiz,
            canales_cfg=mapa,
            enrutar_direccion=not es_inicial,
        )
        huellas.add(h)
        importados += 1
    return importados


def publicar_en_canal_especializado(
    canal_clave: str,
    texto: str,
    de: str = "alex",
    origen: str = "metagenesis",
    enviar_telegram: bool = True,
    raiz: Optional[Path] = None,
    enviar_fn: Optional[Callable[[str, str, str], Tuple[bool, str]]] = None,
    db_path: Optional[str] = None,
    espejar_hermes: Optional[bool] = None,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
    archivos: Optional[List[Dict[str, Any]]] = None,
    enrutar_direccion: bool = True,
    responder_entendi: bool = False,
    contexto: Optional[Dict[str, Any]] = None,
    nodos_sync: Optional[List[Dict[str, Any]]] = None,
    capa_permisos: Optional[Dict[str, Any]] = None,
    respuesta_a: Optional[Dict[str, Any]] = None,
    autor: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Publica un mensaje en `principal`, `general`, `audiovisual` o `contactos` y lo espeja al bot y Hermes."""
    if canal_clave not in CANALES_ESPECIALIZADOS:
        return {"ok": False, "canal": canal_clave, "detalle": "Canal no válido"}
    limpio = director_chat.tachar(str(texto or "").strip())
    if not limpio:
        return {"ok": False, "canal": canal_clave, "detalle": "Mensaje vacío"}

    rol = "alex" if de == "alex" else "director"
    tipo = "mensaje" if rol == "alex" else "respuesta"
    prefijo = nombre_de_canal(canal_clave, canales_cfg if canales_cfg is not None else cargar_canales_direccion())

    if canal_clave == "principal":
        canal_pub = origen if origen in director_chat.CANALES else "metagenesis"
        canal_val = canal_pub if canal_pub in director_chat.CANALES else "mando"
        destinos_principales = ["director-presidente", "antigravity", "claude-cowork"] if rol == "alex" else ["antigravity"]
        reg = director_chat.publicar(
            limpio,
            de=de,
            rol=rol,
            tipo=tipo,
            canal=canal_val,
            canales=destinos_principales,
            raiz=raiz,
        )
        msg_id = str((reg or {}).get("id") or "")
    else:
        msg_id = f"{canal_clave[:3]}-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
        adjuntos = _sanear_archivos_adjuntos(archivos)
        reg = {
            "id": msg_id,
            "t": round(time.time(), 3),
            "de": de,
            "rol": rol,
            "tipo": tipo,
            "canal": origen,
            "texto": limpio,
        }
        if adjuntos:
            reg["archivos"] = adjuntos
        if autor:
            reg["autor"] = autor  # quién escribe, certificado por el medio (CON1222F); nunca sale del texto
        reg.update(_sanear_metadatos_entrega(contexto, nodos_sync, capa_permisos, respuesta_a))
        _escribir_jsonl_canal(canal_clave, reg, raiz=raiz)

    # MGD1202: los pedidos de trabajo escritos desde MetaGenesis (o cualquier medio enlazado) entran directo al buzón
    # del director audiovisual; si responder_entendi=True, deja tarjeta de confirmación en el hilo de MetaGenesis.
    if canal_clave == "audiovisual" and rol == "alex" and enrutar_direccion:
        enrutado = _enrutar_pedido_audiovisual(limpio, origen, msg_id, raiz=raiz)
        if responder_entendi and enrutado is not None and canal_direccion is not None:
            respuesta_dir = canal_direccion.tarjeta_entendi(limpio, enrutado.get("analisis") or {})
            publicar_en_canal_especializado(
                "audiovisual",
                respuesta_dir,
                de="metagenesis-diseno",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
                enviar_fn=enviar_fn,
                db_path=db_path,
                espejar_hermes=espejar_hermes,
                canales_cfg=canales_cfg,
                enrutar_direccion=False,
                responder_entendi=False,
            )

    # DIR1121B: Dedupe para canal Audiovisual - si el mensaje ya vino del bot A1 (canal "telegram-a1"),
    # no reenviar por Telegram para evitar eco.
    tg_ok = False
    tg_det = "envío a Telegram desactivado"
    if enviar_telegram:
        chat_genesis = _obtener_chat_mando()
        if chat_genesis and _es_tecnico(limpio):
            # Contenido técnico: enviar a Genesis en lugar de canales de diseño.
            # Sin chat configurado no se envía a un chat vacío: sigue el canal normal.
            tg_ok, tg_det = enviar_telegram_canal(
                "mando", limpio, prefijo="[Maggasukha · Genesis]",
                token=None,
                chat_id=chat_genesis,
                enviar_fn=enviar_fn,
            )
        elif canal_clave == "audiovisual":
            # Verificar si ya existe en audiovisual.jsonl con canal="telegram-a1" y mismo texto
            ruta_av = _archivo_canal_jsonl("audiovisual", raiz=raiz)
            existentes = _leer_jsonl_canal(ruta_av, limite=100)
            huella_nueva = _norm_dedupe(limpio)
            ya_existe = any(
                isinstance(r, dict)
                and r.get("canal") == "telegram-a1"
                and _norm_dedupe(r.get("texto") or "") == huella_nueva
                for r in existentes
            )
            if ya_existe:
                tg_ok = True
                tg_det = "deduplicado: ya existe en log del bot A1"
            else:
                tg_ok, tg_det = enviar_telegram_canal(canal_clave, limpio, prefijo=prefijo, enviar_fn=enviar_fn)
        else:
            tg_ok, tg_det = enviar_telegram_canal(canal_clave, limpio, prefijo=prefijo, enviar_fn=enviar_fn)

    hermes_ok = False
    debe_espejar = espejar_hermes if espejar_hermes is not None else (
        db_path is not None or (raiz is None and not director_chat.en_pruebas())
    )
    if debe_espejar and isinstance(reg, dict):
        hermes_ok = espejar_hacia_hermes(
            canal_clave, [reg], {}, db_path=db_path, canales_cfg=canales_cfg, max_inicial=1, raiz=raiz
        ) > 0

    return {
        "ok": True,
        "id": msg_id,
        "canal": canal_clave,
        "telegram_ok": tg_ok,
        "hermes_ok": hermes_ok,
        "detalle": tg_det,
    }


def sincronizar_todos_los_canales(
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    raiz: Optional[Path] = None,
    db_path: Optional[str] = None,
    canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None,
    brain_dir: Optional[str] = None,
) -> Dict[str, int]:
    """Ejecuta una pasada bidireccional para `principal`, `general`, `audiovisual`, `contactos` y Antigravity."""
    mapa = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    ses_principal = (mapa.get("principal") or {}).get("hermes_sesion")
    ses_general = (mapa.get("general") or {}).get("hermes_sesion")
    ses_audiovisual = (mapa.get("audiovisual") or {}).get("hermes_sesion")
    ses_contactos = (mapa.get("contactos") or {}).get("hermes_sesion")

    n_antigravity = sincronizar_desde_antigravity(
        estado, cfg, canales_cfg=mapa, raiz=raiz, brain_dir=brain_dir
    )

    # Canal 1 (`principal`): sesión Hermes del registro + bot del canal (polling exclusivo).
    # Pasa `chat_id_telegram=""` para no mezclar `@starseed_puente_bot` (que va en `general`).
    n_hermes_prin = sincronizar_desde_hermes(
        estado,
        ses_principal,
        cfg,
        db_path=db_path,
        chat_id_telegram="",
        raiz=raiz,
    )
    n_magga = recoger_maggacortex_telegram(estado, cfg, raiz=raiz)

    # Canal 2 (`general`): Hermes chat oficial + sesión gateway Telegram de `@starseed_puente_bot`.
    _, cid_general = leer_telegram_canal("general", canales_cfg=mapa)
    n_general = sincronizar_canal_secundario_hermes(
        "general",
        ses_general,
        estado,
        cfg=cfg,
        db_path=db_path,
        chat_id_telegram=cid_general,
        raiz=raiz,
        enviar_tg=False,
    )

    n_ag_gen = sincronizar_antigravity_canal_secundario(
        "general", estado, cfg=cfg, canales_cfg=mapa, raiz=raiz, brain_dir=brain_dir
    )

    # Canal 3 (`audiovisual`): Hermes dedicado + A1 audiovisual-sync + Antigravity de diseño.
    n_a1_av = 0
    if not director_chat.en_pruebas():
        n_a1_av = sincronizar_desde_a1_audiovisual(
            estado,
            log_a1_path="~/.starseed/peticiones/audiovisual-sync.jsonl",
            raiz=raiz,
            cfg=cfg,
        )
    n_ag_av = sincronizar_antigravity_canal_secundario(
        "audiovisual", estado, cfg=cfg, canales_cfg=mapa, raiz=raiz, brain_dir=brain_dir
    )
    n_audiovisual = sincronizar_canal_secundario_hermes(
        "audiovisual",
        ses_audiovisual,
        estado,
        cfg=cfg,
        db_path=db_path,
        chat_id_telegram=None,
        raiz=raiz,
        enviar_tg=True,
    )

    # Canal 4 (`contactos`): Hermes dedicado + Antigravity de contactos (sin bot A1 específico).
    n_ag_ct = sincronizar_antigravity_canal_secundario(
        "contactos", estado, cfg=cfg, canales_cfg=mapa, raiz=raiz, brain_dir=brain_dir
    )
    n_contactos = sincronizar_canal_secundario_hermes(
        "contactos",
        ses_contactos,
        estado,
        cfg=cfg,
        db_path=db_path,
        chat_id_telegram=None,
        raiz=raiz,
        enviar_tg=True,
    )

    # Espejo bidireccional hacia las sesiones fijadas de Hermes en ~/.hermes/state.db.
    regs_prin = director_chat.leer(limite=120, raiz=raiz)
    n_esp_prin = espejar_hacia_hermes(
        "principal", regs_prin, estado, cfg=cfg, db_path=db_path, canales_cfg=mapa, raiz=raiz
    )
    regs_gen = _leer_jsonl_canal(_archivo_canal_jsonl("general", raiz=raiz), limite=80)
    n_esp_gen = espejar_hacia_hermes(
        "general", regs_gen, estado, cfg=cfg, db_path=db_path, canales_cfg=mapa, raiz=raiz
    )
    regs_av = _leer_jsonl_canal(_archivo_canal_jsonl("audiovisual", raiz=raiz), limite=80)
    n_esp_av = espejar_hacia_hermes(
        "audiovisual", regs_av, estado, cfg=cfg, db_path=db_path, canales_cfg=mapa, raiz=raiz
    )
    regs_ct = _leer_jsonl_canal(_archivo_canal_jsonl("contactos", raiz=raiz), limite=80)
    n_esp_ct = espejar_hacia_hermes(
        "contactos", regs_ct, estado, cfg=cfg, db_path=db_path, canales_cfg=mapa, raiz=raiz
    )

    return {
        "antigravity": n_antigravity,
        "antigravity_general": n_ag_gen,
        "antigravity_audiovisual": n_ag_av,
        "antigravity_contactos": n_ag_ct,
        "a1_audiovisual": n_a1_av,
        "principal_hermes": n_hermes_prin,
        "principal_maggacortex": n_magga,
        "general": n_general,
        "audiovisual": n_audiovisual,
        "contactos": n_contactos,
        "hermes_espejo_principal": n_esp_prin,
        "hermes_espejo_general": n_esp_gen,
        "hermes_espejo_audiovisual": n_esp_av,
        "hermes_espejo_contactos": n_esp_ct,
    }


def _etiqueta_origen(r: Dict[str, Any]) -> str:
    de = str(r.get("de") or "").strip().lower()
    canal = str(r.get("canal") or "").strip().lower()
    if de == "alex":
        return f"Maggasukha · {_ETIQUETAS_CANAL.get(canal, canal or 'MetaGenesis')}"
    return _ETIQUETAS_CANAL.get(de) or _ETIQUETAS_CANAL.get(canal) or (r.get("de") or "Dirección")


def es_mensaje_direccion_para_telegram(r: Dict[str, Any], por_id: Optional[Dict[str, Dict[str, Any]]] = None) -> bool:
    """PURA. True si el mensaje de dirección debe espejarse hacia Telegram dirección principal."""
    if not isinstance(r, dict) or r.get("tipo") == "entrega" or r.get("solo_historial"):
        return False
    if r.get("rol") not in ("alex", "director"):
        return False
    canal = str(r.get("canal") or "").lower()
    de = str(r.get("de") or "").lower()
    if canal == "telegram" or de in ("telegram", "cartero", "telegram-puente"):
        return False
    if "no pude entregar en telegram" in str(r.get("texto") or "").lower():
        return False
    return director_presidente.es_direccion(r, por_id)


def espejar_a_telegram_direccion(
    registros: List[Dict[str, Any]],
    estado: Dict[str, Any],
    cfg: Optional[Dict[str, Any]] = None,
    enviar_fn: Optional[Callable[[str, str], Tuple[bool, str]]] = None,
) -> int:
    """Espeja nuevos mensajes/respuestas del canal `principal` hacia su bot de Telegram.

    Mantiene `telegram_dir_vistos` en ORDEN CRONOLÓGICO ESTRICTO (hasta 2500 IDs, nunca `list(set)`
    que desalojaba IDs antiguos al azar y los reenviaba horas después) y guarda marca de agua
    temporal `telegram_dir_ultimo_epoch` para jamás reenviar mensajes antiguos.
    """
    sync_cfg = (cfg or {}).get("sincronizar_canales") or {}
    if not sync_cfg.get("telegram", True):
        return 0

    def _a_segundos(val: float) -> float:
        return (val / 1000.0) if val > 1e11 else val

    def _epoch_reg(reg: Dict[str, Any]) -> float:
        try:
            return _a_segundos(float(director_chat._epoch_de(reg) or 0.0))
        except Exception:
            return 0.0

    if "telegram_dir_vistos" not in estado:
        vistos_inicial: List[str] = []
        vistos_set_init = set()
        max_ep = 0.0
        for r in registros:
            if not isinstance(r, dict):
                continue
            ident = str(r.get("id") or "")
            if ident and ident not in vistos_set_init:
                vistos_set_init.add(ident)
                vistos_inicial.append(ident)
            ep = _epoch_reg(r)
            if ep > max_ep:
                max_ep = ep
        estado["telegram_dir_vistos"] = vistos_inicial[-2500:]
        if max_ep > 0:
            estado["telegram_dir_ultimo_epoch"] = max_ep
        return 0

    vistos_ordenados: List[str] = []
    vistos: set[str] = set()
    for x in estado.get("telegram_dir_vistos") or []:
        s = str(x or "")
        if s and s not in vistos:
            vistos.add(s)
            vistos_ordenados.append(s)

    def _marcar_visto(ident_msg: str) -> None:
        if ident_msg and ident_msg not in vistos:
            vistos.add(ident_msg)
            vistos_ordenados.append(ident_msg)

    fallos: Dict[str, int] = dict(estado.get("telegram_dir_fallos") or {})
    por_id = {str(r.get("id")): r for r in registros if isinstance(r, dict) and r.get("id")}
    ultimo_epoch = _a_segundos(float(estado.get("telegram_dir_ultimo_epoch") or 0.0))
    # En producción real (sin enviar_fn inyectada), si aún no había marca de agua temporal,
    # nunca reenviar mensajes con más de 10 minutos de antigüedad que hubieran sido desalojados por el set antiguo.
    corte_antiguedad = (time.time() - 600.0) if enviar_fn is None else 0.0
    enviados = 0

    for r in registros:
        if not isinstance(r, dict):
            continue
        ident = str(r.get("id") or "")
        if not ident or ident in vistos:
            continue
        if not es_mensaje_direccion_para_telegram(r, por_id):
            _marcar_visto(ident)
            continue
        ep = _epoch_reg(r)
        if (ultimo_epoch > 0 and ep > 0 and ep < ultimo_epoch - 2.0) or (corte_antiguedad > 0 and 0 < ep < corte_antiguedad):
            _marcar_visto(ident)
            continue
        texto = str(r.get("texto") or "").strip()
        if not texto:
            _marcar_visto(ident)
            continue
        etiqueta = _etiqueta_origen(r)
        if enviar_fn is not None:
            ok, _ = enviar_fn(etiqueta, texto)
        else:
            ok, _ = enviar_telegram_canal(
                "principal", texto, prefijo=nombre_de_canal("principal", cargar_canales_direccion())
            )
        if ok:
            _marcar_visto(ident)
            if ep > ultimo_epoch:
                ultimo_epoch = ep
            fallos.pop(ident, None)
            enviados += 1
        else:
            intentos = int(fallos.get(ident) or 0) + 1
            if intentos >= 3:
                _marcar_visto(ident)
                fallos.pop(ident, None)
            else:
                fallos[ident] = intentos

    estado["telegram_dir_vistos"] = vistos_ordenados[-2500:]
    if ultimo_epoch > 0:
        estado["telegram_dir_ultimo_epoch"] = ultimo_epoch
    estado["telegram_dir_fallos"] = fallos
    return enviados


LISTA_MEDIOS_CANAL: Dict[str, list] = {
    "principal": ["telegram", "hermes", "antigravity_cli", "claude", "codex", "astraura", "metagenesis"],
    "general": ["telegram", "hermes", "antigravity_cli", "claude", "codex", "astraura", "metagenesis"],
    "audiovisual": ["telegram", "hermes", "antigravity_cli", "claude", "codex", "astraura", "metagenesis"],
    "contactos": ["telegram", "hermes", "antigravity_cli", "claude", "codex", "astraura", "metagenesis"],
}


def _lista_medios_por_canal(canales_cfg: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, List[str]]:
    """PURA. Lista los medios disponibles para cada canal según el registro."""
    cfg = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    salida: Dict[str, List[str]] = {}
    for canal in CANALES_ESPECIALIZADOS:
        medios: List[str] = []
        # Telegram: verificar si hay credenciales en la configuración del canal
        if "telegram" in LISTA_MEDIOS_CANAL.get(canal, []):
            tok_cfg = str((cfg.get(canal) or {}).get("telegram_env_token") or "").strip()
            cid_cfg = str((cfg.get(canal) or {}).get("telegram_env_chat_id") or "").strip()
            if tok_cfg and cid_cfg:
                medios.append("telegram")
        # Hermes: verificar sesión declarada en el registro
        if "hermes" in LISTA_MEDIOS_CANAL.get(canal, []):
            sid = str((cfg.get(canal) or {}).get("hermes_sesion") or "").strip()
            if sid:
                medios.append("hermes")
        # Antigravity CLI: verificar chat_id configurado
        if "antigravity_cli" in LISTA_MEDIOS_CANAL.get(canal, []):
            chat_id = str((cfg.get(canal) or {}).get("antigravity_chat_id") or "").strip()
            if chat_id:
                medios.append("antigravity_cli")
        # Claude y Codex leen y escriben en cualquier canal con el MCP starseed-director
        for medio in ("claude", "codex"):
            if medio in LISTA_MEDIOS_CANAL.get(canal, []):
                medios.append(medio)
        if "astraura" in LISTA_MEDIOS_CANAL.get(canal, []):
            medios.append("astraura")
        if "metagenesis" in LISTA_MEDIOS_CANAL.get(canal, []):
            medios.append("metagenesis")
        salida[canal] = medios
    return salida


def _generar_chat_id_antigravity(canal_clave: str) -> str:
    """PURA. Genera el chat_id de Antigravity para un canal.
    
    Regla: el chat vive dentro del servidor del IDE, no se crea con agy desde CLI.
    Para que el chat de Antigravity IDE de cada canal vea Hermes, Telegram y MetaGenesis,
    se registra el ID en el config.
    """
    return f"{canal_clave}-antigravity"


def _registrar_medio(
    canales_cfg: Dict[str, Dict[str, Any]],
    medio: str,
    canal_clave: str,
    valor: str,
) -> Dict[str, Dict[str, Any]]:
    """PURA. Registra un medio en la configuración del canal."""
    salida = dict(canales_cfg)
    if canal_clave not in salida:
        salida[canal_clave] = {}
    salida[canal_clave] = dict(salida[canal_clave])
    
    if medio == "antigravity_cli":
        salida[canal_clave]["antigravity_chat_id"] = valor
    elif medio == "telegram":
        if "telegram_env_token" not in salida[canal_clave]:
            salida[canal_clave]["telegram_env_token"] = f"{medio.upper()}_TOKEN_{canal_clave.upper()}"
        if "telegram_env_chat_id" not in salida[canal_clave]:
            salida[canal_clave]["telegram_env_chat_id"] = f"{medio.upper()}_CHAT_ID_{canal_clave.upper()}"
    elif medio == "hermes_sesion":
        salida[canal_clave]["hermes_sesion"] = valor
    
    return salida


def _comprobar_medio(
    medio: str, canal: str, cfg: Dict[str, Dict[str, Any]], sesiones: List[Dict[str, Any]],
    casa: str = "~", existe: Callable[[str], Any] = shutil.which, credencial: Optional[Callable[..., Tuple[str, str]]] = None,
) -> Tuple[bool, str]:
    """RES0101C. (vinculado, qué falta) mirando la pieza de verdad: antes todo lo configurado salía «vivo»."""
    datos, base = cfg.get(canal) or {}, Path(os.path.expanduser(casa))
    if medio == "telegram":
        tok, cid = (credencial or leer_telegram_canal)(canal, canales_cfg=cfg)
        return (True, "") if tok and cid else (False, "falta la clave del bot o el chat")
    if medio == "hermes":
        sid = str(datos.get("hermes_sesion") or "")
        return (True, "") if any(str(s.get("id")) == sid for s in sesiones) else (False, "la sesión de Hermes no existe")
    if medio == "antigravity_cli":
        chat = str(datos.get("antigravity_chat_id") or "")
        hay = chat and any((base / ".gemini" / d / "brain" / chat).exists() for d in ("antigravity", "antigravity-cli"))
        return (True, "") if hay else (False, "no hay chat de Antigravity para este canal")
    if medio in ("claude", "codex"):
        ruta = base / (".claude.json" if medio == "claude" else ".codex/config.toml")
        try:
            texto = ruta.read_text(encoding="utf-8", errors="replace")
        except OSError:
            texto = ""
        if not existe(medio):
            return False, "no está instalado"
        return (True, "") if "starseed-director" in texto else (False, "sin el MCP starseed-director")
    return True, ""


def estado_medios(
    canales_cfg: Optional[Dict[str, Dict[str, Any]]],
    db_hermes: Optional[str] = None,
    raiz: Optional[Path] = None,
    comprobar: Optional[Callable[..., Tuple[bool, str]]] = None,
) -> Dict[str, Dict[str, Any]]:
    """Devuelve el estado de vida de cada medio para cada canal.
    
    Cada medio se evalúa según:
    - última señal (timestamp del último mensaje sincronizado)
    - si recibe (puede leer del canal)
    - si envía (puede publicar al canal)
    """
    cfg = canales_cfg if canales_cfg is not None else cargar_canales_direccion()
    sesiones = leer_sesiones_hermes(db_hermes)
    nombres = _nombres_por_medio(cfg, {}, sesiones)
    estado: Dict[str, Dict[str, Any]] = {}
    
    for canal in CANALES_ESPECIALIZADOS:
        medios = _lista_medios_por_canal(cfg)
        estado[canal] = {
            "nombre": nombre_de_canal(canal, cfg),
            "medios": {},
        }
        for medio in medios[canal]:
            vivo, motivo = (comprobar or _comprobar_medio)(medio, canal, cfg, sesiones)
            estado[canal]["medios"][medio] = {
                "vivo": vivo,
                "motivo": motivo,
                "ultima_señal": nombres.get(medio, {}).get(canal, None),
                "recibe": vivo,
                "envia": vivo,
            }
        
        for medio in LISTA_MEDIOS_CANAL.get(canal, []):
            if medio not in estado[canal]["medios"]:
                estado[canal]["medios"][medio] = {
                    "motivo": "sin configurar",
                    "vivo": False,
                    "ultima_señal": None,
                    "recibe": False,
                    "envia": False,
                }
    
    return estado


def _cmd_medios(argv: Optional[List[str]] = None) -> int:
    """Comando medios: lista por canal cada medio con su estado vivo."""
    parser = argparse.ArgumentParser(prog="sincronizador_direccion medios")
    parser.add_argument("--canal", choices=CANALES_ESPECIALIZADOS, help="Mostrar solo el canal especificado")
    parsed = parser.parse_args(argv or [])
    estado = estado_medios(None)
    
    if parsed.canal:
        canales = estado.get(parsed.canal, {})
        nombre = canales.get("nombre", parsed.canal)
        print(f"\n{parsed.canal} ({nombre})")
        for medio, datos in canales.get("medios", {}).items():
            estado_str = "vivo" if datos.get("vivo") else "caído · %s" % (datos.get("motivo") or "")
            print(f"  {medio:<20} {estado_str}")
    else:
        for canal in CANALES_ESPECIALIZADOS:
            canales = estado.get(canal, {})
            nombre = canales.get("nombre", canal)
            print(f"\n{canal} ({nombre})")
            for medio, datos in canales.get("medios", {}).items():
                estado_str = "vivo" if datos.get("vivo") else "caído · %s" % (datos.get("motivo") or "")
                print(f"  {medio:<20} {estado_str}")
    
    for canal in CANALES_ESPECIALIZADOS:
        medios_caidos = [m for m, datos in estado.get(canal, {}).get("medios", {}).items() if not datos.get("vivo")]
        if medios_caidos:
            print(f"⚠️ {canal}: medios caídos o sin nombre: {', '.join(medios_caidos)}")
    
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(prog="sincronizador_direccion")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_pub = sub.add_parser("publicar-canal", help="Publica en uno de los 3 canales especializados")
    p_pub.add_argument("--canal", choices=CANALES_ESPECIALIZADOS, required=True)
    p_pub.add_argument("--texto", required=True)
    p_pub.add_argument("--de", default="alex")
    p_pub.add_argument("--origen", default="metagenesis")
    p_pub.add_argument("--sin-telegram", action="store_true")
    p_pub.add_argument("--consola-local", action="store_true",
                       help="lo escribe una persona en la consola de esta máquina (solo lo pone la API)")
    sub.add_parser(
        "nombres",
        help="Muestra por medio el nombre visible de los 3 canales y marca el que no coincide",
    )
    sub.add_parser(
        "medios",
        help="Lista por canal cada medio con su estado vivo y avisa de los caídos o sin nombre",
    )

    args = parser.parse_args(argv)
    if args.cmd == "nombres":
        return _cmd_nombres()
    if args.cmd == "medios":
        return _cmd_medios()
    if args.cmd == "publicar-canal":
        res = publicar_en_canal_especializado(
            args.canal,
            args.texto,
            de=args.de,
            origen=args.origen,
            enviar_telegram=not args.sin_telegram,
            autor={"medio": "metagenesis", "id": "consola"} if args.consola_local else None,
            responder_entendi=args.canal == "audiovisual" and args.de == "alex",
        )
        print(json.dumps(res, ensure_ascii=False))
        return 0 if res.get("ok") else 1
    return 1


if __name__ == "__main__":
    sys.exit(main())
