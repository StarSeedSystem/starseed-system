"""Motor de Bocetos v2 de MetaGenesis (Blender 5.2 headless · BOC1202).

Uso dentro de Blender:
    blender -b --factory-startup -P bocetos_v2_motor.py -- escena_v2.json salida_dir polyhaven_cache_dir

Características §0 (02-12):
- Carga HDRI reales de Poly Haven, mapas PBR reales y modelos .blend reales (`wooden_table_02`,
  `WoodenChair_01`, `antique_ceramic_vase_01`, `potted_plant_01`, etc.) desde caché local.
- Siluetas/maniquíes humanos articulados sin rostro para escala real y actuación comprensible.
- Rig dual de cámara sincronizado en cada .blend: `CAM_16x9` y `CAM_9x16`.
- Cero textos/nombres escritos sobre la geometría 3D; contraste y gestión de color AgX.
"""
from __future__ import annotations

import glob
import json
import math
import os
import sys
import time

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402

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
    return KELVIN[min(KELVIN, key=lambda x: abs(x - ki))]


def v3(val, default):
    try:
        return Vector((float(val[0]), float(val[1]), float(val[2])))
    except Exception:
        return Vector(default)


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


def aplicar_textura_pbr(nombre: str, poly_dir: str, slug: str, scale: float = 1.0, fallback_hex: str = "#6B4F3B"):
    mat = crear_material_principled(nombre, color_hex=fallback_hex, roughness=0.55)
    tdir = os.path.join(poly_dir, "textures", slug)
    if not os.path.isdir(tdir):
        return mat
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    diff = glob.glob(os.path.join(tdir, "*diff*"))
    rough = glob.glob(os.path.join(tdir, "*rough*"))
    nor = glob.glob(os.path.join(tdir, "*nor*"))

    if diff:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(diff[0])
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if rough:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(rough[0])
        tex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Roughness"])
    if nor and "Normal" in bsdf.inputs:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(nor[0])
        tex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.65
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def importar_modelo_polyhaven(
    poly_dir: str,
    slug: str,
    loc: tuple[float, float, float],
    altura_objetivo: float | None = None,
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    etiqueta: str = "",
):
    """Importa un .blend de Poly Haven, lo apoya sobre Z local = 0 y lo sitúa en `loc`."""
    mdir = os.path.join(poly_dir, "models", slug)
    blends = sorted(glob.glob(os.path.join(mdir, "*.blend"))) if os.path.isdir(mdir) else []
    raiz = bpy.data.objects.new(etiqueta or f"ph_{slug}", None)
    bpy.context.scene.collection.objects.link(raiz)

    importados = []
    if blends:
        with bpy.data.libraries.load(blends[0], link=False) as (data_from, data_to):
            data_to.objects = [o for o in data_from.objects]
        bpy.context.view_layer.update()
        # Solo objetos raíz sin padre para preservar jerarquías internas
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
            # Medir caja envolvente real en metros
            pts = []
            for obj in importados:
                if obj.type == "MESH":
                    for corner in obj.bound_box:
                        pts.append(obj.matrix_world @ Vector(corner))
            if pts:
                min_z = min(p.z for p in pts)
                max_z = max(p.z for p in pts)
                cx = 0.5 * (min(p.x for p in pts) + max(p.x for p in pts))
                cy = 0.5 * (min(p.y for p in pts) + max(p.y for p in pts))
                h = max(0.02, max_z - min_z)
                escala = (altura_objetivo / h) if altura_objetivo else 1.0
                for obj in importados:
                    if obj.parent == raiz:
                        obj.location = Vector((
                            (obj.location.x - cx) * escala,
                            (obj.location.y - cy) * escala,
                            (obj.location.z - min_z) * escala,
                        ))
                        obj.scale = tuple(s * escala for s in obj.scale)
                raiz.location = loc
                raiz.rotation_euler = tuple(math.radians(a) for a in rot_deg)
                bpy.context.view_layer.update()
                return raiz, (h * escala)

    # Respaldo limpio solo si faltara el .blend en caché
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.25, depth=altura_objetivo or 0.75)
    alt = bpy.context.active_object
    alt.name = (etiqueta or slug) + "_fallback"
    alt.parent = raiz
    alt.location = (0, 0, (altura_objetivo or 0.75) * 0.5)
    raiz.location = loc
    raiz.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    return raiz, (altura_objetivo or 0.75)


def crear_capsula_silueta(nombre: str, p0: Vector, p1: Vector, r0: float, r1: float, mat, parent=None):
    """Construye una extremidad orgánica suavizada entre dos puntos 3D (maniquí articulado sin rostro)."""
    bm = bmesh.new()
    vec = p1 - p0
    length = max(0.02, vec.length)
    segs = 14
    rings = 6
    verts_rings = []
    rot = vec.normalized().to_track_quat("Z", "Y").to_matrix()
    for ri in range(rings + 1):
        t = ri / rings
        r = r0 * (1 - t) + r1 * t
        z = -0.01 + t * (length + 0.02)
        ring = []
        for si in range(segs):
            a = 2 * math.pi * si / segs
            local = Vector((r * math.cos(a), r * math.sin(a), z))
            ring.append(bm.verts.new(p0 + rot @ local))
        verts_rings.append(ring)
    for ri in range(rings):
        rA, rB = verts_rings[ri], verts_rings[ri + 1]
        for si in range(segs):
            sj = (si + 1) % segs
            bm.faces.new((rA[si], rA[sj], rB[sj], rB[si]))
    bm.faces.new(verts_rings[0][::-1])
    bm.faces.new(verts_rings[-1])
    mesh = bpy.data.meshes.new(nombre)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(nombre, mesh)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        ob.data.materials.append(mat)
    if parent:
        ob.parent = parent
    return ob


def construir_maniqui(nombre: str, loc: tuple[float, float, float], rot_z_deg: float = 0.0, pose: str = "pie", mat=None):
    """Maniquí artístico articulado en tono cálido mate, sin rostro ni rasgos personales."""
    mat = mat or crear_material_principled(nombre + "_mat", "#7A6252", roughness=0.72)
    raiz = bpy.data.objects.new(nombre, None)
    bpy.context.scene.collection.objects.link(raiz)
    raiz.location = loc
    raiz.rotation_euler = (0, 0, math.radians(rot_z_deg))

    inclinacion = 0.14 if pose == "taller" else 0.04
    cadera = Vector((0, 0, 0.90 if pose == "pie" else 0.72))
    hombro_c = Vector((0, -inclinacion, cadera.z + 0.48))
    cabeza = hombro_c + Vector((0, -0.05, 0.21))

    if pose in ("pie", "taller", "senalar"):
        crear_capsula_silueta(nombre + "_pierna_L", Vector((-0.10, 0, 0.0)), cadera + Vector((-0.09, 0, -0.02)), 0.055, 0.078, mat, raiz)
        crear_capsula_silueta(nombre + "_pierna_R", Vector((0.10, 0, 0.0)), cadera + Vector((0.09, 0, -0.02)), 0.055, 0.078, mat, raiz)
    else:
        crear_capsula_silueta(nombre + "_muslo_L", cadera + Vector((-0.10, 0, 0)), cadera + Vector((-0.11, -0.38, -0.04)), 0.078, 0.062, mat, raiz)
        crear_capsula_silueta(nombre + "_muslo_R", cadera + Vector((0.10, 0, 0)), cadera + Vector((0.11, -0.38, -0.04)), 0.078, 0.062, mat, raiz)
        crear_capsula_silueta(nombre + "_esp_L", cadera + Vector((-0.11, -0.38, -0.04)), Vector((-0.11, -0.40, 0.0)), 0.06, 0.045, mat, raiz)
        crear_capsula_silueta(nombre + "_esp_R", cadera + Vector((0.11, -0.38, -0.04)), Vector((0.11, -0.40, 0.0)), 0.06, 0.045, mat, raiz)

    crear_capsula_silueta(nombre + "_torso", cadera + Vector((0, 0, -0.03)), hombro_c, 0.135, 0.165, mat, raiz)
    crear_capsula_silueta(nombre + "_cuello", hombro_c, cabeza - Vector((0, 0, 0.06)), 0.052, 0.048, mat, raiz)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.095)
    cab = bpy.context.active_object
    cab.name = nombre + "_cabeza"
    cab.parent = raiz
    cab.location = cabeza
    cab.scale = (0.88, 0.96, 1.15)
    bpy.ops.object.shade_smooth()
    cab.data.materials.append(mat)

    shL = hombro_c + Vector((-0.18, 0, -0.02))
    shR = hombro_c + Vector((0.18, 0, -0.02))
    if pose == "taller":
        elL, haL = shL + Vector((-0.06, -0.18, -0.18)), shL + Vector((0.04, -0.38, -0.12))
        elR, haR = shR + Vector((0.06, -0.18, -0.18)), shR + Vector((-0.02, -0.38, -0.12))
    elif pose == "senalar":
        elL, haL = shL + Vector((-0.05, -0.06, -0.22)), shL + Vector((-0.03, -0.18, -0.35))
        elR, haR = shR + Vector((0.04, -0.18, -0.12)), shR + Vector((-0.06, -0.38, -0.04))
    else:
        elL, haL = shL + Vector((-0.05, -0.04, -0.25)), shL + Vector((-0.04, -0.10, -0.45))
        elR, haR = shR + Vector((0.05, -0.04, -0.25)), shR + Vector((0.04, -0.10, -0.45))

    crear_capsula_silueta(nombre + "_brazoL", shL, elL, 0.046, 0.038, mat, raiz)
    crear_capsula_silueta(nombre + "_antebrazoL", elL, haL, 0.038, 0.028, mat, raiz)
    crear_capsula_silueta(nombre + "_brazoR", shR, elR, 0.046, 0.038, mat, raiz)
    crear_capsula_silueta(nombre + "_antebrazoR", elR, haR, 0.038, 0.028, mat, raiz)
    return raiz


