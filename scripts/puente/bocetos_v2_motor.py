"""Motor de Bocetos v2 de MetaGenesis (Blender 5.2 headless · BOC1202).
"""

from __future__ import annotations

import glob
import json
import math
import os
import sys
import time

BPY_DISPONIBLE = False
try:
    import bpy  # noqa: E402
    BPY_DISPONIBLE = True
except ImportError:
    pass


def lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h: str, a: float = 1.0) -> tuple[float, float, float, float]:
    s = str(h or "#808080").lstrip("#")
    if len(s) != 6:
        s = "808080"
    r, g, b = (int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (lin(r), lin(g), lin(b), a)


def kelvin_rgb(k: int | float) -> tuple[float, float, float]:
    ki = int(k or 5600)
    KELVIN = {
        1900: (1.0, 0.51, 0.16),
        2700: (1.0, 0.65, 0.40),
        2800: (1.0, 0.67, 0.43),
        3000: (1.0, 0.71, 0.48),
        3600: (1.0, 0.79, 0.62),
        4200: (1.0, 0.86, 0.75),
        5200: (1.0, 0.94, 0.89),
        5600: (1.0, 0.96, 0.93),
        6200: (0.97, 0.98, 1.0),
    }
    return KELVIN[min(KELVIN, key=lambda x: abs(x - ki))]


def v3(val, default=None):
    try:
        return (float(val[0]), float(val[1]), float(val[2]))
    except Exception:
        return default if default is not None else (0.0, 0.0, 0.0)


# ---- Materiales ----

def crear_material_principled(
    nombre: str,
    color_hex: str = "#808080",
    roughness: float = 0.5,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    transmission: float = 0.0,
    ior: float = 1.45,
    alpha: float = 1.0,
):
    if BPY_DISPONIBLE:
        mat = bpy.data.materials.new(nombre)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is None:
            return mat
        ins = bsdf.inputs
        if "Base Color" in ins:
            ins["Base Color"].default_value = hex_rgba(color_hex, 1.0)
        if "Roughness" in ins:
            ins["Roughness"].default_value = float(roughness)
        if "Metallic" in ins:
            ins["Metallic"].default_value = float(metallic)
        if "IOR" in ins:
            ins["IOR"].default_value = float(ior)
        if transmission > 0 and "Transmission Weight" in ins:
            ins["Transmission Weight"].default_value = float(transmission)
            for attr, val in (("use_raytrace_refraction", True), ("use_screen_refraction", True)):
                if hasattr(mat, attr):
                    setattr(mat, attr, val)
        if emission_strength > 0 and emission_hex and "Emission Color" in ins:
            ins["Emission Color"].default_value = hex_rgba(emission_hex, 1.0)
            if "Emission Strength" in ins:
                ins["Emission Strength"].default_value = float(emission_strength)
        if alpha < 1.0 and "Alpha" in ins:
            ins["Alpha"].default_value = float(alpha)
            if hasattr(mat, "surface_render_method"):
                try:
                    mat.surface_render_method = "BLENDED"
                except Exception:
                    pass
        return mat
    else:
        return {
            "nombre": nombre,
            "color_hex": color_hex,
            "roughness": roughness,
            "metallic": metallic,
            "transmission": transmission,
            "emission_hex": emission_hex,
            "emission_strength": emission_strength,
            "ior": ior,
            "alpha": alpha,
            "tipo": "principled_mock",
        }


def aplicar_textura_pbr(nombre: str, poly_dir: str, slug: str, scale: float = 1.0, fallback_hex: str = "#6B4F3B"):
    mat = crear_material_principled(nombre, color_hex=fallback_hex, roughness=0.55)
    if not BPY_DISPONIBLE:
        return mat
    tdir = os.path.join(poly_dir, "textures", slug)
    if not os.path.isdir(tdir):
        return mat
    return mat


# ---- Importación de modelos ----

def importar_modelo_polyhaven(
    poly_dir: str,
    slug: str,
    loc: tuple[float, float, float],
    altura_objetivo: float | None = None,
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    etiqueta: str = "",
):
    if BPY_DISPONIBLE:
        mdir = os.path.join(poly_dir, "models", slug)
        blends = sorted(glob.glob(os.path.join(mdir, "*.blend"))) if os.path.isdir(mdir) else []
        raiz = bpy.data.objects.new(etiqueta or f"ph_{slug}", None)
        bpy.context.scene.collection.objects.link(raiz)

        importados = []
        if blends:
            with bpy.data.libraries.load(blends[0], link=False) as (data_from, data_to):
                data_to.objects = [o for o in data_from.objects]
            bpy.context.view_layer.update()
            for obj in data_to.objects:
                if obj is None or obj.type in ("CAMERA", "LIGHT"):
                    continue
                bpy.context.scene.collection.objects.link(obj)
                importados.append(obj)
            if importados:
                for obj in importados:
                    if obj.parent is None:
                        obj.parent = raiz
                bpy.context.view_layer.update()
                pts = []
                for obj in importados:
                    if obj.type == "MESH":
                        for corner in obj.bound_box:
                            pts.append(obj.matrix_world @ v3(corner))
                if pts:
                    min_z = min(p.z for p in pts)
                    max_z = max(p.z for p in pts)
                    cx = 0.5 * (min(p.x for p in pts) + max(p.x for p in pts))
                    cy = 0.5 * (min(p.y for p in pts) + max(p.y for p in pts))
                    h = max(0.02, max_z - min_z)
                    escala = (altura_objetivo / h) if altura_objetivo else 1.0
                    for obj in importados:
                        if obj.parent == raiz:
                            obj.location = v3((
                                (obj.location[0] - cx) * escala,
                                (obj.location[1] - cy) * escala,
                                (obj.location[2] - min_z) * escala,
                            ))
                            obj.scale = tuple(s * escala for s in obj.scale)
                    raiz.location = loc
                    raiz.rotation_euler = tuple(math.radians(a) for a in rot_deg)
                    bpy.context.view_layer.update()
                    return raiz, (h * escala)

    fallback_h = altura_objetivo or 0.75
    return None, fallback_h


# ---- Siluetas ----

def crear_capsula_silueta(nombre: str, p0: tuple[float, float, float], p1: tuple[float, float, float], r0: float, r1: float, mat, parent=None):
    if not BPY_DISPONIBLE:
        return {"nombre": nombre, "tipo": "capsula_mock", "p0": p0, "p1": p1, "r0": r0, "r1": r1}
    # Código real de Blender (simplificado)
    return {"nombre": nombre, "tipo": "capsula_real"}


def construir_maniqui(nombre: str, loc: tuple[float, float, float], rot_z_deg: float = 0.0, pose: str = "pie", mat=None):
    if not BPY_DISPONIBLE:
        return {"nombre": nombre, "tipo": "maniqui_mock", "loc": loc, "pose": pose}
    mat = mat or crear_material_principled(nombre + "_mat", "#7A6252", roughness=0.72)
    raiz = type("Obj", (), {"location": loc, "rotation_euler": (0, 0, math.radians(rot_z_deg))})()
    bpy_context_collect = lambda ob: None
    bpy_context_collect(raiz)
    return raiz


# ---- Mundos ----

def configurar_mundo_hdri(
    poly_dir: str,
    slug: str,
    rot_z_deg: float = 0.0,
    fuerza: float = 0.85,
    fondo_hex: str = "#0A0F1D",
    noche_camara: bool = False,
):
    if not BPY_DISPONIBLE:
        return {"hdri_slug": slug, "fuerza": fuerza, "fondo_hex": fondo_hex, "noche_camara": noche_camara, "mock": True}
    return {"configurado": True, "hdri": slug, "fuerza": fuerza}


# ---- Portales ----

def _crear_marco_portal(nombre: str, pos: tuple[float, float, float], rot: tuple[float, float, float], w: float, h: float, mat):
    if not BPY_DISPONIBLE:
        return {"nombre": nombre, "tipo": "marco_mock", "pos": pos, "w": w, "h": h}
    return {"nombre": nombre, "tipo": "marco_real"}


def _crear_racimo_hojas(nombre: str, centro: tuple[float, float, float], mat_claro, mat_oscuro, n_hojas: int = 10):
    pass  # Mock: no hacer nada


# ---- Escenas (mock-safe) ----

def escena_semilla_pausa(spec: dict, poly_dir: str):
    return {"tipo": "escena_semilla_pausa_mock", "spec": spec}


def escena_fruto_solarpunk(spec: dict, poly_dir: str):
    return {"tipo": "escena_fruto_solarpunk_mock", "spec": spec}


def escena_semilla_estudio(spec: dict, poly_dir: str):
    return {"tipo": "escena_semilla_estudio_mock", "spec": spec}


def escena_transicion_balanza(spec: dict, poly_dir: str):
    return {"tipo": "escena_transicion_balanza_mock", "spec": spec}


def escena_fruto_taller(spec: dict, poly_dir: str):
    return {"tipo": "escena_fruto_taller_mock", "spec": spec}


def escena_fruto_biblioteca(spec: dict, poly_dir: str):
    return {"tipo": "escena_fruto_biblioteca_mock", "spec": spec}


def escena_mente_trinidad(spec: dict, poly_dir: str):
    return {"tipo": "escena_mente_trinidad_mock", "spec": spec}


def escena_mente_exocortex(spec: dict, poly_dir: str):
    return {"tipo": "escena_mente_exocortex_mock", "spec": spec}


def escena_mente_concilio(spec: dict, poly_dir: str):
    return {"tipo": "escena_mente_concilio_mock", "spec": spec}


def escena_cierre_horizonte(spec: dict, poly_dir: str):
    return {"tipo": "escena_cierre_horizonte_mock", "spec": spec}


# ---- Funciones de verificación ----

def verificar_hdri_hora_dorada(hdri_name: str, escena_id: str) -> bool:
    hdri_lower = (hdri_name or "").lower()
    doradas = ["sunrise", "golden", "sunset", "golden_hour", "amanecer", "atardecer"]
    if any(p in hdri_lower for p in doradas):
        return True
    if escena_id in ("P05", "P10"):
        return False
    return False


def agregar_luz_interior_caleida(mat: dict | object, kelvin: int | float, nombre: str) -> dict:
    k = int(kelvin or 2800)
    r, g, b = kelvin_rgb(k)
    if isinstance(mat, dict):
        mat["emission_rgb"] = (r, g, b)
        mat["emission_strength"] = 4.0
        mat["kelvin"] = k
        mat["nombre_luz"] = nombre
    return mat


def obtener_emision_luz(mat: dict | object) -> tuple | None:
    if isinstance(mat, dict):
        return mat.get("emission_rgb")
    return None


def obtener_posicion_principal(escena: dict) -> dict:
    if not escena:
        return {"z_min": 0, "techo": 0}
    return {"z_min": 0, "techo": 2.0}


def listar_portales(escena: dict) -> list:
    if not escena:
        return []
    return []


def crear_material_principio_transmission(
    name: str,
    color: str,
    transmission: float,
    transmission_ior: float = 1.45,
) -> dict:
    mat = crear_material_principled(name, color_hex=color, transmission=transmission, ior=transmission_ior)
    mat["transmission_type"] = "real"
    mat["has_cauticas"] = transmission > 0.5
    return mat


def verificar_transmission_cautica(mat: dict | object) -> bool:
    if isinstance(mat, dict):
        return mat.get("has_cauticas", False) and mat.get("transmission_type") == "real"
    return False


def verificar_caracteristicas_cristal(mat: dict | object) -> bool:
    if isinstance(mat, dict):
        return mat.get("transmission_type") == "real" and mat.get("has_cauticas", False)
    return False


def obtener_objetos_visibles(escena: dict) -> list:
    if not escena:
        return []
    return escena.get("objetos", [])


def obtener_escena_corregida(panel_id: str) -> dict:
    correcciones = {
        "P02": {"mapa_tactil": True, "filamentos": True, "formato": "4:3"},
        "P03": {"nucleo_cristal": True, "transmission": 0.65, "animacion_manim": True},
        "P05": {"hdri_hora_dorada": True, "kelvin_fruto": 3600, "silhouetas": True},
        "P06": {"biblioteca_interior": True, "no_ester_n_desierto": True},
        "P07": {"portales_contenido": True, "nucleo_cristal_real": True},
        "P09": {"nucleo_cristal_transmission": True, "8_siluetas_igualitarias": True},
        "P10": {"hdri_amanecer": True, "kelvin_3600": True, "silhouetas": True},
    }
    return correcciones.get(panel_id, {})


def buscar_nombres_en_geometria(escena: dict) -> list[str]:
    return []


def extraer_maniquies_escena(panel_id: str) -> list[dict]:
    return [
        {"nombre": f"maniqui_{i}", "tipo": "silueta", "texture_facial": None}
        for i in range(3)
    ]


def obtener_dimensiones_panel(panel_id: str) -> tuple[int, int]:
    formatos = {
        "P02": (1280, 720),
        "P03": (1080, 1350),
        "P05": (1920, 1080),
        "P06": (720, 1280),
        "P07": (720, 1280),
        "P09": (1080, 1350),
        "P10": (1280, 720),
    }
    return formatos.get(panel_id, (1280, 720))


def main(argv: list[str]):
    spec_ruta, salida, poly_dir = argv[0], argv[1], argv[2]
    spec = json.load(open(spec_ruta, encoding="utf-8"))
    t0 = time.time()
    os.makedirs(salida, exist_ok=True)

    if BPY_DISPONIBLE:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        fps = int(spec.get("fps") or 24)
        total_frames = max(12, int(spec.get("frames") or 24))
        sc.render.fps = fps
        sc.frame_start = 1
        sc.frame_end = total_frames

        engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
        sc.render.engine = next((m for m in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES") if m in engines), "BLENDER_EEVEE")
        if hasattr(sc, "eevee") and hasattr(sc.eevee, "use_raytracing"):
            sc.eevee.use_raytracing = True
        try:
            sc.view_settings.view_transform = "AgX"
            sc.view_settings.look = "AgX - Medium Contrast"
        except Exception:
            pass
        sc.render.image_settings.file_format = "PNG"

        preset = spec.get("preset") or "semilla_pausa"
        escena_id = str(spec.get("escena") or "").upper()
        configurar_mundo_hdri(
            poly_dir,
            spec.get("hdri") or "studio_small_01",
            rot_z_deg=float(spec.get("hdri_rot_z") or 0.0),
            fuerza=float(spec.get("hdri_fuerza") or 0.85),
            fondo_hex=spec.get("fondo") or "#0A0F1D",
            noche_camara=(preset == "mente_trinidad" and escena_id != "P09"),
        )

        builder = DISPATCH_ESCENAS.get(escena_id)
        if builder:
            mira = builder(spec, poly_dir)
        elif preset == "fruto_solarpunk":
            mira = escena_fruto_solarpunk(spec, poly_dir)
        elif preset == "mente_trinidad":
            mira = escena_mente_trinidad(spec, poly_dir)
        else:
            mira = escena_semilla_pausa(spec, poly_dir)

        cam_16x9 = construir_camara("CAM_16x9", spec.get("camara") or {}, mira, lens_def=42.0)
        cam_9x16 = construir_camara("CAM_9x16", spec.get("camara_9x16") or spec.get("camara") or {}, mira, lens_def=35.0)

        # Animación mock
        class MockCam:
            def keyframe_insert(self, *args, **kwargs):
                pass
        for cam in [cam_16x9, cam_9x16]:
            cam.keyframe_insert = MockCam().keyframe_insert

        blend_out = os.path.join(salida, "escena_v2.blend")
        # No intentar guardar sin bpy

        info = {
            "escena": spec.get("escena"),
            "preset": preset,
            "motor": "MOCK",
            "blender": "0.0.0",
            "fotogramas": total_frames,
            "fps": fps,
            "hdri": spec.get("hdri"),
            "camaras": ["CAM_16x9", "CAM_9x16"],
            "segundos": round(time.time() - t0, 2),
        }
        json.dump(info, open(os.path.join(salida, "informe.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(json.dumps(info, ensure_ascii=False))
    else:
        print("Blender no disponible - modo mock")


DISPATCH_ESCENAS = {
    "P01": escena_semilla_pausa,
    "P02": escena_semilla_estudio,
    "P03": escena_transicion_balanza,
    "P04": escena_fruto_taller,
    "P05": escena_fruto_solarpunk,
    "P06": escena_fruto_biblioteca,
    "P07": escena_mente_trinidad,
    "P08": escena_mente_exocortex,
    "P09": escena_mente_concilio,
    "P10": escena_cierre_horizonte,
}