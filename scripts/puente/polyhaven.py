#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cliente de Poly Haven (https://api.polyhaven.com) para MetaGenesis.
Busca y descarga HDRI, texturas y modelos CC0 con caché en Maggabox.
Devuelve rutas listas para Blender (HDRI → World; texturas → nodos Principled)."""
from __future__ import annotations

import hashlib
import os
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin

import requests

HOME = os.path.expanduser("~")
CACHE_DIR_DEFAULT = os.path.join(HOME, "StarSeed-almacen", "pesados", "polyhaven")
API_BASE = "https://api.polyhaven.com"
USER_AGENT = "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)"
RATE_LIMIT_SEGUNDOS = 1.0  # Ritmo moderado: 1 req/seg


class PolyHavenClient:
    """Cliente para API de Poly Haven con caché y rate limiting."""
    
    def __init__(self, cache_dir: Optional[str] = None, rate_limit: float = RATE_LIMIT_SEGUNDOS):
        self.cache_dir = Path(cache_dir or CACHE_DIR_DEFAULT)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.rate_limit = rate_limit
        self._ultima_peticion = 0.0
        
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT})
        self._timeout = 30
    
    def _esperar_rate_limit(self) -> None:
        """Respeta el rate limiting."""
        ahora = time.time()
        espera = self.rate_limit - (ahora - self._ultima_peticion)
        if espera > 0:
            time.sleep(espera)
        self._ultima_peticion = time.time()
    
    def _get(self, endpoint: str, params: Optional[Dict] = None) -> Dict[str, Any]:
        """GET con rate limiting y manejo de errores."""
        self._esperar_rate_limit()
        url = urljoin(API_BASE + "/", endpoint.lstrip("/"))
        resp = self.session.get(url, params=params, timeout=self._timeout)
        resp.raise_for_status()
        return resp.json()
    
    def obtener_tipos(self) -> Dict[str, Any]:
        """Obtiene tipos de assets disponibles: hdris, textures, models."""
        return self._get("types")
    
    def listar_assets(
        self,
        tipo: Optional[str] = None,
        categoria: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Lista assets con filtros opcionales.
        
        Args:
            tipo: "hdris", "textures", "models"
            categoria: categoría según el tipo (ej. "outdoor", "indoor", "nature", etc.)
        """
        params = {}
        if tipo:
            params["t"] = tipo
        if categoria:
            params["c"] = categoria
        datos = self._get("assets", params)
        return [{"id": k, **v} for k, v in datos.items()]
    
    def obtener_info(self, asset_id: str) -> Dict[str, Any]:
        """Obtiene información detallada de un asset."""
        return self._get(f"info/{asset_id}")
    
    def obtener_archivos(self, asset_id: str) -> Dict[str, Any]:
        """Obtiene URLs de descarga para todos los formatos/resoluciones."""
        return self._get(f"files/{asset_id}")


def _hash_url(url: str) -> str:
    """Genera hash corto de URL para nombres de archivo únicos."""
    return hashlib.sha256(url.encode()).hexdigest()[:12]


def _ruta_cache(cache_dir: Path, asset_id: str, tipo_archivo: str, resolucion: str, extension: str, url: str = "") -> Path:
    """Construye ruta de caché: cache_dir/tipo/asset_id/resolucion/hash.ext
    
    El hash se basa en la URL para garantizar unicidad por archivo real.
    """
    hash_src = url if url else f"{tipo_archivo}{resolucion}{extension}"
    return cache_dir / tipo_archivo / asset_id / resolucion / f"{asset_id}_{_hash_url(hash_src)}.{extension}"


