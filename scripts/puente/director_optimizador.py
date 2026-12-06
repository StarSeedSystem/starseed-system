#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director optimizador de MetaGenesis (EFI1205A).

Director que optimiza progresivamente la eficiencia, capacidades y contextos
de los flujos de trabajo de MetaGenesis. Una pasada = cargar fuentes → medir → diagnosticar →
cerrar experimentos vencidos → pedir propuestas al panel → encolar tareas → guardar estado.

Uso:
    python3 scripts/puente/director_optimizador.py --una-vez    # Un solo ciclo
    python3 scripts/puente/director_optimizador.py --seco        # Sin escribir perillas
    python3 scripts/puente/director_optimizador.py --seco --una-vez  # Sólo informe (sin efectos)

El tipo "optimizador" en la agenda de directores lanza una pasada en segundo plano
(como `_vigia_resultados_en_fondo`) con su propio cerrojo.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
DOTSEED = os.path.expanduser("~/.starseed")
MANDO = os.path.join(RAIZ, "starseed_memory_root", "mando")
ESTADO = os.path.expanduser("~/.starseed/optimizador-estado.json")
COLA_DIARIA = lambda: os.path.join(OLAS, f"cola-optimizador-{int(time.time()//86400)}.json")

try:
    import optimizador_metricas as OM
    import optimizador_reglas as OR
    import optimizador_panel as OP
    import optimizador_experimentos as OE
except ImportError:
    OM = OR = OP = OE = None

CERROJO = os.path.join(DOTSEED, "cerrojos", "optimizador.lock")


def _leer_json(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _escribir_json(ruta, datos):
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = ruta + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ruta)
    except OSError:
        pass


