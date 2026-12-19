#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los sueños (tareas `tipo: "analisis"`) que ejecuta Cloudroom (CLR1214A · 14-12).

POR QUÉ EXISTE. Maggasukha pidió tres veces (05-12, 12-12 y 14-12) que Cloudroom se use: 849 de 1000 créditos
sin gastar. Los sueños (análisis de un área con una lente, o análisis libres y reimaginaciones) solo los ejecutaba
el orquestador de la Mac con APIs gratuitas, y nadie lanzaba las 69 que llevan semanas sin empezar. Cloudroom solo
recibía tareas de CÓDIGO («cedibles»), y sin ellas decía «0 lanzadas: no hay tareas cedibles». Aquí los sueños pasan a
ser trabajo de Cloudroom:

  1. Primero las máquinas PROPIAS (starseed-a1, starseed-maggabox): hilos locales sin créditos.
  2. Después los hilos de NUBE YA ABIERTOS, reutilizados (`thread update` + `thread tell`): el cupo de hilos
     NUEVOS da HTTP 429 hasta fin de ciclo, y reutilizar no abre ninguno. Gastan créditos, dentro del tope diario
     de `cloudroom_creditos_dia`.

El hilo trabaja en SOLO LECTURA (no edita, no hace commit ni push) y contesta con un JSON. Aquí se valida con las
mismas piezas del analista (`analista.leer_sintesis`, `validar_salida_libre`) y se escribe donde lo dejaría la
tubería de los sueños (`dream/profundo/<sesión>/<área>--<lente>.json|.md`, o la `salida` de los libres); la tarea pasa
a «informe». Si la respuesta no sirve se pide UNA vez más «solo el JSON» y, si sigue sin servir, la tarea vuelve a
«pendiente» (máximo `MAX_INTENTOS` hilos por tarea).

NUNCA sale de la Mac lo privado: tareas con `privado` o con la lente `seguridad-privacidad` no se ceden.

Registro propio, `~/.starseed/cloudroom-suenos.json`: no se mezcla con el de código (`cloudroom-hilos.json`), cuyo
`seguir()` devolvería a «pendiente» cualquier tarea prestada que no encuentre allí. Las tareas se marcan
`reasignada` con `medio: "cloudroom-suenos"` (distinto de `cloudroom` y `cloudroom-local` por lo mismo).

CLI: `cloudroom_suenos.py estado|lanzar|seguir [--seco] [--json] [--max N] [--ids A,B]`.
`lanzar --seco` no abre la app ni toca nada: dice lo que haría.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
for _ruta in (DIRECTORIO, os.path.join(os.path.dirname(DIRECTORIO), "enjambre")):
    if _ruta not in sys.path:
        sys.path.insert(0, _ruta)

import analista as A  # noqa: E402
import cloudroom_creditos_dia as CD  # noqa: E402
import cloudroom_lanzar as CL  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import repartir_nube as RN  # noqa: E402
import traer_nube  # noqa: E402

MEDIO = "cloudroom-suenos"
#: Hilos de sueños a la vez por máquina propia (cuentan también los de código) y en la nube.
POR_MAQUINA = int(os.environ.get("STARSEED_CLOUDROOM_SUENOS_POR_MAQUINA") or 1)
MAX_NUBE = int(os.environ.get("STARSEED_CLOUDROOM_SUENOS_NUBE") or 2)
#: Hilos que se abren como mucho por tarea (la primera vez y un reintento tras una mala respuesta).
MAX_INTENTOS = 2
#: Un hilo «trabajando» que no acaba en este tiempo se da por perdido y su tarea vuelve a pendiente.
GRACIA_H = float(os.environ.get("STARSEED_CLOUDROOM_SUENOS_GRACIA_H") or 3)
#: Estados de la tarea que se pueden ceder (como el reparto de código, sin «fallo_tests» ni «fallo_tsc»).
CEDIBLES = {None, "", "pendiente"}

SOLO_LECTURA = ("MODO SOLO LECTURA. Es un análisis, no una tarea de código: NO edites ni crees archivos del repositorio, "
                "NO hagas commit, NO empujes ramas, NO abras PRs. Empieza con el repo al día "
                "(`git fetch origin && git checkout -q origin/main`) y LEE los archivos que cites. Tu respuesta "
                "FINAL es SOLO el JSON pedido, sin texto antes ni después.")


# ── registro propio ──────────────────────────────────────────────────────────────────────────────

def leer_registro(ruta=None):
    try:
        with open(ruta or CL.ruta_suenos(), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, list) else []
    except (OSError, ValueError):
        return []


