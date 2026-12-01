#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Paquete de producción por proyecto (HGF1129E · PRO1130A).

Crea y valida el paquete de una pieza: carpetas en Drive, copia local, almacén
pesado en la capa personal de la Maggabox, paquete.json con las 10 etapas de la
taxonomía y escenas.json. `crear_proyecto()` numera el caso, arma los dos
árboles, vincula el proyecto de Higgsfield (crear no gasta créditos), escribe la
ficha inicial y manda la tarjeta 🎬. Solo una persona (Maggasukha) aprueba etapas.
Las pruebas usan Drive, SSH, CLI, ficha y canal falsos: aquí no se genera nada.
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

HOME = Path.home()
PROYECTOS = HOME / ".starseed" / "produccion" / "higgsfield" / "proyectos.json"
PAQUETES = HOME / ".starseed" / "produccion" / "paquetes"
EXPEDIENTES = HOME / ".starseed" / "peticiones" / "expedientes.json"
FICHAS = HOME / ".starseed" / "produccion" / "fichas"

CARPETAS = [etapa["carpeta"] for etapa in pe.ETAPAS]
ETAPAS = [(etapa["numero"], etapa["nombre"], etapa["carpeta"]) for etapa in pe.ETAPAS]
CARPETA_ESCENAS = "03 Plan de escenas"
CARPETA_BOCETOS = "04 Bocetos Blender"
CARPETA_HIGGSFIELD = "07 Higgsfield"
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


def preparar_almacen(clave: str, ssh: Optional[Callable[..., Any]] = None, *,
                     categoria: Any = None, numero: Any = None, nombre: Any = None,
                     etapas: Optional[List[str]] = None) -> Dict[str, Any]:
    """Mueve la ruta vieja a la capa personal de la Maggabox y deja un enlace."""
    numero = 0 if numero is None else int(numero)
    cat = pe.resolver_categoria(categoria) or pe.categoria_por_numero(numero) or pe.CATEGORIAS[1]
    nombre = nombre or clave
    carpetas = etapas or [e["carpeta"] for e in pe.etapas_de(cat)]
    ruta = pe.ruta_maggabox(cat, numero, nombre)
    comandos = pe.comandos_migracion_maggabox(clave, cat, numero, nombre, carpetas)
    resultado = (ssh or _ssh)(SSH_BASE + ["sh", "-c", "\n".join(comandos)])
    if isinstance(resultado, dict) and resultado.get("codigo", 0) != 0:
        return {"ok": False, "ruta": ruta,
                "motivo": resultado.get("stderr") or "no se pudo preparar el almacén"}
    return {"ok": True, "ruta": ruta, "categoria": cat["numero"],
            "vieja": "%s/%s" % (pe.MAGGABOX_VIEJA, clave)}


def _carpeta_proyecto(drive: Any, nombre: str) -> Optional[str]:
    padre = None
    for tramo in ("Pláticas y videos", "Videos", "Proyectos en desarrollo"):
        padre = drive.buscar(tramo, padre) or drive.crear_carpeta(tramo, padre)
    return drive.buscar(nombre, padre) or drive.crear_carpeta(nombre, padre)


