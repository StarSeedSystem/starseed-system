# -*- coding: utf-8 -*-
"""Cliente de Poly Haven (https://api.polyhaven.com) para MetaGenesis.

API endpoints:
- /types: tipos de assets (hdris, textures, models)
- /assets?t=hdris|textures|models&c=<categoria>: lista de assets
- /info/<id>: información completa de un asset
- /files/<id>: URLs de descarga por resolución

User-Agent identificable: StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)
Caché en Maggabox: ~/StarSeed-almacen/pesados/polyhaven
Devuelve rutas listas para Blender (HDRI -> World; texturas -> nodos Principled).
Anota licencia CC0 y URL de origen.
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

USER_AGENT = "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)"
BASE_URL = "https://api.polyhaven.com"
CACHE_DIR_DEFECTO = os.path.expanduser("~/StarSeed-almacen/pesados/polyhaven")


class PolyHavenError(Exception):
    """Error en cliente Poly Haven."""
    pass


def _peticion(
    endpoint: str,
    parametros: Optional[Dict[str, str]] = None,
    cache_dir: str = CACHE_DIR_DEFECTO,
    ttl_segundos: int = 86400,
    ritmo_segundos: float = 0.5
) -> Dict[str, Any]:
    """Realiza petición HTTP a la API con caché y ritmo moderado."""
    # Construir URL (codificando los parámetros)
    url = f"{BASE_URL}{endpoint}"
    if parametros:
        params_str = urllib.parse.urlencode(parametros)
        url = f"{url}?{params_str}"

    # Clave de caché
    cache_key = endpoint.lstrip("/").replace("/", "_")
    if parametros:
        cache_key += "_" + "_".join(f"{k}-{v}" for k, v in sorted(parametros.items()))
    cache_file = os.path.join(cache_dir, f"{cache_key}.json")

    # Verificar caché
    if os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                cached = json.load(f)
            if time.time() - cached.get("timestamp", 0) < ttl_segundos:
                return cached["data"]
        except (json.JSONDecodeError, OSError):
            pass  # Caché corrupto, ignorar

    # Ritmo moderado: esperar si la última petición fue muy reciente
    ultima_peticion_file = os.path.join(cache_dir, ".ultima_peticion")
    if os.path.exists(ultima_peticion_file):
        try:
            with open(ultima_peticion_file, "r") as f:
                ultima = float(f.read().strip())
            espera = ritmo_segundos - (time.time() - ultima)
            if espera > 0:
                time.sleep(espera)
        except (ValueError, OSError):
            pass

    # Realizar petición
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status != 200:
                raise PolyHavenError(f"HTTP {response.status}: {response.reason}")
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise PolyHavenError(f"HTTP {e.code}: {e.reason}")
    except urllib.error.URLError as e:
        raise PolyHavenError(f"Error de red: {e.reason}")
    except TimeoutError:
        raise PolyHavenError("Timeout en petición")
    except json.JSONDecodeError as e:
        raise PolyHavenError(f"Respuesta inválida: {e}")

    # Guardar en caché
    os.makedirs(cache_dir, exist_ok=True)
    try:
        with open(cache_file, "w", encoding="utf-8") as f:
            json.dump({"timestamp": time.time(), "data": data}, f)
    except OSError:
        pass  # No crítico si falla la caché

    # Actualizar timestamp de última petición
    try:
        with open(ultima_peticion_file, "w") as f:
            f.write(str(time.time()))
    except OSError:
        pass

    return data


def obtener_tipos(
    cache_dir: str = CACHE_DIR_DEFECTO,
    ttl_segundos: int = 86400
) -> List[str]:
    """Obtiene lista de tipos de assets disponibles (hdris, textures, models)."""
    data = _peticion("/types", cache_dir=cache_dir, ttl_segundos=ttl_segundos)
    return list(data.keys())


def obtener_assets(
    tipo: str,
    categoria: Optional[str] = None,
    cache_dir: str = CACHE_DIR_DEFECTO,
    ttl_segundos: int = 3600
) -> List[Dict[str, Any]]:
    """Obtiene lista de assets filtrada por tipo y categoría opcional."""
    params = {"t": tipo}
    if categoria:
        params["c"] = categoria
    data = _peticion("/assets", parametros=params, cache_dir=cache_dir, ttl_segundos=ttl_segundos)
    # La API real devuelve un dict {id: asset}; se conserva el id para no perderlo.
    if isinstance(data, dict):
        assets: List[Dict[str, Any]] = []
        for asset_id, asset in data.items():
            if isinstance(asset, dict):
                item = dict(asset)
                item.setdefault("id", asset_id)
                assets.append(item)
            else:
                assets.append(asset)
        return assets
    elif isinstance(data, list):
        return data
    return []


def obtener_info(
    asset_id: str,
    cache_dir: str = CACHE_DIR_DEFECTO,
    ttl_segundos: int = 86400,
    ritmo_segundos: float = 0.5
) -> Dict[str, Any]:
    """Obtiene información completa de un asset por ID."""
    return _peticion(
        f"/info/{asset_id}",
        cache_dir=cache_dir,
        ttl_segundos=ttl_segundos,
        ritmo_segundos=ritmo_segundos
    )


def obtener_archivos(
    asset_id: str,
    cache_dir: str = CACHE_DIR_DEFECTO,
    ttl_segundos: int = 86400,
    ritmo_segundos: float = 0.5
) -> Dict[str, Any]:
    """Obtiene URLs de descarga de un asset por ID y resolución."""
    return _peticion(
        f"/files/{asset_id}",
        cache_dir=cache_dir,
        ttl_segundos=ttl_segundos,
        ritmo_segundos=ritmo_segundos
    )


def descargar_archivo(
    url: str,
    cache_dir: str = CACHE_DIR_DEFECTO
) -> str:
    """Descarga un archivo y lo guarda en caché. Devuelve ruta local."""
    # Nombre de archivo desde URL
    nombre = os.path.basename(url.split("?")[0])
    if not nombre:
        nombre = "descarga"
    ruta_local = os.path.join(cache_dir, nombre)

    # Si ya existe, no volver a descargar
    if os.path.exists(ruta_local):
        return ruta_local

    os.makedirs(cache_dir, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            if response.status != 200:
                raise PolyHavenError(f"HTTP {response.status} descargando {url}")
            contenido = response.read()
    except urllib.error.HTTPError as e:
        raise PolyHavenError(f"HTTP {e.code} descargando: {e.reason}")
    except urllib.error.URLError as e:
        raise PolyHavenError(f"Error de red descargando: {e.reason}")
    except TimeoutError:
        raise PolyHavenError(f"Timeout descargando {url}")

    try:
        with open(ruta_local, "wb") as f:
            f.write(contenido)
    except OSError as e:
        raise PolyHavenError(f"Error guardando archivo: {e}")

    return ruta_local


def _normalizar_tipo(tipo_api: str) -> str:
    """Normaliza tipo de API a nombre canónico."""
    return {
        "hdris": "hdri",
        "textures": "texture",
        "models": "model"
    }.get(tipo_api, tipo_api)


def preparar_para_blender(
    info_asset: Dict[str, Any],
    cache_dir: str = CACHE_DIR_DEFECTO,
    resolucion: str = "4k"
) -> Dict[str, Any]:
    """Convierte info de asset a rutas listas para Blender.

    HDRI -> World (nodo Environment Texture)
    Texturas -> nodos Principled BSDF (Base Color, Normal, Roughness, Metallic, Displacement)
    Modelos -> Collection (archivo .blend o .glb)
    """
    asset_id = info_asset.get("id", "desconocido")
    asset_type = info_asset.get("type", "")
    files = info_asset.get("files", {})

    resultado = {
        "id": asset_id,
        "tipo": _normalizar_tipo(asset_type),
        "licencia": "CC0",
        "url_origen": f"https://polyhaven.com/a/{asset_id}",
    }

    if asset_type == "hdris":
        # HDRI para World
        hdri_files = files.get("hdri", {})
        if resolucion in hdri_files:
            url = hdri_files[resolucion]["url"]
        else:
            # Fallback a la mejor resolución disponible
            resoluciones = ["8k", "4k", "2k", "1k", "512"]
            url = None
            for r in resoluciones:
                if r in hdri_files:
                    url = hdri_files[r]["url"]
                    break
        if url:
            ruta_local = descargar_archivo(url, cache_dir)
            resultado["world"] = ruta_local

    elif asset_type == "textures":
        # Texturas PBR para Principled BSDF
        mapa_texturas = {}
        for mapa in ["diffuse", "normal", "roughness", "metalness", "displacement", "arm", "opacity"]:
            if mapa in files and resolucion in files[mapa]:
                url = files[mapa][resolucion]["url"]
                ruta_local = descargar_archivo(url, cache_dir)
                # Mapear nombres a entradas de Principled
                nombre_principled = {
                    "diffuse": "Base Color",
                    "normal": "Normal",
                    "roughness": "Roughness",
                    "metalness": "Metallic",
                    "displacement": "Displacement",
                    "arm": "Ambient Occlusion",
                    "opacity": "Alpha"
                }.get(mapa, mapa.title())
                mapa_texturas[nombre_principled] = ruta_local
        if mapa_texturas:
            resultado["principled"] = mapa_texturas

    elif asset_type == "models":
        # Modelos 3D
        model_files = files.get("blend", files.get("gltf", files.get("fbx", {})))
        if isinstance(model_files, dict):
            # files/blend puede ser dict con resoluciones o URL directa
            if "url" in model_files:
                url = model_files["url"]
            elif resolucion in model_files:
                url = model_files[resolucion]["url"]
            else:
                # Tomar el primero disponible
                url = next(iter(model_files.values()))["url"] if model_files else None
        else:
            url = model_files if isinstance(model_files, str) else None

        if url:
            ruta_local = descargar_archivo(url, cache_dir)
            resultado["collection"] = ruta_local

    return resultado


def buscar_y_preparar(
    tipo: str,
    categoria: Optional[str] = None,
    resolucion: str = "4k",
    cache_dir: str = CACHE_DIR_DEFECTO
) -> List[Dict[str, Any]]:
    """Busca assets y los prepara para Blender en una sola llamada."""
    assets = obtener_assets(tipo, categoria, cache_dir=cache_dir)
    resultados = []
    for asset in assets:
        asset_id = asset.get("id")
        if not asset_id:
            continue
        info = obtener_info(asset_id, cache_dir=cache_dir)
        # /info no trae las URLs de descarga: /files sí. Se unen antes de preparar.
        if not info.get("files"):
            info["files"] = obtener_archivos(asset_id, cache_dir=cache_dir)
        preparado = preparar_para_blender(info, cache_dir=cache_dir, resolucion=resolucion)
        resultados.append(preparado)
    return resultados


def main() -> int:
    """Punto de entrada CLI."""
    import argparse

    parser = argparse.ArgumentParser(description="Cliente Poly Haven para MetaGenesis")
    parser.add_argument("--tipo", choices=["hdris", "textures", "models"], help="Tipo de asset")
    parser.add_argument("--categoria", help="Categoría (ej: outdoor, indoor, nature)")
    parser.add_argument("--id", help="ID de asset específico")
    parser.add_argument("--resolucion", default="4k", help="Resolución (1k, 2k, 4k, 8k)")
    parser.add_argument("--cache", default=CACHE_DIR_DEFECTO, help="Directorio de caché")
    parser.add_argument("--preparar", action="store_true", help="Preparar rutas para Blender")
    args = parser.parse_args()

    if args.id:
        info = obtener_info(args.id, cache_dir=args.cache)
        if args.preparar:
            resultado = preparar_para_blender(info, cache_dir=args.cache, resolucion=args.resolucion)
            print(json.dumps(resultado, indent=2, ensure_ascii=False))
        else:
            print(json.dumps(info, indent=2, ensure_ascii=False))
    elif args.tipo:
        if args.preparar:
            resultados = buscar_y_preparar(args.tipo, args.categoria, args.resolucion, args.cache)
            print(json.dumps(resultados, indent=2, ensure_ascii=False))
        else:
            assets = obtener_assets(args.tipo, args.categoria, cache_dir=args.cache)
            print(json.dumps(assets, indent=2, ensure_ascii=False))
    else:
        tipos = obtener_tipos(cache_dir=args.cache)
        print(json.dumps(tipos, indent=2, ensure_ascii=False))

    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())