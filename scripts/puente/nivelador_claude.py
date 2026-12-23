#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Nivelador de potencia de Claude en MetaGenesis (NIV1222A).

Un solo mando para decidir CUÁNTO trabaja Claude (la suscripción de Maggasukha, nunca claves de API):
escritores del enjambre, equipo especializado, dirección con Opus, presidente, carril de la nube y escalera.
Lo mueve una persona desde MetaGenesis (Ajustes · «Potencia de Claude») o con este programa, y se queda
donde lo deje: no caduca ni baja solo. Lo único que frena por encima del nivel es que Claude diga «límite».

  nivelador_claude.py estado [--json]
  nivelador_claude.py poner <apagado|ahorro|equilibrado|alto|maximo> [--por QUIEN] [--nota TEXTO]
  nivelador_claude.py modelo <especialista> <haiku|sonnet|opus|fable|auto>
  nivelador_claude.py quitar            vuelve a las reglas de antes de existir el nivelador

Sin archivo de estado, `ajustes()` devuelve None y cada pieza se comporta como antes. Solo stdlib.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple

AQUI = os.path.dirname(os.path.abspath(__file__))
RUTA_DEFECTO = "~/.starseed/nivelador-claude.json"

ORDEN_NIVELES = ("apagado", "ahorro", "equilibrado", "alto", "maximo")

#: `primero`: cuándo escribe Claude antes que la flota gratuita (nunca / complejas / todas).
#: `peldanos`: reintentos con Opus antes de rendirse. `nube_*`: sesiones de Claude Code en la nube con el plan.
NIVELES: Dict[str, Dict[str, Any]] = {
    "apagado": {"nombre": "Apagado", "activo": False, "semana": 0.0, "sesion": 0.0, "ritmo": True, "preventivo": 0.0,
                "topes": 0.0, "primero": "nunca", "peldanos": 0, "revisor": False, "presidente": False,
                "nube_vivas": 0, "nube_dia": 0, "revision_h": 24.0,
                "resumen": "Ningún agente de Claude trabaja solo. Todo va por los demás modelos."},
    "ahorro": {"nombre": "Ahorro", "activo": True, "semana": 50.0, "sesion": 40.0, "ritmo": True, "preventivo": 60.0,
               "topes": 0.5, "primero": "nunca", "peldanos": 1, "revisor": False, "presidente": False,
               "nube_vivas": 0, "nube_dia": 0, "revision_h": 8.0,
               "resumen": "Claude solo entra cuando los demás modelos no pudieron, y para en la mitad de la semana."},
    "equilibrado": {"nombre": "Equilibrado", "activo": True, "semana": 85.0, "sesion": 60.0, "ritmo": True,
                    "preventivo": 90.0, "topes": 1.0, "primero": "nunca", "peldanos": 1, "revisor": False,
                    "presidente": False, "nube_vivas": 0, "nube_dia": 0, "revision_h": 4.0,
                    "resumen": "Reparte el plan para que dure la semana entera."},
    "alto": {"nombre": "Alto", "activo": True, "semana": 95.0, "sesion": 85.0, "ritmo": False, "preventivo": 95.0,
             "topes": 3.0, "primero": "complejas", "peldanos": 2, "revisor": False, "presidente": True,
             "nube_vivas": 2, "nube_dia": 8, "revision_h": 2.0,
             "resumen": "Claude escribe primero lo complejo y dirige; la flota gratuita hace lo demás."},
    "maximo": {"nombre": "Máximo", "activo": True, "semana": 100.0, "sesion": 100.0, "ritmo": False,
               "preventivo": 100.0, "topes": 20.0, "primero": "todas", "peldanos": 3, "revisor": True,
               "presidente": True, "nube_vivas": 12, "nube_dia": 72, "nube_tanda": True, "revision_h": 1.0,
               "resumen": "Claude va primero en todo hasta que el propio plan diga «límite»; al reiniciarse, sigue solo."},
}

#: Modelos actuales; se pasan completos porque los alias de un CLI atrasado apuntan a la versión anterior.
MODELOS = {"haiku": "claude-haiku-5-5", "sonnet": "claude-sonnet-5-6", "opus": "claude-opus-5-6",
           "fable": "claude-fable-5-2"}
_ALIAS_ANTERIORES = {"claude-opus-5-5": "opus", "claude-sonnet-5-5": "sonnet", "claude-fable-5-1": "fable"}
ESFUERZO = {"haiku": "medium", "sonnet": "high", "opus": "high", "fable": "high"}
#: Haiku es para lo mecánico; en lo demás, un fallo previo sube a Opus.
FALLOS_PARA_OPUS = 1
ARCHIVOS_PARA_OPUS = 3

