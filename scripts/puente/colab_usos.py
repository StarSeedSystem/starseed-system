"""
Módulo puro para seleccionar trabajos aptos para ser ejecutados en Google Colab.
"""

TIPOS_GPU = ("imagen", "audio", "video", "entrenamiento", "embeddings")

def elegir_trabajos_colab(trabajos, medio, usados_hoy, tope_dia=3, ahora=None):
    """
    Selecciona trabajos aptos para Colab según reglas de disponibilidad, tipo y cupo.
    """
    resultado = {
        "mandar": [],
        "descartados": [],
        "motivo_global": None
    }

    # 1. Verificar disponibilidad del medio
    if medio.get("estado") not in ["listo", "usable"]:
        resultado["motivo_global"] = "Colab no está disponible ahora."
        return resultado

    # 2. Verificar cupo diario
    if tope_dia - usados_hoy <= 0:
        resultado["motivo_global"] = "Ya se usó el cupo de hoy."
        return resultado

    # 3. Filtrar y ordenar trabajos
    candidatos = []
    for trabajo in trabajos:
        t_id = trabajo.get("id")
        t_tipo = trabajo.get("tipo")
        t_privado = trabajo.get("privado", False)
        t_prioridad = trabajo.get("prioridad", 0)

        # Validación básica
        if not t_id:
            continue

        # Reglas de descarte
        if t_privado:
            resultado["descartados"].append({"id": t_id, "motivo": "Contiene datos privados; no sale de tus equipos."})
            continue

        if t_tipo not in TIPOS_GPU:
            resultado["descartados"].append({"id": t_id, "motivo": f"Tipo {t_tipo} no apto para Colab."})
            continue

        candidatos.append(trabajo)

    # Ordenar por prioridad descendente, luego por ID
    candidatos.sort(key=lambda x: (-x.get("prioridad", 0), x.get("id")))

    # 4. Seleccionar según cupo disponible
    cupo_disponible = tope_dia - usados_hoy
    para_mandar = candidatos[:cupo_disponible]
    para_descartar_por_cupo = candidatos[cupo_disponible:]

    resultado["mandar"] = [t["id"] for t in para_mandar]
    for t in para_descartar_por_cupo:
        resultado["descartados"].append({"id": t["id"], "motivo": "Cupo diario alcanzado."})

    return resultado