def _registrar(cambiar, ruta=None):
    ruta = ruta or CL.ruta_suenos()
    with traer_nube._Cerrojo("cloudroom-suenos", 60):
        reg = leer_registro(ruta)
        cambiar(reg)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = "%s.tmp-%d" % (ruta, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(reg, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ruta)


def abiertos(registro=None):
    """PURA: filas sin estado final."""
    reg = leer_registro() if registro is None else registro
    return [x for x in reg if isinstance(x, dict) and x.get("tarea") and x.get("hilo") and not x.get("final")]


def _intentos(registro, tid):
    return sum(1 for x in registro if isinstance(x, dict) and str(x.get("tarea")) == tid)


# ── qué se puede ceder ───────────────────────────────────────────────────────────────────────────

def es_cedible(t):
    """PURA: un sueño que puede salir de la Mac. Nunca lo privado (`privado`, 🔒, lente de seguridad-privacidad)."""
    if not A.es_analisis(t) or RN.es_privada(t):
        return False
    return str(t.get("lente") or "") not in A.LENTES_PRIVADAS


def informe_hecho(t, raiz):
    """(ruta relativa del informe, n) si el trabajo de ESTA tarea ya está escrito; (None, 0) si no."""
    try:
        if A.es_analisis_libre(t):
            destino = A.ruta_salida_segura(raiz, t.get("salida"))
            if not destino:
                return None, 0
            previa, doc = A._salida_previa(destino[0], t)
            if previa == "propia":
                n = len(doc if isinstance(doc, list) else (doc or {}).get("propuestas") or [])
                return destino[1], n
            return None, 0
        _d, ruta_json, ruta_md = A.rutas_informe(os.path.join(raiz, "starseed_memory_root", "dream", "profundo"), t)
        inf = A.informe_valido(ruta_json, t.get("id"))
        return (os.path.relpath(ruta_md, raiz), len(inf["hallazgos"])) if inf else (None, 0)
    except Exception:  # noqa: BLE001 — ante la duda, no se da por hecho
        return None, 0


def pendientes(colas, progreso, registro, raiz=None, ids=None):
    """PURA salvo la lectura de informes: sueños cedibles ahora, en el orden de las colas.
    No entran: privados, ya prestados, con hilo abierto, con 2 intentos, en curso en la Mac, ni los que ya tienen
    informe (esos se marcan `informe` en `anotar_hechos`, no se repiten)."""
    raiz = raiz or traer_nube.RAIZ
    ocupados = {str(x["tarea"]) for x in abiertos(registro)}
    quiero = None if ids is None else {str(i) for i in ids}
    salida = []
    for tid, (_cola, t) in colas.items():
        tid = str(tid)
        if quiero is not None and tid not in quiero:
            continue
        if not es_cedible(t) or tid in ocupados or _intentos(registro, tid) >= MAX_INTENTOS:
            continue
        e = progreso.get(tid) if isinstance(progreso, dict) else None
        estado = e.get("estado") if isinstance(e, dict) else None
        if estado not in CEDIBLES:
            continue
        if informe_hecho(t, raiz)[0]:
            continue
        salida.append(tid)
    return salida


def anotar_hechos(colas, progreso, raiz=None, aplicar=True):
    """Los sueños que ya tienen su informe escrito pero siguen «pendiente» pasan a «informe» (nunca se repiten)."""
    raiz = raiz or traer_nube.RAIZ
    cambios = {}
    for tid, (_cola, t) in colas.items():
        e = progreso.get(str(tid)) if isinstance(progreso, dict) else None
        estado = e.get("estado") if isinstance(e, dict) else None
        if not es_cedible(t) or estado not in CEDIBLES:
            continue
        rel, n = informe_hecho(t, raiz)
        if rel:
            cambios[str(tid)] = {"estado": "informe", "tipo": "analisis", "hallazgos": n, "informe": rel,
                                 "nota": "%d hallazgos · %s (ya estaba)" % (n, rel)}
    if aplicar and cambios:
        traer_nube._actualizar_progreso(cambios)
    return cambios


# ── el encargo ───────────────────────────────────────────────────────────────────────────────────

def prompt_suenos(t, fecha=""):
    """PURA: el encargo del hilo. Área × lente: la misma síntesis del analista (`prompt_reduce`) pero leyendo él
    los archivos. Libre o reimaginar: `prompt_libre` con las lecturas que pide el encargo."""
    if A.es_analisis_libre(t):
        return SOLO_LECTURA + "\n\n" + A.prompt_libre(t, SOLO_LECTURA)
    lente = A._lente(t.get("lente"))
    archivos = [str(a) for a in (t.get("archivos") or [])][:40]
    return (
        "%s\n\nEres el analista de un sueño profundo de StarSeed OS.\nÁREA: %s — %s\nLENTE: %s — %s\n"
        "Preguntas guía:\n%s\n\n%s\n\nARCHIVOS DEL ÁREA (léelos del repo, con número de línea):\n%s\n\n"
        "Devuelve SOLO JSON:\n"
        '{"resumen":"2-3 frases","hallazgos":[{"titulo":"≤12 palabras, empieza por un verbo de acción",'
        '"seccion":"mejora|riesgo|idea","archivo":"ruta","linea":1,"impacto":1,"esfuerzo":1,"confianza":0.5,'
        '"detalle":"≤50 palabras: qué pasa, por qué importa y cómo se nota","propuesta":{"titulo":"tarea para '
        'el enjambre","archivos":["≤3 rutas"],"cambio":"qué cambiar, ≤50 palabras"}}]}\n'
        "REGLAS: como mucho %d hallazgos, los de más impacto por esfuerzo primero; cada hallazgo lleva UNA cita "
        "archivo:línea REAL (la línea existe en ese archivo); la propuesta cabe en ≤3 archivos y ≤120 líneas por "
        "archivo; descarta lo que no sea de esta lente; no inventes archivos."
        % (SOLO_LECTURA, t.get("area_nombre") or t.get("area"), t.get("area_descripcion") or "",
           lente["nombre"], lente["foco"], "\n".join("- " + p for p in lente["preguntas"]), A.CASA,
           "\n".join("- " + a for a in archivos) or "- (el encargo no lista archivos: busca los del área)",
           A.MAX_HALLAZGOS))


def brief(t, fecha=""):
    """PURA: lo que se le dice al hilo: la plantilla de la tarea más el encargo."""
    return "SUEÑO %s · %s\n\n%s" % (t.get("id"), t.get("titulo") or "", prompt_suenos(t, fecha))


def mensaje_reuso(t, fecha=""):
    return ("TAREA NUEVA en un hilo reutilizado: olvida lo que hacías antes y no arrastres cambios de tareas "
            "anteriores.\n\n" + brief(t, fecha))


MENSAJE_FORMATO = ("Tu última respuesta no tenía la forma pedida. Responde AHORA solo con el JSON del encargo, sin "
                   "texto antes ni después, sin vallas de código y sin comentarios.")


# ── leer y escribir el resultado ─────────────────────────────────────────────────────────────────

def _texto_de(datos):
    """PURA: el texto útil de lo que devuelve `thread output --json` (cadena, dict o lista de mensajes)."""
    if isinstance(datos, str):
        return datos
    if isinstance(datos, dict):
        d = datos.get("data", datos) if isinstance(datos.get("data"), (dict, list, str)) else datos
        if d is not datos:
            return _texto_de(d)
        partes = [datos[k] for k in ("output", "text", "content", "message", "response", "result", "final_message",
                                     "lastResponse") if isinstance(datos.get(k), str)]
        if not partes:
            partes = [_texto_de(datos[k]) for k in ("output", "message", "messages") if datos.get(k)]
        return "\n".join(p for p in partes if p)
    if isinstance(datos, list):
        return "\n".join(_texto_de(x) for x in datos[-1:])
    return ""


def leer_respuesta(run, cli, hilo, hilo_datos=None):
    """El último mensaje del hilo: `thread output` (JSON), si no el campo final de la lista y, por último, el log."""
    datos, _e = CL._json_cli(run, [cli, "thread", "output", str(hilo), "--json"], timeout=90, maximo=0)
    texto = _texto_de(datos) if datos is not None else ""
    if not texto.strip() and hilo_datos:
        texto = CL.texto_final(hilo_datos)
    if not texto.strip():
        texto = CL._log_hilo(run, cli, hilo)
    return texto


def construir_resultado(t, texto, modelo, raiz, ahora, segundos=0):
    """Valida la respuesta con las piezas del analista. Devuelve (clase, nombre, contenido, resumen_n) o None:
    ("informe", (ruta_json, ruta_md), (informe, md), n) o ("libre", (ruta, rel), doc, n)."""
    tid = str(t.get("id"))
    ahora_iso = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora))
    if A.es_analisis_libre(t):
        destino = A.ruta_salida_segura(raiz, t.get("salida"))
        if not destino:
            return None
        ruta, rel = destino
        propuestas = A.validar_salida_libre(texto, t, rel, ahora_iso)
        if not propuestas:
            return None
        modo = str(t.get("modo") or "").strip().lower()
        if modo == "reimaginar":
            doc = propuestas[:1]
        else:
            formato, _, ver = str(t.get("formato_salida") or "starseed-imaginacion-agentes/1").partition("/")
            doc = {"formato": formato or "starseed-imaginacion-agentes", "version": int(ver) if ver.isdigit() else 1,
                   "fuente": "agentes", "agente": A._nombre_seguro(t.get("agente") or "analista"), "tarea": tid,
                   "contexto": t.get("contexto") or "", "modo": modo, "generado": ahora_iso, "modelo": modelo,
                   "propuestas": propuestas}
        return "libre", (ruta, rel), doc, len(propuestas)
    d = A.extraer_json(texto, "hallazgos")
    if not isinstance(d, dict) or not isinstance(d.get("hallazgos"), list):
        return None
    citados = []
    for h in d["hallazgos"]:
        if isinstance(h, dict):
            # (CLR1217B) «propuesta» puede venir como texto y sus «archivos» como texto: antes esto lanzaba
            # AttributeError y tumbaba todo `seguir_suenos` (nadie recogía los sueños terminados).
            prop = h.get("propuesta")
            prop_archivos = prop.get("archivos") if isinstance(prop, dict) else None
            if isinstance(prop_archivos, str):
                prop_archivos = [prop_archivos]
            citados += [str(h.get("archivo") or "")] + [str(a) for a in (prop_archivos if isinstance(prop_archivos, list) else [])]
    archivos = [a for a in dict.fromkeys(list(t.get("archivos") or []) + citados) if a and ".." not in a.split("/")]
    lineas = A.leer_archivos(archivos, lambda r: open(os.path.join(raiz, r), encoding="utf-8", errors="replace").read()
                             if os.path.isfile(os.path.join(raiz, r)) else None)
    leida = A.leer_sintesis(texto, lineas)
    if not leida:
        return None
    resumen, hallazgos = leida
    hallazgos, descartados = A.aplicar_contraste(hallazgos, None, "")
    lente = str(t.get("lente") or "")
    inf = {"id": tid, "sesion": t.get("sesion") or "", "ola": t.get("ola") or "", "area": t.get("area"),
           "area_nombre": t.get("area_nombre") or t.get("area"), "lente": lente, "lente_nombre": A._lente(lente)["nombre"],
           "privado": False, "generado": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)),
           "segundos": int(segundos), "archivos_leidos": list(lineas), "trozos": 0, "trozos_propios": 0,
           "trozos_fallidos": 0, "observaciones": 0,
           "modelos": {"mapa": [], "sintesis": modelo, "contraste": ""},
           "tokens": {"entrada": 0, "salida": 0, "razonamiento": 0, "cacheLeida": 0, "llamadas": 1},
           "tokens_estimados": True, "resumen": resumen, "hallazgos": hallazgos, "descartados": descartados,
           "medio": MEDIO}
    dir_profundo = os.path.join(raiz, "starseed_memory_root", "dream", "profundo")
    _d, ruta_json, ruta_md = A.rutas_informe(dir_profundo, t)
    return "informe", (ruta_json, ruta_md), (inf, A.render_md(inf)), len(hallazgos)


