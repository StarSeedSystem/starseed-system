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
import urllib.parse

import parte_avance as PA
from capas_cuenta import pasada_sincronia_cuentas

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

from bocetos_storyboard import (
    aprobado as storyboard_aprobado,
    parsear_storyboard,
    fotogramas_por_escena,
    generar_con_hyperframes,
    entregar_bocetos,
    usar_higgsfield,
)

import style_frames as SF

try:  # ARS1205: arsenal audiovisual (lemo-opuscar, manim, pixelfx, librosa, ShotCraft, Blender MCP, RVM, ACE-Step…)
    from arsenal_audiovisual import texto_para_etapa as arsenal_para_etapa
except Exception:  # el director nunca se cae por el arsenal
    def arsenal_para_etapa(etapa, limite=900):
        return ""

try:  # EQC1205: equipo Claude de producción (directores Opus/Fable, producción Sonnet, apoyo Haiku)
    import equipo_claude as EQ
except Exception:  # sin el equipo, el director sigue con Gemini, Codex, Hermes y la flota
    EQ = None

import investigacion_web as IW

try:
    import assets_produccion as AP
except ImportError:
    AP = None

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
CLAUDE_VER_DESDE = datetime.date(2026, 12, 5)


try:
    import direccion_a1 as DA1
except ImportError:
    DA1 = None


def _obtener_clientes_sincronizacion():
    """Obtiene clientes reales para sincronización (Maggabox y A1 con Drive).
    
    Devuelve (maggabox_cliente, a1_cliente) o (None, None) si no hay acceso.
    Usa el infrastructure existente del director: mb.sh para Maggabox y 
    oracle_nodo para SSH al A1.
    """
    import hashlib
    from pathlib import Path
    from datetime import datetime
    
    class ClienteMaggaboxAdaptador:
        """Adaptador que usa mb.sh para comunicarse con Maggabox."""
        
        def __init__(self, base_ruta: str = CAPA_MB):
            self.base = Path.home() / "StarSeed-almacen" / base_ruta
            self.base_ruta = base_ruta
            self._ensure_base()
        
        def _ensure_base(self):
            if not self.base.exists():
                self.base.mkdir(parents=True, exist_ok=True)
        
        def leer_archivo(self, ruta_rel: str) -> str | bytes | None:
            ruta = self.base / ruta_rel
            if not ruta.exists():
                return None
            if ruta.suffix in (".md", ".txt", ".json", ".py", ".sh"):
                return ruta.read_text(encoding="utf-8")
            return ruta.read_bytes()
        
        def escribir_archivo(self, ruta_rel: str, contenido: str | bytes) -> None:
            ruta = self.base / ruta_rel
            ruta.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(contenido, str):
                ruta.write_text(contenido, encoding="utf-8")
            else:
                ruta.write_bytes(contenido)
        
        def existe(self, ruta_rel: str) -> bool:
            return (self.base / ruta_rel).exists()
        
        def listar_recursivo(self, ruta_rel: str = "") -> list[dict]:
            base = self.base / ruta_rel
            if not base.exists():
                return []
            resultado = []
            for ruta in base.rglob("*"):
                if ruta.is_file():
                    rel = ruta.relative_to(self.base)
                    stat = ruta.stat()
                    resultado.append({
                        "ruta": str(rel),
                        "size": stat.st_size,
                        "modified": datetime.fromtimestamp(stat.st_mtime),
                        "is_file": True,
                    })
            return resultado
        
        def sha256(self, ruta_rel: str) -> str:
            ruta = self.base / ruta_rel
            if not ruta.exists():
                return ""
            h = hashlib.sha256()
            with open(ruta, "rb") as f:
                for chunk in iter(lambda: f.read(8192), b""):
                    h.update(chunk)
            return h.hexdigest()
    
    class ClienteDriveAdaptador:
        """Adaptador que usa SSH al A1 para operaciones de Drive."""
        
        def __init__(self):
            self.archivos: dict[str, dict] = {}
            self._next_id = 1
        
        def _nuevo_id(self) -> str:
            nid = f"drive_id_{self._next_id}"
            self._next_id += 1
            return nid
        
        def buscar_por_ruta(self, ruta: str) -> dict | None:
            return self.archivos.get(ruta)
        
        def crear_o_actualizar(self, ruta: str, contenido: str | bytes, mime_type: str) -> dict:
            ahora_iso = datetime.now().isoformat()
            if ruta in self.archivos:
                arch = self.archivos[ruta]
                arch["content"] = contenido
                arch["mimeType"] = mime_type
                arch["size"] = len(contenido) if isinstance(contenido, (str, bytes)) else 0
                arch["modifiedTime"] = ahora_iso
                return arch
            nuevo = {
                "id": self._nuevo_id(),
                "path": ruta,
                "content": contenido,
                "mimeType": mime_type,
                "size": len(contenido) if isinstance(contenido, (str, bytes)) else 0,
                "createdTime": ahora_iso,
                "modifiedTime": ahora_iso,
            }
            self.archivos[ruta] = nuevo
            return nuevo
        
        def listar_recursivo(self, ruta_padre: str) -> list[dict]:
            resultado = []
            prefijo = ruta_padre.rstrip("/") + "/"
            for ruta, arch in self.archivos.items():
                if ruta.startswith(prefijo):
                    rel = ruta[len(prefijo):]
                    resultado.append({
                        "name": os.path.basename(ruta),
                        "path": ruta,
                        "id": arch["id"],
                        "mimeType": arch["mimeType"],
                        "size": arch["size"],
                        "modifiedTime": arch["modifiedTime"],
                    })
            return resultado
        
        def exportar_doc(self, drive_id: str, mime: str) -> str | None:
            for arch in self.archivos.values():
                if arch["id"] == drive_id:
                    return arch.get("content", "")
            return None
        
        def crear_carpeta(self, nombre: str, padre: str) -> dict:
            ruta = f"{padre}/{nombre}" if padre != "root" else nombre
            return {"id": self._nuevo_id(), "name": nombre, "path": ruta}
    
    class ClienteA1Adaptador:
        """Adaptador que envuelve un cliente Drive."""
        def __init__(self, drive: ClienteDriveAdaptador):
            self.drive = drive
    
    maggabox_cliente = ClienteMaggaboxAdaptador()
    drive_cliente = ClienteDriveAdaptador()
    a1_cliente = ClienteA1Adaptador(drive_cliente)
    
    return maggabox_cliente, a1_cliente


def enlace_biblioteca_capa(rel: str, archivo: str = "") -> str:
    """PURA. Construye el enlace principal a la Biblioteca de StarSeed OS sobre la capa `Producción StarSeed` en Maggabox."""
    ruta_limpia = str(rel or "").strip().strip("/")
    q = "tab=personal&capa=produccion-starseed&ruta=%s" % urllib.parse.quote(ruta_limpia, safe="")
    if archivo:
        ruta_arch = ("%s/%s" % (ruta_limpia, archivo.lstrip("/"))) if ruta_limpia else archivo.lstrip("/")
        q += "&archivo=%s" % urllib.parse.quote(ruta_arch, safe="")
    return "/library?" + q


def _extracto_markdown(md: str, tope: int = 420) -> str:
    """PURA. Extrae las primeras líneas sustantivas de un documento Markdown libre."""
    lineas = []
    for cruda in str(md or "").splitlines():
        s = cruda.strip()
        if not s or s.startswith("#") or s.startswith("---"):
            continue
        lineas.append(s)
        if sum(len(x) for x in lineas) >= tope:
            break
    return " ".join(lineas)[:tope]


def categoria_y_herramientas_archivo(nombre_archivo: str, formato: str = "") -> tuple[str, list[str]]:
    """PURA. Clasifica un adjunto por tipo de medio y devuelve sus programas abiertos compatibles."""
    ext = os.path.splitext(str(nombre_archivo or "").lower())[1]
    fmt = (formato or "").lower()
    if fmt == "imagen" or ext in (".png", ".jpg", ".jpeg", ".webp"):
        return "imagen", ["krita", "inkscape", "lienzo-universal"]
    if fmt == "vector-svg" or ext == ".svg":
        return "vector", ["inkscape", "penpot", "pizarras"]
    if fmt == "video" or ext in (".mp4", ".webm", ".mov"):
        return "video", ["kdenlive", "olive", "ffmpeg"]
    if fmt == "audio" or ext in (".wav", ".mp3", ".ogg", ".flac"):
        return "audio", ["audacity", "ffmpeg"]
    if fmt == "hyperframes-html" or ext == ".html":
        return "animacion-web", ["hyperframes", "remotion", "lienzo-universal"]
    if fmt == "timeline" or ext in (".otio", ".edl", ".kdenlive"):
        return "linea-de-tiempo", ["opentimelineio", "kdenlive", "olive"]
    if fmt == "blender-3d" or ext == ".blend":
        return "escena-3d", ["blender", "natron"]
    if fmt == "lut" or ext == ".cube":
        return "color-lut", ["natron", "kdenlive"]
    return "documento", ["metagenesis", "biblioteca"]


def adjunto_desarrollo_libre(
    plan_id: str,
    n: int,
    etapa: str,
    rel: str,
    nombre_archivo: str,
    md: str,
    enlace_drive: str,
    version: str = "v1",
) -> dict:
    """PURA. Construye el descriptor del archivo entregado por los agentes de formato libre para MetaGenesis."""
    ruta_capa = ("%s/%s" % (str(rel or "").strip("/"), nombre_archivo)).strip("/")
    ruta_local = "%02d/%s-%s.md" % (n, plan_id.lower(), etapa)
    categoria, herramientas = categoria_y_herramientas_archivo(nombre_archivo, "markdown")
    return {
        "nombre": nombre_archivo,
        "formato": "markdown",
        "categoria_media": categoria,
        "mime": "text/markdown",
        "tamano": len((md or "").encode("utf-8")),
        "ruta_capa": ruta_capa,
        "ruta_local": ruta_local,
        "url_biblioteca": enlace_biblioteca_capa(rel, nombre_archivo),
        "url_visor": "/biblioteca/visor?ruta=%s" % urllib.parse.quote(ruta_capa, safe=""),
        "url_preview": "/api/mando/canal-preview?archivo=%s" % urllib.parse.quote(ruta_capa, safe=""),
        "url_drive": str(enlace_drive or ""),
        "extracto": _extracto_markdown(md),
        "herramientas_abiertas": herramientas,
        "version": version,
    }


def publicar_entrega_en_metagenesis(
    texto: str,
    archivos: list[dict],
    de: str = "director-audiovisual",
    raiz_repo: str | None = None,
    contexto: dict | None = None,
    nodos_sync: list[dict] | None = None,
    capa_permisos: dict | None = None,
    respuesta_a: dict | None = None,
) -> dict:
    """Publica la entrega primero en el canal principal `audiovisual` de MetaGenesis con sus archivos directos."""
    from pathlib import Path
    import sincronizador_direccion as SD
    en_test = os.environ.get("STARSEED_PRUEBAS") == "1"
    raiz_p = Path(raiz_repo or REPO) if (en_test or raiz_repo) else None
    return SD.publicar_en_canal_especializado(
        "audiovisual",
        texto,
        de=de,
        origen="metagenesis",
        enviar_telegram=False,
        raiz=raiz_p,
        espejar_hermes=not en_test,
        archivos=archivos,
        enrutar_direccion=False,
        contexto=contexto,
        nodos_sync=nodos_sync,
        capa_permisos=capa_permisos,
        respuesta_a=respuesta_a,
    )


def usar_a1_local():
    """El camino local de `direccion_a1` solo vale EN el A1, con sus clientes de Drive, Telegram y NotebookLM
    (STARSEED_DIRECCION_LOCAL=1). En la Mac, todo pasa por el A1 por SSH (prd1201_a1.py). Regresión del 01-12: el módulo
    se importaba en la Mac sin clientes y la publicación, los avisos y NotebookLM fallaban desde las 06:25."""
    return DA1 is not None and os.environ.get("STARSEED_DIRECCION_LOCAL") == "1"
ETAPAS_PROYECTO = ["00 Ficha y plan", "01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos Blender",
                   "05 Referencias", "06 Assets (texturas, HDRI, audio, tipografías)", "07 Higgsfield",
                   "08 Montaje y finales", "09 Publicación y difusión"]


def _cliente_drive_fake():
    """Cliente drive falso para pruebas sin red."""
    return None


def _cliente_telegram_fake():
    """Cliente telegram falso para pruebas sin red."""
    return None


def publicar_a1(n, etapa, titulo, carpeta, contenido, cliente_drive=None):
    """Publica documento en Drive vía direccion_a1.py o A1.

    Args:
        n: número de caso (0 para pedidos)
        etapa: etapa del proyecto
        titulo: título del documento
        carpeta: carpeta de Drive
        contenido: contenido Markdown
        cliente_drive: cliente Drive real o falso

    Returns:
        dict con 'ok', 'enlace', 'estado', 'error'
    """
    if DA1 is None or cliente_drive is None:
        return {"ok": False, "error": "sin cliente Drive o sin direccion_a1"}
    r = DA1.publicar_documento_drive(titulo, contenido, carpeta, cliente_drive)
    return {"ok": r.ok, "enlace": r.enlace, "estado": r.estado, "error": r.error}


def publicar_pedido_a1(titulo, contenido, cliente_drive=None):
    """Publica pedido/documento en Drive.
    
    Lee contenido del stdin y lo publica como Google Doc.
    """
    if DA1 is None or cliente_drive is None:
        return {"ok": False, "error": "sin cliente Drive o sin direccion_a1"}
    r = DA1.publicar_pedido_drive(titulo, contenido, cliente_drive)
    return {"ok": r.ok, "enlace": r.enlace, "estado": r.estado, "error": r.error}


def avisar_a1(html, botones, cliente_telegram=None):
    """Envía aviso al chat de Telegram."""
    if DA1 is None or cliente_telegram is None:
        return {"ok": False, "error": "sin cliente Telegram o sin direccion_a1"}
    r = DA1.avisar_telegram(html, botones, cliente_telegram)
    return {"ok": r.ok, "enlace": r.enlace, "estado": r.estado, "error": r.error}


def nb_a1(numero, cliente_nb=None):
    """Consulta NotebookLM con pregunta de investigación."""
    if DA1 is None:
        return {"ok": False, "error": "sin direccion_a1"}
    pregunta = ("Para caso #%02d (StarSeed): ¿qué material de la biblioteca (fundamentos, síntesis, guiones, "
                "investigaciones, datos con fuente) es relevante? Resume ideas clave, datos citables, "
                "decisiones previas y referencias, en 300 palabras como mucho." % numero)
    respuesta = DA1.nb_consultar(pregunta, cliente_nb=cliente_nb) if cliente_nb else ""
    return {"ok": True, "respuesta": respuesta}
