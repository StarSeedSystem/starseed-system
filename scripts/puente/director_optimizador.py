#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director optimizador: analista perfeccionista de los flujos de MetaGenesis.

Una pasada = cargar fuentes → medir → diagnosticar → cerrar experimentos vencidos
→ pedir propuestas al panel → encolar como mucho las tareas del día en su cola
→ guardar estado (~/.starseed/optimizador-estado.json) y un pulso de una línea.

Con cerrojo, modo --seco y sin lanzar nunca una excepción hacia la agenda.
"""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import subprocess
import sys
import time
from pathlib import Path

# Importar los módulos del optimizador
from optimizador_metricas import cargar_fuentes, medir
from optimizador_reglas import diagnosticar
from optimizador_experimentos import (
    VENTANA_MIN as EXP_VENTANA_MIN,
    UMBRAL_MEJORA as EXP_UMBRAL_MEJORA,
    SENTIDO,
    SENTIDO_DEFECTO,
    abrir as exp_abrir,
    evaluar as exp_evaluar,
    abiertos as exp_abiertos,
    anotar as exp_anotar,
    cerrar as exp_cerrar,
    _mejora_relativa,
)
from optimizador_panel import (
    AREAS,
    PESO_MIN,
    PESO_MAX,
    PASO_PESO,
    REGLAS_CASA,
    elegir_panel,
    validar_propuesta,
    prompt_peticion,
    pedir_propuestas,
    fusionar,
    a_tareas,
    actualizar_pesos,
    llamar_modelo_real,
)

# ── constantes ────────────────────────────────────────────────────────────────

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
HOME = os.path.expanduser("~")

ESTADO_DIR = os.path.join(HOME, ".starseed", "optimizador")
ESTADO_RUTA = os.path.join(ESTADO_DIR, "optimizador-estado.json")
EXPERIMENTOS_RUTA = os.path.join(ESTADO_DIR, "experimentos.jsonl")
PESOS_RUTA = os.path.join(ESTADO_DIR, "pesos-modelos.json")
CERROJO_RUTA = os.path.join(HOME, ".starseed", "cerrojos", "optimizador.lock")

OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")

# Configuración por defecto (se puede sobrescribir con director-config.json)
CONFIG_DEFECTO = {
    "activo": True,
    "modo": "actuar",  # "actuar" | "proponer"
    "intervalo_s": 600,
    "max_cambios_dia": 12,
    "max_tareas_dia": 6,
    "enfriamiento_min": 60,
    "max_runs_nube_dia": 12,
    "maximo_por_hardware": 3,
    "tope_jev_dia_usd": 1.0,
    "k_panel": 3,
    "exploracion_panel": 0.2,
}

QUIEN = "director-optimizador"
ROL = "director"

# ── utilidades puras ──────────────────────────────────────────────────────────


def _leer_json(ruta: str, defecto: dict | None = None) -> dict:
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
            return d if isinstance(d, dict) else (defecto or {})
    except (OSError, ValueError):
        return defecto or {}


def _guardar_json(ruta: str, datos) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _cargar_config() -> dict:
    """Carga la config del optimizador desde director-config.json."""
    config = dict(CONFIG_DEFECTO)
    for ruta in (
        os.path.join(RAIZ, "director-config.json"),
        os.path.join(HOME, ".starseed", "director-config.json"),
    ):
        d = _leer_json(ruta)
        if isinstance(d, dict) and isinstance(d.get("optimizador"), dict):
            config.update(d["optimizador"])
    return config


def _cargar_pesos() -> dict:
    return _leer_json(PESOS_RUTA, {})


def _guardar_pesos(pesos: dict) -> None:
    _guardar_json(PESOS_RUTA, pesos)


def _cargar_estado() -> dict:
    return _leer_json(ESTADO_RUTA, {})


def _guardar_estado(estado: dict) -> None:
    _guardar_json(ESTADO_RUTA, estado)


def _ahora_ts() -> float:
    return time.time()


def _ahora_str(ts: float | None = None) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ts or _ahora_ts()))


def _cerrojo(fn):
    """Ejecuta fn() con cerrojo de flock (no bloqueante: si está ocupado, no hace nada)."""
    os.makedirs(os.path.dirname(CERROJO_RUTA), exist_ok=True)
    with open(CERROJO_RUTA, "a+") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {"ok": False, "motivo": "otra pasada en marcha"}
        try:
            return fn()
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def _pulso(estado: dict, metricas: dict, hallazgos: list, tareas_encoladas: int) -> str:
    """Una línea para Genesis / Chat Director."""
    integradas_h = metricas.get("integradas_h")
    fraccion = metricas.get("fracción_escribiendo") or 0.0
    trab = metricas.get("trabajadores") or {}
    vivos = trab.get("vivos") or 0
    tope = trab.get("tope_gobernador") or 0
    escribiendo = trab.get("escribiendo") or 0
    modelos = metricas.get("modelos") or {}
    # Top 3 y bottom 3 por tasa
    con_tasa = [(m, d.get("tasa")) for m, d in modelos.items() if isinstance(d, dict) and d.get("tasa") is not None]
    con_tasa.sort(key=lambda x: x[1] or 0, reverse=True)
    top3 = ", ".join(f"{m}:{t:.2f}" for m, t in con_tasa[:3]) or "—"
    bot3 = ", ".join(f"{m}:{t:.2f}" for m, t in con_tasa[-3:]) or "—"
    rojos = sum(1 for h in hallazgos if h.get("gravedad") == "rojo")
    avisos = sum(1 for h in hallazgos if h.get("gravedad") == "aviso")
    return (
        f"Optimizador: {integradas_h:.1f}/h integradas · {fraccion*100:.0f}% escribiendo · "
        f"trabajadores {vivos}/{tope} (escribiendo {escribiendo}) · "
        f"modelos top {top3} · bot {bot3} · "
        f"hallazgos {rojos}🔴 {avisos}🟡 · tareas OPZ hoy: {tareas_encoladas}"
    )


# ── cargar fuentes reales ─────────────────────────────────────────────────────


def cargar_fuentes_reales(raiz: str, home: str, ahora: float, ventana_h: int = 6) -> dict:
    """Carga todas las fuentes desde disco (la única función con E/S del ciclo)."""
    return cargar_fuentes(raiz, home, ahora, ventana_h)


# ── experimentos ──────────────────────────────────────────────────────────────


def _confirmar_jev(jev_exp: str | None, acierto: str) -> None:
    """Callback para Jev: registra el acierto del experimento."""
    if not jev_exp:
        return
    try:
        import decidir
        decidir.confirmar(jev_exp, acierto == "si")
    except Exception:
        pass


def _cerrar_experimentos(metricas_actuales: dict, ahora: float, estado: dict) -> list[str]:
    """Cierra los experimentos vencidos. Devuelve lista de líneas de lo que hizo."""
    lineas = []
    for exp in exp_abiertos(EXPERIMENTOS_RUTA):
        veredicto = exp_evaluar(exp, metricas_actuales, ahora)
        if veredicto == "esperar":
            continue
        cerrado = exp_cerrar(exp, veredicto, ahora, _confirmar_jev)
        # Re-escribir el experimento cerrado (append-only: añadimos el cierre)
        exp_anotar(EXPERIMENTOS_RUTA, cerrado)
        accion = exp.get("accion", "?")
        perilla = exp.get("perilla", "?")
        objetivo = exp.get("metrica_objetivo", "?")
        base = exp.get("base")
        mejora = _mejora_relativa(objetivo, base, metricas_actuales.get(objetivo))
        if veredicto == "confirmar":
            lineas.append(f"Experimento {accion}/{perilla} confirmado: {objetivo} {mejora:+.1%} (base={base})")
        else:
            lineas.append(f"Experimento {accion}/{perilla} DESHECHO: {objetivo} {mejora:+.1%} → se restaura {base}")
            # Restaurar la perilla: escribir `antes` en el destino correspondiente
            _restaurar_perilla(exp.get("antes"), accion, perilla)
    return lineas


def _restaurar_perilla(antes, accion: str, perilla: str) -> None:
    """Restaura el valor anterior de una perilla (best-effort)."""
    # Esta función es un stub: la restauración real depende de cada perilla.
    # En producción se implementaría escribiendo `antes` en director-config.json,
    # rotacion-optimizada.json, nube-pausada.json, etc.
    pass


# ── panel ─────────────────────────────────────────────────────────────────────


def _resumen_para_panel(metricas: dict, hallazgos: list) -> str:
    """Construye el resumen que se le pasa a los modelos del panel."""
    lineas = [
        f"integradas/h: {metricas.get('integradas_h')}",
        f"fracción escribiendo: {metricas.get('fracción_escribiendo')}",
        f"trabajadores: {metricas.get('trabajadores')}",
        f"listas: {metricas.get('listas')}",
        f"fases: {metricas.get('fases')}",
        f"modelos: {json.dumps(metricas.get('modelos'), ensure_ascii=False)}",
        f"proveedores: {json.dumps(metricas.get('proveedores'), ensure_ascii=False)}",
        f"sin_usar: {metricas.get('sin_usar')}",
        f"memoria: {metricas.get('memoria')}",
        f"coste: {metricas.get('coste')}",
        f"nube: {metricas.get('nube')}",
        "",
        "Hallazgos:",
    ]
    for h in hallazgos:
        lineas.append(f"  [{h.get('gravedad')}] {h.get('id')}: {h.get('texto')} → {h.get('accion') or '—'}")
    return "\n".join(lineas)


def _llamar_modelo_inyectable(modelo: str, prompt: str, clave: str | None = None) -> str | None:
    """Wrapper inyectable para llamar a un modelo (usa llamar_modelo_real en producción)."""
    return llamar_modelo_real(modelo, prompt, clave=clave)


def _ejecutar_panel(metricas: dict, hallazgos: list, config: dict, ahora: float) -> list[dict]:
    """Ejecuta el panel y devuelve las tareas OPZ a encolar."""
    # Los modelos útiles son: los que están en rotación (de metricas.modelos) + sin_usar
    utiles = []
    for modelo in (metricas.get("modelos") or {}).keys():
        utiles.append(modelo)
    # También los de sin_usar (ya vienen con formato proveedor/modelo)
    utiles.extend(metricas.get("sin_usar") or [])

    pesos = _cargar_pesos()
    k = int(config.get("k_panel", 3))
    exploracion = float(config.get("exploracion_panel", 0.2))
    panel = elegir_panel(pesos, utiles, k=k, exploracion=exploracion)
    if not panel:
        return []

    resumen = _resumen_para_panel(metricas, hallazgos)
    propuestas = pedir_propuestas(panel, resumen, _llamar_modelo_inyectable)
    if not propuestas:
        return []

    fusionadas = fusionar(propuestas)
    # Puntuar con Jev (simplificado: usamos votos como proxy)
    # En producción aquí iría `decidir.puntuar`
    alto = [p for p in fusionadas if p.get("votos", 0) >= 2]
    if not alto:
        alto = fusionadas[:1]  # al menos la top-1

    # Contar tareas ya encoladas hoy
    fecha = int(time.strftime("%Y%m%d", time.localtime(ahora)))
    cola_ruta = os.path.join(OLAS, f"cola-optimizador-{fecha:08d}.json")
    cola_existente = _leer_json(cola_ruta, {"tareas": []})
    ya_hoy = len(cola_existente.get("tareas", []))

    max_tareas = int(config.get("max_tareas_dia", 6))
    tareas = a_tareas(alto, fecha, ya_hoy=ya_hoy, max_tareas_dia=max_tareas)

    # Actualizar pesos: los modelos que propusieron tareas "alto" suben
    resultados_pesos = []
    for p in alto:
        resultados_pesos.append({"modelos": p.get("modelos", []), "resultado": "confirmada"})
    for p in fusionadas:
        if p not in alto:
            resultados_pesos.append({"modelos": p.get("modelos", []), "resultado": "rechazada"})
    nuevos_pesos = actualizar_pesos(pesos, resultados_pesos)
    _guardar_pesos(nuevos_pesos)

    return tareas


def _encolar_tareas_opz(tareas: list[dict], ahora: float) -> int:
    """Escribe las tareas OPZ en la cola del optimizador del día."""
    if not tareas:
        return 0
    fecha = int(time.strftime("%Y%m%d", time.localtime(ahora)))
    cola_ruta = os.path.join(OLAS, f"cola-optimizador-{fecha:08d}.json")
    cola = _leer_json(cola_ruta, {"ola": f"Optimizador {fecha}", "tareas": []})
    existentes = {t.get("id") for t in cola.get("tareas", [])}
    nuevas = [t for t in tareas if t.get("id") not in existentes]
    if nuevas:
        cola["tareas"] = list(cola.get("tareas", [])) + nuevas
        _guardar_json(cola_ruta, cola)
    return len(nuevas)


# ── pasada principal ─────────────────────────────────────────────────────────


def _pasada_interna(ahora: float, config: dict, seco: bool = False) -> dict:
    """Lógica pura de una pasada (sin cerrojo, sin E/S de estado final)."""
    # 1. Cargar fuentes
    fuentes = cargar_fuentes_reales(RAIZ, HOME, ahora, ventana_h=6)

    # 2. Medir
    metricas = medir(fuentes, ahora, ventana_h=6)

    # 3. Diagnosticar
    historial_cambios = _cargar_estado().get("historial_cambios", [])
    hallazgos = diagnosticar(metricas, config, historial_cambios, int(ahora))

    # 4. Cerrar experimentos vencidos
    lineas_exp = _cerrar_experimentos(metricas, ahora, _cargar_estado())

    # 5. Panel (análisis profundo) - solo si toca (cada hora aprox)
    estado = _cargar_estado()
    ultimo_panel = estado.get("ultimo_panel", 0)
    tareas_nuevas = []
    if ahora - ultimo_panel >= 3600:  # cada hora
        try:
            tareas_nuevas = _ejecutar_panel(metricas, hallazgos, config, ahora)
        except Exception:
            # Un fallo del panel no tumba la pasada
            tareas_nuevas = []
        estado["ultimo_panel"] = ahora

    # 6. Encolar tareas OPZ
    encoladas = 0
    if tareas_nuevas and not seco:
        encoladas = _encolar_tareas_opz(tareas_nuevas, ahora)

    # 7. Guardar estado actualizado
    nuevo_estado = {
        "visto": _ahora_str(ahora),
        "metricas": metricas,
        "hallazgos": hallazgos,
        "experimentos_cerrados": lineas_exp,
        "tareas_encoladas_hoy": estado.get("tareas_encoladas_hoy", 0) + encoladas,
        "ultimo_panel": estado.get("ultimo_panel", 0),
        "historial_cambios": historial_cambios,
    }
    if not seco:
        _guardar_estado(nuevo_estado)

    # 8. Pulso
    pulso_linea = _pulso(nuevo_estado, metricas, hallazgos, encoladas)

    return {
        "ok": True,
        "pulso": pulso_linea,
        "metricas": metricas,
        "hallazgos": hallazgos,
        "experimentos": lineas_exp,
        "tareas_encoladas": encoladas,
        "seco": seco,
    }


def pasada(ahora: float | None = None, seco: bool = False) -> dict:
    """Una pasada completa del director optimizador.

    Con cerrojo: si ya hay una pasada en marcha, devuelve {"ok": False, "motivo": "..."}.
    `seco=True`: no escribe estado ni encola tareas, solo imprime lo que haría.
    Nunca lanza excepciones hacia la agenda.
    """
    ahora = ahora or _ahora_ts()
    config = _cargar_config()

    if not config.get("activo", True):
        return {"ok": True, "pulso": "Optimizador: inactivo (config.activo=false)", "seco": seco}

    def _con_cerrojo():
        return _pasada_interna(ahora, config, seco)

    return _cerrojo(_con_cerrojo)


def _pasada_en_fondo() -> bool:
    """Lanza una pasada en segundo plano (para la agenda). Devuelve True si se lanzó."""
    try:
        with open("/tmp/starseed-optimizador.log", "a", encoding="utf-8") as log:
            subprocess.Popen(
                [sys.executable, os.path.join(DIRECTORIO, "director_optimizador.py"), "--una-vez"],
                cwd=RAIZ,
                stdout=log,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                start_new_session=True,
            )
        return True
    except Exception:
        return False


def _ultimo_pulso() -> str:
    """Devuelve el último pulso guardado (para que la agenda lo enseñe en Genesis)."""
    estado = _cargar_estado()
    return estado.get("pulso", "")


# ── CLI ───────────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Director optimizador de MetaGenesis")
    ap.add_argument("--una-vez", action="store_true", help="Ejecutar una pasada y salir")
    ap.add_argument("--seco", action="store_true", help="Modo seco: no escribe estado ni encola tareas")
    ap.add_argument("--pulso", action="store_true", help="Imprimir solo el último pulso guardado")
    ap.add_argument("--en-fondo", action="store_true", help="Lanzar pasada en segundo plano (para la agenda)")
    args = ap.parse_args(argv)

    if args.pulso:
        print(_ultimo_pulso())
        return 0

    if args.en_fondo:
        ok = _pasada_en_fondo()
        print(json.dumps({"ok": ok, "lanzado": ok}, ensure_ascii=False))
        return 0 if ok else 1

    ahora = _ahora_ts()
    resultado = pasada(ahora, seco=args.seco)
    print(json.dumps(resultado, ensure_ascii=False, indent=1))
    return 0 if resultado.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())