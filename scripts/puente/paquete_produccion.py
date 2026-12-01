#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Paquete de producción por proyecto (HGF1129E + PRO1130A).

Crea y valida el paquete de una pieza del flujo: carpetas en Drive, copia
local, almacén en la Maggabox (ruta nueva bajo capas_privadas), paquete.json
con 10 etapas estándar (00-09) o 4 de alcance (00-03), y escenas.json.
Solo Maggasukha aprueba etapas. `crear_proyecto()` hace de una vez:
número de caso, árbol Drive/Maggabox, vínculo Higgsfield (crear no gasta),
ficha inicial y tarjeta 🎬. Pruebas sin red (Drive, SSH, CLI falsos).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import produccion_estructura as pe

def _home() -> Path:
    return Path.home()


def _proyectos_path() -> Path:
    return _home() / ".starseed" / "produccion" / "higgsfield" / "proyectos.json"


def _paquetes_path() -> Path:
    return _home() / ".starseed" / "produccion" / "paquetes"

# Usar taxonomía de produccion_estructura
ETAPAS_ESTANDAR = pe.ETAPAS_ESTANDAR  # 10 etapas: 00-09
ETAPAS_ALCANCE = pe.ETAPAS_ALCANCE    # 4 etapas: 00-03
# Nombres de carpetas con prefijo de número (para Drive y local)
CARPETAS_ESTANDAR = ["%s %s" % (num, nombre) for num, nombre in ETAPAS_ESTANDAR if num != "00"] + ["00 Ficha y plan"]
CARPETAS_ALCANCE = ["%s %s" % (num, nombre) for num, nombre in ETAPAS_ALCANCE]

ESTADOS = {"borrador", "en revisión", "aprobado"}
CAMPOS_ESCENA = ["plano", "lente", "movimiento", "luz", "paleta", "duracion_s",
                 "sonido", "referencias", "modelo_previsto", "fotograma_inicio", "fotograma_fin"]
PERSONAS = {"maggasukha", "alex"}
AGENTES = ("agente", "agent", "claude", "codex", "hermes", "antigravity",
           "astra", "opencode", "gpt", "modelo", "bot", "jev")
SSH_BASE = ["ssh", "-i", os.path.expanduser("~/.ssh/starseed_nodo1"),
            "-o", "AddressFamily=inet", "-o", "BatchMode=yes",
            "-o", "ConnectTimeout=8",
            "-o", "UserKnownHostsFile=" + os.path.expanduser("~/.ssh/known_hosts_starseed_nodo"),
            "maggasukha@starseed-nodo-1.local"]


def _ahora(ahora: Optional[datetime] = None) -> str:
    return (ahora or datetime.now(timezone.utc)).isoformat()


def _leer(ruta: Any, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir(ruta: Any, datos: Any) -> None:
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)


def es_persona(por: Any) -> bool:
    """Solo Maggasukha (o el identificador histórico Alex) aprueba; un agente no."""
    nombre = str(por or "").strip().lower()
    if not nombre or any(agente in nombre for agente in AGENTES):
        return False
    return nombre in PERSONAS