def escribir_resultado(t, resultado, raiz):
    """Escribe lo construido (atómico) y devuelve (ruta relativa, n). Un libre ajeno no se pisa (ValueError)."""
    clase, nombre, contenido, n = resultado
    if clase == "libre":
        ruta, rel = nombre
        previa, _doc = A._salida_previa(ruta, t)
        if previa == "ajena":
            raise ValueError("la salida %s ya es de otra tarea" % rel)
        A._escribir_atomico(ruta, json.dumps(contenido, ensure_ascii=False, indent=1) + "\n")
        return rel, n
    ruta_json, ruta_md = nombre
    inf, md = contenido
    A._escribir_atomico(ruta_json, json.dumps(inf, ensure_ascii=False, indent=1))
    A._escribir_atomico(ruta_md, md)
    return os.path.relpath(ruta_md, raiz), n


# ── lanzar ───────────────────────────────────────────────────────────────────────────────────────

def _slots_maquina(nombre, registro_codigo, registro_suenos):
    """(CLR1214B) Hueco de la máquina con el MISMO tope que el código (`STARSEED_CLOUDROOM_POR_MAQUINA`, por defecto 1)
    contando código + sueños abiertos. `POR_MAQUINA` (solo sueños) puede bajarlo, nunca subirlo."""
    vivos = (sum(1 for x in CL.abiertos(registro_codigo) if x.get("medio") == CL.MEDIO_LOCAL and x.get("maquina") == nombre)
             + sum(1 for x in abiertos(registro_suenos) if x.get("maquina") == nombre))
    return max(0, min(CL.por_maquina(), POR_MAQUINA) - vivos)


