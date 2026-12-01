#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agenda de directores de MetaGenesis: cada tipo con su ritmo propio y disparadores por hechos.

El gobernador (cada 60 s) consulta esta agenda y lanza lo que toca, con enfriamiento
y un solo reactivador a la vez. El reactivador completo también corre solo cada cierto
tiempo aunque no haya alarmas.

Autorreparación aprendida: cada reparación queda en el historial con causa y arreglo;
si la misma causa se repite, la agenda adelanta su comprobación y propone el arreglo
de fondo como encargo a la cola.

Medidor honesto: por cada director, su última actividad real y su próxima programada.
"""
from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Callable, Optional

# ───────────────────────────── tipos y datos ─────────────────────────────

class TipoDirector(str, Enum):
    PRESIDENTE = "presidente"
    PRODUCCION = "produccion"
    PRUEBAS = "pruebas"
    VERIFICACION = "verificacion"
    DISENO = "diseno"
    OPTIMIZADOR = "optimizador"
    CAPACIDAD = "capacidad"
    SUPERVISORES = "supervisores"
    RESTAURADORES = "restauradores"
    PROTECTORES = "protectores"
    REACTIVADOR = "reactivador"  # el reactivador completo


@dataclass(frozen=True)
class RitmoDirector:
    """Ritmo base de un tipo de director."""
    tipo: TipoDirector
    intervalo_base_s: float          # cada cuánto corre como mínimo
    enfriamiento_s: float            # enfriamiento tras ejecutar
    max_duracion_s: float = 300.0    # tiempo máx. esperado de ejecución


@dataclass(frozen=True)
class Disparador:
    """Disparador por hecho (evento que adelanta la ejecución)."""
    nombre: str
    descripcion: str
    comprobar: Callable[[], bool]    # función pura que dice si el hecho ocurrió


@dataclass
class EstadoDirector:
    """Estado de ejecución de un director."""
    tipo: TipoDirector
    ultima_ejecucion: float = 0.0
    proxima_programada: float = 0.0
    en_ejecucion: bool = False
    ultima_actividad_real: float = 0.0
    ultima_causa: str = ""
    ultimo_arreglo: str = ""
    ejecuciones_consecutivas: int = 0


@dataclass
class AgendaDirectores:
    """Agenda completa de directores."""
    ritmos: dict[TipoDirector, RitmoDirector]
    disparadores: dict[TipoDirector, list[Disparador]]
    estados: dict[TipoDirector, EstadoDirector] = field(default_factory=dict)
    reactivador_en_marcha: bool = False
    cerrojo_reactivador: str = ""  # ruta del lock file

    def __post_init__(self):
        for tipo in self.ritmos:
            if tipo not in self.estados:
                self.estados[tipo] = EstadoDirector(tipo=tipo)


# ───────────────────────────── decisiones puras ─────────────────────────────

def crear_agenda_defecto(ahora: float | None = None) -> AgendaDirectores:
    """Crea la agenda con los ritmos y disparadores por defecto.
    Inicializa REACTIVADOR con ultima_ejecucion = ahora para que espere su intervalo completo.
    """
    ahora = ahora or time.time()
    ritmos = {
        TipoDirector.PRESIDENTE: RitmoDirector(TipoDirector.PRESIDENTE, 3600.0, 1800.0),      # 1h / 30min
        TipoDirector.PRODUCCION: RitmoDirector(TipoDirector.PRODUCCION, 1800.0, 900.0),       # 30min / 15min
        TipoDirector.PRUEBAS: RitmoDirector(TipoDirector.PRUEBAS, 900.0, 300.0),              # 15min / 5min
        TipoDirector.VERIFICACION: RitmoDirector(TipoDirector.VERIFICACION, 1800.0, 900.0),   # 30min / 15min
        TipoDirector.DISENO: RitmoDirector(TipoDirector.DISENO, 3600.0, 1800.0),              # 1h / 30min
        TipoDirector.OPTIMIZADOR: RitmoDirector(TipoDirector.OPTIMIZADOR, 3600.0, 1800.0),    # 1h / 30min
        TipoDirector.CAPACIDAD: RitmoDirector(TipoDirector.CAPACIDAD, 1800.0, 600.0),         # 30min / 10min
        TipoDirector.SUPERVISORES: RitmoDirector(TipoDirector.SUPERVISORES, 600.0, 300.0),    # 10min / 5min
        TipoDirector.RESTAURADORES: RitmoDirector(TipoDirector.RESTAURADORES, 1800.0, 900.0), # 30min / 15min
        TipoDirector.PROTECTORES: RitmoDirector(TipoDirector.PROTECTORES, 3600.0, 1800.0),    # 1h / 30min
        TipoDirector.REACTIVADOR: RitmoDirector(TipoDirector.REACTIVADOR, 3600.0, 1800.0),    # 1h / 30min
    }

    disparadores = {
        TipoDirector.PRESIDENTE: [],
        TipoDirector.PRODUCCION: [],
        TipoDirector.PRUEBAS: [],
        TipoDirector.VERIFICACION: [],
        TipoDirector.DISENO: [],
        TipoDirector.OPTIMIZADOR: [],
        TipoDirector.CAPACIDAD: [],
        TipoDirector.SUPERVISORES: [],
        TipoDirector.RESTAURADORES: [],
        TipoDirector.PROTECTORES: [],
        TipoDirector.REACTIVADOR: [],
    }

    agenda = AgendaDirectores(ritmos=ritmos, disparadores=disparadores)
    # REACTIVADOR espera su intervalo completo antes de la primera ejecución
    agenda.estados[TipoDirector.REACTIVADOR].ultima_ejecucion = ahora
    return agenda


def toca_ejecutar(agenda: AgendaDirectores, tipo: TipoDirector, ahora: float) -> tuple[bool, str]:
    """PURA. ¿Toca ejecutar este director ahora? Devuelve (sí/no, por qué)."""
    estado = agenda.estados[tipo]
    ritmo = agenda.ritmos[tipo]

    if estado.en_ejecucion:
        return False, "ya está en ejecución"

    # Si hay reactivador en marcha, NADA se ejecuta (ni el propio reactivador)
    if agenda.reactivador_en_marcha:
        return False, "reactivador completo en marcha"

    # Por ritmo base: el REACTIVADOR no cuenta "primera ejecución" como válida;
    # debe esperar su intervalo base como los demás.
    if tipo != TipoDirector.REACTIVADOR and estado.ultima_ejecucion == 0.0:
        return True, "primera ejecución"
    if ahora - estado.ultima_ejecucion >= ritmo.intervalo_base_s:
        return True, f"ritmo base ({ritmo.intervalo_base_s / 60:.0f} min)"

    # Por disparadores
    for disp in agenda.disparadores.get(tipo, []):
        try:
            if disp.comprobar():
                return True, f"disparador: {disp.nombre}"
        except Exception:
            pass

    # Por enfriamiento
    if ahora - estado.ultima_ejecucion < ritmo.enfriamiento_s:
        return False, f"enfriamiento ({ritmo.enfriamiento_s / 60:.0f} min)"

    return False, "no toca"


def elegir_siguiente(agenda: AgendaDirectores, ahora: float) -> Optional[TipoDirector]:
    """PURA. Elige el siguiente director que toca ejecutar (uno a la vez)."""
    candidatos = []
    for tipo in TipoDirector:
        toca, porque = toca_ejecutar(agenda, tipo, ahora)
        if toca:
            estado = agenda.estados[tipo]
            prioridad = _prioridad_tipo(tipo)
            candidatos.append((prioridad, estado.ultima_ejecucion, tipo, porque))

    if not candidatos:
        return None

    # Mayor prioridad, más antigua ejecución
    candidatos.sort(key=lambda x: (-x[0], x[1]))
    return candidatos[0][2]


def _prioridad_tipo(tipo: TipoDirector) -> int:
    """Prioridad: capacidad y reactivador arriba."""
    if tipo in (TipoDirector.CAPACIDAD, TipoDirector.REACTIVADOR):
        return 10
    if tipo in (TipoDirector.SUPERVISORES, TipoDirector.PRUEBAS, TipoDirector.PRODUCCION):
        return 8
    if tipo in (TipoDirector.VERIFICACION, TipoDirector.RESTAURADORES):
        return 6
    if tipo in (TipoDirector.PRESIDENTE, TipoDirector.OPTIMIZADOR, TipoDirector.PROTECTORES):
        return 4
    if tipo == TipoDirector.DISENO:
        return 2
    return 0


def registrar_inicio(agenda: AgendaDirectores, tipo: TipoDirector, ahora: float) -> None:
    """PURA. Marca el inicio de ejecución."""
    agenda.estados[tipo].en_ejecucion = True
    if tipo == TipoDirector.REACTIVADOR:
        agenda.reactivador_en_marcha = True


def registrar_fin(
    agenda: AgendaDirectores,
    tipo: TipoDirector,
    ahora: float,
    causa: str = "",
    arreglo: str = "",
    actividad_real: bool = True
) -> None:
    """PURA. Marca el fin de ejecución y actualiza tiempos."""
    estado = agenda.estados[tipo]
    estado.en_ejecucion = False
    estado.ultima_ejecucion = ahora
    estado.proxima_programada = ahora + agenda.ritmos[tipo].intervalo_base_s
    if actividad_real:
        estado.ultima_actividad_real = ahora
    if causa:
        estado.ultima_causa = causa
    if arreglo:
        estado.ultimo_arreglo = arreglo
    if tipo == TipoDirector.REACTIVADOR:
        agenda.reactivador_en_marcha = False


def medidor_honesto(agenda: AgendaDirectores, ahora: float) -> dict:
    """PURA. Devuelve para cada director: última actividad real y próxima programada."""
    return {
        tipo.value: {
            "ultima_actividad_real": estado.ultima_actividad_real,
            "ultima_actividad_real_h": _fmt_hora(estado.ultima_actividad_real) if estado.ultima_actividad_real else "nunca",
            "proxima_programada": estado.proxima_programada,
            "proxima_programada_h": _fmt_hora(estado.proxima_programada) if estado.proxima_programada else "—",
            "en_ejecucion": estado.en_ejecucion,
            "ultima_causa": estado.ultima_causa,
            "ultimo_arreglo": estado.ultimo_arreglo,
        }
        for tipo, estado in agenda.estados.items()
    }


def _fmt_hora(ts: float) -> str:
    return time.strftime("%H:%M:%S", time.localtime(ts))


# ───────────────────────────── autorreparación aprendida ─────────────────────────────

def aprender_reparacion(causa: str, arreglo: str, historial_path: str) -> None:
    """Guarda una reparación en el historial local (JSONL)."""
    os.makedirs(os.path.dirname(historial_path), exist_ok=True)
    entrada = {
        "t": time.time(),
        "causa": causa,
        "arreglo": arreglo,
    }
    with open(historial_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entrada, ensure_ascii=False) + "\n")


def causas_repetidas(historial_path: str, ventana_s: float = 7 * 86400, min_repeticiones: int = 3) -> list[str]:
    """Devuelve causas que se repiten ≥ min_repeticiones en la ventana."""
    if not os.path.exists(historial_path):
        return []
    ahora = time.time()
    contador: dict[str, int] = {}
    with open(historial_path, encoding="utf-8") as f:
        for linea in f:
            try:
                e = json.loads(linea)
                if ahora - e.get("t", 0) <= ventana_s:
                    contador[e.get("causa", "")] = contador.get(e.get("causa", ""), 0) + 1
            except json.JSONDecodeError:
                continue
    return [c for c, n in contador.items() if n >= min_repeticiones]


def proponer_arreglo_fondo(causa: str, historial_path: str) -> Optional[str]:
    """Busca el arreglo más frecuente para una causa repetida."""
    if not os.path.exists(historial_path):
        return None
    arreglos: dict[str, int] = {}
    with open(historial_path, encoding="utf-8") as f:
        for linea in f:
            try:
                e = json.loads(linea)
                if e.get("causa") == causa and e.get("arreglo"):
                    arreglos[e["arreglo"]] = arreglos.get(e["arreglo"], 0) + 1
            except json.JSONDecodeError:
                continue
    if not arreglos:
        return None
    return max(arreglos.items(), key=lambda x: x[1])[0]


def adelantar_comprobacion(agenda: AgendaDirectores, tipo: TipoDirector, causa: str, ahora: float) -> bool:
    """Si la causa se repite, adelanta la próxima comprobación y registra la causa."""
    estado = agenda.estados[tipo]
    if estado.ultima_causa == causa:
        estado.proxima_programada = ahora + 60.0  # comprobar en 1 min
        return True
    return False


# ───────────────────────────── integración con historial_eventos.py ─────────────────────────────

def _importar_historial_eventos():
    """Importa historial_eventos.py de forma perezosa."""
    try:
        import historial_eventos as HE
        return HE
    except ImportError:
        return None


def normalizar_causa(texto: str) -> str:
    """Normaliza una causa usando la misma lógica que historial_eventos.py (causa())."""
    HE = _importar_historial_eventos()
    if HE and hasattr(HE, 'causa'):
        return HE.causa(texto)
    # Fallback si no está disponible
    import re
    _NUM = re.compile(r"\b\d+([.,]\d+)?\b")
    _HEX = re.compile(r"\b[0-9a-f]{7,40}\b")
    _RAMA = re.compile(r"\b(ola|nube|dir|sup)/[\w./-]+")
    s = str(texto or "").strip().lower()
    s = _RAMA.sub(r"\1/…", s)
    s = _HEX.sub("#", s)
    return _NUM.sub("N", s)[:160]


def detectar_causas_repetidas_historial(
    carpeta_historial: str = os.path.expanduser("~/.starseed/historial-eventos"),
    mes: str | None = None,
    min_repeticiones: int = 3
) -> list[tuple[str, int, str]]:
    """Lee el historial condensado (partes/*.jsonl.gz) y devuelve causas repetidas.
    Devuelve lista de (causa_normalizada, cuenta, ejemplo_texto)."""
    HE = _importar_historial_eventos()
    if not HE:
        return []

    try:
        eventos, cifras = [], []
        for x in HE.leer_partes(carpeta_historial, desde=mes or "", hasta=mes or "9999"):
            if "_dia" in x or "_cabecera" in x:
                continue
            eventos.append(x)

        fallos = {}
        for e in eventos:
            if e.get("tipo") in ("fallo", "estancado", "rechazada", "error"):
                c = normalizar_causa(e.get("texto", ""))
                g = fallos.setdefault(c, {"n": 0, "ejemplo": e.get("texto", "")})
                g["n"] += 1

        return [(c, g["n"], g["ejemplo"]) for c, g in fallos.items() if g["n"] >= min_repeticiones]
    except Exception:
        return []


def proponer_arreglo_desde_historial(
    causa_normalizada: str,
    carpeta_historial: str = os.path.expanduser("~/.starseed/historial-eventos"),
    mes: str | None = None
) -> Optional[str]:
    """Busca en el historial condensado qué arreglo se aplicó a esta causa.
    Nota: el historial condensado no guarda 'arreglo' explícito, pero se puede inferir
    de eventos tipo 'reparado' cercanos en tiempo a la causa."""
    HE = _importar_historial_eventos()
    if not HE:
        return None

    try:
        eventos = []
        for x in HE.leer_partes(carpeta_historial, desde=mes or "", hasta=mes or "9999"):
            if "_dia" in x or "_cabecera" in x:
                continue
            eventos.append(x)

        # Buscar eventos de reparación posteriores a la causa
        arreglos: dict[str, int] = {}
        for i, e in enumerate(eventos):
            if normalizar_causa(e.get("texto", "")) == causa_normalizada:
                # Mirar los siguientes eventos por si hay una reparación
                for j in range(i + 1, min(i + 10, len(eventos))):
                    ej = eventos[j]
                    if ej.get("tipo") == "reparado" and ej.get("texto"):
                        arr = normalizar_causa(ej["texto"])  # usar el texto de la reparación como clave
                        arreglos[arr] = arreglos.get(arr, 0) + 1
                        break

        if not arreglos:
            return None
        return max(arreglos.items(), key=lambda x: x[1])[0]
    except Exception:
        return None


# ───────────────────────────── persistencia ─────────────────────────────

AGENDA_ESTADO = os.path.expanduser("~/.starseed/agenda-directores.json")
REPARACIONES_HISTORIAL = os.path.expanduser("~/.starseed/reparaciones-directores.jsonl")
HISTORIAL_EVENTOS_CARPETA = os.path.expanduser("~/.starseed/historial-eventos")


def registrar_reparacion_en_ambos(
    causa: str,
    arreglo: str,
    historial_local: str = REPARACIONES_HISTORIAL
) -> None:
    """Registra una reparación tanto en el historial local JSONL como en el bus de eventos (relevo_eventos).
    El bus de eventos lo recoge historial_eventos.py en su pasada diaria."""
    causa_norm = normalizar_causa(causa)
    aprender_reparacion(causa_norm, arreglo, historial_local)
    # También publicar en el bus para que historial_eventos.py lo condense
    try:
        import director_chat
        director_chat.publicar(
            f"Reparación aprendida: {causa_norm} → {arreglo}",
            de="director-autocuracion",
            rol="director",
            tipo="hecho"
        )
    except Exception:
        pass


def guardar_estado(agenda: AgendaDirectores) -> None:
    """Guarda el estado de la agenda (solo campos serializables)."""
    datos = {
        "estados": {
            tipo.value: {
                "ultima_ejecucion": e.ultima_ejecucion,
                "proxima_programada": e.proxima_programada,
                "ultima_actividad_real": e.ultima_actividad_real,
                "ultima_causa": e.ultima_causa,
                "ultimo_arreglo": e.ultimo_arreglo,
            }
            for tipo, e in agenda.estados.items()
        },
        "reactivador_en_marcha": agenda.reactivador_en_marcha,
    }
    os.makedirs(os.path.dirname(AGENDA_ESTADO), exist_ok=True)
    with open(AGENDA_ESTADO + ".tmp", "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(AGENDA_ESTADO + ".tmp", AGENDA_ESTADO)


def cargar_estado(agenda: AgendaDirectores) -> AgendaDirectores:
    """Carga el estado guardado en la agenda."""
    try:
        with open(AGENDA_ESTADO, encoding="utf-8") as f:
            datos = json.load(f)
        for tipo_str, e in datos.get("estados", {}).items():
            try:
                tipo = TipoDirector(tipo_str)
                if tipo in agenda.estados:
                    agenda.estados[tipo].ultima_ejecucion = e.get("ultima_ejecucion", 0.0)
                    agenda.estados[tipo].proxima_programada = e.get("proxima_programada", 0.0)
                    agenda.estados[tipo].ultima_actividad_real = e.get("ultima_actividad_real", 0.0)
                    agenda.estados[tipo].ultima_causa = e.get("ultima_causa", "")
                    agenda.estados[tipo].ultimo_arreglo = e.get("ultimo_arreglo", "")
            except ValueError:
                continue
        agenda.reactivador_en_marcha = datos.get("reactivador_en_marcha", False)
    except (OSError, json.JSONDecodeError):
        pass
    return agenda


# ───────────────────────────── integración con gobernador ─────────────────────────────

def paso_gobernador(agenda: AgendaDirectores, ahora: float, lanzar_fn: Callable[[TipoDirector], None]) -> list[str]:
    """Un paso del gobernador: elige y lanza el siguiente director que toca.
    Devuelve lista de lo que lanzó (para log)."""
    # Cargar estado pero preservar reactivador_en_marcha si ya está True en memoria
    reactivador_activo = agenda.reactivador_en_marcha
    cargar_estado(agenda)
    if reactivador_activo:
        agenda.reactivador_en_marcha = True
    lanzados = []

    tipo = elegir_siguiente(agenda, ahora)
    if tipo:
        registrar_inicio(agenda, tipo, ahora)
        guardar_estado(agenda)
        try:
            lanzar_fn(tipo)
            lanzados.append(tipo.value)
        except Exception as e:
            registrar_fin(agenda, tipo, ahora, causa=f"error al lanzar: {e}")
            guardar_estado(agenda)

    return lanzados


# ───────────────────────────── diagnóstico del reactivador ─────────────────────────────

def diagnosticar_reactivador(agenda: AgendaDirectores, ahora: float, ultima_ejecucion_reactivador: float) -> str:
    """Diagnostica por qué el reactivador no ha vuelto a correr.
    Devuelve explicación legible."""
    estado = agenda.estados[TipoDirector.REACTIVADOR]
    ritmo = agenda.ritmos[TipoDirector.REACTIVADOR]

    if ultima_ejecucion_reactivador == 0.0:
        return "El reactivador nunca se ha ejecutado (no hay registro previo)."

    transcurrido = ahora - ultima_ejecucion_reactivador
    if transcurrido < ritmo.intervalo_base_s:
        return f"El reactivador corrió hace {transcurrido / 60:.0f} min; su ritmo base es {ritmo.intervalo_base_s / 60:.0f} min. Aún no toca."

    if estado.en_ejecucion:
        return "El reactivador está marcado como 'en ejecución' (posible ejecución colgada o no finalizada)."

    if agenda.reactivador_en_marcha:
        return "Hay un reactivador en marcha según la agenda (cerrojo activo)."

    # Verificar disparadores que deberían haberlo lanzado
    for disp in agenda.disparadores.get(TipoDirector.REACTIVADOR, []):
        try:
            if disp.comprobar():
                return f"Disparador '{disp.nombre}' se cumple pero no se lanzó: posible fallo en el gobernador."
        except Exception:
            pass

    return (f"El reactivador corrió hace {transcurrido / 60:.0f} min (ritmo: {ritmo.intervalo_base_s / 60:.0f} min). "
            f"No hay disparadores activos. El gobernador debería haberlo relanzado; "
            f"posible: gobernador detenido, cerrojo no liberado, o agenda no consultada.")


if __name__ == "__main__":
    agenda = crear_agenda_defecto()
    agenda = cargar_estado(agenda)
    ahora = time.time()
    print(json.dumps(medidor_honesto(agenda, ahora), ensure_ascii=False, indent=1))