def descargar_asset(
    client: PolyHavenClient,
    asset_id: str,
    tipo_principal: str,
    resolucion: str = "1k",
    formato: str = "hdr",
    archivos: Optional[Dict[str, Any]] = None
) -> str:
    """Descarga un asset y guarda en caché. Devuelve ruta local.
    
    Args:
        client: PolyHavenClient instanciado
        asset_id: ID del asset en Poly Haven
        tipo_principal: "hdri", "texture", "model" (para caché) - la clave real en API varía
        resolucion: "1k", "2k", "4k", "8k"
        formato: "hdr", "exr", "png", "jpg", "blend", "glb", "gltf"
        archivos: dict de archivos pre-obtenido (evita llamada extra a API)
    """
    # Obtener URLs de archivos si no se pasó
    if archivos is None:
        archivos = client.obtener_archivos(asset_id)
    
    # Navegar estructura: archivos[tipo_principal][resolucion][formato]["url"]
    try:
        url_info = archivos[tipo_principal][resolucion][formato]
        url = url_info["url"]
    except KeyError:
        raise ValueError(f"No se encontró {tipo_principal}/{resolucion}/{formato} para {asset_id}")
    
    # Ruta de caché (usar URL para hash único)
    cache_path = _ruta_cache(client.cache_dir, asset_id, tipo_principal, resolucion, formato, url)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    
    # Si ya existe en caché, devolverlo
    if cache_path.exists() and cache_path.stat().st_size > 0:
        return str(cache_path)
    
    # Descargar
    client._esperar_rate_limit()
    resp = client.session.get(url, stream=True, timeout=client._timeout)
    resp.raise_for_status()
    
    # Escribir atómicamente
    tmp = cache_path.with_suffix(cache_path.suffix + ".tmp")
    with open(tmp, "wb") as f:
        for chunk in resp.iter_content(chunk_size=8192):
            f.write(chunk)
    shutil.move(str(tmp), str(cache_path))
    
    return str(cache_path)


def obtener_rutas_para_blender(
    client: PolyHavenClient,
    asset_id: str,
    tipo: str,
    resolucion: str = "1k"
) -> Dict[str, str]:
    """Obtiene rutas locales listas para usar en Blender.
    
    Returns dict con:
    - Para HDRI: {"world": ruta_hdr, "licencia": "CC0", "url_origen": "..."}
    - Para texturas: {"diffuse": ruta, "roughness": ruta, "normal": ruta, ..., "licencia": "CC0", "url_origen": "..."}
    - Para modelos: {"blend": ruta, "glb": ruta, "licencia": "CC0", "url_origen": "..."}
    
    Siempre incluye licencia CC0 y URL de origen para atribución.
    """
    info = client.obtener_info(asset_id)
    archivos = client.obtener_archivos(asset_id)
    asset_tipo = info.get("type", tipo)
    
    base_result = {
        "licencia": "CC0",
        "url_origen": f"https://polyhaven.com/a/{asset_id}",
        "asset_id": asset_id,
        "tipo": asset_tipo
    }
    
    if asset_tipo == "hdris":
        # HDRI para World environment
        formatos_preferidos = ["hdr", "exr"]
        for fmt in formatos_preferidos:
            try:
                ruta = descargar_asset(client, asset_id, "hdri", resolucion, fmt, archivos=archivos)
                return {**base_result, "world": ruta, "formato": fmt}
            except ValueError:
                continue
        raise ValueError(f"No hay HDRI descargable para {asset_id} en resolución {resolucion}")
    
    elif asset_tipo == "textures":
        # Texturas para nodos Principled BSDF
        # La API devuelve mapas directamente: files = {"diffuse": {...}, "roughness": {...}, "normal": {...}}
        mapas = {
            "diffuse": "diffuse",
            "color": "diffuse",
            "albedo": "diffuse",
            "roughness": "roughness",
            "rough": "roughness",
            "normal": "normal",
            "nor_gl": "normal",
            "nor_dx": "normal",
            "displacement": "displacement",
            "disp": "displacement",
            "arm": "arm",
            "occlusion": "occlusion",
            "ao": "occlusion",
            "metallic": "metallic",
            "metalness": "metallic",
            "specular": "specular",
            "opacity": "opacity",
        }
        
        resultado = dict(base_result)
        formatos_img = ["png", "jpg", "exr"]
        
        for clave_api, clave_blender in mapas.items():
            if clave_api not in archivos:
                continue
            for fmt in formatos_img:
                try:
                    # Para texturas, la clave principal en la API es el mapa (diffuse, roughness, etc.)
                    ruta = descargar_asset(client, asset_id, clave_api, resolucion, fmt, archivos=archivos)
                    resultado[clave_blender] = ruta
                    break
                except ValueError:
                    continue
        
        return resultado
    
    elif asset_tipo == "models":
        # Modelos: la API devuelve formats directamente: files = {"blend": {...}, "gltf": {...}, "fbx": {...}}
        resultado = dict(base_result)
        for fmt in ["blend", "glb", "gltf", "fbx", "obj"]:
            # La clave en la API para modelos es el formato mismo (blend, gltf, fbx)
            # glb viene bajo gltf
            api_key = "gltf" if fmt == "glb" else fmt
            if api_key not in archivos:
                continue
            try:
                ruta = descargar_asset(client, asset_id, api_key, resolucion, fmt, archivos=archivos)
                resultado[fmt] = ruta
            except ValueError:
                continue
        return resultado
    
    else:
        raise ValueError(f"Tipo de asset desconocido: {asset_tipo}")