def _leer_env() -> Dict[str, str]:
    ruta = Path.home() / ".starseed" / "env"
    env: Dict[str, str] = {}
    try:
        with open(ruta, encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if linea and not linea.startswith("#") and "=" in linea:
                    clave, valor = linea.split("=", 1)
                    env[clave.strip()] = valor.strip().strip('"\'')
    except OSError:
        pass
    return env


def _ruta_paquete(clave: str, base: Any = None) -> Path:
    return Path(base or _paquetes_path()) / ("%s.json" % clave)


def _carpeta_local(clave: str, base: Any = None) -> Path:
    return Path(base or _paquetes_path()) / clave


def _pedir_http(metodo: str, url: str, token: str, *, params: Any = None,
                cuerpo: Any = None, datos: Any = None) -> Dict[str, Any]:
    import requests

    respuesta = requests.request(metodo, url, headers={"Authorization": "Bearer %s" % token},
                                 params=params, json=cuerpo, data=datos, timeout=20)
    if respuesta.status_code >= 400 or not respuesta.content:
        return {}
    try:
        return respuesta.json()
    except ValueError:
        return {}


class Drive:
    """Cliente mínimo de Drive de la cuenta alex-docs, con `pedir` inyectable."""

    def __init__(self, token: str, pedir: Optional[Callable[..., Dict[str, Any]]] = None):
        self.token = token
        self._pedir = pedir or _pedir_http

    @classmethod
    def desde_entorno(cls) -> Optional["Drive"]:
        token = _leer_env().get("DRIVE_TOKEN_ALEX_DOCS")
        return cls(token) if token else None

    def buscar(self, nombre: str, padre: Optional[str] = None) -> Optional[str]:
        consulta = ("name = '%s' and mimeType = 'application/vnd.google-apps.folder' "
                    "and trashed = false" % nombre.replace("'", "\\'"))
        if padre:
            consulta += " and '%s' in parents" % padre
        datos = self._pedir("GET", "https://www.googleapis.com/drive/v3/files", self.token,
                            params={"q": consulta, "fields": "files(id,name)", "pageSize": 10})
        archivos = (datos or {}).get("files") or []
        return archivos[0]["id"] if archivos else None

    def crear_carpeta(self, nombre: str, padre: Optional[str] = None) -> Optional[str]:
        cuerpo: Dict[str, Any] = {"name": nombre, "mimeType": "application/vnd.google-apps.folder"}
        if padre:
            cuerpo["parents"] = [padre]
        return (self._pedir("POST", "https://www.googleapis.com/drive/v3/files", self.token,
                            cuerpo=cuerpo) or {}).get("id")

    def crear_texto(self, nombre: str, contenido: str, padre: Optional[str] = None) -> Optional[str]:
        cuerpo: Dict[str, Any] = {"name": nombre, "mimeType": "text/plain"}
        if padre:
            cuerpo["parents"] = [padre]
        datos = self._pedir("POST", "https://www.googleapis.com/drive/v3/files", self.token, cuerpo=cuerpo)
        ident = (datos or {}).get("id")
        if ident:
            self._pedir("PATCH", "https://www.googleapis.com/upload/drive/v3/files/%s" % ident,
                        self.token, params={"uploadType": "media"}, datos=contenido.encode("utf-8"))
        return ident


def _ssh(argv: List[str]) -> Dict[str, Any]:
    try:
        proceso = subprocess.run(argv, capture_output=True, text=True, timeout=20)
        return {"codigo": proceso.returncode, "stdout": proceso.stdout or "", "stderr": proceso.stderr or ""}
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}