def _devolver(tid, nota):
    traer_nube._actualizar_progreso({tid: {"estado": "pendiente", "medio": "", "nota": nota}})


def lanzar_suenos(ids=None, seco=False, ahora=None, run=subprocess.run, cli=None, medio=None, maximo=None, uso=None,
                  raiz=None):
    """Da los sueños pendientes a Cloudroom. {"lanzadas": [...], "destino": {tid: "maquina:x"|"nube:hilo"},
    "pendientes": n, "motivo": str, "errores": [...], "creditos": str}. Con `seco` no abre la app ni escribe nada."""
    ahora = time.time() if ahora is None else ahora
    raiz = raiz or traer_nube.RAIZ
    res = {"lanzadas": [], "destino": {}, "pendientes": 0, "motivo": "", "errores": [], "creditos": ""}
    colas = traer_nube._colas_por_id()
    progreso = traer_nube._progreso()
    registro = leer_registro()
    pend = pendientes(colas, progreso, registro, raiz, ids)
    res["pendientes"] = len(pend)
    if not pend:
        res["motivo"] = "no hay sueños cedibles (todos hechos, privados, en curso o sin cola)"
        return res
    if medio is None or cli is None:
        import medio_cloudroom as MCR

        medio = MCR.sondear(run=run, hay_trabajo=not seco, leer_extra=run is subprocess.run) if medio is None else medio
        cli = MCR.cli_path() if cli is None else cli
    res["motivo"] = CL.motivo_medio(medio)
    if res["motivo"]:
        return res
    registro_codigo = CL.leer_registro()
    maqs, _e = CL._json_cli(run, [cli, "machine", "list", "--json"])
    propias = CL.maquinas_conectadas(maqs, permitir_mac=False)
    real = run is subprocess.run
    if uso is None:
        import medio_cloudroom as MCR2

        uso = MCR2.leer_uso()
    plan, _c = CD.leer_plan(run=run, cli=cli, uso=uso, ahora=ahora)
    if plan["ok"]:
        res["creditos"] = plan["motivo"]
    limite = len(pend) if maximo is None else max(0, int(maximo))
    asignar = []  # (tid, "maquina"|"nube", nombre)
    for nombre in propias:
        for _ in range(_slots_maquina(nombre, registro_codigo, registro)):
            asignar.append(("maquina", nombre))
    # Nube: hilos ya abiertos reutilizables, con el tope de créditos del día y el máximo de hilos de nube a la vez.
    hilos_nube, estado_nube, repo_ok = [], None, False
    info_nube, rechazados = {}, set()  # (CLR1214B) proveedor de cada hilo y (origen, proveedor, modelo) ya rechazados
    nube_cupo = 0
    pausa = CL.pausa_por_medio(registro_codigo, ahora)
    if not pausa and not (plan["ok"] and plan["tareas_hoy"] <= 0):
        datos, _e = CL._json_cli(run, [cli, "thread", "list", "--json"], timeout=60, maximo=0)
        hilos_nube = CL.hilos_reutilizables(datos, registro_codigo)
        info_nube.update(CL.hilos_por_id(datos))
        estado_nube, _e = CL._json_cli(run, [cli, "cloud", "status", "--json"])
        repo_ok, repo_motivo = CL.repo_de_la_nube_ok(run, cli, estado_nube, uso, ahora, persistir=real and not seco)
        if not repo_ok:
            res["errores"].append("nube: %s" % (repo_motivo or "repo sin vincular"))
        vivos_nube = (sum(1 for x in CL.abiertos(registro_codigo) if x.get("medio") != CL.MEDIO_LOCAL)
                      + sum(1 for x in abiertos(registro) if x.get("medio") == "nube"))
        nube_cupo = max(0, MAX_NUBE - vivos_nube)
        if plan["ok"]:
            nube_cupo = min(nube_cupo, plan["tareas_hoy"])
        nube_cupo = min(nube_cupo, len(hilos_nube)) if repo_ok else 0
    elif pausa:
        res["errores"].append("nube en pausa: %s" % pausa)
    elif plan["ok"]:
        res["errores"].append("nube: tope de créditos de hoy (%s)" % plan["motivo"])
    for _ in range(nube_cupo):
        asignar.append(("nube", ""))
    asignar = asignar[:limite]
    if not asignar:
        res["motivo"] = ("sin sitio para los sueños ahora: %s" % ("; ".join(res["errores"]) or
                         "máquinas propias ocupadas o ausentes y sin hilos de nube reutilizables"))
        return res
    tareas = {tid: colas[tid][1] for tid in pend}
    elegidas = pend[:len(asignar)]
    fecha = time.strftime("%Y%m%d", time.localtime(ahora))
    proyecto = os.environ.get("STARSEED_CLOUDROOM_PROYECTO", "")
    if not proyecto and not seco:
        lista, _e = CL._json_cli(run, [cli, "project", "list", "--json"])
        proyecto = CL.proyecto_del_repo(lista, traer_nube.RAIZ)
    candidatos = []
    if nube_cupo and not seco:
        evaluado = CM.evaluar_modelos(estado_nube, *CL.leer_fuentes(), ahora, declarados=CL.pi_disponibles(
            run, cli, CL.nombres_nube(run, cli)), nombres=CL.nombres_nube(run, cli))
        candidatos = evaluado["candidatos"]
    n_nube = 0
    for tid, (donde, nombre) in zip(elegidas, asignar):
        t = tareas[tid]
        if seco:
            res["lanzadas"].append(tid)
            res["destino"][tid] = ("maquina:%s" % nombre) if donde == "maquina" else "nube:hilo reutilizado"
            continue
        n = _intentos(registro, tid) + 1
        traer_nube._actualizar_progreso({tid: {"estado": "reasignada", "medio": MEDIO, "nota": "reasignada · %s (%s)" % (
            MEDIO, nombre or "nube"), "t": ahora}})
        hilo, harness, modelo, error = "", "", "", ""
        modelos_probados = []
        if donde == "maquina":
            # (CLR1217A) Rueda de modelos gratis de opencode, sin los enfriados por cupo (antes: siempre el
            # predeterminado, y 52 de 72 hilos acababan en «Provider rate limit reached»).
            # (CLR1218A) Si Cloudroom rechaza el modelo al abrir el hilo, se enfría y se prueba el siguiente de la rueda.
            # (SUP1218D) Hasta 3 modelos en la misma pasada; si todos fallan por modelo, el sueño vuelve a «pendiente»
            # con los tres nombres en la nota. Errores que no son de modelo no reintentan.
            for k, (harness, modelo, _por) in enumerate(
                    CL.modelos_maquina("S-" + tid, enfriados=CL.leer_enfriados(), ahora=ahora, maximo=3)):
                modelos_probados.append(modelo)
                peticion = CL.id_peticion("S-" + tid if not k else "S-%s-m%d" % (tid, k), n)
                datos, error = CL._json_cli(run, CL.orden_spawn(cli, t, brief(t, fecha), harness, modelo,
                                                                peticion, proyecto, maquina=nombre),
                                            timeout=180, maximo=0)
                hilo = CL.id_hilo(datos)
                if hilo:
                    break
                es_fallo_modelo = CL.es_rechazo_de_modelo(error) or ("is not offered by" in str(error or ""))
                if not es_fallo_modelo:
                    break
                CL.enfriar(modelo, ahora, tipo="modelo")
        else:
            import medio_cloudroom as MCR3

            ordenes = CM.orden_por_tarea(1, candidatos, CM.inicio_rueda(candidatos, registro_codigo), None)
            intentos = ordenes[0] if ordenes else []
            for _k in range(2):  # un hilo roto no tumba la tarea
                if not hilos_nube:
                    break
                cand = hilos_nube.pop(0)
                errs = []
                hecho = CL.reusar_modelo(run, cli, cand, info_nube.get(cand), intentos, rechazados, errs, tid)
                if errs:
                    error = errs[-1]
                if not hecho:
                    continue
                if hecho[0] == "pi" and hecho[1] in CM.pi_declarados():
                    CL._json_cli(run, CM.orden_actualizar_models(cand, CM.pi_declarados(), cli=cli), timeout=60, maximo=0)
                datos, error = CL._json_cli(run, CL.orden_tell(cli, cand, mensaje_reuso(t, fecha)), timeout=90, maximo=0)
                if datos is not None:
                    hilo, (harness, modelo) = cand, hecho
                    break
        if not hilo:
            if donde == "maquina" and modelos_probados:
                es_fallo_modelo = CL.es_rechazo_de_modelo(error) or ("is not offered by" in str(error or ""))
                if es_fallo_modelo and len(modelos_probados) >= 2:
                    nota = "Cloudroom no pudo ejecutar el sueño: los modelos %s fueron rechazados (no existen en opencode)" % ", ".join(modelos_probados)
                else:
                    nota = "Cloudroom no pudo ejecutar el sueño: %s" % (error or "sin hilo")
            else:
                nota = "Cloudroom no pudo ejecutar el sueño: %s" % (error or "sin hilo")
            _devolver(tid, nota)
            res["errores"].append("%s: %s" % (tid, nota))
            continue
        fila = {"tarea": tid, "hilo": hilo, "t": ahora, "medio": "maquina" if donde == "maquina" else "nube",
                "maquina": nombre if donde == "maquina" else "", "harness": harness, "modelo": modelo,
                "titulo": t.get("titulo") or "", "gasto": 0, "definicion": t}
        _registrar(lambda reg, fila=fila: reg.append(fila))
        registro.append(fila)
        if real:
            CL.soltar_de_la_tanda({tid: MEDIO})  # (SUP1219J) la Mac hacía a la vez el mismo sueño
        res["lanzadas"].append(tid)
        res["destino"][tid] = ("maquina:%s" % nombre) if donde == "maquina" else "nube:%s" % hilo
        if donde == "nube":
            n_nube += 1
    if n_nube and real and not seco:
        import medio_cloudroom as MCR4

        MCR4.guardar_uso(CD.anotar_lanzados(MCR4.leer_uso(), n_nube, ahora))
    res["motivo"] = ("en seco · " + ", ".join("%s→%s" % x for x in res["destino"].items())) if seco else (
        "" if res["lanzadas"] else "no se pudo abrir ningún hilo: %s" % "; ".join(res["errores"]))
    return res


