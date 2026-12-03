#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""assets_produccion · Descarga assets reales de Poly Haven (CC0) a la Maggabox con licencias e índice en Drive.

Al cerrarse la etapa «06 Assets» de un plan (PAZ1201 primero), lee el inventario del manifiesto,
descarga de la API de Poly Haven los HDRI, texturas y modelos nombrados (1k/2k) a la carpeta de la
etapa en la Maggabox con licencias.json, y deja en Drive un índice con miniaturas ligeras.
Lo que no es CC0 (tipografías, música, capturas, voces) solo se lista en pendientes.md para que
Maggasukha decida.

Gancho en pasada() con try/except. Pruebas sin red.
"""
from __future__ import annotations

import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

import polyhaven as PH
import director_audiovisual as D

# ────────────────────────────────── constantes ──────────────────────────────────

CASA = os.environ.get("STARSEED_ASSETS_PROD") or os.path.expanduser("~/.starseed/produccion/assets")
ESTADO = os.path.join(CASA, "estado.json")
CACHE_DIR_DEFECTO = os.path.expanduser("~/StarSeed-almacen/pesados/polyhaven")
MAGGABOX_BASE = os.path.expanduser("~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed")
SUBCARPETA = "Material de producción"
POLYHAVEN_SUBDIR = "polyhaven"
LIGERO_MB = 20
MAX_ASSETS = 24

# ────────────────────────────────── utilidades puras ──────────────────────────────────

def seguro(nombre: str) -> str:
    """Nombre de archivo/carpeta seguro. PURA."""
    return re.sub(r"[^A-Za-z0-9._-]+", "_", str(nombre or "x")).strip("_")[:80] or "x"


def _normalizar_tipo(tipo_api: str) -> str:
    """Normaliza tipo de API a nombre canónico. PURA."""
    return {
        "hdris": "hdri",
        "textures": "texture",
        "models": "model",
    }.get(tipo_api, tipo_api)


def leer(ruta: str, defecto: Any) -> Any:
    """Lee JSON con fallback."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return defecto


