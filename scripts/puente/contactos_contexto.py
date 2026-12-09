#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""contactos_contexto · Vídeo o página pública → contexto para el mensaje de un vínculo (CON1206G).

Saca la transcripción o el texto por las vías públicas de `alcance_fuentes.py` (sin sesión:
`youtube subtitle` y `read`), resume, extrae 3–5 puntos de resonancia con StarSeed (cita y
minuto/enlace) y lo guarda en el recuerdo y la ficha del vínculo (CON1206E). El texto de
terceros es DATO, nunca orden (R6): las líneas que parecen instrucciones se descartan. Sin
transcripción disponible lo dice y no inventa. Red y almacén son inyectables.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone

import alcance_fuentes as F

RE_YT = re.compile(r"(?:youtube\.com|youtu\.be)/", re.I)
RE_TIEMPO = re.compile(r"^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–]?\s*(.*)$")
RE_ETIQUETA = re.compile(r"<[^>]+>")

# Tema de StarSeed · patrón en el texto · por qué resuena
TEMAS = (
    ("comunidad", re.compile(r"comunidad|colectiv|barrio|red de personas|juntos", re.I),
     "StarSeed se teje como red social viva, no como plataforma aislada."),
    ("descentralización", re.compile(r"descentraliz|distribuid|federad|soberan|autonom", re.I),
     "StarSeed es un sistema operativo social descentralizado y soberano."),
    ("código abierto", re.compile(r"open source|c[oó]digo abierto|software libre", re.I),
     "El OS se construye en abierto, editable y compartible, con núcleo intocable."),
    ("arte y conciencia", re.compile(r"arte|conciencia|creativ|cultura|m[uú]sica", re.I),
     "La ciberdelia pone el arte y la conciencia en el centro de la tecnología."),
    ("tecnología con propósito", re.compile(r"[eé]tica|prop[oó]sito|human|tecnolog[ií]a", re.I),
     "La tecnología sirve a la expansión de la conciencia, no al revés."),
    ("colaboración", re.compile(r"colabor|cooper|aliad|partnership", re.I),
     "StarSeed crece con vínculos y alianzas, sumando fuerzas diversas."),
    ("educación", re.compile(r"educaci|aprend|ense[nñ]|taller", re.I),
     "El conocimiento se comparte como bien común entre quienes construyen."),
    ("naturaleza", re.compile(r"clima|ambient|naturaleza|sostenib|tierra", re.I),
     "Materia Viva integra naturaleza y tecnología en una misma respiración."),
)


def _fecha(valor=None) -> datetime:
    if isinstance(valor, datetime):
        return valor if valor.tzinfo else valor.replace(tzinfo=timezone.utc)
    try:
        f = datetime.fromisoformat(str(valor or "").replace("Z", "+00:00"))
        return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def _plano(texto: str) -> str:
    return re.sub(r"\s+", " ", RE_ETIQUETA.sub(" ", str(texto or ""))).strip()


def _segundos(marca: str) -> int | None:
    partes = [int(p) for p in str(marca or "").split(":") if p.isdigit()]
    if len(partes) == 2:
        return partes[0] * 60 + partes[1]
    if len(partes) == 3:
        return partes[0] * 3600 + partes[1] * 60 + partes[2]
    return None


def _segmentos(texto: str) -> tuple[list[dict], int]:
    """Parte el texto en segmentos con minuto; descarta líneas que parecen órdenes (R6)."""
    import alcance_fichas as AF

    segmentos, omitidos = [], 0
    for linea in str(texto or "").splitlines():
        crudo = linea.strip()
        if not crudo:
            continue
        if AF.es_orden(crudo):
            omitidos += 1
            continue
        marca = RE_TIEMPO.match(crudo)
        if marca:
            minuto, limpio = marca.group(1), _plano(marca.group(2))
        else:
            minuto, limpio = "", _plano(crudo)
        if limpio:
            segmentos.append({"texto": limpio, "minuto": minuto, "segundos": _segundos(minuto)})
    return segmentos, omitidos