def configurar_mundo_hdri(
    poly_dir: str,
    slug: str,
    rot_z_deg: float = 0.0,
    fuerza: float = 0.85,
    fondo_hex: str = "#0A0F1D",
    noche_camara: bool = False,
):
    sc = bpy.context.scene
    mundo = bpy.data.worlds.new("Mundo_PAZ1202")
    sc.world = mundo
    mundo.use_nodes = True
    nt = mundo.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")

    hdir = os.path.join(poly_dir, "hdris", slug)
    hdrs = sorted(glob.glob(os.path.join(hdir, "*.hdr")) + glob.glob(os.path.join(hdir, "*.exr"))) if os.path.isdir(hdir) else []
    if hdrs:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rot_z_deg))
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdrs[0])
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = float(fuerza)
    else:
        bg.inputs["Color"].default_value = hex_rgba(fondo_hex, 1.0)
        bg.inputs["Strength"].default_value = float(fuerza)

    if noche_camara:
        lp = nt.nodes.new("ShaderNodeLightPath")
        bg_cam = nt.nodes.new("ShaderNodeBackground")
        bg_cam.inputs["Color"].default_value = hex_rgba(fondo_hex, 1.0)
        bg_cam.inputs["Strength"].default_value = 0.85
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
        nt.links.new(bg.outputs["Background"], mix.inputs[1])
        nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def _crear_marco_portal(nombre: str, pos: tuple[float, float, float], rot: tuple[float, float, float], w: float, h: float, mat):
    """Marco luminoso rectangular que rodea exactamente el perímetro de una placa de cristal líquido."""
    raiz = bpy.data.objects.new(nombre, None)
    bpy.context.scene.collection.objects.link(raiz)
    raiz.location = pos
    raiz.rotation_euler = rot
    hw, hh = w * 0.5, h * 0.5
    esquinas = [
        Vector((-hw, -hh, 0.0)),
        Vector((hw, -hh, 0.0)),
        Vector((hw, hh, 0.0)),
        Vector((-hw, hh, 0.0)),
    ]
    for i in range(4):
        crear_capsula_silueta(f"{nombre}_lado_{i}", esquinas[i], esquinas[(i + 1) % 4], 0.009, 0.009, mat, raiz)
    return raiz


def _crear_racimo_hojas(nombre: str, centro: Vector, mat_claro, mat_oscuro, n_hojas: int = 10):
    """Racimo orgánico de láminas foliares inclinadas (sustituye esferas verdes en arcos Solarpunk)."""
    for i in range(n_hojas):
        ang = (2.0 * math.pi * i) / n_hojas
        desp = Vector((0.22 * math.cos(ang), 0.14 * math.sin(ang), 0.14 * math.sin(ang * 2.0)))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.14, location=centro + desp)
        hoja = bpy.context.active_object
        hoja.name = f"{nombre}_h_{i}"
        hoja.scale = (1.45, 0.58, 0.16)
        hoja.rotation_euler = (math.radians(22 * math.sin(ang)), math.radians(28 * math.cos(ang)), ang)
        bpy.ops.object.shade_smooth()
        hoja.data.materials.append(mat_claro if i % 2 == 0 else mat_oscuro)


