"""canal_direccion · el chat de diseño entrega el trabajo a la DIRECCIÓN de MetaGenesis (CAN1201G).

Contrato: `architecture/direccion-audiovisual-1201.md`. Maggasukha (01-12): «el canal de diseño sigue sin responder con
los directores y procesos multiagénticos completos de MetaGenesis, solo con archivos de NotebookLM… que es útil como
herramienta para que los agentes lo usen».

Qué decide este módulo (puro salvo `al_buzon`, que solo añade una línea a un archivo):
  · `es_regla_permanente(texto)`: SOLO cuando el mensaje EMPIEZA por «recuerda», «siempre», «a partir de ahora», «de
    ahora en adelante», «cada día» o «todos los días». El clasificador viejo (`por_reglas_permanente`) buscaba esas
    palabras en cualquier sitio y «para cada caso» convirtió dos pedidos de trabajo en «Preferencia guardada».
  · `es_pedido_de_trabajo(texto)`: aprobaciones, encargos y pedidos de producción («se aprueba», «desarrolla»,
    «hazlo con MetaGenesis», «#3 al #11», «guion», «storyboard»…). Un artefacto pedido a NotebookLM (audio, vídeo
    resumen, infografía, «del cuaderno») NO es trabajo de la dirección: sigue su camino.
  · `analizar_pedido(texto)`: casos (#n, «#3 al #11») y rango de etapas (00–09) que pide.
  · `tarjeta_entendi(...)`: la ÚNICA respuesta del bot a un pedido de trabajo.
  · `al_buzon(...)`: deja el pedido en el buzón del director audiovisual (A1:
    ~/.starseed/produccion/buzon-director.jsonl), que leen el director de la Mac por SSH y, sin Mac, el del A1.
"""
from __future__ import annotations

import json
import os
import re
import time
from typing import Any

BUZON = os.environ.get("STARSEED_BUZON_DIRECTOR") or os.path.expanduser("~/.starseed/produccion/buzon-director.jsonl")

_REGLA = re.compile(r"^\W*(recu[eé]rd(a|alo|en)?|siempre\b|a partir de ahora|de ahora en adelante|cada d[ií]a|todos los d[ií]as)",
                    re.I)
_TRABAJO = re.compile(
    r"\b(se aprueba|apruebo|aprobad[oa]s?|aprobamos|desarroll(a|ar|en|emos|o)|hazlo|h[aá]ganlo|haz (que|el|la|los|las|un|una)|"
    r"produc(e|ir|zcan)|prepar(a|ar|en)|cre(a|ar|en)\b|dise[nñ](a|ar|en)\b|escrib(e|ir)|encargo|metagenesis|"
    r"paso por paso|m[uú]ltiples agentes|multiagent|guion(es)?|storyboards?|bocetos?|plan de escenas|ficha y plan|"
    r"versiones|variantes|propuestas)\b", re.I)
_NOTEBOOKLM = re.compile(r"\b(notebook ?lm|cuaderno|podcast|audio resumen|resumen en audio|infograf[ií]a|v[ií]deo resumen|"
                         r"mapa mental|flashcards|quiz)\b", re.I)
_RANGO_CASOS = re.compile(r"#\s*(\d{1,3})\s*(?:al|a|hasta(?: el)?|-|–)\s*#?\s*(\d{1,3})", re.I)
_CASO = re.compile(r"#\s*(\d{1,3})\b")
_ETAPA = re.compile(r"\b0?([0-9])\s+(ficha|guion|storyboard|plan de escenas|bocetos|referencias|assets|higgsfield|montaje|"
                    r"publicaci[oó]n)", re.I)
_NOMBRE_ETAPA = {"ficha": 0, "guion": 1, "storyboard": 2, "plan de escenas": 3, "bocetos": 4, "referencias": 5,
                 "assets": 6, "higgsfield": 7, "montaje": 8, "publicacion": 9}


def es_regla_permanente(texto: str) -> bool:
    return bool(_REGLA.match(str(texto or "")))


