#!/usr/bin/env python3
"""Partes de avance y libro de notas del canal de diseño (PAV1205 · 2026-12-05).

Regla de Maggasukha (05-12 18:23): ir entregando los avances progresivamente en el chat del canal de diseño, con la
descripción de cada parte, su contexto y propósito de uso, sus datos técnicos de producción explicados de forma
entendible y sus ubicaciones de almacenamiento con enlaces directos (Biblioteca o Google Drive), agrupados por carpeta
para no saturar el chat (archivos sueltos solo si son importantes); y llevar notas de detalles, observaciones y
elecciones de variaciones con opciones, comandadas por los desarrolladores desde el canal en todos sus medios.

Un parte = un mensaje por paso o parte completada (nunca uno por archivo). El libro de notas es
starseed_memory_root/produccion/notas-canal-diseno.jsonl: lo leen y lo escriben todos los directores y agentes.

CLI: parte_avance.py --publicar parte.json | --nota "<proyecto>" "<paso>" <tipo> "<texto>" [autor] | --notas ["<proyecto>"]
"""
from __future__ import annotations

import json
import os
import sys
import time
import re
from urllib.parse import urlparse

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
LIBRO = os.environ.get("STARSEED_NOTAS_DISENO") or os.path.join(REPO, "starseed_memory_root", "produccion", "notas-canal-diseno.jsonl")
TIPOS = ("decision", "eleccion", "opciones", "observacion", "detalle", "pendiente", "parte")
ESTADOS = {"aprobado": "✅ Aprobado y entregado", "revision": "🟡 En revisión (aún no es material de producción)",
           "proceso": "🛠 En proceso", "elegir": "🔀 Opciones para elegir"}
LIMITE_MENSAJE = 1500  # un parte más largo no se lee en el chat
AVISO_RECORTE = "✂️ Resumido para el chat: el detalle queda en el libro de notas."


def anotar(proyecto, paso, tipo, texto, autor="direccion", opciones=None, eleccion=None, libro=None, ahora=None, ubicaciones=None):
    """Añade una nota al libro. `tipo` ∈ TIPOS. Devuelve el registro."""
    if tipo not in TIPOS:
        raise ValueError("tipo de nota desconocido: %s" % tipo)
    reg = {"t": time.strftime("%Y-%m-%d %H:%M", time.localtime(ahora or time.time())), "proyecto": str(proyecto),
           "paso": str(paso or ""), "tipo": tipo, "texto": str(texto).strip(), "autor": autor}
    if opciones:
        reg["opciones"] = opciones
    if eleccion:
        reg["eleccion"] = eleccion
    if ubicaciones:
        reg["ubicaciones"] = ubicaciones
    ruta = libro or LIBRO
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    return reg


def numero_caso(proyecto):
    """PURA. Número de caso de «#03», «#3», «3» o «#03 · lo que sea»; None si no lleva número."""
    m = re.match(r"^\s*(?:#\s*(\d{1,3})\b|(\d{1,3})\s*$)", str(proyecto or ""))
    return int(m.group(1) or m.group(2)) if m else None


def mismo_proyecto(a, b):
    """PURA. Con número de caso en alguno, manda el número; si no, el nombre exacto."""
    na, nb = numero_caso(a), numero_caso(b)
    return str(a) == str(b) if na is None and nb is None else na == nb


def notas(proyecto=None, paso=None, n=40, libro=None):
    """Últimas `n` notas del libro, por proyecto (número de caso o nombre exacto) y paso."""
    out = []
    try:
        for linea in open(libro or LIBRO, encoding="utf-8"):
            try:
                d = json.loads(linea)
            except ValueError:
                continue
            if (proyecto is None or mismo_proyecto(d.get("proyecto"), proyecto)) and (paso is None or d.get("paso") == str(paso)):
                out.append(d)
    except OSError:
        pass
    return out[-n:]