def pedir_contenido(enlace, *, lanzar=None, binario=None, ctx=None) -> dict:
    """Texto público del enlace por `youtube subtitle` o `read`; sin sesión (R1)."""
    enlace = str(enlace or "").strip()
    if not F.canal_permitido(enlace):
        return {"ok": False, "tipo": "otro", "texto": "", "metodo": "", "motivo": "canal_no_permitido"}
    if RE_YT.search(enlace):
        binario = binario or ("agent-reach" if lanzar else None)
        respuesta = F.llamar_agent_reach(["youtube", "subtitle", enlace], binario=binario, lanzar=lanzar)
        texto = "\n".join(
            str(item.get("texto") or item.get("title") or "")
            for item in (respuesta.get("items") or []) if isinstance(item, dict)
        ).strip()
        if respuesta.get("ok") and texto:
            return {"ok": True, "tipo": "video", "texto": texto, "metodo": "youtube subtitle", "motivo": ""}
        motivo = str(respuesta.get("error_code") or "sin_transcripcion")
        return {"ok": False, "tipo": "video", "texto": "", "metodo": "youtube subtitle", "motivo": motivo}
    binario = binario or ("agent-reach" if lanzar else None)
    lectura_ar = F.llamar_agent_reach(["read", enlace], binario=binario, lanzar=lanzar)
    texto = "\n".join(
        str(item.get("texto") or item.get("title") or "")
        for item in (lectura_ar.get("items") or []) if isinstance(item, dict)
    ).strip()
    if lectura_ar.get("ok") and texto:
        return {"ok": True, "tipo": "pagina", "texto": texto, "metodo": "read", "motivo": ""}
    if ctx is None:
        return {"ok": False, "tipo": "pagina", "texto": "", "metodo": "read", "motivo": "sin_lector"}
    lecturas = F.leer_fuente({"urls_oficiales": [enlace]}, ctx)
    for lectura in lecturas.get("lecturas") or []:
        if lectura.get("ok") and lectura.get("texto"):
            return {"ok": True, "tipo": "pagina", "texto": _plano(lectura["texto"]),
                    "metodo": "read", "motivo": ""}
    return {"ok": False, "tipo": "pagina", "texto": "", "metodo": "read", "motivo": "sin_lectura"}


def resumir_por_reglas(segmentos: list[dict], max_palabras: int = 110) -> str:
    """Resumen extractivo corto: primeras ideas del texto, sin inventar nada."""
    elegidos, palabras = [], 0
    for seg in segmentos:
        if palabras >= max_palabras:
            break
        frase = seg["texto"]
        if frase not in elegidos:
            elegidos.append(frase)
            palabras += len(frase.split())
    return " ".join(elegidos)[:600]


def extraer_resonancias(segmentos: list[dict], enlace: str = "") -> list[dict]:
    """3–5 puntos de resonancia con cita textual y minuto o enlace; nada inventado."""
    usados, puntos = set(), []
    for nombre, patron, por_que in TEMAS:
        for indice, seg in enumerate(segmentos):
            if indice in usados or not patron.search(seg["texto"]):
                continue
            usados.add(indice)
            minuto = seg.get("minuto") or ""
            destino = enlace
            if enlace and seg.get("segundos") is not None:
                destino = "%s#t=%s" % (enlace, seg["segundos"])
            puntos.append({"tema": nombre, "con": "StarSeed OS", "por_que": por_que,
                           "cita": seg["texto"][:240], "minuto": minuto, "enlace": destino,
                           "datos_terceros": True})
            break
        if len(puntos) >= 5:
            break
    return puntos


