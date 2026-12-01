#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Paquete de producción por proyecto (HGF1129E · PRO1130A).

Crea y valida el paquete de una pieza del flujo del §4 con la taxonomía de
Producción StarSeed: 10 etapas por proyecto (4 propias de alcance), árbol en
Drive por categoría y proyecto, almacén pesado en la capa personal de la
Maggabox, paquete.json y escenas.json. `crear_proyecto()` es idempotente y
asigna número, árbol, vínculo de Higgsfield, ficha inicial y tarjeta 🎬.
Solo una persona (Maggasukha) marca una etapa como aprobada.
Las pruebas usan Drive, SSH, CLI y canal falsos: aquí no se genera nada en
Higgsfield y crear un proyecto no gasta créditos.
"""
from __future__ import annotations

import html
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import produccion_estructura as pe

HOME = Path.home()
PROYECTOS = HOME / ".starseed" / "produccion" / "higgsfield" / "proyectos.json"
PAQUETES = HOME / ".starseed" / "produccion" / "paquetes"

ETAPAS = pe.ETAPAS
CARPETAS = pe.carpetas_de(1)
ESTADOS = {"borrador", "en revisión", "aprobado"}
CAMPOS_ESCENA = ["plano", "lente", "movimiento", "luz", "paleta", "duracion_s",
                 "sonido", "referencias", "modelo_previsto", "fotograma_inicio", "fotograma_fin"]
PERSONAS = {"maggasukha", "alex"}
AGENTES = ("agente", "agent", "claude", "codex", "hermes", "antigravity",
           "astra", "opencode", "gpt", "modelo", "bot", "jev")
SSH_BASE = pe.SSH_BASE
CARPETA_HIGGSFIELD = "07 Higgsfield"
RUTA_ESCENAS = "03 Plan de escenas/escenas.json"
CARPETA_BOCETOS = "04 Bocetos Blender"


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


def _proyectos_path() -> Path:
    return PROYECTOS


def _paquetes_path() -> Path:
    return PAQUETES


def _leer_proyectos(ruta: Any = None) -> Dict[str, Any]:
    datos = _leer(ruta or _proyectos_path(), {}) or {}
    if isinstance(datos.get("proyectos"), dict):
        return datos["proyectos"]
    return datos if isinstance(datos, dict) else {}


def _escribir_proyectos(proyectos: Dict[str, Any], ruta: Any = None) -> None:
    _escribir(ruta or _proyectos_path(), {"proyectos": proyectos})


def _sin_numero(texto: Any) -> str:
    """«#03 · Demo» y «Demo» se comparan igual: no duplica proyectos."""
    limpio = str(texto or "").strip()
    if limpio.startswith("#") and "·" in limpio:
        limpio = limpio.split("·", 1)[1].strip()
    return pe.normalizar_nombre(limpio)


def _buscar_en_proyectos(proyectos: Dict[str, Any], nombre: Any) -> Any:
    objetivo = _sin_numero(nombre)
    if not objetivo:
        return None, None
    for clave, proyecto in proyectos.items():
        if not isinstance(proyecto, dict):
            continue
        candidatos = (proyecto.get("nombre"), proyecto.get("folder_name"), clave)
        if any(_sin_numero(candidato) == objetivo for candidato in candidatos if candidato):
            return str(clave), proyecto
    return None, None


def _buscar_en_estructura(estructura: Dict[str, Any], nombre: Any) -> Any:
    clave, proyecto = pe.buscar_proyecto(estructura, nombre)
    if proyecto is not None:
        return clave, proyecto
    objetivo = _sin_numero(nombre)
    if not objetivo:
        return None, None
    for clave, proyecto in (estructura.get("proyectos") or {}).items():
        if not isinstance(proyecto, dict):
            continue
        if _sin_numero(proyecto.get("nombre") or clave) == objetivo:
            return str(clave), proyecto
    return None, None


