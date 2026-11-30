#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield · catálogo vivo de modelos, precios y sugerencias (HGF1129D).

- Refresca `higgsfield model list --json` de vídeo, imagen, audio y 3D.
- Cotiza las configuraciones estándar (5 s; 720p y 1080p cuando existan; con y
  sin audio) con `generate cost`, que no gasta créditos.
- Guarda el catálogo en ~/.starseed/produccion/higgsfield/catalogo.json y deja
  la semana anterior en catalogo_anterior.json. La primera vez parte de
  cotizaciones-2026-11-29.json.
- Detecta modelos nuevos, modelos retirados y precios cambiados.
- Propone un modelo por proyecto y escena, con el ahorro frente al actual.
- NUNCA genera: aquí solo se listan modelos y se cotizan.

Pruebas: CLI falso (`RunnerFalso`), directorios temporales, sin red y sin
créditos. Ninguna orden de este módulo es `generate create`.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

DIR_PRODUCCION = Path.home() / ".starseed" / "produccion" / "higgsfield"
ARCHIVO_CATALOGO = "catalogo.json"
ARCHIVO_ANTERIOR = "catalogo_anterior.json"
ARCHIVO_SEMILLA = "cotizaciones-2026-11-29.json"
ARCHIVO_PROYECTOS = "proyectos.json"

TIPOS = ("video", "imagen", "audio", "3d")
RESOLUCIONES_ESTANDAR = ("720p", "1080p")
SEGUNDOS_ESTANDAR = 5
RESOLUCIONES_POR_TIPO = {
    "video": ["720p", "1080p"],
    "imagen": ["1080p"],
    "audio": [],
    "3d": [],
}

Ejecutar = Callable[[list[str]], Any]


# ===========================================================================
# Utilidades de disco y de salida del CLI
# ===========================================================================

def _ahora(ahora: Any = None) -> str:
    """Fecha ISO en UTC; admite una fecha fija para las pruebas."""
    if ahora is None:
        ahora = datetime.now(timezone.utc)
    if isinstance(ahora, datetime):
        return ahora.isoformat()
    return str(ahora)