def _medio(u):
    """PURA. «Biblioteca», «Drive» o el medio declarado. Manda el enlace (también https://…/library?); luego, el medio."""
    enlace, medio = str(u.get("enlace") or ""), str(u.get("medio") or "")
    url = urlparse(enlace)
    if url.path.rstrip("/") == "/library" or (not url.hostname and medio.lower().startswith("biblioteca")):
        return "Biblioteca"
    if (url.hostname or "") in ("drive.google.com", "docs.google.com") or "drive" in medio.lower():
        return "Drive"
    return "Biblioteca" if medio.lower().startswith("biblioteca") else (medio or "Otro")


def adjunto_de(u):
    """PURA. El adjunto de una ubicación, con el enlace en el campo que conserva el saneador del canal."""
    campo = {"Biblioteca": "url_biblioteca", "Drive": "url_drive"}.get(_medio(u), "url_visor")
    return {"nombre": u.get("que") or u.get("medio") or "enlace", campo: u["enlace"], "tipo": u.get("tipo") or "carpeta"}


def texto_parte(p, tope=None):
    """El mensaje del parte. PURA. Campos: proyecto, paso, parte, estado, que_es, contexto, proposito, datos_tecnicos[],
    ubicaciones[{medio, enlace, que}], opciones[{id, nombre, que}], como_responder.
    Con `tope`, si no cabe quita líneas enteras (nunca parte una) y lo avisa; el detalle queda en el libro de notas."""
    lineas = []  # (prioridad: 0 siempre va, título de su sección, texto)

    def seccion(prioridad, titulo, textos):
        lineas.extend((prioridad, titulo, t) for t in textos)

    seccion(0, "", ["📦 %s · %s%s" % (p["proyecto"], p.get("paso") or "", (" · " + p["parte"]) if p.get("parte") else ""),
                    ESTADOS.get(p.get("estado") or "proceso", p.get("estado") or "")])
    for prioridad, etiqueta, clave in ((3, "Qué es", "que_es"), (5, "Contexto", "contexto"), (4, "Para qué se usa", "proposito")):
        if p.get(clave):
            seccion(prioridad, "", ["%s: %s" % (etiqueta, p[clave])])
    seccion(6, "Datos técnicos:", ["• %s" % d for d in p.get("datos_tecnicos") or []])
    # Un enlace por línea: al recortar se quitan enlaces enteros, no la lista.
    seccion(1, "Dónde está:", ["• %s: %s" % (_medio(u), u.get("enlace", ""))
                               for u in sorted(p.get("ubicaciones") or [], key=lambda u: ("Biblioteca", "Drive").index(_medio(u))
                                               if _medio(u) in ("Biblioteca", "Drive") else 2)])
    seccion(2, "Opciones:", ["• %s) %s — %s" % (o["id"], o["nombre"], o["que"]) for o in p.get("opciones") or []])
    seccion(7, "Notas de dirección:", ["• %s" % x for x in p.get("notas") or []])
    final = p.get("como_responder") or "Para elegir, corregir o anotar, responde aquí: «%s %s: …»." % (
        p["proyecto"].split(" ")[0], (p.get("paso") or "").split(" ")[0])

    def montar(van, aviso=""):
        salida, titulo = [], ""
        for i in sorted(van):
            if lineas[i][1] and lineas[i][1] != titulo:
                salida.append(lineas[i][1])
            titulo = lineas[i][1]
            salida.append(lineas[i][2])
        return "\n".join(salida + ([aviso] if aviso else []) + [final])

    completo = montar(range(len(lineas)))
    if not tope or len(completo) <= tope:
        return completo
    van = [i for i, x in enumerate(lineas) if x[0] == 0]
    for i in sorted((i for i, x in enumerate(lineas) if x[0]), key=lambda i: (lineas[i][0], i)):
        if len(montar(van + [i], AVISO_RECORTE)) <= tope:
            van.append(i)
    return montar(van, AVISO_RECORTE)


def acotar(texto, tope):
    t = str(texto).strip()
    return t if len(t) <= tope else t[:tope - 1].rstrip() + "…"