def _siguiente_numero(estructura: Dict[str, Any], proyectos: Dict[str, Any]) -> int:
    numeros: List[int] = []
    for fuente in (estructura.get("proyectos") or {}, proyectos):
        for clave, proyecto in fuente.items():
            valor = proyecto.get("numero") if isinstance(proyecto, dict) else None
            if valor is None:
                valor = str(clave).split("-")[-1].lstrip("#")
            try:
                numeros.append(int(valor))
            except (TypeError, ValueError):
                continue
    return max(numeros, default=0) + 1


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
    return Path(base or PAQUETES) / ("%s.json" % clave)


def _carpeta_local(clave: str, base: Any = None) -> Path:
    return Path(base or PAQUETES) / clave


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


def preparar_almacen(clave: str, *, categoria: Any = None, proyecto: Any = None,
                     etapas: Any = None, ssh: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Crea la capa personal de la Maggabox y deja enlace en la ruta vieja."""
    return pe.mover_almacen(clave, categoria, proyecto or clave,
                            etapas=etapas or pe.etapas_para(categoria), ssh=ssh)


def _carpeta_proyecto(drive: Any, nombre_categoria: str, nombre_proyecto: str,
                      categoria_id: str = "") -> Optional[str]:
    padre = categoria_id
    if not padre:
        raiz = drive.buscar(pe.NOMBRE_RAIZ) or drive.crear_carpeta(pe.NOMBRE_RAIZ)
        if not raiz:
            return None
        padre = drive.buscar(nombre_categoria, raiz) or drive.crear_carpeta(nombre_categoria, raiz)
    if not padre:
        return None
    return drive.buscar(nombre_proyecto, padre) or drive.crear_carpeta(nombre_proyecto, padre)


def paquete_inicial(clave: str, proyecto: Dict[str, Any], ahora: Optional[datetime] = None) -> Dict[str, Any]:
    categoria = proyecto.get("categoria")
    etapas = {}
    for numero, nombre, carpeta in pe.etapas_para(categoria):
        etapas[str(numero)] = {"nombre": nombre, "carpeta": carpeta, "estado": "borrador",
                               "version": 0, "archivo": "", "aprobador": "", "fecha": ""}
    return {"clave": clave,
            "proyecto": proyecto.get("folder_name") or proyecto.get("nombre") or clave,
            "numero": proyecto.get("numero"), "categoria": categoria,
            "creado": _ahora(ahora), "actualizado": _ahora(ahora), "etapas": etapas,
            "escenas": "" if pe.es_alcance(categoria) else RUTA_ESCENAS,
            "higgsfield": {"project_id": proyecto.get("project_id") or proyecto.get("id") or "",
                           "carpeta": "00 Bocetos Blender"},
            "drive": {}, "almacen": {}, "bocetos_subidos": []}


def escenas_iniciales(clave: str) -> Dict[str, Any]:
    return {"version": 1, "clave": clave, "esquema": CAMPOS_ESCENA, "escenas": []}


def crear(clave: str, *, proyecto: Any = None, drive: Any = None, ssh: Any = None,
          ruta_proyectos: Any = None, base: Any = None, ahora: Optional[datetime] = None,
          categoria: Any = None, estructura: Any = None) -> Dict[str, Any]:
    """Arma el paquete en Drive, la Maggabox y local sin duplicar carpetas."""
    if not isinstance(proyecto, dict):
        proyectos = _leer(ruta_proyectos or PROYECTOS, {}) or {}
        if isinstance(proyectos.get("proyectos"), dict):
            proyectos = proyectos["proyectos"]
        proyecto = proyectos.get(clave)
    if not isinstance(proyecto, dict):
        return {"ok": False, "motivo": "la clave %s no está en proyectos.json" % clave}
    drive = drive or Drive.desde_entorno()
    if drive is None:
        return {"ok": False, "motivo": "falta DRIVE_TOKEN_ALEX_DOCS para la cuenta alex-docs"}
    categoria_num = categoria if categoria is not None else proyecto.get("categoria")
    if categoria_num is None:
        categoria_num = 1
    nombre_cat = pe.nombre_categoria(categoria_num)
    if not nombre_cat:
        return {"ok": False, "motivo": "categoría desconocida: %r" % (categoria_num,)}
    nombre = proyecto.get("nombre") or proyecto.get("folder_name") or clave
    numero = proyecto.get("numero")
    nombre_proyecto = pe.clave_proyecto(numero, nombre) if numero is not None else str(nombre)
    categoria_id = ""
    if isinstance(estructura, dict):
        info_cat = (estructura.get("categorias") or {}).get(str(pe.numero_categoria(categoria_num))) or {}
        categoria_id = info_cat.get("drive") or ""
    carpeta = _carpeta_proyecto(drive, nombre_cat, nombre_proyecto, categoria_id)
    if not carpeta:
        return {"ok": False, "motivo": "no se pudo crear o encontrar la carpeta del proyecto en Drive"}
    etapas = pe.etapas_para(categoria_num)
    carpetas = {}
    for _numero, _nombre, sub in etapas:
        carpetas[sub] = drive.buscar(sub, carpeta) or drive.crear_carpeta(sub, carpeta)
        if not carpetas[sub]:
            return {"ok": False, "motivo": "no se pudo crear la carpeta %s en Drive" % sub}
    almacen = preparar_almacen(clave, categoria=categoria_num, proyecto=nombre_proyecto,
                               etapas=etapas, ssh=ssh)
    if not almacen["ok"]:
        return {"ok": False, "motivo": almacen["motivo"]}
    drive.crear_texto("Almacén pesado · %s.txt" % clave,
                      "Pesados en la Maggabox: %s" % almacen["ruta"], carpeta)
    paquete = paquete_inicial(clave, {**proyecto, "categoria": categoria_num}, ahora)
    paquete["drive"] = {"carpeta_id": carpeta, "carpetas": carpetas, "categoria_id": categoria_id}
    paquete["almacen"] = {"ruta": almacen["ruta"]}
    local = _carpeta_local(clave, base)
    for _numero, _nombre, sub in etapas:
        (local / sub).mkdir(parents=True, exist_ok=True)
    _escribir(_ruta_paquete(clave, base), paquete)
    ruta_escenas = None
    if not pe.es_alcance(categoria_num):
        ruta_escenas = local / RUTA_ESCENAS
        _escribir(ruta_escenas, escenas_iniciales(clave))
    carpeta_higgsfield = carpetas.get(CARPETA_HIGGSFIELD) or carpeta
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      carpeta_higgsfield)
    return {"ok": True, "clave": clave, "paquete": paquete,
            "escenas": str(ruta_escenas) if ruta_escenas else ""}


def estado(clave: str, *, base: Any = None) -> Dict[str, Any]:
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    etapas = paquete.get("etapas") or {}
    aprobadas = sorted((n for n, i in etapas.items() if i.get("estado") == "aprobado"), key=int)
    siguiente = next((n for n in sorted(etapas, key=int) if n not in aprobadas), None)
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
    esperadas = pe.etapas_para(paquete.get("categoria"))
    for numero, nombre, _carpeta in esperadas:
        info = etapas.get(str(numero))
        if not isinstance(info, dict):
            problemas.append("falta la etapa %s (%s)" % (numero, nombre))
            continue
        if info.get("estado") not in ESTADOS:
            problemas.append("etapa %s con estado inválido: %r" % (numero, info.get("estado")))
        version = info.get("version")
        if not isinstance(version, int) or isinstance(version, bool) or version < 0:
            problemas.append("etapa %s sin versión válida" % numero)
        if info.get("estado") == "aprobado":
            if not info.get("aprobador") or not info.get("fecha"):
                problemas.append("etapa %s aprobada sin aprobador o fecha" % numero)
            elif not es_persona(info.get("aprobador")):
                problemas.append("etapa %s aprobada por un agente: %s" % (numero, info.get("aprobador")))
    if etapas.get("7", {}).get("estado") == "aprobado":
        faltan = [n for n in range(1, 6) if etapas.get(str(n), {}).get("estado") != "aprobado"]
        if faltan:
            problemas.append("Higgsfield (etapa 7) no se aprueba sin las etapas 1 a 5: faltan %s"
                             % ", ".join(map(str, faltan)))
    if not pe.es_alcance(paquete.get("categoria")):
        escenas = _leer(_carpeta_local(clave, base) / RUTA_ESCENAS, None)
        if escenas is None:
            problemas.append("falta %s" % RUTA_ESCENAS)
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
    """Sube los fotogramas de 03 a «00 Bocetos Blender» (no gasta créditos)."""
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    proyecto_id = (paquete.get("higgsfield") or {}).get("project_id")
    if not proyecto_id:
        return {"ok": False, "motivo": "el paquete no tiene project_id de Higgsfield"}
    carpeta = _carpeta_local(clave, base) / CARPETA_BOCETOS
    fotos = sorted(p for p in carpeta.glob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".exr")) \
        if carpeta.is_dir() else []
    subidos_pkg = paquete.setdefault("bocetos_subidos", [])
    pendientes = [p for p in fotos if p.name not in subidos_pkg]
    if not pendientes:
        return {"ok": True, "subidos": [], "motivo": "no hay fotogramas nuevos en %s" % CARPETA_BOCETOS}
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
    """Crea el proyecto de Higgsfield por la guardia (crear no gasta créditos)."""
    lanzar = lanzar or _lanzar
    resultado = lanzar([cli, "project", "create", "--name", nombre, "--json"])
    if resultado.get("codigo") != 0:
        return {"ok": False, "motivo": resultado.get("stderr") or "project create falló"}
    try:
        datos = json.loads(resultado.get("stdout") or "{}")
    except ValueError:
        return {"ok": False, "motivo": "respuesta project create no es JSON válido"}
    project_id = datos.get("id") or datos.get("project_id")
    if not project_id:
        return {"ok": False, "motivo": "project create no devolvió id"}
    return {"ok": True, "project_id": str(project_id), "nombre": nombre}


def generar_ficha_inicial(numero_proyecto: Any, nombre: str, categoria: str,
                          proyecto_higgsfield_id: str,
                          ahora: Optional[datetime] = None) -> str:
    """Ficha y plan inicial con las diez secciones del contrato §2."""
    numero = str(numero_proyecto)
    etapas = pe.etapas_para(pe.numero_categoria(categoria))
    nombres_etapas = [nombre_etapa for _n, nombre_etapa, _c in etapas]
    lineas = [
        "# %s" % nombre,
        "**Categoría:** %s  \n**Estado:** 🟡 En desarrollo  \n"
        "**Fase:** 0/6 ⬜⬜⬜⬜⬜⬜  \n**Siguiente paso:** Guion profesional" % categoria,
        "## 1. Qué es y para qué",
        "- **Propósito:** [Definir en una frase]",
        "- **Objetivo:** [Qué se quiere lograr]",
        "- **Público:** [A quién va dirigido]",
        "- **Idea fuerza:** [Concepto central]",
        "- **Registro visual de la Matriz:** [Fase y color]",
        "- **Formatos:** 16:9 (principal) y 9:16 (redes)",
        "## 2. Lo que ya está hecho",
        "- [ ] Idea aprobada",
        "## 3. En producción ahora",
        "- Guion profesional (etapa 01)",
        "## 4. Te toca decidir",
        "- Validar el concepto y el propósito → «#%s sí» o «#%s cambios: …»" % (numero, numero),
        "## 5. Plan paso a paso",
        "| Paso | Para qué | Resultado esperado | Herramienta | Quién lo hace | Quién decide |",
        "|---|---|---|---|---|---|",
        "| 00 Ficha y plan | Definir alcance y criterios | Ficha aprobada | Docs | Agente | Maggasukha |",
        "| 01 Guion | Guion por escenas con voz, texto y sonido | Guion v1 | Editor | Agente | Maggasukha |",
        "| 02 Storyboard | Viñetas por plano y animática | Storyboard PDF | Dibujo/IA | Agente | Maggasukha |",
        "| 03 Plan de escenas | Plano, lente, movimiento, luz, paleta, duración y sonido | escenas.json | Editor | Agente | Maggasukha |",
        "| 04 Bocetos Blender | .blend y fotogramas inicio/fin 1920×1080 | Bocetos listos | Blender | Agente | Maggasukha |",
        "| 05 Referencias | Imágenes, texturas, HDRI y audio con licencia | Carpeta 05 | Poly Haven/IA | Agente | Maggasukha |",
        "| 06 Assets | Texturas, HDRI, audio y tipografías | Carpeta 06 | Poly Haven | Agente | Maggasukha |",
        "| 07 Higgsfield | Borradores 720p y planos finales MAGI-2 | Clips | Higgsfield CLI | Agente | Maggasukha |",
        "| 08 Montaje y finales | Montaje, etalonaje, mezcla y exportes | Máster final | Editor | Agente | Maggasukha |",
        "| 09 Publicación y difusión | Subida, miniatura y metadatos | Publicado | Canales | Agente | Maggasukha |",
        "## 6. Opciones y variaciones por faceta",
        "- **Guion:** lineal / modular / sin diálogos",
        "- **Imagen:** realista / estilizada / abstracta",
        "- **Sonido:** banda original / librería / diseño sonoro",
        "- **Formato:** 16:9 / 9:16 / 4:5 / 1:1",
        "- **Difusión:** orgánica / pagada / colaborativa",
        "## 7. Higgsfield",
        "- **Proyecto:** %s" % (proyecto_higgsfield_id or "por vincular"),
        "- **Modelo sugerido:** MAGI-2 (12,5 créditos por 5 s, 1080p, audio)",
        "- **Presupuesto:** se cotiza con `generate cost` tras aprobar el paquete",
        "- **Solo propuestas:** nada se genera sin el «sí» de Maggasukha",
        "## 8. Criterios de calidad",
        "- [ ] Guion con estructura clara (inicio, nudo y desenlace)",
        "- [ ] Storyboard cubre todas las escenas del guion",
        "- [ ] Plan de escenas con paleta de tokens y referencias",
        "- [ ] Bocetos Blender a 1920×1080 con materiales de Poly Haven",
        "- [ ] Assets con licencia verificada (CC0, CC-BY o propia)",
        "- [ ] Higgsfield con cotización real y modelo justificado",
        "- [ ] Montaje a −14 LUFS y pico −1 dBTP, exportes 16:9 y 9:16",
        "- [ ] Publicación con miniatura, título, descripción y subtítulos",
        "## 9. Archivos y enlaces",
        "- **Carpeta Drive:** Producción StarSeed › %s › %s" % (categoria, nombre),
        "- **Etapas:** %s" % ", ".join(nombres_etapas),
        "- **Maggabox:** capas_privadas/maggasukha/produccion-starseed/%s/%s/"
        % (categoria, nombre),
        "- **Higgsfield:** proyecto %s, carpeta «00 Bocetos Blender»"
        % (proyecto_higgsfield_id or "por vincular"),
        "- **Origen:** %s (%s)" % ("idea o petición", _ahora(ahora)[:10]),
    ]
    return "\n".join(lineas)


def crear_tarjeta_canal(numero_proyecto: Any, nombre: str, fase: str = "Idea",
                        siguiente: str = "Guion profesional (agente)",
                        descripcion: str = "Producción StarSeed") -> str:
    """Tarjeta 🎬 de CAN1130, en HTML y por debajo de 600 caracteres."""
    display = str(nombre)
    if not display.startswith("#"):
        display = "#%s · %s" % (numero_proyecto, display)
    lineas = [
        "🎬 <b>%s</b>" % html.escape(display),
        html.escape(str(descripcion or "Producción StarSeed")),
        "<b>Fase:</b> %s" % html.escape(str(fase)),
        "<b>Siguiente:</b> %s" % html.escape(str(siguiente)),
        "[📄 Ver] [✅ Adelante] [✏️ Cambiar] [⏸ Después]",
    ]
    return "\n".join(lineas)


def crear_proyecto(nombre: str, tipo: str, categoria: Any, origen: str, *,
                   drive: Any = None, ssh: Any = None, higgsfield_cli: Any = None,
                   enviar: Any = None, base: Any = None,
                   ahora: Optional[datetime] = None, ruta_proyectos: Any = None,
                   ruta_estructura: Any = None, estructura: Any = None) -> Dict[str, Any]:
    """Crea un proyecto completo de una vez y sin duplicarlo (PRO1130A).

    1. Número de caso y entrada en la estructura.
    2. Árbol en Drive y en la capa personal de la Maggabox.
    3. Vínculo con el proyecto de Higgsfield (crear no gasta créditos).
    4. Ficha inicial en «00 Ficha y plan».
    5. Tarjeta 🎬 para el canal.

    Si el proyecto ya existe por nombre, devuelve el existente sin volver a
    crear número, carpetas ni proyecto de Higgsfield.
    """
    nombre = str(nombre or "").strip()
    if not nombre:
        return {"ok": False, "motivo": "falta el nombre del proyecto"}
    categoria_num = pe.numero_categoria(categoria)
    if categoria_num is None:
        return {"ok": False, "motivo": "categoría no reconocida: %s" % categoria}
    nombre_categoria = pe.nombre_categoria(categoria_num) or str(categoria)

    raiz_base = Path(base).parent if base else None
    ruta_proy = Path(ruta_proyectos) if ruta_proyectos else (
        raiz_base / "proyectos.json" if raiz_base else _proyectos_path())
    if estructura is None:
        ruta_est = Path(ruta_estructura) if ruta_estructura else (
            raiz_base / "estructura.json" if raiz_base else pe.RUTA_ESTRUCTURA)
        estructura = pe.cargar_estructura(ruta_est)
    else:
        ruta_est = Path(ruta_estructura) if ruta_estructura else None
    proyectos = _leer_proyectos(ruta_proy)

    clave_est, proyecto_est = _buscar_en_estructura(estructura, nombre)
    clave_map, proyecto_map = _buscar_en_proyectos(proyectos, nombre)
    existente = proyecto_est or proyecto_map
    if existente:
        numero = existente.get("numero")
        if numero is None:
            numero = str(clave_est or clave_map or "").split("-")[-1].lstrip("#")
        try:
            numero_int = int(numero)
        except (TypeError, ValueError):
            numero_int = None
        display = existente.get("folder_name") or existente.get("nombre") or nombre
        if numero_int is None and str(display).startswith("#"):
            digitos = "".join(c for c in str(display).split("·", 1)[0][1:] if c.isdigit())
            if digitos:
                numero_int = int(digitos)
        candidatos = [c for c in (clave_est, clave_map) if c]
        clave = next((c for c in candidatos if _ruta_paquete(c, base).exists()), None)
        if clave is None:
            clave = (candidatos[0] if candidatos else "%d-%s" % (
                categoria_num, numero_int if numero_int is not None else numero))
        if numero_int is not None and not str(display).startswith("#"):
            display = pe.clave_proyecto(numero_int, display)
        project_id = (existente.get("project_id") or existente.get("id")
                      or existente.get("higgsfield") or "")
        if isinstance(project_id, dict):
            project_id = project_id.get("project_id") or project_id.get("id") or ""
        paquete = _leer(_ruta_paquete(clave, base), None)
        if isinstance(paquete, dict):
            local = _carpeta_local(clave, base)
            ficha_path = local / "00 Ficha y plan" / "ficha.md"
            return {"ok": True, "existente": True, "caso": "#%s" % numero_int,
                    "nombre": display, "clave": clave, "categoria": nombre_categoria,
                    "tipo": existente.get("tipo") or tipo,
                    "origen": existente.get("origen") or origen,
                    "project_id_higgsfield": project_id,
                    "ficha": ficha_path.read_text(encoding="utf-8")
                    if ficha_path.exists() else "",
                    "ficha_path": str(ficha_path),
                    "tarjeta_canal": crear_tarjeta_canal(
                        numero_int, display, descripcion=tipo or "Producción StarSeed"),
                    "enviado": False, "paquete": paquete,
                    "drive_carpeta_id": (paquete.get("drive") or {}).get("carpeta_id", ""),
                    "maggabox_ruta": (paquete.get("almacen") or {}).get("ruta", "")}
    else:
        numero_int = _siguiente_numero(estructura, proyectos)
        clave = "%d-%d" % (categoria_num, numero_int)
        display = pe.clave_proyecto(numero_int, nombre)
        project_id = ""

    drive = drive or Drive.desde_entorno()
    if drive is None:
        return {"ok": False, "motivo": "falta DRIVE_TOKEN_ALEX_DOCS para la cuenta alex-docs"}

    if not project_id:
        higgsfield = crear_proyecto_higgsfield(display, lanzar=higgsfield_cli)
        if not higgsfield.get("ok"):
            return {"ok": False, "motivo": "Higgsfield: %s" % higgsfield.get("motivo")}
        project_id = higgsfield["project_id"]

    proyecto = {"nombre": nombre, "folder_name": display, "numero": numero_int,
                "categoria": categoria_num, "tipo": tipo, "origen": origen,
                "project_id": project_id, "id": project_id}
    proyectos[clave] = proyecto
    _escribir_proyectos(proyectos, ruta_proy)

    resultado = crear(clave, proyecto=proyecto, drive=drive, ssh=ssh, base=base,
                      ahora=ahora, categoria=categoria_num, estructura=estructura,
                      ruta_proyectos=ruta_proy)
    if not resultado.get("ok"):
        return {"ok": False, "motivo": "crear paquete: %s" % resultado.get("motivo")}
    paquete = resultado["paquete"]

    info = {"numero": numero_int, "nombre": display, "categoria": categoria_num,
            "tipo": tipo, "origen": origen,
            "drive": (paquete.get("drive") or {}).get("carpeta_id", ""),
            "maggabox": (paquete.get("almacen") or {}).get("ruta", ""),
            "higgsfield": project_id}
    proyectos_estructura = estructura.setdefault("proyectos", {})
    if clave_est and isinstance(proyectos_estructura.get(clave_est), dict):
        proyectos_estructura[clave_est].update(info)
    else:
        proyectos_estructura[clave] = info
    categoria_info = (estructura.get("categorias") or {}).get(str(categoria_num))
    if isinstance(categoria_info, dict):
        lista = categoria_info.setdefault("proyectos", [])
        if numero_int not in lista:
            lista.append(numero_int)
    if ruta_est:
        pe.guardar_estructura(estructura, ruta_est)

    ficha = generar_ficha_inicial(numero_int, display, nombre_categoria, project_id, ahora)
    local = _carpeta_local(clave, base)
    ficha_path = local / "00 Ficha y plan" / "ficha.md"
    ficha_path.parent.mkdir(parents=True, exist_ok=True)
    ficha_path.write_text(ficha, encoding="utf-8")
    carpeta_ficha = ((paquete.get("drive") or {}).get("carpetas") or {}).get("00 Ficha y plan")
    carpeta_ficha = carpeta_ficha or (paquete.get("drive") or {}).get("carpeta_id")
    drive.crear_texto("ficha.md", ficha, carpeta_ficha)

    tarjeta = crear_tarjeta_canal(numero_int, display, descripcion=tipo or "Producción StarSeed")
    mensaje = None
    if enviar is not None:
        mensaje = enviar(tarjeta)
    return {"ok": True, "existente": False, "caso": "#%s" % numero_int,
            "nombre": display, "clave": clave, "categoria": nombre_categoria,
            "tipo": tipo, "origen": origen,
            "project_id_higgsfield": project_id, "ficha": ficha,
            "ficha_path": str(ficha_path), "tarjeta_canal": tarjeta,
            "mensaje": mensaje, "enviado": enviar is not None, "paquete": paquete,
            "drive_carpeta_id": (paquete.get("drive") or {}).get("carpeta_id", ""),
            "maggabox_ruta": (paquete.get("almacen") or {}).get("ruta", "")}


def main(argv: Optional[List[str]] = None) -> int:
    args = list(argv if argv is not None else sys.argv[1:])
    if not args:
        print("uso: paquete_produccion.py crear|estado|validar|subir-bocetos|crear-proyecto <args>")
        return 2
    accion = args[0]
    if accion == "crear-proyecto":
        if len(args) < 5:
            print("uso: paquete_produccion.py crear-proyecto <nombre> <tipo> <categoría> <origen>")
            return 2
        resultado = crear_proyecto(args[1], args[2], args[3], args[4])
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        return 0 if resultado.get("ok") else 1
    clave = args[1] if len(args) > 1 else ""
    acciones = {"crear": crear, "estado": estado, "validar": validar, "subir-bocetos": subir_bocetos}
    if accion not in acciones:
        print("acción desconocida: %s" % accion)
        return 2
    resultado = acciones[accion](clave)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return 0 if resultado.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
