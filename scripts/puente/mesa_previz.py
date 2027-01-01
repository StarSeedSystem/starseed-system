#!/usr/bin/env python3
"""Mesa de previsualización multiagente (EQC1205): dirección de fotografía → TD de Blender → verificación visual.

Rehace paneles de bocetos v2 con el equipo Claude de MetaGenesis, en una copia de trabajo (nunca en el repo ni en las
carpetas del proyecto) y los deja EN REVISIÓN con el veredicto de la verificadora. La entrega a carpetas sigue siendo
`taller_produccion.py --entregar <director>` tras el visto bueno de la dirección principal.

Uso: mesa_previz.py <carpeta_etapa_04> --paneles P07,P05 [--iter 2] [--notas notas.json]
  carpeta_etapa_04 = ~/.starseed/produccion/taller/PAZ1202/03/04
"""
from __future__ import annotations

import glob
import json
import os
import shutil
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import equipo_claude as Q  # noqa: E402
import arsenal_audiovisual as ARS  # noqa: E402

CACHE = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")


def _llamar_con_relevo_para_verificacion(agente, pedido, **kw):
    """Verificación visual: solo Claude abre las imágenes de la carpeta. Si no puede, el panel queda en revisión."""
    return Q.llamar_con_relevo(agente, pedido, solo_claude=True, **kw)


def log(d, texto):
    with open(os.path.join(d, "mesa.log"), "a", encoding="utf-8") as f:
        f.write("%s %s\n" % (time.strftime("%m-%d %H:%M:%S"), texto))


def disponibles():
    out = {}
    for tipo in ("hdris", "models", "textures"):
        out[tipo] = sorted(os.path.basename(p) for p in glob.glob(os.path.join(CACHE, tipo, "*")))
    return out


def pedido_direccion(spec, veredicto, nota_direccion):
    return ("Eres la dirección de fotografía de este panel de previz (proyecto #03 «Una solución para la paz :)», etapa 04). "
            "Escribe el BRIEF DE CORRECCIÓN para el TD de Blender.\n\nFICHA DEL PANEL:\n%s\n\nVEREDICTO DE LA VERIFICACIÓN VISUAL "
            "DE LA VERSIÓN ANTERIOR:\n%s\n\nNOTA DE LA DIRECCIÓN PRINCIPAL:\n%s\n\nRECURSOS REALES DISPONIBLES EN CACHÉ (Poly Haven, "
            "CC0; no hay red, solo estos): %s\n\n%s\n\nEVITA LO GENÉRICO; la verificación rechaza con dos de estas señales:\n%s\n\nResponde SOLO con JSON: {\"intencion\": \"qué cuenta el plano y qué debe sentir el "
            "público\", \"lugar\": \"dónde ocurre, coherente\", \"luz\": {\"hdri\": \"slug de la lista\", \"kelvin\": n, "
            "\"descripcion\": \"dirección del sol o de la fuente, sombras, contraste\"}, \"composicion\": [\"primer término\", "
            "\"término medio\", \"fondo\", \"punto de interés\"], \"cambios\": [\"cambio concreto y ejecutable en Blender\", ..], "
            "\"prohibido\": [..], \"criterios_aceptacion\": [\"comprobable mirando el fotograma\", ..]}"
            % (json.dumps(spec, ensure_ascii=False), json.dumps(veredicto or {}, ensure_ascii=False)[:1800], nota_direccion or "—",
               json.dumps(disponibles(), ensure_ascii=False), ARS.texto_para_etapa("04"),
               "\n".join("- " + s for s in Q.SENALES_GENERICO)))


