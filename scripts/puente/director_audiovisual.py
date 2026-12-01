#!/usr/bin/env python3
"""director_audiovisual · la DIRECCIÓN AUDIOVISUAL de MetaGenesis atiende el chat de diseño con talleres multiagente (DAV1201A).

Contrato: `architecture/direccion-audiovisual-1201.md`. Maggasukha (01-12): «el canal de diseño debe responder con los
directores y procesos multiagénticos completos de MetaGenesis… NotebookLM es útil como herramienta para que los agentes
lo usen… si esta Mac está encendida se usa con el A1, la Maggabox y las demás capacidades».

Cómo trabaja (una pasada cada 5 min, launchd `com.starseed.director-av` en la Mac):
  1. Lee el BUZÓN del A1 (`~/.starseed/produccion/buzon-director.jsonl`, lo escribe el bot con `canal_direccion`) y
     convierte cada pedido nuevo en un PLAN: casos × etapas pedidas (sin casos, un taller propio del pedido). Lo que ya
     cubre un plan activo no se duplica.
  2. Cada etapa es un TALLER de agentes especializados del enjambre (tareas `analisis`, `modo: libre`, `rol: diseno`,
     `capacidad: alta`):
       INV  investigador · con NotebookLM como HERRAMIENTA (el director le pregunta y pasa la respuesta)
       VAR  el especialista de la etapa (productor, guionista, storyboarder, jefe de producción 3D…) · 3 versiones
       CRI  crítico de dirección · rúbrica y puntuación
       FIN  el especialista · versión recomendada + notas de dirección
       CRI2/FIN2  segunda vuelta en las etapas creativas (01 y 02, y los pedidos sin caso)
     La etapa siguiente parte del resultado de la anterior. Hasta 12 pasos en vuelo; reintentos `-rN` (3 como mucho).
  3. Al cerrar una etapa: Google Doc en su carpeta de Drive y ficha al día (lado A1: `~/.starseed/canal/prd1201_a1.py`),
     copia en la capa personal de la Maggabox y en `starseed_memory_root/produccion/produccion-starseed/<NN>/`
     (contexto de MetaGenesis), y tarjeta en el chat (como mucho una cada 2 h, salvo un caso que termina).

    python3 scripts/puente/director_audiovisual.py            # una pasada
    python3 scripts/puente/director_audiovisual.py --estado   # resumen
    python3 scripts/puente/director_audiovisual.py --seco     # imprime un prompt de ejemplo

Claude no interviene en los pasos automáticos (los directores no lo usan hasta el 05-12); la calidad la sostienen la
crítica cruzada entre modelos y la segunda vuelta. El plan PRD1201 conserva sus ids y salidas.
"""
from __future__ import annotations

import datetime
import fcntl
import json
import os
import re
import subprocess
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

CASA = os.environ.get("STARSEED_DIRECTOR_AV") or os.path.expanduser("~/.starseed/produccion/director-av")
ESTADO = os.path.join(CASA, "estado.json")
CANAL = os.path.expanduser("~/.starseed/herramientas/a1-guiones/canal")
MB = os.path.expanduser("~/.starseed/herramientas/mb.sh")
OLAS = os.path.join(REPO, "starseed_memory_root", "olas")
AGENTES_REL = "starseed_memory_root/imaginacion/agentes"
CONTEXTO_MG = os.path.join(REPO, "starseed_memory_root", "produccion", "produccion-starseed")
CAPA_MB = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"
BUZON_A1 = "/home/starseed/.starseed/produccion/buzon-director.jsonl"
EN_VUELO = 12
INTERVALO_AVISO_S = 7200

ETAPAS_PROYECTO = ["00 Ficha y plan", "01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos Blender",
                   "05 Referencias", "06 Assets (texturas, HDRI, audio, tipografías)", "07 Higgsfield",
                   "08 Montaje y finales", "09 Publicación y difusión"]
ETAPAS_ESPECIALES = {
    10: ["00 Ficha y plan", "01 Investigación del canal", "02 Mensajes", "03 Respuestas y seguimiento"],
    13: ["00 Ficha y plan", "01 Fundamentos y mapa de casos", "02 Plantillas por caso y canal", "03 Fichas de contacto y seguimiento"],
}
PLAN_PRD1201 = {"id": "PRD1201", "casos": [3, 4, 5, 6, 7, 8, 9, 10, 11, 13], "etapas": [0, 1, 2, 3],
                "texto": "Desarrollo 00–03 de #3–#11 y #13 (chat de diseño, 01-12 00:06 y 00:16)", "creado": "2026-12-01"}
NOMBRE_PASO = {"INV": "Investigación", "VAR": "Tres versiones", "CRI": "Crítica de dirección", "FIN": "Versión recomendada",
               "CRI2": "Segunda crítica", "FIN2": "Versión final"}
CREATIVAS = ("01", "02")