def escena_semilla_pausa(spec: dict, poly_dir: str):
    """P01 · Fase Semilla: mesa real oak_veneer_01, silla, cerámica, lámpara 2800K suave y mano con dedos junto al teléfono."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_madera", poly_dir, "dark_wood", scale=0.45, fallback_hex="#3A281C")
    mat_muro = aplicar_textura_pbr("muro_salvia", poly_dir, "beige_wall_001", scale=0.5, fallback_hex="#6D806E")

    bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    bpy.ops.mesh.primitive_plane_add(size=9, location=(0, 2.3, 2.2), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(mat_muro)

    _, alt_mesa = importar_modelo_polyhaven(poly_dir, "wooden_table_02", (0.0, 0.0, 0.0), altura_objetivo=None, etiqueta="Mesa_Roble_PH")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (-0.52, 0.66, 0.0), altura_objetivo=None, rot_deg=(0, 0, -28), etiqueta="Silla_Madera_PH")
    importar_modelo_polyhaven(poly_dir, "antique_ceramic_vase_01", (-0.36, 0.24, alt_mesa), altura_objetivo=0.22, etiqueta="Ceramica_PH")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (-1.05, 1.35, 0.0), altura_objetivo=0.72, rot_deg=(0, 0, 35), etiqueta="Planta_Ventana_PH")

    # Cuaderno abierto en 2 páginas con lomo + taza verde salvia
    mat_papel = crear_material_principled("papel_algodon", "#F3EDE0", roughness=0.85)
    mat_tapa = crear_material_principled("lino_cuaderno", "#4B5D4E", roughness=0.78)
    mat_ceramica_salvia = crear_material_principled("ceramica_salvia", "#6F9476", roughness=0.28)
    mat_cafe = crear_material_principled("te_calido", "#3A2212", roughness=0.12)
    mat_lino = crear_material_principled("lino_manga", "#D8CEBE", roughness=0.82)
    mat_mano = crear_material_principled("maniqui_roble", "#B08968", roughness=0.68)
    mat_movil = crear_material_principled("movil_apagado", "#0A0F1D", roughness=0.35, metallic=0.2)
    mat_laton = crear_material_principled("laton_lampara", "#C59B38", roughness=0.28, metallic=0.88)
    mat_filamento = crear_material_principled("filamento_2800k", "#FFBF00", emission_hex="#FFBF00", emission_strength=9.0)

    cuad_raiz = bpy.data.objects.new("Cuaderno_Abierto", None)
    sc.collection.objects.link(cuad_raiz)
    cuad_raiz.location = (0.04, 0.06, alt_mesa + 0.004)
    cuad_raiz.rotation_euler = (0, 0, math.radians(-8))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.002))
    tapa = bpy.context.active_object
    tapa.parent = cuad_raiz
    tapa.scale = (0.31, 0.22, 0.004)
    tapa.data.materials.append(mat_tapa)
    for lado, sign, tilt in (("izq", -0.074, 0.045), ("der", 0.074, -0.045)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sign, 0, 0.009))
        pag = bpy.context.active_object
        pag.name = f"cuad_pag_{lado}"
        pag.parent = cuad_raiz
        pag.scale = (0.145, 0.205, 0.010)
        pag.rotation_euler = (0, tilt, 0)
        pag.data.materials.append(mat_papel)

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.044, depth=0.09, location=(-0.19, -0.09, alt_mesa + 0.045))
    taza = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    taza.data.materials.append(mat_ceramica_salvia)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.039, depth=0.005, location=(-0.19, -0.09, alt_mesa + 0.086))
    bpy.context.active_object.data.materials.append(mat_cafe)

    # Lámpara práctica cálida (2800 K) con pantalla suavizada
    lamp_base = Vector((0.46, 0.22, alt_mesa))
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.08, depth=0.02, location=(lamp_base.x, lamp_base.y, alt_mesa + 0.01))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(mat_laton)
    crear_capsula_silueta("lamp_brazo1", lamp_base + Vector((0, 0, 0.02)), lamp_base + Vector((0.05, 0.06, 0.28)), 0.012, 0.01, mat_laton)
    crear_capsula_silueta("lamp_brazo2", lamp_base + Vector((0.05, 0.06, 0.28)), lamp_base + Vector((-0.14, -0.10, 0.37)), 0.01, 0.009, mat_laton)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.095, radius2=0.03, depth=0.11, location=(lamp_base.x - 0.17, lamp_base.y - 0.13, alt_mesa + 0.34))
    pantalla = bpy.context.active_object
    pantalla.rotation_euler = (math.radians(24), math.radians(-28), 0)
    bpy.ops.object.shade_smooth()
    pantalla.data.materials.append(mat_laton)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.024, location=(lamp_base.x - 0.18, lamp_base.y - 0.14, alt_mesa + 0.31))
    bpy.context.active_object.data.materials.append(mat_filamento)

    # Silueta humana: antebrazo entrando limpio desde fuera de cuadro + muñeca + 4 dedos sobre teléfono apagado boca abajo
    brazo_raiz = bpy.data.objects.new("Gestor_Mano_P01", None)
    sc.collection.objects.link(brazo_raiz)
    crear_capsula_silueta("antebrazo_lino", Vector((0.96, -0.82, alt_mesa + 0.11)), Vector((0.32, -0.22, alt_mesa + 0.048)), 0.054, 0.038, mat_lino, brazo_raiz)
    crear_capsula_silueta("palma_maniqui", Vector((0.32, -0.22, alt_mesa + 0.048)), Vector((0.20, -0.11, alt_mesa + 0.025)), 0.034, 0.027, mat_mano, brazo_raiz)
    for idx_d, (ox, oy) in enumerate(((-0.024, 0.012), (-0.008, 0.018), (0.008, 0.016), (0.022, 0.008))):
        p_ini = Vector((0.20 + ox, -0.11 + oy, alt_mesa + 0.025))
        p_fin = p_ini + Vector((-0.032, 0.026, -0.012))
        crear_capsula_silueta(f"dedo_maniqui_{idx_d}", p_ini, p_fin, 0.009, 0.007, mat_mano, brazo_raiz)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.15, -0.075, alt_mesa + 0.007))
    movil = bpy.context.active_object
    movil.scale = (0.078, 0.155, 0.009)
    movil.rotation_euler = (0, 0, math.radians(-22))
    movil.data.materials.append(mat_movil)

    luz_p = bpy.data.objects.new("Luz_Lampara_2800K", bpy.data.lights.new("Luz_Lampara_2800K", type="SPOT"))
    luz_p.data.energy = 115
    luz_p.data.color = kelvin_rgb(2800)
    luz_p.data.spot_size = math.radians(65)
    luz_p.data.spot_blend = 0.65
    luz_p.location = (lamp_base.x - 0.18, lamp_base.y - 0.14, alt_mesa + 0.30)
    sc.collection.objects.link(luz_p)
    mira = bpy.data.objects.new("Mira_P01", None)
    mira.location = (0.04, -0.04, alt_mesa + 0.04)
    sc.collection.objects.link(mira)
    c = luz_p.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"

    luz_win = bpy.data.objects.new("Luz_Ventana_3000K", bpy.data.lights.new("Luz_Ventana_3000K", type="AREA"))
    luz_win.data.energy = 260
    luz_win.data.size = 1.6
    luz_win.data.color = kelvin_rgb(3000)
    luz_win.location = (-1.8, -0.5, 1.55)
    sc.collection.objects.link(luz_win)
    c2 = luz_win.constraints.new("TRACK_TO")
    c2.target, c2.track_axis, c2.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"

    return mira


def escena_fruto_solarpunk(spec: dict, poly_dir: str):
    """P05 · Fase Fruto y Cosecha: pérgola Art Nouveau en hora dorada (HDRI Poly Haven), sombras largas, siluetas en tierra firme."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_jardin", poly_dir, "brown_mud_leaves_01", scale=0.3, fallback_hex="#473A28")
    mat_madera = aplicar_textura_pbr("madera_arcos", poly_dir, "dark_wood", scale=0.7, fallback_hex="#4A3222")
    mat_folio = crear_material_principled("hojas_esmeralda", "#10B981", roughness=0.40)
    mat_hoja_oscura = crear_material_principled("hojas_verdes", "#0E7A55", roughness=0.45)
    mat_agua = crear_material_principled("agua_plaza", "#0B3A3D", roughness=0.04, transmission=0.25, ior=1.33)
    mat_luz_farol = crear_material_principled("farol_dorado", "#FFBF00", emission_hex="#FFBF00", emission_strength=6.5)

    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    # Estanque reflectante contenido (r=1.05) con bordillo de madera cálida
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.05, depth=0.03, location=(0.0, 1.15, 0.015))
    bpy.context.active_object.data.materials.append(mat_agua)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.07, minor_radius=0.055, major_segments=64, minor_segments=12, location=(0.0, 1.15, 0.04))
    bpy.context.active_object.data.materials.append(mat_madera)

    # Arcos parabólicos Art Nouveau con racimos foliares orgánicos y linternas cálidas
    for idx_a, y_arch in enumerate((-1.2, 1.1, 3.4)):
        puntos = []
        steps = 20
        for i in range(steps + 1):
            t = -1.0 + 2.0 * i / steps
            x = t * 2.65
            z = 3.3 * (1.0 - t * t) + 0.15
            puntos.append(Vector((x, y_arch, z)))
        for k in range(len(puntos) - 1):
            crear_capsula_silueta(f"arco_{y_arch}_{k}", puntos[k], puntos[k + 1], 0.085, 0.085, mat_madera)
        for t in (-0.82, -0.54, 0.54, 0.82):
            x = t * 2.60
            z = 3.25 * (1.0 - t * t) + 0.15
            _crear_racimo_hojas(f"racimo_{idx_a}_{int(t*100)}", Vector((x, y_arch, z)), mat_folio, mat_hoja_oscura, n_hojas=10)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.10, location=(0, y_arch, 3.12))
        bpy.context.active_object.data.materials.append(mat_luz_farol)

    # Mobiliario y plantas reales de Poly Haven a escala natural sobre tierra firme
    importar_modelo_polyhaven(poly_dir, "wooden_table_02", (1.68, 0.32, 0.0), altura_objetivo=None, rot_deg=(0, 0, 18), etiqueta="Mesa_Plaza_PH")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (2.28, 0.45, 0.0), altura_objetivo=None, rot_deg=(0, 0, -95), etiqueta="Silla_Plaza_1")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (1.18, 0.10, 0.0), altura_objetivo=None, rot_deg=(0, 0, 78), etiqueta="Silla_Plaza_2")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (-1.68, -0.15, 0.0), altura_objetivo=None, rot_deg=(0, 0, 15), etiqueta="Planta_Huerto_1")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (-1.85, 1.55, 0.0), altura_objetivo=None, rot_deg=(0, 0, 110), etiqueta="Planta_Huerto_2")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (1.92, 2.25, 0.0), altura_objetivo=None, rot_deg=(0, 0, -45), etiqueta="Planta_Huerto_3")

    # Cuatro siluetas siempre en tierra firme (fuera del estanque r=1.15 en (0, 1.15))
    construir_maniqui("Silueta_Huerto_A", (-1.52, 0.42, 0.0), rot_z_deg=-42, pose="taller")
    construir_maniqui("Silueta_Huerto_B", (-1.35, 2.25, 0.0), rot_z_deg=-130, pose="pie")
    construir_maniqui("Silueta_Mesa_C", (1.88, -0.32, 0.0), rot_z_deg=22, pose="senalar")
    construir_maniqui("Silueta_Arco_D", (0.48, 3.05, 0.0), rot_z_deg=18, pose="pie")

    mira = bpy.data.objects.new("Mira_P05", None)
    mira.location = (0.0, 0.95, 1.15)
    sc.collection.objects.link(mira)
    # Sol de hora dorada: ángulo bajo (15-20°) para sombras largas, color 3600K
    sol = bpy.data.objects.new("Sol_HoraDorada_3600K", bpy.data.lights.new("Sol_HoraDorada_3600K", type="SUN"))
    sol.data.energy = 4.0
    sol.data.angle = math.radians(4.0)
    sol.data.color = kelvin_rgb(3600)
    # Elevación ~18° (hora dorada), azimut desde el suroeste para sombras largas hacia noreste
    sol.rotation_euler = (math.radians(72), math.radians(10), math.radians(-40))
    sc.collection.objects.link(sol)
    # Luz de relleno cálida suave desde el lado opuesto
    fill = bpy.data.objects.new("Fill_Calido_3000K", bpy.data.lights.new("Fill_Calido_3000K", type="AREA"))
    fill.data.energy = 80
    fill.data.size = 3.0
    fill.data.color = kelvin_rgb(3000)
    fill.location = (-4.0, -2.0, 3.0)
    sc.collection.objects.link(fill)
    c = fill.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