def _leer_json(ruta: Path, defecto: Any = None) -> Any:
    """Lee JSON y devuelve el defecto si el archivo no existe o está roto."""
    try:
        with open(ruta, "r", encoding="utf-8") as archivo:
            return json.load(archivo)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta: Path, datos: Any) -> None:
    """Escribe JSON con acentos legibles, creando el directorio si hace falta."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as archivo:
        json.dump(datos, archivo, ensure_ascii=False, indent=2)


def _salida(resultado: Any) -> str:
    """Normaliza la salida de un runner: dict {stdout}, str o bytes."""
    if isinstance(resultado, dict):
        return str(resultado.get("stdout") or "")
    if isinstance(resultado, bytes):
        return resultado.decode("utf-8", errors="replace")
    return str(resultado or "")


def _codigo(resultado: Any) -> int:
    """Código de salida del runner; un str se considera correcto."""
    if isinstance(resultado, dict):
        valor = resultado.get("codigo")
        return 0 if valor is None else int(valor)
    return 0


def _ejecutar_por_defecto(argv: list[str]) -> dict[str, Any]:
    """Lanza el CLI real sin tocar la red del proceso padre (solo lectura)."""
    try:
        proceso = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}


def parsear_creditos(texto: Any) -> float | None:
    """Saca los créditos de una salida JSON, de un número o de texto con coma."""
    if isinstance(texto, dict):
        return parsear_creditos(json.dumps(texto))
    if isinstance(texto, (int, float)):
        return float(texto)
    if not isinstance(texto, str):
        return None
    limpio = texto.strip()
    if not limpio:
        return None
    try:
        dato = json.loads(limpio)
    except ValueError:
        dato = None
    if isinstance(dato, dict):
        for clave in ("credits", "creditos", "cost", "costo"):
            if clave in dato:
                try:
                    return float(dato[clave])
                except (TypeError, ValueError):
                    return None
    elif isinstance(dato, (int, float)):
        return float(dato)
    encontrado = re.search(r"-?\d+(?:[.,]\d+)?", limpio)
    if not encontrado:
        return None
    try:
        return float(encontrado.group(0).replace(",", "."))
    except ValueError:
        return None


def _json_de_salida(resultado: Any) -> Any:
    """Convierte la salida del CLI en JSON; devuelve None si no lo es."""
    try:
        return json.loads(_salida(resultado))
    except (TypeError, ValueError):
        return None


def comando_model_list(tipo: str) -> list[str]:
    """Orden que solo lista modelos: no gasta créditos."""
    return ["higgsfield", "model", "list", "--json", "--type", tipo]


def comando_cost(modelo_id: str, resolucion: str, con_audio: bool,
                 segundos: int = SEGUNDOS_ESTANDAR) -> list[str]:
    """Orden que cotiza una configuración: no gasta créditos."""
    argv = [
        "higgsfield", "generate", "cost", modelo_id,
        "--duration", str(int(segundos)),
        "--resolution", resolucion,
        "--json",
    ]
    argv.append("--audio" if con_audio else "--no-audio")
    return argv


# ===========================================================================
# Lectura de modelos
# ===========================================================================

def _lista_cruda(datos: Any) -> list[dict[str, Any]]:
    """Acepta lista, {models: [...]}, {modelos: {...}} y variantes del CLI."""
    if isinstance(datos, list):
        return [x for x in datos if isinstance(x, dict)]
    if not isinstance(datos, dict):
        return []
    for clave in ("models", "modelos", "data", "items"):
        valor = datos.get(clave)
        if isinstance(valor, list):
            return [x for x in valor if isinstance(x, dict)]
        if isinstance(valor, dict):
            lista = []
            for nombre, item in valor.items():
                if isinstance(item, dict):
                    copia = dict(item)
                    copia.setdefault("id", nombre)
                    lista.append(copia)
            return lista
    lista = []
    for nombre, item in datos.items():
        if isinstance(item, dict):
            copia = dict(item)
            copia.setdefault("id", nombre)
            lista.append(copia)
    return lista


def _rango_duracion(valor: Any) -> list[int]:
    """Normaliza la duración a [mínimo, máximo] en segundos."""
    if isinstance(valor, (int, float)):
        return [int(valor), int(valor)]
    if isinstance(valor, dict):
        return [int(valor.get("min", 4)), int(valor.get("max", 30))]
    if isinstance(valor, (list, tuple)) and len(valor) >= 2:
        return [int(valor[0]), int(valor[1])]
    return [4, 30]


def normalizar_modelo(crudo: dict[str, Any], tipo: str) -> dict[str, Any]:
    """Deja un modelo con id, nombre, categoría, capacidades y duración."""
    modelo_id = str(
        crudo.get("id") or crudo.get("model_id") or crudo.get("slug")
        or crudo.get("name") or ""
    ).strip()
    categoria = str(crudo.get("type") or crudo.get("categoria") or tipo)
    resoluciones = (
        crudo.get("resolutions") or crudo.get("resoluciones")
        or crudo.get("resolucion")
    )
    if isinstance(resoluciones, str):
        resoluciones = [resoluciones]
    if not resoluciones:
        resoluciones = list(RESOLUCIONES_POR_TIPO.get(categoria, []))
    modelo: dict[str, Any] = {
        "id": modelo_id,
        "nombre": str(crudo.get("name") or crudo.get("nombre") or modelo_id),
        "categoria": categoria,
        "resoluciones": [str(r) for r in resoluciones],
        "audio": bool(crudo.get("audio") or crudo.get("generate_audio")),
        "start_frame": bool(
            crudo.get("start_image") or crudo.get("start_frame")
            or crudo.get("startFrame")
        ),
        "end_frame": bool(
            crudo.get("end_image") or crudo.get("end_frame")
            or crudo.get("endFrame")
        ),
        "duracion": _rango_duracion(
            crudo.get("duration") or crudo.get("duracion")
        ),
    }
    if "quality" in crudo:
        modelo["calidad"] = crudo["quality"]
    if isinstance(crudo.get("precios"), dict):
        modelo["precios"] = dict(crudo["precios"])
    return modelo


def listar_modelos(tipo: str, ejecutar: Ejecutar | None = None) -> list[dict[str, Any]]:
    """Pide al CLI los modelos de un tipo; si falla, devuelve lista vacía."""
    ejecutar = ejecutar or _ejecutar_por_defecto
    resultado = ejecutar(comando_model_list(tipo))
    if _codigo(resultado) != 0:
        return []
    datos = _json_de_salida(resultado)
    return [normalizar_modelo(crudo, tipo) for crudo in _lista_cruda(datos)
            if normalizar_modelo(crudo, tipo)["id"]]


def cotizar(modelo: dict[str, Any], ejecutar: Ejecutar | None = None,
            segundos: int = SEGUNDOS_ESTANDAR) -> dict[str, float]:
    """Cotiza 5 s a 720p/1080p, con y sin audio, conservando lo ya cotizado."""
    ejecutar = ejecutar or _ejecutar_por_defecto
    precios = dict(modelo.get("precios") or {})
    for resolucion in modelo.get("resoluciones") or []:
        if resolucion not in RESOLUCIONES_ESTANDAR:
            continue
        opciones = [False, True] if modelo.get("audio") else [False]
        for con_audio in opciones:
            resultado = ejecutar(comando_cost(
                str(modelo.get("id")), resolucion, con_audio, segundos
            ))
            if _codigo(resultado) != 0:
                continue
            creditos = parsear_creditos(_salida(resultado))
            if creditos is None:
                continue
            clave = f"{segundos}s@{resolucion}" + ("+audio" if con_audio else "")
            precios[clave] = creditos
    return precios


# ===========================================================================
# Diferencias entre la semana anterior y la actual
# ===========================================================================

def _nombre_modelo(modelo: Any, modelo_id: str) -> str:
    if isinstance(modelo, dict) and modelo.get("nombre"):
        return str(modelo["nombre"])
    return modelo_id


def diferencias(actual: dict[str, Any], anterior: dict[str, Any]) -> list[dict[str, Any]]:
    """Modelos nuevos, retirados y precios cambiados entre dos catálogos."""
    actuales = (actual or {}).get("modelos") or {}
    previos = (anterior or {}).get("modelos") or {}
    cambios: list[dict[str, Any]] = []

    for modelo_id in sorted(set(actuales) - set(previos)):
        cambios.append({
            "tipo": "modelo_nuevo",
            "modelo": modelo_id,
            "detalle": f"Modelo nuevo: {_nombre_modelo(actuales[modelo_id], modelo_id)}",
        })
    for modelo_id in sorted(set(previos) - set(actuales)):
        cambios.append({
            "tipo": "modelo_retirado",
            "modelo": modelo_id,
            "detalle": f"Modelo retirado: {_nombre_modelo(previos[modelo_id], modelo_id)}",
        })
    for modelo_id in sorted(set(actuales) & set(previos)):
        precios_actuales = actuales[modelo_id].get("precios") or {}
        precios_previos = previos[modelo_id].get("precios") or {}
        for clave in sorted(set(precios_actuales) | set(precios_previos)):
            antes = precios_previos.get(clave)
            ahora = precios_actuales.get(clave)
            if antes != ahora:
                nombre = _nombre_modelo(actuales[modelo_id], modelo_id)
                cambios.append({
                    "tipo": "precio_cambiado",
                    "modelo": modelo_id,
                    "configuracion": clave,
                    "antes": antes,
                    "ahora": ahora,
                    "detalle": (
                        f"Precio cambiado en {nombre} ({clave}): "
                        f"antes {antes}, ahora {ahora}"
                    ),
                })
    return cambios


def _catalogo_desde(datos: Any) -> dict[str, Any]:
    """Normaliza una semilla o un catálogo viejo a {modelos: {id: modelo}}."""
    if not isinstance(datos, dict):
        return {"modelos": {}}
    crudos = datos.get("modelos") or datos.get("models") or datos
    modelos: dict[str, Any] = {}
    for crudo in _lista_cruda(crudos):
        tipo = crudo.get("categoria") or crudo.get("type") or "video"
        modelo = normalizar_modelo(crudo, str(tipo))
        if modelo["id"]:
            modelos[modelo["id"]] = modelo
    return {"modelos": modelos}


# ===========================================================================
# Sugerencias por proyecto y escena
# ===========================================================================

def _precio_base(modelo: dict[str, Any], resolucion: str,
                 con_audio: bool) -> float | None:
    """Precio de 5 s para una resolución; el de audio cae al precio normal."""
    precios = modelo.get("precios") or {}
    if not precios:
        return None
    preferidas = [f"{SEGUNDOS_ESTANDAR}s@{resolucion}" + ("+audio" if con_audio else "")]
    if con_audio:
        preferidas.append(f"{SEGUNDOS_ESTANDAR}s@{resolucion}")
    for clave in preferidas:
        if clave in precios:
            try:
                return float(precios[clave])
            except (TypeError, ValueError):
                return None
    for clave, valor in precios.items():
        if f"@{resolucion}" in clave:
            try:
                return float(valor)
            except (TypeError, ValueError):
                return None
    try:
        return float(next(iter(precios.values())))
    except (StopIteration, TypeError, ValueError):
        return None


def coste_estimado(modelo: dict[str, Any], duracion: float = SEGUNDOS_ESTANDAR,
                   resolucion: str = "1080p",
                   con_audio: bool = False) -> float | None:
    """Créditos estimados de una escena a partir de la cotización de 5 s."""
    base = _precio_base(modelo, resolucion, con_audio)
    if base is None:
        return None
    return round(base / SEGUNDOS_ESTANDAR * float(duracion), 4)


def _cumple(modelo: dict[str, Any], escena: dict[str, Any]) -> bool:
    """Comprueba resolución, audio, fotogramas y duración de la escena."""
    tipo = str(escena.get("tipo") or "video")
    if modelo.get("categoria") != tipo:
        return False
    resolucion = escena.get("resolucion")
    if resolucion and resolucion not in (modelo.get("resoluciones") or []):
        return False
    if escena.get("audio") and not modelo.get("audio"):
        return False
    if escena.get("start_frame") and not modelo.get("start_frame"):
        return False
    if escena.get("end_frame") and not modelo.get("end_frame"):
        return False
    duracion = float(escena.get("duracion") or SEGUNDOS_ESTANDAR)
    rango = modelo.get("duracion") or [0, 10 ** 9]
    return float(rango[0]) <= duracion <= float(rango[1])


def _calidad(modelo: dict[str, Any]) -> str:
    valor = modelo.get("calidad")
    if isinstance(valor, (int, float)):
        return f"calidad {valor:g}/10"
    return "calidad estándar"


def sugerir_para_escena(proyecto: str, escena: dict[str, Any],
                        catalogo: dict[str, Any]) -> dict[str, Any] | None:
    """Elige el modelo más barato que cumple la escena y calcula el ahorro."""
    modelos = (catalogo or {}).get("modelos") or {}
    duracion = float(escena.get("duracion") or SEGUNDOS_ESTANDAR)
    resolucion = str(escena.get("resolucion") or "1080p")
    con_audio = bool(escena.get("audio"))
    candidatos: list[tuple[float, float, str, dict[str, Any]]] = []
    for modelo in modelos.values():
        if not _cumple(modelo, escena):
            continue
        coste = coste_estimado(modelo, duracion, resolucion, con_audio)
        if coste is None:
            continue
        calidad = modelo.get("calidad")
        calidad_num = float(calidad) if isinstance(calidad, (int, float)) else 0.0
        candidatos.append((coste, -calidad_num, str(modelo.get("id")), modelo))
    if not candidatos:
        return None
    candidatos.sort(key=lambda fila: (fila[0], fila[1], fila[2]))
    coste, _, _, modelo = candidatos[0]

    actual_id = escena.get("modelo_actual") or escena.get("modelo")
    ahorro = 0.0
    if actual_id and actual_id in modelos:
        coste_actual = coste_estimado(modelos[actual_id], duracion, resolucion, con_audio)
        if coste_actual is not None:
            ahorro = round(coste_actual - coste, 4)

    nombre_escena = str(escena.get("nombre") or escena.get("escena") or "plano")
    por_segundo = round(coste / duracion, 4) if duracion else coste
    frames = "sí" if modelo.get("start_frame") and modelo.get("end_frame") else "no"
    motivo = (
        f"{_calidad(modelo)}, {por_segundo:g} créditos/s, "
        f"start/end frame {frames}, "
        f"audio {'sí' if modelo.get('audio') else 'no'}, {duracion:g} s"
    )
    texto = f"para {proyecto}/{nombre_escena} conviene {modelo.get('nombre')} porque {motivo}"
    if actual_id:
        texto += f"; ahorra {ahorro:g} créditos frente a {actual_id}"
    return {
        "proyecto": proyecto,
        "escena": nombre_escena,
        "modelo": modelo.get("id"),
        "nombre_modelo": modelo.get("nombre"),
        "coste": coste,
        "ahorro": ahorro,
        "texto": texto,
    }


# ===========================================================================
# Sugerencias de todos los proyectos activos
# ===========================================================================

def _escenas(paquete: dict[str, Any]) -> list[dict[str, Any]]:
    """Saca las escenas del paquete; si no hay, inventa un plano general."""
    escenas = paquete.get("escenas") or paquete.get("scenes")
    if not escenas and isinstance(paquete.get("02 Escenas"), dict):
        escenas = paquete["02 Escenas"].get("escenas")
    if isinstance(escenas, dict):
        escenas = list(escenas.values())
    if not escenas:
        escenas = [{
            "nombre": paquete.get("escena") or "plano general",
            "resolucion": paquete.get("resolucion") or "1080p",
            "audio": paquete.get("audio", False),
            "start_frame": paquete.get("start_frame", False),
            "end_frame": paquete.get("end_frame", False),
            "duracion": paquete.get("duracion") or SEGUNDOS_ESTANDAR,
            "modelo_actual": paquete.get("modelo_actual"),
        }]
    return [escena for escena in escenas if isinstance(escena, dict)]


def _es_activo(proyecto: dict[str, Any]) -> bool:
    """Un proyecto archivado, cerrado o inactivo no recibe sugerencias."""
    if proyecto.get("activo") is False:
        return False
    estado = str(proyecto.get("estado") or "").strip().lower()
    return estado not in (
        "archivado", "cerrado", "terminado", "finalizado", "inactivo",
    )


def _parejas_proyectos(proyectos: Any) -> list[tuple[str, dict[str, Any]]]:
    """Acepta {clave: proyecto}, {proyectos: ...} o una lista de proyectos."""
    if isinstance(proyectos, dict) and isinstance(
        proyectos.get("proyectos"), (dict, list)
    ):
        proyectos = proyectos["proyectos"]
    parejas: list[tuple[str, dict[str, Any]]] = []
    if isinstance(proyectos, dict):
        for clave, valor in proyectos.items():
            if isinstance(valor, dict):
                parejas.append((str(valor.get("clave") or clave), valor))
    elif isinstance(proyectos, list):
        for indice, valor in enumerate(proyectos):
            if isinstance(valor, dict):
                clave = valor.get("id") or valor.get("clave") or valor.get("nombre") or indice
                parejas.append((str(clave), valor))
    return parejas


def sugerencias(proyectos: Any, paquetes: dict[str, Any],
                catalogo: dict[str, Any]) -> list[dict[str, Any]]:
    """Sugerencias de todos los proyectos activos, una por escena."""
    resultado: list[dict[str, Any]] = []
    for clave, proyecto in _parejas_proyectos(proyectos):
        if not _es_activo(proyecto):
            continue
        paquete = paquetes.get(clave) or paquetes.get(str(proyecto.get("id"))) or {}
        if not isinstance(paquete, dict):
            paquete = {}
        nombre = str(proyecto.get("nombre") or proyecto.get("name") or clave)
        for escena in _escenas(paquete):
            copia = dict(escena)
            if not copia.get("modelo_actual"):
                copia["modelo_actual"] = (
                    paquete.get("modelo_actual") or proyecto.get("modelo_actual")
                )
            sugerencia = sugerir_para_escena(nombre, copia, catalogo)
            if sugerencia:
                resultado.append(sugerencia)
    return resultado


def lineas_sintesis(sugerencias_actuales: list[dict[str, Any]]) -> list[str]:
    """Líneas para el bloque «Modelos y créditos» de la síntesis diaria."""
    return [
        str(sugerencia.get("texto"))
        for sugerencia in sugerencias_actuales or []
        if isinstance(sugerencia, dict) and sugerencia.get("texto")
    ]


def _cargar_proyectos(dir_datos: Path) -> Any:
    datos = _leer_json(dir_datos / ARCHIVO_PROYECTOS, {})
    if isinstance(datos, dict) and isinstance(datos.get("proyectos"), (dict, list)):
        return datos["proyectos"]
    return datos if isinstance(datos, (dict, list)) else {}


def _cargar_paquetes(dir_datos: Path, proyectos: Any) -> dict[str, Any]:
    """Busca paquete.json por proyecto sin inventar rutas fuera del directorio."""
    paquetes: dict[str, Any] = {}
    for clave, proyecto in _parejas_proyectos(proyectos):
        rutas = [
            dir_datos / "paquetes" / f"{clave}.json",
            dir_datos / clave / "paquete.json",
            dir_datos / f"paquete-{clave}.json",
        ]
        if proyecto.get("ruta_paquete"):
            rutas.insert(0, dir_datos / str(proyecto["ruta_paquete"]))
        for ruta in rutas:
            datos = _leer_json(ruta)
            if isinstance(datos, dict):
                paquetes[clave] = datos
                break
        if clave not in paquetes and isinstance(proyecto.get("paquete"), dict):
            paquetes[clave] = proyecto["paquete"]
    return paquetes


# ===========================================================================
# Actualización semanal y entrada de línea de órdenes
# ===========================================================================
# MARCA_ACTUALIZAR
