#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cliente para Poly Haven API (https://api.polyhaven.com).
User-Agent identificable, ritmo moderado, caché en Maggabox.
Devuelve rutas listas para Blender (HDRI → World; texturas → Principled)."""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin

import requests

API_BASE = "https://api.polyhaven.com/"
USER_AGENT = "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)"
CACHE_DIR_DEFECTO = Path.home() / "StarSeed-almacen" / "pesados" / "polyhaven"


class PolyHavenClient:
    """Cliente para la API de Poly Haven con caché local y rate limiting."""

    def __init__(
        self,
        cache_dir: Optional[str] = None,
        delay_entre_peticiones: float = 0.5,
        timeout: int = 30,
    ):
        self.cache_dir = Path(cache_dir) if cache_dir else CACHE_DIR_DEFECTO
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.delay_entre_peticiones = delay_entre_peticiones
        self.timeout = timeout
        self._ultima_peticion = 0.0

        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT})

    def _esperar_si_necesario(self) -> None:
        """Respeta el ritmo moderado entre peticiones."""
        ahora = time.time()
        transcurrido = ahora - self._ultima_peticion
        if transcurrido < self.delay_entre_peticiones:
            time.sleep(self.delay_entre_peticiones - transcurrido)
        self._ultima_peticion = time.time()

    def _get(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """GET con rate limiting y manejo de errores."""
        self._esperar_si_necesario()
        url = urljoin(API_BASE, endpoint.lstrip("/"))
        resp = self.session.get(url, params=params, timeout=self.timeout)
        resp.raise_for_status()
        return resp.json()

    def obtener_tipos(self) -> Dict[str, Any]:
        """GET /types — lista de tipos de assets disponibles."""
        return self._get("types")

    def buscar_assets(
        self,
        tipo: str = "hdris",
        categoria: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """GET /assets?t=<tipo>&c=<categoria> — assets filtrados."""
        params: Dict[str, Any] = {"t": tipo}
        if categoria:
            params["c"] = categoria
        data = self._get("assets", params)
        return [{"id": k, **v} for k, v in data.items()]

    def obtener_info(self, asset_id: str) -> Dict[str, Any]:
        """GET /info/<id> — metadatos completos del asset."""
        return self._get(f"info/{asset_id}")

    def obtener_archivos(self, asset_id: str) -> Dict[str, Any]:
        """GET /files/<id> — URLs de descarga por resolución y formato."""
        return self._get(f"files/{asset_id}")

    def _ruta_cache(self, nombre_archivo: str) -> Path:
        return self.cache_dir / nombre_archivo

    def descargar_archivo(self, url: str, nombre_archivo: str) -> str:
        """Descarga un archivo y lo guarda en caché; si existe, usa caché."""
        ruta = self._ruta_cache(nombre_archivo)
        if ruta.exists():
            return str(ruta)

        self._esperar_si_necesario()
        resp = self.session.get(url, timeout=self.timeout, stream=True)
        resp.raise_for_status()

        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "wb") as f:
            for chunk in resp.iter_content(chunk_size=8192):
                f.write(chunk)
        return str(ruta)

    def preparar_para_blender(
        self,
        asset_id: str,
        resolucion: str = "1k",
        formato_hdri: str = "exr",
        formato_textura: str = "jpg",
    ) -> Dict[str, Any]:
        """Obtiene asset y descarga archivos listos para Blender.
        
        HDRI → ruta para World node (Environment Texture)
        Texturas → dict de mapas para Principled BSDF
        """
        info = self.obtener_info(asset_id)
        archivos = self.obtener_archivos(asset_id)
        tipo = info.get("type", "")

        if tipo == "hdris":
            return self._preparar_hdri(asset_id, info, archivos, resolucion, formato_hdri)
        elif tipo == "textures":
            return self._preparar_texturas(asset_id, info, archivos, resolucion, formato_textura)
        elif tipo == "models":
            return self._preparar_modelo(asset_id, info, archivos, resolucion)
        else:
            raise ValueError(f"Tipo de asset no soportado: {tipo}")

    def _preparar_hdri(
        self,
        asset_id: str,
        info: Dict[str, Any],
        archivos: Dict[str, Any],
        resolucion: str,
        formato: str,
    ) -> Dict[str, Any]:
        hdri_files = archivos.get("hdri", {}).get(resolucion, {})
        url = hdri_files.get(formato, {}).get("url")
        if not url:
            raise ValueError(f"No hay {formato} en resolución {resolucion} para {asset_id}")

        nombre = f"{asset_id}_{resolucion}.{formato}"
        ruta = self.descargar_archivo(url, nombre)

        return {
            "tipo": "hdri",
            "asset_id": asset_id,
            "nombre": info.get("name", asset_id),
            "ruta_archivo": ruta,
            "resolucion": resolucion,
            "formato": formato,
            "uso_blender": "World node (Environment Texture)",
            "licencia": "CC0",
            "url_fuente": f"https://polyhaven.com/a/{asset_id}",
        }

    def _preparar_texturas(
        self,
        asset_id: str,
        info: Dict[str, Any],
        archivos: Dict[str, Any],
        resolucion: str,
        formato: str,
    ) -> Dict[str, Any]:
        tex_files = archivos.get("textures", {}).get(resolucion, {})
        mapas: Dict[str, str] = {}

        # Mapeo de mapas Poly Haven → Principled BSDF
        mapa_correspondencia = {
            "diffuse": "Base Color",
            "color": "Base Color",
            "albedo": "Base Color",
            "roughness": "Roughness",
            "normal": "Normal",
            "nor_gl": "Normal (OpenGL)",
            "nor_dx": "Normal (DirectX)",
            "displacement": "Displacement",
            "disp": "Displacement",
            "arm": "ARM (AO, Roughness, Metallic)",
            "metallic": "Metallic",
            "ao": "Ambient Occlusion",
        }

        for key, url_info in tex_files.items():
            if key in mapa_correspondencia:
                url = url_info.get(formato, {}).get("url")
                if url:
                    nombre = f"{asset_id}_{resolucion}_{key}.{formato}"
                    ruta = self.descargar_archivo(url, nombre)
                    mapas[key] = ruta

        return {
            "tipo": "textures",
            "asset_id": asset_id,
            "nombre": info.get("name", asset_id),
            "mapas": mapas,
            "correspondencia_principled": {k: mapa_correspondencia[k] for k in mapas.keys()},
            "resolucion": resolucion,
            "formato": formato,
            "uso_blender": "Principled BSDF (Base Color, Roughness, Normal, etc.)",
            "licencia": "CC0",
            "url_fuente": f"https://polyhaven.com/a/{asset_id}",
        }

    def _preparar_modelo(
        self,
        asset_id: str,
        info: Dict[str, Any],
        archivos: Dict[str, Any],
        resolucion: str,
    ) -> Dict[str, Any]:
        model_files = archivos.get("models", {}).get(resolucion, {})
        # Preferir glTF/GLB
        for fmt in ("gltf", "glb", "fbx", "obj", "blend"):
            url = model_files.get(fmt, {}).get("url")
            if url:
                nombre = f"{asset_id}_{resolucion}.{fmt}"
                ruta = self.descargar_archivo(url, nombre)
                return {
                    "tipo": "models",
                    "asset_id": asset_id,
                    "nombre": info.get("name", asset_id),
                    "ruta_archivo": ruta,
                    "formato": fmt,
                    "resolucion": resolucion,
                    "uso_blender": f"Import {fmt.upper()}",
                    "licencia": "CC0",
                    "url_fuente": f"https://polyhaven.com/a/{asset_id}",
                }
        raise ValueError(f"No hay formato compatible en {resolucion} para {asset_id}")


def buscar_assets_para_escena(
    cliente: PolyHavenClient,
    tipo: str,
    categoria: Optional[str] = None,
    limite: int = 10,
) -> List[Dict[str, Any]]:
    """Busca assets y devuelve lista simplificada para selección en UI."""
    assets = cliente.buscar_assets(tipo=tipo, categoria=categoria)
    return [
        {
            "id": a["id"],
            "nombre": a.get("name", a["id"]),
            "categorias": a.get("categories", []),
            "tipo": tipo,
        }
        for a in assets[:limite]
    ]


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Cliente Poly Haven para StarSeed OS")
    parser.add_argument("--buscar", nargs=2, metavar=("TIPO", "CATEGORIA"), help="Buscar assets")
    parser.add_argument("--info", help="Info de un asset")
    parser.add_argument("--preparar", nargs=2, metavar=("ASSET_ID", "RESOLUCION"), help="Preparar para Blender")
    parser.add_argument("--cache-dir", help="Directorio de caché")
    args = parser.parse_args()

    client = PolyHavenClient(cache_dir=args.cache_dir)

    if args.buscar:
        resultados = buscar_assets_para_escena(client, args.buscar[0], args.buscar[1])
        print(json.dumps(resultados, ensure_ascii=False, indent=1))
    elif args.info:
        print(json.dumps(client.obtener_info(args.info), ensure_ascii=False, indent=1))
    elif args.preparar:
        print(json.dumps(client.preparar_para_blender(args.preparar[0], args.preparar[1]), ensure_ascii=False, indent=1))
    else:
        print(json.dumps(client.obtener_tipos(), ensure_ascii=False, indent=1))