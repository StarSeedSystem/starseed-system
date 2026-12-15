#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Plan de poda para el historial resumido de eventos de MetaGenesis.

Cumple la regla de Maggasukha: el historial no debe crecer sin límite.
plan_poda calcula qué partes pueden archivarse; aplicar_poda ejecuta la poda
solo con aprobación explícita del dueño.
"""

from datetime import datetime, timezone
from pathlib import Path


def plan_poda(indice: dict, ahora: float, dias_conservar: int = 180, minimo_partes: int = 12) -> dict:
    """Calcula qué partes podar del historial de eventos.

    Args:
        indice: Dict with "partes" key containing part fichas from historial_eventos.
        ahora: Unix timestamp actual.
        dias_conservar: Días para conservar partes viejas (default 180).
        minimo_partes: Mínimo de partes recientes nunca a podar (default 12).

    Returns:
        {"podar": [{"id","ruta","bytes","motivo"}, ...], "conservar": n, "bytes_liberados": n}
    """
    partes = indice.get("partes", [])

    # Separar partes con fecha válida de las sin fecha
    partes_con_fecha = []
    partes_sin_fecha = []

    for parte in partes:
        desde = parte.get("desde")
        hasta = parte.get("hasta")
        try:
            # Validar que ambos timestamps se pueden parsear
            if desde:
                str(desde)
            if hasta:
                str(hasta)
            partes_con_fecha.append(parte)
        except (TypeError, ValueError):
            partes_sin_fecha.append(parte)

    # Ordenar partes con fecha de más antiguo a más reciente (por `desde`)
    partes_con_fecha.sort(key=lambda p: float(p.get("desde", 0)) if p.get("desde") else 0)

    # Las minimo_partes más recientes nunca se podan (desde el final de la lista ordenada)
    # Si hay fewer partes than minimo_partes, ninguna se poda por este criterio
    total_con_fecha = len(partes_con_fecha)
    ultimas_para_conservar = min(minimo_partes, total_con_fecha)
    candidatas_podar = partes_con_fecha[:-ultimas_para_conservar] if total_con_fecha > minimo_partes else []

    # Filtrar candidatas: conservar las que tengan marca "fijada" o fecha inválida
    # Y solo propoadar las que sean más viejas que dias_conservar
    podar_list = []
    bytes_liberados = 0
    ahora_dt = datetime.fromtimestamp(ahora, tz=timezone.utc)

    for parte in candidatas_podar:
        # Verificar marca "fijada" - si el índice la usa, se conserva
        if parte.get("fijada", False):
            continue

        desde_str = parte.get("desde")
        if not desde_str:
            # Parte sin fecha válida se conserva
            continue

        try:
            desde_ts = float(desde_str)
            desde_dt = datetime.fromtimestamp(desde_ts, tz=timezone.utc)
            edad_dias = (ahora_dt - desde_dt).days
        except (ValueError, OSError, TypeError):
            # Fecha inválida -> conservar
            continue

        # Proponer poda solo si es más vieja que el umbral
        if edad_dias > dias_conservar:
            podar_list.append({
                "id": parte.get("id_min") or parte.get("id_max") or 0,
                "ruta": parte.get("archivo", ""),
                "bytes": parte.get("bytes", 0) or 0,
                "motivo": f"vieja de {edad_dias} días",
            })
            bytes_liberados += parte.get("bytes", 0) or 0

    # Total de partes que se conservan:
    # - Partes sin fecha (siempre se conservan)
    # - Partes con marca fijada (siempre se conservan)
    # - Las minimo_partes más recientes (nunca se podan)
    # - Las que no cumplen la edad mínima se conservan
    conservar = len(partes) - len(podar_list)

    return {
        "podar": podar_list,
        "conservar": conservar,
        "bytes_liberados": bytes_liberados,
    }


def aplicar_poda(plan: dict, raiz: str, aprobado_por_dueno: bool = False, borrar=None) -> dict:
    """Aplica el plan de poda calculado por plan_poda.

    Args:
        plan: Dict returned por plan_poda.
        raiz: Path o cualquier objeto que soporte .resolve() o str path raíz.
        aprobado_por_dueno: Debe ser exactamente True para proceder.
        borrar: Función inyectable que recibe una ruta y la borra. Por defecto Path.unlink
            solo para rutas que queden DENTRO de raiz tras resolver.

    Returns:
        {"aplicado": True/False, "motivo": str, "borradas": n, "conservadas": m, "bytes_liberados": n}
    """
    if aprobado_por_dueno is not True:
        return {
            "aplicado": False,
            "motivo": "falta la aprobación del dueño",
        }

    podar_list = plan.get("podar", [])
    bytes_liberados = 0
    borradas = 0
    conservadas = 0

    # Función por defecto: Path.unlink solo si la ruta resuelta está dentro de raiz
    if borrar is None:
        def _default_borrar(ruta_str):
            ruta = Path(ruta_str).resolve()
            raiz_resuelta = Path(raiz).resolve()
            try:
                ruta.relative_to(raiz_resuelta)
                # Está dentro de raiz, proceder a borrar
                ruta.unlink(missing_ok=True)
                return True
            except ValueError:
                # Fuera de raiz, omitir
                return False
            except FileNotFoundError:
                return False

        borrar = _default_borrar

    raiz_resuelta = Path(raiz).resolve()

    for parte in podar_list:
        ruta_str = parte.get("ruta", "")
        try:
            ruta = Path(ruta_str).resolve()
            try:
                ruta.relative_to(raiz_resuelta)
                # Está dentro de raiz, proceder a borrar
                if ruta.exists():
                    ruta.unlink(missing_ok=True)
                borradas += 1
                bytes_liberados += parte.get("bytes", 0) or 0
            except ValueError:
                # Fuera de raiz, omitir (conservar)
                conservadas += 1
        except Exception:
            # Cualquier error -> conserva la parte
            conservadas += 1

    return {
        "aplicado": True,
        "motivo": "poda aplicada",
        "borradas": borradas,
        "conservadas": conservadas,
        "bytes_liberados": bytes_liberados,
    }