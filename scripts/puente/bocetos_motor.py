"""Motor de bocetos de MetaGenesis (Blender sin pantalla). Corre DENTRO de Blender:

    blender -b --factory-startup -P bocetos_motor.py -- escena.json carpeta_salida [hdri.hdr]

Construye la escena a partir de una ESPECIFICACIÓN (datos, nunca código de un modelo): cámara con su lente y movimiento,
luz por temperatura Kelvin (y HDRI de Poly Haven si lo hay), fondo, elementos con material (color de la marca, metal,
rugosidad, emisión, vidrio) y animación; renderiza la animática (PNG por fotograma) y guarda el .blend. Lo deja en
`carpeta_salida`: `cuadros/c_0001.png…`, `escena.blend`, `informe.json`. El montaje a MP4 y la hoja de contactos los hace
el taller con ffmpeg y Pillow. Escrito por la dirección (01-12) para que los bocetos no dependan de guiones bpy generados
por modelos (llegaban cortados y ejecutar código ajeno no es seguro)."""
import json
import math
import os
import sys
import time

import bpy  # noqa: E402  (solo existe dentro de Blender)

KELVIN = {1900: (1.0, 0.51, 0.16), 2700: (1.0, 0.65, 0.4), 3000: (1.0, 0.71, 0.48), 3500: (1.0, 0.78, 0.6),
          4000: (1.0, 0.84, 0.71), 5000: (1.0, 0.93, 0.87), 5600: (1.0, 0.96, 0.93), 6500: (1.0, 1.0, 1.0),
          8000: (0.86, 0.9, 1.0), 10000: (0.79, 0.85, 1.0)}
FORMAS = {"cubo", "esfera", "cilindro", "cono", "toro", "anillo", "plano", "icosfera", "domo", "columna", "texto"}


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def color(h, a=1.0):
    h = str(h or "#808080").lstrip("#")
    if len(h) != 6:
        h = "808080"
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (lin(r), lin(g), lin(b), a)


def kelvin(k):
    k = int(k or 5600)
    return KELVIN[min(KELVIN, key=lambda x: abs(x - k))]


def v3(x, defecto):
    try:
        return tuple(float(a) for a in x[:3]) if x and len(x) >= 3 else defecto
    except (TypeError, ValueError):
        return defecto


def material(nombre, m):
    m = m or {}
    mat = bpy.data.materials.new(nombre)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get("Principled BSDF")
    if p is None:
        return mat
    entradas = p.inputs

    def poner(clave, valor):
        if clave in entradas:
            try:
                entradas[clave].default_value = valor
            except Exception:
                pass
    poner("Base Color", color(m.get("color")))
    poner("Metallic", float(m.get("metal") or 0))
    poner("Roughness", float(m.get("rugosidad") if m.get("rugosidad") is not None else 0.5))
    if m.get("emision"):
        poner("Emission Color", color(m.get("color")))
        poner("Emission Strength", float(m["emision"]))
    alfa = float(m["alfa"]) if m.get("alfa") is not None else None
    if m.get("vidrio"):
        # Vidrio que se lee en un boceto: transmisión con refracción por rayos y algo de transparencia mezclada (un casquete
        # abierto con solo transmisión salía negro en Eevee).
        poner("Transmission Weight", 1.0)
        poner("Roughness", 0.04)
        poner("IOR", 1.2)
        alfa = 0.3 if alfa is None else alfa
        for attr, valor in (("use_raytrace_refraction", True), ("use_screen_refraction", True)):
            if hasattr(mat, attr):
                setattr(mat, attr, valor)
    if alfa is not None and alfa < 1:
        poner("Alpha", alfa)
        for attr, valor in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            if hasattr(mat, attr):
                try:
                    setattr(mat, attr, valor)
                except Exception:
                    pass
    return mat