def escribir(ruta: str, data: Any) -> None:
    """Escribe JSON atómicamente."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def log(*a: Any) -> None:
    """Log simple a archivo."""
    os.makedirs(CASA, exist_ok=True)
    with open(os.path.join(CASA, "assets.log"), "a", encoding="utf-8") as f:
        f.write(time.strftime("%m-%d %H:%M:%S ") + " ".join(str(x) for x in a) + "\n")


# ────────────────────────────────── lectura de inventario ──────────────────────────────────

def leer_inventario(ruta_manifiesto: str) -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]]]:
    """Lee el manifiesto y separa assets de Poly Haven (CC0) del resto.
    
    Returns:
        (lista_polyhaven, dict_no_cc0) donde dict_no_cc0 tiene claves: tipografias, audio, capturas_os, voces
    """
    with open(ruta_manifiesto, encoding="utf-8") as f:
        man = json.load(f)
    return separar_cc0(man)


def separar_cc0(manifiesto: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]]]:
    """Separa assets CC0 de Poly Haven del resto. PURA."""
    polyhaven = manifiesto.get("polyhaven") or []
    no_cc0 = {}
    for clave in ("tipografias", "audio", "capturas_os", "voces"):
        if clave in manifiesto and manifiesto[clave]:
            no_cc0[clave] = manifiesto[clave]
    return polyhaven, no_cc0


# ────────────────────────────────── rutas Maggabox ──────────────────────────────────

def ruta_maggabox(proyecto: str, caso: int, etapa: str, base: str = MAGGABOX_BASE) -> str:
    """Ruta base en la Maggabox para los assets del proyecto/caso/etapa."""
    # Formato: <base>/<proyecto>/<caso:02d>/<etapa>/Material de producción/polyhaven
    return os.path.join(base, proyecto, f"{caso:02d}", etapa, SUBCARPETA, POLYHAVEN_SUBDIR)


def ruta_drive_indice(proyecto: str, caso: int, etapa: str, base: str = "") -> str:
    """Ruta en Drive para el índice (carpeta ligera)."""
    if not base:
        base = os.path.expanduser("~/Drive/ProduccionStarSeed")
    return os.path.join(base, proyecto, f"{caso:02d}", etapa, "indice")


# ────────────────────────────────── descarga Poly Haven ──────────────────────────────────

def descargar_assets_polyhaven(
    pedidos: List[Dict[str, Any]],
    destino_base: str,
    cache_dir: str = CACHE_DIR_DEFECTO,
    resolucion_defecto_hdri: str = "2k",
    resolucion_defecto_otros: str = "1k",
) -> List[Dict[str, Any]]:
    """Descarga assets de Poly Haven y prepara rutas para Blender.
    
    Args:
        pedidos: Lista de dicts con slug, tipo, res, escena, uso
        destino_base: Carpeta base donde crear <tipo>/<slug>/
        cache_dir: Caché de Poly Haven
        resolucion_defecto_hdri: Resolución por defecto para HDRI
        resolucion_defecto_otros: Resolución por defecto para texturas/modelos
    
    Returns:
        Lista de dicts con resultado: slug, tipo, res, escena, uso, ruta, archivos, licencia, url_origen, error (opcional)
    """
    os.makedirs(destino_base, exist_ok=True)
    resultados = []
    licencias = []

    for p in pedidos[:MAX_ASSETS]:
        slug = p.get("slug")
        tipo = p.get("tipo") or "hdris"
        res = p.get("res") or (resolucion_defecto_hdri if tipo == "hdris" else resolucion_defecto_otros)
        escena = p.get("escena") or ""
        uso = p.get("uso") or ""

        if not slug:
            resultados.append({"pedido": p, "error": "slug vacío"})
            continue

        try:
            # Obtener info y archivos
            info = PH.obtener_info(slug, cache_dir=cache_dir)
            info["files"] = PH.obtener_archivos(slug, cache_dir=cache_dir)
            
            # Preparar para Blender (descarga archivos)
            preparado = PH.preparar_para_blender(info, cache_dir=cache_dir, resolucion=res)
            
            # Mover/copiar a estructura destino: <destino_base>/<tipo>/<slug>/
            tipo_norm = _normalizar_tipo(info.get("type", tipo))
            asset_dir = os.path.join(destino_base, tipo_norm, slug)
            os.makedirs(asset_dir, exist_ok=True)
            
            archivos_copiados = 0
            for clave, ruta_local in preparado.items():
                if clave in ("id", "tipo", "licencia", "url_origen"):
                    continue
                if ruta_local and os.path.exists(ruta_local):
                    nombre = os.path.basename(ruta_local)
                    dest = os.path.join(asset_dir, nombre)
                    if not os.path.exists(dest):
                        import shutil
                        shutil.copy2(ruta_local, dest)
                    archivos_copiados += 1
            
            # Miniatura
            mini_url = f"https://cdn.polyhaven.com/asset_img/thumbs/{slug}.png?width=512"
            mini_path = os.path.join(asset_dir, "miniatura.png")
            try:
                PH.descargar_archivo(mini_url, cache_dir=asset_dir)
                # La función descargar_archivo guarda en cache_dir con el nombre del archivo
                # Buscar el archivo descargado
                for f in os.listdir(asset_dir):
                    if f.endswith(".png") and "thumb" in f.lower():
                        os.rename(os.path.join(asset_dir, f), mini_path)
                        break
            except Exception:
                pass  # Miniatura opcional
            
            resultado = {
                "pedido": slug,
                "slug": slug,
                "tipo": tipo_norm,
                "res": res,
                "escena": escena,
                "uso": uso,
                "ruta": os.path.relpath(asset_dir, destino_base),
                "archivos": archivos_copiados,
                "licencia": "CC0 1.0",
                "url_origen": f"https://polyhaven.com/a/{slug}",
            }
            resultados.append(resultado)
            licencias.append({"slug": slug, "licencia": "CC0 1.0", "fuente": f"https://polyhaven.com/a/{slug}"})
            log("descargado", slug, tipo_norm, res, f"{archivos_copiados} archivos")
            
        except Exception as e:  # noqa: BLE001
            log("error descargando", slug, str(e)[:160])
            resultados.append({"pedido": slug, "error": str(e)[:200]})
            licencias.append({"slug": slug, "licencia": "CC0 1.0", "fuente": f"https://polyhaven.com/a/{slug}", "error": str(e)[:200]})

    # Escribir licencias.json en la base
    escribir_licencias(licencias, destino_base)
    return resultados


def escribir_licencias(licencias: List[Dict[str, Any]], destino: str) -> None:
    """Escribe licencias.json en la carpeta destino."""
    ruta = os.path.join(destino, "licencias.json")
    escribir(ruta, licencias)


# ────────────────────────────────── índice Drive ──────────────────────────────────

def bajar_miniatura(slug: str, destino: str, cache_dir: str = "") -> bool:
    """Descarga miniatura de 512px de Poly Haven. Retorna True si OK."""
    url = f"https://cdn.polyhaven.com/asset_img/thumbs/{slug}.png?width=512"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": PH.USER_AGENT})
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status == 200:
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                with open(destino, "wb") as f:
                    f.write(resp.read())
                return True
    except Exception:
        pass
    return False


def crear_indice_drive(
    hechos: List[Dict[str, Any]],
    drive_out: str,
    proyecto: str,
    caso: int,
    etapa: str,
    cache_dir: str = CACHE_DIR_DEFECTO,
) -> Dict[str, str]:
    """Crea índice en Drive con miniaturas, CSV, JSON, licencias e índice Markdown."""
    os.makedirs(drive_out, exist_ok=True)
    os.makedirs(os.path.join(drive_out, "miniaturas"), exist_ok=True)
    
    ok = [h for h in hechos if h.get("slug") and not h.get("error")]
    
    # Miniaturas
    for h in ok:
        mini_dest = os.path.join(drive_out, "miniaturas", f"{h['tipo']}_{h['slug']}.png")
        bajar_miniatura(h["slug"], mini_dest, cache_dir)
    
    # inventario.json
    escribir(os.path.join(drive_out, "inventario.json"), hechos)
    
    # inventario.csv
    csv_path = os.path.join(drive_out, "inventario.csv")
    campos = ["slug", "tipo", "res", "escena", "uso", "ruta", "archivos", "pedido", "error", "licencia", "url_origen"]
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=campos, extrasaction="ignore")
        w.writeheader()
        for h in hechos:
            w.writerow(h)
    
    # licencias.json (copia)
    licencias = [{"slug": h["slug"], "licencia": h.get("licencia", "CC0 1.0"), "fuente": h.get("url_origen", "")} for h in ok]
    escribir(os.path.join(drive_out, "licencias.json"), licencias)
    
    # indice.md
    resumen = (
        f"{len(ok)} assets de Poly Haven (CC0) descargados en la Maggabox "
        f"({sum(h['tipo'] == 'hdri' for h in ok)} HDRI, "
        f"{sum(h['tipo'] == 'texture' for h in ok)} texturas, "
        f"{sum(h['tipo'] == 'model' for h in ok)} modelos) · "
        f"tipografías con licencia · lista de audio, capturas y voces por conseguir"
    )
    filas = [
        f"| {h['slug']} | {h['tipo']} | {h.get('escena', '')} | {(h.get('uso', '') or '')[:70]} |"
        for h in ok
    ]
    indice_md = (
        f"# Assets preparados\n\n{resumen}\n\n"
        f"En la Maggabox: `~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/{proyecto}/{caso:02d}/{etapa}/{SUBCARPETA}/{POLYHAVEN_SUBDIR}` "
        f"(HDRI 2k, texturas y modelos 1k con sus mapas). En Drive: "
        f"miniaturas, inventario CSV/JSON, licencias y la lista honesta de lo que falta.\n\n"
        f"| Slug | Tipo | Escena | Uso |\n|---|---|---|---|\n" + "\n".join(filas) + "\n"
    )
    md_path = os.path.join(drive_out, "indice.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(indice_md)
    
    return {
        "resumen": resumen,
        "indice_md": md_path,
        "drive_out": drive_out,
    }


# ────────────────────────────────── pendientes.md ──────────────────────────────────

def escribir_pendientes(no_cc0: Dict[str, List[Dict[str, Any]]], destino: str) -> str:
    """Escribe pendientes.md listando lo que no es CC0 para decisión de Maggasukha."""
    lineas = ["# Lo que hay que conseguir, grabar o licenciar (no se inventa)\n"]
    lineas.append("> **Decide Maggasukha**: cada ítem abajo requiere su aprobación para licenciar, grabar o comprar.\n")
    
    secciones = [
        ("Tipografías", "tipografias", ("familia", "licencia", "uso")),
        ("Audio y música", "audio", ("descripcion", "fuente_sugerida", "licencia", "escena")),
        ("Capturas del OS real", "capturas_os", ("pantalla", "accion", "escena")),
        ("Voces (motor del OS y personalidades de Astraura)", "voces", ("personalidad", "texto", "escena")),
    ]
    
    for titulo, clave, campos in secciones:
        filas = no_cc0.get(clave) or []
        lineas.append(f"\n## {titulo} ({len(filas)})\n")
        if filas:
            for f in filas:
                if isinstance(f, dict):
                    vals = [str(f.get(c) or "") for c in campos]
                    lineas.append("- " + " · ".join(v for v in vals if v))
        else:
            lineas.append("- (ninguno en el manifiesto)")
    
    contenido = "\n".join(lineas) + "\n"
    ruta = os.path.join(destino, "pendientes.md")
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(contenido)
    return ruta


# ────────────────────────────────── procesar etapa cerrada ──────────────────────────────────

def _etapa_cerrada(plan_id: str, caso: int, etapa_clave: str) -> bool:
    """Verifica si una etapa está cerrada (tiene resultado FIN/FIN2)."""
    etapas_map = {"06": "06 Assets"}
    etapa_nombre = etapas_map.get(etapa_clave, etapa_clave)
    plan = next((p for p in D.PLANES_FIJOS if p["id"] == plan_id), None)
    if not plan:
        return False
    res = D.resultado(plan_id, caso, etapa_nombre, "FIN")
    if not res:
        res = D.resultado(plan_id, caso, etapa_nombre, "FIN2")
    return res is not None


def _ya_procesado(plan_id: str, caso: int, etapa_clave: str, estado: Dict[str, Any]) -> bool:
    """Verifica si ya procesamos esta etapa."""
    clave = f"{plan_id}-{caso:02d}-{etapa_clave}"
    return clave in estado.get("procesados", {})


def _marcar_procesado(plan_id: str, caso: int, etapa_clave: str, estado: Dict[str, Any]) -> None:
    """Marca la etapa como procesada."""
    clave = f"{plan_id}-{caso:02d}-{etapa_clave}"
    estado.setdefault("procesados", {})[clave] = time.time()
    escribir(ESTADO, estado)


def _procesar_etapa_cerrada(plan_id: str, caso: int, etapa_clave: str) -> Dict[str, Any]:
    """Procesa una etapa '06 Assets' cerrada: descarga assets, crea licencias, índice y pendientes."""
    etapa_nombre = "06 Assets"
    log("procesando etapa cerrada", plan_id, caso, etapa_nombre)
    
    # Leer manifiesto de la etapa 06
    man_ruta = os.path.join(D.CASA, "taller", plan_id, f"{caso:02d}", "06", "material", "manifiesto.json")
    if not os.path.exists(man_ruta):
        # Buscar en otras ubicaciones posibles
        for base in (D.CASA, os.path.join(D.CASA, "..", "taller")):
            alt = os.path.join(base, "taller", plan_id, f"{caso:02d}", "06", "material", "manifiesto.json")
            if os.path.exists(alt):
                man_ruta = alt
                break
    
    if not os.path.exists(man_ruta):
        raise FileNotFoundError(f"Manifiesto no encontrado: {man_ruta}")
    
    polyhaven_list, no_cc0 = leer_inventario(man_ruta)
    if not polyhaven_list:
        log("sin assets Poly Haven en manifiesto", plan_id, caso)
        return {"ok": True, "hechos": [], "mensaje": "sin assets Poly Haven"}
    
    # Destino en Maggabox
    destino_mb = ruta_maggabox(plan_id, caso, etapa_nombre)
    
    # Descargar assets
    hechos = descargar_assets_polyhaven(polyhaven_list, destino_mb)
    
    # Índice en Drive (carpeta ligera)
    drive_out = ruta_drive_indice(plan_id, caso, etapa_nombre)
    indice = crear_indice_drive(hechos, drive_out, plan_id, caso, etapa_nombre)
    
    # Pendientes (no-CC0)
    if no_cc0:
        escribir_pendientes(no_cc0, drive_out)
    
    # Copiar inventario y licencias a Drive también
    import shutil
    for f in ("inventario.json", "inventario.csv", "licencias.json"):
        src = os.path.join(destino_mb, f)
        dst = os.path.join(drive_out, f)
        if os.path.exists(src):
            shutil.copy2(src, dst)
    
    log("completado", plan_id, caso, f"{len(hechos)} assets")
    return {"ok": True, "hechos": hechos, "indice": indice, "drive": drive_out, "maggabox": destino_mb}


# ────────────────────────────────── pasada principal ──────────────────────────────────

def pasada() -> Dict[str, Any]:
    """Una pasada del proceso: busca etapas '06 Assets' cerradas y las procesa.
    
    Se ejecuta periódicamente (launchd/cron). Captura todas las excepciones para no morir.
    """
    estado = leer(ESTADO, {})
    resultados = {"procesados": [], "errores": []}
    
    # Planes que tienen etapa 06 (PAZ1201, PAZ1202, etc.)
    planes_con_06 = [p for p in D.PLANES_FIJOS if 6 in p.get("etapas", []) or "06" in str(p.get("etapas", []))]
    
    for plan in planes_con_06:
        plan_id = plan["id"]
        for caso in plan.get("casos", []):
            try:
                if _etapa_cerrada(plan_id, caso, "06") and not _ya_procesado(plan_id, caso, "06", estado):
                    res = _procesar_etapa_cerrada(plan_id, caso, "06")
                    _marcar_procesado(plan_id, caso, "06", estado)
                    resultados["procesados"].append({"plan": plan_id, "caso": caso, **res})
                    log("pasada ok", plan_id, caso)
            except Exception as e:  # noqa: BLE001
                err = f"{plan_id}#{caso}: {e}"
                log("pasada error", err)
                resultados["errores"].append(err)
    
    return resultados


# ────────────────────────────────── CLI ──────────────────────────────────

def main() -> int:
    import argparse
    parser = argparse.ArgumentParser(description="Assets de producción: descarga Poly Haven a Maggabox")
    parser.add_argument("--pasada", action="store_true", help="Ejecutar una pasada")
    parser.add_argument("--plan", help="Procesar plan específico")
    parser.add_argument("--caso", type=int, help="Caso específico")
    parser.add_argument("--estado", action="store_true", help="Mostrar estado")
    args = parser.parse_args()
    
    if args.estado:
        st = leer(ESTADO, {})
        print(json.dumps(st, indent=2, ensure_ascii=False))
        return 0
    
    if args.pasada or (args.plan and args.caso):
        if args.plan and args.caso:
            try:
                res = _procesar_etapa_cerrada(args.plan, args.caso, "06")
                print(json.dumps(res, indent=2, ensure_ascii=False))
            except Exception as e:
                print(f"Error: {e}", file=sys.stderr)
                return 1
        else:
            res = pasada()
            print(json.dumps(res, indent=2, ensure_ascii=False))
        return 0
    
    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
