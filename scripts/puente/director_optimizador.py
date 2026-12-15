#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director optimizador: analista perfeccionista de todos los procesos de MetaGenesis.

Ciclo (§1 del contrato director-optimizador.md):
1) Medir (puro, §2) → 2) Diagnosticar (puro, §3) → 3) Cerrar experimentos vencidos
   (confirmar o deshacer, §6) → 4) Pedir propuestas al panel (§7) →
   5) Encolar tareas del día en cola-optimizador-<AAAAMMDD>.json (≤ max_tareas_dia)
   → 6) Guardar estado (~/.starseed/optimizador-estado.json) y pulso de una línea.

Con cerrojo, modo --seco (no escribe perillas ni encola) y sin lanzar excepciones
hacia la agenda. La agenda lanza esta pasada en segundo plano y enseña el pulso
anterior (modelo: vigia_resultados.py, SIS1205A).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
import fcntl
from datetime import datetime
from typing import Any

# Módulos propios (puros)
import optimizador_metricas as OM
import optimizador_reglas as OR
import optimizador_experimentos as OE
import optimizador_panel as OP

# Puente IO para lectura/escritura atómica de estado
try:
    import puente_io
except ImportError:
    puente_io = None

# Configuración
DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
HOME = os.path.expanduser("~")
ESTADO_RUTA = os.path.join(HOME, ".starseed", "optimizador-estado.json")
CERROJO_RUTA = os.path.join(HOME, ".starseed", "cerrojos", "optimizador.lock")
QUIEN = "director-optimizador"
COLA_PREFIJO = "cola-optimizador-"

# Tiempos
INTERVALO_DEFECTO_S = 600
VENTANA_H_DEFECTO = 6

# Panel (§7)
PANEL_HORARIO_S = 3600  # una vez por hora

