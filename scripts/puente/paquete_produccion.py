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
            "escenas": RUTA_ESCENAS,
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
    ruta_escenas = local / "03 Plan de escenas" / "escenas.json"
    _escribir(ruta_escenas, escenas_iniciales(clave))
    carpeta_higgsfield = carpetas.get(CARPETA_HIGGSFIELD) or carpeta
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      carpeta_higgsfield)
    return {"ok": True, "clave": clave, "paquete": paquete, "escenas": str(ruta_escenas)}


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
    escenas = _leer(_carpeta_local(clave, base) / "03 Plan de escenas" / "escenas.json", None)
    if escenas is None:
        problemas.append("falta 03 Plan de escenas/escenas.json")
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


def main(argv: Optional[List[str]] = None) -> int:
    args = list(argv if argv is not None else sys.argv[1:])
    if not args:
        print("uso: paquete_produccion.py crear|estado|validar|subir-bocetos <clave>")
        return 2
    accion, clave = args[0], (args[1] if len(args) > 1 else "")
    acciones = {"crear": crear, "estado": estado, "validar": validar, "subir-bocetos": subir_bocetos}
    if accion not in acciones:
        print("acción desconocida: %s" % accion)
        return 2
    resultado = acciones[accion](clave)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return 0 if resultado.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