def nota_del_parte(p):
    """PURA. Lo que guarda el libro de un parte: parte · estado, qué es, propósito, datos técnicos, contexto y notas, acotados."""
    lineas = ["%s · %s" % (p.get("parte") or p.get("paso") or "", p.get("estado") or "")]
    for etiqueta, valor, tope in (("Qué es", p.get("que_es"), 800), ("Propósito", p.get("proposito"), 500),
                                  ("Datos técnicos", "; ".join(str(d) for d in p.get("datos_tecnicos") or []), 1000),
                                  ("Contexto", p.get("contexto"), 500),
                                  ("Notas", "; ".join(str(x) for x in p.get("notas") or []), 500)):
        if valor:
            lineas.append("%s: %s" % (etiqueta, acotar(valor, tope)))
    return "\n".join(lineas)


def notas_para_prompt(proyecto, nombre=None, n=8, libro=None):
    """Las `n` notas que debe ver quien produce: primero lo decidido o dicho por Maggasukha y, si sobra sitio, lo último de
    lo demás (los partes automáticos no desplazan una decisión). En orden del libro; `nombre` suma las anotadas por nombre."""
    todas = [d for d in notas(n=100000, libro=libro)
             if mismo_proyecto(d.get("proyecto"), proyecto) or (nombre and d.get("proyecto") == nombre)]

    def manda(d):
        autor = str(d.get("autor") or "").lower()
        return d.get("tipo") in ("decision", "eleccion", "correccion") or "maggasukha" in autor or autor == "direccion"
    van = [i for i, d in enumerate(todas) if manda(d)][-n:]
    if len(van) < n:
        van += [i for i, d in enumerate(todas) if not manda(d)][len(van) - n:]
    return [todas[i] for i in sorted(van)]


def publicar(p, publicar_fn=None, libro=None, de="claude/direccion-principal", espejar_fn=None):
    """Publica el parte en el canal de diseño (audiovisual) y lo deja en el libro de notas.

    Campos del parte:
      - proyecto: nombre del proyecto
      - paso: paso del proyecto
      - parte: parte opcional
      - estado: estado actual
      - que_es: descripción de qué es
      - contexto: contexto del proyecto
      - proposito: propósito de uso
      - datos_tecnicos: lista de datos técnicos
      - ubicaciones: lista agrupada por carpeta (Biblioteca y Drive)
      - opciones: opciones para elegir
      - notas: notas de dirección
    """
    # ESP-DRV1206: lo que se entrega vive en los mismos folders de la Biblioteca y de Google Drive; cada ubicación de
    # la capa recibe su gemela en Drive. Solo al publicar de verdad (las pruebas inyectan publicar_fn y no copian nada).
    if espejar_fn is None and publicar_fn is None and not os.environ.get("STARSEED_SIN_DRIVE"):
        try:
            sys.path.insert(0, AQUI)
            import espejo_capa as _EC
            espejar_fn = _EC.espejar_ubicaciones
        except Exception:  # noqa: BLE001
            espejar_fn = None
    if espejar_fn:
        p = espejar_fn(p)
    texto = texto_parte(p, tope=LIMITE_MENSAJE)
    adjuntos = [adjunto_de(u) for u in p.get("ubicaciones") or []
                if str(u.get("enlace", "")).startswith(("/", "http"))]
    contexto = {"proyecto": p["proyecto"], "paso": p.get("paso"), "parte": p.get("parte"), "estado": p.get("estado"),
                "que_es": p.get("que_es"), "contexto": p.get("contexto"), "proposito": p.get("proposito"),
                "datos_tecnicos": p.get("datos_tecnicos", [])}
    if publicar_fn is None:
        sys.path.insert(0, AQUI)
        import director_audiovisual as D
        publicar_fn = D.publicar_entrega_en_metagenesis
    try:
        r = publicar_fn(texto, adjuntos, de=de, contexto=contexto)
    except Exception:  # un adjunto con forma inesperada nunca impide el parte: los enlaces ya van en el texto
        r = publicar_fn(texto, [], de=de, contexto=contexto)
    anotar(p["proyecto"], p.get("paso"), "parte", nota_del_parte(p),
           autor=de, opciones=p.get("opciones"), libro=libro, ubicaciones=p.get("ubicaciones"))
    return {"ok": bool((r or {}).get("ok", True)), "id": (r or {}).get("id"), "texto": texto}


