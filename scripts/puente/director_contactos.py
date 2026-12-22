#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""director_contactos · Director de Contactos y Difusión (CON1206D).

Lee el hilo `contactos.jsonl`, clasifica cada mensaje nuevo, abre/continúa casos,
arma equipos de especialistas autogenerados, encarga el trabajo a la flota
vía `cola-suenos-alcance.json` (nunca lanza un orquestador) y publica un parte
corto por caso en el hilo. Nunca envía nada a nadie.
"""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import contactos_recogida as CR  # noqa: E402
import director_contactos_logica as DCL  # noqa: E402
import director_chat as DC  # noqa: E402
import suenos as S  # noqa: E402
from alcance_objetivos import ruta_almacen  # noqa: E402

# ── Rutas ──
HiloContactos = os.path.join(REPO, "starseed_memory_root", "mando", "director", "contactos.jsonl")
CASA = os.environ.get("STARSEED_DIRECTOR_CONTACTOS") or os.path.expanduser("~/.starseed/contactos")
ESTADO = os.path.join(CASA, "estado.json")
OLAS = os.path.join(REPO, "starseed_memory_root", "olas")
COLA_ALCANCE = "cola-suenos-alcance.json"


def _leer_json(ruta: str, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return defecto


def _escribir_json(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _cargar_estado() -> dict[str, Any]:
    return _leer_json(ESTADO, {"ultimo_procesado": 0, "casos_procesados": {}})


def _guardar_estado(estado: dict[str, Any]) -> None:
    _escribir_json(ESTADO, estado)


def _leer_hilo_nuevos(desde_id: int) -> list[dict]:
    """Lee mensajes nuevos del hilo contactos.jsonl desde el último ID procesado."""
    if not os.path.exists(HiloContactos):
        return []
    mensajes = []
    with open(HiloContactos, encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_SH)
        try:
            for linea in f:
                linea = linea.strip()
                if not linea:
                    continue
                try:
                    msg = json.loads(linea)
                    # Extraer timestamp numérico del id (formato md-<epoch_ms>-<hex>)
                    msg_id = msg.get("id", "")
                    if msg_id.startswith("md-"):
                        try:
                            epoch_ms = int(msg_id.split("-")[1])
                            if epoch_ms > desde_id:
                                mensajes.append(msg)
                        except (IndexError, ValueError):
                            pass
                except json.JSONDecodeError:
                    continue
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
    return mensajes


def _encargar_por_flota(tareas: list[dict]) -> dict:
    """Funde tareas en cola-suenos-alcance.json (vía suenos.fundir_tareas). Nunca lanza orquestador."""
    ruta_cola = os.path.join(OLAS, COLA_ALCANCE)
    previas = S._leer_json(ruta_cola, [])
    lista = previas if isinstance(previas, list) else (previas.get("tareas") or []) if isinstance(previas, dict) else []
    S._escribir_json(ruta_cola, S.fundir_tareas(lista, tareas))
    return {
        "ok": True,
        "accion": "cola_lista",
        "cola": f"{OLAS}/{COLA_ALCANCE}",
        "tareas": [t["id"] for t in tareas],
        "mensaje": "Cola de contactos lista (nunca lanza un orquestador).",
    }


def _crear_tarea_especialista(caso: dict, especialista: dict, ahora: datetime, home: str | None = None) -> dict:
    """Crea una tarea para la flota a partir de un especialista."""
    caso_id = caso["id"]
    rol = especialista["rol"]
    almacen_dir = ruta_almacen(home)
    salida_path = os.path.join(almacen_dir, "casos", caso_id, f"{rol}.json")
    os.makedirs(os.path.dirname(salida_path), mode=0o700, exist_ok=True)
    os.chmod(os.path.dirname(salida_path), 0o700)
    with open(salida_path, "w", encoding="utf-8") as f:
        json.dump({
            "caso_id": caso_id,
            "rol": rol,
            "prompt": especialista["prompt"],
            "contexto": {
                "caso_id": caso_id,
                "rol": rol,
                "estado": caso.get("estado"),
                "reglas_seccion_5": especialista.get("reglas_seccion_5", []),
            },
        }, f, ensure_ascii=False, indent=1)
    os.chmod(salida_path, 0o600)
    return {
        "id": f"contactos:{caso_id}:{rol}:{int(ahora.timestamp() * 1000)}",
        "agente": f"contactos-{rol}",
        "tipo": "analisis",
        "modo": "libre",
        "rol": "diseno",  # Usa rol diseño como el director audiovisual
        "capacidad": "alta",
        "prompt": especialista["prompt"],
        "salida": salida_path,
        "contexto": {
            "caso_id": caso_id,
            "rol": rol,
            "estado": caso.get("estado"),
            "reglas_seccion_5": especialista.get("reglas_seccion_5", []),
        },
        "creada": ahora.isoformat(),
    }


def _publicar_parte(caso: dict, accion: str, raiz: str | None = None) -> dict:
    """Publica un parte corto en el hilo del canal contactos."""
    texto = DCL.formatear_parte_caso(caso)
    if accion:
        texto += f"\n🔧 Acción: {accion}"
    return DC.publicar(
        texto=texto,
        de="director-contactos",
        rol="director",
        tipo="informe",
        canal="contactos",
        raiz=raiz,
    )


def pasada(seco: bool = False, raiz: str | None = None) -> dict[str, Any]:
    """Una pasada del director: lee hilo, procesa mensajes, encarga trabajo, publica partes."""
    ahora = datetime.now()
    # Primero lo que ya entregaron los especialistas: el caso se encarga con su estado al día (CON1222B)
    recogida = [] if seco else CR.recoger_todos(CASA)
    estado = _cargar_estado()
    ultimo = estado.get("ultimo_procesado", 0)

    # Leer mensajes nuevos
    nuevos = _leer_hilo_nuevos(ultimo)
    if not nuevos:
        return {"ok": True, "mensaje": "Sin mensajes nuevos", "procesados": 0, "recogida": recogida}

    resultados = []
    max_id = ultimo

    for msg in nuevos:
        msg_id = msg.get("id", "")
        if msg_id.startswith("md-"):
            try:
                epoch_ms = int(msg_id.split("-")[1])
                max_id = max(max_id, epoch_ms)
            except (IndexError, ValueError):
                pass

        # Clasificar y abrir/continuar caso
        caso = DCL.abrir_o_continuar_caso(msg, CASA)
        if not caso:
            # Mensaje sin vínculo identificable: solo registrar
            resultados.append({"mensaje": msg_id, "accion": "sin_vinculo", "caso": None})
            continue

        # Determinar qué especialistas necesitan trabajar según el estado
        accion_estado = DCL.siguiente_accion_para_caso(caso)
        tareas_nuevas = []

        if accion_estado and accion_estado != "esperar_aprobacion_humana" and accion_estado != "mantener_relacion":
            # Crear tareas para los especialistas relevantes
            for esp in caso.get("equipo", []):
                rol = esp["rol"]
                # Solo encargar trabajo a roles relevantes para la acción actual
                if _rol_relevante_para_accion(rol, accion_estado, caso.get("estado")):
                    tarea = _crear_tarea_especialista(caso, esp, ahora)
                    tareas_nuevas.append(tarea)

        # Encargar a la flota (vía cola de sueños/alcance)
        encargo_result = {"ok": True, "tareas": []}
        if tareas_nuevas and not seco:
            encargo_result = _encargar_por_flota(tareas_nuevas)

        # Publicar parte en el hilo
        if not seco:
            _publicar_parte(caso, accion_estado or "sin acción", raiz)

        resultados.append({
            "mensaje": msg_id,
            "caso": caso["id"],
            "estado": caso.get("estado"),
            "accion": accion_estado,
            "tareas_encargadas": len(tareas_nuevas),
            "encargo": encargo_result,
        })

    # Actualizar estado
    if not seco:
        estado["ultimo_procesado"] = max_id
        estado["casos_procesados"] = {
            k: v for k, v in estado.get("casos_procesados", {}).items()
            if ahora.timestamp() - datetime.fromisoformat(v).timestamp() < 7 * 86400  # limpiar > 7 días
        }
        for r in resultados:
            if r.get("caso"):
                estado["casos_procesados"][r["caso"]] = ahora.isoformat()
        _guardar_estado(estado)

    return {"ok": True, "procesados": len(nuevos), "resultados": resultados, "recogida": recogida}


def _rol_relevante_para_accion(rol: str, accion: str, estado: str) -> bool:
    """Determina si un rol de especialista es relevante para la acción actual."""
    if estado in ("baja", "no interesa", "colabora"):
        return rol in ("seguimiento",)  # Solo seguimiento en terminales

    mapa = {
        "investigar": {"investigador", "analista"},
        "analizar_contexto": {"analista"},
        "redactar_borrador": {"redactor"},
        "verificar": {"verificador"},
        "esperar_aprobacion_humana": set(),  # El director no encarga, espera
        "seguimiento_respuesta": {"seguimiento", "analista"},
        "continuar_conversacion": {"redactor", "verificador", "seguimiento"},
        "mantener_relacion": {"seguimiento"},
    }
    return rol in mapa.get(accion, set())


def estado_director() -> dict[str, Any]:
    """Devuelve estado actual del director para --estado."""
    estado = _cargar_estado()
    casos_dir = Path(CASA) / "casos"
    casos = []
    if casos_dir.exists():
        for f in casos_dir.glob("*.json"):
            try:
                c = json.loads(f.read_text(encoding="utf-8"))
                casos.append({
                    "id": c.get("id"),
                    "tipo": c.get("tipo"),
                    "estado": c.get("estado"),
                    "equipo": [e["rol"] for e in c.get("equipo", [])],
                    "actualizado": c.get("actualizado"),
                })
            except (OSError, json.JSONDecodeError):
                pass
    return {
        "ok": True,
        "ultimo_procesado": estado.get("ultimo_procesado"),
        "casos": casos,
        "total_casos": len(casos),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Director de Contactos y Difusión")
    ap.add_argument("--estado", action="store_true", help="Mostrar estado del director")
    ap.add_argument("--seco", action="store_true", help="Ejecución en seco (no escribe ni publica)")
    ap.add_argument("--raiz", help="Raíz del repo (para pruebas)")
    args = ap.parse_args(argv)

    if args.estado:
        print(json.dumps(estado_director(), ensure_ascii=False, indent=1))
        return 0

    r = pasada(seco=args.seco, raiz=args.raiz)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