def buscar_y_preparar(
    client: PolyHavenClient,
    query: str,
    tipo: Optional[str] = None,
    resolucion: str = "1k"
) -> List[Dict[str, Any]]:
    """Busca assets por nombre y prepara rutas para Blender."""
    assets = client.listar_assets(tipo=tipo)
    # Filtrado simple por nombre (la API no tiene search endpoint)
    query_lower = query.lower()
    coincidentes = [a for a in assets if query_lower in a.get("name", "").lower()]
    
    resultados = []
    for asset in coincidentes[:10]:  # Limitar a 10
        try:
            rutas = obtener_rutas_para_blender(client, asset["id"], asset.get("type", tipo or ""), resolucion)
            resultados.append({**asset, **rutas})
        except Exception:
            continue
    return resultados


def main() -> int:
    """CLI para Poly Haven."""
    import argparse
    import json as json_mod
    
    parser = argparse.ArgumentParser(description="Cliente Poly Haven para StarSeed OS")
    sub = parser.add_subparsers(dest="comando", required=True)
    
    # listar
    p_list = sub.add_parser("listar", help="Listar assets")
    p_list.add_argument("--tipo", choices=["hdris", "textures", "models"])
    p_list.add_argument("--categoria")
    
    # info
    p_info = sub.add_parser("info", help="Info de un asset")
    p_info.add_argument("asset_id")
    
    # descargar
    p_dl = sub.add_parser("descargar", help="Descargar y preparar para Blender")
    p_dl.add_argument("asset_id")
    p_dl.add_argument("--tipo", choices=["hdri", "texture", "model"], required=True)
    p_dl.add_argument("--resolucion", default="1k")
    
    # buscar
    p_search = sub.add_parser("buscar", help="Buscar y preparar")
    p_search.add_argument("query")
    p_search.add_argument("--tipo", choices=["hdris", "textures", "models"])
    p_search.add_argument("--resolucion", default="1k")
    
    args = parser.parse_args()
    
    client = PolyHavenClient()
    
    try:
        if args.comando == "listar":
            assets = client.listar_assets(tipo=args.tipo, categoria=args.categoria)
            print(json_mod.dumps(assets, ensure_ascii=False, indent=2))
        
        elif args.comando == "info":
            info = client.obtener_info(args.asset_id)
            print(json_mod.dumps(info, ensure_ascii=False, indent=2))
        
        elif args.comando == "descargar":
            rutas = obtener_rutas_para_blender(client, args.asset_id, args.tipo, args.resolucion)
            print(json_mod.dumps(rutas, ensure_ascii=False, indent=2))
        
        elif args.comando == "buscar":
            resultados = buscar_y_preparar(client, args.query, args.tipo, args.resolucion)
            print(json_mod.dumps(resultados, ensure_ascii=False, indent=2))
        
        return 0
    except Exception as e:
        print(f"❌ Error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())