def detectar_tipo_mensaje(texto):
    """Detectar el tipo de mensaje del buzón: eleccion, detalle u observacion.
    
    Patrones:
    - "<proyecto> <paso>: elijo X" -> tipo "eleccion"
    - "... nota: ..." -> tipo "detalle"  
    - "... observación: ..." -> tipo "observacion"
    """
    texto_limpio = str(texto or "").strip()
    
    # Patrón: "#proyecto #paso: elijo X" o "#proyecto paso: elijo X"
    # Permite proyecto con #, paso con o sin #, y espacios flexibles
    # El proyecto va con almohadilla (#03, #paz) o es un número; así «hola 04: elijo…» no cuenta.
    patron_eleccion = re.match(r'^(?:#\w+|\d+)\s+#?\d+:\s*elijo\s+(.+)$', texto_limpio, re.IGNORECASE)
    if patron_eleccion:
        return "eleccion", patron_eleccion.group(1).strip()
    
    # Patrón: "... nota: ..."
    patron_nota = re.search(r'nota:\s*(.+)$', texto_limpio, re.IGNORECASE | re.DOTALL)
    if patron_nota:
        return "detalle", patron_nota.group(1).strip()
    
    # Patrón: "... observación: ..." o "... observacion: ..."
    patron_obs = re.search(r'observaci[oó]n:\s*(.+)$', texto_limpio, re.IGNORECASE | re.DOTALL)
    if patron_obs:
        return "observacion", patron_obs.group(1).strip()
    
    return None, None


def proyecto_de_mensaje(texto):
    """PURA. (proyecto «#NN», paso) de un mensaje: «#03 04: …», «03 04: …», «#3: …» o un único «#NN» en el texto. Si nombra
    varios casos sin decir cuál, ("", ""): no se mezclan proyectos."""
    t = str(texto or "")
    m = re.match(r"^\s*(#\s*)?(\d{1,3})(?:\s+#?(\d{1,2})\b[^:\n]{0,40})?\s*:", t)
    if m and (m.group(1) or m.group(3)):
        return "#%02d" % int(m.group(2)), m.group(3) or ""
    casos = {int(x) for x in re.findall(r"#\s*(\d{1,3})\b", t)}
    casos = {c for c in casos if 0 < c <= 200}
    return ("#%02d" % casos.pop() if len(casos) == 1 else ""), ""


def anotar_desde_mensaje(texto, proyecto_base=None, autor="direccion", libro=None):
    """Detectar y anotar un mensaje del buzón con tipo eleccion, detalle u observacion.
    
    Returns: (tipo, texto_limpio, eleccion_texto) o (None, None, None)
    """
    tipo, detalle = detectar_tipo_mensaje(texto)
    if tipo is None:
        return None, None, None
    
    proyecto, paso = proyecto_de_mensaje(texto)
    proyecto = proyecto or proyecto_base or "desconocido"
    
    reg = {"t": time.strftime("%Y-%m-%d %H:%M", time.localtime(time.time())),
           "proyecto": str(proyecto), "paso": str(paso), "tipo": tipo,
           "texto": str(detalle).strip(), "autor": autor}
    
    if tipo == "eleccion":
        reg["eleccion"] = str(detalle).strip()
    elif tipo in ("detalle", "observacion"):
        reg["texto"] = str(detalle).strip()
    
    ruta = libro or LIBRO
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    
    return tipo, reg.get("texto", ""), reg.get("eleccion", None)


def main(argv):
    if "--publicar" in argv:
        r = publicar(json.load(open(argv[argv.index("--publicar") + 1], encoding="utf-8")))
        print(json.dumps({"ok": r["ok"], "id": r["id"]}, ensure_ascii=False))
    elif "--nota" in argv:
        i = argv.index("--nota")
        print(json.dumps(anotar(argv[i + 1], argv[i + 2], argv[i + 3], argv[i + 4], *(argv[i + 5:i + 6])), ensure_ascii=False))
    else:
        i = argv.index("--notas") if "--notas" in argv else -1
        for d in notas(argv[i + 1] if i >= 0 and len(argv) > i + 1 else None):
            print("%s · %s %s %s · %s (%s)" % (d["t"], d["proyecto"], d["paso"], d["tipo"], d["texto"], d["autor"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