# ── seguir ───────────────────────────────────────────────────────────────────────────────────────

def seguir_suenos(aplicar=True, ahora=None, run=subprocess.run, cli=None, raiz=None):
    """Mira los hilos de sueños abiertos: lo terminado se valida y se escribe («informe»); una mala respuesta se
    corrige una vez; lo perdido o en error vuelve a «pendiente». {"acciones": {tid: str}, "errores": []}."""
    ahora = time.time() if ahora is None else ahora
    raiz = raiz or traer_nube.RAIZ
    res = {"acciones": {}, "errores": []}
    reg = leer_registro()
    filas = abiertos(reg)
    if not filas:
        return res
    if cli is None:
        import medio_cloudroom as MCR

        cli = MCR.cli_path()
    datos, err = CL._json_cli(run, [cli, "thread", "list", "--json"], timeout=60, maximo=0)
    if datos is None:
        res["errores"].append("no pude leer los hilos (%s)" % (err or "sin respuesta"))
        return res
    hilos = CL.hilos_por_id(datos)
    colas = traer_nube._colas_por_id()
    if not colas and not all(isinstance(f.get("definicion"), dict) for f in filas):
        # (SUP1219J) Sin ninguna cola legible (un worktree, un disco ahogado) no se cierra nada como «sin_tarea».
        res["errores"].append("no pude leer las colas: no cierro ningún sueño esta vez")
        return res
    cambios_fila, cambios_prog = {}, {}
    for fila in filas:
        tid, hid = str(fila["tarea"]), str(fila["hilo"])
        # (SUP1219J) La definición va también en la fila: 17 de 83 sueños se cerraron como «sin_tarea» con su informe
        # escrito en el hilo, porque en esa pasada su cola no se pudo leer, y la tarea quedaba prestada a nadie.
        t = (colas.get(tid) or (None, None))[1]
        if not isinstance(t, dict):
            t = fila.get("definicion")
        h = hilos.get(hid)
        estado = CL.estado_hilo(h) if h else "perdido"
        if not isinstance(t, dict):
            if estado == "trabajando" and ahora - float(fila.get("t") or ahora) <= GRACIA_H * 3600:
                # Cerrarla ahora daría la máquina por libre con su opencode dentro (~2,4 GB de los 3,9 de la Maggabox).
                res["acciones"][tid] = "sigue trabajando (su cola no se lee ahora)"
                continue
            cambios_fila[(tid, hid)] = {"final": "sin_tarea", "t_final": ahora}
            cambios_prog[tid] = {"estado": "pendiente", "medio": "", "nota": "su cola no se pudo leer al recoger el sueño"}
            res["acciones"][tid] = "la tarea ya no está en ninguna cola"
            continue
        en_error = str((h or {}).get("status") or (h or {}).get("state") or "").strip().lower() in ("error", "failed")
        if en_error:
            if fila.get("maquina") and CL.corte_de(CL._log_hilo(run, cli, hid)) == "cupo":
                # (CLR1217A) Cortó por cupo en una máquina propia: ese modelo se enfría y el relanzamiento usa otro.
                CL.enfriar(fila.get("modelo"), ahora)
            cambios_fila[(tid, hid)] = {"final": "error", "t_final": ahora}
            cambios_prog[tid] = {"estado": "pendiente", "medio": "", "nota": "el hilo del sueño acabó en error"}
            res["acciones"][tid] = "hilo en error: vuelve a pendiente"
        elif estado == "terminado":
            texto = leer_respuesta(run, cli, hid, h)
            modelo = "cloudroom:%s/%s" % (fila.get("harness") or "?", fila.get("modelo") or "predeterminado")
            try:
                resultado = construir_resultado(t, texto, modelo, raiz, ahora, ahora - float(fila.get("t") or ahora))
                rel, n = escribir_resultado(t, resultado, raiz) if resultado else (None, 0)
            except Exception as e:  # noqa: BLE001 — (CLR1217B) una respuesta rara no tumba el seguimiento de todos
                res["errores"].append("%s: %s: %s" % (tid, type(e).__name__, e))
                cambios_fila[(tid, hid)] = {"final": "no_escrito"}
                cambios_prog[tid] = {"estado": "pendiente", "medio": "", "nota": "sueño sin escribir: %s" % e}
                continue
            if rel:
                cambios_fila[(tid, hid)] = {"final": "informe", "t_final": ahora, "informe": rel}
                cambios_prog[tid] = {"estado": "informe", "tipo": "analisis", "hallazgos": n, "informe": rel,
                                     "modelo": modelo, "segundos": int(ahora - float(fila.get("t") or ahora)),
                                     "medio": MEDIO, "nota": "%d hallazgos · %s · %s" % (n, rel, MEDIO)}
                res["acciones"][tid] = "informe · %s" % rel
            elif not fila.get("reformateo") and aplicar:
                datos_t, e = CL._json_cli(run, CL.orden_tell(cli, hid, MENSAJE_FORMATO), timeout=90, maximo=0)
                cambios_fila[(tid, hid)] = {"reformateo": True, "t_tell": ahora}
                res["acciones"][tid] = "respuesta sin la forma pedida: le pido solo el JSON"
                if datos_t is None:
                    res["errores"].append("%s: no pude pedir el JSON (%s)" % (tid, e or "sin respuesta"))
            else:
                cambios_fila[(tid, hid)] = {"final": "sin_formato", "t_final": ahora}
                cambios_prog[tid] = {"estado": "pendiente", "medio": "",
                                     "nota": "Cloudroom no devolvió el JSON pedido (%d intento(s))" % _intentos(reg, tid)}
                res["acciones"][tid] = "sin la forma pedida: vuelve a pendiente"
        elif estado in ("perdido", "desconocido") and not h:
            cambios_fila[(tid, hid)] = {"final": "perdida", "t_final": ahora}
            cambios_prog[tid] = {"estado": "pendiente", "medio": "", "nota": "el hilo del sueño ya no existe"}
            res["acciones"][tid] = "hilo perdido: vuelve a pendiente"
        elif ahora - float(fila.get("t_tell") or fila.get("t") or ahora) > GRACIA_H * 3600:
            cambios_fila[(tid, hid)] = {"final": "olvidada", "t_final": ahora}
            cambios_prog[tid] = {"estado": "pendiente", "medio": "", "nota": "el hilo del sueño no acabó en %g h" % GRACIA_H}
            res["acciones"][tid] = "sin acabar en %g h: vuelve a pendiente" % GRACIA_H
        else:
            res["acciones"][tid] = "sigue trabajando"
    if aplicar and (cambios_fila or cambios_prog):
        if cambios_prog:
            traer_nube._actualizar_progreso(cambios_prog)
            vuelven = [tid for tid, c in cambios_prog.items() if c.get("estado") == "pendiente"]
            if vuelven and run is subprocess.run:
                CL.reabrir_en_la_tanda(vuelven, "el sueño vuelve de Cloudroom sin informe")  # (SUP1219J)

        def aplicar_filas(registro):
            for x in registro:
                c = cambios_fila.get((str(x.get("tarea")), str(x.get("hilo"))))
                if c and not x.get("final"):
                    x.update(c)
                if x.get("final"):
                    x.pop("definicion", None)  # (SUP1219J) solo hace falta mientras está abierta
        _registrar(aplicar_filas)
    return res