def paquete_inicial(clave: str, proyecto: Dict[str, Any], ahora: Optional[datetime] = None,
                    etapas: Optional[List[Any]] = None) -> Dict[str, Any]:
    lista = etapas or ETAPAS
    datos: Dict[str, Any] = {}
    for numero, nombre, carpeta in lista:
        datos[str(numero)] = {"nombre": nombre, "carpeta": carpeta, "estado": "borrador",
                              "version": 0, "archivo": "", "aprobador": "", "fecha": ""}
    tiene_escenas = any(carpeta == CARPETA_ESCENAS for _n, _nombre, carpeta in lista)
    return {"clave": clave,
            "proyecto": proyecto.get("folder_name") or proyecto.get("nombre") or clave,
            "numero": proyecto.get("numero") or 0,
            "categoria": proyecto.get("categoria") or 1,
            "tipo": proyecto.get("tipo") or "video",
            "creado": _ahora(ahora), "actualizado": _ahora(ahora), "etapas": datos,
            "escenas": ("%s/escenas.json" % CARPETA_ESCENAS) if tiene_escenas else "",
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
    numero = proyecto.get("numero") or 0
    categoria = proyecto.get("categoria") or pe.categoria_por_numero(numero) or 1
    etapas = [(e["numero"], e["nombre"], e["carpeta"])
              for e in pe.etapas_de(categoria, proyecto.get("tipo"))]
    carpetas_etapas = [carpeta for _n, _nombre, carpeta in etapas]
    carpeta = _carpeta_proyecto(drive, nombre)
    if not carpeta:
        return {"ok": False, "motivo": "no se pudo crear o encontrar la carpeta del vídeo en Drive"}
    carpetas = {}
    for sub in carpetas_etapas:
        carpetas[sub] = drive.buscar(sub, carpeta) or drive.crear_carpeta(sub, carpeta)
        if not carpetas[sub]:
            return {"ok": False, "motivo": "no se pudo crear la carpeta %s en Drive" % sub}
    almacen = preparar_almacen(clave, ssh, categoria=categoria, numero=numero, nombre=nombre,
                               etapas=carpetas_etapas)
    if not almacen["ok"]:
        return {"ok": False, "motivo": almacen["motivo"]}
    drive.crear_texto("Almacén pesado · %s.txt" % clave,
                      "Pesados en la Maggabox: %s" % almacen["ruta"], carpeta)
    paquete = paquete_inicial(clave, proyecto, ahora, etapas)
    paquete["drive"] = {"carpeta_id": carpeta, "carpetas": carpetas}
    paquete["almacen"] = {"ruta": almacen["ruta"]}
    local = _carpeta_local(clave, base)
    for sub in carpetas_etapas:
        (local / sub).mkdir(parents=True, exist_ok=True)
    _escribir(_ruta_paquete(clave, base), paquete)
    ruta_escenas = ""
    if paquete.get("escenas"):
        ruta_escenas = str(local / CARPETA_ESCENAS / "escenas.json")
        _escribir(ruta_escenas, escenas_iniciales(clave))
    destino_drive = carpetas.get(CARPETA_HIGGSFIELD) or carpeta
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      destino_drive)
    return {"ok": True, "clave": clave, "paquete": paquete, "escenas": ruta_escenas}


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
    esperadas = [(e["numero"], e["nombre"], e["carpeta"])
                 for e in pe.etapas_de(paquete.get("categoria"), paquete.get("tipo"))]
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
    if paquete.get("escenas"):
        escenas = _leer(_carpeta_local(clave, base) / CARPETA_ESCENAS / "escenas.json", None)
        if escenas is None:
            problemas.append("falta %s/escenas.json" % CARPETA_ESCENAS)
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
        for clave in ("project_id", "id", "asset_id", "upload_id"):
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
    """Sube los fotogramas de 04 a «00 Bocetos Blender» (no gasta créditos)."""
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


def _normalizar(texto: Any) -> str:
    return " ".join(str(texto or "").split()).strip().lower()


def _lista_casos(datos: Any) -> List[Dict[str, Any]]:
    if isinstance(datos, dict) and isinstance(datos.get("casos"), list):
        return datos["casos"]
    if isinstance(datos, list):
        return datos
    if isinstance(datos, dict):
        return [v for v in datos.values() if isinstance(v, dict) and "id" in v]
    return []


def _numero_existente(casos: List[Dict[str, Any]], nombre: str) -> Optional[int]:
    for caso in casos:
        if _normalizar(caso.get("nombre")) == _normalizar(nombre):
            try:
                return int(str(caso.get("id")))
            except (TypeError, ValueError):
                continue
    return None


def _siguiente_numero(casos: List[Dict[str, Any]], estructura: Dict[str, Any]) -> int:
    numeros = []
    for caso in casos:
        try:
            numeros.append(int(str(caso.get("id"))))
        except (TypeError, ValueError):
            pass
    for clave, proyecto in (estructura.get("proyectos") or {}).items():
        numero = proyecto.get("numero") if isinstance(proyecto, dict) else clave
        try:
            numeros.append(int(str(numero).lstrip("#")))
        except (TypeError, ValueError):
            pass
    return max(numeros) + 1 if numeros else 1