def es_pedido_de_trabajo(texto: str) -> bool:
    t = str(texto or "").strip()
    if len(t) < 12 or t.startswith("/"):
        return False
    if re.match(r"^\W*#\s*\d{1,3}\s*[:.,-]?\s*(s[ií]|ok|no|pausa|cambios?|aprobar [ab])\b", t, re.I):
        return False  # decisión de un caso: la anota registrar_decisiones
    if _NOTEBOOKLM.search(t) and not re.search(r"metagenesis|agentes|director", t, re.I):
        return False
    if es_regla_permanente(t):
        return False
    return bool(_TRABAJO.search(t))


def analizar_pedido(texto: str) -> dict[str, Any]:
    t = str(texto or "")
    casos: list[int] = []
    for a, b in _RANGO_CASOS.findall(t):
        a, b = int(a), int(b)
        if 0 < a <= b <= 200:
            casos += list(range(a, b + 1))
    for n in _CASO.findall(_RANGO_CASOS.sub(" ", t)):
        casos.append(int(n))
    casos = sorted(set(c for c in casos if 0 < c <= 200))
    etapas = []
    for num, nombre in _ETAPA.findall(t):
        clave = nombre.lower().replace("ó", "o")
        etapas.append(_NOMBRE_ETAPA.get(clave, int(num)))
    if not etapas:  # sin etapas numeradas, se leen por su nombre («el guion y el storyboard»)
        bajo = t.lower().replace("ó", "o")
        etapas = [k for nombre, k in _NOMBRE_ETAPA.items() if re.search(r"\b%s" % nombre, bajo)]
    rango = (min(etapas), max(etapas)) if etapas else (0, 3)
    return {"casos": casos, "etapas": list(range(rango[0], rango[1] + 1))}


def resumen_casos(casos: list[int]) -> str:
    if not casos:
        return "un taller propio para este pedido"
    if len(casos) > 2 and casos == list(range(casos[0], casos[-1] + 1)):
        return "del #%d al #%d" % (casos[0], casos[-1])
    return ", ".join("#%d" % c for c in casos)


def tarjeta_entendi(texto: str, analisis: dict[str, Any]) -> str:
    """La única respuesta del bot a un pedido de trabajo (texto plano: el bot no usa HTML)."""
    resumen = re.sub(r"\s+", " ", str(texto or "")).strip()
    resumen = resumen[:160] + ("…" if len(resumen) > 160 else "")
    etapas = analisis.get("etapas") or [0, 1, 2, 3]
    return ("📝 Entendí: «%s»\n\n"
            "Lo hace la dirección de MetaGenesis: %s, etapas %02d a %02d. Cada etapa es un taller de varios agentes "
            "(investigación con NotebookLM como herramienta, tres versiones, crítica de otro modelo y versión final), "
            "con la Mac, el A1 y la Maggabox.\n"
            "Cada entrega va a su carpeta de Drive y a tu capa de la Maggabox; te aviso aquí por caso."
            % (resumen, resumen_casos(analisis.get("casos") or []), etapas[0], etapas[-1]))


def al_buzon(texto: str, origen: str, pid: Any = None, motivo: str = "", ruta: str | None = None) -> dict[str, Any]:
    """Añade el pedido al buzón del director. Devuelve el registro escrito."""
    ruta = ruta or BUZON
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    reg = {"id": "buz-%d-%s" % (int(time.time() * 1000), str(pid or "")[-8:]), "t": time.time(), "pid": pid,
           "texto": str(texto or "")[:6000], "origen": origen, "motivo": str(motivo or "")[:300],
           "analisis": analizar_pedido(texto), "estado": "nuevo"}
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    return reg


MARCA_BREVE = os.path.expanduser("~/.starseed/produccion/contexto-marca-breve.md")


def contexto_marca(ruta: str | None = None, tope: int = 1800) -> str:
    """La identidad breve de StarSeed (filosofía, principios y públicos) que deja el director audiovisual cada día, para
    que las respuestas del bot hablen con la voz y el sistema de diseño de StarSeed. "" si aún no está."""
    try:
        with open(ruta or MARCA_BREVE, encoding="utf-8") as f:
            return f.read()[:tope]
    except OSError:
        return ""


def leer_buzon(ruta: str | None = None) -> list[dict[str, Any]]:
    fuera = []
    try:
        with open(ruta or BUZON, encoding="utf-8") as f:
            for linea in f:
                try:
                    fuera.append(json.loads(linea))
                except ValueError:
                    continue
    except OSError:
        pass
    return fuera