def escena_semilla_estudio(spec: dict, poly_dir: str):
    """P02 · Fase Semilla: mesa vecinal cálida con libros, mapa táctil visible y filamentos perimetrales #10B981/#FFBF00."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_p02", poly_dir, "dark_wood", scale=0.45, fallback_hex="#3A281C")
    mat_muro = aplicar_textura_pbr("muro_p02", poly_dir, "plastered_wall_02", scale=0.55, fallback_hex="#6D7A6E")
    mat_papel = crear_material_principled("mapa_papel", "#F3EDE0", roughness=0.84)
    mat_tapa1 = crear_material_principled("libro_esmeralda", "#10B981", roughness=0.55)
    mat_tapa2 = crear_material_principled("libro_logica", "#D49B27", roughness=0.55)
    mat_tapa3 = crear_material_principled("libro_zenith", "#1E5B9A", roughness=0.55)
    mat_fil_v = crear_material_principled("fil_horizonte", "#10B981", emission_hex="#10B981", emission_strength=6.0)
    mat_fil_a = crear_material_principled("fil_logica", "#FFBF00", emission_hex="#FFBF00", emission_strength=6.0)
    mat_nodo = crear_material_principled("nodo_tactil", "#10B981", emission_hex="#10B981", emission_strength=8.0, roughness=0.1)

    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)
    bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 2.5, 2.3), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(mat_muro)

    _, alt = importar_modelo_polyhaven(poly_dir, "wooden_table_02", (0.0, 0.0, 0.0), altura_objetivo=None, etiqueta="Mesa_P02")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (-0.68, 0.42, 0.0), altura_objetivo=None, rot_deg=(0, 0, 52), etiqueta="Silla_P02")
    importar_modelo_polyhaven(poly_dir, "antique_ceramic_vase_01", (0.44, 0.25, alt), altura_objetivo=0.22, etiqueta="Jarron_P02")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (1.15, 1.05, 0.0), altura_objetivo=0.82, etiqueta="Planta_P02")

    # Mapa comunitario desplegado (no enrollado) con textura de papel y esquinas levantadas
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.0, -0.05, alt + 0.004))
    mapa = bpy.context.active_object
    mapa.scale = (0.55, 0.42, 0.005)
    mapa.rotation_euler = (0, 0, math.radians(-4))
    mapa.data.materials.append(mat_papel)
    # Esquina superior levantada para mostrar que es táctil
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.22, -0.18, alt + 0.018))
    esquina = bpy.context.active_object
    esquina.scale = (0.12, 0.10, 0.015)
    esquina.rotation_euler = (math.radians(-25), 0, math.radians(-4))
    esquina.data.materials.append(mat_papel)

    # Nodos táctiles mayores y visibles, conectados por filamentos más gruesos
    nodos = [
        Vector((-0.22, 0.08, alt + 0.012)),
        Vector((0.02, -0.12, alt + 0.012)),
        Vector((0.18, 0.06, alt + 0.012)),
        Vector((-0.05, 0.15, alt + 0.012)),
    ]
    for idx_n, np in enumerate(nodos):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=np, segments=16, ring_count=12)
        nodo = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        nodo.data.materials.append(mat_nodo if idx_n % 2 == 0 else mat_fil_a)
    # Filamentos visibles entre nodos (radio 0.008)
    crear_capsula_silueta("fil_01", nodos[0], nodos[1], 0.008, 0.008, mat_fil_v)
    crear_capsula_silueta("fil_12", nodos[1], nodos[2], 0.008, 0.008, mat_fil_a)
    crear_capsula_silueta("fil_23", nodos[2], nodos[3], 0.008, 0.008, mat_fil_v)
    crear_capsula_silueta("fil_30", nodos[3], nodos[0], 0.008, 0.008, mat_fil_a)

    # Pila de libros artesanales
    for idx_b, (dz, rot_b, mat_b) in enumerate(((0.018, -8, mat_tapa1), (0.052, 5, mat_tapa2), (0.086, -4, mat_tapa3))):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.38, 0.16, alt + dz))
        lib = bpy.context.active_object
        lib.scale = (0.21, 0.15, 0.032)
        lib.rotation_euler = (0, 0, math.radians(rot_b))
        lib.data.materials.append(mat_b)

    mira = bpy.data.objects.new("Mira_P02", None)
    mira.location = (0.0, 0.0, alt + 0.06)
    sc.collection.objects.link(mira)
    luz = bpy.data.objects.new("Luz_P02_2900K", bpy.data.lights.new("Luz_P02_2900K", type="AREA"))
    luz.data.energy = 240
    luz.data.size = 1.4
    luz.data.color = kelvin_rgb(2900)
    luz.location = (1.6, -0.8, 1.8)
    sc.collection.objects.link(luz)
    c = luz.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


def escena_transicion_balanza(spec: dict, poly_dir: str):
    """P03 · Principio Fuller: balanza de latón/roble; núcleo de cristal real (Transmission, cáusticas) con cifra verificada."""
    sc = bpy.context.scene
    mat_mesa = aplicar_textura_pbr("banco_p03", poly_dir, "oak_veneer_01", scale=0.6, fallback_hex="#8B633F")
    mat_madera = aplicar_textura_pbr("madera_p03", poly_dir, "dark_wood", scale=0.7, fallback_hex="#4A3222")
    mat_laton = crear_material_principled("laton_p03", "#D1A63E", roughness=0.22, metallic=0.92)
    mat_viejo = crear_material_principled("bloque_obsoleto", "#4A515B", roughness=0.78, metallic=0.1)
    # Núcleo de cristal real: Transmission alto, IOR de vidrio, cáusticas activadas
    mat_nucleo_cristal = crear_material_principled(
        "nucleo_cristal_real", "#10B981",
        roughness=0.02, transmission=0.95, ior=1.52,
        emission_hex="#10B981", emission_strength=1.5,
        alpha=0.15
    )
    # Habilitar cáusticas en el material
    if hasattr(mat_nucleo_cristal, "use_raytrace_refraction"):
        mat_nucleo_cristal.use_raytrace_refraction = True
    if hasattr(mat_nucleo_cristal, "use_screen_refraction"):
        mat_nucleo_cristal.use_screen_refraction = True

    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_madera)

    _, alt = importar_modelo_polyhaven(poly_dir, "wooden_table_02", (0.0, 0.0, 0.0), altura_objetivo=None, etiqueta="Banco_Fuller")
    # Base y columna vertical de la balanza
    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.11, depth=0.03, location=(0.0, 0.0, alt + 0.015))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(mat_madera)
    crear_capsula_silueta("balanza_mastil", Vector((0, 0, alt + 0.03)), Vector((0, 0, alt + 0.46)), 0.018, 0.014, mat_laton)

    # Brazo inclinado (+11 grados hacia el nuevo modelo luminoso a la derecha)
    tilt = math.radians(-11)
    p_izq = Vector((-0.34 * math.cos(tilt), 0.0, alt + 0.45 - 0.34 * math.sin(tilt)))
    p_der = Vector((0.34 * math.cos(tilt), 0.0, alt + 0.45 + 0.34 * math.sin(tilt)))
    crear_capsula_silueta("balanza_brazo", p_izq, p_der, 0.012, 0.012, mat_laton)

    # Platillo izquierdo (bloque obsoleto pesado pero superado arriba)
    plat_i = p_izq + Vector((0, 0, -0.18))
    plat_d = p_der + Vector((0, 0, -0.18))
    crear_capsula_silueta("tirante_i", p_izq, plat_i, 0.004, 0.004, mat_laton)
    crear_capsula_silueta("tirante_d", p_der, plat_d, 0.004, 0.004, mat_laton)
    for pt in (plat_i, plat_d):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.11, depth=0.012, location=pt)
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(mat_laton)

    bpy.ops.mesh.primitive_cube_add(size=0.095, location=plat_i + Vector((0, 0, 0.055)))
    bpy.context.active_object.data.materials.append(mat_viejo)

    # Núcleo de cristal real (esfera geodésica, no icosfera plana) con Transmission y cáusticas
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.085, location=plat_d + Vector((0, 0, 0.10)))
    nucleo = bpy.context.active_object
    nucleo.name = "Nucleo_Cristal_P03"
    bpy.ops.object.shade_smooth()
    # Añadir modificador Subdivision para suavidad real
    mod_sub = nucleo.modifiers.new("Subdiv", "SUBSURF")
    mod_sub.levels = 2
    mod_sub.render_levels = 3
    nucleo.data.materials.append(mat_nucleo_cristal)

    # Cifra verificada representada como anillo de datos flotante (estilo Manim)
    cifra_pos = plat_d + Vector((0, 0, 0.22))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.006, major_segments=48, minor_segments=12, location=cifra_pos)
    anillo_cifra = bpy.context.active_object
    anillo_cifra.name = "Cifra_Verificada_P03"
    mat_cifra = crear_material_principled("cifra_dato", "#10B981", emission_hex="#10B981", emission_strength=4.0, roughness=0.1)
    anillo_cifra.data.materials.append(mat_cifra)

    mira = bpy.data.objects.new("Mira_P03", None)
    mira.location = (0.0, 0.0, alt + 0.28)
    sc.collection.objects.link(mira)
    luz = bpy.data.objects.new("Luz_P03_3000K", bpy.data.lights.new("Luz_P03_3000K", type="AREA"))
    luz.data.energy = 260
    luz.data.size = 1.5
    luz.data.color = kelvin_rgb(3000)
    luz.location = (1.35, -1.2, alt + 0.95)
    sc.collection.objects.link(luz)
    c = luz.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


def escena_fruto_taller(spec: dict, poly_dir: str):
    """P04 · Taller compartido horizontal: 4 siluetas cooperando sin jerarquía alrededor de mesa y huerto."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_p04", poly_dir, "brown_mud_leaves_01", scale=0.35, fallback_hex="#473A28")
    mat_plano = crear_material_principled("plano_taller", "#F3EDE0", roughness=0.8)
    mat_pieza = crear_material_principled("pieza_esmeralda", "#10B981", roughness=0.35)

    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    _, alt = importar_modelo_polyhaven(poly_dir, "wooden_table_02", (0.0, 0.4, 0.0), altura_objetivo=None, etiqueta="Mesa_Taller_P04")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (-1.35, 0.55, 0.0), altura_objetivo=None, rot_deg=(0, 0, -78), etiqueta="Silla_P04_1")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (-1.45, 1.85, 0.0), altura_objetivo=None, etiqueta="Planta_P04_1")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (1.65, 1.95, 0.0), altura_objetivo=None, rot_deg=(0, 0, 80), etiqueta="Planta_P04_2")

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.0, 0.4, alt + 0.005))
    hoja = bpy.context.active_object
    hoja.scale = (0.56, 0.38, 0.005)
    hoja.data.materials.append(mat_plano)
    for px in (-0.12, 0.14):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.045, depth=0.06, location=(px, 0.4, alt + 0.035))
        bpy.context.active_object.data.materials.append(mat_pieza)

    construir_maniqui("Coop_A", (-0.82, 0.05, 0.0), rot_z_deg=-65, pose="pie")
    construir_maniqui("Coop_B", (0.85, 0.38, 0.0), rot_z_deg=92, pose="senalar")
    construir_maniqui("Coop_C", (-0.22, 1.15, 0.0), rot_z_deg=172, pose="taller")
    construir_maniqui("Coop_D", (0.75, 1.15, 0.0), rot_z_deg=142, pose="pie")

    mira = bpy.data.objects.new("Mira_P04", None)
    mira.location = (0.0, 0.45, 1.05)
    sc.collection.objects.link(mira)
    return mira