def _caso_inicial(numero: int, nombre: str, tipo: Any, categoria: Any, origen: Any,
                  ahora: Optional[datetime]) -> Dict[str, Any]:
    return {"id": numero, "nombre": nombre, "tipo": tipo or "video",
            "categoria": categoria["numero"], "fase": 0, "estado": "trabajo",
            "hay": [], "falta": "Ficha y plan", "enlace": "", "mensaje_raiz": "",
            "descripcion": str(origen or "").strip(),
            "historial": [{"fecha": _ahora(ahora), "que": "Caso creado", "de": "MetaGenesis",
                           "prueba": str(origen or "").strip()}],
            "drive": {}, "maggabox": "", "higgsfield": "", "ficha": "", "guion": "", "indice": ""}


def tarjeta_caso(numero: int, nombre: str, categoria: Any, origen: Any) -> str:
    """Tarjeta 🎬 del canal, corta y sin jerga (CAN1130)."""
    cat = pe.resolver_categoria(categoria)
    que_es = str(origen or "").strip() or "Caso nuevo de producción audiovisual"
    texto = ("🎬 <b>#%d · %s</b>\n%s\n<b>Fase:</b> Idea\n"
             "<b>Categoría:</b> %s\n<b>Siguiente:</b> Ficha y plan · lo hace MetaGenesis"
             % (numero, nombre, que_es, cat["nombre"] if cat else ""))
    return texto[:600]


def botones_caso(numero: int) -> Dict[str, str]:
    return {"ver": "📄 Ver", "adelante": "✅ Adelante",
            "cambiar": "✏️ Cambiar", "despues": "⏸ Después"}


def _arbol_drive(drive: Any, estructura: Dict[str, Any], cat: Dict[str, Any],
                 numero: int, nombre: str, etapas: List[Dict[str, Any]]) -> Dict[str, Any]:
    father = drive.buscar("Pláticas y videos")
    raiz = estructura.get("raiz") or drive.buscar("Producción StarSeed", father) \
        or drive.crear_carpeta("Producción StarSeed", father)
    if not raiz:
        return {"ok": False, "motivo": "no se pudo crear Producción StarSeed en Drive"}
    estructura["raiz"] = raiz
    dato_cat = estructura.setdefault("categorias", {}).setdefault(
        cat["nombre"], {"numero": cat["numero"], "drive": "", "proyectos": []})
    carpeta_cat = dato_cat.get("drive") or drive.buscar(cat["nombre"], raiz) \
        or drive.crear_carpeta(cat["nombre"], raiz)
    if not carpeta_cat:
        return {"ok": False, "motivo": "no se pudo crear la categoría %s en Drive" % cat["nombre"]}
    carpeta = drive.buscar(pe.carpeta_proyecto(numero, nombre), carpeta_cat) \
        or drive.crear_carpeta(pe.carpeta_proyecto(numero, nombre), carpeta_cat)
    if not carpeta:
        return {"ok": False, "motivo": "no se pudo crear la carpeta del proyecto en Drive"}
    dato_cat["drive"] = carpeta_cat
    carpetas = {}
    for etapa in etapas:
        carpetas[etapa["carpeta"]] = drive.buscar(etapa["carpeta"], carpeta) \
            or drive.crear_carpeta(etapa["carpeta"], carpeta)
    return {"ok": True, "raiz": raiz, "categoria_id": carpeta_cat, "carpeta_id": carpeta,
            "carpetas": carpetas, "dato_cat": dato_cat}


def _crear_higgsfield(nombre: str, descripcion: str) -> str:
    """Crea el proyecto en Higgsfield por la guardia; crear no gasta créditos."""
    resultado = _lanzar(["higgsfield", "project", "create", "--name", nombre,
                         "--description", descripcion, "--emoji", "🎬", "--json"])
    return _id_asset(str(resultado.get("stdout") or "")) if resultado.get("codigo") == 0 else ""


