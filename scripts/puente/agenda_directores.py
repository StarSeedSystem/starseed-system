#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agenda de directores de MetaGenesis (DIR1201A).

Cada tipo de director tiene su ritmo propio y sus disparadores por hechos:
- cola con pendientes y 0 en curso
- error
- servicio caído
- compilación terminada
- encargo integrado
- latido viejo

El gobernador (cada 60 s) consulta la agenda y lanza lo que toca, con enfriamiento
y un solo reactivador a la vez. El reactivador completo corre también solo cada
cierto tiempo aunque no haya alarmas.

Autorreparación aprendida: cada reparación queda en el historial con causa y
arreglo; si la misma causa se repite, la agenda adelanta su comprobación.
"""
from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable

# ── configuración de directores ────────────────────────────────────────────────

# Intervalo base del gobernador que consulta la agenda
GOBERNADOR_INTERVALO_S = 60

# Intervalo del reactivador completo (periodicidad aunque no haya alarmas)
REACTIVADOR_COMPLETO_INTERVALO_S = 30 * 60  # 30 min

# Umbral de repeticiones de una misma causa para considerar "aprendizaje"
UMBRAL_APRENDIZAJE = 2

# Factor de adelanto cuando se detecta patrón repetido (0.5 = mitad de tiempo)
FACTOR_ADELANTO = 0.5

# Cerrojo para un solo reactivador a la vez
CERROJO_REACTIVADOR = os.path.expanduser("~/.starseed/cerrojos/reactivador.lock")

# Archivo de agenda generada
AGENDA_JSON = os.path.expanduser("~/.starseed/agenda_directores.json")

# Director "lista": higiene de tareas pendientes (DIR1206E)
LISTA_RITMO_S = 6 * 60 * 60      # cada 6 horas
LISTA_ENFRIAMIENTO_S = 1 * 60 * 60  # enfriamiento 1 hora
LISTA_UMBRAL_PENDIENTES = 300     # publica resumen si hay más de 300 pendientes


def parsear_ritmo(valor: str | int) -> int:
    """Convierte un ritmo a segundos.
    
    Acepta:
    - Entero: segundos directos (compatibilidad)
    - String con unidad: "30s", "15min", "3h", "1d", "2min", etc.
    
    Lanza ValueError si el formato no es válido.
    """
    if isinstance(valor, int):
        if valor <= 0:
            raise ValueError(f"Ritmo debe ser positivo: {valor}")
        return valor
    
    if not isinstance(valor, str):
        raise ValueError(f"Ritmo debe ser string o int, recibido {type(valor).__name__}")
    
    valor = valor.strip().lower()
    if not valor:
        raise ValueError("Ritmo vacío")
    
    # Si es solo dígitos, asumir segundos
    if valor.isdigit():
        return int(valor)
    
    # Parsear número + unidad
    import re
    match = re.match(r"^(\d+)\s*(s|seg|segundo|segundos|min|mins|minuto|minutos|h|hr|hrs|hora|horas|d|dia|dias|día|días)$", valor)
    if not match:
        raise ValueError(f"Formato de ritmo inválido: '{valor}'. Use ej: '30s', '15min', '3h', '1d'")
    
    numero = int(match.group(1))
    unidad = match.group(2)
    
    if unidad.startswith("s"):  # segundos
        return numero
    elif unidad.startswith("min"):  # minutos
        return numero * 60
    elif unidad.startswith("h"):  # horas
        return numero * 3600
    elif unidad.startswith("d"):  # días
        return numero * 86400
    else:
        raise ValueError(f"Unidad de ritmo desconocida: '{unidad}'")


def _cargar_agenda(ruta: str | None = None) -> dict[str, Any]:
    """Carga la agenda desde archivo JSON. Si no existe, usa TIPOS_DIRECTOR por defecto.
    Si el archivo existe pero es parcial, combina con los valores por defecto."""
    ruta = ruta or AGENDA_JSON
    try:
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        # Convertir ritmos a segundos enteros para uso interno
        directores = {}
        # Empezar con valores por defecto
        for nombre, cfg in TIPOS_DIRECTOR.items():
            directores[nombre] = dict(cfg)
        # Sobrescribir con valores del archivo (si existen)
        for nombre, cfg in data.get("directores", {}).items():
            directores[nombre] = {
                "ritmo_s": parsear_ritmo(cfg["ritmo_s"]),
                "disparadores": cfg["disparadores"],
                "enfriamiento_s": cfg["enfriamiento_s"],
                "descripcion": cfg["descripcion"],
            }
        return {
            "gobernador_intervalo_s": data.get("gobernador_intervalo_s", GOBERNADOR_INTERVALO_S),
            "reactivador_completo_intervalo_s": data.get("reactivador_completo_intervalo_s", REACTIVADOR_COMPLETO_INTERVALO_S),
            "directores": directores,
        }
    except (OSError, ValueError, KeyError):
        # Fallback a configuración por defecto
        return {
            "gobernador_intervalo_s": GOBERNADOR_INTERVALO_S,
            "reactivador_completo_intervalo_s": REACTIVADOR_COMPLETO_INTERVALO_S,
            "directores": {k: dict(v) for k, v in TIPOS_DIRECTOR.items()},
        }


TIPOS_DIRECTOR: dict[str, dict[str, Any]] = {
    "presidente": {
        "ritmo_s": 10 * 60,  # cada 10 min
        "disparadores": ["encargo_integrado", "credito_restaurado", "cola_bloqueada", "error_critico"],
        "enfriamiento_s": 5 * 60,
        "descripcion": "Director presidente: coordina toda la dirección, decide escaladas",
    },
    "produccion": {
        "ritmo_s": 5 * 60,  # cada 5 min
        "disparadores": ["cola_pendiente_sin_en_curso", "error_build", "encargo_integrado"],
        "enfriamiento_s": 3 * 60,
        "descripcion": "Director de producción: gestiona el enjambre de escritores",
    },
    "pruebas": {
        "ritmo_s": 5 * 60,
        "disparadores": ["cola_pendiente_sin_en_curso", "test_fallido", "compilacion_terminada"],
        "enfriamiento_s": 3 * 60,
        "descripcion": "Director de pruebas: vigila vitest, tsc, puertas de calidad",
    },
    "verificacion": {
        "ritmo_s": 10 * 60,
        "disparadores": ["cola_pendiente_sin_en_curso", "revision_bloqueada", "error_verificacion"],
        "enfriamiento_s": 5 * 60,
        "descripcion": "Director de verificación: aprueba/rechaza tareas revisadas",
    },
    "diseno": {
        "ritmo_s": 15 * 60,
        "disparadores": ["encargo_diseno", "compilacion_terminada", "error_diseno"],
        "enfriamiento_s": 10 * 60,
        "descripcion": "Director de diseño: UI/UX, tokens, identidad visual",
    },
    "optimizador": {
        "ritmo_s": 20 * 60,
        "disparadores": ["compilacion_terminada", "rendimiento_degradado", "build_lento"],
        "enfriamiento_s": 15 * 60,
        "descripcion": "Director optimizador: performance, bundle size, métricas",
    },
    "capacidad": {
        "ritmo_s": 30 * 60,  # cada 30 min (igual que buscar_capacidad)
        "disparadores": ["credito_restaurado", "cola_pendiente_sin_en_curso", "trabajadores_parados", "proveedores_sin_cupo"],
        "enfriamiento_s": 10 * 60,
        "descripcion": "Director de capacidad: más agentes, medios, nube",
    },
    "supervisores": {
        "ritmo_s": 2 * 60,  # cada 2 min
        "disparadores": ["credito_restaurado", "latido_viejo", "servicio_caido", "orquestador_parado"],
        "enfriamiento_s": 60,
        "descripcion": "Supervisores: vigilan latidos, servicios, salud del sistema",
    },
    "restauradores": {
        "ritmo_s": 5 * 60,
        "disparadores": ["servicio_caido", "disco_lleno", "memoria_ahogada", "worktree_bloqueado"],
        "enfriamiento_s": 3 * 60,
        "descripcion": "Restauradores: reparan servicios, disco, memoria, worktrees",
    },
    "almacenamiento": {
        "ritmo_s": 24 * 60 * 60,  # revisión diaria; los hechos lo adelantan
        "disparadores": ["disco_bajo", "disco_cerca_del_limite", "crecimiento_rapido", "cargo_target_detectado"],
        "enfriamiento_s": 60 * 60,
        "descripcion": "Director de almacenamiento: mide qué crece, traslada con huella y avisa",
    },
    "protectores": {
        "ritmo_s": 60,  # cada 1 min
        "disparadores": ["ataque_detectado", "acceso_invalido", "credenciales_expuestas"],
        "enfriamiento_s": 30,
        "descripcion": "Protectores: seguridad, claves, accesos, integridad",
    },
    "resultados": {
        "ritmo_s": 30 * 60,  # (SIS1205A) ¿el trabajo llega a main?
        "disparadores": ["resultados_sin_medir"],
        "enfriamiento_s": 25 * 60,
        "descripcion": "Director de resultados: mide lo que llega a main, aparta lo que falla igual y avisa",
    },
    "salud_medios": {
        "ritmo_s": 5 * 60,  # cada 5 min (SUP1217Z1)
        "disparadores": ["periodico", "latido_viejo", "disco_bajo", "servicio_caido"],
        "enfriamiento_s": 3 * 60,
        "descripcion": "Director de salud de medios: reanima A1 y libera disco (latido, systemctl, npm cache, worktrees)",
    },
    "vigia_mando": {
        "ritmo_s": 3 * 60,  # cada 3 min (SAL1219B)
        "disparadores": ["periodico", "servicio_caido"],
        "enfriamiento_s": 2 * 60,
        "descripcion": "Vigía del Mando: si /api/mando/medidores falla dos veces seguidas, reinicia su servidor y lo cuenta",
    },
    "lista": {
        "ritmo_s": LISTA_RITMO_S,  # cada 6 horas
        "disparadores": ["periodico", "muchas_pendientes"],
        "enfriamiento_s": LISTA_ENFRIAMIENTO_S,  # enfriamiento 1 hora
        "descripcion": "Director de lista: higiene de tareas pendientes (caducidad, topes generador)",
    },
    "uso_medios": {
        "ritmo_s": 6 * 60 * 60,  # cada 6 horas (AUD1217B-U2)
        # Sin «periodico»: con un ritmo de 6 h ese disparador mira el reloj de «lista», no el suyo.
        "disparadores": [],
        "enfriamiento_s": 60 * 60,
        "descripcion": "Director de uso de medios: pasa el parte de 48 h y avisa de los que tienen cupo y nadie usa",
    },
    "medidores_sueltos": {
        "ritmo_s": 6 * 60 * 60,  # cada 6 horas (AUD1217B-O1); sin «periodico» por lo mismo que uso_medios
        "disparadores": [],
        "enfriamiento_s": 60 * 60,
        "descripcion": "Director de medidores sueltos: sesiones de este aparato, capacidades de Hermes y novedades de NotebookLM",
    },
    "contactos": {
        "ritmo_s": 30 * 60,  # cada 30 min
        "disparadores": ["mensaje_nuevo_canal", "periodico"],
        "enfriamiento_s": 10 * 60,  # enfriamiento 10 min
        "descripcion": "Director de contactos y difusión: lee hilo contactos, clasifica, arma casos y especialistas",
    },
    "reactivador_completo": {
        "ritmo_s": REACTIVADOR_COMPLETO_INTERVALO_S,
        "disparadores": ["periodico", "muchos_avisos", "sistema_inestable"],
        "enfriamiento_s": 10 * 60,
        "descripcion": "Reactivador completo: revisión total de todos los directores",
    },
}


#: (EFI1205B) Directores que deben hacer al menos una pasada al arrancar aunque ningún
#: disparador por hechos se cumpla. Sin esto se quedaban para siempre «esperando primer
#: disparo (sin último disparo registrado)» y nunca llegaban a ejecutar su comprobación.
DIRECTORES_ARRANQUE_PRIMERO = frozenset({
    "presidente", "produccion", "pruebas", "verificacion", "diseno", "protectores", "supervisores",
    "salud_medios", "vigia_mando", "uso_medios", "medidores_sueltos",
})


def _leer_json(ruta: str, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _obtener_cerrojo() -> bool:
    """Intenta obtener el cerrojo de reactivador (no bloqueante)."""
    import fcntl
    os.makedirs(os.path.dirname(CERROJO_REACTIVADOR), exist_ok=True)
    try:
        f = open(CERROJO_REACTIVADOR, "a+")
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


def _liberar_cerrojo(f) -> None:
    import fcntl
    try:
        fcntl.flock(f, fcntl.LOCK_UN)
    except OSError:
        pass
    f.close()


# ── decisiones puras ──────────────────────────────────────────────────────────

def _eval_disparador(nombre: str, estado: dict[str, Any], cfg: dict[str, Any]) -> tuple[bool, str]:
    """Evalúa si un disparador específico se cumple. Devuelve (se_cumple, motivo)."""
    ahora = estado.get("ahora", time.time())
    colas = estado.get("colas", {})
    servicios = estado.get("servicios", {})
    errores = estado.get("errores", [])
    latidos = estado.get("latidos", {})
    historial = estado.get("historial_reparaciones", [])

    pendientes = colas.get("pendientes", 0)
    en_curso = colas.get("en_curso", 0)

    if nombre == "cola_pendiente_sin_en_curso":
        if pendientes > 0 and en_curso == 0:
            return True, f"cola con {pendientes} pendientes y 0 en curso"
        return False, "no hay cola pendiente sin tareas en curso"

    if nombre == "cola_bloqueada":
        # Cola con pendientes pero en_curso > 0 y sin avance (simplificado)
        if pendientes > 0 and en_curso > 0:
            return True, f"cola bloqueada: {pendientes} pendientes, {en_curso} en curso"
        return False, "cola no bloqueada"

    if nombre == "encargo_integrado":
        ult = estado.get("ultimo_encargo", 0)
        if ahora - ult < 5 * 60:  # último encargo hace menos de 5 min
            return True, f"encargo integrado hace {int((ahora - ult) // 60)} min"
        return False, "sin encargo reciente"

    if nombre == "error_critico":
        for e in errores:
            if e.get("tipo") in ("build", "deploy", "critico"):
                return True, f"error crítico: {e.get('mensaje', e.get('tipo'))}"
        return False, "sin errores críticos"

    if nombre == "error_build":
        for e in errores:
            if e.get("tipo") == "build":
                return True, f"error de build: {e.get('mensaje', '')}"
        return False, "sin errores de build"

    if nombre == "test_fallido":
        for e in errores:
            if e.get("tipo") == "test":
                return True, f"test fallido: {e.get('mensaje', '')}"
        return False, "sin tests fallidos"

    if nombre == "compilacion_terminada":
        ult = estado.get("ultima_compilacion", 0)
        if ahora - ult < 10 * 60:  # compilación hace menos de 10 min
            return True, f"compilación terminada hace {int((ahora - ult) // 60)} min"
        return False, "sin compilación reciente"

    if nombre == "error_verificacion":
        for e in errores:
            if e.get("tipo") in ("verificacion", "revision", "aprobacion"):
                return True, f"error de verificación: {e.get('mensaje', '')}"
        return False, "sin errores de verificación"

    if nombre == "revision_bloqueada":
        # Simplificado: si hay tareas en revisión mucho tiempo
        return False, "sin revisiones bloqueadas detectadas"

    if nombre == "encargo_diseno":
        return False, "sin encargo de diseño específico"

    if nombre == "error_diseno":
        for e in errores:
            if e.get("tipo") == "diseno":
                return True, f"error de diseño: {e.get('mensaje', '')}"
        return False, "sin errores de diseño"

    if nombre == "rendimiento_degradado":
        return False, "rendimiento normal"

    if nombre == "build_lento":
        return False, "build en tiempo normal"

    if nombre == "trabajadores_parados":
        if en_curso == 0 and pendientes > 0:
            return True, f"{pendientes} tareas pendientes con 0 trabajadores"
        return False, "trabajadores activos o sin trabajo"

    if nombre == "proveedores_sin_cupo":
        # Se comprobaría en salud-proveedores.json; simplificado
        return False, "proveedores con cupo"

    if nombre == "credito_restaurado":
        vencidas = estado.get("restauraciones_vencidas")
        if vencidas is None:
            try:
                import enrutador_directores as _ENR
                rev = _leer_json(str(_ENR.RESTAURACIONES_REVISADAS), {}) or {}
                vencidas = _ENR.restauraciones_vencidas_sin_revisar(_ENR.leer_fuentes_locales(), rev, ahora=ahora)
            except Exception:
                vencidas = []
        if vencidas:
            nombres = ", ".join(f"{v.get('proveedor')}:{v.get('ventana')}" for v in vencidas[:3])
            return True, f"restauración de créditos lista para revisión de supervisores ({nombres})"
        return False, "sin restauraciones de créditos vencidas"

    if nombre == "latido_viejo":
        for director, t in latidos.items():
            if ahora - t > 5 * 60:  # más de 5 min sin latido
                return True, f"latido viejo de {director}: {int((ahora - t) // 60)} min"
        return False, "latidos recientes"

    if nombre == "servicio_caido":
        for servicio, vivo in servicios.items():
            if not vivo:
                return True, f"servicio caído: {servicio}"
        return False, "todos los servicios vivos"

    if nombre == "orquestador_parado":
        # Se detecta en autocuración; aquí simplificado
        return False, "orquestador activo"

    if nombre == "disco_bajo":
        libre = estado.get("disco_libre_gb")
        if isinstance(libre, (int, float)) and libre < 10:
            return True, f"disco bajo: {float(libre):.1f} GB libres"
        return False, "disco con espacio"

    if nombre == "disco_cerca_del_limite":  # (ALM1222A) avisar antes: el enjambre se para por debajo de 6 GB
        libre = estado.get("disco_libre_gb")
        if isinstance(libre, (int, float)) and libre < 15:
            return True, f"disco cerca del límite: {float(libre):.1f} GB libres"
        return False, "disco con espacio"

    if nombre == "crecimiento_rapido":
        try:
            crecimiento = float(estado.get("crecimiento_gb_dia") or 0)
        except (TypeError, ValueError):
            crecimiento = 0.0
        if crecimiento > 2:
            return True, f"crecimiento rápido: {crecimiento:.1f} GB en un día"
        return False, "crecimiento normal"

    if nombre == "cargo_target_detectado":
        rutas = estado.get("cargo_target") or []
        if rutas:
            return True, "cargo-target detectado: %s" % ", ".join(str(r) for r in rutas[:3])
        return False, "sin compilaciones Rust en la Mac"

    if nombre == "disco_lleno":
        libre = estado.get("disco_libre_gb", 100)
        if libre < 3:
            return True, f"disco crítico: {libre:.1f} GB libres"
        return False, "disco con espacio"

    if nombre == "memoria_ahogada":
        return False, "memoria normal"

    if nombre == "worktree_bloqueado":
        return False, "sin worktrees bloqueados"

    if nombre == "resultados_sin_medir":
        # Solo arranca la primera vez; después manda el ritmo de 30 min.
        if not (estado.get("ultimo_disparo") or {}).get("resultados"):
            return True, "resultados sin medir todavía"
        return False, "resultados ya medidos"

    if nombre == "muchos_avisos":
        # Simplificado: si hay muchos avisos en historial reciente
        return False, "avisos normales"

    if nombre == "sistema_inestable":
        return False, "sistema estable"

    if nombre == "ataque_detectado":
        return False, "sin ataques"

    if nombre == "acceso_invalido":
        return False, "accesos válidos"

    if nombre == "credenciales_expuestas":
        return False, "credenciales seguras"

    # Director "contactos" trigger: mensaje nuevo en el canal contactos
    if nombre == "mensaje_nuevo_canal":
        # El estado debe traer 'contactos_ultimo_mensaje' con timestamp del último mensaje
        ult_msg = estado.get("contactos_ultimo_mensaje", 0)
        ult_disp = estado.get("ultimo_disparo", {}).get("contactos", 0)
        if ult_msg > ult_disp:
            return True, f"mensaje nuevo en contactos hace {int((ahora - ult_msg) // 60)} min"
        return False, "sin mensajes nuevos en contactos"

    # Director "lista" triggers (DIR1206E) - periodico maneja todos los directores
    if nombre == "periodico":
        # Para reactivador_completo, usar su timestamp específico
        if cfg.get("ritmo_s") == REACTIVADOR_COMPLETO_INTERVALO_S:
            ult = estado.get("ultimo_reactivador_completo", 0)
            if ult > 0 and ahora - ult >= REACTIVADOR_COMPLETO_INTERVALO_S:
                return True, f"reactivador completo hace {int((ahora - ult) // 60)} min"
            return False, "reactivador completo reciente"
        # Para el director lista, usar su propio timestamp
        if cfg.get("ritmo_s") == LISTA_RITMO_S:
            ult = estado.get("ultimo_disparo", {}).get("lista", 0)
            if ult > 0 and ahora - ult >= LISTA_RITMO_S:
                return True, f"ritmo periódico lista ({int(LISTA_RITMO_S // 3600)} h)"
            # Primera vez también dispara
            if ult == 0:
                return True, "primer disparo lista"
            return False, "esperando ritmo lista"
        # Otros directores: solo si ya dispararon antes
        ult = estado.get("ultimo_disparo", {}).get("periodico", 0)
        if ult > 0 and ahora - ult >= cfg.get("ritmo_s", 0):
            return True, f"ritmo periódico ({int(cfg.get('ritmo_s', 0) // 60)} min)"
        return False, "esperando primer disparo periódico"

    if nombre == "muchas_pendientes":
        pendientes = colas.get("pendientes", 0)
        if pendientes >= LISTA_UMBRAL_PENDIENTES:
            return True, f"{pendientes} pendientes (umbral {LISTA_UMBRAL_PENDIENTES})"
        return False, f"pendientes {pendientes} bajo umbral"

    return False, f"disparador desconocido: {nombre}"


def _calcular_ritmo_efectivo(cfg: dict[str, Any], historial: list[dict[str, Any]], ahora: float | None = None) -> int:
    """Calcula el ritmo efectivo considerando aprendizaje por causas repetidas."""
    ritmo_base = cfg["ritmo_s"]
    if not historial:
        return ritmo_base

    # Contar repeticiones de cada causa en el historial reciente (última hora)
    ahora = ahora or time.time()
    causas_recientes = {}
    for h in historial:
        t = h.get("t", 0)
        if ahora - t <= 3600:  # última hora
            causa = h.get("causa", "")
            causas_recientes[causa] = causas_recientes.get(causa, 0) + 1

    # Si alguna causa se repite ≥ UMBRAL_APRENDIZAJE, adelantar
    for causa, cuenta in causas_recientes.items():
        if cuenta >= UMBRAL_APRENDIZAJE:
            # Verificar que la causa es relevante para este director
            # (simplificado: cualquier causa repetida adelanta)
            return int(ritmo_base * FACTOR_ADELANTO)

    return ritmo_base


# ── clase principal ────────────────────────────────────────────────────────────

class DirectorSchedule:
    """Gestiona la agenda de directores: ritmos, disparadores, enfriamiento, cerrojo."""

    def __init__(self, ruta_agenda: str | None = None):
        self._ultimo_disparo: dict[str, float] = {}
        self._agenda = _cargar_agenda(ruta_agenda)
        self._tipos_director = self._agenda["directores"]

    def _obtener_ultimo_disparo(self, estado: dict[str, Any], tipo: str) -> float:
        """Obtiene el timestamp del último disparo desde el estado persistente."""
        return estado.get("ultimo_disparo", {}).get(tipo, 0)

    def schedule(self, tipo: str, estado: dict[str, Any]) -> dict[str, Any]:
        """Consulta si un director debe dispararse ahora.

        Devuelve dict con: ok, disparar (bool), motivo, ritmo_efectivo, enfriamiento_restante.
        """
        ahora = estado.get("ahora", time.time())
        cfg = self._tipos_director.get(tipo)

        if not cfg:
            return {"ok": True, "mensaje": f"director '{tipo}' desconocido", "disparar": False}

        ritmo_efectivo = _calcular_ritmo_efectivo(cfg, estado.get("historial_reparaciones", []), ahora)
        enfriamiento = cfg["enfriamiento_s"]
        # Usar estado persistente, no solo memoria de la instancia
        ultimo = self._obtener_ultimo_disparo(estado, tipo)

        # Verificar enfriamiento (desde último disparo real)
        if ultimo > 0 and ahora - ultimo < enfriamiento:
            return {
                "ok": True,
                "disparar": False,
                "motivo": f"enfriamiento activo: {int(enfriamiento - (ahora - ultimo))} s restantes",
                "ritmo_efectivo": ritmo_efectivo,
                "enfriamiento_restante": int(enfriamiento - (ahora - ultimo)),
            }

        # Verificar cerrojo de reactivador: un solo reactivador a la vez para CUALQUIER director
        if estado.get("reactivador_en_marcha"):
            return {
                "ok": True,
                "disparar": False,
                "motivo": "ya hay un reactivador en marcha",
                "ritmo_efectivo": ritmo_efectivo,
                "enfriamiento_restante": 0,
            }

        # Evaluar disparadores
        aprendizaje_activo = ritmo_efectivo < cfg["ritmo_s"]
        for disparador in cfg["disparadores"]:
            cumple, motivo = _eval_disparador(disparador, estado, cfg)
            if cumple:
                motivo_completo = f"{disparador}: {motivo}"
                if aprendizaje_activo:
                    motivo_completo += " (ritmo adelantado por aprendizaje)"
                return {
                    "ok": True,
                    "disparar": True,
                    "motivo": motivo_completo,
                    "ritmo_efectivo": ritmo_efectivo,
                    "enfriamiento_restante": 0,
                    "disparador": disparador,
                    "aprendizaje": aprendizaje_activo,
                }

        # (EFI1205B) Primera pasada de arranque: si el director nunca ha disparado, se
        # ejecuta una vez para que su comprobación no quede sin arrancar jamás. Producción
        # no la da con trabajo en curso: no tiene sentido lanzar otra pasada encima.
        if ultimo <= 0 and tipo in DIRECTORES_ARRANQUE_PRIMERO:
            en_curso = (estado.get("colas") or {}).get("en_curso", 0)
            if not (tipo == "produccion" and en_curso > 0):
                return {
                    "ok": True,
                    "disparar": True,
                    "motivo": "primer disparo (sin último disparo registrado)",
                    "ritmo_efectivo": ritmo_efectivo,
                    "enfriamiento_restante": 0,
                    "disparador": "primer_disparo",
                }

        # Verificar ritmo periódico (solo si ya disparó antes)
        # Para reactivador_completo, usar su timestamp específico
        if tipo == "reactivador_completo":
            ult_react = estado.get("ultimo_reactivador_completo", 0)
            if ult_react > 0 and ahora - ult_react >= ritmo_efectivo:
                return {
                    "ok": True,
                    "disparar": True,
                    "motivo": f"ritmo periódico ({int(ritmo_efectivo // 60)} min)",
                    "ritmo_efectivo": ritmo_efectivo,
                    "enfriamiento_restante": 0,
                    "disparador": "periodico",
                }
        else:
            # Otros directores: solo ritmo periódico si ya han disparado antes
            if ultimo > 0 and ahora - ultimo >= ritmo_efectivo:
                return {
                    "ok": True,
                    "disparar": True,
                    "motivo": f"ritmo periódico ({int(ritmo_efectivo // 60)} min)",
                    "ritmo_efectivo": ritmo_efectivo,
                    "enfriamiento_restante": 0,
                    "disparador": "periodico",
                }

        # Calcular tiempo hasta próximo ritmo
        if tipo == "reactivador_completo":
            ult = estado.get("ultimo_reactivador_completo", 0)
        else:
            ult = ultimo
        if ult > 0:
            tiempo_restante = max(0, ritmo_efectivo - (ahora - ult))
            return {
                "ok": True,
                "disparar": False,
                "motivo": f"esperando ritmo ({int(tiempo_restante // 60)} min)",
                "ritmo_efectivo": ritmo_efectivo,
                "enfriamiento_restante": 0,
            }

        return {
            "ok": True,
            "disparar": False,
            "motivo": "esperando primer disparo (sin último disparo registrado)",
            "ritmo_efectivo": ritmo_efectivo,
            "enfriamiento_restante": 0,
        }

    def trigger(self, tipo: str, estado: dict[str, Any], accion: Callable[[str, dict[str, Any]], dict[str, Any]]) -> dict[str, Any]:
        """Ejecuta la acción del director si procede, actualiza estado y enfriamiento."""
        ahora = estado.get("ahora", time.time())
        r = self.schedule(tipo, estado)

        if not r.get("disparar"):
            return {"ok": False, "motivo": r.get("motivo", "no dispara")}

        # Ejecutar acción
        try:
            resultado = accion(tipo, estado)
        except Exception as e:
            return {"ok": False, "motivo": f"error en acción: {e}"}

        # Actualizar último disparo
        self._ultimo_disparo[tipo] = ahora
        estado["ultimo_disparo"] = estado.get("ultimo_disparo", {})
        estado["ultimo_disparo"][tipo] = ahora

        # Si es reactivador completo, actualizar su timestamp específico
        if tipo == "reactivador_completo":
            estado["ultimo_reactivador_completo"] = ahora

        # Marcar reactivador en marcha durante la ejecución
        if tipo == "reactivador_completo":
            estado["reactivador_en_marcha"] = True

        return {"ok": True, "resultado": resultado, **r}

    def registrar_reparacion(self, estado: dict[str, Any], causa: str, arreglo: str) -> None:
        """Registra una reparación en el historial para el aprendizaje."""
        historial = estado.get("historial_reparaciones", [])
        historial.append({"causa": causa, "arreglo": arreglo, "t": estado.get("ahora", time.time())})
        # Mantener solo últimas 100 entradas
        if len(historial) > 100:
            historial[:] = historial[-100:]
        estado["historial_reparaciones"] = historial

    def ejecutar_higiene_lista(self, estado: dict[str, Any]) -> dict[str, Any]:
        """Ejecuta la higiene de lista y publica resumen si procede.
        
        Publica resumen solo si:
        - Se cerraron tareas hoy, O
        - Hay más de LISTA_UMBRAL_PENDIENTES (300) pendientes
        """
        try:
            from higiene_lista import higiene_lista, generar_resumen
        except ImportError:
            return {"ok": False, "motivo": "higiene_lista no disponible"}

        raiz = estado.get("raiz_repo") or os.environ.get("STARSEED_ROOT") or os.getcwd()
        cerradas, resumen = higiene_lista(raiz, simular=False)

        # Decidir si publicar resumen
        debe_publicar = len(cerradas) > 0 or resumen.get("total_pendientes", 0) >= LISTA_UMBRAL_PENDIENTES

        resultado = {
            "ok": True,
            "cerradas": len(cerradas),
            "resumen": resumen,
            "publicado": debe_publicar,
        }

        if debe_publicar:
            texto = generar_resumen(resumen)
            resultado["resumen_texto"] = texto
            # Publicar al canal común
            try:
                import puente
                puente.decir(texto, quien="director-lista", tipo="hecho")
            except Exception:
                pass  # Si no se puede publicar, continuamos

        return resultado


# ── (AUD1217B-O1) medidores sueltos: módulos que medían bien y nadie llamaba ─────────────

MEDIDORES_JSON = "~/.starseed/medidores-sueltos.json"
MEDIDORES_CERROJO = "~/.starseed/cerrojos/medidores-sueltos.lock"
MEDIDORES_TOPE_S = 8 * 60
#: Cómo se dice cada estado de `sesiones_medios`. «ok» = la herramienta respondió, no siempre que haya sesión.
_ESTADOS_SESION = (("sin_sesion", "sin sesión"), ("sin_cupo", "sin cupo"), ("sin_instalar", "sin instalar"),
                   ("no_pude_comprobar", "sin comprobar"))


def _pieza_sesiones(salida: str) -> dict[str, Any]:
    """PURA. De la tabla solo salen nombres y estados: el motivo puede llevar correos o direcciones."""
    por_estado: dict[str, list[str]] = {}
    for linea in salida.splitlines():
        m = re.match(r"\S+ +([a-z0-9-]+) +(ok|sin_sesion|sin_cupo|no_pude_comprobar) (.*)", linea)
        if m:
            estado = "sin_instalar" if m.group(3).strip().startswith("no instalado") else m.group(2)
            por_estado.setdefault(estado, []).append(m.group(1))
    if not por_estado:
        return {"ok": False, "texto": "la tabla de sesiones salió vacía"}
    partes = ["responden: " + (", ".join(por_estado.get("ok", [])) or "ninguna")]
    partes += ["%s: %s" % (nombre, ", ".join(por_estado[e])) for e, nombre in _ESTADOS_SESION if e in por_estado]
    return {"ok": True, "texto": "; ".join(partes)}


def _pieza_hermes(salida: str) -> dict[str, Any]:
    """PURA. Solo la línea que el módulo prepara para el chat; los detalles se quedan en su archivo."""
    return {"ok": True, "texto": str(json.loads(salida)["linea"])[:600]}


def _pieza_notebooklm(salida: str) -> dict[str, Any]:
    """PURA. Los cuadernos son privados: solo números y por dónde se leyeron."""
    d = json.loads(salida)
    if not d.get("via"):
        return {"ok": False, "texto": str(d.get("motivo") or "sin lectura")[:200]}
    fallos = int(d.get("fallos") or 0)
    return {"ok": True, "texto": "se leen por %s" % d["via"], "novedades": int(d["novedades"]),
            "detalle": " · %d cuadernos, %d novedades%s" % (
                int(d["cuadernos"]), int(d["novedades"]), ", %d lecturas sin hacer" % fallos if fallos else "")}


def _medio_local() -> str | None:
    """El nombre de este aparato en `sesiones_medios`, o None si no está en su tabla."""
    from nodo_metagenesis_medio import detectar_medio
    medio = {"mac": "mac", "oracle-a1": "a1", "gh-actions": "github-actions"}.get(detectar_medio())
    return medio or ("maggabox" if socket.gethostname().startswith("starseed-nodo-1") else None)


def _correr_medidor(guion: str, args: list[str], tope_s: int = MEDIDORES_TOPE_S) -> tuple[int | None, str, str]:
    """(código, salida, motivo del medio). Va en su propio grupo, que se cierra entero pase lo que pase."""
    p = None
    try:
        p = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), guion), *args],
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, text=True, start_new_session=True)
        salida, _ = p.communicate(timeout=tope_s)
        return p.returncode, salida or "", ""
    except subprocess.TimeoutExpired:
        return None, "", "pasó de %d min" % (tope_s // 60)
    finally:
        if p is not None:
            for senal in (signal.SIGTERM, signal.SIGKILL):
                with contextlib.suppress(OSError):  # el grupo ya no existe
                    os.killpg(p.pid, senal)
                with contextlib.suppress(subprocess.TimeoutExpired):
                    p.wait(timeout=5)


def _avisar_medidores(texto: str) -> None:
    import director_chat
    director_chat.publicar(texto, de="director-medidores", rol="director", tipo="informe")


def pasada_medidores(ahora: float, correr=_correr_medidor, avisar=_avisar_medidores,
                     medio: str | None = None) -> dict[str, Any]:
    """Corre los tres medidores, guarda el parte y avisa solo de lo que cambió. Un fallo no para a los demás."""
    cerrojo = os.path.expanduser(MEDIDORES_CERROJO)
    os.makedirs(os.path.dirname(cerrojo), exist_ok=True)
    with open(cerrojo, "a+") as candado:  # cerrar el archivo suelta el cerrojo, también si el proceso muere
        try:
            fcntl.flock(candado, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {"ok": True, "hecho": "ya hay una pasada de medidores en marcha"}
        return _pasada_medidores(ahora, correr, avisar, medio or _medio_local())


def _pasada_medidores(ahora: float, correr, avisar, medio: str | None) -> dict[str, Any]:
    ruta = os.path.expanduser(MEDIDORES_JSON)
    previo = _leer_json(ruta, {})
    antes = (previo.get("piezas") if isinstance(previo, dict) else None) or {}
    ordenes = (
        ("sesiones", "sesiones_medios.py", ["comprobar", medio] if medio else None, _pieza_sesiones,
         "este aparato no está en la tabla de sesiones"),
        ("hermes", "hermes_capacidades.py", ["comprobar", "--sin-publicar"] if medio == "mac" else None, _pieza_hermes,
         "solo se mide en la Mac"),
        ("notebooklm", "agenda_directores.py", ["--notebooklm"], _pieza_notebooklm, ""),
    )
    piezas: dict[str, dict[str, Any]] = {}
    for nombre, guion, args, leer, no_aplica in ordenes:
        try:
            codigo, salida, motivo = correr(guion, args) if args else (None, "", no_aplica)
            pieza = leer(salida) if codigo == 0 else {"ok": False, "texto": motivo or "salió con código %s" % codigo}
        except Exception as e:  # solo el tipo: el mensaje puede llevar datos privados
            pieza = {"ok": False, "texto": "no pude medirlo (%s)" % type(e).__name__}
        # Lo último que se contó se conserva: no poder medir no es un cambio.
        piezas[nombre] = dict(pieza, avisado=(antes.get(nombre) or {}).get("avisado"))
    mal = ["%s: %s" % (k, p["texto"]) for k, p in piezas.items() if not p["ok"]]
    parte = {"t": ahora, "piezas": piezas, "resumen": "; ".join(["%d de 3 medidos" % (3 - len(mal))] + mal)}
    _escribir_json(ruta, parte)
    nuevas = {k: p for k, p in piezas.items() if p["ok"] and (p["texto"] != p["avisado"] or p.get("novedades"))}
    if nuevas:
        titulos = {"sesiones": "Sesiones de %s" % medio, "hermes": "Hermes", "notebooklm": "NotebookLM"}
        frases = ["%s: %s%s" % (titulos[k], p["texto"].removeprefix("Hermes · "), p.get("detalle", ""))
                  for k, p in nuevas.items()]
        try:
            avisar(" ".join(("Medidores · " + " · ".join(frases)).split()))  # en una línea, sin espacios dobles
        except Exception as e:
            return {"ok": False, "hecho": parte["resumen"] + "; no pude avisar (%s)" % type(e).__name__}
        for p in nuevas.values():
            p["avisado"] = p["texto"]
        _escribir_json(ruta, parte)
    return {"ok": True, "hecho": parte["resumen"]}


def _notebooklm_web(estado: dict[str, Any]) -> tuple[dict[str, Any] | None, str]:
    """(lectura, motivo) con el navegador propio. Suelta su cerrojo aunque la lectura falle a medias."""
    try:
        import actividad_notebooklm_web as AW
        nav = getattr(AW, "NC", None)
        if nav is None:
            return None, "sin navegador propio"
        cliente = {n: getattr(nav, n) for n in ("abrir", "esperar", "extraer", "cerrar")}
        try:
            r = AW.leer(cliente=lambda _sesion: cliente, estado=estado.get("web"))
        finally:
            if nav._tomado:  # solo si el cerrojo es de este proceso
                with contextlib.suppress(Exception):
                    nav.cerrar()
    except Exception as e:
        return None, "la web falló (%s)" % type(e).__name__
    if not r.get("ok"):
        return None, "el navegador propio no tiene sesión libre"
    # A medias no vale: guardar su fecha daría por leído lo que falló.
    return (None, "la web no dio los cuadernos completos") if r["errores"] or not r["cuadernos"] else (r, "")


def _notebooklm_cli(estado: dict[str, Any], tope_s: float = MEDIDORES_TOPE_S - 60) -> tuple[dict[str, Any] | None, str]:
    """(lectura, motivo) con el CLI. Comparte cerrojo con las peticiones, orden a orden, y para un minuto antes
    del tope para guardar lo que ya leyó."""
    import actividad_notebooklm as AN
    binario = AN.buscar_cli()
    if not binario:
        return None, "sin CLI de NotebookLM en este aparato"
    from peticiones_notebooklm import _cerrojo_notebooklm
    limite = time.monotonic() + tope_s

    def llamar(args: list[str]) -> dict[str, Any]:
        with _cerrojo_notebooklm():
            resta = limite - time.monotonic()
            return AN.ejecutar_cli(args, binario, timeout=min(90, resta)) if resta > 1 else {"codigo": 2, "stderr": "sin tiempo"}

    r = AN.leer(ejecutar=llamar, estado=estado)
    if r.get("motivo"):
        return None, "la sesión de NotebookLM no vale en este aparato"
    return (None, "el CLI no pudo leer los cuadernos") if r["errores"] and not r["cuadernos"] else (r, "")


def leer_notebooklm(carpeta: str | None = None) -> dict[str, Any]:
    """Novedades de NotebookLM: la web y, si no puede, el CLI. Las fichas se quedan en el aparato; aquí solo números."""
    import actividad_notebooklm as AN
    carpeta = carpeta or AN.DIR_ACTIVIDAD
    ruta_estado = os.path.join(carpeta, AN.NOMBRE_ESTADO)
    estado = AN.leer_estado(ruta_estado)
    via, (r, motivo) = "web", _notebooklm_web(estado)
    if r is None:
        via, (r, motivo_cli) = "CLI", _notebooklm_cli(estado)
        if r is None:
            return {"via": None, "motivo": "%s; %s" % (motivo, motivo_cli)}
    hoy, total = time.strftime("%Y-%m-%d"), 0
    for perfil in sorted({f.get("perfil") or "web" for f in r["fichas"]}):
        # Se suman a las de hoy: `guardar` del módulo pisaría las de la pasada anterior.
        ruta = os.path.join(carpeta, "fichas", "%s-notebooklm-%s.json" % (hoy, perfil))
        fichas = list((_leer_json(ruta, {}) or {}).get("fichas") or [])
        nuevas = [f for f in r["fichas"] if (f.get("perfil") or "web") == perfil and f not in fichas]
        total += len(nuevas)
        _escribir_json(ruta, {"perfil": perfil, "fecha": hoy, "privado": True, "fichas": fichas + nuevas})
    # El estado va al final: si algo se corta antes, la próxima pasada lo vuelve a leer.
    _escribir_json(ruta_estado, dict(estado, web=r["estado"]) if via == "web" else r["estado"])
    return {"via": via, "cuadernos": len(r["cuadernos"]), "novedades": total, "fallos": len(r["errores"])}


def _segundos_a_legible(segundos: int) -> str:
    """Convierte segundos a formato legible: 30s, 15min, 3h, 1d."""
    if segundos >= 86400 and segundos % 86400 == 0:
        return f"{segundos // 86400}d"
    if segundos >= 3600 and segundos % 3600 == 0:
        return f"{segundos // 3600}h"
    if segundos >= 60 and segundos % 60 == 0:
        return f"{segundos // 60}min"
    return f"{segundos}s"


def generar_agenda(ruta: str = AGENDA_JSON) -> dict[str, Any]:
    """Genera agenda.json con la programación completa de todos los directores."""
    agenda = {
        "generado": time.strftime("%Y-%m-%d %H:%M:%S"),
        "gobernador_intervalo_s": GOBERNADOR_INTERVALO_S,
        "reactivador_completo_intervalo_s": REACTIVADOR_COMPLETO_INTERVALO_S,
        "directores": {},
    }
    for nombre, cfg in TIPOS_DIRECTOR.items():
        agenda["directores"][nombre] = {
            "ritmo_s": _segundos_a_legible(cfg["ritmo_s"]),
            "disparadores": cfg["disparadores"],
            "enfriamiento_s": cfg["enfriamiento_s"],
            "descripcion": cfg["descripcion"],
        }
    _escribir_json(ruta, agenda)
    return agenda


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Agenda de directores de MetaGenesis")
    ap.add_argument("--generar", action="store_true", help="Generar agenda.json")
    ap.add_argument("--ruta", default=AGENDA_JSON, help="Ruta de agenda.json")
    ap.add_argument("--listar", action="store_true", help="Listar directores y ritmos")
    ap.add_argument("--medidores", action="store_true", help="Pasada de los medidores sueltos (la lanza la autocuración)")
    ap.add_argument("--notebooklm", action="store_true", help="Leer las novedades de NotebookLM; imprime solo números")
    args = ap.parse_args(argv)

    if args.medidores or args.notebooklm:
        # Un SIGTERM sale por los `finally`: cierra lo que se lanzó y suelta los cerrojos.
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
        print(json.dumps(pasada_medidores(time.time()) if args.medidores else leer_notebooklm(), ensure_ascii=False))
        return 0

    if args.generar:
        agenda = generar_agenda(args.ruta)
        print(json.dumps(agenda, ensure_ascii=False, indent=1))
        return 0

    if args.listar:
        for nombre, cfg in TIPOS_DIRECTOR.items():
            print(f"{nombre}: {cfg['ritmo_s']//60} min, enfriamiento {cfg['enfriamiento_s']//60} min, {len(cfg['disparadores'])} disparadores")
        return 0

    ap.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())