# ── estado y CLI ─────────────────────────────────────────────────────────────────────────────────

def estado(raiz=None):
    """Lo que ve el medidor: qué corre ahora por Cloudroom (sueños), cuántos informes y cuántos faltan."""
    raiz = raiz or traer_nube.RAIZ
    reg = leer_registro()
    colas, progreso = traer_nube._colas_por_id(), traer_nube._progreso()
    return {"pendientes": len(pendientes(colas, progreso, reg, raiz)),
            "en_curso": [{"tarea": x["tarea"], "hilo": x["hilo"], "medio": x.get("medio"), "maquina": x.get("maquina") or "",
                          "modelo": "%s/%s" % (x.get("harness") or "?", x.get("modelo") or "predeterminado")}
                         for x in abiertos(reg)],
            "informes": sum(1 for x in reg if x.get("final") == "informe"),
            "fallidos": sum(1 for x in reg if x.get("final") and x.get("final") != "informe")}


def main(argv):
    orden = argv[0] if argv else "estado"
    ids = None
    maximo = None
    for i, a in enumerate(argv):
        if a == "--ids" and i + 1 < len(argv):
            ids = [x for x in argv[i + 1].split(",") if x]
        if a == "--max" and i + 1 < len(argv):
            maximo = int(argv[i + 1])
    seco = "--seco" in argv
    if orden == "lanzar":
        r = lanzar_suenos(ids=ids, seco=seco, maximo=maximo)
    elif orden == "seguir":
        r = seguir_suenos(aplicar=not seco)
    else:
        r = estado()
    print(json.dumps(r, ensure_ascii=False, indent=1) if "--json" in argv else json.dumps(r, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