def forma(tipo, e):
    ops = bpy.ops.mesh
    if tipo == "cubo":
        ops.primitive_cube_add(size=1)
    elif tipo in ("esfera", "domo"):
        ops.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.5)
        if tipo == "domo":
            ob = bpy.context.active_object
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="DESELECT")
            bpy.ops.object.mode_set(mode="OBJECT")
            for v in ob.data.vertices:
                v.select = v.co.z < -1e-4
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.delete(type="VERT")
            bpy.ops.object.mode_set(mode="OBJECT")
    elif tipo in ("cilindro", "columna"):
        ops.primitive_cylinder_add(vertices=48, radius=0.5, depth=1)
    elif tipo == "cono":
        ops.primitive_cone_add(vertices=48, radius1=0.5, depth=1)
    elif tipo in ("toro", "anillo"):
        ops.primitive_torus_add(major_radius=0.5, minor_radius=0.03 if tipo == "anillo" else 0.15,
                                major_segments=64, minor_segments=16)
    elif tipo == "plano":
        ops.primitive_plane_add(size=1)
    elif tipo == "icosfera":
        ops.primitive_ico_sphere_add(subdivisions=2, radius=0.5)
    elif tipo == "texto":
        cur = bpy.data.curves.new("texto", type="FONT")
        cur.body = str(e.get("texto") or "StarSeed")[:80]
        cur.align_x, cur.extrude, cur.size = "CENTER", 0.02, 0.5
        ob = bpy.data.objects.new("texto", cur)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        return ob
    ob = bpy.context.active_object
    if tipo != "plano" and tipo != "texto":
        try:
            bpy.ops.object.shade_smooth()
        except Exception:
            pass
    return ob