def pedido_td(panel, trabajo, brief, correcciones):
    # EQC1205b: siempre por el guardián (borrador: solo el fotograma clave 16:9; un Blender a la vez en la máquina)
    orden = "%s %s/motor.py %s/specs/%s.json %s/salida/%s" % (Q.RENDER, trabajo, trabajo, panel, trabajo, panel)
    return ("Eres el TD de previz. Rehaz el panel %s en Blender 5.2 según este BRIEF de la dirección de fotografía:\n%s\n\n%s"
            "CÓMO TRABAJAS (carpeta actual = tu copia de trabajo, solo puedes escribir aquí):\n"
            "1. Lee specs/%s.json y, en motor.py, la función que construye esta escena (busca DISPATCH_ESCENAS) y las ayudas que usa "
            "(configurar_mundo_hdri, importar_modelo_polyhaven, aplicar_textura_pbr, construir_maniqui, crear_material_principled).\n"
            "2. El render es SIEMPRE en borrador y por el guardián: solo el fotograma clave 16:9 de specs/%s.json. Nunca llames a "
            "Blender directamente ni lances dos renders a la vez; si el guardián responde «ocupado» o «memoria», espera y reintenta.\n"
            "3. Edita SOLO la función de esta escena y su spec (no rompas las demás escenas). Usa objetos, HDRI y texturas reales de la "
            "caché; materiales con Transmission para cristal; siluetas sin rostro; NINGÚN texto ni nombre en la geometría.\n"
            "4. Renderiza con ESTA orden exacta, sin cd, tuberías ni redirecciones:\n   %s\n"
            "5. Abre con Read el PNG generado en salida/%s/ y míralo: compáralo con cada criterio de aceptación del brief. Si no cumple, "
            "corrige y vuelve a renderizar (máximo 4 renders en total; escena ligera: sin volumetría densa).\n"
            "6. Al terminar NO hagas render completo (lo hará la dirección cuando el panel esté aprobado). Responde SOLO con JSON: {\"panel\": \"%s\", "
            "\"fotograma\": \"ruta relativa del PNG clave 16:9\", \"cambios\": [..], \"cumple\": [..], \"dudas\": [..]}."
            % (panel, json.dumps(brief, ensure_ascii=False),
               ("LA VERIFICACIÓN RECHAZÓ TU VERSIÓN ANTERIOR. Corrige exactamente esto:\n- " + "\n- ".join(correcciones) + "\n\n")
               if correcciones else "", panel, panel, orden, panel, panel))


def fotograma(trabajo, panel, declarado=None, desde=None):
    """El PNG clave del panel. Con `desde`, solo vale uno escrito después: un render de otra vuelta no se da por nuevo."""
    raiz = os.path.realpath(trabajo) + os.sep
    cands = [os.path.join(trabajo, declarado)] if declarado else []
    cands = [c for c in cands if os.path.realpath(c).startswith(raiz)]
    cands += sorted(glob.glob(os.path.join(trabajo, "salida", panel, "**", "*16x9*key*.png"), recursive=True))
    cands += sorted(glob.glob(os.path.join(trabajo, "salida", panel, "**", "*.png"), recursive=True), key=os.path.getmtime, reverse=True)
    # 2 s de margen: hay discos que redondean la hora de escritura
    return next((c for c in cands if os.path.isfile(c) and (desde is None or os.path.getmtime(c) >= desde - 2)), None)