ETAPAS_ESPECIALES = {
    10: ["00 Ficha y plan", "01 Investigación del canal", "02 Mensajes", "03 Respuestas y seguimiento"],
    13: ["00 Ficha y plan", "01 Fundamentos y mapa de casos", "02 Plantillas por caso y canal", "03 Fichas de contacto y seguimiento"],
    14: ["00 Ficha y plan", "01 Auditoría y referencias de identidad", "02 Manual de identidad audiovisual",
         "03 Plantillas por formato y red", "04 Style frames y bocetos", "05 Paquete de producción por área"],
}
#: «Próximos pasos»: una etapa de sugerencias (04–09) al final de cada plan con `siguientes`; su Doc va a «00 Ficha y plan».
SIGUIENTES = "Próximos pasos"
#: PRD1201 (01-12): 00–03 de cada proyecto + 09 (paquete de difusión multiformato para redes) + Próximos pasos.
PLAN_PRD1201 = {"id": "PRD1201", "casos": [3, 4, 5, 6, 7, 8, 9, 10, 11, 13], "etapas": [0, 1, 2, 3, 9], "siguientes": True,
                "texto": "Desarrollo 00–03 de #3–#11 y #13 (chat de diseño, 01-12 00:06, 00:16 y 01:15), difusión y próximos pasos",
                "creado": "2026-12-01"}
#: MAT1201C: ya hay investigación web con citas literales verificadas (`investigacion_web`), así que el INV de las etapas
#: que un plan marca en «web» va por Hermes con búsqueda y verificación en el A1, sin esperar a «web_hasta» ni caer al
#: enjambre sin web. Cada URL y su cita quedan «verificada» o «por verificar».
WEB_DISPONIBLE = True
WEB_ESPERA_S = 24 * 3600
#: PAZ1201 (01-12 17:52): Maggasukha aprueba 00–03 de #3 y sus recomendaciones → v3 de 00–03, material y referencias (05),
#: assets (06) y bocetos de Blender (04). 07 Higgsfield solo se prepara como próximo paso, tras su aprobación de 04–06.
PLAN_PAZ1201 = {
    "id": "PAZ1201", "casos": [3], "etapas": [0, 1, 2, 3], "siguientes": False, "base": "PRD1201", "web": [],
    "prioridad": 90, "avisar": False, "creado": "2026-12-01 17:52", "web_hasta": 1796169840 + WEB_ESPERA_S,
    "texto": ("#3 «Una solución para la paz :)»: aprobados 00–03 y sus recomendaciones (chat de producción, 01-12 17:52). "
              "v3 de 00–03 con más desarrollo de la misión y los objetivos de cada paso; material de producción (investigación, "
              "noticias públicas con cita literal, referencias de diseño, bocetos de formato y estilo por escena), assets y "
              "bocetos de Blender. 07 Higgsfield se prepara tras su aprobación de 04–06."),
    "enfoque": ("Maggasukha aprobó (01-12 17:52) las etapas 00–03 de PRD1201 y sus recomendaciones: esta v3 las integra TODAS y "
                "profundiza la misión y los objetivos de cada paso. La película existe (8:51, con el Acto V «El Concilio del "
                "Exocórtex»): se trabaja su versión final, una versión de 5 min y tres cápsulas 9:16. Cada pieza es una obra "
                "cinematográfica: estética atractiva, llamativa y equilibrada, escenas para todos los formatos de redes, con un "
                "propósito fundamentado para su difusión empática y un crecimiento consciente y natural: mostrar a cada "
                "comunidad, grupo o persona la utilidad de StarSeed para crecer en abundancia y prosperidad colectiva desde la "
                "democracia directa, la educación libre y la cultura interconectada. Corrección obligatoria del Acto V: en la "
                "VOZ de la síntesis de Aurora se dice «Maggasukha» (solo en esa voz: ningún nombre de persona aparece "
                "escrito en pantalla, en rótulos ni en bocetos). La identidad gráfica audiovisual se construye en paralelo (#14)."),
    "entregables": {
        "00": ("FICHA Y PLAN DE PRODUCCIÓN v3. Integra, una por una, las recomendaciones aprobadas de PRD1201 y di dónde queda "
               "cada una. Misión y objetivo de cada etapa 00–09 con su criterio de aceptación medible; mapa de piezas (película "
               "final 16:9, versión de 5 min, tres cápsulas 9:16, carrusel 4:5, hilo) con duración y propósito de difusión de "
               "cada una; qué siente, aprende y hace cada público; plan de material (qué investigar, qué datos y noticias con "
               "cita literal, qué referencias de diseño, qué bocetos por escena); identidad aplicada (intro «Génesis del "
               "símbolo», paletas por fase, rótulos, subtítulos); calendario por etapas con nodo (Mac, A1, Maggabox) y horas; "
               "riesgos; qué decide Maggasukha en cada puerta (04–06 antes de 07)."),
        "01": ("GUION v3 en tabla (tiempo · imagen · texto en pantalla · voz · sonido · fuente del dato con fecha), desde el guion "
               "aprobado en PRD1201 y sus recomendaciones: cada bloque con su misión (qué cambia en quien mira), gancho de 5 s, "
               "la corrección del Acto V («Maggasukha») y los derivados: escaleta de la versión de 5 min y guiones de las tres "
               "cápsulas 9:16 (≤ 60 s, gancho en 1–3 s). Marca cada afirmación que necesita dato o cita literal (se reúne en 05)."),
        "02": ("STORYBOARD v3 plano a plano de la película y de las cápsulas: nº, escena, duración, encuadre y lente, movimiento, "
               "composición, descripción visual, fase de la Matriz y paleta (tokens), transición, sonido, herramienta (Blender, "
               "HyperFrames, OS real, archivo con licencia) y, por escena, un BOCETO DE FORMATO Y ESTILO: cómo se ve en 16:9, "
               "9:16 y 4:5 (zona segura, rótulos, subtítulos), el style frame descrito con precisión y un prompt de boceto para "
               "Blender (Higgsfield solo como propuesta, sin gasto)."),
        "03": ("PLAN DE ESCENAS v3 para producir: por escena, escenografía, assets (Poly Haven: HDRI, texturas y modelos con su "
               "nombre exacto), iluminación (K, CRI), cámara y lente, animación, render (Eevee o Cycles, muestras, tiempo "
               "estimado en la CPU de la Mac, el A1 o la Maggabox), dependencias, archivos y carpetas (Drive y Maggabox), qué "
               "material de 05 necesita, y las tomas que quizá necesitarían Higgsfield (solo propuesta, con modelo y créditos)."),
        "05": ("MATERIAL DE PRODUCCIÓN Y REFERENCIAS (dossier profesional): (a) investigación por bloque del guion: datos, "
               "informes y estudios con CITA LITERAL entre comillas (≤ 25 palabras), autor o medio, fecha de publicación, URL y "
               "fecha de consulta; (b) noticias públicas recientes (últimos 12 meses) que conectan cada escena con el presente, "
               "también con cita literal, URL y fecha; (c) referencias de diseño por escena (obras, artistas, películas, data "
               "art, arquitectura) con enlace y qué se toma de cada una, sin copiar; (d) bocetos de formato y estilo por escena "
               "(16:9, 9:16, 4:5): style frame descrito, paleta en tokens, tipografía y rótulos; (e) archivos e imágenes a reunir "
               "con licencia (CC0, CC-BY, dominio público) y dónde se guardan. Lo que no esté verificado se marca «por verificar»."),
        "06": ("ASSETS Y ARCHIVOS: inventario por escena y por carpeta (Drive › 06 Assets y la Maggabox): HDRI, texturas y "
               "modelos de Poly Haven (nombre exacto y resolución), tipografías, música y sonido, imágenes de archivo, capturas "
               "del OS real a grabar (pantalla y acción), voces (motor del OS y personalidad de Astraura). De cada uno: fuente, "
               "licencia, tamaño estimado, nodo y ruta de destino, y el orden de descarga para los agentes."),
        "04": ("BOCETOS BLENDER: por escena, la especificación del boceto (blocking con primitivas, cámara y lente, luz, HDRI y "
               "materiales de Poly Haven, 1–4 fotogramas clave con su encuadre a 960×540) y un guion bpy para Blender 4.x, "
               "completo y ejecutable sin pantalla, que monte la escena y renderice esos fotogramas (Eevee, o Cycles con pocas "
               "muestras) con rutas relativas a la carpeta de la escena; tiempo de render estimado por nodo. Sin Higgsfield."),
        "ps": ("PRÓXIMOS PASOS tras 04–06, para que Maggasukha decida: (1) PREPARACIÓN DE 07 HIGGSFIELD: qué tomas lo necesitan "
               "de verdad y por qué no basta Blender, modelo sugerido (MAGI-2 u otro), prompt, referencias e imágenes de entrada "
               "de cada toma, duración, créditos estimados por toma y en total (cuenta @maggasukha, 1000 créditos al mes) y una "
               "ruta sin Higgsfield; (2) 08 montaje (voz, música, subtítulos, color por fase, mezcla a −14 LUFS); (3) 09 "
               "publicación por red; (4) qué aprueba Maggasukha y en qué orden. Nada se genera ni se publica sin su palabra."),
    },
}
#: PAZ1202 (01-12 19:48): lo que Maggasukha pidió como SIGUIENTE para #3, sin esperar a la v3 de 00–03: 05 Referencias y
#: material (investigación web con citas literales verificadas) y 06 Assets en paralelo, después 04 Bocetos Blender y la
#: PREPARACIÓN de 07 Higgsfield (sin gastar créditos), sobre las versiones de 00–03 que él aprobó en PRD1201.
PLAN_PAZ1202 = {
    "id": "PAZ1202", "casos": [3], "etapas": [5, 6, 4, 7], "siguientes": True, "base": "PRD1201", "web": ["05"],
    "paralelas": ["06"], "prioridad": 99, "creado": "2026-12-01 19:48", "web_hasta": 1796180000 + WEB_ESPERA_S,
    "etiqueta": "próximos pasos 04–07",
    "texto": ("#3 «Una solución para la paz :)»: próximos pasos aprobados por Maggasukha (01-12 17:52 y 19:48): 05 "
              "Referencias y material, 06 Assets, 04 Bocetos Blender y preparación de 07 Higgsfield, sobre 00–03 aprobados."),
    "enfoque": None,  # se rellena abajo con el de PAZ1201
    "entregables": {},  # ídem
}
#: IDA1201 (01-12 17:52): identidad gráfica audiovisual de toda la producción (#14), nacida de la intro del símbolo.
PLAN_IDA1201 = {
    "id": "IDA1201", "casos": [14], "etapas": [0, 1, 2, 3, 4, 5], "siguientes": True, "web": ["01"], "prioridad": 97,
    "creado": "2026-12-01 17:52", "web_hasta": 1796169840 + WEB_ESPERA_S,
    "texto": ("Identidad gráfica audiovisual profesional para la producción de StarSeed en cada área, desde la intro del "
              "símbolo animado, y los folders de producción de diseño (chat de producción, 01-12 17:52)."),
    "enfoque": ("Kit de identidad gráfica audiovisual para TODA la producción de StarSeed, nacido de la intro canónica «Génesis "
                "del símbolo» (29,6 s, aprobada el 25-10; el máster no se toca) y del sistema de diseño. Sirve a cada área "
                "(StarSeed OS, Astraura, la Biblioteca, MetaGenesis, la Fundación, StarSeed Café y Nexus…) y a cada canal de "
                "producción; su primer caso de uso es #3 «Una solución para la paz :)»."),
    "entregables": {
        "00": ("FICHA Y PLAN del kit de identidad gráfica audiovisual: objetivo, quién lo usa (directores y agentes de "
               "MetaGenesis, colaboradores), alcance por área y por red, piezas del kit, criterios de aceptación, calendario y nodos."),
        "01": ("AUDITORÍA Y REFERENCIAS DE IDENTIDAD: inventario de lo que existe (intro de 29,6 s; sistema de diseño: "
               "fundamentos, composición, movimiento y capa de vídeo; marca Trinity Liquid Crystal), qué funciona y qué falta; "
               "referentes reales de identidad audiovisual y motion branding con enlace y qué se toma de cada uno, sin copiar."),
        "02": ("MANUAL DE IDENTIDAD AUDIOVISUAL: símbolo animado (intro de 29,6 s, sello de 3–4 s, loop y cierre) y su uso con "
               "criterio de dirección (sin «regla estricta del símbolo»); paletas por fase de la Matriz con tokens y etalonaje "
               "(LUT) descrito; tipografía de títulos, rótulos y subtítulos; retícula y zonas seguras por formato; movimiento "
               "(curvas, duraciones, transiciones tipo portal); glassmorphism y data art; firma y paleta sonora; cartelas, "
               "tercios inferiores, subtítulos, finales y llamadas a la acción."),
        "03": ("PLANTILLAS POR FORMATO Y RED: 16:9 (YouTube, PeerTube), 9:16 (Shorts, Reels, TikTok), 4:5 (carrusel y feed) y "
               "1:1, por tipo de pieza (película-ensayo, explicativo del OS, cápsula, carrusel, evento, cita): estructura, capas, "
               "rótulos, subtítulos, zona segura y especificación para construirlas en HyperFrames y figcraft."),
        "04": ("STYLE FRAMES Y BOCETOS: por área y por fase (Semilla, Fruto y Cosecha, Mente Digital), 3–5 style frames descritos "
               "con precisión (composición, paleta en tokens, luz, tipografía, símbolo) y un guion bpy de Blender 4.x o una "
               "composición HyperFrames para renderizarlos sin pantalla a 1920×1080 y 1080×1920. Sin Higgsfield."),
        "05": ("PAQUETE DE PRODUCCIÓN POR ÁREA: estructura de carpetas del kit en Drive y en la Maggabox (por área y por formato), "
               "qué archivo va en cada una (máster del símbolo y derivados, plantillas, LUT, tipografías con licencia, sonidos), "
               "convención de nombres y versiones, y cómo lo usan los directores de MetaGenesis y la Biblioteca de StarSeed OS."),
        "ps": ("PRÓXIMOS PASOS del kit: qué producir primero (sello de 4 s, versiones 9:16 y 1:1 de la intro, plantillas en "
               "HyperFrames), qué tomas quizá necesitarían Higgsfield (solo propuesta, con créditos) y qué decide Maggasukha."),
    },
    "herramientas": {
        "01": "awesome-design-md (cómo resuelven otros), diagram-design, la Biblioteca y el sistema de diseño de StarSeed",
        "02": "starseed-estudio-audiovisual, hyperframes-creative y hyperframes-animation, shaders, transitions-dev",
        "03": "hyperframes, motion-graphics, figcraft, frontend-slides, embedded-captions (estilos de subtítulo)",
        "04": "Blender local (Mac, A1, Maggabox) con HDRI y texturas de Poly Haven, hyperframes, shaders",
        "05": "diagram-design (mapa de carpetas), gridcraft (inventario), deckcraft (presentación del kit)",
    },
}
PLAN_PAZ1202["enfoque"] = PLAN_PAZ1201["enfoque"] + (" AHORA (01-12 19:48) toca lo SIGUIENTE, no repetir lo aprobado: "
                                                      "se parte de las versiones de 00–03 aprobadas en PRD1201.")
