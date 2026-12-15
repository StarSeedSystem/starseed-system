#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lógica PURA para decidir qué apps/servicios cerrar (TAREA RUS1214A).

Sin red, sin disco, sin psutil: solo cálculos puros.
"""


def decidir_cierres(servicios: list[dict], ahora: float, tareas_pendientes: dict[str, int],
                    minutos_gracia: int = 20) -> list[dict]:
    """Decide qué servicios cerrar o mantener.

    Cada servicio debe tener: id, nombre, abierto_por, abierto_desde,
    ultimo_uso (o None), sin_creditos, protegido.

    Devuelve [{id, accion, motivo}] en orden de entrada.
    """
    resultados = []
    for s in servicios:
        accion, motivo = _decidir_servicio(s, ahora, tareas_pendientes, minutos_gracia)
        resultados.append({"id": s.get("id"), "accion": accion, "motivo": motivo})
    return resultados


def _decidir_servicio(s: dict, ahora: float, tareas_pendientes: dict[str, int],
                      minutos_gracia: int) -> tuple[str, str]:
    """Decide acción y motivo para un único servicio."""
    sid = s.get("id")

    # Validación de datos
    required = ["abierto_por", "abierto_desde", "ultimo_uso", "sin_creditos", "protegido"]
    for key in required:
        if key not in s:
            return "mantener", "Datos incompletos; no se toca."

    abierto_por = s.get("abierto_por")
    protegido = s.get("protegido", False)
    sin_creditos = s.get("sin_creditos", False)
    tareas_pend = tareas_pendientes.get(sid, 0) if sid else 0

    # Regla: id especial "metagenesis" o "genesis" nunca se cierra
    if sid in ("metagenesis", "genesis"):
        return "mantener", "Servicio esencial; no se cierra."

    # Regla: abierto_por == "persona" → mantener
    if abierto_por == "persona":
        return "mantener", "Lo abriste tú; no se cierra solo."

    # Regla: protegido → mantener
    if protegido:
        return "mantener", "Servicio protegido."

    # Regla: tareas pendientes → mantener
    if tareas_pend > 0:
        return "mantener", "Tiene tareas pendientes."

    # Regla: sin_creditos → cerrar (si no hay persona ni protección)
    if sin_creditos:
        return "cerrar", "Sin créditos: no sirve mantenerlo abierto."

    # Calcular tiempo de inactividad
    abierto_desde = s.get("abierto_desde", 0) or 0
    ultimo_uso = s.get("ultimo_uso")
    if ultimo_uso is None:
        tiempo_inactividad = ahora - abierto_desde
    else:
        tiempo_inactividad = ahora - max(ultimo_uso, 0)

    gracia_segundos = minutos_gracia * 60

    if tiempo_inactividad > gracia_segundos:
        return "cerrar", f"Sin uso en {int(tiempo_inactividad)} segundos (> {gracia_segundos}s gracia)."

    return "mantener", "Último uso reciente; no se cierra."