def preparar_almacen(clave: str, numero_proyecto: str,
                     ssh: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Crea en la Maggabox la ruta nueva por categoría/proyecto/etapa."""
    ruta_nueva = pe.obtener_ruta_maggabox_proyecto(numero_proyecto)
    ruta_str = str(ruta_nueva).replace(str(Path.home()), "~")
    resultado = (ssh or _ssh)(SSH_BASE + ["mkdir", "-p", ruta_str])
    if isinstance(resultado, dict) and resultado.get("codigo", 0) != 0:
        return {"ok": False, "ruta": ruta_str,
                "motivo": resultado.get("stderr") or "no se pudo preparar el almacén"}
    return {"ok": True, "ruta": ruta_str, "ruta_path": ruta_nueva}


def _carpeta_proyecto(drive: Any, nombre: str) -> Optional[str]:
    padre = None
    for tramo in ("Pláticas y videos", "Videos", "Proyectos en desarrollo"):
        padre = drive.buscar(tramo, padre) or drive.crear_carpeta(tramo, padre)
    return drive.buscar(nombre, padre) or drive.crear_carpeta(nombre, padre)


def _etapas_para_proyecto(numero_proyecto: str) -> List[tuple[str, str]]:
    return pe.obtener_etapas_para_proyecto(numero_proyecto)


def _carpetas_para_proyecto(numero_proyecto: str) -> List[str]:
    etapas = _etapas_para_proyecto(numero_proyecto)
    # Excluir "00 Ficha y plan" de las carpetas de Drive (va en la raíz del proyecto)
    # Devolver con prefijo de número para que coincida con CARPETAS_ESTANDAR
    return ["%s %s" % (num, nombre) for num, nombre in etapas if num != "00"]


def paquete_inicial(clave: str, proyecto: Dict[str, Any], numero_proyecto: str,
                    ahora: Optional[datetime] = None) -> Dict[str, Any]:
    etapas_lista = _etapas_para_proyecto(numero_proyecto)
    etapas = {}
    for num, nombre in etapas_lista:
        carpeta = nombre if num != "00" else ""
        etapas[num] = {"nombre": nombre, "carpeta": carpeta, "estado": "borrador",
                       "version": 0, "archivo": "", "aprobador": "", "fecha": ""}
    return {"clave": clave,
            "proyecto": proyecto.get("folder_name") or proyecto.get("nombre") or clave,
            "numero_proyecto": numero_proyecto,
            "creado": _ahora(ahora), "actualizado": _ahora(ahora), "etapas": etapas,
            "escenas": "02 Escenas/escenas.json" if numero_proyecto != "10" else "",
            "higgsfield": {"project_id": proyecto.get("project_id") or proyecto.get("id") or "",
                           "carpeta": "00 Bocetos Blender"},
            "drive": {}, "almacen": {}, "bocetos_subidos": []}


def escenas_iniciales(clave: str) -> Dict[str, Any]:
    return {"version": 1, "clave": clave, "esquema": CAMPOS_ESCENA, "escenas": []}


def crear(clave: str, *, drive: Any = None, ssh: Any = None, ruta_proyectos: Any = None,
          base: Any = None, ahora: Optional[datetime] = None) -> Dict[str, Any]:
    """Arma el paquete en Drive, la Maggabox y local sin duplicar carpetas."""
    proyectos = _leer(ruta_proyectos or _proyectos_path(), {}) or {}
    if isinstance(proyectos.get("proyectos"), dict):
        proyectos = proyectos["proyectos"]
    proyecto = proyectos.get(clave)
    if not isinstance(proyecto, dict):
        return {"ok": False, "motivo": "la clave %s no está en proyectos.json" % clave}

    numero_proyecto = proyecto.get("numero") or clave
    drive = drive or Drive.desde_entorno()
    if drive is None:
        return {"ok": False, "motivo": "falta DRIVE_TOKEN_ALEX_DOCS para la cuenta alex-docs"}

    nombre = proyecto.get("folder_name") or proyecto.get("nombre") or clave
    carpeta = _carpeta_proyecto(drive, nombre)
    if not carpeta:
        return {"ok": False, "motivo": "no se pudo crear o encontrar la carpeta del vídeo en Drive"}

    carpetas_drive = _carpetas_para_proyecto(numero_proyecto)
    carpetas = {}
    for sub in carpetas_drive:
        carpetas[sub] = drive.buscar(sub, carpeta) or drive.crear_carpeta(sub, carpeta)
        if not carpetas[sub]:
            return {"ok": False, "motivo": "no se pudo crear la carpeta %s en Drive" % sub}

    almacen = preparar_almacen(clave, numero_proyecto, ssh)
    if not almacen["ok"]:
        return {"ok": False, "motivo": almacen["motivo"]}

    drive.crear_texto("Almacén pesado · %s.txt" % clave,
                      "Pesados en la Maggabox: %s" % almacen["ruta"], carpeta)

    paquete = paquete_inicial(clave, proyecto, numero_proyecto, ahora)
    paquete["drive"] = {"carpeta_id": carpeta, "carpetas": carpetas}
    paquete["almacen"] = {"ruta": almacen["ruta"], "ruta_path": str(almacen.get("ruta_path", ""))}

    local = _carpeta_local(clave, base)
    for sub in carpetas_drive:
        (local / sub).mkdir(parents=True, exist_ok=True)
    # Carpeta 00 Ficha y plan en la raíz local
    (local / "00 Ficha y plan").mkdir(parents=True, exist_ok=True)

    _escribir(_ruta_paquete(clave, base), paquete)

    if numero_proyecto != "10":  # No hay escenas.json en proyecto de alcance
        _escribir(local / "02 Escenas" / "escenas.json", escenas_iniciales(clave))

    # Subir paquete.json a Drive en carpeta Higgsfield (07 Higgsfield en estándar, 00 Ficha y plan para alcance)
    carpeta_paquete = carpetas.get("07 Higgsfield") or carpetas.get("00 Ficha y plan") or carpeta
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      carpeta_paquete)

    return {"ok": True, "clave": clave, "paquete": paquete,
            "escenas": str(local / "02 Escenas" / "escenas.json") if numero_proyecto != "10" else ""}


def estado(clave: str, *, base: Any = None) -> Dict[str, Any]:
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    etapas = paquete.get("etapas") or {}
    aprobadas = sorted((n for n, i in etapas.items() if i.get("estado") == "aprobado"),
                       key=lambda x: int(x))
    # Determinar siguiente etapa según el tipo de proyecto
    numero_proyecto = paquete.get("numero_proyecto", "0")
    etapas_lista = _etapas_para_proyecto(numero_proyecto)
    siguiente = next((n for n, _ in etapas_lista if n not in aprobadas), None)
    return {"ok": True, "clave": clave, "proyecto": paquete.get("proyecto"),
            "etapas": etapas, "aprobadas": aprobadas, "siguiente": siguiente}


def validar_escenas(escenas: Any) -> List[str]:
    problemas: List[str] = []
    if not isinstance(escenas, dict):
        return ["escenas.json no es un objeto"]
    if not isinstance(escenas.get("version"), int):
        problemas.append("escenas.json sin versión numérica")
    if not isinstance(escenas.get("esquema"), list):
        problemas.append("escenas.json sin esquema")
    else:
        faltan = [campo for campo in CAMPOS_ESCENA if campo not in escenas["esquema"]]
        if faltan:
            problemas.append("esquema de escena incompleto: faltan %s" % ", ".join(faltan))
    lista = escenas.get("escenas")
    if not isinstance(lista, list):
        problemas.append("escenas.json sin lista de escenas")
        return problemas
    for indice, escena in enumerate(lista):
        if not isinstance(escena, dict):
            problemas.append("escena %d no es un objeto" % indice)
            continue
        faltan = [campo for campo in CAMPOS_ESCENA if campo not in escena]
        if faltan:
            problemas.append("escena %d sin campos: %s" % (indice, ", ".join(faltan)))
        if not isinstance(escena.get("paleta", []), list):
            problemas.append("escena %d: paleta debe ser lista de tokens" % indice)
        if not isinstance(escena.get("referencias", []), list):
            problemas.append("escena %d: referencias debe ser lista" % indice)
        duracion = escena.get("duracion_s")
        if not isinstance(duracion, (int, float)) or isinstance(duracion, bool) or duracion < 0:
            problemas.append("escena %d: duración inválida" % indice)
    return problemas


def validar(clave: str, *, base: Any = None) -> Dict[str, Any]:
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "problemas": ["no existe el paquete de %s" % clave]}
    problemas: List[str] = []
    etapas = paquete.get("etapas") or {}
    numero_proyecto = paquete.get("numero_proyecto", "0")
    etapas_lista = _etapas_para_proyecto(numero_proyecto)

    for num, nombre in etapas_lista:
        info = etapas.get(str(num))
        if not isinstance(info, dict):
            problemas.append("falta la etapa %s (%s)" % (num, nombre))
            continue
        if info.get("estado") not in ESTADOS:
            problemas.append("etapa %s con estado inválido: %r" % (num, info.get("estado")))
        version = info.get("version")
        if not isinstance(version, int) or isinstance(version, bool) or version < 0:
            problemas.append("etapa %s sin versión válida" % num)
        if info.get("estado") == "aprobado":
            if not info.get("aprobador") or not info.get("fecha"):
                problemas.append("etapa %s aprobada sin aprobador o fecha" % num)
            elif not es_persona(info.get("aprobador")):
                problemas.append("etapa %s aprobada por un agente: %s" % (num, info.get("aprobador")))

    # Higgsfield (etapa 07 en estándar) no se aprueba sin etapas 01-05
    if numero_proyecto != "10":
        etapa_higgsfield = "07"
        if etapas.get(etapa_higgsfield, {}).get("estado") == "aprobado":
            faltan = [n for n in ["01", "02", "03", "04", "05"]
                      if etapas.get(n, {}).get("estado") != "aprobado"]
            if faltan:
                problemas.append("Higgsfield (etapa 07) no se aprueba sin las etapas 01-05: faltan %s"
                                 % ", ".join(faltan))

    if numero_proyecto != "10":
        escenas = _leer(_carpeta_local(clave, base) / "02 Escenas" / "escenas.json", None)
        if escenas is None:
            problemas.append("falta 02 Escenas/escenas.json")
        else:
            problemas.extend(validar_escenas(escenas))
    return {"ok": not problemas, "problemas": problemas}


def aprobar(clave: str, etapa: Any, por: Any, *, base: Any = None,
            ahora: Optional[datetime] = None) -> Dict[str, Any]:
    if not es_persona(por):
        return {"ok": False, "motivo": "solo Maggasukha puede aprobar; un agente no se aprueba a sí mismo"}
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    info = (paquete.get("etapas") or {}).get(str(etapa))
    if not isinstance(info, dict):
        return {"ok": False, "motivo": "la etapa %s no existe" % etapa}
    info["estado"] = "aprobado"
    info["aprobador"] = str(por).strip()
    info["fecha"] = _ahora(ahora)
    info["version"] = max(1, int(info.get("version") or 0) + 1)
    paquete["actualizado"] = _ahora(ahora)
    _escribir(_ruta_paquete(clave, base), paquete)
    return {"ok": True, "clave": clave, "etapa": str(etapa), "paquete": paquete}


def _id_asset(salida: str) -> str:
    try:
        datos = json.loads(salida or "{}")
    except ValueError:
        return ""
    if isinstance(datos, dict):
        for clave in ("id", "asset_id", "upload_id"):
            if datos.get(clave):
                return str(datos[clave])
    return ""


def _lanzar(argv: List[str]) -> Dict[str, Any]:
    try:
        proceso = subprocess.run(argv, capture_output=True, text=True, timeout=120)
        return {"codigo": proceso.returncode, "stdout": proceso.stdout or "", "stderr": proceso.stderr or ""}
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}


def subir_bocetos(clave: str, *, lanzar: Any = None, base: Any = None,
                  cli: str = "higgsfield") -> Dict[str, Any]:
    """Sube los fotogramas de 04 Bocetos Blender a «00 Bocetos Blender» (no gasta créditos)."""
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    proyecto_id = (paquete.get("higgsfield") or {}).get("project_id")
    if not proyecto_id:
        return {"ok": False, "motivo": "el paquete no tiene project_id de Higgsfield"}
    carpeta = _carpeta_local(clave, base) / "04 Bocetos Blender"
    fotos = sorted(p for p in carpeta.glob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".exr")) \
        if carpeta.is_dir() else []
    subidos_pkg = paquete.setdefault("bocetos_subidos", [])
    pendientes = [p for p in fotos if p.name not in subidos_pkg]
    if not pendientes:
        return {"ok": True, "subidos": [], "motivo": "no hay fotogramas nuevos en 04 Bocetos Blender"}
    lanzar = lanzar or _lanzar
    subidos, fallos = [], []
    for foto in pendientes:
        subida = lanzar([cli, "upload", "create", str(foto), "--json"])
        asset = _id_asset(subida.get("stdout"))
        if subida.get("codigo") != 0 or not asset:
            fallos.append("%s: %s" % (foto.name, subida.get("stderr") or "upload create falló"))
            continue
        alta = lanzar([cli, "project", "assets", "add", str(proyecto_id),
                       "--folder", "00 Bocetos Blender", "--asset", asset])
        if alta.get("codigo") != 0:
            fallos.append("%s: %s" % (foto.name, alta.get("stderr") or "project assets add falló"))
            continue
        subidos.append(foto.name)
        subidos_pkg.append(foto.name)
    paquete["actualizado"] = _ahora()
    _escribir(_ruta_paquete(clave, base), paquete)
    return {"ok": not fallos, "subidos": subidos, "fallos": fallos,
            "proyecto_id": str(proyecto_id)}


def crear_proyecto_higgsfield(nombre: str, *, cli: str = "higgsfield",
                               lanzar: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Crea un proyecto en Higgsfield (no gasta créditos). Pasa por la guardia."""
    lanzar = lanzar or _lanzar
    # La guardia permite 'project create' sin aprobación (no gasta)
    resultado = lanzar([cli, "project", "create", nombre, "--json"])
    if resultado.get("codigo") != 0:
        return {"ok": False, "motivo": resultado.get("stderr") or "project create falló"}
    try:
        datos = json.loads(resultado.get("stdout") or "{}")
        project_id = datos.get("id") or datos.get("project_id")
        if not project_id:
            return {"ok": False, "motivo": "project create no devolvió id"}
        return {"ok": True, "project_id": project_id, "nombre": nombre}
    except ValueError:
        return {"ok": False, "motivo": "respuesta project create no es JSON válido"}


def generar_ficha_inicial(numero_proyecto: str, nombre: str, categoria: str,
                          proyecto_higgsfield_id: str, ahora: Optional[datetime] = None) -> str:
    """Genera el contenido markdown de la ficha inicial."""
    fases_barra = "⬜⬜⬜⬜⬜⬜"  # 6 fases
    lineas = [
        f"# {nombre}",
        f"**Categoría:** {categoria}  \n**Estado:** 🟡 En desarrollo  \n**Fase:** 0/6 {fases_barra}  \n**Siguiente paso:** Guion profesional",
        "## Qué es y para qué",
        "- **Propósito:** [Definir en una frase]",
        "- **Objetivo:** [Qué se quiere lograr]",
        "- **Público:** [A quién va dirigido]",
        "- **Idea fuerza:** [Concepto central]",
        "- **Registro visual de la Matriz:** [Fase/color]",
        "- **Formatos:** 16:9 (principal), 9:16 (redes)",
        "## Lo que ya está hecho",
        "- [ ] Idea aprobada",
        "## En producción ahora",
        "- Guion profesional (etapa 01)",
        "## Te toca decidir",
        "- Validar el concepto y propósito → «#%s sí» o «#%s cambios: …»" % (numero_proyecto, numero_proyecto),
        "## Plan paso a paso",
        "| Paso | Para qué | Resultado esperado | Herramienta | Quién lo hace | Quién decide |",
        "|---|---|---|---|---|---|",
        "| 00 Ficha y plan | Definir alcance y criterios | Ficha aprobada | Docs | Agente | Maggasukha |",
        "| 01 Guion | Guion por escenas con voz/texto/sonido | Guion v1 | Editor | Agente | Maggasukha |",
        "| 02 Storyboard | Viñetas por plano y animática | Storyboard PDF | Dibujo/IA | Agente | Maggasukha |",
        "| 03 Plan de escenas | Plano, lente, movimiento, luz, paleta, duración, sonido, referencias, modelo | escenas.json | Editor | Agente | Maggasukha |",
        "| 04 Bocetos Blender | .blend, fotogramas inicio/fin 1920×1080, animática 3D | Assets listos | Blender | Agente | Maggasukha |",
        "| 05 Referencias y assets | Imágenes, texturas, HDRI, audio, tipografías con licencia | Carpeta 05/06 | Poly Haven/IA | Agente | Maggasukha |",
        "| 06 Aprobación | Paquete completo listo para Higgsfield | paquete.json aprobado | — | Maggasukha | Maggasukha |",
        "| 07 Higgsfield | Borradores 720p y planos finales MAGI-2 desde fotogramas Blender | Clips en 06 Higgsfield | Higgsfield CLI | Agente | Maggasukha |",
        "| 08 Montaje y finales | Montaje, etalonaje, mezcla, exportes 16:9 y 9:16 | Master final | DaVinci/Editor | Agente | Maggasukha |",
        "| 09 Publicación y difusión | Subida a canales, miniatura, metadatos | Publicado | YouTube/Drive | Agente | Maggasukha |",
        "## Opciones y variaciones por faceta",
        "### Guion: lineal / modular / sin diálogos",
        "### Imagen: realista / estilizada / abstracta",
        "### Sonido: banda original / librería / diseño sonoro",
        "### Formato: 16:9 / 9:16 / 4:5 / 1:1",
        "### Difusión: orgánica / pagada / colaborativa",
        "## Higgsfield",
        f"- **Proyecto:** {proyecto_higgsfield_id}",
        "- **Modelo sugerido:** MAGI-2 (12.5 créditos/5s, 1080p, audio)",
        "- **Presupuesto estimado:** [Calcular tras aprobación paquete]",
        "- **Solo propuestas:** nada se genera sin el «sí» de Maggasukha",
        "## Criterios de calidad",
        "- [ ] Guion con estructura clara (inicio, nudo, desenlace)",
        "- [ ] Storyboard cubre todas las escenas del guion",
        "- [ ] Plan de escenas tiene todos los campos (paleta = tokens, referencias = URLs)",
        "- [ ] Bocetos Blender: fotogramas 1920×1080, materiales Poly Haven",
        "- [ ] Assets con licencia verificada (CC0, CC-BY, propio)",
        "- [ ] Higgsfield: cotización real con `generate cost`, modelo justificado",
        "- [ ] Montaje: LUFS -14, pico -1 dBTP, exportes 16:9 y 9:16",
        "- [ ] Publicación: miniatura, título, descripción, etiquetas, subtítulos",
        "## Archivos y enlaces",
        f"- **Carpeta Drive:** Pláticas y videos › Videos › Proyectos en desarrollo › {nombre}",
        f"- **Etapas:** " + ", ".join([n for _, n in pe.obtener_etapas_para_proyecto(numero_proyecto)]),
        f"- **Maggabox:** capas_privadas/maggasukha/produccion-starseed/{categoria}/{nombre}/",
        f"- **Higgsfield:** proyecto {proyecto_higgsfield_id}, carpeta «00 Bocetos Blender»",
        f"- **Origen:** Idea del banco / petición directa ({_ahora(ahora)[:10]})",
    ]
    return "\n".join(lineas)


def crear_tarjeta_canal(numero_proyecto: str, nombre: str, fase: str = "Idea",
                        siguiente: str = "Guion profesional") -> str:
    """Genera la tarjeta 🎬 para el canal (formato HTML para Telegram).
    `nombre` ya incluye el número (ej: "#8 · Nueva Película").
    """
    return (
        f"🎬 <b>{nombre}</b>\n"
        f"{nombre} — producción StarSeed\n"
        f"<b>Fase:</b> {fase}\n"
        f"<b>Siguiente:</b> {siguiente} (agente)\n"
        f"[📄 Ver] [✅ Adelante] [✏️ Cambiar] [⏸ Después]"
    )


def crear_proyecto(nombre: str, tipo: str, categoria: str, origen: str,
                   *, drive: Any = None, ssh: Any = None, higgsfield_cli: Any = None,
                   base: Any = None, ahora: Optional[datetime] = None,
                   ruta_proyectos: Any = None) -> Dict[str, Any]:
    """Crea un proyecto completo de una vez (PRO1130A):
    1. Asigna número de caso (próximo disponible en la categoría según proyectos.json)
    2. Crea árbol en Drive y Maggabox (ruta nueva)
    3. Crea/vincula proyecto Higgsfield (crear no gasta créditos; pasa guardia)
    4. Genera ficha inicial en 00 Ficha y plan
    5. Genera tarjeta 🎬 para el canal
    Devuelve dict con caso, rutas, ficha, tarjeta y project_id Higgsfield.
    """
    # 1. Determinar categoría y número de caso
    cat_clave = None
    for k, v in pe.CATEGORIAS.items():
        if v["nombre"] == categoria:
            cat_clave = k
            break
    if cat_clave is None:
        # Buscar por nombre parcial
        for k, v in pe.CATEGORIAS.items():
            if categoria.lower() in v["nombre"].lower():
                cat_clave = k
                break
    if cat_clave is None:
        return {"ok": False, "motivo": "categoría no reconocida: %s" % categoria}

    # Leer proyectos existentes de proyectos.json (higgsfield) para encontrar el siguiente número
    ruta_proy = ruta_proyectos or _proyectos_path()
    proyectos_data = _leer(ruta_proy, {}) or {}
    if isinstance(proyectos_data.get("proyectos"), dict):
        proyectos_data = proyectos_data["proyectos"]
    # Filtrar proyectos de esta categoría
    numeros_existentes = []
    for clave, proj in proyectos_data.items():
        if proj.get("categoria") == cat_clave and proj.get("numero", "").isdigit():
            numeros_existentes.append(int(proj["numero"]))
    siguiente_num = str(max(numeros_existentes) + 1) if numeros_existentes else "1"

    # 2. Crear entrada en proyectos.json (higgsfield) con la nueva clave
    clave_proyecto = "%s-%s" % (cat_clave, siguiente_num)  # ej: "1-3" para cat 1, proyecto #3

    # 3. Crear proyecto en Higgsfield (no gasta créditos)
    higgsfield_nombre = "#%s · %s" % (siguiente_num, nombre)
    hf_resultado = crear_proyecto_higgsfield(higgsfield_nombre, lanzar=higgsfield_cli)
    if not hf_resultado.get("ok"):
        return {"ok": False, "motivo": "Higgsfield: %s" % hf_resultado.get("motivo")}
    project_id = hf_resultado["project_id"]

    # Actualizar proyectos.json con el nuevo proyecto
    proyectos_data[clave_proyecto] = {
        "nombre": higgsfield_nombre,
        "folder_name": higgsfield_nombre,
        "project_id": project_id,
        "id": project_id,
        "numero": siguiente_num,
        "categoria": cat_clave,
        "tipo": tipo,
        "origen": origen,
        "creado": _ahora(ahora),
    }
    _escribir(ruta_proy, {"proyectos": proyectos_data})

    # 4. Crear paquete (Drive, Maggabox, local)
    resultado_crear = crear(clave_proyecto, drive=drive, ssh=ssh,
                            ruta_proyectos=ruta_proy, base=base, ahora=ahora)
    if not resultado_crear.get("ok"):
        return {"ok": False, "motivo": "crear paquete: %s" % resultado_crear.get("motivo")}

    # 5. Generar ficha inicial
    ficha_md = generar_ficha_inicial(siguiente_num, higgsfield_nombre, categoria,
                                     project_id, ahora)
    # Guardar ficha local
    local = _carpeta_local(clave_proyecto, base)
    ficha_path = local / "00 Ficha y plan" / "ficha.md"
    ficha_path.write_text(ficha_md, encoding="utf-8")

    # Subir ficha a Drive (carpeta 00 Ficha y plan o raíz)
    if drive:
        carpeta_raiz = resultado_crear["paquete"]["drive"]["carpeta_id"]
        drive.crear_texto("ficha.md", ficha_md, carpeta_raiz)

    # 6. Generar tarjeta 🎬 para el canal
    tarjeta = crear_tarjeta_canal(siguiente_num, higgsfield_nombre)

    return {"ok": True,
            "caso": "#%s" % siguiente_num,
            "nombre": higgsfield_nombre,
            "clave": clave_proyecto,
            "categoria": categoria,
            "tipo": tipo,
            "origen": origen,
            "project_id_higgsfield": project_id,
            "ficha": ficha_md,
            "ficha_path": str(ficha_path),
            "tarjeta_canal": tarjeta,
            "paquete": resultado_crear["paquete"],
            "drive_carpeta_id": resultado_crear["paquete"]["drive"]["carpeta_id"],
            "maggabox_ruta": resultado_crear["paquete"]["almacen"]["ruta"]}


def main(argv: Optional[List[str]] = None) -> int:
    args = list(argv if argv is not None else sys.argv[1:])
    if not args:
        print("uso: paquete_produccion.py crear|estado|validar|subir-bocetos|crear-proyecto <args>")
        return 2
    accion = args[0]
    if accion == "crear-proyecto" and len(args) >= 5:
        _, nombre, tipo, categoria, origen = args[:5]
        resultado = crear_proyecto(nombre, tipo, categoria, origen)
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        return 0 if resultado.get("ok") else 1
    if len(args) < 2:
        print("falta clave")
        return 2
    clave = args[1]
    acciones = {"crear": crear, "estado": estado, "validar": validar, "subir-bocetos": subir_bocetos}
    if accion not in acciones:
        print("acción desconocida: %s" % accion)
        return 2
    resultado = acciones[accion](clave)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return 0 if resultado.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())