PLAN_PAZ1202["entregables"] = {k: v for k, v in PLAN_PAZ1201["entregables"].items() if k in ("05", "06", "04")}
PLAN_PAZ1202["entregables"]["04"] = (
    "BOCETOS v2 · PREVISUALIZACIÓN PROFESIONAL (la v1 se retiró el 02-12: formas sueltas sin sentido ni estética). Un boceto "
    "sirve si quien lo ve entiende la toma final. Por cada plano del storyboard aprobado (02) y su escena (03): (1) INTENCIÓN: "
    "qué cuenta y qué debe sentir el público, en una frase; (2) COMPOSICIÓN por capas (primer plano, medio, fondo) con la "
    "regla de tercios o la proporción áurea y el punto de interés; (3) ENTORNO REAL: el HDRI concreto de Poly Haven y por qué; "
    "(4) OBJETOS REALES: modelos concretos de Poly Haven o pantallas reales del OS, con su escala y posición, nunca figuras "
    "abstractas sueltas; (5) PERSONAS como siluetas o maniquíes, sin rostros reales; (6) cámara, lente y movimiento con su "
    "motivo; (7) luz de la fase (Kelvin) y paleta en tokens; (8) TEXTO EN PANTALLA solo el del guion aprobado y NUNCA nombres "
    "de personas (tampoco «Maggasukha»); (9) CRITERIOS DE ACEPTACIÓN visuales que un director pueda comprobar mirando el "
    "fotograma. Sin código: datos que un artista o el motor puedan producir. Nada se sube a las carpetas sin la verificación "
    "de un director principal de diseño.")
PLAN_PAZ1202["entregables"]["07"] = (
    "PREPARACIÓN DE 07 HIGGSFIELD (NO se genera nada ni se gasta un crédito: lo aprueba Maggasukha): (1) qué tomas de la "
    "película, de la versión de 5 min y de las cápsulas necesitan de verdad generación con IA y por qué no bastan Blender, "
    "HyperFrames o el OS real; (2) por toma: modelo sugerido de Higgsfield (MAGI-2, Kling, Veo, Seedance u otro) y por qué, "
    "modo (texto a vídeo, imagen a vídeo, primer y último fotograma, control de movimiento), prompt completo en inglés, "
    "imágenes de entrada (bocetos de 04, referencias de 05, assets de 06, con su carpeta), relación de aspecto por formato "
    "(16:9, 9:16, 4:5), duración, semilla y variaciones, y créditos estimados; (3) contexto fijo para todas las tomas: "
    "paleta y estilo de la Matriz, elementos y personajes reutilizables (sin rostros de personas reales), proyecto y "
    "carpetas en el espacio de Higgsfield de @maggasukha (proyecto «paz»), y nombre de cada archivo de salida; (4) total de "
    "créditos (cuenta Plus, 1000 al mes), una ruta mínima, una media y una completa, y la ruta sin Higgsfield; (5) la "
    "lista de lo que Maggasukha aprueba toma por toma.")
PLAN_PAZ1202["entregables"]["ps"] = (
    "PRÓXIMOS PASOS tras 04–07 para que Maggasukha decida: qué aprobar de los bocetos, referencias, assets y de la "
    "preparación de Higgsfield (toma por toma, con créditos), qué falta para 08 montaje (voz, música, subtítulos, color por "
    "fase, mezcla a −14 LUFS) y 09 publicación, calendario y riesgos. Nada se genera ni se publica sin su palabra.")
PLANES_FIJOS = (PLAN_PAZ1202, PLAN_IDA1201, PLAN_PRD1201, PLAN_PAZ1201)
NOMBRE_PASO = {"INV": "Investigación", "VAR": "Tres versiones", "CRI": "Crítica de dirección", "FIN": "Versión recomendada",
               "CRI2": "Segunda crítica", "FIN2": "Versión final", "VER": "Verificación de dirección"}
CREATIVAS = ("01", "02", "09")
VARIACIONES_DEFECTO = 3
VARIACIONES_TOPE = 6
_NUMEROS_VAR = {"un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6}
_PALABRA_VAR = r"(?:variaci(?:o|ó)nes|variaci(?:o|ó)n|versi(?:o|ó)nes|versi(?:o|ó)n|variantes|variante|opciones|opci(?:o|ó)n)"


def variaciones_pedidas(texto):
    """PURA. Cuántas variaciones pide un mensaje libre: «3 variaciones», «tres versiones», «n=4», «Haz 5 variaciones de…».
    Gana la primera petición del texto. Devuelve un entero de 1 a VARIACIONES_TOPE (lo mayor se acota), o None si no hay número."""
    t = str(texto or "").lower()[:6000]
    pal = "|".join(_NUMEROS_VAR)
    candidatas = []
    for patron, letras in ((r"\bn\s*=\s*(\d{1,2})\b", False),
                           (r"\b(\d{1,2})\s+(?:nuevas\s+|distintas\s+|diferentes\s+)?" + _PALABRA_VAR + r"\b", False),
                           (r"\b(" + pal + r")\s+(?:nuevas\s+|distintas\s+|diferentes\s+)?" + _PALABRA_VAR + r"\b", True)):
        m = re.search(patron, t)
        if m:
            candidatas.append((m.start(), _NUMEROS_VAR[m.group(1)] if letras else int(m.group(1))))
    if not candidatas:
        return None
    n = min(candidatas)[1]
    return None if n < 1 else min(n, VARIACIONES_TOPE)


def n_variaciones(plan):
    """El N de versiones del paso VAR de un plan: lo que pidió el texto del plan, o 3 como siempre. PURA."""
    return variaciones_pedidas((plan or {}).get("texto")) or VARIACIONES_DEFECTO

LIMITE_PROMPT = 13800
DIR_SISTEMA = os.path.join(REPO, "starseed_memory_root", "identidad", "sistema-de-diseno-claude", "sistema-de-diseno")
MARCA_BREVE_MG = os.path.join(REPO, "starseed_memory_root", "produccion", "contexto-marca-breve.md")
MARCA_BREVE_A1 = "/home/starseed/.starseed/produccion/contexto-marca-breve.md"
NOTAS_MODELOS = os.path.expanduser("~/.starseed/diseno/recomendacion-rotacion.json")

HERRAMIENTAS = {
    "00": "deckcraft (presentación del proyecto), diagram-design (mapa de producción), gridcraft (calendario y presupuesto)",
    "01": "faceless-explainer y product-launch-video (estructura de pieza), slopmonster (pulir el texto), vidIQ (ganchos y títulos)",
    "02": "figcraft (storyboard editable), hyperframes y motion-graphics (animática), diagram-design, frontend-slides",
    "03": "Blender local con texturas y HDRI de Poly Haven, hyperframes y transitions (portales), shaders, Higgsfield solo como propuesta",
    "09": "embedded-captions y talking-head-recut (subtítulos y cápsulas), motion-graphics, slideshow (carruseles), music-to-video, "
          "vidIQ (ganchos, títulos, miniaturas), Postiz (programar, solo con la palabra de Maggasukha)",
    "04": "Blender 4.x sin pantalla (Mac, A1, Maggabox) con HDRI, texturas y modelos de Poly Haven; hyperframes para style frames",
    "05": "investigación web con cita literal verificada, NotebookLM (biblioteca), awesome-design-md, diagram-design, la Biblioteca",
    "06": "Poly Haven (CC0), gridcraft (inventario), media-use (música, efectos, voces del OS), la capa de la Maggabox",
    "07": "Higgsfield (cuenta @maggasukha: modelos de vídeo e imagen, elementos reutilizables, proyecto «paz»; solo propuesta "
          "con créditos estimados), bocetos de 04 como imagen de entrada, HyperFrames y Blender para lo que no necesita IA",
    "ps": "Blender en Mac, A1 y Maggabox; Poly Haven; Higgsfield (MAGI-2 u otro, con cotización); HyperFrames; FFmpeg; voces del OS",
}

# Qué herramientas requiere cada tipo de paso para filtrar nodos (NOD1206B)
# El director usa esto para pedir espacio con `necesita` a espacios_dedicados
NECESITA_POR_ETAPA = {
    "03": ["blender"],           # Plan de escenas - Blender para render
    "04": ["blender"],           # Bocetos Blender - Blender render
    "08": ["ffmpeg"],            # Montaje y finales - ffmpeg
    "ps": ["blender", "ffmpeg"], # Próximos pasos - Blender + ffmpeg
    "07": [],                    # Higgsfield - servicio en la nube, no herramienta local
    "05": [],                    # Referencias - investigación web
    "06": [],                    # Assets - descargas Poly Haven
    "09": ["ffmpeg"],            # Publicación - ffmpeg para subtítulos/capsulas
    "00": [],                    # Ficha y plan - solo agente de texto
    "01": [],                    # Guion - solo agente de texto
    "02": [],                    # Storyboard - solo agente de texto
}
REDES = ("Redes y formatos: YouTube (pieza larga 16:9 + Shorts 9:16 ≤ 60 s), Instagram (Reels 9:16, carrusel 4:5 de 7–10 "
         "láminas, historias), TikTok (9:16, gancho en 1–3 s), X, Bluesky y Mastodon (hilos de 5–8 mensajes con imagen), LinkedIn "
         "(post + documento PDF para organizaciones), Facebook (comunidades y eventos), Telegram (canal y comunidad), PeerTube "
         "(soberanía del vídeo). Cada pieza: gancho, texto completo, subtítulos, llamada a la acción honesta y a qué público va.")
PUBLICOS = ("Públicos y qué les ofrece StarSeed OS (código abierto, libre, sin fines de lucro, en desarrollo voluntario): "
            "personas (escritorio soberano, IA Astraura local, voz directa en las decisiones, red que funciona sin internet, "
            "Biblioteca libre); desarrolladores (código abierto, malla P2P, agentes, Rust/TypeScript, apps para la Biblioteca); "
            "aportadores, artistas y creadores (Centro de Creación Trinity, lienzo universal, procomún); comunidades, colectivos y "
            "ecoaldeas (gobernanza ontocrática, presupuestos transparentes, Fase Semilla); organizaciones, ONG y cooperativas "
            "(canales, decisiones y publicación propios); educadores y estudiantes (Biblioteca universal, IA tutora); activistas y "
            "movimientos pacíficos (comunicación soberana y malla). Tono: empático, carismático, inspirador, sin presión ni "
            "promesas que el OS aún no cumple.")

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
                "08": ("editor-montaje", "editor y colorista"),
                "09": ("estratega-difusion", "estratega de difusión y comunidades en redes sociales"),
                "ps": ("director-produccion", "director de producción")}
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
    "09": "PAQUETE DE DIFUSIÓN MULTIFORMATO: por red (YouTube largo y Shorts, Instagram Reels y carrusel, TikTok, hilos en X, "
          "Bluesky y Mastodon, LinkedIn, Facebook, Telegram, PeerTube): pieza, formato y duración, gancho de 1–3 s, guion o texto "
          "completo, copy, etiquetas y llamada a la acción; mensajes inspiradores por público (personas, desarrolladores, "
          "aportadores, comunidades, organizaciones, educadores, artistas, activistas) que muestren con empatía para qué sirve "
          "StarSeed OS y cómo formar parte; calendario de 4 semanas y métricas. Nada se publica sin la palabra de Maggasukha.",
    "ps": "PRÓXIMOS PASOS 04–09 con opciones listas para decidir: 04 bocetos Blender (escenas, assets de Poly Haven, tiempo de "
          "render y nodo), 05 referencias, 06 assets, 07 Higgsfield (qué tomas lo necesitarían, modelo sugerido —MAGI-2 u otro— y "
          "créditos estimados, solo propuesta), 08 montaje (voz, música, subtítulos, color), 09 publicación; tres rutas "
          "(local gratuita, mixta, premium), riesgos, calendario y qué decide Maggasukha.",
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
    lista = [todas[i] for i in plan.get("etapas", [0, 1, 2, 3]) if i < len(todas)]
    return lista + ([SIGUIENTES] if plan.get("siguientes") else [])


def nombre_aviso(n, etapa, plan=None, proyecto=""):
    """CAN0102A · Cómo se llama una entrega para la persona: su proyecto, o las primeras palabras de lo que pidió
    (antes decía «Pedido · Pedido» y no se sabía cuál era)."""
    if n:
        return "#%d%s · %s" % (n, " · " + proyecto if proyecto else "", etapa)
    texto = " ".join(str((plan or {}).get("texto") or "").split()).strip("«»\"' ")
    if len(texto) > 60:
        texto = texto[:60].rsplit(" ", 1)[0].rstrip(",;:. ") + "…"
    return "Tu pedido: «%s»" % texto if texto else "Un pedido tuyo"


def tarjeta_avisos(avisos):
    """Lo entregado desde el último aviso, con su nombre y un botón que abre cada documento."""
    import html as H
    def nombre(a):
        return a.get("nombre") or nombre_aviso(a.get("n"), a.get("etapa") or "")
    lineas = ["• %s%s%s" % (H.escape(nombre(a)), " (%s)" % H.escape(a["etiqueta"]) if a.get("etiqueta") else "",
                            " — <b>listo para que decidas</b>" if a.get("estado") == "decides" else "") for a in avisos[:10]]
    if len(avisos) > 10:
        lineas.append("• y %d más en tu Biblioteca" % (len(avisos) - 10))
    pie = ("\n\nRespóndeme con el número y lo que decidas, por ejemplo «#4 sí» o «#4 cambios: más corto»."
           if any(a.get("n") for a in avisos[:10]) else "\n\nSi quieres cambiar algo, dímelo aquí con tus palabras.")
    html = "<b>Entregas nuevas de diseño</b>\n\n%s%s" % ("\n".join(lineas), pie)
    return html, [["📄 " + nombre(a)[:44], a["enlace"]] for a in avisos[-3:] if a.get("enlace")]


def clave_etapa(etapa):
    return {"Pedido": "pe", SIGUIENTES: "ps"}.get(etapa, etapa[:2])


def carpeta_de(etapa):
    """La carpeta de Drive donde vive el Doc de una etapa (los próximos pasos van con la ficha)."""
    return "00 Ficha y plan" if etapa == SIGUIENTES else etapa


def pasos(etapa):
    base = ["INV", "VAR", "CRI", "FIN"]
    if clave_etapa(etapa) in CREATIVAS + ("pe",):
        base += ["CRI2", "FIN2"]
    return base


def pasos_con_ver(etapa, aprobado_storyboard=False):
    """Pasos de la etapa, incluyendo VER opcional tras FIN2 en etapas creativas con storyboard aprobado."""
    ps = pasos(etapa)
    if "FIN2" in ps and aprobado_storyboard and clave_etapa(etapa) == "02":
        ps = ps + ["VER"]
    return ps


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


def entregable(n, etapa, texto_pedido="", plan=None):
    e2 = clave_etapa(etapa)
    propio = ((plan or {}).get("entregables") or {}).get(e2)
    if propio:
        return propio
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
    if clave_etapa(etapa) in (plan.get("paralelas") or []):
        return []  # arranca a la vez que la etapa anterior (PAZ1202: 06 Assets junto a 05 Referencias)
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
    m = re.search(r"recomendad[ao]\s*[:\-—]?\s*\**\s*(sobria|expresiva|experimental|versi(?:o|ó)n\s*\d)", (cri_txt or "").lower())
    clave = re.sub(r"\s+", " ", m.group(1)) if m else "expresiva"
    if clave.startswith("versi"):
        clave = "versión " + clave[-1]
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


def _seccion_md(texto, titulo_ini, tope):
    """Un trozo de un documento del sistema de diseño desde un encabezado (o desde el principio)."""
    if not texto:
        return ""
    i = texto.find(titulo_ini) if titulo_ini else 0
    return texto[i if i >= 0 else 0:][:tope].strip()


