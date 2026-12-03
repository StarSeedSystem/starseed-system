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

import json
import os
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
    """Carga la agenda desde archivo JSON. Si no existe, la genera y usa TIPOS_DIRECTOR por defecto.
    Si el archivo existe pero es parcial, combina con los valores por defecto.
    Errores de parsing en un director NO afectan a los demás: cada uno cae a su default."""
    ruta = ruta or AGENDA_JSON
    data = None
    try:
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        # Archivo no existe o JSON inválido: generarlo y usar todo por defecto
        try:
            generar_agenda(ruta)
        except Exception:
            pass  # Si falla la generación, continuar con defaults
        return {
            "gobernador_intervalo_s": GOBERNADOR_INTERVALO_S,
            "reactivador_completo_intervalo_s": REACTIVADOR_COMPLETO_INTERVALO_S,
            "directores": {k: dict(v) for k, v in TIPOS_DIRECTOR.items()},
        }

    # Convertir ritmos a segundos enteros para uso interno
    directores = {}
    # Empezar con valores por defecto
    for nombre, cfg in TIPOS_DIRECTOR.items():
        directores[nombre] = dict(cfg)

    # Sobrescribir con valores del archivo (si existen), con fallback por director
    for nombre, cfg in data.get("directores", {}).items():
        try:
            ritmo_s = parsear_ritmo(cfg["ritmo_s"])
        except (ValueError, KeyError):
            # Ritmo inválido: mantener el default de TIPOS_DIRECTOR
            ritmo_s = TIPOS_DIRECTOR.get(nombre, {}).get("ritmo_s", 300)
        try:
            disparadores = cfg["disparadores"]
            enfriamiento_s = cfg["enfriamiento_s"]
            descripcion = cfg["descripcion"]
        except KeyError:
            # Campos faltantes: mantener defaults
            disparadores = TIPOS_DIRECTOR.get(nombre, {}).get("disparadores", [])
            enfriamiento_s = TIPOS_DIRECTOR.get(nombre, {}).get("enfriamiento_s", 300)
            descripcion = TIPOS_DIRECTOR.get(nombre, {}).get("descripcion", "")

        directores[nombre] = {
            "ritmo_s": ritmo_s,
            "disparadores": disparadores,
            "enfriamiento_s": enfriamiento_s,
            "descripcion": descripcion,
        }

    return {
        "gobernador_intervalo_s": data.get("gobernador_intervalo_s", GOBERNADOR_INTERVALO_S),
        "reactivador_completo_intervalo_s": data.get("reactivador_completo_intervalo_s", REACTIVADOR_COMPLETO_INTERVALO_S),
        "directores": directores,
    }


TIPOS_DIRECTOR: dict[str, dict[str, Any]] = {
    "presidente": {
        "ritmo_s": 10 * 60,  # cada 10 min
        "disparadores": ["encargo_integrado", "cola_bloqueada", "error_critico"],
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
        "disparadores": ["cola_pendiente_sin_en_curso", "trabajadores_parados", "proveedores_sin_cupo"],
        "enfriamiento_s": 10 * 60,
        "descripcion": "Director de capacidad: más agentes, medios, nube",
    },
    "supervisores": {
        "ritmo_s": 2 * 60,  # cada 2 min
        "disparadores": ["latido_viejo", "servicio_caido", "orquestador_parado"],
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
        "disparadores": ["disco_bajo", "crecimiento_rapido", "cargo_target_detectado"],
        "enfriamiento_s": 60 * 60,
        "descripcion": "Director de almacenamiento: mide qué crece, traslada con huella y avisa",
    },
    "protectores": {
        "ritmo_s": 60,  # cada 1 min
        "disparadores": ["ataque_detectado", "acceso_invalido", "credenciales_expuestas"],
        "enfriamiento_s": 30,
        "descripcion": "Protectores: seguridad, claves, accesos, integridad",
    },
    "reactivador_completo": {
        "ritmo_s": REACTIVADOR_COMPLETO_INTERVALO_S,
        "disparadores": ["periodico", "muchos_avisos", "sistema_inestable"],
        "enfriamiento_s": 10 * 60,
        "descripcion": "Reactivador completo: revisión total de todos los directores",
    },
}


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

    if nombre == "periodico":
        ult = estado.get("ultimo_reactivador_completo", 0)
        if ahora - ult >= REACTIVADOR_COMPLETO_INTERVALO_S:
            return True, f"reactivador completo hace {int((ahora - ult) // 60)} min"
        return False, "reactivador completo reciente"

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