def _epoch(valor):
    if isinstance(valor, (int, float)):
        return float(valor)
    return time.mktime(time.strptime(str(valor)[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S"))


def cargar_config():
    cfg = _leer_json(os.path.join(DOTSEED, "optimizador-config.json"))
    if not cfg:
        cfg = {"intervalo_s": 600, "max_cambios_dia": 12, "max_tareas_dia": 6,
               "enfriamiento_min": 60, "max_runs_nube_dia": 12, "modo": "actuar"}
    cfg.setdefault("intervalo_s", 600)
    cfg.setdefault("max_cambios_dia", 12)
    cfg.setdefault("max_tareas_dia", 6)
    cfg.setdefault("enfriamiento_min", 60)
    cfg.setdefault("max_runs_nube_dia", 12)
    cfg.setdefault("modo", "actuar")
    return cfg


def cargar_historial_experimentos():
    ruta = os.path.join(DOTSEED, "optimizador", "experimentos.jsonl")
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if linea:
                    try:
                        yield json.loads(linea)
                    except json.JSONDecodeError:
                        continue
    except OSError:
        return


def cargar_pesos_modelos():
    ruta = os.path.join(DOTSEED, "optimizador", "pesos-modelos.json")
    return _leer_json(ruta) or {}


def guardar_pesos_modelos(pesos):
    ruta = os.path.join(DOTSEED, "optimizador", "pesos-modelos.json")
    _escribir_json(ruta, pesos)


def cerrar_experimentos_vencidos(m_actual, ahora, historial, abiertos):
    cerrados = []
    for exp in abiertos:
        if OE is None:
            return cerrados
        veredicto = OE.evaluar(exp, m_actual, ahora)
        if veredicto in ("confirmar", "deshacer"):
            cerrado = OE.cerrar(exp, veredicto, ahora, confirmar_jev=None)
            cerrados.append(cerrado)
    return cerrados


def pedir_propuestas_panel(resumen, pesos_modelos, llamar_fn=None):
    if OP is None:
        return []
    utiles = list(pesos_modelos.keys())
    if not utiles:
        return []
    modelos_seleccionados = OP.elegir_panel(pesos_modelos, utiles, k=3, exploracion=0.2)
    propuestas = OP.pedir_propuestas(modelos_seleccionados, resumen, llamar_fn)
    return propuestas


def encolar_tareas_propuestas(propuestas, max_tareas_dia, ya_hoy=0, fecha=None):
    if OP is None:
        return []
    fecha = fecha or time.strftime("%Y%m%d")
    propuestas_alto = [p for p in propuestas if p.get("votos", 1) >= 2]
    return OP.a_tareas(propuestas_alto, fecha, ya_hoy=ya_hoy, max_tareas_dia=max_tareas_dia)


def actualizar_pesos(pesos, resultados):
    if OP is None:
        return pesos
    return OP.actualizar_pesos(pesos, resultados)


def publicar_informe(m, hallazgos, cambios, avisos):
    import director_chat as DC
    texto = []
    texto.append(f"Director optimizador · integradas: {m.get('integradas_h', 0):.1f}/h · "
                f"fracción escribiendo: {m.get('fracción_escribiendo', 0):.1%} · "
                f"trabajadores: {m.get('trabajadores', {}).get('vivos', 0)} vivos de {m.get('trabajadores', {}).get('tope_gobernador', 0)}")
    modelos = m.get("modelos", {}) or {}
    top3_entrantes = sorted(modelos.items(), key=lambda x: x[1].get("tasa", 0), reverse=True)[:3]
    top3_salientes = sorted(modelos.items(), key=lambda x: x[1].get("tasa", 1), reverse=False)[:3]
    texto.append(f"Mejores modelos: {', '.join(f'{m}({t:.1%})' for m, d in top3_entrantes if d.get('tasa'))}")
    texto.append(f"Peores modelos: {', '.join(m for m, d in top3_salientes if d.get('tasa', 1) < 0.2)}")
    if cambios:
        texto.append(f"Cambios aplicados: {', '.join(cambios) if cambios else 'ninguno'}")
    if avisos:
        texto.append(f"Avisos: {', '.join(avisos)}")
    DC.publicar(" ".join(texto), de="director-optimizador", rol="director", tipo="informe",
                 canal="mando")


def pasada(seco=False, ahora=None):
    if OM is None or OR is None:
        return {"error": "módulos no disponibles"}
    ahora = ahora or time.time()
    config = cargar_config()
    historial = list(cargar_historial_experimentos())
    abiertos = OE.abiertos() if OE else []
    fuentes = OM.cargar_fuentes(RAIZ, os.path.expanduser("~"), ahora)
    m_actual = OM.medir(fuentes, ahora, ventana_h=6)
    hallazgos = OR.diagnosticar(m_actual, config, historial, int(ahora))
    cerrados = []
    cambios = []
    avisos = []
    if not seco:
        cerrados = cerrar_experimentos_vencidos(m_actual, ahora, historial, abiertos)
        for c in cerrados:
            if c.get("estado") == "confirmado":
                cambios.append(f"experimento {c['id']} confirmado")
            elif c.get("estado") == "deshecho":
                avisos.append(f"experimento {c['id']} deshecho")
    pesos = cargar_pesos_modelos()
    propuestas = pedir_propuestas_panel(m_actual, pesos)
    tareas_coladas = []
    if not seco and propuestas:
        ya_hoy = sum(1 for e in cerrados if e.get("estado") == "confirmado")
        max_t = config.get("max_tareas_dia", 6) - ya_hoy
        if max_t > 0:
            tareas = encolar_tareas_propuestas(propuestas, max_t, ya_hoy)
            for t in tareas:
                cola_path = OLAS + "/cola-" + t.get("ola", "hoy").replace(" ", "-") + ".json"
                try:
                    with open(cola_path, "r+", encoding="utf-8") as f:
                        datos = json.load(f)
                        if "tareas" not in datos:
                            datos["tareas"] = []
                        datos["tareas"].append(t)
                        f.seek(0)
                        json.dump(datos, f, ensure_ascii=False, indent=1)
                except (OSError, ValueError):
                    import glob
                    for cp in glob.glob(OLAS + "/cola-*.json"):
                        try:
                            with open(cp, "r+", encoding="utf-8") as f:
                                datos = json.load(f)
                                datos.setdefault("tareas", [])
                                datos["tareas"].append(t)
                                f.seek(0)
                                json.dump(datos, f, ensure_ascii=False, indent=1)
                                break
                        except (OSError, ValueError):
                            continue
                    tareas_coladas.append(t["id"])
    if not seco:
        pesos = actualizar_pesos(pesos, [{"modelos": [p["modelos"][-1]], "resultado": "integrada"}
                                         for p in propuestas if p.get("modelos")])
        guardar_pesos_modelos(pesos)
        est = _leer_json(ESTADO) or {"cambios": []}
        est["cambios"] = est.get("cambios", []) + cambios
        est["tareas_coladas"] = est.get("tareas_coladas", []) + tareas_coladas
        est["t"] = ahora
        _escribir_json(ESTADO, est)
    pulso = "director-optimizador · integradas: %.1f/h · vivos: %d de %d · %s" % (
        m_actual.get("integradas_h", 0),
        m_actual.get("trabajadores", {}).get("vivos", 0),
        m_actual.get("trabajadores", {}).get("tope_gobernador", 0),
        "hallazgos: " + len(hallazgos) if hallazgos else "todo bien"
    )
    if not seco:
        publicar_informe(m_actual, hallazgos, cambios, avisos)
    return {"pulso": pulso, "hallazgos": len(hallazgos), "cambios": cambios, "tareas_coladas": tareas_coladas}


def _avisar(texto):
    import director_chat as DC
    try:
        DC.publicar(texto, de="director-optimizador", rol="director", tipo="aviso", canal="mando")
    except Exception:
        pass


def lanzar_en_fondo():
    cmd = [sys.executable, os.path.join(DIRECTORIO, "director_optimizador.py"), "--una-vez"]
    try:
        subprocess.Popen(cmd, cwd=RAIZ, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                        stdin=subprocess.DEVNULL, start_new_session=True)
        return True
    except Exception:
        return False


def main(argv=None):
    import argparse
    argv = argv or sys.argv[1:]
    ap = argparse.ArgumentParser(description="Director optimizador de MetaGenesis")
    ap.add_argument("--una-vez", action="store_true", help="Un solo ciclo y termina")
    ap.add_argument("--seco", action="store_true", help="Solo informe, sin efectos")
    ap.add_argument("--fondo", action="store_true", help="Lanzar en segundo plano")
    args = ap.parse_args(argv)
    if args.fondo:
        if lanzar_en_fondo():
            print("director-optimizador: pasada lanzada en segundo plano")
            return 0
        print("director-optimizador: no se pudo lanzar en segundo plano")
        return 1
    r = pasada(seco=args.seco)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())