def ficha_inicial(caso: Dict[str, Any], etapas: List[Dict[str, Any]],
                  destino: Any = None) -> str:
    """Ficha inicial en Markdown con el formato fijo del contrato (§2)."""
    carpeta = Path(destino or FICHAS)
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta = carpeta / ("%02d.md" % caso["id"])
    cat = pe.resolver_categoria(caso.get("categoria"))
    que_es = str(caso.get("descripcion") or "Por definir con Maggasukha")
    lineas = [
        "# #%02d · %s" % (caso["id"], caso["nombre"]), "",
        "- **Categoría:** %s" % (cat["nombre"] if cat else ""),
        "- **Tipo:** %s" % caso.get("tipo", "video"),
        "- **Estado:** 🟡 en trabajo", "- **Fase:** 0 de 5",
        "- **Fases:** ●○○○○○", "- **Siguiente paso:** Ficha y plan", "",
        "## 1. Qué es y para qué", que_es,
        "- **Público:** por definir", "- **Idea fuerza:** por definir",
        "- **Registro visual:** Matriz StarSeed", "", "## 2. Lo que ya está hecho", "—",
        "", "## 3. En producción ahora", "—", "", "## 4. Te toca decidir",
        "Responde «#%d sí», «#%d cambios: …» o «#%d pausa»." % (
            caso["id"], caso["id"], caso["id"]), "",
        "## 5. Plan paso a paso", "| Paso | Para qué | Resultado | Quién |",
        "|---|---|---|---|"]
    lineas.extend("| %s | %s | %s | MetaGenesis |" % (e["carpeta"], e["nombre"], e["nombre"])
                  for e in etapas)
    lineas.extend([
        "", "## 6. Opciones y variaciones", "Guion, imagen, sonido, formato y difusión: por proponer.",
        "", "## 7. Higgsfield", "Solo propuestas; nada se genera sin el «sí» de Maggasukha.",
        "", "## 8. Criterios de calidad", "- [ ] Propósito claro", "- [ ] Identidad y tokens",
        "- [ ] Audio y texto revisados", "", "## 9. Archivos y enlaces", "—", "",
        "## Historial"])
    ruta.write_text("\n".join(lineas) + "\n", encoding="utf-8")
    return str(ruta)


def _canal_por_defecto(texto: str, botones: Any = None) -> Dict[str, Any]:
    try:
        import importlib
        mensajero = importlib.import_module("canal_mensajes")
        return mensajero.enviar_caso(texto, botones)
    except (ImportError, AttributeError, OSError):
        return {"enviado": False, "texto": texto}