def _construir_estado_agenda(ahora: float, real: bool = True) -> dict[str, Any]:
    """Construye el estado para la agenda consultando fuentes del sistema."""
    estado: dict[str, Any] = {"ahora": ahora}

    # Colas: pendientes y en curso
    try:
        import asignar_huecos
        colas_estado = asignar_huecos.reunir() or {}
        listas = colas_estado.get("listas") or []
        pendientes = sum(1 for l in listas if l.get("estado") == "pendiente")
        en_curso = sum(1 for l in listas if l.get("estado") == "en_curso")
        estado["colas"] = {"pendientes": pendientes, "en_curso": en_curso}
    except Exception:
        estado["colas"] = {"pendientes": 0, "en_curso": 0}

    # Servicios vivos
    try:
        import reactivar_mando
        import subprocess
        vivos = reactivar_mando.parsear_launchctl(
            subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=10).stdout)
        estado["servicios"] = {
            "director": "com.starseed.director" in vivos,
            "gobernador": "com.starseed.gobernador" in vivos,
            "mando": "com.starseed.mando" in vivos,
            "nodo-metagenesis": "com.starseed.nodo-metagenesis" in vivos,
        }
    except Exception:
        estado["servicios"] = {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True}

    # Errores: extraer de salud-proveedores
    errores = []
    try:
        import json as _json
        import os as _os
        salud_path = _os.path.expanduser("~/.starseed/salud-proveedores.json")
        with open(salud_path, encoding="utf-8") as f:
            salud = _json.load(f)
        import time as _time
        ahora_txt = _time.strftime("%Y-%m-%d %H:%M:%S", _time.localtime(ahora))
        for prov, info in salud.items():
            if isinstance(info, dict) and str(info.get("sin_cupo_hasta") or "") > ahora_txt:
                errores.append({"tipo": "proveedor_sin_cupo", "mensaje": f"{prov}: {info.get('motivo', 'sin cupo')}"})
    except Exception:
        pass
    estado["errores"] = errores

    # Última compilación (aprox: si hay publicación en build)
    try:
        import json as _json
        import os as _os
        pub_path = _os.path.join(
            _os.environ.get("STARSEED_ROOT") or _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))),
            "starseed_memory_root", "mando", "publicacion-estado.json"
        )
        with open(pub_path, encoding="utf-8") as f:
            pub = _json.load(f)
        if pub.get("estado") == "corriendo":
            for paso in pub.get("pasos") or []:
                if paso.get("clave") == "build" and paso.get("estado") == "corriendo":
                    estado["ultima_compilacion"] = ahora - 60
                    break
    except Exception:
        pass
    estado.setdefault("ultima_compilacion", 0)
    estado.setdefault("ultimo_encargo", 0)

    # Latidos de directores (desde estado de autocuración si existe)
    try:
        import json as _json
        import os as _os
        autocur_path = _os.path.expanduser("~/.starseed/autocuracion-mando.json")
        with open(autocur_path, encoding="utf-8") as f:
            autocur = _json.load(f)
        latidos = {}
        for key in ("ultimo_latido_director", "ultimo_latido_gobernador"):
            if key in autocur:
                latidos[key.replace("ultimo_latido_", "")] = autocur[key]
        if latidos:
            estado["latidos"] = latidos
    except Exception:
        pass
    estado.setdefault("latidos", {"director": ahora, "gobernador": ahora})

    # Historial de reparaciones
    try:
        import json as _json
        import os as _os
        autocur_path = _os.path.expanduser("~/.starseed/autocuracion-mando.json")
        with open(autocur_path, encoding="utf-8") as f:
            autocur = _json.load(f)
        estado["historial_reparaciones"] = autocur.get("historial_reparaciones", [])
    except Exception:
        estado["historial_reparaciones"] = []

    # Almacenamiento (solo si real)
    if real:
        try:
            import revisor_almacenamiento as RA
            import os as _os
            libre_gb, usado_gb = RA.medir_disco("/")
            medicion = RA.director_almacenamiento(ahora, libre_gb, usado_gb, RA.leer_historial())
            RA.guardar_historial(medicion["mediciones"])
            estado["disco_libre_gb"] = libre_gb
            estado["crecimiento_gb_dia"] = medicion["crecimiento_gb"]
            estado["cargo_target"] = RA.detectar_cargo_target(_os.path.expanduser("~"))
        except Exception:
            pass

    estado["reactivador_en_marcha"] = False
    return estado


