#!/usr/bin/env python3
"""assets_produccion.py · descarga assets reales de Poly Haven (CC0) a la Maggabox.

MAT1201A: Al cerrarse «06 Assets» de un plan, lee el inventario, descarga de la API de
Poly Haven (CC0) los HDRI, texturas y modelos nombrados (1k/2k) a la Maggabox
(con licencias.json), y deja en Drive un índice con miniaturas ligeras.

Corre en un nodo con internet y la Maggabox a mano. Pruebas sin red (inyección de mocks).

Uso:
    python scripts/puente/assets_produccion.py pasar <plan_json> <maggabox_path> <resolucion>
"""
from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List, Optional

USER_AGENT = "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)"


def leer_json(ruta: str, defecto: Any = None) -> Any:
    """Lee JSON de una ruta, devuelve defecto si falla."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return defecto


def escribir_json(ruta: str, datos: Any) -> str:
    """Escribe JSON a una ruta, crea directorios si hace falta."""
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(tmp, ruta)
    return ruta


TIPO_MAP = {
    "hdris": "hdri", "hdri": "hdri",
    "textures": "texturas", "texturas": "texturas",
    "models": "modelos", "modelos": "modelos",
}


def inventario_de(plan: Dict[str, Any], tipo: str) -> List[str]:
    """Extrae la lista de IDs de assets de tipo del entregable '06 Assets'.

    Args:
        plan: Diccionario del plan con 'entregables'.
        tipo: 'hdri', 'texturas' o 'modelos' (clave en español).

    Returns:
        Lista de IDs de assets a descargar.
    """
    clave = TIPO_MAP.get(tipo, tipo)
    entregable_06 = (plan.get("entregables") or {}).get("06") or {}
    inventario = entregable_06.get(clave, [])

    # Normalizar: puede ser lista de strings o lista de dicts con 'id'
    salida = []
    for item in inventario:
        if isinstance(item, str):
            salida.append(item)
        elif isinstance(item, dict) and item.get("id"):
            salida.append(item["id"])
    return salida


def ruta_maggabox(capa_mb: str, proyecto: int, tipo: str, nombre: str) -> str:
    """Ruta en Maggabox: <capa>/<proyecto>/06 Assets/polyhaven/<tipo>/<nombre>.

    Args:
        capa_mb: Ruta base de la capa de Maggabox.
        proyecto: Número del caso.
        tipo: 'hdri', 'texture', o 'model'.
        nombre: ID del asset.

    Returns:
        Ruta completa en la Maggabox.
    """
    return os.path.join(capa_mb, f"#{proyecto:02d}", "06 Assets", "polyhaven", tipo, nombre)


def crear_licencias_json(assets_info: List[Dict[str, Any]], carpeta_destino: str) -> str:
    """Crea licencias.json con metadata de los assets descargados.

    Args:
        assets_info: Lista de diccionarios con info de cada asset.
        carpeta_destino: Carpeta donde crear el archivo.

    Returns:
        Ruta al archivo licencias.json creado.
    """
    licencias = {
        "formato": "licencias_polyhaven",
        "version": 1,
        "creado": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "licencia_fuente": "CC0 (Creative Commons Zero - dominio público)",
        "url_fuente": "https://polyhaven.com",
        "assets": []
    }

    for asset in assets_info:
        entrada = {
            "id": asset.get("id"),
            "nombre": asset.get("name", asset.get("id")),
            "tipo": asset.get("tipo"),
            "licencia": asset.get("licencia", "CC0"),
            "url_origen": asset.get("url_origen"),
            "archivos": asset.get("archivos", {}),
        }
        if asset.get("categoria"):
            entrada["categoria"] = asset["categoria"]
        if asset.get("resolucion"):
            entrada["resolucion"] = asset["resolucion"]
        licencias["assets"].append(entrada)

    ruta = os.path.join(carpeta_destino, "licencias.json")
    return escribir_json(ruta, licencias)


def crear_miniatura_fake(carpeta: str, asset_id: str, tipo: str) -> str:
    """Crea una miniatura placeholder para el índice de Drive.

    En producción, se usaría una miniatura generada o del preview de Poly Haven.
    """
    os.makedirs(carpeta, exist_ok=True)
    # SVG ligero como placeholder
    miniatura = os.path.join(carpeta, f"{asset_id}.svg")
    contenido = f'''<svg xmlns="http://www.w3.org/2000/svg" width="128" height="72">
  <rect width="128" height="72" fill="#0A0F1D"/>
  <text x="64" y="36" font-family="Inter, sans-serif" font-size="12"
        fill="#FFFFFF" text-anchor="middle" dominant-baseline="middle">
    {asset_id[:20]}
  </text>
</svg>'''
    with open(miniatura, "w", encoding="utf-8") as f:
        f.write(contenido)
    return miniatura


def crear_indice(assets_descargados: List[Dict[str, Any]], carpeta_destino: str) -> Dict[str, Any]:
    """Crea un índice JSON con miniaturas para Drive.

    Args:
        assets_descargados: Lista de assets con ruta_local y miniatura.
        carpeta_destino: Carpeta base del índice.

    Returns:
        Diccionario del índice.
    """
    indice = {
        "formato": "indice_assets",
        "version": 1,
        "creado": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "url_fuente": "https://polyhaven.com",
        "assets": []
    }

    for asset in assets_descargados:
        entrada = {
            "id": asset.get("id"),
            "tipo": asset.get("tipo"),
            "ruta": asset.get("ruta_local"),
            "miniatura": asset.get("miniatura"),
        }
        indice["assets"].append(entrada)

    return indice


def pasar_a_maggabox(
    inventario: List[str],
    tipo: str,
    proyecto: int,
    capa_mb: str,
    resolucion: str = "1k",
    polyhaven: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Descarga los assets del inventario a la Maggabox.

    Args:
        inventario: Lista de IDs de assets a descargar.
        tipo: 'hdris', 'textures' o 'models'.
        proyecto: Número del caso.
        capa_mb: Ruta base de la Maggabox.
        resolucion: Resolución deseada ('1k', '2k', '4k').
        polyhaven: Diccionario con funciones mock (para pruebas sin red).

    Returns:
        Diccionario con 'exitosos', 'fallidos', 'licencias_path', 'indice_path'.
    """
    if polyhaven is None:
        import polyhaven as PH
        polyhaven = {
            "obtener_info": PH.obtener_info,
            "obtener_archivos": PH.obtener_archivos,
            "descargar_archivo": PH.descargar_archivo,
        }

    exitosos = []
    fallidos = []
    assets_info = []
    assets_descargados = []

    for asset_id in inventario:
        try:
            # Obtener info del asset
            info = polyhaven["obtener_info"](asset_id)
            archivos = polyhaven["obtener_archivos"](asset_id)

            # Determinar resolución a usar
            tipo_archivo = "hdri" if info.get("type") == "hdris" else info.get("type", "files")
            res_disponible = None

            if tipo_archivo in archivos:
                for r in ["4k", "2k", "1k", "512"]:
                    if r in archivos[tipo_archivo]:
                        res_disponible = r
                        res_usar = r
                        break

            if not res_disponible:
                raise ValueError(f"No se encontró resolución disponible para {asset_id}")

            # Descargar archivo
            url_descarga = archivos[tipo_archivo][res_disponible]["url"]
            ruta_local = polyhaven["descargar_archivo"](url_descarga)

            # Ruta destino en Maggabox
            tipo_normalizado = {
                "hdris": "hdri",
                "textures": "texture",
                "models": "model"
            }.get(info.get("type"), tipo)

            ruta_mgb = ruta_maggabox(capa_mb, proyecto, tipo_normalizado, asset_id)

            # Mover/copiar a la ruta de Maggabox
            os.makedirs(os.path.dirname(ruta_mgb), exist_ok=True)
            if ruta_local != ruta_mgb:
                import shutil
                shutil.copy2(ruta_local, ruta_mgb)
                ruta_final = ruta_mgb
            else:
                ruta_final = ruta_local

            # Crear miniatura placeholder
            miniatura_dir = os.path.join(capa_mb, "miniaturas")
            miniatura = crear_miniatura_fake(miniatura_dir, asset_id, tipo_normalizado)

            # Recopilar info
            archivos_descargados = {}
            for subtipo, res_dict in archivos.items():
                if isinstance(res_dict, dict):
                    archivos_descargados[subtipo] = {k: v.get("url") if isinstance(v, dict) else v for k, v in res_dict.items() if isinstance(v, (dict, str))}

            asset_info = {
                "id": asset_id,
                "name": info.get("name", asset_id),
                "tipo": tipo_normalizado,
                "licencia": "CC0",
                "url_origen": f"https://polyhaven.com/a/{asset_id}",
                "archivos": archivos_descargados,
                "categoria": info.get("categories", [""])[0] if info.get("categories") else "",
                "resolucion": res_disponible,
            }
            assets_info.append(asset_info)

            asset_descargado = {
                "id": asset_id,
                "tipo": tipo_normalizado,
                "ruta_local": ruta_final,
                "miniatura": miniatura,
            }
            assets_descargados.append(asset_descargado)
            exitosos.append(asset_id)

        except Exception as e:
            fallidos.append({"id": asset_id, "error": str(e)})

    # Crear licencias.json e índice
    carpeta_destino = os.path.join(capa_mb, f"#{proyecto:02d}", "06 Assets", "polyhaven")

    try:
        licencias_path = crear_licencias_json(assets_info, carpeta_destino)
    except Exception:
        licencias_path = ""

    try:
        indice = crear_indice(assets_descargados, carpeta_destino)
        indice_path = escribir_json(
            os.path.join(carpeta_destino, "indice.json"),
            indice
        )
    except Exception:
        indice_path = ""

    return {
        "proyecto": proyecto,
        "tipo": tipo,
        "exitosos": exitosos,
        "fallidos": fallidos,
        "licencias_path": licencias_path,
        "indice_path": indice_path,
        "total": len(inventario),
    }


def main(argv: Optional[List[str]] = None) -> int:
    """CLI para uso directo."""
    import sys
    argv = argv or sys.argv[1:]

    if not argv or argv[0] in ("--help", "-h"):
        print(__doc__)
        return 1

    if argv[0] == "pasar":
        if len(argv) < 4:
            print("Uso: assets_produccion.py pasar <plan.json> <maggabox_path> <resolucion>")
            return 1

        plan_path = argv[1]
        capa_mb = argv[2]
        resolucion = argv[3] if len(argv) > 3 else "1k"

        plan = leer_json(plan_path)
        if not plan:
            print(f"Error: no se pudo leer {plan_path}")
            return 1

        for tipo in ["hdri", "texturas", "modelos"]:
            inventario = inventario_de(plan, tipo)
            if inventario:
                proyecto = plan.get("casos", [1])[0]
                resultados = pasar_a_maggabox(
                    inventario=inventario,
                    tipo=tipo,
                    proyecto=proyecto,
                    capa_mb=capa_mb,
                    resolucion=resolucion
                )
                print(json.dumps(resultados, ensure_ascii=False, indent=2))

    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())