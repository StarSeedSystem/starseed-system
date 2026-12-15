#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Compuerta de evidencia (BAP1127U) — pieza U de automejora.

Evalúa si una versión cumple los criterios para pasar a «lista-para-aprobar».
El sistema NUNCA aprueba (puede_aprobar_el_sistema = False); solo Maggasukha aprueba.
"""
from typing import Callable


def evaluar_compuerta(
    version: dict,
    evidencia: dict,
    libro: list[dict],
    verificar_firma: Callable[[bytes, str, str], bool],
    requeridos: tuple[str, ...] = ("pruebas", "malla", "produccion", "supervisor"),
) -> dict:
    """
    Evalúa la compuerta de evidencia.

    Args:
        version: {"sha": str, "version": str}
        evidencia: {"bateria": {"verde": bool, "total": int, "fallos": int},
                    "plataformas": [{"id": "mac"|"linux"|"android", "ok": bool, "fps": float|None}],
                    "tiempo_s": float}
        libro: lista de entradas del libro de firmas
        verificar_firma: callable(bytes, str, str) -> bool
        requeridos: tupla de roles requeridos

    Returns:
        {"estado": "lista-para-aprobar"|"bloqueada",
         "faltas": [str],
         "puede_aprobar_el_sistema": False}
    """
    faltas = []

    # 1. Validar version
    if not isinstance(version, dict):
        faltas.append("La versión debe ser un diccionario.")
    else:
        if "sha" not in version or not isinstance(version.get("sha"), str):
            faltas.append("Falta el campo 'sha' en la versión.")
        if "version" not in version or not isinstance(version.get("version"), str):
            faltas.append("Falta el campo 'version' en la versión.")

    # 2. Validar evidencia
    if not isinstance(evidencia, dict):
        faltas.append("La evidencia debe ser un diccionario.")
    else:
        # 2.1 Batería
        bateria = evidencia.get("bateria")
        if not isinstance(bateria, dict):
            faltas.append("Falta la batería de pruebas en la evidencia.")
        else:
            if "verde" not in bateria or not isinstance(bateria.get("verde"), bool):
                faltas.append("Falta el campo 'verde' en la batería.")
            elif not bateria["verde"]:
                faltas.append("La batería de pruebas no está en verde.")

            if "fallos" not in bateria or not isinstance(bateria.get("fallos"), int):
                faltas.append("Falta el campo 'fallos' en la batería.")
            elif bateria["fallos"] > 0:
                faltas.append("La batería de pruebas no está en verde.")

            if "total" not in bateria or not isinstance(bateria.get("total"), int):
                faltas.append("Falta el campo 'total' en la batería.")

        # 2.2 Plataformas
        plataformas = evidencia.get("plataformas")
        if not isinstance(plataformas, list):
            faltas.append("Falta la lista de plataformas en la evidencia.")
        else:
            ids_requeridos = {"mac", "linux", "android"}
            ids_encontrados = set()
            for i, p in enumerate(plataformas):
                if not isinstance(p, dict):
                    faltas.append(f"Plataforma en índice {i} mal formada.")
                    continue
                pid = p.get("id")
                if pid not in ("mac", "linux", "android"):
                    faltas.append(f"Plataforma '{pid}' no reconocida.")
                    continue
                ids_encontrados.add(pid)

                ok = p.get("ok")
                if not isinstance(ok, bool):
                    faltas.append(f"Falta el campo 'ok' en {pid}.")
                elif not ok:
                    faltas.append(f"Falta confirmar en {pid}.")

                fps = p.get("fps")
                if fps is not None:
                    if not isinstance(fps, (int, float)):
                        faltas.append(f"El campo 'fps' en {pid} debe ser número.")
                    elif fps < 15:
                        faltas.append(f"{pid} rinde {fps} fps; el mínimo es 15.")

            for req in ids_requeridos:
                if req not in ids_encontrados:
                    faltas.append(f"Falta confirmar en {req}.")

        # 2.3 Tiempo
        if "tiempo_s" not in evidencia or not isinstance(evidencia.get("tiempo_s"), (int, float)):
            faltas.append("Falta el campo 'tiempo_s' en la evidencia.")

    # 3. Validar libro de firmas
    if not isinstance(libro, list):
        faltas.append("El libro de firmas debe ser una lista.")
    else:
        # Verificar cadena completa
        import hashlib
        import json

        def canonico(entrada: dict) -> bytes:
            datos = {k: v for k, v in entrada.items() if k != "firma"}
            return json.dumps(datos, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")

        def hash_entrada(entrada: dict) -> str:
            return hashlib.sha256(canonico(entrada)).hexdigest()

        def calcular_huella(entrada: dict) -> str:
            datos = {k: v for k, v in entrada.items() if k not in ("huella", "firma")}
            return hashlib.sha256(json.dumps(datos, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()[:16]

        t_anterior = -1
        for i, entrada in enumerate(libro):
            if not isinstance(entrada, dict):
                faltas.append(f"Entrada {i} del libro mal formada.")
                continue

            # prev coincide
            prev_esperado = hash_entrada(libro[i - 1]) if i > 0 else ""
            if entrada.get("prev") != prev_esperado:
                faltas.append(f"El libro de firmas está roto en la entrada {i}.")
                break

            # huella correcta
            huella_esperada = calcular_huella(entrada)
            if entrada.get("huella") != huella_esperada:
                faltas.append(f"El libro de firmas está roto en la entrada {i}.")
                break

            # firma válida
            datos_firma = canonico({k: v for k, v in entrada.items() if k != "firma"})
            firma = entrada.get("firma", "")
            rol = entrada.get("rol", "")
            if not verificar_firma(datos_firma, firma, rol):
                faltas.append(f"El libro de firmas está roto en la entrada {i}.")
                break

            # rol conocido
            if rol not in ("pruebas", "malla", "produccion", "supervisor", "presidente"):
                faltas.append(f"El libro de firmas está roto en la entrada {i}.")
                break

            # t no retrocede
            t = entrada.get("t", 0)
            if not isinstance(t, int) or t < t_anterior:
                faltas.append(f"El libro de firmas está roto en la entrada {i}.")
                break
            t_anterior = t

        # 3.1 Verificar roles requeridos con firma válida (solo si la cadena verifica)
        if not faltas or not any("roto" in f for f in faltas):
            # Re-verificar con el verificador real para obtener roles firmados
            roles_firmados = set()
            for entrada in libro:
                datos_firma = canonico({k: v for k, v in entrada.items() if k != "firma"})
                firma = entrada.get("firma", "")
                rol = entrada.get("rol", "")
                if verificar_firma(datos_firma, firma, rol):
                    roles_firmados.add(rol)

            for req in requeridos:
                if req not in roles_firmados:
                    faltas.append(f"Falta la firma de {req}.")

    estado = "lista-para-aprobar" if not faltas else "bloqueada"
    return {
        "estado": estado,
        "faltas": faltas,
        "puede_aprobar_el_sistema": False,
    }