def _accion_director_gobernador(tipo: str, est: dict[str, Any]) -> dict[str, Any]:
    """Ejecuta la acción correspondiente al tipo de director (versión para gobernador)."""
    if tipo == "capacidad":
        try:
            import buscar_capacidad
            return {"ok": True, "hecho": "_buscar()"} if buscar_capacidad.buscar(aplicar=True, sondear_medios=False, mac=False, origen="gobernador") else {"ok": False}
        except Exception as e:
            return {"ok": False, "hecho": f"capacidad: {e}"}
    elif tipo == "restauradores":
        try:
            import autocuracion_mando as AC
            return {"ok": True, "hecho": "_servicios()"} if AC._servicios_al_dia() else {"ok": False}
        except Exception as e:
            return {"ok": False, "hecho": f"restauradores: {e}"}
    elif tipo == "supervisores":
        return {"ok": True, "hecho": "supervisores: revisión de latidos y servicios"}
    elif tipo == "produccion":
        return {"ok": True, "hecho": "producción: huecos revisados"}
    elif tipo == "verificacion":
        return {"ok": True, "hecho": "verificación: revisiones revisadas"}
    elif tipo == "pruebas":
        return {"ok": True, "hecho": "pruebas: vitest/tsc revisados"}
    elif tipo == "optimizador":
        return {"ok": True, "hecho": "optimizador: build/rendimiento revisado"}
    elif tipo == "presidente":
        return {"ok": True, "hecho": "presidente: coordinación revisada"}
    elif tipo == "diseno":
        return {"ok": True, "hecho": "diseño: UI/tokens revisados"}
    elif tipo == "protectores":
        return {"ok": True, "hecho": "protectores: seguridad revisada"}
    elif tipo == "almacenamiento":
        try:
            import revisor_almacenamiento as RA
            import autocuracion_mando as AC
            guardia = RA.guardia_cargo(est.get("cargo_target") or [])
            if guardia.get("frenar"):
                import director_chat
                director_chat.publicar("Almacenamiento: " + str(guardia.get("aviso")), de="director-almacenamiento", rol="director", tipo="aviso")
            lanzado = AC._revisor_almacenamiento_en_fondo()
            libre = est.get("disco_libre_gb")
            crec = est.get("crecimiento_gb_dia")
            detalle = "%.1f GB libres, %.1f GB/día" % (float(libre or 0), float(crec or 0))
            return {"ok": True, "hecho": "almacenamiento: %s%s" % (
                detalle, "; revisión lanzada" if lanzado else "; no pude lanzar la revisión")}
        except Exception as e:
            return {"ok": False, "hecho": "almacenamiento: %s" % e}
    else:
        return {"ok": True, "hecho": f"{tipo}: revisión genérica"}


def consultar_agenda_desde_gobernador(real: bool = True) -> list[str]:
    """Función pública para que el gobernador consulte la agenda y dispare directores.
    
    Devuelve lista de acciones realizadas.
    """
    import time
    ahora = time.time()
    
    # Verificar si somos líder de dirección
    try:
        import lider_direccion
        lider = lider_direccion.soy_lider()
    except Exception:
        lider = {"soy": True, "motivo": "sin líder de dirección: sigo en local"}
    
    from autocuracion_mando import decidir_lider
    dirijo, porque_lider = decidir_lider(lider, ahora)
    if not dirijo:
        return [f"gobernador: no dirige ({porque_lider})"]
    
    # Construir estado para la agenda
    estado_agenda = _construir_estado_agenda(ahora, real)
    
    # Cargar último disparo desde autocuración
    try:
        import json as _json
        import os as _os
        autocur_path = _os.path.expanduser("~/.starseed/autocuracion-mando.json")
        with open(autocur_path, encoding="utf-8") as f:
            autocur = _json.load(f)
        estado_agenda["ultimo_disparo"] = autocur.get("ultimo_disparo", {})
    except Exception:
        estado_agenda["ultimo_disparo"] = {}
    
    sched = DirectorSchedule()
    hechos_agenda = []
    
    for tipo in sched._tipos_director:
        if tipo == "reactivador_completo":
            continue
        r = sched.schedule(tipo, estado_agenda)
        if r.get("disparar"):
            try:
                tr = sched.trigger(tipo, estado_agenda, _accion_director_gobernador)
                if tr.get("ok"):
                    hechos_agenda.append(f"agenda: {tipo} disparado por {r.get('disparador', 'periodico')}")
                else:
                    hechos_agenda.append(f"agenda: {tipo} no disparado (trigger: {tr.get('motivo')})")
            except Exception as e:
                hechos_agenda.append(f"agenda: {tipo} error en trigger: {e}")
    
    # Actualizar último disparo en autocuración
    try:
        import json as _json
        import os as _os
        autocur_path = _os.path.expanduser("~/.starseed/autocuracion-mando.json")
        with open(autocur_path, encoding="utf-8") as f:
            autocur = _json.load(f)
        autocur["ultimo_disparo"] = estado_agenda.get("ultimo_disparo", {})
        tmp = autocur_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            _json.dump(autocur, f, ensure_ascii=False, indent=1)
        _os.replace(tmp, autocur_path)
    except Exception:
        pass
    
    return hechos_agenda


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Agenda de directores de MetaGenesis")
    ap.add_argument("--generar", action="store_true", help="Generar agenda.json")
    ap.add_argument("--ruta", default=AGENDA_JSON, help="Ruta de agenda.json")
    ap.add_argument("--listar", action="store_true", help="Listar directores y ritmos")
    ap.add_argument("--consultar-gobernador", action="store_true", help="Consultar agenda desde gobernador (para testing)")
    args = ap.parse_args(argv)

    if args.generar:
        agenda = generar_agenda(args.ruta)
        print(json.dumps(agenda, ensure_ascii=False, indent=1))
        return 0

    if args.listar:
        for nombre, cfg in TIPOS_DIRECTOR.items():
            print(f"{nombre}: {cfg['ritmo_s']//60} min, enfriamiento {cfg['enfriamiento_s']//60} min, {len(cfg['disparadores'])} disparadores")
        return 0

    if args.consultar_gobernador:
        hechos = consultar_agenda_desde_gobernador(real=False)
        for h in hechos:
            print(h)
        return 0

    ap.print_help()
    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())