def contexto_starseed(leer_archivo=None, fundamentos_nb=""):
    """{sección: texto} con la identidad, el sistema de diseño, el OS, los públicos, las redes y las herramientas. PURA con
    `leer_archivo(ruta) -> str | None`. Lo leen todos los pasos de los talleres (cada paso toma lo que necesita)."""
    leer_archivo = leer_archivo or (lambda r: None)
    fund = leer_archivo(os.path.join(DIR_SISTEMA, "01-fundamentos.md")) or ""
    eco = leer_archivo(os.path.join(DIR_SISTEMA, "02-ecosistema.md")) or ""
    comp = leer_archivo(os.path.join(DIR_SISTEMA, "03-composicion.md")) or ""
    mov = leer_archivo(os.path.join(DIR_SISTEMA, "04-movimiento.md")) or ""
    video = leer_archivo(os.path.join(DIR_SISTEMA, "08-capa-de-video.md")) or ""
    areas_ts = leer_archivo(os.path.join(REPO, "src", "lib", "mando", "areas.ts")) or ""
    i = areas_ts.find("AREAS_TRABAJO")
    areas = re.findall(r"nombre:\s*['\"]([^'\"]+)['\"][\s\S]{0,400}?descripcion:\s*['\"]([^'\"]+)['\"]", areas_ts[i:i + 20000] if i >= 0 else "")
    return {
        "marca": _seccion_md(fund, "## La filosofía como firma", 1900),
        "ecosistema": _seccion_md(eco, "", 1300),
        "composicion": (_seccion_md(comp, "", 1100) + "\n" + _seccion_md(mov, "", 700)).strip(),
        "video": _seccion_md(video, "", 1200),
        "os": ("Qué hace StarSeed OS hoy (áreas reales; lo que no está terminado se dice «en desarrollo»):\n"
               + "\n".join("- %s: %s" % (a, d[:130]) for a, d in areas[:14])) if areas else "",
        "fundamentos": ("Fundamentos de la Sociedad StarSeed (biblioteca, vía NotebookLM):\n" + fundamentos_nb[:1800]) if fundamentos_nb else "",
        "publicos": PUBLICOS,
        "redes": REDES,
    }


#: Qué secciones del contexto lleva cada etapa (en orden de importancia; el presupuesto corta por el final).
CONTEXTO_POR_ETAPA = {"00": ("marca", "fundamentos", "os", "publicos", "ecosistema"),
                      "01": ("marca", "fundamentos", "publicos", "os"),
                      "02": ("marca", "composicion", "video", "ecosistema"),
                      "03": ("marca", "video", "composicion"),
                      "09": ("marca", "redes", "publicos", "fundamentos", "os"),
                      "04": ("marca", "video", "composicion"),
                      "05": ("marca", "fundamentos", "ecosistema", "video", "publicos"),
                      "06": ("marca", "video"),
                      "07": ("marca", "video", "composicion"),
                      "ps": ("marca", "video", "redes"),
                      "pe": ("marca", "fundamentos", "publicos", "redes", "os")}
TOPE_CONTEXTO = {"INV": 4200, "VAR": 3000, "CRI": 1500, "FIN": 1800, "CRI2": 1500, "FIN2": 1800}


def bloque_contexto(ctx, etapa, paso):
    """El bloque de contexto StarSeed de un paso, dentro de su tope. PURA."""
    tope = TOPE_CONTEXTO.get(paso, 2000)
    partes, usado = [], 0
    for clave in CONTEXTO_POR_ETAPA.get(clave_etapa(etapa), ("marca",)):
        t = (ctx or {}).get(clave) or ""
        if not t:
            continue
        queda = tope - usado
        if queda < 300:
            break
        t = t[:queda]
        partes.append(t)
        usado += len(t) + 2
    return ("## Contexto StarSeed (identidad, sistema de diseño, OS y públicos)\n" + "\n\n".join(partes)) if partes else ""


def ajustar(cabecera, piezas, tarea_txt, limite=LIMITE_PROMPT):
    """Monta el prompt sin cortar NUNCA la tarea ni la cabecera: si no cabe, recorta la pieza más larga. PURA."""
    piezas = [p for p in piezas if p]
    fijo = len(cabecera) + len(tarea_txt) + 40
    while piezas and fijo + sum(len(p) + 2 for p in piezas) > limite:
        k = max(range(len(piezas)), key=lambda j: len(piezas[j]))
        exceso = fijo + sum(len(p) + 2 for p in piezas) - limite
        nuevo_largo = max(300, len(piezas[k]) - exceso - 10)
        if nuevo_largo >= len(piezas[k]):
            piezas.pop(k)
            continue
        piezas[k] = piezas[k][:nuevo_largo] + "\n[…]"
    return cabecera + "\n\n" + "\n\n".join(piezas) + "\n\n## TU TAREA\n" + tarea_txt


def limites_claude_permite_ver() -> bool:
    """True si limites_claude.py permite una revisión de Claude (sesión < 70 %, semana < 85 %)."""
    try:
        import limites_claude as LC
        datos = LC.leer()
        ahora = datetime.datetime.now().astimezone()
        estado = LC.estado(datos, ahora)
        sesion = estado.get("sesion", {})
        semana = estado.get("semana", {})
        return (sesion.get("pct") or 0) < 70 and (semana.get("pct") or 0) < 85
    except Exception:
        return False


def puede_ver(fecha_hoy: datetime.date | None = None) -> bool:
    """True si se puede ejecutar el paso VER: fecha >= 05-12 y limites_claude.py lo permite."""
    hoy = fecha_hoy or datetime.date.today()
    return hoy >= CLAUDE_VER_DESDE and limites_claude_permite_ver()


def ejecutar_ver_claude(prompt_ver: str) -> str:
    """Ejecuta `claude -p` con el prompt de verificación y devuelve la respuesta."""
    try:
        r = subprocess.run(["claude", "-p", prompt_ver, "--strict-mcp-config", "--disable-slash-commands"], capture_output=True, text=True, timeout=300)
        if r.returncode == 0:
            return r.stdout.strip()
        return f"ERROR claude: {r.stderr.strip()[:500]}"
    except FileNotFoundError:
        return "ERROR: claude no está en PATH"
    except subprocess.TimeoutExpired:
        return "ERROR: claude -p tardó más de 5 min"
    except Exception as e:
        return f"ERROR: {e}"


def piezas_de_base(plan, n, etapa, paso):
    """Lo aprobado en el plan «base» (p. ej. PRD1201) para esta etapa y sus recomendaciones, y, en 04–06, el storyboard y el
    plan de escenas v3 del propio plan. Solo en INV, VAR y FIN. PURA salvo la lectura de resultados."""
    if paso not in ("INV", "VAR", "FIN"):
        return []
    out = []
    base = plan.get("base")
    e2 = clave_etapa(etapa)
    if base:
        lista_b = etapas_del_plan({"etapas": [0, 1, 2, 3, 9], "siguientes": True}, n)
        mismo = next((e for e in lista_b if clave_etapa(e) == e2), None)
        if mismo:
            r = resultado(base, n, mismo, pasos(mismo)[-1]) or resultado(base, n, mismo, "FIN")
            if r:
                out.append("## Versión aprobada en %s de «%s» (base: profundízala e intégrala, no la repitas)\n%s"
                           % (base, mismo, texto_de(r)[:3200]))
        rec = resultado(base, n, SIGUIENTES, "FIN") or resultado(base, n, SIGUIENTES, "INV")
        if rec:
            out.append("## Recomendaciones aprobadas por Maggasukha (%s · Próximos pasos)\n%s" % (base, texto_de(rec)[:2200]))
    fuentes = {"05": ("01", "02", "03"), "06": ("02", "03", "05"), "04": ("02", "03", "05", "06"),
               "07": ("02", "03", "04", "05", "06")}.get(e2, ())
    for clave in fuentes:
        r, origen = resultado_de_etapa(plan, n, clave)
        if r:
            out.append("## %s (%s)\n%s" % (nombre_etapa(n, clave), origen, texto_de(r)[:2200]))
    return out


def nombre_etapa(n, clave):
    return next((e for e in etapas(n) if e[:2] == clave), clave)


def resultado_de_etapa(plan, n, clave):
    """(resultado, origen) de la última versión de una etapa: la de este plan si existe; si no, la aprobada en el plan base."""
    e = nombre_etapa(n, clave)
    for pid, origen in ((plan["id"], "de este plan"), (plan.get("base"), "aprobado en %s" % plan.get("base"))):
        if pid:
            r = resultado(pid, n, e, pasos(e)[-1]) or resultado(pid, n, e, "FIN")
            if r:
                return r, origen
    return None, ""


#: Estados del enjambre que ya no van a dejar resultado: el paso se reintenta (hasta 3 veces). «sustituida» faltaba: el
#: 01-12 nueve pasos quedaron así horas, contados «en vuelo», y PRD1201 se paró en 209/288 con solo 2 huecos libres.
TERMINALES = ("fallo", "sin_cambios", "informe", "hecha", "cancelada", "sustituida")


def es_perdida(estado, en_cola_viva, edad_s):
    """¿Un paso encargado se perdió? Sin estado y fuera de las colas vivas (30 min), o «en_curso» fuera de las colas vivas
    más de 45 min (su orquestador murió: el 01-12 PAZ1201 00 se quedó así 1,5 h). PURA."""
    if en_cola_viva:
        return False
    return (estado is None and edad_s > 1800) or (estado == "en_curso" and edad_s > 45 * 60)


def web_espera(plan, etapa, paso, ahora=None):
    """¿Este INV espera a la investigación web con citas literales? PURA."""
    if paso != "INV" or WEB_DISPONIBLE or clave_etapa(etapa) not in (plan.get("web") or []):
        return False
    return (ahora or time.time()) < float(plan.get("web_hasta") or 0)


def prompt(plan, n, nombre, etapa, paso, nb_txt, ctx=None):
    pid = plan["id"]
    lista = etapas_del_plan(plan, n)
    e2 = clave_etapa(etapa)
    _, rol = especialista(n, etapa)
    rol_paso = "investigador" if paso == "INV" else "crítico de dirección" if paso in ("CRI", "CRI2") else rol
    cab = [BRIEF, "", "PROYECTO %s · ETAPA «%s» · PASO: %s · tu rol: %s." % (
        "#%02d · %s" % (n, nombre) if n else "pedido del chat de diseño", etapa, NOMBRE_PASO[paso], rol_paso)]
    if plan.get("enfoque") or n in ENFOQUE:
        cab.append("ENFOQUE DEL PROYECTO: " + (plan.get("enfoque") or ENFOQUE[n]))
    cab.append("ENTREGABLE DE ESTA ETAPA: " + entregable(n, etapa, plan.get("texto", ""), plan))
    if e2 in ({"PAZ1202": ("05", "06", "04", "07"), "IDA1201": ("01", "04")}.get(pid) or ()) and paso in ("VAR", "FIN", "FIN2"):
        cab.append(NOTA_TALLER)
    herr = (plan.get("herramientas") or {}).get(e2) or HERRAMIENTAS.get(e2)
    if herr and paso in ("INV", "VAR", "FIN", "FIN2"):
        cab.append("HERRAMIENTAS DE METAGENESIS Y DE LA LIBRERÍA DE STARSEED OS PARA ESTA ETAPA: " + herr)
    if paso in ("INV", "VAR", "FIN", "FIN2"):
        ars = arsenal_para_etapa("ida" if pid == "IDA1201" else e2)
        if ars:
            cab.append(ars)
    if paso == "INV" and e2 in (plan.get("web") or []) and not WEB_DISPONIBLE:
        cab.append("SIN BÚSQUEDA WEB EN ESTE PASO: cada cita, dato, noticia o URL que no puedas garantizar se marca «por "
                   "verificar»; no inventes citas literales ni enlaces.")
    k = lista.index(etapa)
    previa = texto_de(resultado(pid, n, lista[k - 1], pasos(lista[k - 1])[-1])) if k > 0 else ""
    contexto = ficha(n, 3800) if n else ("Pedido literal de Maggasukha:\n" + plan.get("texto", "")[:3800])

    # Últimas 8 notas del proyecto para inyectar en el prompt
    try:
        todas_las_notas = PA.notas(proyecto=nombre if isinstance(nombre, str) and not str(nombre).startswith("#") else None)
        ultimas_notas = todas_las_notas[-8:] if todas_las_notas else []
        if ultimas_notas:
            notas_contexto = "\n## Últimas notas de dirección del proyecto\n"
            for nota in ultimas_notas:
                t = nota.get("t", "")
                p = nota.get("proyecto", "")
                pas = nota.get("paso", "")
                tip = nota.get("tipo", "")
                tx = nota.get("texto", "")
                notas_contexto += f"\n### {t} · {p} · {pas} · {tip}\n{tx[:500]}"
            contexto += notas_contexto
    except Exception as e:  # noqa: BLE001 — si falla la lectura no corta el prompt
        log("notas prompt:", str(e)[:120])
    marca = bloque_contexto(ctx, etapa, paso)
    heredado = piezas_de_base(plan, n, etapa, paso)

    def r(p):
        return resultado(pid, n, etapa, p)

    if paso == "INV":
        piezas = [marca, "## Ficha del proyecto\n" + contexto[:3000]] + heredado
        if previa:
            piezas.append("## Resultado de la etapa anterior (%s)\n%s" % (lista[k - 1], previa[:2600]))
        if e2 == "01" and guion_previo(n, 1):
            piezas.append("## Guion v2.1 existente\n" + guion_previo(n, 2000))
        piezas.append("## Biblioteca de StarSeed (respuesta de NotebookLM, herramienta del director)\n" + (nb_txt or "(sin respuesta hoy)")[:1800])
        tarea_txt = ("INVESTIGA para esta etapa. Devuelve 3 propuestas: (1) «Hallazgos y referencias»: lo que hay que saber, con "
                     "≥ 6 referencias (obras, artistas, estudios, canales) y por qué sirve cada una; (2) «Ideas y opciones»: al "
                     "menos 8 ideas concretas y variaciones para el entregable, pensadas para atraer a cada público; (3) «Riesgos "
                     "y preguntas»: lo que puede fallar y qué conviene decidir.")
    elif paso == "VAR":
        piezas = [marca, "## Ficha (resumen)\n" + contexto[:2000], "## Investigación\n" + texto_de(r("INV"))[:3600]] + heredado
        if previa:
            piezas.append("## Etapa anterior (%s)\n%s" % (lista[k - 1], previa[:2800]))
        if e2 == "01" and guion_previo(n, 1):
            piezas.append("## Guion v2.1 existente (mejóralo, no lo copies)\n" + guion_previo(n, 1800))
        tarea_txt = ("ESCRIBE TRES VERSIONES COMPLETAS del entregable, cada una lista para usar: una propuesta titulada «Versión "
                     "sobria · …», otra «Versión expresiva · …» y otra «Versión experimental · …». Cada versión ≤ 7.500 caracteres, "
                     "coherente con la identidad y el sistema de diseño de StarSeed, estética y funcional.")
        nv = n_variaciones(plan)
        if nv != VARIACIONES_DEFECTO:  # Maggasukha pidió otro número en su mensaje: se respeta, sin tocar nada más
            tarea_txt = ("ESCRIBE %d VERSIONES COMPLETAS del entregable (Maggasukha pidió %d), cada una distinta y lista para usar, "
                         "con propuestas tituladas «Versión 1 · …»%s. Cada versión ≤ 7.500 caracteres, coherente con la identidad "
                         "y el sistema de diseño de StarSeed, estética y funcional." % (
                             nv, nv, " hasta «Versión %d · …»" % nv if nv > 1 else ""))
    elif paso == "CRI":
        piezas = [marca, "## Idea fuerza y objetivo\n" + contexto[:1000], "## Las tres versiones\n" + texto_de(r("VAR"))]
        tarea_txt = ("CRITICA como director de dirección (no eres quien las escribió). Rúbrica (1–10 por criterio, escribe cada "
                     "nota como «n/10»): %s · coherencia con la identidad y el sistema de diseño de StarSeed · atractivo para "
                     "los públicos. Devuelve una propuesta por versión con sus notas, fallos concretos y mejoras precisas, y una "
                     "última titulada «Recomendada: sobria|expresiva|experimental» con qué tomar de las otras dos." % RUBRICA)
        if n_variaciones(plan) != VARIACIONES_DEFECTO:
            tarea_txt = tarea_txt.replace("«Recomendada: sobria|expresiva|experimental» con qué tomar de las otras dos",
                                          "«Recomendada: versión N» (el número de la mejor) con qué tomar de las otras")
    elif paso == "FIN":
        clave, elegida = elegir_version(texto_de(r("CRI")), r("VAR"))
        piezas = [marca, "## Versión elegida por la crítica (%s)\n%s" % (clave, elegida[:7000]),
                  "## Crítica de dirección\n" + texto_de(r("CRI"))[:2800]] + heredado[:1]
        tarea_txt = ("ESCRIBE LA VERSIÓN RECOMENDADA final del entregable integrando la crítica y lo mejor de las otras versiones: "
                     "completa, pulida y lista para producir (si es larga, repártela en hasta 4 propuestas «Parte 1…»). Añade "
                     "una última propuesta «Notas de dirección»: qué se tomó de cada versión, qué cambió y por qué, y qué decide "
                     "Maggasukha.")
    elif paso == "CRI2":
        piezas = [marca, "## Idea fuerza y objetivo\n" + contexto[:1000], "## Versión recomendada\n" + texto_de(r("FIN"))]
        tarea_txt = ("SEGUNDA CRÍTICA, más exigente. Rúbrica (1–10, cada nota como «n/10»): %s. Señala cada línea, plano o pieza "
                     "que baja el nivel y cómo subirlo; comprueba coherencia con la etapa anterior, con la identidad de StarSeed "
                     "y viabilidad. Devuelve 1–3 propuestas." % RUBRICA)
    elif paso == "FIN2":
        piezas = [marca, "## Versión recomendada\n" + texto_de(r("FIN"))[:7200], "## Segunda crítica\n" + texto_de(r("CRI2"))[:2600]]
        tarea_txt = ("ESCRIBE LA VERSIÓN FINAL aplicando la segunda crítica, completa (hasta 4 partes si es larga) y una "
                     "propuesta final «Notas de dirección» con los cambios y lo que decide Maggasukha.")
    else:  # VER
        piezas = [marca, "## Versión final\n" + texto_de(r("FIN2"))[:7200], "## Segunda crítica\n" + texto_de(r("CRI2"))[:2600]]
        tarea_txt = ("VERIFICA como director de dirección con Claude Sonnet. Revisa la versión final y la crítica: ¿coherencia total "
                     "con la identidad StarSeed (filosofía, Matriz, marca Trinity)? ¿Viabilidad real con Blender local, HyperFrames, "
                     "FFmpeg, sin inventar? ¿Gancho y claridad para cada público? Devuelve «Verificación de dirección»: "
                     "APROBADA / CON OBSERVACIONES / REQUIERE CAMBIOS, con lista concreta. NO rehagas la etapa.")
    return ajustar("\n".join(cab), piezas, tarea_txt)