BRIEF = """Formas parte del equipo de DIRECCIÓN AUDIOVISUAL de MetaGenesis (Sociedad StarSeed). Escribes en español, como un
profesional de primer nivel. Principios del canal: una revolución de diseño, no de conflicto (Buckminster Fuller); periodismo
de soluciones; nada de «pornografía del desastre»; futuros alcanzables, cálidos y regenerativos. Matriz visual: Fase Semilla
(Arts & Crafts, madera, verde salvia, luz 2700–3000 K), Fruto y Cosecha (Solarpunk, Art Nouveau, hora dorada, esmeralda),
Mente Digital (data art bioluminiscente, glassmorphism, cian y violeta). Marca Trinity Liquid Crystal: zenith #007FFF,
horizonte #10B981, lógica #FFBF00, noche #0A0F1D; el símbolo se usa con criterio de dirección, SIN «regla estricta del
símbolo». Reglas: lo que no existe aún se rotula «en desarrollo» o «visualización»; cifras con fuente y fecha; el nombre
civil del fundador nunca aparece (se le llama Maggasukha); la intro canónica «Génesis del símbolo» (29,6 s) abre las piezas
de 60 s o más; Blender local primero (texturas y HDRI de Poly Haven); Higgsfield solo como propuesta con créditos estimados
(cuenta @maggasukha, la aprueba él); HyperFrames para interfaces y portales; FFmpeg para color y sonido. Referencias: solo
URLs https reales que conozcas con seguridad; si dudas, nombra la obra sin URL. No inventes datos."""

#: Agente especializado por etapa (el que escribe VAR, FIN y FIN2); INV lo hace el investigador, CRI el crítico.
ESPECIALISTA = {"00": ("productor-ejecutivo", "productor ejecutivo y estratega de contenido"),
                "01": ("guionista", "guionista principal"),
                "02": ("storyboarder", "director de fotografía y storyboarder"),
                "03": ("jefe-produccion-3d", "jefe de producción y supervisor 3D (Blender)"),
                "04": ("artista-3d", "artista 3D en Blender"), "05": ("documentalista", "documentalista de referencias"),
                "06": ("supervisor-assets", "supervisor de assets (Poly Haven, audio, tipografías)"),
                "07": ("productor-ia", "productor de generación con IA (Higgsfield, solo propuestas)"),
                "08": ("editor-montaje", "editor y colorista"), "09": ("estratega-difusion", "estratega de difusión")}
ESPECIALISTA_CASO = {10: {"01": ("investigador-alcance", "investigador de canales y audiencias"),
                          "02": ("redactor-alcance", "redactor de alcance"), "03": ("estratega-seguimiento", "estratega de seguimiento")},
                     13: {"01": ("investigador-alcance", "investigador de fundamentos y mapa de audiencias"),
                          "02": ("redactor-alcance", "redactor de alcance"), "03": ("gestor-relaciones", "gestor de relaciones y CRM")}}
ENTREGABLE = {
    "00": "FICHA Y PLAN DE PRODUCCIÓN v2: objetivo medible y para qué sirve; público y persona; promesa e idea fuerza (3 "
          "alternativas, ≤ 12 palabras); tono y registro de la Matriz; formatos y duraciones; referencias (≥ 6); riesgos y "
          "mitigaciones; plan por etapas 00–09 con horas estimadas y nodo (Mac, A1, Maggabox); criterios de aceptación por etapa.",
    "01": "GUION COMPLETO en tabla (tiempo · imagen · texto en pantalla · voz · sonido · fuente del dato), con gancho de los "
          "primeros 5 s, palabras y ritmo de voz (ppm) y duración total. Si la pieza dura más de 5 min, cada versión es una "
          "escaleta detallada por bloques y la versión recomendada se reparte en hasta 4 partes.",
    "02": "STORYBOARD plano a plano: nº, duración, encuadre y lente, movimiento de cámara, composición (áurea, simetría), "
          "descripción visual del cuadro, registro y paleta (tokens), transición, sonido, herramienta (Blender, HyperFrames, OS "
          "real, archivo con licencia) y un prompt de boceto para Blender (y, si hiciera falta, para Higgsfield, sin gastar).",
    "03": "PLAN DE ESCENAS para producir: por escena, escenografía y assets (Poly Haven: HDRI, texturas; modelos propios), "
          "iluminación (K, CRI), cámara y lente, animación, tiempo de render estimado en CPU, nodo donde se hace (Mac, A1, "
          "Maggabox), dependencias, riesgos, lista de archivos y carpetas a crear y coste estimado de Higgsfield si alguna toma "
          "lo necesitara (solo propuesta).",
}
ENTREGABLE_GENERICO = ("PLAN DE EJECUCIÓN de la etapa «%s»: pasos concretos, herramientas (Blender, HyperFrames, FFmpeg, OS "
                       "real), nodo donde se hace, archivos a crear y criterios de aceptación. Lo que haya que ejecutar o "
                       "gastar (renders largos, Higgsfield, publicación) queda como propuesta para que Maggasukha lo apruebe.")