def mesa(etapa_dir, paneles, iteraciones=2, notas=None, llamar=Q.llamar_con_relevo, verificar=Q.verificar_visual, motor_repo=None):
    trabajo = os.path.join(etapa_dir, "v23")
    for sub in ("specs", "salida", "briefs"):
        os.makedirs(os.path.join(trabajo, sub), exist_ok=True)
    motor = os.path.join(trabajo, "motor.py")
    if not os.path.exists(motor):
        shutil.copy(motor_repo or os.path.join(AQUI, "bocetos_v2_motor.py"), motor)
    previos = {}
    try:
        v = json.load(open(os.path.join(os.path.dirname(etapa_dir), "verificacion-directores", "04-v2.2-claude.json")))
        previos = {p["archivo"][:3]: p for p in v.get("piezas", [])}
    except Exception:
        pass
    estado_ruta = os.path.join(trabajo, "estado.json")
    try:
        estado = json.load(open(estado_ruta))
    except Exception:
        estado = {"fase": "en_curso", "paneles": {}}
    for panel in paneles:
        spec_origen = os.path.join(etapa_dir, "material", "escenas-3d", "%s_render_spec.json" % panel)
        spec_trabajo = os.path.join(trabajo, "specs", "%s.json" % panel)
        if not os.path.exists(spec_trabajo):
            shutil.copy(spec_origen, spec_trabajo)
        spec = json.load(open(spec_trabajo))
        log(trabajo, "%s · dirección de fotografía" % panel)
        d = llamar("direccion-fotografia-arte", pedido_direccion(spec, previos.get(panel), (notas or {}).get(panel)),
                   con_herramientas=False, timeout=600)
        brief = d.get("json") if isinstance(d.get("json"), dict) else None
        if not brief:
            estado["paneles"][panel] = {"aprobado": False, "error": "sin brief: %s" % (d.get("error") or "respuesta sin JSON")}
            log(trabajo, "%s · sin brief (%s)" % (panel, d.get("error")))
            json.dump(estado, open(estado_ruta, "w"), ensure_ascii=False, indent=1)
            if d.get("presupuesto"):
                break
            continue
        json.dump(brief, open(os.path.join(trabajo, "briefs", "%s.json" % panel), "w"), ensure_ascii=False, indent=1)
        correcciones, ficha = [], {"aprobado": False, "iteraciones": 0}
        for i in range(1, iteraciones + 1):
            log(trabajo, "%s · TD de Blender (vuelta %d)" % (panel, i))
            inicio = time.time()
            td = llamar("previz-blender", pedido_td(panel, trabajo, brief, correcciones), cwd=trabajo, timeout=1500,
                        solo_claude=True)
            ficha.update(iteraciones=i, td_segundos=td.get("segundos"), td_error=td.get("error"))
            png = fotograma(trabajo, panel, (td.get("json") or {}).get("fotograma") if isinstance(td.get("json"), dict) else None, inicio)
            if not png:
                ficha["aprobado"] = False
                ficha["error"] = "el TD no dejó fotograma (%s)" % (td.get("error") or "sin PNG")
                log(trabajo, "%s · %s" % (panel, ficha["error"]))
                break
            criterios = "; ".join(brief.get("criterios_aceptacion") or []) or spec.get("criterio")
            log(trabajo, "%s · verificación visual (%s)" % (panel, os.path.relpath(png, trabajo)))
            kwargs_ver = {}
            if verificar is Q.verificar_visual:
                kwargs_ver["llamar_fn"] = _llamar_con_relevo_para_verificacion
                # continuidad: el último panel aprobado antes de este, si lo hay
                previo = [p for p in sorted(estado["paneles"]) if p < panel and estado["paneles"][p].get("aprobado")
                          and estado["paneles"][p].get("fotograma")]
                kwargs_ver["referencias"] = [os.path.join(trabajo, estado["paneles"][previo[-1]]["fotograma"])] if previo else []
            ver = verificar(os.path.dirname(png), [{"archivo": os.path.basename(png), "titulo": spec.get("titulo"),
                                                     "criterios": "fase %s · %s. %s" % (spec.get("fase"), brief.get("intencion"), criterios)}],
                            contexto="Proyecto #03 · 04 Bocetos v2.3 · panel %s rehecho (vuelta %d)." % (panel, i),
                            **kwargs_ver)
            pieza = Q.veredicto_firme(next((p for p in ver.get("piezas") or []
                                            if os.path.basename(str(p.get("archivo") or "")) == os.path.basename(png)), {}))
            ficha.update(fotograma=os.path.relpath(png, trabajo), aprobado=bool(ver.get("ok")) and pieza["aprobado"], nota=pieza.get("nota"),
                         se_ve=pieza.get("se_ve"), motivos=pieza.get("motivos"), verificado_por=ver.get("verificado_por"),
                         error=ver.get("error"))
            log(trabajo, "%s · veredicto: %s (nota %s)" % (panel, "APROBADO" if ficha["aprobado"] else "rechazado", pieza.get("nota")))
            if ficha["aprobado"] or not ver.get("ok"):
                break
            correcciones = list(pieza.get("correcciones") or pieza.get("motivos") or [])
        estado["paneles"][panel] = ficha
        json.dump(estado, open(estado_ruta, "w"), ensure_ascii=False, indent=1)
    estado.update(fase="en_revision", t=time.strftime("%Y-%m-%d %H:%M"),
                  nota="Mesa de previz del equipo Claude: pendiente del visto bueno de la dirección principal y de Maggasukha; "
                       "nada entregado a carpetas.")
    json.dump(estado, open(estado_ruta, "w"), ensure_ascii=False, indent=1)
    log(trabajo, "mesa terminada: %s" % json.dumps({k: v.get("aprobado") for k, v in estado["paneles"].items()}))
    return estado


def main(argv):
    etapa = os.path.expanduser(argv[0])
    paneles = argv[argv.index("--paneles") + 1].split(",")
    it = int(argv[argv.index("--iter") + 1]) if "--iter" in argv else 2
    notas = json.load(open(argv[argv.index("--notas") + 1])) if "--notas" in argv else None
    estado = mesa(etapa, paneles, it, notas)
    print(json.dumps(estado, ensure_ascii=False, indent=1))
    fichas = list((estado.get("paneles") or {}).values())
    # LIM1206: sin un solo veredicto no hubo mesa. Código 75 si fue por el límite del plan de Claude, 3 por otra causa.
    if fichas and not any(f.get("nota") is not None or f.get("aprobado") for f in fichas):
        textos = " ".join(str(f.get("error") or "") + str(f.get("td_error") or "") for f in fichas).lower()
        return 75 if ("limit" in textos or "descansa" in textos) else 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