#: Los especialistas de Claude que escriben en el enjambre. Gana el primero cuyo patrón casa con más archivos.
ESPECIALISTAS: List[Dict[str, str]] = [
    {"id": "malla", "nombre": "Malla y telecomunicaciones", "modelo": "opus",
     "patron": r"(^|/)(mesh|malla|red|network|radio|signal|connectivity|astraura-voice|llamadas?)(/|-|\.)",
     "ficha": "Eres especialista en malla P2P, WebRTC, LoRa, BLE y Wi-Fi. El vínculo directo entre aparatos va antes "
              "que el router. Cuida reconexión, duplicados, orden y cifrado de extremo a extremo, y no afirmes "
              "entregas que el aparato no confirmó."},
    {"id": "seguridad", "nombre": "Datos, cuentas y seguridad", "modelo": "opus",
     "patron": r"(^|/)(supabase|migrations|auth|security|seguridad|sharing|permis\w*|cripto|crypto|storage)(/|-|\.)",
     "ficha": "Eres especialista en Supabase, RLS, cifrado y permisos. Cada consulta respeta al dueño del dato, las "
              "migraciones son reversibles o no destructivas y ninguna clave llega al navegador ni a un registro."},
    {"id": "nativo", "nombre": "Apps nativas", "modelo": "opus",
     "patron": r"(^|/)(native|android|ios|electron|desktop-app|src-tauri)(/|-|\.)|\.(kt|swift|rs|java|cjs)$",
     "ficha": "Eres especialista en Android, iOS y escritorio. Comprueba permisos por versión de sistema, ciclo de vida "
              "y consumo, y degrada con un motivo honesto cuando el sistema no deja hacer algo."},
    {"id": "orquestacion", "nombre": "Orquestación de MetaGenesis", "modelo": "opus",
     "patron": r"^scripts/|(^|/)(mando|orquest\w*)(/|-|\.)",
     "ficha": "Eres especialista en el orquestador y los directores en Python. Separa lógica pura de entrada y salida, "
              "escribe de forma atómica, nunca dejes un proceso huérfano ni un candado sin soltar y cubre los fallos "
              "del medio aparte de los de la tarea."},
    {"id": "interfaz", "nombre": "Interfaz y diseño", "modelo": "sonnet",
     "patron": r"\.(tsx|css|scss)$|(^|/)(components|design-system)(/|-|\.)",
     "ficha": "Eres especialista en interfaz React con el sistema Trinity de cristal líquido. Reutiliza los componentes "
              "del repositorio, cuida móvil primero, foco, contraste y movimiento reducido, sin textos cortados ni "
              "desbordes."},
    {"id": "ia", "nombre": "Astraura e IA", "modelo": "sonnet",
     "patron": r"(^|/)(ai|astraura|cerebros?|neurons?|memory\w*)(/|-|\.)",
     "ficha": "Eres especialista en Astraura: enrutado de modelos, memoria, voz y personalidades. Lo local y gratuito "
              "va primero, con relevo claro cuando un proveedor se agota."},
    {"id": "documentos", "nombre": "Documentos y catálogos", "modelo": "haiku",
     "patron": r"\.(md|mdx|txt|json|ya?ml)$",
     "ficha": "Eres especialista en documentación técnica en español llano. Cada afirmación sale del código o de una "
              "medición, sin adornos ni promesas."},
    {"id": "general", "nombre": "Desarrollo general", "modelo": "sonnet", "patron": r"$^",
     "ficha": "Eres desarrollador sénior de StarSeed OS. Haz el cambio más pequeño que cumpla el encargo completo, con "
              "su prueba."},
]
POR_ID = {e["id"]: e for e in ESPECIALISTAS}


# ── lógica pura ─────────────────────────────────────────────────────────────────────────────────────

def normalizar(nivel: Any) -> Optional[str]:
    n = str(nivel or "").strip().lower().replace("á", "a")
    return n if n in NIVELES else None


def ajustes_de(estado: Optional[dict]) -> Optional[Dict[str, Any]]:
    """PURA. Los ajustes del nivel guardado, con `id` y los modelos elegidos a mano; None sin nivel válido."""
    nivel = normalizar((estado or {}).get("nivel"))
    if nivel is None:
        return None
    modelos = {k: v for k, v in ((estado or {}).get("modelos") or {}).items() if k in POR_ID and v in MODELOS}
    return dict(NIVELES[nivel], id=nivel, modelos=modelos)


def id_modelo(nombre: str) -> str:
    """PURA. «opus» o un id anterior → el id actual. Lo desconocido pasa tal cual."""
    n = str(nombre or "").strip()
    n = n[len("claude/"):] if n.startswith("claude/") else n
    return MODELOS.get(_ALIAS_ANTERIORES.get(n, n), n)


