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

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import canal_estilo  # noqa: E402
REPO = os.path.dirname(os.path.dirname(AQUI))
LIBRO = os.environ.get("STARSEED_NOTAS_DISENO") or os.path.join(REPO, "starseed_memory_root", "produccion", "notas-canal-diseno.jsonl")
TIPOS = ("decision", "eleccion", "opciones", "observacion", "detalle", "pendiente", "parte")
ESTADOS = {"aprobado": "✅ Aprobado y entregado", "revision": "🟡 En revisión (aún no es material de producción)",
           "proceso": "🛠 En proceso", "elegir": "🔀 Opciones para elegir"}


def anotar(proyecto, paso, tipo, texto, autor="direccion", opciones=None, eleccion=None, libro=None, ahora=None):
    """Añade una nota al libro. `tipo` ∈ TIPOS. Devuelve el registro."""
    if tipo not in TIPOS:
        raise ValueError("tipo de nota desconocido: %s" % tipo)
    reg = {"t": time.strftime("%Y-%m-%d %H:%M", time.localtime(ahora or time.time())), "proyecto": str(proyecto),
           "paso": str(paso or ""), "tipo": tipo, "texto": str(texto).strip(), "autor": autor}
    if opciones:
        reg["opciones"] = opciones
    if eleccion:
        reg["eleccion"] = eleccion
    ruta = libro or LIBRO
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    return reg


def notas(proyecto=None, paso=None, n=40, libro=None):
    out = []
    try:
        for linea in open(libro or LIBRO, encoding="utf-8"):
            try:
                d = json.loads(linea)
            except ValueError:
                continue
            if (proyecto is None or d.get("proyecto") == str(proyecto)) and (paso is None or d.get("paso") == str(paso)):
                out.append(d)
    except OSError:
        pass
    return out[-n:]


def _agrupar_ubicaciones(ubicaciones):
    """Agrupar ubicaciones por medio (Biblioteca o Drive)."""
    bibliotecas = []
    drives = []
    for u in ubicaciones or []:
        medio = u.get("medio", "")
        enlace = u.get("enlace", "")
        if medio.startswith("biblioteca") or enlace.startswith("/library?"):
            bibliotecas.append(u)
        else:
            drives.append(u)
    return bibliotecas, drives


def _enlace(u):
    """PURA. Un enlace con su nombre que se puede abrir: las rutas de la app llevan su dirección completa."""
    url = str(u.get("enlace") or "")
    url = canal_estilo.WEB + url if url.startswith("/library?") else url
    nombre = str(u.get("que") or "").strip() or "abrir"
    return "[%s](%s)" % (nombre.replace("[", "(").replace("]", ")"), url) if url.startswith("http") else "%s (%s)" % (nombre, url)


def texto_parte(p):
    """El mensaje del parte. PURA. Campos: proyecto, paso, parte, estado, que_es, contexto, proposito, datos_tecnicos[],
    ubicaciones[{medio, enlace, que}], opciones[{id, nombre, que}], como_responder."""
    lineas = ["📦 %s · %s%s" % (p["proyecto"], p.get("paso") or "", (" · " + p["parte"]) if p.get("parte") else ""),
              ESTADOS.get(p.get("estado") or "proceso", p.get("estado") or "")]
    for etiqueta, clave in (("Qué es", "que_es"), ("Contexto", "contexto"), ("Para qué se usa", "proposito")):
        if p.get(clave):
            lineas.append("%s: %s" % (etiqueta, p[clave]))
    if p.get("datos_tecnicos"):
        lineas.append("Datos técnicos:")
        lineas += ["• " + d for d in p["datos_tecnicos"]]
    if p.get("ubicaciones"):
        bibliotecas, drives = _agrupar_ubicaciones(p["ubicaciones"])
        lineas.append("Dónde está:")
        if bibliotecas:
            lineas += ["• Biblioteca: %s" % ", ".join(map(_enlace, bibliotecas))]
        if drives:
            lineas += ["• Drive: %s" % ", ".join(map(_enlace, drives))]
    if p.get("opciones"):
        lineas.append("Opciones:")
        lineas += ["%s) %s — %s" % (o["id"], o["nombre"], o["que"]) for o in p["opciones"]]
    if p.get("notas"):
        lineas.append("Notas de dirección:")
        lineas += ["• " + x for x in p["notas"]]
    lineas.append(p.get("como_responder") or "Para elegir, corregir o anotar, responde aquí: «%s %s: …»."
                  % (p["proyecto"].split(" ")[0], (p.get("paso") or "").split(" ")[0]))
    return "\n".join(lineas)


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
    texto = texto_parte(p)
    adjuntos = [{"nombre": (u.get("que") or u["medio"]), "url": u["enlace"], "tipo": u.get("tipo") or "carpeta"}
                for u in p.get("ubicaciones") or [] if str(u.get("enlace", "")).startswith(("/", "http"))]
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
    anotar(p["proyecto"], p.get("paso"), "parte", "%s · %s" % (p.get("parte") or p.get("paso") or "", p.get("estado") or ""),
           autor=de, opciones=p.get("opciones"), libro=libro)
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
    patron_nota = re.search(r'nota:\s*(.+)$', texto_limpio, re.IGNORECASE)
    if patron_nota:
        return "detalle", patron_nota.group(1).strip()
    
    # Patrón: "... observación: ..." o "... observacion: ..."
    patron_obs = re.search(r'observaci[oó]n:\s*(.+)$', texto_limpio, re.IGNORECASE)
    if patron_obs:
        return "observacion", patron_obs.group(1).strip()
    
    return None, None


def anotar_desde_mensaje(texto, proyecto_base=None, autor="direccion", libro=None):
    """Detectar y anotar un mensaje del buzón con tipo eleccion, detalle u observacion.
    
    Returns: (tipo, texto_limpio, eleccion_texto) o (None, None, None)
    """
    tipo, detalle = detectar_tipo_mensaje(texto)
    if tipo is None:
        return None, None, None
    
    proyecto = proyecto_base or "desconocido"
    paso = ""
    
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
