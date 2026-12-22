"""
Módulo puro para seleccionar trabajos aptos para ser ejecutados en Google Colab.

Lo usa `director_flujo.proponer_colab`, que pone la entrada y la salida (colas, estado y aviso). Solo propone.
"""
import os
import shlex

from repartir_nube import es_privada, es_solo_mac

TIPOS_GPU = ("imagen", "audio", "video", "entrenamiento", "embeddings")
#: Un trabajo con cualquier otro estado ya se hizo, se está haciendo o espera a alguien.
ESTADOS_PENDIENTES = (None, "", "pendiente")
MAX_DESCARTADOS_EN_AVISO = 8


def trabajos_gpu_pendientes(colas, progreso):
    """PURA. Los trabajos pendientes de `TIPOS_GPU`, uno por id, con la forma que espera `elegir_trabajos_colab`.

    `colas`: [(nombre, tareas)]. Si una tarea está en dos colas, basta que una la marque privada.
    """
    por_id = {}
    for _nombre, tareas in colas or []:
        for t in tareas or []:
            if not isinstance(t, dict) or not t.get("id") or t.get("tipo") not in TIPOS_GPU:
                continue
            tid = str(t["id"])
            entrada = (progreso or {}).get(tid)
            estado = entrada.get("estado") if isinstance(entrada, dict) else t.get("estado")
            if estado not in ESTADOS_PENDIENTES:
                continue
            privado = bool(t.get("privada")) or es_privada(t) or es_solo_mac(t)
            if tid in por_id:
                por_id[tid]["privado"] = por_id[tid]["privado"] or privado
                continue
            prioridad = t.get("prioridad")
            archivos = t.get("archivos")
            por_id[tid] = {
                "id": tid, "tipo": t["tipo"], "privado": privado,
                "prioridad": prioridad if isinstance(prioridad, (int, float)) else 0,
                "archivos": archivos if isinstance(archivos, list) else [],
            }
    return list(por_id.values())


def codigo_ejecutable(archivos, existe):
    """PURA. El primer `.py` de `archivos` que Colab podría ejecutar, o ''. `existe(ruta)` mira el disco.

    Solo rutas relativas dentro del repo; las pruebas no cuentan como trabajo.
    """
    for ruta in archivos or []:
        if not isinstance(ruta, str) or not ruta.endswith(".py"):
            continue
        if os.path.isabs(ruta) or ".." in ruta.split("/") or os.path.basename(ruta).startswith("test_"):
            continue
        if existe(ruta):
            return ruta
    return ""


def comando_colab(codigo):
    """PURA. La orden que un director lanzaría a mano; '' si el trabajo no trae código."""
    return "python3 scripts/puente/medio_colab.py trabajo --archivo %s" % shlex.quote(codigo) if codigo else ""


def texto_propuesta(propuestas, descartados):
    """PURA. Una línea para el canal: ids, tipos y motivos; nunca títulos ni prompts (pueden ser privados)."""
    partes = []
    if propuestas:
        partes.append("irían a Colab %s" % "; ".join(
            "%s (%s, %s)" % (p["id"], p["tipo"], ("código: %s" % p["codigo"]) if p["codigo"]
                             else "falta su archivo de código, no se puede lanzar")
            for p in propuestas))
    if descartados:
        vistos = descartados[:MAX_DESCARTADOS_EN_AVISO]
        resto = len(descartados) - len(vistos)
        partes.append("se quedan fuera %s%s" % (
            "; ".join("%s (%s)" % (d["id"], d["motivo"].rstrip(".")) for d in vistos),
            (" y %d más" % resto) if resto else ""))
    return "trabajos de GPU para Google Colab (solo propuesta, nada lanzado): %s" % " · ".join(partes)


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