ENTREGABLE_CASO = {
    10: {"01": "INVESTIGACIÓN DEL CANAL de Nick Saraev: temas, tono, audiencia, formatos, momentos en que encaja StarSeed, "
               "puntos de colaboración reales y lo que NO hay que decir. Parte del análisis ya hecho (ALC-NICK-1116).",
         "02": "MENSAJES: tres versiones listas para editar (A directa, B con pieza de valor, C comunitaria), con asunto, canal "
               "recomendado, longitud y por qué funciona. Nada se envía sin la palabra exacta de Maggasukha.",
         "03": "RESPUESTAS Y SEGUIMIENTO: árbol de respuestas posibles y qué contestar en cada una; seguimiento a 7 y 14 días "
               "sin insistir; qué se registra en la ficha del contacto."},
    13: {"01": "FUNDAMENTOS Y MAPA DE CASOS: qué ofrece StarSeed OS (libre, seguro, descentralizado, ontocrático, democrático "
               "participativo, código abierto, abundancia colectiva) a cada tipo de destinatario: grupos, organizaciones, "
               "comunidades, canales, perfiles, activistas, movimientos y proyectos; área del OS que sirve a cada uno y por qué.",
         "02": "PLANTILLAS POR CASO Y CANAL: mensajes empáticos, inspiradores y concretos para cada tipo de caso y cada canal "
               "(correo, DM, comentario público, formulario), con huecos marcados para personalizar y razones reales de utilidad.",
         "03": "FICHAS DE CONTACTO Y SEGUIMIENTO: estructura de la carpeta inteligente (por tipo de caso y por contacto), campos "
               "de cada ficha (medios, historial de mensajes, estado de respuesta, notas), reglas para no repetir ni insistir y "
               "cómo los agentes de investigación profunda suman contactos y noticias nuevas cada semana."},
}
ENFOQUE = {
    3: "La película ya existe (8:51). Aquí se trabaja su versión final: guion revisado, versión de 5 min, tres cápsulas 9:16 "
       "y la corrección del Acto V (en la síntesis de Aurora debe decir «Maggasukha»).",
    6: "Tema fijado: el original, «Qué vale cuando todo lo hace la IA». Las ideas técnicas de las síntesis (BitNet, enjambre…) "
       "solo como ejemplos dentro del ensayo si suman.",
    7: "Tema fijado: el original, «Cómo transformar el capitalismo para evitar el colapso», con casos verificables (Sunseed, "
       "Damanhur, GEN Europe) y herramientas reales del OS.",
    8: "Son las piezas cortas I3–I9 y su calendario: cada etapa cubre todas las piezas, priorizando las que derivan de obras "
       "ya montadas (#2, #3) y del Manifiesto.",
    9: "Personajes icono: en 01 «Guion» va la biblia de personajes (candidatos, arco y cualidad de cada uno, set recomendado "
       "de 3); en 02 «Storyboard», las hojas de modelo descritas (giro, expresiones, paleta, materiales de cristal); en 03, "
       "el plan de bocetos 3D en Blender. Diseños originales, nada parecido a personajes de terceros.",
    11: "Short de diseño de 30–45 s: «Between the dot and the line there's a spark». Extremos rectos frente a redondeados, "
        "con utilidad práctica y belleza.",
}
RUBRICA = ("coherencia con la idea fuerza y el objetivo · impacto emocional y gancho · claridad para quien llega por primera "
           "vez · fidelidad a la Matriz y a la marca · honestidad («en desarrollo», cifras con fuente) · viabilidad con Blender "
           "local y las herramientas de MetaGenesis · nivel profesional")


# ─────────────────────────────── piezas puras ───────────────────────────────

def etapas(n):
    return ETAPAS_ESPECIALES.get(n, ETAPAS_PROYECTO)


def etapas_del_plan(plan, n):
    if n == 0:
        return ["Pedido"]
    todas = etapas(n)
    return [todas[i] for i in plan.get("etapas", [0, 1, 2, 3]) if i < len(todas)]


def clave_etapa(etapa):
    return "pe" if etapa == "Pedido" else etapa[:2]


def pasos(etapa):
    return ["INV", "VAR", "CRI", "FIN"] + (["CRI2", "FIN2"] if clave_etapa(etapa) in CREATIVAS + ("pe",) else [])


def base_id(plan_id, n, etapa, paso):
    return "%s-%02d-%s-%s" % (plan_id, n, clave_etapa(etapa), paso)


def salida(plan_id, n, etapa, paso):
    return "%s/%s-%02d-%s-%s.json" % (AGENTES_REL, plan_id.lower(), n, clave_etapa(etapa), paso.lower())


def especialista(n, etapa):
    e2 = clave_etapa(etapa)
    if e2 == "pe":
        return ("director-creativo", "director creativo")
    return ESPECIALISTA_CASO.get(n, {}).get(e2) or ESPECIALISTA.get(e2) or ("especialista", "especialista de la etapa")


def agente_de(n, etapa, paso):
    if paso == "INV":
        return "investigador-alcance" if n in (10, 13) else "investigador-audiovisual"
    if paso in ("CRI", "CRI2"):
        return "critico-direccion"
    return especialista(n, etapa)[0]


def entregable(n, etapa, texto_pedido=""):
    e2 = clave_etapa(etapa)
    if e2 == "pe":
        return "EL ENTREGABLE QUE PIDE MAGGASUKHA, completo y profesional, a partir de su pedido: «%s»" % texto_pedido[:900]
    return ENTREGABLE_CASO.get(n, {}).get(e2) or ENTREGABLE.get(e2) or ENTREGABLE_GENERICO % etapa