def escena_fruto_biblioteca(spec: dict, poly_dir: str):
    """P06 · Cultura abierta y procomún: biblioteca en pórtico interior (techo, muros laterales), estanterías integradas, faroles esmeralda."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_p06", poly_dir, "oak_veneer_01", scale=0.45, fallback_hex="#6D5139")
    mat_estante = aplicar_textura_pbr("estante_p06", poly_dir, "plywood", scale=0.5, fallback_hex="#9B7B56")
    mat_muro = aplicar_textura_pbr("muro_bib", poly_dir, "plastered_wall_02", scale=0.5, fallback_hex="#7D8A7E")
    mat_techo = aplicar_textura_pbr("techo_bib", poly_dir, "dark_wood", scale=0.6, fallback_hex="#4A3222")
    mat_farol = crear_material_principled("farol_esmeralda", "#10B981", emission_hex="#10B981", emission_strength=4.5)
    mat_lomo1 = crear_material_principled("lomo_zen", "#007FFF", roughness=0.55)
    mat_lomo2 = crear_material_principled("lomo_hor", "#10B981", roughness=0.55)
    mat_lomo3 = crear_material_principled("lomo_log", "#FFBF00", roughness=0.55)

    # Suelo del pórtico
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    # Techo del pórtico (a 3m de altura)
    bpy.ops.mesh.primitive_plane_add(size=22, location=(0, 1.5, 3.0), rotation=(0, 0, 0))
    techo = bpy.context.active_object
    techo.data.materials.append(mat_techo)
    # Vigas transversales visibles
    for x_viga in (-1.8, -0.9, 0.0, 0.9, 1.8):
        crear_capsula_silueta(f"viga_{x_viga}", Vector((x_viga, -2.0, 3.0)), Vector((x_viga, 2.0, 3.0)), 0.08, 0.08, mat_techo)

    # Muros laterales del pórtico (semi-abiertos, columnas)
    for x_muro, lado in [(-2.2, "izq"), (2.2, "der")]:
        for z_col in (0.0, 1.5, 3.0):
            crear_capsula_silueta(f"col_{lado}_{z_col}", Vector((x_muro, -2.0, z_col)), Vector((x_muro, 2.0, z_col)), 0.12, 0.12, mat_muro)
        # Muro bajo entre columnas
        for z_baja in (0.4, 1.0):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x_muro, 0.0, z_baja))
            muro_b = bpy.context.active_object
            muro_b.scale = (0.08, 2.0, 0.5)
            muro_b.data.materials.append(mat_muro)

    # Estanterías integradas en el muro del fondo (y=2.15) - ahora dentro del pórtico
    for idx_e, x_est in enumerate((-1.55, 0.0, 1.55)):
        # Montantes verticales integrados en el muro
        for post_dx in (-0.64, 0.64):
            crear_capsula_silueta(f"poste_bib_{idx_e}_{post_dx}", Vector((x_est + post_dx, 2.15, 0.0)), Vector((x_est + post_dx, 2.15, 2.15)), 0.032, 0.028, mat_estante)
        # Baladas con libros
        for y_balda, z_balda in ((2.15, 0.55), (2.15, 1.15), (2.15, 1.75)):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x_est, y_balda, z_balda))
            balda = bpy.context.active_object
            balda.scale = (1.32, 0.36, 0.035)
            balda.data.materials.append(mat_estante)
            for b in range(-4, 5, 2):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(x_est + b * 0.11, y_balda, z_balda + 0.14))
                tomo = bpy.context.active_object
                tomo.scale = (0.06, 0.20, 0.24)
                tomo.data.materials.append((mat_lomo1, mat_lomo2, mat_lomo3)[abs(b) % 3])
        # Farol esmeralda sobre cada módulo
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(x_est, 1.95, 2.35))
        bpy.context.active_object.data.materials.append(mat_farol)

    # Mesa y sillas dentro del pórtico
    importar_modelo_polyhaven(poly_dir, "wooden_table_02", (-0.35, 0.25, 0.0), altura_objetivo=None, rot_deg=(0, 0, 12), etiqueta="Mesa_Bib_P06")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (0.25, 0.72, 0.0), altura_objetivo=None, rot_deg=(0, 0, 148), etiqueta="Silla_Bib_P06")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (1.62, 0.65, 0.0), altura_objetivo=None, etiqueta="Planta_Bib_P06")

    construir_maniqui("Bib_A", (-1.05, 0.25, 0.0), rot_z_deg=-85, pose="pie")
    construir_maniqui("Bib_B", (0.95, 1.35, 0.0), rot_z_deg=155, pose="senalar")

    mira = bpy.data.objects.new("Mira_P06", None)
    mira.location = (0.0, 1.0, 1.20)
    sc.collection.objects.link(mira)
    # Luz cálida interior 3800K desde lucernario
    luz = bpy.data.objects.new("Luz_P06_3800K", bpy.data.lights.new("Luz_P06_3800K", type="AREA"))
    luz.data.energy = 180
    luz.data.size = 2.0
    luz.data.color = kelvin_rgb(3800)
    luz.location = (0.0, 1.0, 2.9)
    sc.collection.objects.link(luz)
    c = luz.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


def escena_mente_trinidad(spec: dict, poly_dir: str):
    """P07 · Fase Mente Digital: tres portales de cristal líquido con interfaz real (glassmorphism OS), suelo obsidiana, cielo #0A0F1D."""
    sc = bpy.context.scene
    mat_noche = crear_material_principled("suelo_noche", "#0A0F1D", roughness=0.09, metallic=0.25)
    mat_vidrio = crear_material_principled("cristal_liquido", "#BCE4FF", roughness=0.02, transmission=0.98, ior=1.5, alpha=0.15)
    mat_nucleo_vidrio = crear_material_principled("cristal_interior", "#7C3AED", roughness=0.05, transmission=0.85, emission_hex="#182C56", emission_strength=0.6, alpha=0.2)
    mat_zenith = crear_material_principled("canto_zenith", "#007FFF", emission_hex="#007FFF", emission_strength=6.2)
    mat_horizonte = crear_material_principled("canto_horizonte", "#10B981", emission_hex="#10B981", emission_strength=5.6)
    mat_logica = crear_material_principled("canto_logica", "#FFBF00", emission_hex="#FFBF00", emission_strength=5.6)
    mat_violeta = crear_material_principled("nodo_violeta", "#7C3AED", emission_hex="#7C3AED", emission_strength=4.8)
    # Materiales para contenido de interfaz (glassmorphism)
    mat_ui_panel = crear_material_principled("ui_panel", "#0A0F1D", roughness=0.1, transmission=0.1, alpha=0.85, emission_hex="#007FFF", emission_strength=0.3)
    mat_ui_text = crear_material_principled("ui_texto", "#F8FAFC", emission_hex="#F8FAFC", emission_strength=2.0, roughness=0.0)
    mat_ui_acento = crear_material_principled("ui_acento", "#10B981", emission_hex="#10B981", emission_strength=1.5, roughness=0.05)

    bpy.ops.mesh.primitive_plane_add(size=28, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_noche)

    for r, mat_an in ((1.55, mat_horizonte), (2.25, mat_zenith), (2.95, mat_violeta)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.013, major_segments=96, minor_segments=12, location=(0, 1.2, 0.018))
        bpy.context.active_object.data.materials.append(mat_an)

    # Tres portales de cristal líquido con contenido de interfaz real
    portales = [
        ("Portal_Zenith", (0.0, 1.40, 2.34), (math.radians(82), 0, 0), (1.42, 0.58, 0.055), mat_zenith, "zenith"),
        ("Portal_Horizonte", (-1.38, 0.88, 1.14), (math.radians(88), 0, math.radians(-26)), (1.18, 0.68, 0.055), mat_horizonte, "horizonte"),
        ("Portal_Logica", (1.38, 0.88, 1.14), (math.radians(88), 0, math.radians(26)), (1.18, 0.68, 0.055), mat_logica, "logica"),
    ]
    for nom, pos, rot, esc, mat_canto, zona in portales:
        # Placa principal de cristal
        bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rot)
        placa = bpy.context.active_object
        placa.name = nom
        placa.scale = esc
        mod = placa.modifiers.new("Bevel", "BEVEL")
        mod.width = 0.018
        mod.segments = 6
        bpy.ops.object.shade_smooth()
        placa.data.materials.append(mat_vidrio)

        # Capa interna con contenido de interfaz (glassmorphism) - ligeramente detrás de la placa
        offset_int = 0.012
        if zona == "zenith":
            # Zenith: panel de IA contextual con tarjetas apiladas
            for i in range(4):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0], pos[1] - 0.02, pos[2] - offset_int * (i + 1)), rotation=rot)
                panel = bpy.context.active_object
                panel.name = f"{nom}_UI_Card_{i}"
                panel.scale = (esc[0] * 0.82, esc[1] * 0.72, 0.008)
                panel.data.materials.append(mat_ui_panel)
                # Línea de acento superior
                bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0], pos[1] - 0.02 + esc[1] * 0.34, pos[2] - offset_int * (i + 1)), rotation=rot)
                acento = bpy.context.active_object
                acento.scale = (esc[0] * 0.78, 0.004, 0.008)
                acento.data.materials.append(mat_ui_acento)
        elif zona == "horizonte":
            # Horizonte: lienzo de creación con rejilla y herramientas
            for i in range(3):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0], pos[1] - 0.02, pos[2] - offset_int * (i + 1)), rotation=rot)
                panel = bpy.context.active_object
                panel.name = f"{nom}_UI_Canvas_{i}"
                panel.scale = (esc[0] * 0.85, esc[1] * 0.75, 0.008)
                panel.data.materials.append(mat_ui_panel)
                # Rejilla de puntos
                for gx in (-0.3, 0.0, 0.3):
                    for gy in (-0.2, 0.2):
                        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012, location=(pos[0] + gx * esc[0], pos[1] - 0.02 + gy * esc[1], pos[2] - offset_int * (i + 1) + 0.005))
                        punto = bpy.context.active_object
                        punto.data.materials.append(mat_ui_acento)
        else:  # logica
            # Lógica: panel de control con métricas y botones
            for i in range(3):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0], pos[1] - 0.02, pos[2] - offset_int * (i + 1)), rotation=rot)
                panel = bpy.context.active_object
                panel.name = f"{nom}_UI_Control_{i}"
                panel.scale = (esc[0] * 0.8, esc[1] * 0.7, 0.008)
                panel.data.materials.append(mat_ui_panel)
                # Barras de métricas
                for bx in (-0.35, 0.0, 0.35):
                    bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0] + bx * esc[0], pos[1] - 0.02, pos[2] - offset_int * (i + 1) + 0.005))
                    barra = bpy.context.active_object
                    barra.scale = (0.12, 0.25, 0.008)
                    barra.data.materials.append(mat_ui_acento if bx != 0 else mat_zenith)

        # Núcleo interno luminoso
        bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rot)
        lam = bpy.context.active_object
        lam.name = nom + "_nucleo"
        lam.scale = (esc[0] * 0.88, esc[1] * 0.80, esc[2] * 0.4)
        lam.data.materials.append(mat_nucleo_vidrio)

        _crear_marco_portal(nom + "_marco", pos, rot, esc[0], esc[1], mat_canto)

    # Nodos orbitando (reducidos, más integrados)
    for idx in range(12):
        ang = 2 * math.pi * idx / 12.0
        px = 2.0 * math.cos(ang)
        py = 1.2 + 1.0 * math.sin(ang)
        pz = 0.4 + 0.3 * math.sin(ang * 2)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.035, location=(px, py, pz))
        bpy.context.active_object.data.materials.append((mat_zenith, mat_horizonte, mat_violeta, mat_logica)[idx % 4])

    mira = bpy.data.objects.new("Mira_P07", None)
    mira.location = (0.0, 1.15, 1.46)
    sc.collection.objects.link(mira)

    luz_z = bpy.data.objects.new("Luz_Zenith_5600K", bpy.data.lights.new("Luz_Zenith_5600K", type="AREA"))
    luz_z.data.energy = 190
    luz_z.data.size = 2.6
    luz_z.data.color = (0.28, 0.62, 1.0)
    luz_z.location = (0.0, 0.8, 5.2)
    sc.collection.objects.link(luz_z)
    c = luz_z.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