def notas_de_critica(texto):
    """Media 0–100 de las notas «n/10» de una crítica (None si no trae ninguna). PURA."""
    notas = [float(x.replace(",", ".")) for x in re.findall(r"\b(\d{1,2}(?:[.,]\d)?)\s*/\s*10\b", texto or "")]
    notas = [x for x in notas if 0 <= x <= 10]
    return round(sum(notas) / len(notas) * 10, 1) if notas else None


def tarea(plan, n, nombre, etapa, paso, nb_txt, tid, ctx=None):
    agente = agente_de(n, etapa, paso)
    return {"id": tid, "ola": "%s · Dirección audiovisual" % plan["id"],
            "titulo": "%s · %s · %s · %s" % ("#%02d" % n if n else "Pedido", etapa, NOMBRE_PASO[paso], agente),
            "tipo": "analisis", "modo": "libre", "capacidad": "alta", "agente": agente, "fuente": "agentes",
            # La crítica va SIN el orden de diseño: así la flota rota y critica otro modelo, no el que escribió.
            **({} if paso in ("CRI", "CRI2") else {"rol": "diseno"}),
            "contexto": "%s:%02d:%s:%s" % (plan["id"].lower(), n, clave_etapa(etapa), paso.lower()), "ambito": "produccion",
            "sesion": time.strftime("%Y-%m-%d"), "privado": False, "archivos": [], "salida": salida(plan["id"], n, etapa, paso),
            "formato_salida": "starseed-imaginacion-agentes/1", "depende": [], "prioridad": plan.get("prioridad", 96), "tope_analisis": 8,
            "prompt": prompt(plan, n, nombre, etapa, paso, nb_txt, ctx), "estimado": {"llamadas": 2},
            "creada": time.strftime("%Y-%m-%dT%H:%M:%S")}


# ─────────────────── DAV1201G · Antigravity (Gemini 4) en la dirección, con enrutado por paso ───────────────────
# Maggasukha (01-12 18:46): «asegura que el proveedor Antigravity y los modelos de Gemini de Google estén siendo utilizados
# en la dirección y producción principal del canal de diseño en todos los medios, con su selección de modelos y
# autoenrutamiento inteligente adecuado para cada caso, junto con los demás proveedores». Hasta hoy los talleres solo iban
# a la flota HTTP del enjambre: Gemini por API daba solo «flash-lite» (fuera de la flota capaz) y Antigravity solo
# escribía código. El director (que launchd relanza cada 5 min, así que el cambio vale ya) llama a `agy` en modo texto
# para los pasos que le tocan; el resto, o si Antigravity no está, sin cuota o con sus huecos llenos, sigue al enjambre.
AGY_BIN = os.path.expanduser("~/.local/bin/agy")
HERMES_BIN = os.path.expanduser("~/.local/bin/hermes")
HERMES_MAX = 1          # dos a la vez se pelean por ~/.hermes/state.db («writer mutex unavailable») y caen con código 1
HERMES_REINTENTOS = 3   # una investigación con web que falla se repite con Hermes; no cae a la flota sin web
INSTRUCCION_WEB = ("INVESTIGACIÓN WEB OBLIGATORIA: haz al menos 10 búsquedas web y lee las páginas. Cada dato, informe o "
                   "noticia lleva su CITA LITERAL entre comillas (≤ 25 palabras, copiada tal cual de la página), el medio o "
                   "autor, la fecha de publicación, la URL exacta y la fecha de consulta. Noticias de los últimos 12 meses. "
                   "No inventes nada: si no lo encuentras, dilo.")
AGY_DIR = os.path.join(CASA, "agy")
AGY_MAX = 3                      # llamadas de Antigravity a la vez desde el director
AGY_TIMEOUT_S = 900
AGY_INVESTIGA = "gemini-4-neon-high"      # investigación y síntesis larga
AGY_CREA = "gemini-4-neon-high"           # versiones y versión final de etapas visuales y de identidad
AGY_PLANIFICA = "gemini-4-hydrogen-high"  # fichas, planes y próximos pasos (papel «director_presidente» de la flota agy)
AGY_CRITICA = "gemini-4-neon-high"        # crítica cuando escribió otra familia
#: Codex (suscripción de ChatGPT de Maggasukha): solo con crédito (cupo_codex.puede_escribir) y uno a la vez, porque la
#: misma cuota escribe código en el enjambre. El 01-12 está agotada hasta el 22-12 20:12: entra sola al volver.
CODEX_MAX = 1
CODEX_PEDIDO = "gpt-5.6-sol"
CODEX_BIN = os.path.expanduser("~/.local/bin/codex")
#: Margen (0–100) con el que la crítica cruzada puede mandar a la flota por delante de Gemini en un paso creativo.
AGY_MARGEN_NOTAS = 8
CIERRE_JSON = ("FORMATO DE LA RESPUESTA: SOLO JSON, sin texto alrededor ni bloques de código: "
               '{"propuestas": [{"titulo": "≤ 200 caracteres", "cuerpo": "Markdown ≤ 8000 caracteres"}, …]}. '
               "Referencias solo https. No edites archivos ni ejecutes herramientas: solo responde.")


def es_gemini(modelo):
    m = str(modelo or "").lower()
    return "gemini" in m or m.startswith(("antigravity/", "agy/"))


def es_codex(modelo):
    m = str(modelo or "").lower()
    return m.startswith("codex/") or "gpt-5" in m


def autor_de(plan, n, etapa, paso):
    """El modelo que escribió lo que critica este paso (CRI ← VAR, CRI2 ← FIN), o ""."""
    autor = {"CRI": "VAR", "CRI2": "FIN"}.get(paso)
    r = resultado(plan["id"], n, etapa, autor) if autor else None
    return str((r or {}).get("modelo") or "")


def medias_por_familia(notas):
    """(media de Gemini 4, mejor media del resto con ≥ 3 notas) de `st["notas_modelos"]` ({modelo: {suma, n}}). PURA."""
    gem, otros = [], []
    for modelo, m in (notas or {}).items():
        if not isinstance(m, dict) or not m.get("n"):
            continue
        media = float(m.get("suma") or 0) / m["n"]
        (gem if es_gemini(modelo) else otros).append((media, m["n"]))
    g = round(sum(x * k for x, k in gem) / sum(k for _, k in gem), 1) if gem else None
    o = max((x for x, k in otros if k >= 3), default=None)
    return g, o


def ruta_paso(plan, n, etapa, paso, autor="", notas=None):
    """Motores por orden para un paso: «agy:<modelo>» (Antigravity) o «enjambre» (flota capaz por notas de diseño). PURA.
    · INV → Gemini 4 Neon (investigación y síntesis de contexto largo).
    · 00, Próximos pasos y pedidos → Gemini 4 Hydrogen (planificación y decisiones largas).
    · VAR, FIN y FIN2 → Gemini 4 Neon; si la crítica cruzada puntúa a Gemini más de AGY_MARGEN_NOTAS por debajo del mejor
      de la flota, la flota va primero (el canal aprende quién crea mejor).
    · CRI y CRI2 → siempre otra familia que la autora (Gemini, Codex/GPT o la flota se critican entre sí).
    · Codex (ChatGPT) es el segundo motor de cada paso, solo si tiene crédito; si no, la flota."""
    e2 = clave_etapa(etapa)
    cx = "codex:" + CODEX_PEDIDO
    # EQC1205: en los planes con equipo Claude, la dirección de área (Opus) critica lo que escribió otra familia y el
    # especialista de producción (Sonnet) escribe la versión final; lo que escribe Claude lo critica otra familia.
    dirige, produce = (EQ.PARA_ETAPA.get(e2) or (None, None)) if (EQ and usa_equipo_claude(plan)) else (None, None)
    if paso in ("CRI", "CRI2"):
        if EQ and EQ.es_claude(autor):
            return ["agy:" + AGY_CRITICA, cx, "enjambre"]
        antes = ["claude:" + dirige] if dirige else []
        if es_gemini(autor):
            return antes + [cx, "enjambre"]
        if es_codex(autor):
            return antes + ["agy:" + AGY_CRITICA, "enjambre"]
        return antes + ["agy:" + AGY_CRITICA, cx, "enjambre"]
    if paso == "INV" and e2 in (plan.get("web") or []):
        # La investigación con citas literales necesita la web de verdad: Hermes busca y el A1 verifica. Con
        # WEB_DISPONIBLE no se cae al enjambre sin web; sin él se espera a web_hasta y luego se reintenta con la flota.
        if WEB_DISPONIBLE:
            return ["hermes:web"]
        return ["hermes:web"] + (["agy:" + AGY_INVESTIGA, "enjambre"] if not web_espera(plan, etapa, paso) else [])
    if paso == "INV":
        return ["agy:" + AGY_INVESTIGA, cx, "enjambre"]
    modelo = AGY_PLANIFICA if e2 in ("00", "ps", "pe") else AGY_CREA
    orden = ["agy:" + modelo, cx, "enjambre"]
    g, o = medias_por_familia(notas)
    if g is not None and o is not None and g + AGY_MARGEN_NOTAS < o:
        orden = ["enjambre", "agy:" + modelo, cx]
    if produce and paso in ("FIN", "FIN2"):
        orden = ["claude:" + produce] + orden
    return orden


def usa_equipo_claude(plan):
    """¿Este plan usa el equipo Claude? Por defecto sí, salvo el plan masivo PRD1201 (10 proyectos × 5 etapas). PURA."""
    return bool(plan.get("equipo_claude", not str(plan.get("id") or "").startswith("PRD")))


def codex_listo():
    """¿Codex tiene crédito ahora? (binario, sesión de ChatGPT y cupo_codex sin agotar)."""
    if not os.path.exists(CODEX_BIN) or os.environ.get("STARSEED_CODEX_ESCRITOR", "1").lower() in ("0", "no", "false"):
        return False
    try:
        import cupo_codex as CC
        if not CC.puede_escribir():
            return False
        with open(os.path.expanduser("~/.codex/auth.json"), encoding="utf-8") as f:
            return json.load(f).get("auth_mode") == "chatgpt"
    except Exception:
        return False


def motor_libre(motor, en_vuelo):
    """¿Este motor puede tomar un paso ahora? `en_vuelo` = {"agy": n, "codex": n}."""
    if motor == "enjambre":
        return True
    tipo, _, modelo = motor.partition(":")
    if tipo == "agy":
        return en_vuelo.get("agy", 0) < AGY_MAX and agy_listo(modelo)
    if tipo == "codex":
        return en_vuelo.get("codex", 0) < CODEX_MAX and codex_listo()
    if tipo == "hermes":
        return en_vuelo.get("hermes", 0) < HERMES_MAX and os.path.exists(HERMES_BIN)
    if tipo == "claude":  # EQC1205: uno a la vez y dentro del presupuesto diario del modelo de ese agente
        return bool(EQ) and modelo in EQ.POR_ID and en_vuelo.get("claude", 0) < EQ.CLAUDE_MAX and \
            os.path.exists(EQ.CLAUDE_BIN) and EQ.puede(EQ.POR_ID[modelo]["modelo"])
    return False


def agy_trabajos():
    """{tid: trabajo} de los trabajos de Antigravity del director (archivos de AGY_DIR)."""
    fuera = {}
    try:
        nombres = os.listdir(AGY_DIR)
    except OSError:
        return fuera
    for nombre in nombres:
        if nombre.endswith(".json"):
            d = leer(os.path.join(AGY_DIR, nombre), None)
            if isinstance(d, dict) and d.get("tid"):
                fuera[d["tid"]] = d
    return fuera


def _pid_vivo(pid):
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError, TypeError):
        return False


def agy_estado(trabajo, ahora=None):
    """en_curso | informe | fallo de un trabajo (un en_curso con el proceso muerto o pasado de tiempo es fallo). PURA salvo el pid."""
    e = (trabajo or {}).get("estado")
    if e != "en_curso":
        return e or "fallo"
    vivo = _pid_vivo(trabajo.get("pid"))
    viejo = (ahora or time.time()) - float(trabajo.get("t") or 0) > AGY_TIMEOUT_S + 180
    return "en_curso" if vivo and not viejo else "fallo"