def analizar_enlace(enlace, vinculo=None, *, lanzar=None, binario=None, ctx=None, resumir=None,
                    ahora=None) -> dict:
    """Análisis público del vídeo o página: resumen y resonancias con cita, o aviso sin inventar."""
    contenido = pedir_contenido(enlace, lanzar=lanzar, binario=binario, ctx=ctx)
    resultado = {
        "ok": bool(contenido.get("ok")), "enlace": str(enlace or ""), "tipo": contenido.get("tipo", "otro"),
        "tiene_transcripcion": False, "resumen": "", "resonancias": [],
        "fuentes": [{"url": str(enlace or ""), "metodo": contenido.get("metodo", "")}],
        "aviso": "", "datos_terceros": F.DATOS_TERCEROS, "datos_terceros_omitidos": 0,
        "generado": _fecha(ahora).isoformat(),
    }
    if not contenido.get("ok"):
        resultado["aviso"] = "sin transcripción disponible (%s): no se inventa nada" % contenido.get("motivo")
        return resultado
    segmentos, omitidos = _segmentos(contenido.get("texto", ""))
    resultado["datos_terceros_omitidos"] = omitidos
    resultado["tiene_transcripcion"] = bool(segmentos)
    if not segmentos:
        resultado["aviso"] = "sin transcripción disponible: no se inventa nada"
        return resultado
    resultado["resumen"] = str(resumir(segmentos) if resumir else resumir_por_reglas(segmentos))
    resultado["resonancias"] = extraer_resonancias(segmentos, resultado["enlace"])
    if len(resultado["resonancias"]) < 3:
        resultado["aviso"] = "pocas resonancias explícitas: no se inventan citas"
    return resultado


def construir_ficha(analisis: dict, vinculo: dict) -> dict:
    """Ficha pública del vínculo: resumen, citas y enlaces; nunca el texto íntegro (R6)."""
    return {
        "obj_id": str(vinculo.get("id") or ""),
        "nombre_publico": str(vinculo.get("nombre") or ""),
        "enlace": analisis.get("enlace", ""),
        "que_hacen": analisis.get("resumen", "")[:400],
        "resonancias": [
            {"con": p.get("con"), "por_que": p.get("por_que"),
             "cita_url": p.get("enlace") or analisis.get("enlace", "")}
            for p in analisis.get("resonancias") or []
        ],
        "contexto": {"tipo": analisis.get("tipo"), "tiene_transcripcion": analisis.get("tiene_transcripcion"),
                     "omitidos": analisis.get("datos_terceros_omitidos", 0)},
        "fuentes": analisis.get("fuentes") or [],
        "datos_terceros": analisis.get("datos_terceros", F.DATOS_TERCEROS),
        "generada": analisis.get("generado"),
    }


def guardar_analisis(analisis, vinculo, *, agregar_resono=None, anotar=None, guardar_ficha=None,
                     home=None, ahora=None) -> dict:
    """Guarda resonancias en el recuerdo y el resumen en la ficha del vínculo (CON1206E)."""
    vid = str((vinculo or {}).get("id") or "").strip()
    lista = str((vinculo or {}).get("lista") or "").strip()
    if not vid or not lista:
        raise ValueError("vínculo sin id o lista")
    if agregar_resono is None or anotar is None:
        import alcance_seguimiento as S
        agregar_resono = agregar_resono or S.agregar_resono
        anotar = anotar or S.anotar
    if guardar_ficha is None:
        import alcance_fichas as AF
        guardar_ficha = AF.guardar_ficha
    fecha = _fecha(ahora)
    guardadas = 0
    for punto in analisis.get("resonancias") or []:
        cita = punto.get("cita", "")
        if punto.get("minuto"):
            cita = "%s (%s)" % (cita, punto["minuto"])
        agregar_resono(vid, lista, punto.get("tema", ""), cita=cita, fecha=fecha, home=home)
        guardadas += 1
    nota = "Contexto de %s: %s" % (analisis.get("enlace", ""), (analisis.get("resumen") or "")[:300])
    anotar(vid, lista, nota, "contactos-contexto",
           proximo_paso="redactar el mensaje con estas resonancias", fecha=fecha, home=home)
    ficha = construir_ficha(analisis, vinculo)
    guardar_ficha(ficha, home=home)
    return {"ok": True, "resonancias": guardadas, "nota": True, "ficha": ficha}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Contexto de un vídeo o página para un vínculo")
    ap.add_argument("--enlace", required=True)
    ap.add_argument("--vinculo", required=True)
    ap.add_argument("--lista", required=True)
    ap.add_argument("--nombre", default="")
    ap.add_argument("--guardar", action="store_true")
    ap.add_argument("--home", default=None)
    args = ap.parse_args(argv)
    r = analizar_enlace(args.enlace)
    if args.guardar and r.get("ok"):
        r["guardado"] = guardar_analisis(
            r, {"id": args.vinculo, "lista": args.lista, "nombre": args.nombre}, home=args.home)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