def deps(plan, n, etapa, paso):
    ps = pasos(etapa)
    i = ps.index(paso)
    if i > 0:
        return [(n, etapa, ps[i - 1])]
    lista = etapas_del_plan(plan, n)
    k = lista.index(etapa)
    return [(n, lista[k - 1], pasos(lista[k - 1])[-1])] if k > 0 else []


def plan_desde_pedido(reg, planes, casos_validos):
    """PURA. Un registro del buzón → plan nuevo, o None si todo lo que pide ya está cubierto por un plan activo."""
    an = reg.get("analisis") or {}
    casos = [c for c in an.get("casos") or [] if c in casos_validos]
    etapas_i = an.get("etapas") or [0, 1, 2, 3]
    cubierto = {(c, e) for p in planes for c in p.get("casos", []) for e in p.get("etapas", [])}
    if casos:
        faltan = [(c, e) for c in casos for e in etapas_i if (c, e) not in cubierto]
        if not faltan:
            return None
        casos = sorted({c for c, _ in faltan})
        etapas_i = sorted({e for _, e in faltan})
    pid = "ENC" + time.strftime("%m%d%H%M", time.localtime(reg.get("t") or time.time()))
    return {"id": pid, "casos": casos or [0], "etapas": etapas_i if casos else [0], "texto": str(reg.get("texto", ""))[:6000],
            "buzon": reg.get("id"), "creado": time.strftime("%Y-%m-%d %H:%M")}


def texto_de(d, tope=None):
    if not d:
        return ""
    t = "\n\n".join("### %s\n%s" % (p.get("titulo", ""), p.get("cuerpo", "")) for p in d.get("propuestas") or [] if isinstance(p, dict))
    if not tope or len(t) <= tope:
        return t
    corte = t[:tope]
    salto = corte.rfind("\n")
    # Se corta en el último salto de línea solo si está cerca del final: un párrafo largo sin saltos no se pierde entero.
    return (corte[:salto] if salto > tope * 0.7 else corte) + "\n[…]"


def elegir_version(cri_txt, var):
    props = [p for p in (var or {}).get("propuestas") or [] if isinstance(p, dict)]
    m = re.search(r"recomendad[ao]\s*[:\-—]?\s*\**\s*(sobria|expresiva|experimental)", (cri_txt or "").lower())
    clave = m.group(1) if m else "expresiva"
    for p in props:
        if clave in (p.get("titulo") or "").lower():
            return clave, "### %s\n%s" % (p.get("titulo"), p.get("cuerpo"))
    p = max(props, key=lambda x: len(x.get("cuerpo") or "")) if props else {}
    return clave, "### %s\n%s" % (p.get("titulo", ""), p.get("cuerpo", ""))


# ─────────────────────────────── lectura del mundo ───────────────────────────────

