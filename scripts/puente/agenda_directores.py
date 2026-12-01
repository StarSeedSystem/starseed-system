#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agenda de directores de MetaGenesis: cada tipo con su ritmo y disparadores.

El gobernador (cada 60 s) consulta `schedule(ahora)` y lanza lo que toca.
El reactivador completo corre también solo cada cierto tiempo aunque no haya alarmas.
Autorreparación aprendida: cada reparación queda en historial con causa y arreglo.
"""
from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
AGENDA_JSON = os.path.expanduser("~/.starseed/agenda_directores.json")
CERROJO_REACTIVADOR = os.path.expanduser("~/.starseed/cerrojos/reactivador.lock")

# ── Tipos de directores con su ritmo base y disparadores ──────────────────────────
# Ritmo: "30s", "2min", "15min", "1h", "6h", etc.
# Disparadores: hechos que adelantan la comprobación

DIRECTORES: dict[str, dict[str, Any]] = {
    "presidente": {
        "ritmo": "15min",
        "disparadores": [
            "cola_con_pendientes_y_cero_en_curso",
            "error_critico",
            "servicio_caido",
            "compilacion_terminada",
        ],
        "descripcion": "Director presidente: visión global, prioridades, escalado a Maggasukha",
    },
    "produccion": {
        "ritmo": "5min",
        "disparadores": [
            "cola_con_pendientes_y_cero_en_curso",
            "encargo_integrado",
            "error_en_puerta",
        ],
        "descripcion": "Director de producción: que el enjambre escriba, puertas en verde, integración",
    },
    "pruebas": {
        "ritmo": "10min",
        "disparadores": [
            "nuevas_pruebas_pendientes",
            "test_fallido",
            "cobertura_baja",
        ],
        "descripcion": "Director de pruebas: vitest, tests de integración, cobertura",
    },
    "verificacion": {
        "ritmo": "10min",
        "disparadores": [
            "revision_bloqueada",
            "aprobacion_pendiente",
            "veredicto_pendiente",
        ],
        "descripcion": "Director de verificación: revisores, veredictos Jev, aprobaciones",
    },
    "diseno": {
        "ritmo": "30min",
        "disparadores": [
            "cambio_ui_pendiente",
            "tokens_desactualizados",
            "accesibilidad",
        ],
        "descripcion": "Director de diseño: Trinity, tokens, accesibilidad, MASTER.md",
    },
    "optimizador": {
        "ritmo": "1h",
        "disparadores": [
            "rendimiento_degradado",
            "memoria_alta",
            "build_lento",
        ],
        "descripcion": "Director optimizador: rendimiento, RAM, disco, build, cachés",
    },
    "capacidad": {
        "ritmo": "5min",
        "disparadores": [
            "cola_con_pendientes_y_cero_en_curso",
            "trabajadores_libres",
            "proveedor_volvio",
        ],
        "descripcion": "Director de capacidad: más agentes, buscar capacidad, nube, A1",
    },
    "supervisores": {
        "ritmo": "2min",
        "disparadores": [
            "enjambre_atascado",
            "proveedor_sin_cupo",
            "tarea_estancada",
        ],
        "descripcion": "Supervisores: enjambre, proveedores, tareas colgadas, vigilante",
    },
    "restauradores": {
        "ritmo": "10min",
        "disparadores": [
            "servicio_caido",
            "worktree_bloqueado",
            "disco_lleno",
            "orquestador_parado",
        ],
        "descripcion": "Restauradores: servicios, worktrees, disco, orquestador, Genesis",
    },
    "protectores": {
        "ritmo": "30min",
        "disparadores": [
            "creditos_bajos",
            "cuota_agotada",
            "seguridad",
            "privacidad",
        ],
        "descripcion": "Protectores: créditos, cuotas, claves, freno Supabase, límites",
    },
}


# ── Lógica pura ──────────────────────────────────────────────────────────────────

_RITMO_RE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*(s|seg|min|mins|h|hrs?)\s*$", re.IGNORECASE)


def parsear_ritmo(ritmo: str) -> int:
    """PURA. Convierte "30s", "2min", "15min", "1h", "3h" a segundos.
    Lanza ValueError si el formato no es válido."""
    m = _RITMO_RE.match(ritmo.strip())
    if not m:
        raise ValueError(f"Ritmo inválido: '{ritmo}'. Formatos: '30s', '2min', '15min', '1h', '3h'")
    valor = float(m.group(1).replace(",", "."))
    unidad = m.group(2).lower()
    if unidad.startswith("s"):
        return int(valor)
    if unidad.startswith("min"):
        return int(valor * 60)
    if unidad.startswith("h"):
        return int(valor * 3600)
    raise ValueError(f"Unidad desconocida en ritmo: '{unidad}'")


@dataclass
class DirectorEstado:
    """Estado de un director en la agenda."""
    tipo: str
    ultima_actividad: float = 0.0
    proxima_programada: float = 0.0
    enfriamiento_hasta: float = 0.0
    ejecuciones_consecutivas: int = 0
    ultima_causa: str = ""
    ultima_reparacion: str = ""


@dataclass
class AgendaDirectores:
    """Agenda completa: lee/escribe agenda.json y decide qué director toca."""
    directores: dict[str, DirectorEstado] = field(default_factory=dict)
    reactivador_en_marcha: bool = False
    reactivador_ultimo: float = 0.0
    reactivador_ritmo_s: int = 3600  # 1h por defecto para reactivador completo
    _historial_cache: dict[str, list[dict]] = field(default_factory=dict, repr=False)

    def __post_init__(self):
        self.cargar()

    def cargar(self) -> None:
        """Carga agenda.json si existe; si no, crea estado inicial desde DIRECTORES."""
        if os.path.exists(AGENDA_JSON):
            try:
                with open(AGENDA_JSON, encoding="utf-8") as f:
                    datos = json.load(f)
                self.reactivador_en_marcha = datos.get("reactivador_en_marcha", False)
                self.reactivador_ultimo = datos.get("reactivador_ultimo", 0.0)
                self.reactivador_ritmo_s = datos.get("reactivador_ritmo_s", 3600)
                for tipo, info in DIRECTORES.items():
                    est = datos.get("directores", {}).get(tipo, {})
                    self.directores[tipo] = DirectorEstado(
                        tipo=tipo,
                        ultima_actividad=est.get("ultima_actividad", 0.0),
                        proxima_programada=est.get("proxima_programada", 0.0),
                        enfriamiento_hasta=est.get("enfriamiento_hasta", 0.0),
                        ejecuciones_consecutivas=est.get("ejecuciones_consecutivas", 0),
                        ultima_causa=est.get("ultima_causa", ""),
                        ultima_reparacion=est.get("ultima_reparacion", ""),
                    )
                # Asegurar que todos los directores de DIRECTORES existan
                for tipo in DIRECTORES:
                    if tipo not in self.directores:
                        self.directores[tipo] = DirectorEstado(tipo=tipo)
            except (OSError, json.JSONDecodeError):
                self._inicializar_desde_cero()
        else:
            self._inicializar_desde_cero()

    def _inicializar_desde_cero(self) -> None:
        ahora = time.time()
        self.directores = {}
        for tipo, info in DIRECTORES.items():
            ritmo_s = parsear_ritmo(info["ritmo"])
            self.directores[tipo] = DirectorEstado(
                tipo=tipo,
                ultima_actividad=0.0,
                proxima_programada=ahora + ritmo_s,
                enfriamiento_hasta=0.0,
            )
        self.reactivador_en_marcha = False
        self.reactivador_ultimo = 0.0
        self.reactivador_ritmo_s = 3600
        self.guardar()

    def guardar(self) -> None:
        """Escribe agenda.json atómicamente."""
        try:
            os.makedirs(os.path.dirname(AGENDA_JSON), exist_ok=True)
            datos = {
                "reactivador_en_marcha": self.reactivador_en_marcha,
                "reactivador_ultimo": self.reactivador_ultimo,
                "reactivador_ritmo_s": self.reactivador_ritmo_s,
                "directores": {
                    tipo: {
                        "ultima_actividad": est.ultima_actividad,
                        "proxima_programada": est.proxima_programada,
                        "enfriamiento_hasta": est.enfriamiento_hasta,
                        "ejecuciones_consecutivas": est.ejecuciones_consecutivas,
                        "ultima_causa": est.ultima_causa,
                        "ultima_reparacion": est.ultima_reparacion,
                    }
                    for tipo, est in self.directores.items()
                },
            }
            tmp = AGENDA_JSON + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(datos, f, ensure_ascii=False, indent=1)
            os.replace(tmp, AGENDA_JSON)
        except OSError:
            pass

    def ritmo_segundos(self, tipo: str) -> int:
        """Ritmo base en segundos para un tipo de director."""
        return parsear_ritmo(DIRECTORES[tipo]["ritmo"])

    def disparadores(self, tipo: str) -> list[str]:
        """Lista de disparadores para un tipo."""
        return DIRECTORES[tipo].get("disparadores", [])

    def schedule(self, ahora: float, disparos: Optional[list[str]] = None) -> list[str]:
        """Qué directores toca ejecutar AHORA.
        `disparos`: lista de hechos ocurridos (adelantan la comprobación).
        Devuelve lista de tipos de director a lanzar (máximo uno a la vez si hay reactivador)."""
        if disparos is None:
            disparos = []

        candidatos = []
        for tipo, est in self.directores.items():
            if est.enfriamiento_hasta > ahora:
                continue
            ritmo_s = self.ritmo_segundos(tipo)
            # Si hay disparadores relevantes para este director, adelantar
            adelantar = any(d in self.disparadores(tipo) for d in disparos)
            # Si nunca se ejecutó (ultima_actividad == 0), usar proxima_programada que se inicializó a ahora + ritmo
            if est.ultima_actividad == 0.0:
                objetivo = est.proxima_programada
            else:
                objetivo = est.ultima_actividad + ritmo_s
            if adelantar:
                objetivo = ahora
            if ahora >= objetivo:
                candidatos.append((tipo, objetivo))

        # Ordenar por más urgente (objetivo más antiguo)
        candidatos.sort(key=lambda x: x[1])
        return [t for t, _ in candidatos]

    def marcar_inicio(self, tipo: str, ahora: float, causa: str = "") -> None:
        """Marca que un director empieza su ejecución."""
        est = self.directores.get(tipo)
        if not est:
            return
        est.ultima_causa = causa
        est.enfriamiento_hasta = ahora + 30  # enfriamiento mínimo 30s anti-rebotes
        self.guardar()

    def marcar_fin(self, tipo: str, ahora: float, reparacion: str = "", exito: bool = True) -> None:
        """Marca que un director terminó su ejecución."""
        est = self.directores.get(tipo)
        if not est:
            return
        est.ultima_actividad = ahora
        ritmo_s = self.ritmo_segundos(tipo)
        est.proxima_programada = ahora + ritmo_s
        est.enfriamiento_hasta = 0.0
        if reparacion:
            est.ultima_reparacion = reparacion
            self._aprender_reparacion(tipo, est.ultima_causa, reparacion, exito, ahora)
        if exito:
            est.ejecuciones_consecutivas += 1
        else:
            est.ejecuciones_consecutivas = 0
        self.guardar()

    def _aprender_reparacion(self, tipo: str, causa: str, reparacion: str, exito: bool, ahora: float) -> None:
        """Registra la reparación en historial_eventos para autoaprendizaje."""
        try:
            import historial_eventos as HE
            clave = HE.causa(causa)
            # Contar repeticiones de esta causa en el historial local
            repeticiones = self._contar_repeticiones_causa(clave)
            if repeticiones >= 2 and exito:
                # Misma causa 3+ veces: proponer encargo de fondo
                self._encolar_reparacion_fondo(tipo, causa, reparacion, ahora)
        except Exception:
            pass

    def _contar_repeticiones_causa(self, clave: str) -> int:
        """Cuenta cuántas veces ha aparecido esta causa en el historial."""
        try:
            import historial_eventos as HE
            eventos = list(HE.leer_partes())
            return sum(1 for e in eventos if e.get("tipo") in ("fallo", "error", "reparado") and HE.causa(e.get("texto", "")) == clave)
        except Exception:
            return 0

    def _encolar_reparacion_fondo(self, tipo: str, causa: str, reparacion: str, ahora: float) -> None:
        """Encola una tarea de reparación de fondo en la cola de MetaGenesis."""
        try:
            olas = os.path.join(os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO)),
                                "starseed_memory_root", "olas")
            cola = os.path.join(olas, f"cola-metagenesis-{time.strftime('%Y%m%d', time.localtime(ahora))}.json")
            os.makedirs(olas, exist_ok=True)
            tarea = {
                "id": f"reparacion-{tipo}-{int(ahora)}",
                "ola": "metagenesis",
                "titulo": f"Reparación de fondo: {tipo} - {causa[:80]}",
                "archivos": ["scripts/puente/autocuracion_mando.py"],
                "depende": [],
                "prompt": (f"Causa repetida ({tipo}): {causa}\n"
                          f"Arreglo que funcionó: {reparacion}\n\n"
                          f"Automatiza este arreglo para que no vuelva a hacer falta intervención manual. "
                          f"Modifica la pieza correspondiente para que se autorrepare."),
                "modelo": "agy/gemini-4-neon-medium",
            }
            datos = []
            if os.path.exists(cola):
                with open(cola, encoding="utf-8") as f:
                    datos = json.load(f)
                    if isinstance(datos, dict):
                        datos = datos.get("tareas", [])
            datos.append(tarea)
            tmp = cola + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(datos, f, ensure_ascii=False, indent=1)
            os.replace(tmp, cola)
        except Exception:
            pass

    def reactivador_completo_toca(self, ahora: float) -> bool:
        """¿Toca ejecutar el reactivador completo (aunque no haya alarmas)?"""
        if self.reactivador_en_marcha:
            return False
        return ahora - self.reactivador_ultimo >= self.reactivador_ritmo_s

    def reactivador_iniciar(self, ahora: float) -> bool:
        """Intenta adquirir el cerrojo y marcar reactivador en marcha. Devuelve True si lo consiguió."""
        if self.reactivador_en_marcha:
            return False
        try:
            os.makedirs(os.path.dirname(CERROJO_REACTIVADOR), exist_ok=True)
            with open(CERROJO_REACTIVADOR, "a+") as f:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return False
        self.reactivador_en_marcha = True
        self.reactivador_ultimo = ahora
        self.guardar()
        return True

    def reactivador_terminar(self, ahora: float) -> None:
        """Marca reactivador como terminado y libera cerrojo."""
        self.reactivador_en_marcha = False
        self.reactivador_ultimo = ahora
        self.guardar()
        try:
            with open(CERROJO_REACTIVADOR, "a+") as f:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_UN)
        except OSError:
            pass

    def medidor_honesto(self) -> dict[str, dict[str, Any]]:
        """Datos para Genesis/MetaGenesis: por director, última actividad real y próxima programada."""
        ahora = time.time()
        salida = {}
        for tipo, est in self.directores.items():
            ritmo_s = self.ritmo_segundos(tipo)
            ultima = est.ultima_actividad
            proxima = est.proxima_programada
            if ultima == 0:
                ultima_str = "nunca"
                proxima_str = time.strftime("%H:%M:%S", time.localtime(proxima))
            else:
                ultima_str = time.strftime("%H:%M:%S", time.localtime(ultima))
                proxima_str = time.strftime("%H:%M:%S", time.localtime(proxima))
            en_enfriamiento = est.enfriamiento_hasta > ahora
            salida[tipo] = {
                "ultima_actividad": ultima_str,
                "proxima_programada": proxima_str,
                "segundos_desde_ultima": int(ahora - ultima) if ultima else None,
                "segundos_hasta_proxima": max(0, int(proxima - ahora)),
                "en_enfriamiento": en_enfriamiento,
                "ejecuciones_consecutivas": est.ejecuciones_consecutivas,
                "ultima_causa": est.ultima_causa,
                "ultima_reparacion": est.ultima_reparacion,
                "ritmo": DIRECTORES[tipo]["ritmo"],
                "descripcion": DIRECTORES[tipo]["descripcion"],
            }
        salida["reactivador_completo"] = {
            "ultima_ejecucion": time.strftime("%H:%M:%S", time.localtime(self.reactivador_ultimo)) if self.reactivador_ultimo > 0 else "nunca",
            "proxima_programada": time.strftime("%H:%M:%S", time.localtime(self.reactivador_ultimo + self.reactivador_ritmo_s)) if self.reactivador_ultimo > 0 else time.strftime("%H:%M:%S", time.localtime(time.time() + self.reactivador_ritmo_s)),
            "en_marcha": self.reactivador_en_marcha,
            "ritmo": f"{self.reactivador_ritmo_s // 60}min" if self.reactivador_ritmo_s % 3600 == 0 else f"{self.reactivador_ritmo_s}s",
        }
        return salida


# Instancia global (singleton de módulo)
_AGENDA: Optional[AgendaDirectores] = None


def agenda() -> AgendaDirectores:
    """Acceso a la agenda singleton."""
    global _AGENDA
    if _AGENDA is None:
        _AGENDA = AgendaDirectores()
    return _AGENDA


def reiniciar_agenda() -> None:
    """Para pruebas: fuerza reinicialización."""
    global _AGENDA
    _AGENDA = None


def schedule(ahora: Optional[float] = None, disparos: Optional[list[str]] = None) -> list[str]:
    """Función de conveniencia para el gobernador: qué directores toca ahora."""
    return agenda().schedule(ahora or time.time(), disparos)


def medidor() -> dict[str, dict[str, Any]]:
    """Datos del medidor honesto para Genesis/MetaGenesis."""
    return agenda().medidor_honesto()


if __name__ == "__main__":
    import sys
    a = agenda()
    if len(sys.argv) > 1 and sys.argv[1] == "medidor":
        print(json.dumps(a.medidor_honesto(), ensure_ascii=False, indent=1))
    else:
        ahora = time.time()
        print("Directores que tocan ahora:", schedule(ahora))
        print("\nMedidor:")
        print(json.dumps(a.medidor_honesto(), ensure_ascii=False, indent=1))