def animar(ob, an, fps, total):
    if not an:
        return
    tipo = an.get("tipo")
    f0 = 1 + int(float(an.get("inicio_s") or 0) * fps)
    f1 = max(f0 + 1, min(total, 1 + int(float(an.get("fin_s") or (total / fps)) * fps)))
    if tipo == "girar":
        ob.keyframe_insert("rotation_euler", frame=f0)
        ob.rotation_euler.z += math.radians(float(an.get("grados") or 360))
        ob.keyframe_insert("rotation_euler", frame=f1)
    elif tipo == "flotar":
        z = ob.location.z
        for k, f in enumerate(range(f0, f1 + 1, max(1, (f1 - f0) // 4))):
            ob.location.z = z + (0.06 if k % 2 else 0.0)
            ob.keyframe_insert("location", frame=f)
        ob.location.z = z
    elif tipo in ("crecer", "aparecer"):
        s = tuple(ob.scale)
        ob.scale = (0.001, 0.001, 0.001)
        ob.keyframe_insert("scale", frame=f0)
        ob.scale = s
        ob.keyframe_insert("scale", frame=f1 if tipo == "crecer" else min(f1, f0 + int(fps * 0.6)))
    elif tipo == "latir":
        s = tuple(ob.scale)
        for k, f in enumerate(range(f0, f1 + 1, max(1, fps // 2))):
            fac = 1.07 if k % 2 else 1.0
            ob.scale = tuple(x * fac for x in s)
            ob.keyframe_insert("scale", frame=f)
        ob.scale = s


def mover_camara(cam, mira, mov, total):
    p0 = cam.location.copy()
    d = mira.location - p0
    cam.keyframe_insert("location", frame=1)
    if mov in ("dolly_in", "push"):
        cam.location = p0 + d * (0.25 if mov == "dolly_in" else 0.12)
    elif mov == "dolly_out":
        cam.location = p0 - d * 0.25
    elif mov == "crane_up":
        cam.location = (p0.x, p0.y, p0.z + max(0.8, d.length * 0.3))
    elif mov == "orbit":
        r = math.hypot(p0.x - mira.location.x, p0.y - mira.location.y)
        a0 = math.atan2(p0.y - mira.location.y, p0.x - mira.location.x)
        for i, f in enumerate((1, total // 3, 2 * total // 3, total)):
            a = a0 + math.radians(35) * i / 3
            cam.location = (mira.location.x + r * math.cos(a), mira.location.y + r * math.sin(a), p0.z)
            cam.keyframe_insert("location", frame=max(1, f))
        return
    elif mov == "pan":
        mira.keyframe_insert("location", frame=1)
        mira.location.x += d.length * 0.3
        mira.keyframe_insert("location", frame=total)
        return
    else:
        return
    cam.keyframe_insert("location", frame=total)


def main(argv):
    spec_ruta, salida = argv[0], argv[1]
    hdri = argv[2] if len(argv) > 2 and argv[2] else None
    spec = json.load(open(spec_ruta, encoding="utf-8"))
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    fps = int(spec.get("fps") or 24)
    total = max(24, int(float(spec.get("duracion_s") or 5) * fps))
    vertical = str(spec.get("formato") or "16:9") == "9:16"
    sc.render.resolution_x, sc.render.resolution_y = (540, 960) if vertical else (960, 540)
    sc.render.fps, sc.frame_start, sc.frame_end = fps, 1, total
    ids = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    sc.render.engine = next((m for m in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT") if m in ids), "BLENDER_WORKBENCH")
    if hasattr(sc, "eevee") and hasattr(sc.eevee, "taa_render_samples"):
        sc.eevee.taa_render_samples = int(spec.get("muestras") or 16)
    if hasattr(sc, "eevee") and hasattr(sc.eevee, "use_raytracing"):
        sc.eevee.use_raytracing = True
    try:
        sc.view_settings.view_transform = "AgX"
    except Exception:
        pass
    sc.render.image_settings.file_format = "PNG"
    # Mundo: HDRI de Poly Haven si está; si no, el color de fondo de la fase
    mundo = bpy.data.worlds.new("mundo")
    sc.world = mundo
    mundo.use_nodes = True
    fondo = mundo.node_tree.nodes.get("Background")
    if hdri and os.path.exists(hdri) and fondo is not None:
        env = mundo.node_tree.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri)
        mundo.node_tree.links.new(env.outputs["Color"], fondo.inputs["Color"])
        fondo.inputs["Strength"].default_value = float((spec.get("luz") or {}).get("hdri_fuerza") or 0.6)
    elif fondo is not None:
        fondo.inputs["Color"].default_value = color(spec.get("fondo") or "#0A0F1D")
        fondo.inputs["Strength"].default_value = 1.0
    # Luz principal por temperatura de color y una de relleno
    luz = spec.get("luz") or {}
    sol = bpy.data.objects.new("luz_clave", bpy.data.lights.new("luz_clave", type="AREA"))
    sol.data.energy = 1200 * float(luz.get("intensidad") or 1.0)
    sol.data.size = 3
    sol.data.color = kelvin(luz.get("kelvin"))
    sol.location = v3(luz.get("pos"), (3.0, -3.0, 4.0))
    sc.collection.objects.link(sol)
    relleno = bpy.data.objects.new("luz_relleno", bpy.data.lights.new("luz_relleno", type="AREA"))
    relleno.data.energy, relleno.data.size = 450 * float(luz.get("intensidad") or 1.0), 4
    relleno.data.color = kelvin(luz.get("relleno_kelvin") or 6500)
    relleno.location = (-4.0, -2.0, 2.5)
    sc.collection.objects.link(relleno)
    mira = bpy.data.objects.new("mira", None)
    cam_spec = spec.get("camara") or {}
    mira.location = v3(cam_spec.get("mira"), (0.0, 0.0, 0.8))
    sc.collection.objects.link(mira)
    for luz_ob in (sol, relleno):
        c = luz_ob.constraints.new("TRACK_TO")
        c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    # Elementos
    hechos = 0
    for i, e in enumerate((spec.get("elementos") or [])[:60]):
        tipo = str(e.get("tipo") or "cubo").lower()
        if tipo not in FORMAS:
            tipo = "cubo"
        ob = forma(tipo, e)
        ob.name = str(e.get("nombre") or "%s_%02d" % (tipo, i))[:60]
        ob.location = v3(e.get("pos"), (0.0, 0.0, 0.5))
        ob.scale = v3(e.get("escala"), (1.0, 1.0, 1.0))
        ob.rotation_euler = tuple(math.radians(a) for a in v3(e.get("rot"), (0.0, 0.0, 0.0)))
        if ob.data is not None and hasattr(ob.data, "materials"):
            ob.data.materials.append(material(ob.name + "_mat", e.get("material")))
        animar(ob, e.get("anim"), fps, total)
        hechos += 1
    # Cámara
    cam = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
    cam.data.lens = float(cam_spec.get("lente_mm") or 35)
    cam.location = v3(cam_spec.get("pos"), (0.0, -6.0, 1.6))
    sc.collection.objects.link(cam)
    sc.camera = cam
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = mira, "TRACK_NEGATIVE_Z", "UP_Y"
    if cam_spec.get("f"):
        cam.data.dof.use_dof = True
        cam.data.dof.focus_object = mira
        cam.data.dof.aperture_fstop = float(cam_spec["f"])
    mover_camara(cam, mira, str(cam_spec.get("movimiento") or "static"), total)
    # Render de la animática y .blend
    os.makedirs(os.path.join(salida, "cuadros"), exist_ok=True)
    sc.render.filepath = os.path.join(salida, "cuadros", "c_")
    bpy.ops.render.render(animation=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(salida, "escena.blend"), compress=True)
    json.dump({"escena": spec.get("escena"), "motor": sc.render.engine, "fotogramas": total, "fps": fps,
               "elementos": hechos, "hdri": bool(hdri), "segundos": round(time.time() - t0, 1),
               "blender": bpy.app.version_string}, open(os.path.join(salida, "informe.json"), "w"), ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