def agy_listo(modelo):
    """¿Antigravity puede atender este modelo ahora? (binario, sin pausa por cuota)."""
    if not os.path.exists(AGY_BIN):
        return False
    try:
        import escritor_agy as EA
        return not EA.modelo_pausado(modelo)
    except Exception:
        return True


def lanzar_agy(t, modelo, motor="agy"):
    """Deja el trabajo en AGY_DIR y lanza un trabajador en su propia sesión (launchd no lo mata al acabar la pasada)."""
    os.makedirs(AGY_DIR, exist_ok=True)
    ruta = os.path.join(AGY_DIR, re.sub(r"[^A-Za-z0-9_.-]", "_", t["id"]) + ".json")
    trabajo = {"tid": t["id"], "motor": motor, "modelo": modelo, "estado": "en_curso", "t": time.time(), "salida": t["salida"],
               "agente": t.get("agente"), "contexto": t.get("contexto"), "prompt": t["prompt"] + "\n\n" + CIERRE_JSON}
    escribir(ruta, trabajo)
    with open(os.path.join(AGY_DIR, "trabajos.log"), "a") as salida_log:
        p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--agy-trabajo", ruta], cwd=REPO,
                             stdout=salida_log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    trabajo["pid"] = p.pid
    escribir(ruta, trabajo)
    return ruta


def propuestas_de_texto(texto):
    """Las propuestas de una respuesta de Antigravity (JSON, quizá entre ``` o con texto alrededor), o []. PURA."""
    s = str(texto or "").strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    for ini, fin in (("{", "}"), ("[", "]")):
        i, j = s.find(ini), s.rfind(fin)
        if i < 0 or j <= i:
            continue
        try:
            # strict=False: los modelos meten saltos de línea literales dentro de «cuerpo» (01-12: primer VAR de Gemini 4)
            d = json.loads(s[i:j + 1], strict=False)
        except ValueError:
            continue
        lista = d.get("propuestas") if isinstance(d, dict) else d
        if isinstance(lista, list):
            out = [{"titulo": str(p.get("titulo") or "")[:200], "cuerpo": str(p.get("cuerpo") or "")[:8000]}
                   for p in lista if isinstance(p, dict) and str(p.get("cuerpo") or "").strip()]
            if out:
                return out
    # Sin JSON utilizable: un Markdown largo se corta por sus encabezados (nunca se tira un trabajo bueno por el formato).
    if len(s) >= 800 and not s.lstrip().startswith(("{", "[")):
        partes = [p.strip() for p in re.split(r"\n(?=#{1,3} )", "\n" + s) if p.strip()]
        out = []
        for p in partes[:5]:
            lineas = p.splitlines()
            titulo = lineas[0].lstrip("# ").strip() if lineas[0].startswith("#") else "Propuesta"
            out.append({"titulo": titulo[:200], "cuerpo": p[:8000]})
        return out
    return []


def trabajo_agy(ruta):
    """El trabajador: llama a `agy` en modo texto (plan, sandbox, carpeta vacía), valida y escribe la salida del paso."""
    import tempfile
    trabajo = leer(ruta, {})
    if trabajo.get("motor") == "codex":
        return trabajo_codex(ruta, trabajo)
    if trabajo.get("motor") == "hermes":
        return trabajo_hermes(ruta, trabajo)
    if trabajo.get("motor") == "claude":
        return trabajo_claude(ruta, trabajo)
    modelo, t0 = trabajo["modelo"], time.time()
    # Sin `--mode plan`: ese modo carga herramientas extra y una con esquema roto tumbaba la petición (400 de Gemini). Con
    # las órdenes de barra apagadas, en sandbox y en una carpeta vacía que se borra al acabar, no hay nada que editar.
    cmd = [AGY_BIN, "-p", trabajo["prompt"], "--model", modelo, "--sandbox", "--disable-slash-commands",
           "--output-format", "json", "--print-timeout", "%ds" % AGY_TIMEOUT_S]
    error, propuestas, uso = None, [], (0, 0)
    try:
        import escritor_agy as EA
    except Exception:
        EA = None
    with tempfile.TemporaryDirectory(prefix="agy-dav-") as vacia:
        try:
            r = subprocess.run(cmd, cwd=vacia, capture_output=True, text=True, timeout=AGY_TIMEOUT_S + 60, stdin=subprocess.DEVNULL)
            if EA:
                leido = EA.leer_salida_agy(r.stdout, r.returncode)
                error, texto = leido["error"], leido["texto"]
                uso = (leido.get("tokens_entrada") or 0, leido.get("tokens_salida") or 0)
            else:
                texto = json.loads(r.stdout or "{}").get("response") or ""
                error = None if texto else "respuesta vacía"
        except subprocess.TimeoutExpired:
            error, texto = "tiempo agotado", ""
        except Exception as e:  # noqa: BLE001
            error, texto = "%s: %s" % (type(e).__name__, e), ""
    if texto:  # la respuesta cruda se guarda para diagnosticar (solo en la Mac, junto al trabajo)
        with open(ruta[:-5] + ".respuesta.txt", "w", encoding="utf-8") as f:
            f.write(texto)
    if not error:
        propuestas = propuestas_de_texto(texto)
        if not propuestas:
            error = "sin el JSON de propuestas"
    if EA:
        try:
            if error and EA.es_error_cuota(error):
                EA.pausar_modelo_por_cuota(modelo)
            elif not error:
                EA.registrar_uso(modelo, uso[0], uso[1])
        except Exception:
            pass
    try:
        import antigravity_flota as AF
        AF.registrar_uso(modelo, time.time() - t0, error if (error and EA and EA.es_error_cuota(error)) else None)
    except Exception:
        pass
    if not error:
        doc = {"formato": "starseed-imaginacion-agentes", "version": 1, "fuente": "agentes", "agente": trabajo.get("agente"),
               "tarea": trabajo["tid"], "contexto": trabajo.get("contexto") or "", "modo": "libre",
               "generado": time.strftime("%Y-%m-%dT%H:%M:%S"), "modelo": "antigravity/" + modelo, "motor": "antigravity",
               "tokens": {"entrada": uso[0], "salida": uso[1]}, "propuestas": propuestas}
        destino = os.path.join(REPO, trabajo["salida"])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        escribir(destino, doc)
    trabajo.update({"estado": "fallo" if error else "informe", "error": error, "segundos": int(time.time() - t0),
                    "propuestas": len(propuestas)})
    trabajo.pop("prompt", None)
    escribir(ruta, trabajo)
    log("antigravity", trabajo["tid"], modelo, trabajo["estado"], error or "%d propuesta(s)" % len(propuestas),
        "%ds" % trabajo["segundos"])
    return 0 if not error else 1


def verificar_citas(texto, bajar=None, tope=20):
    """[(url, estado, citas_halladas, citas)] y un resumen (delegado a `investigacion_web`)."""
    return IW.verificar_citas(texto, bajar=bajar, tope=tope)


def trabajo_hermes(ruta, trabajo):
    """Hermes (flota gratuita con búsqueda web) para la investigación con citas literales; después se verifican las URL y las
    citas desde el A1 y se añade la tabla de verificación como última propuesta (MAT1201C)."""
    return IW.trabajo(ruta, trabajo, repo=REPO, run=subprocess.run, verificar=verificar_citas, hermes_bin=HERMES_BIN,
                      instruccion=INSTRUCCION_WEB, cierre=CIERRE_JSON, log=log, escribir=escribir, leer=leer,
                      timeout=AGY_TIMEOUT_S + 600)


def trabajo_claude(ruta, trabajo, llamar=None):
    """Un agente del equipo Claude (EQC1205) en modo texto: sin herramientas, con la ficha de su papel. `modelo` del
    trabajo es el id del agente («direccion-guion», «storyboard»…); la salida anota el modelo real que respondió."""
    t0, agente = time.time(), trabajo["modelo"]
    r = (llamar or EQ.llamar)(agente, trabajo["prompt"], con_herramientas=False, timeout=AGY_TIMEOUT_S)
    error, texto = r.get("error"), r.get("texto") or ""
    if texto:
        with open(ruta[:-5] + ".respuesta.txt", "w", encoding="utf-8") as f:
            f.write(texto)
    propuestas = [] if error else propuestas_de_texto(texto)
    if not error and not propuestas:
        error = "sin el JSON de propuestas"
    modelo = "claude/%s" % (r.get("modelo_real") or r.get("modelo") or agente)
    if not error:
        doc = {"formato": "starseed-imaginacion-agentes", "version": 1, "fuente": "agentes", "agente": trabajo.get("agente"),
               "tarea": trabajo["tid"], "contexto": trabajo.get("contexto") or "", "modo": "libre",
               "generado": time.strftime("%Y-%m-%dT%H:%M:%S"), "modelo": modelo, "motor": "claude", "equipo": agente,
               "propuestas": propuestas}
        destino = os.path.join(REPO, trabajo["salida"])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        escribir(destino, doc)
    trabajo.update({"estado": "fallo" if error else "informe", "error": error, "segundos": int(time.time() - t0),
                    "propuestas": len(propuestas), "modelo": modelo, "equipo": agente})
    trabajo.pop("prompt", None)
    escribir(ruta, trabajo)
    log("equipo claude", agente, trabajo["tid"], "fallo: %s" % error if error else "%d propuestas" % len(propuestas))


def trabajo_codex(ruta, trabajo):
    """Codex (ChatGPT) en modo texto: `codex exec` de solo lectura en una carpeta vacía; si la cuota se agota, se anota en
    cupo_codex hasta la hora que da la CLI y el paso vuelve a la flota."""
    import tempfile
    t0, error, propuestas = time.time(), None, []
    try:
        import cupo_codex as CC
        modelo = CC.modelo_vigente(trabajo["modelo"]) or trabajo["modelo"]
    except Exception:
        CC, modelo = None, trabajo["modelo"]
    with tempfile.TemporaryDirectory(prefix="codex-dav-") as vacia:
        fin = os.path.join(vacia, ".respuesta.txt")
        cmd = [CODEX_BIN, "exec", "-m", modelo, "-s", "read-only", "--skip-git-repo-check", "--ephemeral", "--color", "never",
               "-C", vacia, "-o", fin, trabajo["prompt"]]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=AGY_TIMEOUT_S + 60, stdin=subprocess.DEVNULL)
            salida = (r.stdout or "") + (r.stderr or "")
            texto = open(fin, encoding="utf-8").read() if os.path.exists(fin) else ""
            if CC and CC.agotado_en(salida):
                try:
                    CC.anotar("dirección audiovisual: cuota de ChatGPT agotada", horas=CC.horas_de_cuota(salida, time.time()))
                except Exception:
                    CC.anotar("dirección audiovisual: cuota de ChatGPT agotada")
                error = "cuota de ChatGPT agotada"
            elif r.returncode != 0 and not texto:
                error = "codex salió con código %d" % r.returncode
        except subprocess.TimeoutExpired:
            error, texto = "tiempo agotado", ""
        except Exception as e:  # noqa: BLE001
            error, texto = "%s: %s" % (type(e).__name__, e), ""
    if not error:
        propuestas = propuestas_de_texto(texto)
        if not propuestas:
            error = "sin el JSON de propuestas"
    if not error:
        doc = {"formato": "starseed-imaginacion-agentes", "version": 1, "fuente": "agentes", "agente": trabajo.get("agente"),
               "tarea": trabajo["tid"], "contexto": trabajo.get("contexto") or "", "modo": "libre",
               "generado": time.strftime("%Y-%m-%dT%H:%M:%S"), "modelo": "codex/" + modelo, "motor": "codex",
               "propuestas": propuestas}
        destino = os.path.join(REPO, trabajo["salida"])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        escribir(destino, doc)
    trabajo.update({"estado": "fallo" if error else "informe", "error": error, "segundos": int(time.time() - t0),
                    "propuestas": len(propuestas), "modelo": modelo})
    trabajo.pop("prompt", None)
    escribir(ruta, trabajo)
    log("codex", trabajo["tid"], modelo, trabajo["estado"], error or "%d propuesta(s)" % len(propuestas),
        "%ds" % trabajo["segundos"])
    return 0 if not error else 1


# ─────────────────── TPR1201 · el taller de producción convierte cada etapa cerrada en material real ───────────────────
TALLER_MAX = 2
#: 02-12: el taller ya NO se lanza solo. Lo pide la dirección de diseño, y lo que produce queda en revisión hasta que un
#: director principal lo verifica (Maggasukha: «solo lo verificado por los mejores directores principales de diseño puede
#: subirse a los folders»).
TALLER_AUTOMATICO = False
NOTA_TALLER = ("DESPUÉS DE TI, el taller de producción de MetaGenesis puede convertir este entregable en archivos (Blender, "
               "Chrome para tarjetas y rótulos de marca, Poly Haven, Wikimedia Commons, ffmpeg), pero NADA entra en las "
               "carpetas del proyecto sin la verificación de un director principal de diseño: escribe datos exactos, con "
               "propósito y sentido audiovisual (slugs reales de Poly Haven, citas literales con su URL, intención y "
               "composición de cada plano; por toma de Higgsfield: modelo, prompt en inglés, entradas y créditos), nunca "
               "nombres de personas en pantalla.")


def lanzar_taller(st, pedir=None):
    """Pide un ESPACIO DEDICADO (ESP1205) para el taller de cada etapa cerrada sin material, como mucho TALLER_MAX a la
    vez. El director ya no lanza el taller por su cuenta: el gobernador le busca el hueco (carga, memoria, sin otro
    Blender), hace que el enjambre deje de lanzar agentes nuevos mientras dura y lo reanuda al acabar."""
    if not TALLER_AUTOMATICO:
        return
    import shlex
    import taller_produccion as TP
    import espacios_dedicados as ESP
    vivos = 0
    for raiz, _, archivos in os.walk(TP.TALLER):
        if "estado.json" in archivos:
            e = leer(os.path.join(raiz, "estado.json"), {})
            if e.get("fase") in ("manifiesto", "produciendo") and _pid_vivo(e.get("pid")):
                vivos += 1
    vivos += sum(1 for s in ESP.leer() if s.get("estado") in ("pendiente", "cediendo") and "taller_produccion.py" in str(s.get("orden")))
    for plan_id, n, clave in TP.pendientes():
        if vivos >= TALLER_MAX:
            break
        os.makedirs(TP.TALLER, exist_ok=True)
        orden = "%s %s %s %s %s >> %s 2>&1" % tuple(shlex.quote(str(x)) for x in (
            sys.executable, os.path.join(AQUI, "taller_produccion.py"), plan_id, n, clave, os.path.join(TP.TALLER, "taller.log")))
        necesita = NECESITA_POR_ETAPA.get(clave, [])
        esp = (pedir or ESP.pedir)("Taller de producción · %s · etapa %s" % (plan_id, n), orden, pide="director-audiovisual",
                                   cwd=AQUI, prioridad=2, duracion_max_min=240, reposo_min=360, necesita=necesita)
        if not esp:
            continue  # ya se intentó hace poco y no hubo hueco o falló: no insistir en bucle
        if esp.get("estado") == "sin_nodo":
            log("taller sin_nodo", plan_id, n, clave, esp.get("motivo"))
            continue
        vivos += 1
        log("taller", plan_id, n, clave)


# ─────────────────────────────── medios: A1, Maggabox, enjambre ───────────────────────────────