def crear_proyecto(nombre: str, tipo: Any, categoria: Any, origen: Any, *,
                   drive: Any = None, ssh: Any = None, higgsfield: Any = None,
                   ficha: Any = None, canal: Any = None,
                   ruta_expedientes: Any = None, estructura_ruta: Any = None,
                   base: Any = None, ahora: Optional[datetime] = None) -> Dict[str, Any]:
    """Numera el caso y arma árbol, vínculo, ficha y tarjeta de una sola vez.

    Idempotente: si el nombre ya existe reutiliza su número, su proyecto de
    Higgsfield y su ficha, no duplica carpetas y no vuelve a mandar la tarjeta.
    """
    nombre = " ".join(str(nombre or "").split()).strip()
    if not nombre:
        return {"ok": False, "motivo": "falta el nombre del proyecto"}
    cat = pe.resolver_categoria(categoria)
    if cat is None:
        return {"ok": False, "motivo": "categoría desconocida: %s" % categoria}
    ruta_exp = Path(ruta_expedientes or EXPEDIENTES)
    datos_exp = _leer(ruta_exp, None)
    if isinstance(datos_exp, dict) and isinstance(datos_exp.get("casos"), list):
        contenedor, casos = datos_exp, datos_exp["casos"]
    else:
        contenedor = {"casos": _lista_casos(datos_exp)}
        casos = contenedor["casos"]
    datos_est = pe.asegurar_estructura(destino=estructura_ruta or pe.ESTRUCTURA)
    numero = _numero_existente(casos, nombre)
    nuevo = numero is None
    if nuevo:
        numero = _siguiente_numero(casos, datos_est)
        caso = _caso_inicial(numero, nombre, tipo, cat, origen, ahora)
        casos.append(caso)
    else:
        caso = next(c for c in casos if int(str(c.get("id"))) == numero)
    etapas = pe.etapas_de(cat, tipo)
    drive = drive or Drive.desde_entorno()
    if drive is None:
        return {"ok": False, "motivo": "falta DRIVE_TOKEN_ALEX_DOCS para la cuenta alex-docs"}
    arbol = _arbol_drive(drive, datos_est, cat, numero, nombre, etapas)
    if not arbol["ok"]:
        return arbol
    clave = "caso-%02d" % numero
    almacen = preparar_almacen(clave, ssh, categoria=cat, numero=numero, nombre=nombre,
                               etapas=[e["carpeta"] for e in etapas])
    if not almacen["ok"]:
        return {"ok": False, "motivo": almacen["motivo"]}
    proyecto_id = str(caso.get("higgsfield") or "")
    if not proyecto_id:
        proyecto_id = (higgsfield or _crear_higgsfield)(nombre, str(origen or "")) or ""
    ficha_ruta = str(caso.get("ficha") or "")
    if not ficha_ruta:
        ficha_ruta = (ficha or ficha_inicial)(caso, etapas) or ""
    botones = botones_caso(numero)
    texto = tarjeta_caso(numero, nombre, cat, origen)
    mensaje: Dict[str, Any] = {}
    if nuevo and not caso.get("mensaje_raiz"):
        mensaje = (canal or _canal_por_defecto)(texto, botones) or {}
    caso.update({"categoria": cat["numero"], "tipo": tipo or caso.get("tipo") or "video",
                 "drive": {"carpeta_id": arbol["carpeta_id"], "carpetas": arbol["carpetas"]},
                 "maggabox": almacen["ruta"], "higgsfield": proyecto_id, "ficha": ficha_ruta,
                 "mensaje_raiz": caso.get("mensaje_raiz") or mensaje.get("mensaje_raiz")
                 or mensaje.get("message_id") or ""})
    proyecto = {"folder_name": nombre, "numero": numero, "categoria": cat["numero"],
                "tipo": tipo or "video", "project_id": proyecto_id}
    tuplas = [(e["numero"], e["nombre"], e["carpeta"]) for e in etapas]
    paquete = paquete_inicial(clave, proyecto, ahora, tuplas)
    paquete["drive"] = caso["drive"]
    paquete["almacen"] = {"ruta": almacen["ruta"]}
    local = _carpeta_local(clave, base)
    for etapa in etapas:
        (local / etapa["carpeta"]).mkdir(parents=True, exist_ok=True)
    _escribir(_ruta_paquete(clave, base), paquete)
    if paquete.get("escenas"):
        _escribir(local / CARPETA_ESCENAS / "escenas.json", escenas_iniciales(clave))
    drive.crear_texto("paquete.json", json.dumps(paquete, ensure_ascii=False, indent=2),
                      arbol["carpetas"].get(CARPETA_HIGGSFIELD) or arbol["carpeta_id"])
    proy = datos_est.setdefault("proyectos", {}).setdefault(str(numero), {})
    proy.update({"numero": numero, "nombre": nombre,
                 "carpeta": pe.carpeta_proyecto(numero, nombre), "categoria": cat["numero"],
                 "drive": arbol["carpeta_id"], "maggabox": almacen["ruta"],
                 "higgsfield": proyecto_id, "ficha": ficha_ruta})
    if numero not in arbol["dato_cat"]["proyectos"]:
        arbol["dato_cat"]["proyectos"].append(numero)
    pe.guardar_estructura(datos_est, estructura_ruta or pe.ESTRUCTURA)
    _escribir(ruta_exp, contenedor)
    return {"ok": True, "numero": numero, "nuevo": nuevo, "caso": caso,
            "proyecto": proy, "paquete": paquete, "ficha": ficha_ruta,
            "higgsfield": proyecto_id, "tarjeta": texto, "mensaje": mensaje,
            "drive": caso["drive"], "almacen": {"ruta": almacen["ruta"]}}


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
