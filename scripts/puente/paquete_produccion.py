#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Paquete de producción por proyecto (HGF1129E).

Crea y valida el paquete de una pieza del flujo del §4: carpetas en Drive, copia
local, almacén pesado en la Maggabox, paquete.json con las etapas 0-8 y
escenas.json. Solo una persona (Maggasukha) marca una etapa como aprobada.
Las pruebas usan Drive, SSH y CLI falsos: aquí no se genera nada en Higgsfield.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

HOME = Path.home()
PROYECTOS = HOME / ".starseed" / "produccion" / "higgsfield" / "proyectos.json"
PAQUETES = HOME / ".starseed" / "produccion" / "paquetes"

CARPETAS = ["00 Guion", "01 Storyboard", "02 Escenas", "03 Bocetos Blender",
            "04 Referencias", "05 Assets", "06 Higgsfield", "07 Montaje y finales"]
ETAPAS = [
    (0, "Idea", "00 Guion"),
    (1, "Guion profesional", "00 Guion"),
    (2, "Storyboard", "01 Storyboard"),
    (3, "Plan de escenas", "02 Escenas"),
    (4, "Bocetos en Blender local", "03 Bocetos Blender"),
    (5, "Referencias y assets", "04 Referencias, 05 Assets"),
    (6, "Aprobación", "paquete.json"),
    (7, "Higgsfield", "06 Higgsfield"),
    (8, "Montaje", "07 Montaje y finales"),
]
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


def preparar_almacen(clave: str, ssh: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Crea en la Maggabox ~/StarSeed-almacen/pesados/produccion/<clave> por ssh."""
    ruta = "StarSeed-almacen/pesados/produccion/%s" % clave
    resultado = (ssh or _ssh)(SSH_BASE + ["mkdir", "-p", ruta])
    if isinstance(resultado, dict) and resultado.get("codigo", 0) != 0:
        return {"ok": False, "ruta": ruta,
                "motivo": resultado.get("stderr") or "no se pudo preparar el almacén"}
    return {"ok": True, "ruta": ruta}


def _carpeta_proyecto(drive: Any, nombre: str) -> Optional[str]:
    padre = None
    for tramo in ("Pláticas y videos", "Videos", "Proyectos en desarrollo"):
        padre = drive.buscar(tramo, padre) or drive.crear_carpeta(tramo, padre)
    return drive.buscar(nombre, padre) or drive.crear_carpeta(nombre, padre)


def paquete_inicial(clave: str, proyecto: Dict[str, Any], ahora: Optional[datetime] = None) -> Dict[str, Any]:
    etapas = {}
    for numero, nombre, carpeta in ETAPAS:
        etapas[str(numero)] = {"nombre": nombre, "carpeta": carpeta, "estado": "borrador",
                               "version": 0, "archivo": "", "aprobador": "", "fecha": ""}
    return {"clave": clave,
            "proyecto": proyecto.get("folder_name") or proyecto.get("nombre") or clave,
            "creado": _ahora(ahora), "actualizado": _ahora(ahora), "etapas": etapas,
            "escenas": "02 Escenas/escenas.json",
            "higgsfield": {"project_id": proyecto.get("project_id") or proyecto.get("id") or "",
                           "carpeta": "00 Bocetos Blender"},
            "drive": {}, "almacen": {}, "bocetos_subidos": []}


def escenas_iniciales(clave: str) -> Dict[str, Any]:
    return {"version": 1, "clave": clave, "esquema": CAMPOS_ESCENA, "escenas": []}


def crear(clave: str, *, drive: Any = None, ssh: Any = None, ruta_proyectos: Any = None,
          base: Any = None, ahora: Optional[datetime] = None) -> Dict[str, Any]:
    """Arma el paquete en Drive, la Maggabox y local sin duplicar carpetas."""
    proyectos = _leer(ruta_proyectos or PROYECTOS, {}) or {}
    if isinstance(proyectos.get("proyectos"), dict):
        proyectos = proyectos["proyectos"]
    proyecto = proyectos.get(clave)
    if not isinstance(proyecto, dict):
        return {"ok": False, "motivo": "la clave %s no está en proyectos.json" % clave}
    drive = drive or Drive.desde_entorno()
    if drive is None:
        return {"ok": False, "motivo": "falta DRIVE_TOKEN_ALEX_DOCS para la cuenta alex-docs"}
    nombre = proyecto.get("folder_name") or proyecto.get("nombre") or clave
    carpeta = _carpeta_proyecto(drive, nombre)
    if not carpeta:
        return {"ok": False, "motivo": "no se pudo crear o encontrar la carpeta del vídeo en Drive"}
    carpetas = {}
    for sub in CARPETAS:
        carpetas[sub] = drive.buscar(sub, carpeta) or drive.crear_carpeta(sub, carpeta)
        if not carpetas[sub]:
            return {"ok": False, "motivo": "no se pudo crear la carpeta %s en Drive" % sub}
    almacen = preparar_almacen(clave, ssh)
    if not almacen["ok"]:
        return {"ok": False, "motivo": almacen["motivo"]}
    drive.crear_texto("Almacén pesado · %s.txt" % clave,
                      "Pesados en la Maggabox: %s" % almacen["ruta"], carpeta)
    paquete = paquete_inicial(clave, proyecto, ahora)
    paquete["drive"] = {"carpeta_id": carpeta, "carpetas": carpetas}
    paquete["almacen"] = {"ruta": almacen["ruta"]}
    local = _carpeta_local(clave, base)
    for sub in CARPETAS:
        (local / sub).mkdir(parents=True, exist_ok=True)
    _escribir(_ruta_paquete(clave, base), paquete)
    _escribir(local / "02 Escenas" / "escenas.json", escenas_iniciales(clave))
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      carpetas["06 Higgsfield"])
    return {"ok": True, "clave": clave, "paquete": paquete,
            "escenas": str(local / "02 Escenas" / "escenas.json")}


def estado(clave: str, *, base: Any = None) -> Dict[str, Any]:
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    etapas = paquete.get("etapas") or {}
    aprobadas = sorted((n for n, i in etapas.items() if i.get("estado") == "aprobado"), key=int)
    siguiente = next((str(n) for n, _nombre, _carpeta in ETAPAS if str(n) not in aprobadas), None)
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
    for numero, nombre, _carpeta in ETAPAS:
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
    """Sube los fotogramas de 03 a «00 Bocetos Blender» (no gasta créditos)."""
    paquete = _leer(_ruta_paquete(clave, base), None)
    if not isinstance(paquete, dict):
        return {"ok": False, "motivo": "no existe el paquete de %s" % clave}
    proyecto_id = (paquete.get("higgsfield") or {}).get("project_id")
    if not proyecto_id:
        return {"ok": False, "motivo": "el paquete no tiene project_id de Higgsfield"}
    carpeta = _carpeta_local(clave, base) / "03 Bocetos Blender"
    fotos = sorted(p for p in carpeta.glob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".exr")) \
        if carpeta.is_dir() else []
    subidos_pkg = paquete.setdefault("bocetos_subidos", [])
    pendientes = [p for p in fotos if p.name not in subidos_pkg]
    if not pendientes:
        return {"ok": True, "subidos": [], "motivo": "no hay fotogramas nuevos en 03 Bocetos Blender"}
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