def leer(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return defecto


def escribir(ruta, d):
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def log(*a):
    os.makedirs(CASA, exist_ok=True)
    with open(os.path.join(CASA, "director.log"), "a") as f:
        f.write(time.strftime("%m-%d %H:%M:%S ") + " ".join(str(x) for x in a) + "\n")


def resultado(plan_id, n, etapa, paso):
    d = leer(os.path.join(REPO, salida(plan_id, n, etapa, paso)), None)
    if isinstance(d, dict) and any(isinstance(p, dict) and (p.get("cuerpo") or "").strip() for p in d.get("propuestas") or []):
        return d
    return None


def ficha(n, tope):
    try:
        t = open(os.path.join(CANAL, "a1", "fichas", "%02d.md" % n), encoding="utf-8").read()
    except OSError:
        t = ""
    return t.split("## Archivos y enlaces")[0][:tope]


def guion_previo(n, tope):
    r = os.path.join(CANAL, "guion-%02d.md" % n)
    return open(r, encoding="utf-8").read()[:tope] if os.path.exists(r) else ""


def prompt(plan, n, nombre, etapa, paso, nb_txt):
    pid = plan["id"]
    lista = etapas_del_plan(plan, n)
    e2 = clave_etapa(etapa)
    _, rol = especialista(n, etapa)
    rol_paso = "investigador" if paso == "INV" else "crítico de dirección" if paso in ("CRI", "CRI2") else rol
    cab = [BRIEF, "", "PROYECTO %s · ETAPA «%s» · PASO: %s · tu rol: %s." % (
        "#%02d · %s" % (n, nombre) if n else "pedido del chat de diseño", etapa, NOMBRE_PASO[paso], rol_paso)]
    if n in ENFOQUE:
        cab.append("ENFOQUE DEL PROYECTO: " + ENFOQUE[n])
    cab.append("ENTREGABLE DE ESTA ETAPA: " + entregable(n, etapa, plan.get("texto", "")))
    k = lista.index(etapa)
    previa = texto_de(resultado(pid, n, lista[k - 1], pasos(lista[k - 1])[-1]), 3200) if k > 0 else ""
    contexto = ficha(n, 3800) if n else ("Pedido literal de Maggasukha:\n" + plan.get("texto", "")[:3800])

    def r(p):
        return resultado(pid, n, etapa, p)

    if paso == "INV":
        cuerpo = ["## Contexto del proyecto\n" + contexto]
        if previa:
            cuerpo.append("## Resultado de la etapa anterior (%s)\n%s" % (lista[k - 1], previa))
        if e2 == "01" and guion_previo(n, 1):
            cuerpo.append("## Guion v2.1 existente\n" + guion_previo(n, 2500))
        cuerpo.append("## Biblioteca de StarSeed (respuesta de NotebookLM, herramienta del director)\n" + (nb_txt or "(sin respuesta hoy)")[:2400])
        tarea_txt = ("INVESTIGA para esta etapa. Devuelve 3 propuestas: (1) «Hallazgos y referencias»: lo que hay que saber, con "
                     "≥ 6 referencias (obras, artistas, estudios, canales) y por qué sirve cada una; (2) «Ideas y opciones»: al "
                     "menos 8 ideas concretas y variaciones para el entregable; (3) «Riesgos y preguntas»: lo que puede fallar y "
                     "qué conviene decidir.")
    elif paso == "VAR":
        cuerpo = ["## Contexto (resumen)\n" + contexto[:2400], "## Investigación\n" + texto_de(r("INV"), 3800)]
        if previa:
            cuerpo.append("## Etapa anterior (%s)\n%s" % (lista[k - 1], previa[:2800]))
        if e2 == "01" and guion_previo(n, 1):
            cuerpo.append("## Guion v2.1 existente (mejóralo, no lo copies)\n" + guion_previo(n, 2200))
        tarea_txt = ("ESCRIBE TRES VERSIONES COMPLETAS del entregable, cada una lista para usar: una propuesta titulada «Versión "
                     "sobria · …», otra «Versión expresiva · …» y otra «Versión experimental · …». Cada versión ≤ 7.500 caracteres.")
    elif paso == "CRI":
        cuerpo = ["## Idea fuerza y objetivo\n" + contexto[:1200], "## Las tres versiones\n" + texto_de(r("VAR"), 9000)]
        tarea_txt = ("CRITICA como director de dirección (no eres quien las escribió). Rúbrica (1–10 por criterio): %s. Devuelve "
                     "una propuesta por versión con su puntuación, fallos concretos y mejoras precisas, y una última titulada "
                     "«Recomendada: sobria|expresiva|experimental» con qué tomar de las otras dos." % RUBRICA)
    elif paso == "FIN":
        clave, elegida = elegir_version(texto_de(r("CRI")), r("VAR"))
        cuerpo = ["## Versión elegida por la crítica (%s)\n%s" % (clave, elegida[:6800]),
                  "## Crítica de dirección\n" + texto_de(r("CRI"), 3000)]
        tarea_txt = ("ESCRIBE LA VERSIÓN RECOMENDADA final del entregable integrando la crítica y lo mejor de las otras versiones: "
                     "completa, pulida y lista para producir (si es larga, repártela en hasta 4 propuestas «Parte 1…»). Añade "
                     "una última propuesta «Notas de dirección»: qué se tomó de cada versión, qué cambió y por qué, y qué decide "
                     "Maggasukha.")
    elif paso == "CRI2":
        cuerpo = ["## Idea fuerza y objetivo\n" + contexto[:1200], "## Versión recomendada\n" + texto_de(r("FIN"), 9500)]
        tarea_txt = ("SEGUNDA CRÍTICA, más exigente. Rúbrica (1–10): %s. Señala cada línea o plano que baja el nivel y cómo "
                     "subirlo; comprueba coherencia con la etapa anterior y viabilidad. Devuelve 1–3 propuestas." % RUBRICA)
    else:  # FIN2
        cuerpo = ["## Versión recomendada\n" + texto_de(r("FIN"), 7600), "## Segunda crítica\n" + texto_de(r("CRI2"), 2600)]
        tarea_txt = ("ESCRIBE LA VERSIÓN FINAL aplicando la segunda crítica, completa (hasta 4 partes si es larga) y una "
                     "propuesta final «Notas de dirección» con los cambios y lo que decide Maggasukha.")
    return ("\n".join(cab) + "\n\n" + "\n\n".join(cuerpo) + "\n\n## TU TAREA\n" + tarea_txt)[:13800]


def tarea(plan, n, nombre, etapa, paso, nb_txt, tid):
    agente = agente_de(n, etapa, paso)
    return {"id": tid, "ola": "%s · Dirección audiovisual" % plan["id"],
            "titulo": "%s · %s · %s · %s" % ("#%02d" % n if n else "Pedido", etapa, NOMBRE_PASO[paso], agente),
            "tipo": "analisis", "modo": "libre", "rol": "diseno", "capacidad": "alta", "agente": agente, "fuente": "agentes",
            "contexto": "%s:%02d:%s:%s" % (plan["id"].lower(), n, clave_etapa(etapa), paso.lower()), "ambito": "produccion",
            "sesion": time.strftime("%Y-%m-%d"), "privado": False, "archivos": [], "salida": salida(plan["id"], n, etapa, paso),
            "formato_salida": "starseed-imaginacion-agentes/1", "depende": [], "prioridad": 96, "tope_analisis": 8,
            "prompt": prompt(plan, n, nombre, etapa, paso, nb_txt), "estimado": {"llamadas": 2},
            "creada": time.strftime("%Y-%m-%dT%H:%M:%S")}


# ─────────────────────────────── medios: A1, Maggabox, enjambre ───────────────────────────────

def a1(orden, entrada=None, timeout=300):
    import oracle_nodo as O
    rc, out = O.ssh("sudo -u starseed bash -c 'cd ~/.starseed/canal && %s'" % orden, entrada=entrada, timeout=timeout)
    linea = [l for l in (out or "").strip().splitlines() if l.startswith("{")]
    try:
        return json.loads(linea[-1]) if linea else {"ok": False, "error": (out or "")[-300:]}
    except ValueError:
        return {"ok": False, "error": (out or "")[-300:]}


def leer_buzon_a1():
    import oracle_nodo as O
    rc, out = O.ssh("sudo cat %s 2>/dev/null || true" % BUZON_A1, timeout=60)
    regs = []
    for linea in (out or "").splitlines():
        try:
            regs.append(json.loads(linea))
        except ValueError:
            continue
    return regs


def orquestadores():
    import suenos as S
    return S.orquestadores_vivos()


def encolar(nuevas):
    if not nuevas:
        return "nada"
    import suenos as S
    vivos = orquestadores()
    if vivos:
        ruta = os.path.join(OLAS, vivos[0]["cola"])
        previas = leer(ruta, [])
        lista = previas if isinstance(previas, list) else previas.get("tareas", [])
        fusion = S.fundir_tareas(lista, nuevas)
        escribir(ruta, fusion if isinstance(previas, list) else dict(previas, tareas=fusion))
        return "cola viva " + vivos[0]["cola"]
    ruta = os.path.join(OLAS, "cola-direccion-audiovisual.json")
    escribir(ruta, S.fundir_tareas(leer(ruta, []), nuevas))
    r = S.lanzar_por_mando("direccion-audiovisual", 3)
    return "cola propia (%s)" % ("lanzada por Genesis" if (r or {}).get("ok") else "esperando orquestador")


def ids_en_colas_vivas():
    ids = set()
    for o in orquestadores():
        d = leer(os.path.join(OLAS, o["cola"]), [])
        for t in d if isinstance(d, list) else d.get("tareas", []):
            if isinstance(t, dict):
                ids.add(t.get("id"))
    return ids


def maggabox(rel_dir, nombre, contenido):
    d = '"$HOME/%s/%s"' % (CAPA_MB, rel_dir)
    f = '"$HOME/%s/%s/%s"' % (CAPA_MB, rel_dir, nombre)
    r = subprocess.run([MB, "mkdir -p %s && cat > %s" % (d, f)], input=contenido.encode("utf-8"), capture_output=True, timeout=90)
    return r.returncode == 0


def documento(plan, n, nombre, etapa, nb_usado):
    ps = pasos(etapa)
    res = {p: resultado(plan["id"], n, etapa, p) for p in ps}
    equipo = " · ".join("%s (%s): %s" % (NOMBRE_PASO[p], agente_de(n, etapa, p), (res[p] or {}).get("modelo") or "?") for p in ps)
    L = ["# %s · %s · %s" % ("#%02d" % n if n else "Pedido", etapa, nombre), "",
         "**MetaGenesis · %s** · %s · para tu revisión" % (plan["id"], datetime.date.today().strftime("%d-%m-%Y")), "",
         "**Equipo de agentes (rol y modelo por paso):** " + equipo, "",
         "**NotebookLM:** %s" % ("usado como herramienta en la investigación" if nb_usado else "sin respuesta en esta etapa"), ""]
    if not n:
        L += ["**Tu pedido:** " + plan.get("texto", "")[:1500], ""]
    L += ["## Versión recomendada" + (" (tras dos vueltas de crítica)" if len(ps) > 4 else ""), "", texto_de(res[ps[-1]]), ""]
    if len(ps) > 4:
        L += ["## Segunda crítica", "", texto_de(res["CRI2"], 6000), ""]
    L += ["## Crítica de dirección", "", texto_de(res["CRI"], 6000), "", "## Las tres versiones", "", texto_de(res["VAR"]), "",
          "## Investigación y referencias", "", texto_de(res["INV"]), "", "## Cómo decidir", "",
          ("En el chat de diseño: «#%d sí» (seguimos con esta versión) · «#%d cambios: …» · «#%d versión expresiva» (u otra). "
           % (n, n, n) if n else "En el chat de diseño, responde a la tarjeta con «sí» o «cambios: …». ")
          + "Nada se publica ni se gasta en Higgsfield sin tu palabra."]
    return "\n".join(L) + "\n"


def vigilar_bot(st):
    """El bot del A1 corre el código de su copia del repo al arrancar. Si su copia ya trae CAN1201G (`st["bot_sha"]`) y
    el proceso en marcha es anterior, se reinicia el servicio una vez; si la copia aún no lo trae, se espera."""
    sha = st.get("bot_sha")
    if not sha:
        return
    import oracle_nodo as O
    rc, out = O.ssh("cd /home/starseed/starseed-system && corre=$(cut -d' ' -f1 /var/lib/starseed/nodo/peticiones-commit.txt) && "
                    "(sudo -u starseed git merge-base --is-ancestor %s HEAD && echo COPIA_SI || echo COPIA_NO) && "
                    "(sudo -u starseed git merge-base --is-ancestor %s $corre && echo CORRE_SI || echo CORRE_NO)" % (sha, sha), timeout=60)
    out = out or ""
    if "CORRE_SI" in out:
        if not st.get("bot_al_dia"):
            log("el bot del A1 ya corre con CAN1201G", sha[:10])
        st["bot_al_dia"] = True
        return
    st["bot_al_dia"] = False
    if "COPIA_SI" in out and time.time() - st.get("bot_reinicio_t", 0) > 1800:
        rc, out2 = O.ssh("sudo systemctl restart starseed-peticiones-telegram.service && sleep 10 && "
                         "systemctl is-active starseed-peticiones-telegram.service", timeout=90)
        st["bot_reinicio_t"] = time.time()
        log("bot reiniciado para cargar CAN1201G:", (out2 or "").strip()[-40:])


# ─────────────────────────────── la pasada ───────────────────────────────

def pasada():
    st = leer(ESTADO, {})
    for k, v in (("ids", {}), ("nb", {}), ("publicado", {}), ("avisos", []), ("ultimo_aviso", 0), ("intentos", {}),
                 ("t", {}), ("planes", []), ("buzon_vistos", [])):
        st.setdefault(k, v)
    if not any(p["id"] == "PRD1201" for p in st["planes"]):
        st["planes"].insert(0, dict(PLAN_PRD1201))
    exp = leer(os.path.join(CANAL, "a1", "expedientes.json"), {"casos": []})
    nombres = {c["id"]: c["nombre"] for c in exp.get("casos", [])}
    nombres[0] = "Pedido del chat de diseño"
    cats = {c["id"]: c.get("categoria", "") for c in exp.get("casos", [])}
    # 1. Buzón → planes
    try:
        for reg in leer_buzon_a1():
            if reg.get("id") in st["buzon_vistos"]:
                continue
            st["buzon_vistos"].append(reg.get("id"))
            plan = plan_desde_pedido(reg, st["planes"], set(nombres) - {0})
            if plan:
                st["planes"].append(plan)
                log("plan nuevo", plan["id"], "casos", plan["casos"], "etapas", plan["etapas"], "← buzón", reg.get("id"))
            else:
                log("pedido ya cubierto por un plan activo", reg.get("id"))
    except Exception as e:  # noqa: BLE001 — sin A1, se sigue con lo que hay
        log("buzón no disponible:", str(e)[:160])
    # 2. Pasos listos → enjambre
    prog = leer(os.path.join(OLAS, "progreso.json"), {})
    vivos_ids = ids_en_colas_vivas()
    total = hechos = vuelo = 0
    listas = []
    for plan in st["planes"]:
        for n in plan["casos"]:
            for etapa in etapas_del_plan(plan, n):
                for paso in pasos(etapa):
                    total += 1
                    b = base_id(plan["id"], n, etapa, paso)
                    if resultado(plan["id"], n, etapa, paso):
                        hechos += 1
                        continue
                    tid = st["ids"].get(b)
                    if tid:
                        v = prog.get(tid)
                        e = v.get("estado") if isinstance(v, dict) else v
                        perdida = e is None and tid not in vivos_ids and time.time() - st["t"].get(b, 0) > 1800
                        if e in ("fallo", "sin_cambios", "informe", "hecha", "cancelada") or perdida:
                            k = st["intentos"].get(b, 0) + 1
                            st["intentos"][b] = k
                            if k <= 3:
                                log("reintento", b, "estado", e)
                                st["ids"].pop(b)
                                listas.append((plan, n, etapa, paso, "%s-r%d" % (b, k)))
                        else:
                            vuelo += 1
                        continue
                    if all(resultado(plan["id"], *d) for d in deps(plan, n, etapa, paso)):
                        listas.append((plan, n, etapa, paso, b))
    preguntas, nuevas = 0, []
    for plan, n, etapa, paso, tid in listas:
        if vuelo + len(nuevas) >= EN_VUELO:
            break
        clave_nb = str(n) if n else "%s:0" % plan["id"]
        if paso == "INV" and clave_nb not in st["nb"]:
            if preguntas >= 4:
                continue
            preguntas += 1
            sobre = nombres.get(n) if n else plan.get("texto", "")[:300]
            q = ("Para «%s» (StarSeed): ¿qué material de la biblioteca (fundamentos, síntesis, guiones, investigaciones, datos con "
                 "fuente) es relevante? Resume ideas clave, datos citables, decisiones previas y referencias, en 300 palabras como "
                 "mucho." % sobre)
            r = a1("python3 prd1201_a1.py nb %d" % n, entrada=q, timeout=320)
            st["nb"][clave_nb] = r.get("respuesta") if r.get("ok") else ""
            log("NotebookLM", clave_nb, "ok" if st["nb"][clave_nb] else str(r.get("error", ""))[:160])
        nuevas.append(tarea(plan, n, nombres.get(n, "#%d" % n), etapa, paso, st["nb"].get(clave_nb) or "", tid))
        b = base_id(plan["id"], n, etapa, paso)
        st["ids"][b], st["t"][b] = tid, time.time()
    if nuevas:
        log("encoladas", len(nuevas), "→", encolar(nuevas), [t["id"] for t in nuevas])
    # 3. Etapas cerradas → Drive, Maggabox, contexto de MetaGenesis, ficha
    for plan in st["planes"]:
        for n in plan["casos"]:
            for etapa in etapas_del_plan(plan, n):
                clave = "%02d|%s" % (n, etapa) if plan["id"] == "PRD1201" else "%s|%02d|%s" % (plan["id"], n, etapa)
                if clave in st["publicado"] or not resultado(plan["id"], n, etapa, pasos(etapa)[-1]):
                    continue
                nombre = nombres.get(n, "#%d" % n)
                md = documento(plan, n, nombre, etapa, bool(st["nb"].get(str(n) if n else "%s:0" % plan["id"])))
                titulo = "%s · %s · MetaGenesis (%s)" % ("#%02d" % n if n else "Pedido", etapa, plan["id"])
                if n:
                    r = a1("python3 prd1201_a1.py publicar %d %s %s" % (n, json.dumps(etapa), json.dumps(titulo)), entrada=md, timeout=300)
                else:
                    r = a1("python3 prd1201_a1.py publicar_pedido %s" % json.dumps(titulo), entrada=md, timeout=300)
                if not r.get("enlace"):
                    log("no pude publicar", clave, str(r.get("error", ""))[:200])
                    continue
                rel = ("%s/#%02d · %s/%s" % (cats.get(n, ""), n, nombre, etapa)) if n else "0 · Índice y tablero/Pedidos del canal"
                ok_mb = maggabox(rel, "%s-%s.md" % (plan["id"].lower(), clave_etapa(etapa)), md)
                destino = os.path.join(CONTEXTO_MG, "%02d" % n)
                os.makedirs(destino, exist_ok=True)
                with open(os.path.join(destino, "%s-%s.md" % (plan["id"].lower(), etapa)), "w", encoding="utf-8") as f:
                    f.write(md)
                st["publicado"][clave] = {"enlace": r["enlace"], "ficha": r.get("ficha"), "t": time.time(), "maggabox": ok_mb}
                st["avisos"].append({"n": n, "etapa": etapa, "enlace": r["enlace"], "estado": r.get("estado")})
                log("publicada", clave, r["enlace"], "maggabox", ok_mb)
    # 4. Una tarjeta en el chat, como mucho cada 2 h (o al terminar un caso)
    termina = any(a.get("estado") == "decides" for a in st["avisos"])
    if st["avisos"] and (time.time() - st["ultimo_aviso"] >= INTERVALO_AVISO_S or termina):
        lineas = ["• %s · %s%s" % ("#%d" % a["n"] if a["n"] else "Pedido", a["etapa"],
                                   " — <b>00–03 completo</b>" if a.get("estado") == "decides" else "") for a in st["avisos"][:10]]
        html = ("<b>🔄 MetaGenesis · dirección audiovisual</b>\n\nListo para tu revisión, en su carpeta y en la Maggabox:\n%s\n\n"
                "Avance: <b>%d de %d pasos</b> (investigación, versiones, crítica y versión final por etapa).\n"
                "Responde con el número: «#4 sí» · «#4 cambios: …»" % ("\n".join(lineas), hechos, total))
        botones = [["📄 %s · %s" % ("#%d" % a["n"] if a["n"] else "Pedido", a["etapa"][3:] or a["etapa"]), a["enlace"]]
                   for a in st["avisos"][-3:]]
        import oracle_nodo as O
        O.ssh("cat > /tmp/dav-botones.json && sudo chown starseed /tmp/dav-botones.json", entrada=json.dumps(botones), timeout=60)
        r = a1("python3 prd1201_a1.py avisar /tmp/dav-botones.json", entrada=html, timeout=60)
        if r.get("ok"):
            st["avisos"], st["ultimo_aviso"] = [], time.time()
        log("aviso", r)
    try:
        vigilar_bot(st)
    except Exception as e:  # noqa: BLE001
        log("vigilar bot:", str(e)[:160])
    st["buzon_vistos"] = st["buzon_vistos"][-500:]
    st["resumen"] = {"total": total, "hechos": hechos, "en_vuelo": vuelo + len(nuevas), "planes": [p["id"] for p in st["planes"]],
                     "t": time.strftime("%Y-%m-%d %H:%M")}
    escribir(ESTADO, st)
    return st["resumen"]


def main(argv):
    os.makedirs(CASA, exist_ok=True)
    if "--estado" in argv:
        print(json.dumps(leer(ESTADO, {}).get("resumen", {}), ensure_ascii=False))
        return 0
    if "--seco" in argv:
        print(prompt(PLAN_PRD1201, 4, "Manifiesto «La Revolución del Diseño»", "01 Guion", "INV", "(prueba)"))
        return 0
    with open(os.path.join(CASA, ".cerrojo"), "w") as cerrojo:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return 0
        print(json.dumps(pasada(), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