def familia(nombre: str) -> str:
    """PURA. haiku / sonnet / opus / fable de un alias o id."""
    m = re.search(r"haiku|sonnet|opus|fable", str(nombre or ""))
    return m.group(0) if m else "sonnet"


def banderas_ligeras(con_skills: bool = False) -> List[str]:
    """PURA. Lo que toda llamada automática a `claude -p` debe llevar.

    (2026-12-22, medido en la Mac) Sin `--strict-mcp-config`, `claude -p` carga los conectores de la cuenta y la
    petición pesa 1,3 millones de tokens: «Prompt is too long», y el agente acaba sin tocar nada."""
    return ["--strict-mcp-config"] + ([] if con_skills else ["--disable-slash-commands"])


def especialista_para(tarea: Optional[dict]) -> Dict[str, str]:
    """PURA. El especialista de la tarea según sus archivos."""
    archivos = [str(a).strip() for a in ((tarea or {}).get("archivos") or []) if str(a).strip()]
    mejor, puntos = POR_ID["general"], 0
    for e in ESPECIALISTAS:
        n = sum(1 for a in archivos if re.search(e["patron"], a))
        if n > puntos:
            mejor, puntos = e, n
    return mejor


def es_compleja(tarea: Optional[dict], fallidos: Any = ()) -> bool:
    """PURA. ¿Pide el modelo fuerte? Alta capacidad, tres archivos o más, o ya falló con alguien."""
    t = tarea or {}
    return bool(t.get("alta_capacidad") or str(t.get("capacidad") or "") == "alta"
                or len(t.get("archivos") or []) >= ARCHIVOS_PARA_OPUS or len(list(fallidos or ())) >= FALLOS_PARA_OPUS)


def modelo_para(tarea: Optional[dict], nivel: Optional[dict] = None, fallidos: Any = ()) -> str:
    """PURA. haiku / sonnet / opus / fable para esta tarea. Lo elegido a mano en el nivelador manda."""
    e = especialista_para(tarea)
    a_mano = ((nivel or {}).get("modelos") or {}).get(e["id"])
    if a_mano:
        return a_mano
    if e["id"] == "documentos" and not list(fallidos or ()):
        return e["modelo"]
    return "opus" if es_compleja(tarea, fallidos) else e["modelo"]


def anteponer_claude(orden: List[str], tarea: dict, nivel: Optional[dict], fallidos: Any = ()) -> List[str]:
    """PURA. Los escritores con Claude delante cuando el nivel lo pide.

    Va primero el modelo adecuado y detrás el otro fuerte, los dos antes que la flota gratuita. Un modelo de
    Claude que ya falló en esta tarea no se antepone: queda donde estaba."""
    orden, fallidos = list(orden), [str(m) for m in (fallidos or ())]
    if not nivel or not nivel.get("activo"):
        return [m for m in orden if not m.startswith("claude/")] if nivel else orden
    if nivel["primero"] == "nunca" or (nivel["primero"] == "complejas" and not es_compleja(tarea, fallidos)):
        return orden
    elegido = "claude/" + modelo_para(tarea, nivel, fallidos)
    delante = [m for m in dict.fromkeys((elegido, "claude/opus")) if m not in fallidos]
    return delante + [m for m in orden if m not in delante]


def tope(base: float, nivel: Optional[dict]) -> int:
    """PURA. Un tope diario de antes multiplicado por el nivel."""
    return int(base) if nivel is None else int(round(base * float(nivel["topes"])))


# ── estado en disco ─────────────────────────────────────────────────────────────────────────────────

def ruta_estado() -> Optional[str]:
    """El archivo del nivel. En una corrida de pruebas no se mira el de verdad: las haría depender de la máquina."""
    propia = os.environ.get("STARSEED_NIVELADOR_CLAUDE")
    if propia:
        return os.path.expanduser(propia)
    if "pytest" in sys.modules or os.path.basename(os.path.dirname(sys.argv[0] or "")) == "unittest":
        return None
    return os.path.expanduser(RUTA_DEFECTO)