def escena_mente_exocortex(spec: dict, poly_dir: str):
    """P08 · Exocórtex y Astraura desde el Zenith: red geodésica viva sin rostro ni ego."""
    sc = bpy.context.scene
    mat_suelo = crear_material_principled("suelo_p08", "#0A0F1D", roughness=0.11, metallic=0.22)
    mat_z = crear_material_principled("exo_zenith", "#007FFF", emission_hex="#007FFF", emission_strength=6.5)
    mat_h = crear_material_principled("exo_hor", "#10B981", emission_hex="#10B981", emission_strength=4.5)
    mat_l = crear_material_principled("exo_log", "#FFBF00", emission_hex="#FFBF00", emission_strength=4.5)
    mat_v = crear_material_principled("exo_vio", "#7C3AED", emission_hex="#7C3AED", emission_strength=4.0)

    bpy.ops.mesh.primitive_plane_add(size=28, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    zenith_top = Vector((0.0, 1.35, 2.55))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.14, location=zenith_top)
    bpy.context.active_object.data.materials.append(mat_z)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.38, minor_radius=0.012, major_segments=64, minor_segments=12, location=zenith_top)
    bpy.context.active_object.data.materials.append(mat_z)

    # Anillo de 9 nodos verificados conectados al Zenith en el borde
    pts = []
    for i in range(9):
        ang = 2 * math.pi * i / 9.0
        px = 1.65 * math.cos(ang)
        py = 1.25 + 1.05 * math.sin(ang)
        pz = 0.55 + 0.45 * math.cos(ang * 2)
        p = Vector((px, py, pz))
        pts.append(p)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.072, location=p)
        bpy.context.active_object.data.materials.append((mat_h, mat_l, mat_v)[i % 3])
        crear_capsula_silueta(f"exo_enlace_{i}", p, zenith_top, 0.008, 0.006, mat_z)
    for i in range(len(pts)):
        crear_capsula_silueta(f"exo_anillo_{i}", pts[i], pts[(i + 1) % len(pts)], 0.006, 0.006, mat_h)

    mira = bpy.data.objects.new("Mira_P08", None)
    mira.location = (0.0, 1.25, 1.35)
    sc.collection.objects.link(mira)
    return mira