# Métricas objetivo por acción (para experimentos)
METRICA_POR_ACCION = {
    "subir_trabajadores": "integradas_h",
    "bajar_trabajadores": "fraccion_escribiendo",
    "subir_en_rotacion": "tasa",
    "bajar_en_rotacion": "tasa",
    "probar_modelo": "tasa",
    "lanzar_nube": "integradas_h",
    "pausar_nube": "integradas_h",
    "reanudar_nube": "integradas_h",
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


def _cargar_config() -> dict:
    """Carga la configuración del optimizador desde director-config.json."""
    try:
        import config_director as CD

        cfg, _ = CD.cargar()
        return cfg.get("optimizador", CD.DEFAULTS["optimizador"])
    except Exception:
        return {
            "activo": True,
            "modo": "actuar",
            "intervalo_s": INTERVALO_DEFECTO_S,
            "max_cambios_dia": 12,
            "max_tareas_dia": 6,
            "enfriamiento_min": 60,
            "max_runs_nube_dia": 12,
        }


def _ahora_ts() -> float:
    return time.time()


def _fecha_hoy_aaaammdd() -> str:
    return datetime.now().strftime("%Y%m%d")


def _cola_ruta_hoy() -> str:
    return os.path.join(RAIZ, "starseed_memory_root", "olas", COLA_PREFIJO + _fecha_hoy_aaaammdd() + ".json")


def _cargar_estado() -> dict:
    if puente_io is not None and os.path.exists(ESTADO_RUTA):
        try:
            return puente_io.leer_para_escribir(ESTADO_RUTA)
        except puente_io.ErrorLecturaJSON:
            # Archivo existe pero ilegible: propagar para que la pasada que escribe aborte
            raise
    # Fallback: archivo ausente o puente_io no disponible
    return _leer_json(ESTADO_RUTA, {})


def _guardar_estado(estado: dict) -> None:
    _escribir_json(ESTADO_RUTA, estado)


def _cargar_historial_cambios(estado: dict) -> list:
    return estado.get("historial_cambios", [])


def _anotar_cambio(estado: dict, accion: str, perilla: str, ahora: float) -> None:
    historial = _cargar_historial_cambios(estado)
    historial.append({"t": int(ahora), "accion": accion, "perilla": perilla})
    estado["historial_cambios"] = historial


def _con_cerrojo(fn):
    """Ejecuta fn() con flock no bloqueante. Devuelve (ok, resultado)."""
    os.makedirs(os.path.dirname(CERROJO_RUTA), exist_ok=True)
    try:
        with open(CERROJO_RUTA, "a+") as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                return False, "otra pasada en marcha"
            try:
                return True, fn()
            finally:
                fcntl.flock(f, fcntl.LOCK_UN)
    except Exception as e:
        return False, f"error cerrojo: {e}"


def _llamar_jev_lote(estado: dict, preguntas: dict, dominio: str = "optimizacion") -> dict:
    """Llama a decidir.consultar_lote con el estado recortado."""
    try:
        import decidir as D

        quien = QUIEN
        return D.consultar_lote(estado, preguntas, quien=quien, dominio=dominio, anotar=True)
    except Exception:
        return {"respuestas": {}, "medio": "regla", "ms": 0, "quien": QUIEN, "preguntas": len(preguntas), "experiencia": None}


def _aplicar_perilla(accion: str, perilla: str, valor_antes, valor_despues, config: dict, ahora: float) -> bool:
    """Escribe el cambio en el archivo correspondiente. Devuelve True si se aplicó."""
    if config.get("modo") != "actuar":
        return False

    try:
        if accion in ("subir_trabajadores", "bajar_trabajadores"):
            import config_director as CD

            cfg, _ = CD.cargar()
            cfg["trabajadores"] = int(valor_despues)
            _escribir_json(CD.RUTA_CONFIG, cfg)
            return True

        elif accion in ("subir_en_rotacion", "bajar_en_rotacion", "probar_modelo"):
            ruta = os.path.join(HOME, ".starseed", "rotacion-optimizada.json")
            rot = _leer_json(ruta, {"delante": [], "detras": [], "probar": [], "caduca": None})
            if accion == "subir_en_rotacion":
                modelo = perilla
                if modelo not in rot["delante"]:
                    rot["delante"].insert(0, modelo)
            elif accion == "bajar_en_rotacion":
                modelo = perilla
                for lista in ("delante", "detras", "probar"):
                    if modelo in rot[lista]:
                        rot[lista].remove(modelo)
            elif accion == "probar_modelo":
                modelo = perilla
                if modelo not in rot["probar"]:
                    rot["probar"].append(modelo)
            rot["caduca"] = datetime.fromtimestamp(ahora + 12 * 3600).isoformat()
            _escribir_json(ruta, rot)
            return True

        elif accion in ("lanzar_nube", "pausar_nube", "reanudar_nube"):
            # nube-gh.py o nube-pausada.json
            if accion == "lanzar_nube":
                tope = perilla  # formato "2x3" = 2 trabajos x 3 agentes
                subprocess.run(
                    [sys.executable, os.path.join(DIRECTORIO, "nube-gh.py"), "lanzar", "--tope", tope],
                    cwd=RAIZ,
                    capture_output=True,
                    timeout=30,
                )
            elif accion == "pausar_nube":
                motivo = perilla
                hasta = datetime.fromtimestamp(ahora + 6 * 3600).strftime("%Y-%m-%d %H:%M:%S")
                _escribir_json(
                    os.path.join(HOME, ".starseed", "nube-pausada.json"),
                    {"motivo": motivo, "desde": datetime.fromtimestamp(ahora).isoformat(), "hasta": hasta, "quien": QUIEN},
                )
            elif accion == "reanudar_nube":
                ruta = os.path.join(HOME, ".starseed", "nube-pausada.json")
                if os.path.exists(ruta):
                    bak = ruta + ".bak-" + datetime.now().strftime("%Y%m%d-%H%M%S")
                    os.rename(ruta, bak)
            return True

    except Exception:
        pass
    return False


def _revertir_perilla(accion: str, perilla: str, valor_antes, config: dict) -> bool:
    """Deshace el cambio escribiendo el valor anterior."""
    return _aplicar_perilla(accion, perilla, valor_antes, valor_antes, config, _ahora_ts())


def _evaluar_experimento(exp: dict, metricas: dict, ahora: float) -> str:
    """Versión corregida de OE.evaluar que extrae la métrica del dict."""
    ventana_s = int(exp.get("ventana_min", OE.VENTANA_MIN)) * 60
    if int(ahora) - int(exp["t"]) < ventana_s:
        return "esperar"
    metrica_obj = exp.get("metrica_objetivo")
    actual_val = metricas.get(metrica_obj)
    if isinstance(actual_val, dict):
        # Para métricas como "modelos" que son dicts, no se puede evaluar directamente
        return "esperar"
    mejora = OE._mejora_relativa(metrica_obj, exp.get("base"), actual_val)
    if mejora is None:
        return "esperar"
    if mejora >= OE.UMBRAL_MEJORA:
        return "confirmar"
    if mejora < 0:
        return "deshacer"
    return "confirmar"


def _cerrar_experimentos(estado: dict, metricas: dict, agora: float, config: dict) -> list[str]:
    """Evalúa y cierra experimentos vencidos. Devuelve líneas de lo que pasó."""
    lineas = []
    ruta_exp = os.path.join(HOME, ".starseed", "optimizador", "experimentos.jsonl")
    abiertos = OE.abiertos(ruta_exp)
    for exp in abiertos:
        veredicto = _evaluar_experimento(exp, metricas, agora)
        if veredicto == "esperar":
            continue
        try:
            def confirmar_jev(jev_exp, acierto):
                import decidir as D
                D.confirmar(jev_exp, acierto)

            cerrado = OE.cerrar(exp, veredicto, agora, confirmar_jev)
            OE.anotar(ruta_exp, cerrado)
            if veredicto == "confirmar":
                lineas.append(f"experimento {cerrado['id'][:12]} confirmado ({exp['metrica_objetivo']} mejoró)")
            else:
                _revertir_perilla(exp["accion"], exp["perilla"], exp["antes"], config)
                lineas.append(f"experimento {cerrado['id'][:12]} deshecho ({exp['metrica_objetivo']} empeoró)")
        except Exception as e:
            lineas.append(f"experimento {exp['id'][:12]} error al cerrar: {e}")
    return lineas


def _pedir_propuestas_panel(metricas: dict, hallazgos: list, ahora: float, config: dict) -> list:
    """Ejecuta el panel de modelos si toca (una vez por hora). Devuelve tareas propuestas."""
    try:
        estado = _cargar_estado()
    except Exception:
        return []
    ultimo_panel = estado.get("ultimo_panel", 0)
    if ahora - ultimo_panel < PANEL_HORARIO_S:
        return []

    # Preparar resumen para el panel
    resumen = {
        "metricas": metricas,
        "hallazgos": hallazgos,
        "config": config,
    }

    # Cargar pesos y modelos útiles
    pesos_ruta = os.path.join(HOME, ".starseed", "optimizador", "pesos-modelos.json")
    pesos = _leer_json(pesos_ruta, {})

    # Fuentes para pasarelas-informe
    fuentes = OM.cargar_fuentes(RAIZ, HOME, ahora, VENTANA_H_DEFECTO)
    pasarelas = fuentes.get("pasarelas", {})
    utiles = OM._modelos_utiles_informe(pasarelas)
    modelos_utiles = [m for lista in utiles.values() for m in lista if isinstance(m, str)]

    if not modelos_utiles:
        return []

    panel = OP.elegir_panel(pesos, modelos_utiles, k=3, exploracion=0.2)

    def llamar_modelo_real(modelo: str, prompt: str) -> str | None:
        return OP.llamar_modelo_real(modelo, prompt)

    propuestas = OP.pedir_propuestas(panel, resumen, llamar_modelo_real)
    if not propuestas:
        return []

    fusionadas = OP.fusionar(propuestas)

    # Puntuar con Jev
    preguntas = {}
    for i, p in enumerate(fusionadas):
        preguntas[f"p{i}"] = {
            "tipo": "puntuar",
            "pregunta": f"¿Prioridad de esta propuesta para el optimizador? {p['area']}: {p['titulo']} — {p['por_que']}",
            "niveles": "bajo,medio,alto",
        }
    if preguntas:
        r = _llamar_jev_lote({"metricas": metricas, "hallazgos": hallazgos}, preguntas, "optimizacion-panel")
        for pid, resp in r.get("respuestas", {}).items():
            idx = int(pid[1:])
            if idx < len(fusionadas):
                fusionadas[idx]["puntuacion_jev"] = resp.get("respuesta", "medio")

    # Filtrar solo "alto"
    alto = [p for p in fusionadas if p.get("puntuacion_jev") == "alto"]
    if not alto:
        return []

    # Convertir a tareas
    cola_ruta = _cola_ruta_hoy()
    cola = _leer_json(cola_ruta, {"ola": f"Optimizador {_fecha_hoy_aaaammdd()}", "tareas": []})
    ya_hoy = len([t for t in cola.get("tareas", []) if isinstance(t, dict)])
    max_tareas = int(config.get("max_tareas_dia", 6))
    tareas = OP.a_tareas(alto, int(_fecha_hoy_aaaammdd()), ya_hoy, max_tareas)

    # Actualizar pesos (autoenrutado)
    # Esperaremos a que se integren/confirmen; por ahora solo guardamos la cola
    for t in tareas:
        cola["tareas"].append(t)
    _escribir_json(cola_ruta, cola)

    try:
        estado = _cargar_estado()
    except Exception:
        return tareas
    estado["ultimo_panel"] = ahora
    _guardar_estado(estado)

    return tareas


def _generar_pulso(metricas: dict, hallazgos: list, experimentos_cerrados: list, tareas_encoladas: int) -> str:
    """Una línea para Genesis."""
    int_h = metricas.get("integradas_h")
    fracc = metricas.get("fracción_escribiendo")
    trab = metricas.get("trabajadores", {})
    vivos = trab.get("vivos", 0) if isinstance(trab, dict) else 0
    tope = trab.get("tope_gobernador", 0) if isinstance(trab, dict) else 0
    escri = trab.get("escribiendo", 0) if isinstance(trab, dict) else 0
    modelos = metricas.get("modelos", {}) or {}
    mejor = sorted(modelos.items(), key=lambda x: (x[1].get("tasa") or 0), reverse=True)[:3]
    peor = sorted(modelos.items(), key=lambda x: (x[1].get("tasa") or 1))[:3]
    mejor_s = ", ".join(f"{m}({d.get('tasa',0):.2f})" for m, d in mejor) or "—"
    peor_s = ", ".join(f"{m}({d.get('tasa',0):.2f})" for m, d in peor) or "—"
    causa1 = hallazgos[0]["texto"] if hallazgos else "ninguna"
    return (
        f"Optimizador: {int_h or 0:.1f} int/h · escribiendo {fracc or 0:.0%} · "
        f"trab {tope}/{vivos}/{escri} · mejor: {mejor_s} · peor: {peor_s} · "
        f"exp: {len(experimentos_cerrados)} · tareas: {tareas_encoladas} · causa: {causa1[:60]}"
    )


def _cargar_estado_para_leer() -> dict:
    """Carga estado para lectura tolerante (devuelve {} si falla)."""
    try:
        return _cargar_estado()
    except Exception:
        return {}


def _pasada_interna(ahora: float, config: dict, seco: bool = False) -> dict:
    """La pasada completa (sin cerrojo ni CLI). Devuelve dict con resultados."""
    # 1) Cargar fuentes
    fuentes = OM.cargar_fuentes(RAIZ, HOME, ahora, VENTANA_H_DEFECTO)

    # 2) Medir
    metricas = OM.medir(fuentes, ahora, VENTANA_H_DEFECTO)

    # 3) Diagnosticar (lectura tolerante)
    historial_cambios = _cargar_historial_cambios(_cargar_estado_para_leer())
    hallazgos = OR.diagnosticar(metricas, config, historial_cambios, int(ahora))

    # 4) Cerrar experimentos vencidos (lectura tolerante)
    exp_lineas = _cerrar_experimentos(_cargar_estado_para_leer(), metricas, ahora, config)

    # 5) Acciones de perilla (R1-R9 con Jev)
    accion_lineas = []
    if not seco and config.get("activo") and config.get("modo") == "actuar":
        # Filtrar hallazgos con acción permitida
        accionables = [h for h in hallazgos if h.get("accion") and _es_accion_permitida(h["accion"], historial_cambios, int(ahora), config)]
        if accionables:
            # Preguntar a Jev en lote
            preguntas = {}
            for i, h in enumerate(accionables):
                preguntas[f"a{i}"] = {
                    "tipo": "si-no",
                    "pregunta": f"¿Aplicar {h['accion']}? {h['evidencia']}",
                    "regla": "sí",
                }
            if preguntas:
                r = _llamar_jev_lote({"metricas": metricas, "hallazgos": hallazgos}, preguntas, "optimizacion")
                for pid, resp in r.get("respuestas", {}).items():
                    if resp.get("respuesta") == "sí":
                        idx = int(pid[1:])
                        h = accionables[idx]
                        accion, perilla = h["accion"], h["accion"]  # simplificado: accion == perilla
                        # Determinar perilla real y valores
                        if h["accion"] in ("subir_trabajadores", "bajar_trabajadores"):
                            perilla = "trabajadores"
                            antes = (metricas.get("trabajadores") or {}).get("vivos", 0)
                            despues = antes + (1 if h["accion"] == "subir_trabajadores" else -1)
                        elif h["accion"] in ("subir_en_rotacion", "bajar_en_rotacion", "probar_modelo"):
                            perilla = h.get("evidencia", "").split(":")[-1].strip() or "modelo"
                            antes = perilla
                            despues = perilla
                        elif h["accion"] in ("lanzar_nube", "pausar_nube", "reanudar_nube"):
                            perilla = h["accion"]
                            antes = "sin_cambio"
                            despues = h["accion"]
                        else:
                            continue

                        base = _extraer_metrica_base(metricas, h["accion"])
                        jev_exp = r.get("experiencia")
                        if jev_exp:
                            ruta_exp = os.path.join(HOME, ".starseed", "optimizador", "experimentos.jsonl")
                            exp = OE.abrir(h["accion"], perilla, antes, despues, METRICA_POR_ACCION.get(h["accion"], "integradas_h"), base, jev_exp, ahora)
                            OE.anotar(ruta_exp, exp)

                        if _aplicar_perilla(h["accion"], perilla, antes, despues, config, ahora):
                            _anotar_cambio(_cargar_estado(), h["accion"], perilla, ahora)
                            accion_lineas.append(f"aplicado {h['accion']} ({perilla})")

    # 6) Panel (una vez por hora)
    tareas_encoladas = 0
    if not seco:
        tareas_nuevas = _pedir_propuestas_panel(metricas, hallazgos, ahora, config)
        tareas_encoladas = len(tareas_nuevas)

    # 7) Guardar estado y pulso (escritura: si falla la lectura, aborta sin escribir)
    try:
        estado = _cargar_estado()
    except Exception:
        return {"ok": False, "motivo": "estado ilegible; no se escribe"}
    estado.update({
        "t": datetime.fromtimestamp(ahora).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": ahora,
        "metricas": {k: v for k, v in metricas.items() if k != "faltan"},
        "hallazgos": [{"id": h["id"], "gravedad": h["gravedad"], "texto": h["texto"], "accion": h.get("accion")} for h in hallazgos],
        "ultimo_pulso": None,
    })
    pulso = _generar_pulso(metricas, hallazgos, exp_lineas, tareas_encoladas)
    estado["ultimo_pulso"] = pulso
    _guardar_estado(estado)

    return {
        "ok": True,
        "metricas": metricas,
        "hallazgos": hallazgos,
        "experimentos_cerrados": exp_lineas,
        "acciones": accion_lineas,
        "tareas_encoladas": tareas_encoladas,
        "pulso": pulso,
    }


def _es_accion_permitida(accion: str, historial: list, ahora: int, config: dict) -> bool:
    """Réplica de la lógica de optimizador_reglas._es_accion_permitida."""
    if not accion:
        return False
    enfriamiento = int(config.get("enfriamiento_min", 60))
    max_cambios = int(config.get("max_cambios_dia", 12))
    cambios_hoy = sum(1 for c in historial if c.get("t", 0) > ahora - 86400)
    if cambios_hoy >= max_cambios:
        return False
    for c in historial:
        if c.get("accion") == accion and (ahora - c.get("t", 0)) < enfriamiento * 60:
            return False
    return True


def _extraer_metrica_base(metricas: dict, accion: str) -> float | None:
    clave = METRICA_POR_ACCION.get(accion)
    if not clave:
        return None
    if clave == "tasa":
        modelos = metricas.get("modelos", {}) or {}
        tasas: list[float] = []
        for d in modelos.values():
            if isinstance(d, dict):
                tasa_val = d.get("tasa")
                if isinstance(tasa_val, (int, float)):
                    tasas.append(float(tasa_val))
        return sum(tasas) / len(tasas) if tasas else None
    val = metricas.get(clave)
    return float(val) if isinstance(val, (int, float)) else None


def _lanzar_en_fondo() -> bool:
    """Lanza la pasada en segundo plano (como _vigia_resultados_en_fondo)."""
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
        with open("/tmp/starseed-optimizador.log", "a", encoding="utf-8") as log:
            subprocess.Popen(
                [sys.executable, os.path.join(DIRECTORIO, "director_optimizador.py"), "pasada", "--aplicar"],
                cwd=RAIZ,
                stdout=log,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                start_new_session=True,
            )
        return True
    except (OSError, ImportError):
        return False


def pasada(aplicar: bool = False, seco: bool = False, una_vez: bool = False) -> dict:
    """Una pasada del optimizador. `aplicar` = escribe perillas/encola; `seco` = solo imprime."""
    ahora = _ahora_ts()
    config = _cargar_config()

    if not config.get("activo"):
        return {"ok": False, "motivo": "optimizador inactivo en config"}

    if not una_vez:
        # Modo agenda: lanza en segundo plano y devuelve pulso anterior
        estado = _cargar_estado()
        pulso_anterior = estado.get("ultimo_pulso", "")
        lanzado = _lanzar_en_fondo() if aplicar else False
        return {"ok": True, "pulso": pulso_anterior, "lanzado": lanzado, "modo": "agenda"}

    # Modo --una-vez: ejecuta la pasada completa aquí (con cerrojo)
    ok, resultado = _con_cerrojo(lambda: _pasada_interna(ahora, config, seco))
    if not ok:
        return {"ok": False, "motivo": resultado}
    if isinstance(resultado, dict):
        return {"ok": True, **resultado}
    return {"ok": True, "resultado": resultado}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Director optimizador de MetaGenesis")
    ap.add_argument("orden", choices=["pasada"], nargs="?", default="pasada")
    ap.add_argument("--aplicar", action="store_true", help="Escribe perillas y encola tareas (sin esto es --seco)")
    ap.add_argument("--seco", action="store_true", help="Solo mide/diagnostica, no escribe ni encola")
    ap.add_argument("--una-vez", action="store_true", help="Ejecuta la pasada completa aquí (con cerrojo)")
    args = ap.parse_args(argv)

    if args.orden != "pasada":
        ap.print_help()
        return 1

    seco = args.seco or not args.aplicar
    r = pasada(aplicar=args.aplicar, seco=seco, una_vez=args.una_vez)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())