def leer(ruta: Optional[str] = None) -> Dict[str, Any]:
    ruta = ruta or ruta_estado()
    if not ruta:
        return {}
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def ajustes(ruta: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Los ajustes vigentes o None. Se lee en cada mirada: mover el nivel vale al momento, sin reiniciar nada."""
    return ajustes_de(leer(ruta))


def _guardar(d: dict, ruta: Optional[str] = None) -> dict:
    ruta = ruta or ruta_estado()
    if not ruta:
        raise RuntimeError("en pruebas hace falta STARSEED_NIVELADOR_CLAUDE")
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".nivelador-", dir=os.path.dirname(ruta) or ".")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)
    return d


def poner(nivel: str, por: str = "", nota: str = "", ruta: Optional[str] = None, ahora: Optional[float] = None) -> dict:
    n = normalizar(nivel)
    if n is None:
        raise ValueError("nivel desconocido «%s»: usa %s" % (nivel, ", ".join(ORDEN_NIVELES)))
    d = leer(ruta)
    d.update(nivel=n, desde=time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(ahora)), por=por[:80], nota=nota[:300])
    return _guardar(d, ruta)


def elegir_modelo(especialista: str, modelo: str, ruta: Optional[str] = None) -> dict:
    if especialista not in POR_ID:
        raise ValueError("especialista desconocido «%s»: %s" % (especialista, ", ".join(POR_ID)))
    if modelo != "auto" and modelo not in MODELOS:
        raise ValueError("modelo desconocido «%s»: %s o auto" % (modelo, ", ".join(MODELOS)))
    d = leer(ruta)
    m = dict(d.get("modelos") or {})
    m.pop(especialista, None)
    if modelo != "auto":
        m[especialista] = modelo
    d["modelos"] = m
    return _guardar(d, ruta)


def _escritor():
    ruta = os.path.join(AQUI, "..", "enjambre", "escritor_claude_plan.py")
    spec = importlib.util.spec_from_file_location("escritor_claude_nivelador", os.path.abspath(ruta))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def claude_puede() -> Tuple[bool, str]:
    """(puede, motivo) preguntando al escritor del enjambre: CLI, sesión y cupo de verdad."""
    try:
        e = _escritor()
        return bool(e.claude_disponible_ahora()), str(e.motivo_cupo_claude())
    except Exception as ex:  # noqa: BLE001 — sin poder mirar, no se da por disponible
        return False, "no pude mirar a Claude: %s" % str(ex)[:120]


def peldanos_claude() -> int:
    """Reintentos con Opus que la escalera puede sumar ahora mismo."""
    n = ajustes()
    return int(n["peldanos"]) if n and n["peldanos"] and claude_puede()[0] else 0


def resumen(mirar: bool = True) -> Dict[str, Any]:
    d, n = leer(), ajustes()
    puede, motivo = claude_puede() if mirar else (None, "")
    try:
        with open(os.path.expanduser("~/.starseed/limites-claude.json"), encoding="utf-8") as f:
            lectura = ((json.load(f) or {}).get("lecturas") or [None])[-1]
    except (OSError, ValueError, AttributeError):
        lectura = None
    elegidos = (n or {}).get("modelos") or {}
    return {
        "nivel": (n or {}).get("id"), "desde": d.get("desde"), "por": d.get("por"), "nota": d.get("nota"),
        "niveles": [dict(id=k, nombre=NIVELES[k]["nombre"], resumen=NIVELES[k]["resumen"], semana=NIVELES[k]["semana"],
                         sesion=NIVELES[k]["sesion"]) for k in ORDEN_NIVELES],
        "puede": puede, "motivo": motivo, "lectura": lectura,
        "especialistas": [{"id": e["id"], "nombre": e["nombre"], "predeterminado": e["modelo"],
                           "elegido": elegidos.get(e["id"])} for e in ESPECIALISTAS],
        "modelos": MODELOS,
    }


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="orden", required=True)
    e = s.add_parser("estado")
    e.add_argument("--json", action="store_true")
    a = s.add_parser("poner")
    a.add_argument("nivel")
    a.add_argument("--por", default="")
    a.add_argument("--nota", default="")
    m = s.add_parser("modelo")
    m.add_argument("especialista")
    m.add_argument("modelo")
    for con_json in (a, m):
        con_json.add_argument("--json", action="store_true")
    s.add_parser("quitar")
    x = p.parse_args(argv)
    try:
        if x.orden == "poner":
            poner(x.nivel, x.por, x.nota)
        elif x.orden == "modelo":
            elegir_modelo(x.especialista, x.modelo)
        elif x.orden == "quitar":
            ruta = ruta_estado()
            if ruta and os.path.exists(ruta):
                os.remove(ruta)
    except ValueError as ex:
        print(str(ex), file=sys.stderr)
        return 2
    r = resumen()
    if getattr(x, "json", False):
        print(json.dumps(r, ensure_ascii=False))
    else:
        print("Potencia de Claude: %s" % (NIVELES[r["nivel"]]["nombre"] if r["nivel"] else "sin nivelador (reglas de antes)"))
        print("Claude %s: %s" % ("puede trabajar" if r["puede"] else "no puede ahora", r["motivo"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