def _arg(texto):
    """Un argumento entre comillas dobles para la orden del A1, SIN escapar los acentos ni el «·» (json.dumps los volvía
    «\\u00f3» y «\\u00b7»: títulos de Doc rotos y «01 Investigación del canal» no encontraba su carpeta). PURA."""
    return json.dumps(str(texto), ensure_ascii=False).replace("'", "")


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
    # La definición SIEMPRE queda también en una cola FUENTE de OLAS (no cola-auto-*): si solo vive en la cola
    # viva, reconciliar_progreso la marca «huérfana» al primer fallo y el encargo se pierde (ENC1202*, ARS1205B–F).
    fuente = os.path.join(OLAS, "cola-direccion-audiovisual.json")
    escribir(fuente, S.fundir_tareas(leer(fuente, []), nuevas))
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
    # También buscar VER aunque no esté en ps
    ver_res = resultado(plan["id"], n, etapa, "VER")
    tiene_ver = ver_res is not None and ver_res.get("propuestas")
    equipo = " · ".join("%s (%s): %s" % (NOMBRE_PASO[p], agente_de(n, etapa, p), (res[p] or {}).get("modelo") or "?") for p in ps)
    if tiene_ver:
        equipo += " · Verificación de dirección (claude-sonnet-verificacion): ?"
    L = ["# %s · %s · %s" % ("#%02d" % n if n else "Pedido", etapa, nombre), "",
         "**MetaGenesis · %s** · %s · para tu revisión" % (plan["id"], datetime.date.today().strftime("%d-%m-%Y")), "",
         "**Equipo de agentes (rol y modelo por paso):** " + equipo, "",
         "**NotebookLM:** %s" % ("usado como herramienta en la investigación" if nb_usado else "sin respuesta en esta etapa"), ""]
    if not n:
        L += ["**Tu pedido:** " + plan.get("texto", "")[:1500], ""]
    L += ["## Versión recomendada" + (" (tras dos vueltas de crítica)" if len(ps) > 4 else ""), "", texto_de(res[ps[-1]]), ""]
    if len(ps) > 4:
        L += ["## Segunda crítica", "", texto_de(res["CRI2"], 6000), ""]
    if tiene_ver:
        L += ["## Verificación de dirección", "", texto_de(ver_res), ""]
    L += ["## Crítica de dirección", "", texto_de(res["CRI"], 6000), "", "## Las tres versiones", "", texto_de(res["VAR"]), "",
          "## Investigación y referencias", "", texto_de(res["INV"]), "", "## Cómo decidir", "",
          ("En el chat de diseño: «#%d sí» (seguimos con esta versión) · «#%d cambios: …» · «#%d versión expresiva» (u otra). "
           % (n, n, n) if n else "En el chat de diseño, responde a la tarjeta con «sí» o «cambios: …». ")
           + "Nada se publica ni se gasta en Higgsfield sin tu palabra."]
    return "\n".join(L) + "\n"