def escena_mente_concilio(spec: dict, poly_dir: str):
    """P09 · El Concilio del Exocórtex (Acto V): 8 siluetas en anillo ontocrático hacia núcleo de cristal real (Transmission, cáusticas)."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("suelo_concilio", poly_dir, "plastered_wall_02", scale=0.25, fallback_hex="#182234")
    # Núcleo de cristal real: Transmission alto, IOR de diamante/vidrio, cáusticas, emisión interna
    mat_nucleo = crear_material_principled(
        "nucleo_cristal_real", "#007FFF",
        roughness=0.01, transmission=0.98, ior=1.65,
        emission_hex="#10B981", emission_strength=2.0,
        alpha=0.08
    )
    if hasattr(mat_nucleo, "use_raytrace_refraction"):
        mat_nucleo.use_raytrace_refraction = True
    if hasattr(mat_nucleo, "use_screen_refraction"):
        mat_nucleo.use_screen_refraction = True
    mat_anillo = crear_material_principled("aro_concilio", "#FFBF00", emission_hex="#FFBF00", emission_strength=4.5)

    bpy.ops.mesh.primitive_plane_add(size=28, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    centro = Vector((0.0, 1.35, 0.0))
    bpy.ops.mesh.primitive_torus_add(major_radius=1.85, minor_radius=0.025, major_segments=96, minor_segments=12, location=(centro.x, centro.y, 0.02))
    bpy.context.active_object.data.materials.append(mat_anillo)

    # Núcleo de cristal real: icosfera subdividida (no plana) con Subdivision Surface
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.35, location=(centro.x, centro.y, 1.35))
    nucleo = bpy.context.active_object
    nucleo.name = "Nucleo_Cristal_Concilio"
    bpy.ops.object.shade_smooth()
    mod_sub = nucleo.modifiers.new("Subdiv", "SUBSURF")
    mod_sub.levels = 2
    mod_sub.render_levels = 3
    nucleo.data.materials.append(mat_nucleo)

    # Anillos de resonancia concéntricos alrededor del núcleo
    for r_anillo, z_anillo in ((0.55, 1.2), (0.75, 1.35), (0.95, 1.5)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r_anillo, minor_radius=0.006, major_segments=64, minor_segments=8, location=(centro.x, centro.y, z_anillo))
        anillo = bpy.context.active_object
        mat_res = crear_material_principled(f"resonancia_{r_anillo}", "#10B981", emission_hex="#10B981", emission_strength=1.8, roughness=0.05)
        anillo.data.materials.append(mat_res)

    for i in range(8):
        ang = 2 * math.pi * i / 8.0
        sx = centro.x + 2.15 * math.cos(ang)
        sy = centro.y + 2.15 * math.sin(ang)
        rot_z = math.degrees(math.atan2(centro.y - sy, centro.x - sx)) - 90.0
        pose = "senalar" if i in (1, 5) else "pie"
        construir_maniqui(f"Concilio_{i + 1}", (sx, sy, 0.0), rot_z_deg=rot_z, pose=pose)

    mira = bpy.data.objects.new("Mira_P09", None)
    mira.location = (0.0, 1.35, 1.15)
    sc.collection.objects.link(mira)
    return mira


def escena_cierre_horizonte(spec: dict, poly_dir: str):
    """P10 · Horizonte abierto y primer gesto: terraza de madera en amanecer dorado (HDRI Poly Haven kiara_1_dawn), sol bajo, sombras largas."""
    sc = bpy.context.scene
    mat_suelo = aplicar_textura_pbr("deck_p10", poly_dir, "oak_veneer_01", scale=0.4, fallback_hex="#6D5139")
    mat_baranda = aplicar_textura_pbr("baranda_p10", poly_dir, "dark_wood", scale=0.6, fallback_hex="#4A3222")
    mat_farol = crear_material_principled("farol_p10", "#FFBF00", emission_hex="#FFBF00", emission_strength=6.0)

    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat_suelo)

    # Barandilla baja abierta dejando el centro amplio hacia el valle del HDRI
    for x_p in (-1.9, -0.95, 0.95, 1.9):
        crear_capsula_silueta(f"poste_{x_p}", Vector((x_p, 2.25, 0.0)), Vector((x_p, 2.25, 0.92)), 0.045, 0.045, mat_baranda)
    crear_capsula_silueta("pasamanos_p10", Vector((-2.1, 2.25, 0.94)), Vector((2.1, 2.25, 0.94)), 0.038, 0.038, mat_baranda)

    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (-1.15, 1.25, 0.0), altura_objetivo=None, rot_deg=(0, 0, 20), etiqueta="Silla_Terraza_1")
    importar_modelo_polyhaven(poly_dir, "WoodenChair_01", (1.15, 1.25, 0.0), altura_objetivo=None, rot_deg=(0, 0, -20), etiqueta="Silla_Terraza_2")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (-1.75, 1.85, 0.0), altura_objetivo=None, etiqueta="Planta_Terraza_1")
    importar_modelo_polyhaven(poly_dir, "potted_plant_01", (1.75, 1.85, 0.0), altura_objetivo=None, rot_deg=(0, 0, 75), etiqueta="Planta_Terraza_2")

    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(-1.9, 2.25, 1.05))
    bpy.context.active_object.data.materials.append(mat_farol)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(1.9, 2.25, 1.05))
    bpy.context.active_object.data.materials.append(mat_farol)

    mira = bpy.data.objects.new("Mira_P10", None)
    mira.location = (0.0, 1.85, 1.25)
    sc.collection.objects.link(mira)
    # Sol de amanecer: elevación muy baja (8-12°) para sombras muy largas, color 3600K
    sol = bpy.data.objects.new("Sol_Amanecer_3600K", bpy.data.lights.new("Sol_Amanecer_3600K", type="SUN"))
    sol.data.energy = 3.5
    sol.data.angle = math.radians(4.0)
    sol.data.color = kelvin_rgb(3600)
    # Elevación ~10° (amanecer), azimut desde el este-noreste
    sol.rotation_euler = (math.radians(80), math.radians(5), math.radians(-20))
    sc.collection.objects.link(sol)
    # Luz de relleno muy suave desde el horizonte opuesto
    fill = bpy.data.objects.new("Fill_Amanecer_2800K", bpy.data.lights.new("Fill_Amanecer_2800K", type="AREA"))
    fill.data.energy = 60
    fill.data.size = 4.0
    fill.data.color = kelvin_rgb(2800)
    fill.location = (0.0, -5.0, 1.0)
    sc.collection.objects.link(fill)
    c = fill.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    return mira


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


def animar_camara_rig(cam, mira, mov: str, total_frames: int):
    p0 = cam.location.copy()
    d = mira.location - p0
    cam.keyframe_insert("location", frame=1)
    if mov == "dolly_in":
        cam.location = p0 + d * 0.14
    elif mov == "crane_up":
        cam.location = Vector((p0.x + 0.18, p0.y + 0.55, p0.z + 0.65))
    elif mov == "orbit_sutil":
        for i, f in enumerate((1, max(2, total_frames // 2), total_frames)):
            t = i / 2.0
            cam.location = Vector((p0.x + 0.28 * math.sin(t * math.pi), p0.y + 0.18 * t, p0.z + 0.08 * math.sin(t * math.pi)))
            cam.keyframe_insert("location", frame=f)
        return
    cam.keyframe_insert("location", frame=total_frames)


def construir_camara(nombre: str, cfg: dict, mira, lens_def: float = 35.0):
    sc = bpy.context.scene
    cam = bpy.data.objects.new(nombre, bpy.data.cameras.new(nombre))
    cam.data.lens = float(cfg.get("lente_mm") or lens_def)
    cam.data.shift_y = float(cfg.get("shift_y") or 0.0)
    cam.location = v3(cfg.get("pos"), (0.0, -2.5, 1.3))
    sc.collection.objects.link(cam)
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    if cfg.get("fstop"):
        cam.data.dof.use_dof = True
        cam.data.dof.focus_object = mira
        cam.data.dof.aperture_fstop = float(cfg["fstop"])
    return cam


def render_stills_y_animatica(sc, cam, nombre_fmt: str, W: int, H: int, salida: str, total_frames: int, samples_still: int, samples_anim: int):
    sc.camera = cam
    sc.render.resolution_x = W
    sc.render.resolution_y = H
    stills_dir = os.path.join(salida, "fotogramas")
    os.makedirs(stills_dir, exist_ok=True)
    if hasattr(sc, "eevee") and hasattr(sc.eevee, "taa_render_samples"):
        sc.eevee.taa_render_samples = samples_still

    for etiqueta, frame in (("inicio", 1), ("medio", max(1, total_frames // 2)), ("final", total_frames)):
        sc.frame_set(frame)
        sc.render.filepath = os.path.join(stills_dir, f"{nombre_fmt}_{etiqueta}.png")
        bpy.ops.render.render(write_still=True)

    # Cuadros de animática ligera en ambos formatos
    anim_w, anim_h = (540, 960) if H > W else (960, 540)
    sc.render.resolution_x, sc.render.resolution_y = anim_w, anim_h
    if hasattr(sc, "eevee") and hasattr(sc.eevee, "taa_render_samples"):
        sc.eevee.taa_render_samples = samples_anim
    cuadros_dir = os.path.join(salida, f"cuadros_{nombre_fmt}")
    os.makedirs(cuadros_dir, exist_ok=True)
    sc.render.filepath = os.path.join(cuadros_dir, "c_")
    bpy.ops.render.render(animation=True)


def main(argv: list[str]):
    spec_ruta, salida, poly_dir = argv[0], argv[1], argv[2]
    spec = json.load(open(spec_ruta, encoding="utf-8"))
    t0 = time.time()
    os.makedirs(salida, exist_ok=True)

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
    animar_camara_rig(cam_16x9, mira, str((spec.get("camara") or {}).get("mov") or "dolly_in"), total_frames)
    animar_camara_rig(cam_9x16, mira, str((spec.get("camara_9x16") or {}).get("mov") or "dolly_in"), total_frames)

    blend_out = os.path.join(salida, "escena_v2.blend")
    sc.camera = cam_16x9
    bpy.ops.wm.save_as_mainfile(filepath=blend_out, compress=True)

    render_stills_y_animatica(sc, cam_16x9, "16x9", 1280, 720, salida, total_frames, samples_still=16, samples_anim=8)
    render_stills_y_animatica(sc, cam_9x16, "9x16", 720, 1280, salida, total_frames, samples_still=16, samples_anim=8)

    info = {
        "escena": spec.get("escena"),
        "preset": preset,
        "motor": sc.render.engine,
        "blender": bpy.app.version_string,
        "fotogramas": total_frames,
        "fps": fps,
        "hdri": spec.get("hdri"),
        "camaras": ["CAM_16x9", "CAM_9x16"],
        "segundos": round(time.time() - t0, 2),
    }
    json.dump(info, open(os.path.join(salida, "informe.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