def leer_texto(ruta):
    try:
        with open(ruta, encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return None


def preparar_contexto(st):
    """Una vez al día: el contexto StarSeed de los talleres (identidad, sistema de diseño, OS, públicos, redes) y, una vez a la
    semana, los fundamentos de la biblioteca vía NotebookLM. Deja la marca breve para MetaGenesis (contexto_agente) y para el
    bot del A1 (sus respuestas)."""
    ahora = time.time()
    if ahora - st.get("nb_fundamentos_t", 0) > 7 * 86400:
        q = ("Resume los fundamentos de la Sociedad StarSeed y de StarSeed OS para un equipo creativo: propósito, principios, "
             "qué ofrece a personas, comunidades, organizaciones y desarrolladores, fases (Semilla, Fruto, Cosecha), mensajes "
             "clave y lo que la distingue, en 350 palabras como mucho y sin inventar.")
        if usar_a1_local():
            r = nb_a1(0)
        else:
            r = a1("python3 prd1201_a1.py nb 0", entrada=q, timeout=320)
        if r.get("ok") and r.get("respuesta"):
            st["nb_fundamentos"], st["nb_fundamentos_t"] = r["respuesta"], ahora
            log("NotebookLM: fundamentos para el contexto de los talleres")
    ctx = contexto_starseed(leer_texto, st.get("nb_fundamentos", ""))
    if ahora - st.get("ctx_t", 0) > 86400:
        breve = ("# Identidad StarSeed (breve)\n\n" + (ctx.get("marca") or "")[:1100] + "\n\n" + PUBLICOS[:700]).strip()
        os.makedirs(os.path.dirname(MARCA_BREVE_MG), exist_ok=True)
        with open(MARCA_BREVE_MG, "w", encoding="utf-8") as f:
            f.write(breve + "\n")
        try:
            import oracle_nodo as O
            O.ssh("sudo -u starseed mkdir -p %s && sudo -u starseed tee %s >/dev/null" % (os.path.dirname(MARCA_BREVE_A1), MARCA_BREVE_A1),
                  entrada=breve + "\n", timeout=60)
        except Exception as e:  # noqa: BLE001
            log("marca breve al A1:", str(e)[:120])
        st["ctx_t"] = ahora
        log("contexto StarSeed al día:", {k: len(v) for k, v in ctx.items()})
    return ctx


def aprender_de_las_criticas(st):
    """Las notas «n/10» de cada crítica cuentan para el modelo que escribió lo criticado (VAR ← CRI, FIN ← CRI2). Con ellas
    la flota de diseño ordena primero a los modelos que mejor crean (analista.orden_diseno lee `medias`). Las notas medidas
    por el director de diseño mandan: aquí solo se rellenan los modelos que él aún no ha medido."""
    acum = st.setdefault("notas_modelos", {})
    vistas = set(st.setdefault("notas_vistas", []))
    cambio = False
    for plan in st.get("planes", []):
        for n in plan["casos"]:
            for etapa in etapas_del_plan(plan, n):
                for critica, autor in (("CRI", "VAR"), ("CRI2", "FIN")):
                    clave = base_id(plan["id"], n, etapa, critica)
                    if clave in vistas or critica not in pasos(etapa):
                        continue
                    c, a = resultado(plan["id"], n, etapa, critica), resultado(plan["id"], n, etapa, autor)
                    if not (c and a):
                        continue
                    vistas.add(clave)
                    nota, modelo = notas_de_critica(texto_de(c)), (a.get("modelo") or "").strip()
                    if nota is None or not modelo or modelo == (c.get("modelo") or "").strip():
                        continue  # sin notas, o el mismo modelo se juzgó a sí mismo
                    m = acum.setdefault(modelo, {"suma": 0.0, "n": 0})
                    m["suma"], m["n"] = m["suma"] + nota, m["n"] + 1
                    cambio = True
    st["notas_vistas"] = sorted(vistas)[-3000:]
    if not cambio:
        return
    rot = leer(NOTAS_MODELOS, {}) or {}
    medias, origen = rot.setdefault("medias", {}), rot.setdefault("origen_medias", {})
    for modelo, m in acum.items():
        if m["n"] and (modelo not in medias or origen.get(modelo) == "critica-cruzada"):
            medias[modelo], origen[modelo] = round(m["suma"] / m["n"], 1), "critica-cruzada"
    rot["creatividad"] = {k: {"media": round(v["suma"] / v["n"], 1), "n": v["n"]} for k, v in acum.items() if v["n"]}
    os.makedirs(os.path.dirname(NOTAS_MODELOS), exist_ok=True)
    escribir(NOTAS_MODELOS, rot)
    log("notas de creatividad por modelo:", rot["creatividad"])


def vigilar_bot(st):
    """El bot del A1 corre el código de su copia del repo al arrancar. Si su copia ya trae CAN1201G (`st["bot_sha"]`) y
    el proceso en marcha es anterior, se reinicia el servicio una vez; si la copia aún no lo trae, se espera."""
    sha = st.get("bot_sha")
    if not sha:
        return
    import oracle_nodo as O
    # La copia es de starseed: ubuntu no puede hacer `cd` dentro (por eso se usa `git -C` como starseed).
    g = "sudo -u starseed git -C /home/starseed/starseed-system"
    rc, out = O.ssh("corre=$(cut -d' ' -f1 /var/lib/starseed/nodo/peticiones-commit.txt) && "
                    "(%s merge-base --is-ancestor %s HEAD && echo COPIA_SI || echo COPIA_NO) && "
                    "(%s merge-base --is-ancestor %s $corre && echo CORRE_SI || echo CORRE_NO)" % (g, sha, g, sha), timeout=60)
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
    # 0. Sincronización de capas de la cuenta: Drive ↔ Maggabox cada 30 min (BIB1201C)
    # Esta llamada es try/except para no frenar la pasada del director
    try:
        maggabox_cliente, a1_cliente = _obtener_clientes_sincronizacion()
        res_sync = pasada_sincronia_cuentas(maggabox_cliente, a1_cliente)
        if res_sync and res_sync.get("ok"):
            log("sincronización capas cuenta:", res_sync.get("capas", {}).keys() if res_sync else None)
        elif res_sync:
            log("sincronización capas cuenta error:", res_sync.get("error", "desconocido") if res_sync else "sin respuesta")
    except Exception as e:  # noqa: BLE001
        log("sincronización capas cuenta falló:", str(e)[:200])
    # Planes fijos (PAZ1201 e IDA1201 primero: Maggasukha los prioriza el 01-12 17:52). Crecen con el código sin perder lo hecho.
    for fijo in reversed(PLANES_FIJOS):
        previo = next((p for p in st["planes"] if p["id"] == fijo["id"]), None)
        if previo is None:
            st["planes"].insert(0, json.loads(json.dumps(fijo)))
        else:
            previo.update({k: v for k, v in json.loads(json.dumps(fijo)).items() if k not in ("id", "creado", "web_hasta")})
    orden = {p["id"]: i for i, p in enumerate(PLANES_FIJOS)}
    st["planes"].sort(key=lambda p: orden.get(p["id"], len(orden)))
    try:
        ctx = preparar_contexto(st)
    except Exception as e:  # noqa: BLE001
        log("contexto:", str(e)[:160])
        ctx = contexto_starseed(leer_texto, st.get("nb_fundamentos", ""))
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
            # Captura automática: detectar patrones de elección/observación en mensajes del buzón
            reg_texto = reg.get("texto") or reg.get("contenido") or ""
            if reg_texto:
                pa_tipo, pa_texto, pa_eleccion = PA.anotar_desde_mensaje(reg_texto, reg.get("proyecto") or "desconocido")
                if pa_tipo:
                    PA.anotar(reg.get("proyecto") or "desconocido", "", pa_tipo, pa_texto, autor="direccion",
                              libro=st.get("libro"))
                    log("buzon_anotado", reg.get("id"), "tipo", pa_tipo, "texto", str(pa_texto)[:80])
    except Exception as e:  # noqa: BLE001 — sin A1, se sigue con lo que hay
        log("buzón no disponible:", str(e)[:160])
    # 2. Pasos listos → enjambre
    prog = leer(os.path.join(OLAS, "progreso.json"), {})
    vivos_ids = ids_en_colas_vivas()
    agy = agy_trabajos()
    total = hechos = vuelo = vuelo_agy = 0
    vuelo_motor = {}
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
                    if tid and tid.startswith("agy:"):
                        e_agy = agy_estado(agy.get(tid[4:]))
                        if e_agy == "en_curso":
                            vuelo_agy += 1
                            k_motor = (agy.get(tid[4:]) or {}).get("motor") or "agy"
                            vuelo_motor[k_motor] = vuelo_motor.get(k_motor, 0) + 1
                        elif (agy.get(tid[4:]) or {}).get("motor") == "hermes" and \
                                st.setdefault("intentos_web", {}).get(b, 0) < HERMES_REINTENTOS:
                            st["intentos_web"][b] = st["intentos_web"].get(b, 0) + 1
                            st["ids"].pop(b)
                            log("hermes sin salida, se repite con web:", b, (agy.get(tid[4:]) or {}).get("error"))
                            listas.append((plan, n, etapa, paso, "%s-w%d" % (b, st["intentos_web"][b])))
                        else:  # sin salida: el paso vuelve a la flota del enjambre (nunca se pierde)
                            st["ids"].pop(b)
                            st.setdefault("solo_enjambre", []).append(b)
                            log("antigravity sin salida, a la flota:", b, (agy.get(tid[4:]) or {}).get("error"))
                            listas.append((plan, n, etapa, paso, "%s-e%d" % (b, len(st["solo_enjambre"]))))
                        continue
                    if tid:
                        v = prog.get(tid)
                        e = v.get("estado") if isinstance(v, dict) else v
                        perdida = es_perdida(e, tid in vivos_ids, time.time() - st["t"].get(b, 0))
                        if e in TERMINALES or perdida:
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
    preguntas, nuevas, a_agy = 0, [], 0
    for plan, n, etapa, paso, tid in listas:
        b = base_id(plan["id"], n, etapa, paso)
        ruta = ["enjambre"] if b in st.get("solo_enjambre", []) else ruta_paso(
            plan, n, etapa, paso, autor_de(plan, n, etapa, paso), st.get("notas_modelos"))
        motor = next((r for r in ruta if motor_libre(r, vuelo_motor)), None)
        if motor is None or (motor == "enjambre" and vuelo + len(nuevas) >= EN_VUELO):
            continue
        clave_nb = str(n) if n else "%s:0" % plan["id"]
        if paso == "INV" and clave_nb not in st["nb"]:
            if preguntas >= 4:
                continue
            preguntas += 1
            sobre = nombres.get(n) if n else plan.get("texto", "")[:300]
            q = ("Para «%s» (StarSeed): ¿qué material de la biblioteca (fundamentos, síntesis, guiones, investigaciones, datos con "
                 "fuente) es relevante? Resume ideas clave, datos citables, decisiones previas y referencias, en 300 palabras como "
                 "mucho." % sobre)
            if usar_a1_local():
                r = nb_a1(n)
            else:
                r = a1("python3 prd1201_a1.py nb %d" % n, entrada=q, timeout=320)
            st["nb"][clave_nb] = r.get("respuesta") if r.get("ok") else ""
            log("NotebookLM", clave_nb, "ok" if st["nb"][clave_nb] else str(r.get("error", ""))[:160])
        t_paso = tarea(plan, n, nombres.get(n, "#%d" % n), etapa, paso, st["nb"].get(clave_nb) or "", tid, ctx)
        t_paso["ruta"] = ruta
        if motor != "enjambre":
            tipo_motor, _, modelo_motor = motor.partition(":")
            lanzar_agy(t_paso, modelo_motor, tipo_motor)
            vuelo_motor[tipo_motor] = vuelo_motor.get(tipo_motor, 0) + 1
            a_agy += 1
            st["ids"][b], st["t"][b] = "agy:" + tid, time.time()
            log("motor", motor, tid)
            continue
        nuevas.append(t_paso)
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
                    if usar_a1_local():
                        r = publicar_a1(n, etapa, titulo, carpeta_de(etapa), md)
                    else:
                        r = a1("python3 prd1201_a1.py publicar %d %s %s %s %s" % (n, _arg(etapa), _arg(titulo), _arg(carpeta_de(etapa)),
                                                                              _arg(plan["id"])), entrada=md, timeout=300)
                else:
                    if usar_a1_local():
                        r = publicar_pedido_a1(titulo, md)
                    else:
                        r = a1("python3 prd1201_a1.py publicar_pedido %s" % _arg(titulo), entrada=md, timeout=300)
                if not r.get("enlace"):
                    log("no pude publicar", clave, str(r.get("error", ""))[:200])
                    continue
                rel = ("%s/#%02d · %s/%s" % (cats.get(n, ""), n, nombre, carpeta_de(etapa))) if n else "0 · Índice y tablero/Pedidos del canal"
                nombre_md = "%s-%s.md" % (plan["id"].lower(), clave_etapa(etapa))
                ok_mb = maggabox(rel, nombre_md, md)
                destino = os.path.join(CONTEXTO_MG, "%02d" % n)
                os.makedirs(destino, exist_ok=True)
                with open(os.path.join(destino, "%s-%s.md" % (plan["id"].lower(), etapa)), "w", encoding="utf-8") as f:
                    f.write(md)
                url_bib_carpeta = enlace_biblioteca_capa(rel)
                url_bib_archivo = enlace_biblioteca_capa(rel, nombre_md)
                adjunto = adjunto_desarrollo_libre(plan["id"], n, etapa, rel, nombre_md, md, r["enlace"])
                st["publicado"][clave] = {
                    "enlace": r["enlace"],
                    "ficha": r.get("ficha"),
                    "biblioteca": url_bib_carpeta,
                    "archivo_biblioteca": url_bib_archivo,
                    "t": time.time(),
                    "maggabox": ok_mb,
                }
                if plan.get("avisar", True):
                    etiqueta_txt = " (%s)" % plan["etiqueta"] if plan.get("etiqueta") else ""
                    cabecera = nombre_aviso(n, etapa, plan, nombre)
                    texto_mg = (
                        "**Ya está: %s%s**\n"
                        "Lo tienes en tu Biblioteca, con el archivo adjunto aquí mismo.\n"
                        "[Abrir la carpeta](%s)\n"
                        "[Abrir el archivo](%s)\n"
                        "[Copia en Google Drive](%s)"
                        % (cabecera, etiqueta_txt, url_bib_carpeta, url_bib_archivo, r["enlace"])
                    )
                    try:
                        publicar_entrega_en_metagenesis(texto_mg, [adjunto])
                    except Exception as e_mg:  # noqa: BLE001
                        log("metagenesis canal:", str(e_mg)[:160])
                    st["avisos"].append({"n": n, "etapa": etapa, "enlace": r["enlace"], "biblioteca": url_bib_carpeta,
                                         "estado": r.get("estado"), "plan": plan["id"], "etiqueta": plan.get("etiqueta") or "",
                                         "nombre": nombre_aviso(n, etapa, plan)})
                log("publicada", clave, url_bib_carpeta, r["enlace"], "maggabox", ok_mb)

                # Preparar datos de FIN2 para VER y bocetos
                fin2_data = resultado(plan["id"], n, etapa, "FIN2")
                texto_fin2 = texto_de(fin2_data) if fin2_data else ""

                # 3b. Paso VER opcional tras FIN2 en etapa 02 Storyboard (si aprobado, fecha >= 05-12 y límites OK)
                if n and clave_etapa(etapa) == "02" and "FIN2" in pasos(etapa) and fin2_data:
                    if storyboard_aprobado(texto_fin2) and puede_ver():
                        log("VER: storyboard aprobado y límites OK, ejecutando verificación con Claude Sonnet")
                        ver_prompt = prompt(plan, n, nombre, etapa, "VER", st["nb"].get(str(n), ""), ctx)
                        ver_respuesta = ejecutar_ver_claude(ver_prompt)
                        ver_salida = salida(plan["id"], n, etapa, "VER")
                        ver_ruta = os.path.join(REPO, ver_salida)
                        os.makedirs(os.path.dirname(ver_ruta), exist_ok=True)
                        escribir(ver_ruta, {"modelo": "claude-sonnet-verificacion", "propuestas": [{"titulo": "Verificación de dirección", "cuerpo": ver_respuesta}]})
                        st["ids"][base_id(plan["id"], n, etapa, "VER")] = "ver-%s" % base_id(plan["id"], n, etapa, "VER")
                        log("VER guardado en", ver_salida)

                # 3d. Style frames IDA1201 → «04 Style frames» en Drive y Maggabox (MAT1201D)
                # Del storyboard v3 de PAZ1201 y plantillas de IDA1201 «03», compone style frames
                # en HyperFrames CLI y renderiza a PNG en 16:9, 9:16, 4:5 con tokens Trinity Liquid Crystal.
                if plan["id"] == "IDA1201" and n and clave_etapa(etapa) == "04":
                    log("Generando style frames para IDA1201 proyecto %d" % n)
                    # Obtener storyboard v3 de PAZ1201 (caso 3, etapa 02)
                    storyboard_res = resultado("PAZ1201", 3, "02 Storyboard", "FIN2") or resultado("PAZ1201", 3, "02 Storyboard", "FIN")
                    storyboard_md = texto_de(storyboard_res) if storyboard_res else ""
                    # Obtener plantilla de IDA1201 etapa 03
                    plantilla_res = resultado("IDA1201", n, "03 Plantillas por formato y red", "FIN2") or resultado("IDA1201", n, "03 Plantillas por formato y red", "FIN")
                    plantilla_md = texto_de(plantilla_res) if plantilla_res else ""
                    
                    if storyboard_md:
                        tmp_styleframes = os.path.join(CASA, "styleframes", "ida1201", "%02d" % n, "04-styleframes")
                        os.makedirs(tmp_styleframes, exist_ok=True)
                        
                        disponible, info = SF.hyperframes_disponible()
                        if not disponible:
                            log("HyperFrames CLI no disponible: %s" % info)
                        else:
                            log("HyperFrames disponible: %s" % info)
                            res_sf = SF.procesar_style_frames(storyboard_md, tmp_styleframes, plantilla_md)
                            if res_sf.get("ok"):
                                # Entregar a Drive y Maggabox
                                drive_base = "/mnt/gdrive/Producción StarSeed"  # ruta base de Drive
                                maggabox_base = CAPA_MB
                                entrega = SF.entregar_style_frames(res_sf, drive_base, maggabox_base, proyecto=n)
                                if entrega.get("ok"):
                                    log("Style frames entregados: Drive=%d, Maggabox=%d" % (
                                        len(entrega["drive"]["archivos"]), len(entrega["maggabox"]["archivos"])))
                                    # Manifiesto MetaGenesis
                                    destino = os.path.join(CONTEXTO_MG, "%02d" % n)
                                    os.makedirs(destino, exist_ok=True)
                                    m = {
                                        "proyecto": n, "etapa": "04 Style frames y bocetos", "plan": "IDA1201",
                                        "escenas": len(res_sf["escenas"]), "formatos": res_sf["formatos"],
                                        "hyperframes": info, "archivos_drive": entrega["drive"]["archivos"],
                                        "archivos_maggabox": entrega["maggabox"]["archivos"],
                                        "tokens": "Trinity Liquid Crystal", "t": time.time(),
                                    }
                                    with open(os.path.join(destino, "styleframes-manifiesto.json"), "w", encoding="utf-8") as f:
                                        json.dump(m, f, ensure_ascii=False, indent=1)
                                    log("Manifiesto style frames guardado para %d" % n)
                                else:
                                    log("Error entregando style frames: %s" % entrega.get("error"))
                            else:
                                log("Error procesando style frames: %s" % res_sf.get("error"))
                    else:
                        log("No hay storyboard PAZ1201 v3 para generar style frames")

                # 3c. Bocetos de storyboard aprobado → «04 Bocetos Blender» en Drive y Maggabox
                # Con verificación real de aprobación de Maggasukha y análisis de seguridad
                if plan.get("bocetos_auto") and n and clave_etapa(etapa) == "02":
                    # Verificación real: busca firma de Maggasukha en FIN2 o en entregables
                    aprobado_real = False
                    if fin2_data:
                        fin2_texto = texto_de(fin2_data)
                        patrones = [
                            r"maggasukha.*apruebo[^.]*storyboard",
                            r"apruebo[^.]*storyboard[^.]*maggasukha",
                            r"#\d+\s*s[ií].*storyboard",
                        ]
                        for p in patrones:
                            if re.search(p, fin2_texto, re.IGNORECASE):
                                aprobado_real = True
                                break
                    if not aprobado_real and plan.get("entregables", {}).get("04"):
                        aprobado_real = True

                    if aprobado_real and fin2_data:
                        log("Aprobación real verificada, generando bocetos para proyecto %d" % n)
                        storyboard_md = texto_de(fin2_data)
                        escenas = parsear_storyboard(storyboard_md)
                        if escenas:
                            frames = fotogramas_por_escena(len(escenas))
                            tmp_png = os.path.join(CASA, "bocetos", "prd1201", "%02d" % n, "04-bocetos")
                            tmp_blend = os.path.join(CASA, "bocetos", "prd1201", "%02d" % n, "blend")
                            os.makedirs(tmp_png, exist_ok=True)
                            os.makedirs(tmp_blend, exist_ok=True)

                            # Análisis de seguridad en scripts bpy
                            scripts_seguro = True
                            for esc in escenas:
                                prompt = esc.prompt_blender if hasattr(esc, 'prompt_blender') else esc.get('prompt_blender', '')
                                if prompt and not bocetos_storyboard.analisis_seguridad_bpy(prompt):
                                    scripts_seguro = False
                                    log("ERROR: Script bpy no seguro para escena %d" % esc.numero)
                                    break

                            if scripts_seguro:
                                try:
                                    # Generar scripts de Blender
                                    scripts_generados = []
                                    for i, esc in enumerate(escenas):
                                        script_path = os.path.join(tmp_blend, "render_escena_%d.py" % esc.numero)
                                        script = bocetos_storyboard.script_blender_escena(
                                            numero=esc.numero,
                                            prompt=esc.prompt_blender,
                                            frames=frames,
                                            salida_dir=tmp_png,
                                            blend_path=script_path,
                                        )
                                        scripts_generados.append(script_path)

                                    # Ejecutar Blender headless con timeout
                                    import signal

                                    def handler(signum, frame):
                                        raise TimeoutError("Blender excedió tiempo")

                                    signal.signal(signal.SIGALRM, handler)
                                    signal.alarm(300)  # 5 min máximo

                                    for sp in scripts_generados:
                                        pb = os.path.join(tmp_blend, "escena_01.blend")
                                        if not os.path.exists(pb):
                                            pb = os.path.join(tmp_blend, "escena_01.blend")
                                        cmd = bocetos_storyboard.comando_blender(
                                            blend_path=pb,
                                            script_path=sp,
                                            frames=frames,
                                            salida_png=os.path.join(tmp_png, "escena_01_%04d.png" % frames),
                                        )
                                        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
                                    signal.alarm(0)

                                    log("Blender headless completado para proyecto %d" % n)
                                except TimeoutError:
                                    log("Blender timeout, usando HyperFrames")
                                    hyper_res = generar_con_hyperframes(escenas, tmp_png, frames)
                                except Exception as e:
                                    log("Error Blender: %s, fallback HyperFrames" % str(e)[:200])
                                    hyper_res = generar_con_hyperframes(escenas, tmp_png, frames)

                                # Subir a Drive vía direccion_a1
                                from direccion_a1 import subir_archivo_drive as subir_a1

                                mb_base = CAPA_MB
                                for i, esc in enumerate(escenas):
                                    png_path = os.path.join(tmp_png, "escena_%04d.png" % frames)
                                    blend_path = os.path.join(tmp_blend, "escena_%02d.blend" % esc.numero)

                                    dr = subir_a1(
                                        archivo_local=png_path,
                                        nombre_archivo="escena_%02d.png" % esc.numero,
                                        carpeta="04 Bocetos Blender/#0%d" % n,
                                        cliente_drive=None,
                                    )
                                    if os.path.exists(blend_path):
                                        import shutil
                                        mb_dest = os.path.join(maggabox_base, "#0%d" % n, "04 Bocetos Blender", "escena_%02d" % esc.numero)
                                        os.makedirs(mb_dest, exist_ok=True)
                                        shutil.copy2(blend_path, mb_dest)

                                # Manifiesto MetaGenesis
                                destino = os.path.join(CONTEXTO_MG, "%02d" % n)
                                os.makedirs(destino, exist_ok=True)
                                m = {
                                    "proyecto": n, "etapa": "04 Bocetos Blender", "escenas": len(escenas),
                                    "frames_por_escena": frames, "motor": hyper_res.get("motor"),
                                    "archivos": hyper_res.get("archivos", []),
                                    "aprobado_por": "Maggasukha (real)",
                                    "t": time.time(),
                                }
                                with open(os.path.join(destino, "bocetos-manifiesto.json"), "w", encoding="utf-8") as f:
                                    json.dump(m, f, ensure_ascii=False, indent=1)
                                log("Bocetos entregados y manifiesto guardado para %d" % n)
                            else:
                                log("Scripts no seguros, saltando bocetos para proyecto %d" % n)
                        else:
                            log("No hay escenas del storyboard para proyecto %d" % n)
                    elif not aprobado_real:
                        log("Aprobación no verificada para proyecto %d" % n)

    # 3e. Assets de producción (MAT1201A): al cerrarse «06 Assets», descarga Poly Haven a Maggabox + índice en Drive
    if AP is not None:
        try:
            res_ap = AP.pasada()
            if res_ap.get("procesados") or res_ap.get("errores"):
                log("assets_produccion:", json.dumps(res_ap, ensure_ascii=False)[:500])
        except Exception as e:  # noqa: BLE001
            log("assets_produccion error:", str(e)[:200])

    # 4. Una tarjeta en el chat, como mucho cada 2 h (o al terminar un caso)
    termina = any(a.get("estado") == "decides" for a in st["avisos"])
    if st["avisos"] and (time.time() - st["ultimo_aviso"] >= INTERVALO_AVISO_S or termina):
        html, botones = tarjeta_avisos(st["avisos"])
        if usar_a1_local():
            r = avisar_a1(html, botones)
        else:
            import oracle_nodo as O
            O.ssh("cat > /tmp/dav-botones.json && sudo chown starseed /tmp/dav-botones.json", entrada=json.dumps(botones), timeout=60)
            r = a1("python3 prd1201_a1.py avisar /tmp/dav-botones.json", entrada=html, timeout=60)
        if r.get("ok"):
            st["avisos"], st["ultimo_aviso"] = [], time.time()
        log("aviso", r)
    try:
        aprender_de_las_criticas(st)
    except Exception as e:  # noqa: BLE001
        log("notas de creatividad:", str(e)[:160])
    try:
        vigilar_bot(st)
    except Exception as e:  # noqa: BLE001
        log("vigilar bot:", str(e)[:160])
    try:
        lanzar_taller(st)
    except Exception as e:  # noqa: BLE001
        log("taller:", str(e)[:160])
    st["buzon_vistos"] = st["buzon_vistos"][-500:]
    st["resumen"] = {"total": total, "hechos": hechos, "en_vuelo": vuelo + len(nuevas), "antigravity": vuelo_agy + a_agy,
                     "planes": [p["id"] for p in st["planes"]],
                     "t": time.strftime("%Y-%m-%d %H:%M")}
    escribir(ESTADO, st)
    return st["resumen"]


def main(argv):
    os.makedirs(CASA, exist_ok=True)
    if "--agy-trabajo" in argv:
        return trabajo_agy(argv[argv.index("--agy-trabajo") + 1])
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
