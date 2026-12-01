# -*- coding: utf-8 -*-
"""Blender en la malla: renderizado sin pantalla y distribución de trabajos.

Renderiza sin pantalla (blender -b escena.blend -P guion.py) los fotogramas inicio/fin
1920×1080 y la animática de cada escena del paquete (HGF1129E). EEVEE o Cycles GPU en la
Mac, Cycles CPU en Linux. Elige nodo por capacidad y carga. Guarda en 03 Bocetos Blender.
"""
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


@dataclass
class ResultadoRender:
    estado: str  # "completado" | "error"
    nodo: str
    archivos: List[str]
    error: Optional[str] = None
    duracion_seg: float = 0.0


def cargar_capacidades_nodos(ruta: str = "") -> Dict[str, Any]:
    """Carga el registro de capacidades de nodos."""
    if not ruta:
        ruta = os.path.expanduser("~/.starseed/capacidades-nodos.json")
    if not os.path.exists(ruta):
        return {}
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return {}


def seleccionar_nodo(
    nodos: Dict[str, Any],
    ram_minima_gb: float = 3.0,
    preferir_gpu: bool = False
) -> Optional[str]:
    """Selecciona el mejor nodo para renderizar.

    Criterios:
    1. Debe tener Blender instalado
    2. Debe tener RAM libre >= ram_minima_gb
    3. Prefiere GPU (Metal en macOS, CUDA en Linux)
    4. Elige el que más RAM libre tenga
    """
    candidatos = []

    for nodo_id, info in nodos.items():
        # Debe tener Blender
        if "blender" not in info:
            continue
        # Debe tener RAM suficiente
        ram = info.get("ram_libre_gb", 0)
        if ram < ram_minima_gb:
            continue

        # Puntuación base: RAM libre
        puntuacion = ram

        # Bonus por GPU compatible
        if preferir_gpu:
            gpu = info.get("gpu", "").lower()
            so_nodo = info.get("so", "").lower()
            if so_nodo == "darwin" and "metal" in gpu:
                puntuacion += 10
            elif so_nodo == "linux" and ("cuda" in gpu or "nvidia" in gpu):
                puntuacion += 10

        candidatos.append((puntuacion, nodo_id))

    if not candidatos:
        return None

    # Ordenar por puntuación descendente
    candidatos.sort(reverse=True)
    return candidatos[0][1]


def obtener_ruta_blender_nodo(nodo_id: str, nodos: Dict[str, Any]) -> Optional[str]:
    """Obtiene la ruta de Blender del nodo elegido.
    
    Devuelve None si el nodo no tiene Blender registrado.
    """
    info = nodos.get(nodo_id, {})
    blender_info = info.get("blender", {})
    return blender_info.get("ruta") if isinstance(blender_info, dict) else None


def _sanitizar_ruta_comando(ruta: str) -> str:
    """Sanitiza una ruta para usarse en comandos shell (SSH, rsync, etc.).
    
    Reglas estrictas:
    - Solo permite caracteres seguros: alfanuméricos, /, _, -, ., ~
    - No permite espacios, comillas, ;, |, &, $, (), <, >, etc.
    - Lanza ValueError si detecta caracteres peligrosos
    """
    if not ruta:
        return ruta
    
    if not isinstance(ruta, str):
        raise ValueError(f"Ruta de Blender debe ser string, recibido: {type(ruta)}")
    
    if not re.match(r"^[\w/_.~-]+$", ruta):
        raise ValueError(f"Ruta de Blender insegura para comando: contiene caracteres prohibidos: {ruta}")
    
    return ruta


def _sanitizar_ruta(ruta: str) -> str:
    """Sanitiza una ruta para evitar inyección de código en script Python.

    Reglas:
    - No permite comillas dobles, simples, backticks
    - No permite punto y coma, nueva línea
    - No permite $(), ``, ${}
    - Permite # para patrones de frame (####)
    - Solo permite caracteres seguros: alfanuméricos, /, _, -, ., #, espacio
    """
    # Caracteres peligrosos
    patrones_peligrosos = [
        r'["\'`]',           # Comillas
        r";",                # Separador de comandos
        r"\n|\r",            # Saltos de línea
        r"\$\(|\`|\$\{",     # Subshell / interpolación
        r"import\s+",        # import Python
        r"exec\s*\(",        # exec()
        r"eval\s*\(",        # eval()
        r"__import__",       # __import__()
        r"subprocess",       # subprocess
        r"os\.system",       # os.system
    ]

    for patron in patrones_peligrosos:
        if re.search(patron, ruta, re.IGNORECASE):
            raise ValueError(f"Ruta insegura detectada: contiene patrones prohibidos ({patron})")

    # Validar que solo contenga caracteres seguros (incluye # para frames y ~ para el home)
    if not re.match(r"^[\w\s/_.#~\-]+$", ruta):
        raise ValueError(f"Ruta insegura: contiene caracteres no permitidos: {ruta}")

    return ruta


def generar_script_blender(
    escena_blend: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    motor: str,
    resolucion: Tuple[int, int] = (1920, 1080),
    samples: int = 64,
    usar_gpu: bool = True
) -> str:
    """Genera script Python para Blender (seguro, sin interpolación directa)."""
    # Sanitizar todas las rutas
    escena_blend = _sanitizar_ruta(escena_blend)
    salida = _sanitizar_ruta(salida)

    # Validar motor
    motores_validos = ["EEVEE", "CYCLES", "WORKBENCH"]
    if motor not in motores_validos:
        raise ValueError(f"Motor no válido: {motor}. Use: {', '.join(motores_validos)}")

    # Los números se interpolan en el script: solo enteros reales, nunca cadenas
    # que puedan colarse en el código de Blender.
    for nombre, valor in (("frame_inicio", frame_inicio), ("frame_fin", frame_fin),
                          ("samples", samples)):
        if not isinstance(valor, int) or isinstance(valor, bool):
            raise ValueError(f"{nombre} debe ser un entero, recibido: {valor!r}")

    # Validar resolución (cada eje debe ser un entero)
    if not all(isinstance(v, int) and not isinstance(v, bool) for v in resolucion):
        raise ValueError(f"Resolución inválida: {resolucion}")
    if not (64 <= resolucion[0] <= 7680 and 64 <= resolucion[1] <= 4320):
        raise ValueError(f"Resolución fuera de rango: {resolucion}")

    # Validar frames
    if frame_inicio < 1 or frame_fin < frame_inicio:
        raise ValueError(f"Frames inválidos: inicio={frame_inicio}, fin={frame_fin}")

    # Usar repr() para escapar correctamente las cadenas en el script
    script = f"""
import bpy
import os

# Configuración de escena
bpy.context.scene.frame_start = {frame_inicio}
bpy.context.scene.frame_end = {frame_fin}
bpy.context.scene.render.engine = {repr(motor)}
bpy.context.scene.render.resolution_x = {resolucion[0]}
bpy.context.scene.render.resolution_y = {resolucion[1]}
bpy.context.scene.render.resolution_percentage = 100
bpy.context.scene.render.image_settings.file_format = 'PNG'
bpy.context.scene.render.image_settings.color_mode = 'RGBA'
bpy.context.scene.render.image_settings.compression = 15
bpy.context.scene.render.filepath = {repr(salida)}

# Configuración de motor
"""
    if motor == "CYCLES":
        script += f"""
bpy.context.scene.cycles.samples = {samples}
bpy.context.scene.cycles.use_denoising = True
"""
        if usar_gpu:
            script += """
# Intentar usar GPU
try:
    bpy.context.preferences.addons['cycles'].preferences.compute_device_type = 'CUDA'
    bpy.context.scene.cycles.device = 'GPU'
    for device in bpy.context.preferences.addons['cycles'].preferences.devices:
        device.use = True
except Exception:
    pass  # Fallback a CPU
"""
    elif motor == "EEVEE":
        script += f"""
bpy.context.scene.eevee.taa_render_samples = {samples}
bpy.context.scene.eevee.use_ssr = True
bpy.context.scene.eevee.use_ssr_refraction = True
"""

    script += f"""
# Cargar archivo
bpy.ops.wm.open_mainfile(filepath={repr(escena_blend)})

# Renderizar animación
bpy.ops.render.render(animation=True, write_still=True)
"""

    return script


def _ejecutar_comando(
    comando: List[str],
    timeout: int = 3600,
    cwd: Optional[str] = None,
    input_data: Optional[str] = None
) -> subprocess.CompletedProcess:
    """Ejecuta un comando y devuelve el resultado."""
    kwargs = {
        "capture_output": True,
        "text": True,
        "timeout": timeout,
        "cwd": cwd
    }
    if input_data is not None:
        kwargs["input"] = input_data
    return subprocess.run(comando, **kwargs)


def ejecutar_render(
    nodo_id: str,
    escena_blend: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    motor: str = "CYCLES",
    resolucion: Tuple[int, int] = (1920, 1080),
    metodo_remoto: str = "ssh",
    ruta_blender_remota: str = "blender"
) -> Dict[str, Any]:
    """Ejecuta el render en el nodo especificado.

    IMPORTANTE: Si nodo_id != "local", ejecuta en el nodo remoto vía SSH/rsync.
    NO ejecuta blender en la máquina local salvo que nodo_id == "local".
    """
    inicio = time.time()

    if nodo_id == "local":
        return _ejecutar_render_local(
            escena_blend, frame_inicio, frame_fin, salida, motor, resolucion
        )

    if metodo_remoto == "ssh":
        return _ejecutar_render_ssh(
            nodo_id, escena_blend, frame_inicio, frame_fin, salida,
            motor, resolucion, ruta_blender_remota
        )
    elif metodo_remoto == "rsync+ssh":
        return _ejecutar_render_rsync_ssh(
            nodo_id, escena_blend, frame_inicio, frame_fin, salida,
            motor, resolucion, ruta_blender_remota
        )
    else:
        return {
            "estado": "error",
            "nodo": nodo_id,
            "archivos": [],
            "error": f"Método remoto no soportado: {metodo_remoto}",
            "duracion_seg": time.time() - inicio
        }


def _ejecutar_render_local(
    escena_blend: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    motor: str,
    resolucion: Tuple[int, int]
) -> Dict[str, Any]:
    """Ejecuta render en local (solo para nodo_id == 'local')."""
    inicio = time.time()
    script = generar_script_blender(escena_blend, frame_inicio, frame_fin, salida, motor, resolucion)

    # Detectar blender local
    ruta_blender = shutil.which("blender")
    if not ruta_blender:
        rutas_comunes = [
            "/Applications/Blender.app/Contents/MacOS/Blender",
            "/usr/bin/blender",
            "/opt/blender/blender",
        ]
        for r in rutas_comunes:
            if os.path.exists(r):
                ruta_blender = r
                break

    if not ruta_blender:
        return {
            "estado": "error",
            "nodo": "local",
            "archivos": [],
            "error": "Blender no encontrado en local",
            "duracion_seg": time.time() - inicio
        }

    try:
        resultado = _ejecutar_comando([ruta_blender, "-b", "-P", "-"], input_data=script)
        if resultado.returncode != 0:
            return {
                "estado": "error",
                "nodo": "local",
                "archivos": [],
                "error": f"Blender falló: {resultado.stderr}",
                "duracion_seg": time.time() - inicio
            }

        # Buscar archivos generados
        archivos = _buscar_archivos_salida(salida)
        return {
            "estado": "completado",
            "nodo": "local",
            "archivos": archivos,
            "duracion_seg": time.time() - inicio
        }
    except subprocess.TimeoutExpired:
        return {
            "estado": "error",
            "nodo": "local",
            "archivos": [],
            "error": "Timeout en render local",
            "duracion_seg": time.time() - inicio
        }
    except Exception as e:
        return {
            "estado": "error",
            "nodo": "local",
            "archivos": [],
            "error": str(e),
            "duracion_seg": time.time() - inicio
        }


def _ejecutar_render_ssh(
    nodo_id: str,
    escena_blend: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    motor: str,
    resolucion: Tuple[int, int],
    ruta_blender_remota: str
) -> Dict[str, Any]:
    """Ejecuta render en nodo remoto vía SSH.
    
    Sanitiza la ruta de Blender para evitar inyección de comandos.
    """
    inicio = time.time()
    script = generar_script_blender(escena_blend, frame_inicio, frame_fin, salida, motor, resolucion)

    # Sanitizar ruta de Blender para evitar inyección en comando SSH
    ruta_blender_remota = _sanitizar_ruta_comando(ruta_blender_remota)

    # Escapar script para SSH (base64)
    import base64
    script_b64 = base64.b64encode(script.encode()).decode()

    comando = [
        "ssh", nodo_id,
        f"echo {script_b64} | base64 -d | {ruta_blender_remota} -b -P -"
    ]

    try:
        resultado = _ejecutar_comando(comando, timeout=7200)
        if resultado.returncode != 0:
            return {
                "estado": "error",
                "nodo": nodo_id,
                "archivos": [],
                "error": f"SSH/Blender falló: {resultado.stderr}",
                "duracion_seg": time.time() - inicio
            }

        # En SSH, los archivos están en el nodo remoto
        # Se necesitaría rsync/scp para traerlos (ver rsync+ssh)
        return {
            "estado": "completado",
            "nodo": nodo_id,
            "archivos": [],  # Archivos en remoto
            "duracion_seg": time.time() - inicio
        }
    except subprocess.TimeoutExpired:
        return {
            "estado": "error",
            "nodo": nodo_id,
            "archivos": [],
            "error": "Timeout en render remoto SSH",
            "duracion_seg": time.time() - inicio
        }
    except Exception as e:
        return {
            "estado": "error",
            "nodo": nodo_id,
            "archivos": [],
            "error": str(e),
            "duracion_seg": time.time() - inicio
        }


def _ejecutar_render_rsync_ssh(
    nodo_id: str,
    escena_blend: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    motor: str,
    resolucion: Tuple[int, int],
    ruta_blender_remota: str
) -> Dict[str, Any]:
    """Ejecuta render en nodo remoto: rsync escena -> SSH render -> rsync resultados."""
    inicio = time.time()

    # Sanitizar ruta de Blender para evitar inyección en comando SSH
    ruta_blender_remota = _sanitizar_ruta_comando(ruta_blender_remota)

    # Directorio remoto temporal
    remoto_dir = f"~/starseed-render-{int(time.time())}"
    remoto_escena = f"{remoto_dir}/escena.blend"
    remoto_salida_dir = f"{remoto_dir}/output"
    remoto_script = f"{remoto_dir}/render.py"

    try:
        # 1. Crear directorio remoto
        _ejecutar_comando(["ssh", nodo_id, f"mkdir -p {remoto_dir} {remoto_salida_dir}"])

        # 2. Copiar escena con rsync
        _ejecutar_comando(["rsync", "-avz", escena_blend, f"{nodo_id}:{remoto_escena}"])

        # 3. Generar y copiar script
        script = generar_script_blender(remoto_escena, frame_inicio, frame_fin,
                                         f"{remoto_salida_dir}/frame_####.png", motor, resolucion)
        with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False) as f:
            f.write(script)
            script_local = f.name
        try:
            _ejecutar_comando(["rsync", "-avz", script_local, f"{nodo_id}:{remoto_script}"])
        finally:
            os.unlink(script_local)

        # 4. Ejecutar render en remoto
        resultado = _ejecutar_comando([
            "ssh", nodo_id, f"{ruta_blender_remota} -b -P {remoto_script}"
        ], timeout=7200)

        if resultado.returncode != 0:
            return {
                "estado": "error",
                "nodo": nodo_id,
                "archivos": [],
                "error": f"Render remoto falló: {resultado.stderr}",
                "duracion_seg": time.time() - inicio
            }

        # 5. Traer resultados con rsync
        local_output = os.path.dirname(salida)
        os.makedirs(local_output, exist_ok=True)
        _ejecutar_comando(["rsync", "-avz", f"{nodo_id}:{remoto_salida_dir}/", local_output])

        # 6. Limpiar remoto
        _ejecutar_comando(["ssh", nodo_id, f"rm -rf {remoto_dir}"])

        archivos = _buscar_archivos_salida(salida)
        return {
            "estado": "completado",
            "nodo": nodo_id,
            "archivos": archivos,
            "duracion_seg": time.time() - inicio
        }
    except subprocess.TimeoutExpired:
        return {
            "estado": "error",
            "nodo": nodo_id,
            "archivos": [],
            "error": "Timeout en render rsync+SSH",
            "duracion_seg": time.time() - inicio
        }
    except Exception as e:
        return {
            "estado": "error",
            "nodo": nodo_id,
            "archivos": [],
            "error": str(e),
            "duracion_seg": time.time() - inicio
        }


def _buscar_archivos_salida(patron_salida: str) -> List[str]:
    """Busca archivos generados según el patrón de salida."""
    directorio = os.path.dirname(patron_salida) or "."
    if not os.path.exists(directorio):
        return []

    # Extraer prefijo y sufijo del patrón (ej: /out/frame_####.png -> prefijo=frame_, sufijo=.png)
    nombre = os.path.basename(patron_salida)
    match = re.match(r"(.+?)#+(.+)", nombre)
    if match:
        prefijo, sufijo = match.groups()
    else:
        prefijo, sufijo = nombre, ""

    archivos = []
    for f in sorted(os.listdir(directorio)):
        if f.startswith(prefijo) and (not sufijo or f.endswith(sufijo)):
            archivos.append(os.path.join(directorio, f))

    return archivos


def procesar_paquete_escenas(
    ruta_paquete: str,
    directorio_base: str,
    ram_minima_gb: float = 3.0,
    preferir_gpu: bool = True
) -> List[Dict[str, Any]]:
    """Procesa un paquete de escenas (HGF1129E) y devuelve resultados por escena."""
    with open(ruta_paquete, "r", encoding="utf-8") as f:
        paquete = json.load(f)

    nodos = cargar_capacidades_nodos()
    resultados = []

    for escena in paquete.get("escenas", []):
        escena_id = escena["id"]
        archivo_blend = os.path.join(directorio_base, escena["archivo"])
        frame_inicio = escena.get("frame_inicio", 1)
        frame_fin = escena.get("frame_fin", 1)

        if not os.path.exists(archivo_blend):
            resultados.append({
                "escena_id": escena_id,
                "estado": "error",
                "nodo": "",
                "archivos": [],
                "error": f"Archivo .blend no encontrado: {archivo_blend}"
            })
            continue

        # Ajustar resolución para Maggabox (3 GB RAM -> resoluciones de prueba)
        resolucion = (1920, 1080)
        nodo_elegido = seleccionar_nodo(nodos, ram_minima_gb, preferir_gpu)
        if nodo_elegido:
            info_nodo = nodos.get(nodo_elegido, {})
            if info_nodo.get("es_maggabox") or info_nodo.get("ram_libre_gb", 999) <= 4:
                resolucion = (1280, 720)  # Resolución de prueba

        # Directorio de salida en 03 Bocetos Blender
        proyecto = paquete.get("proyecto", "proyecto")
        salida_dir = os.path.join(directorio_base, "..", proyecto, "03 Bocetos Blender")
        os.makedirs(salida_dir, exist_ok=True)
        salida_patron = os.path.join(salida_dir, f"{escena_id}_frame_####.png")

        # Motor: EEVEE o Cycles GPU en la Mac, Cycles CPU en Linux. Manda el
        # sistema del nodo elegido; si no consta, el local.
        so_nodo = (nodos.get(nodo_elegido or "", {}) or {}).get("so", "").lower()
        if not so_nodo:
            so_nodo = platform.system().lower()
        motor = "EEVEE" if so_nodo == "darwin" else "CYCLES"

        # Obtener la ruta de Blender del nodo elegido para render remoto
        ruta_blender_remota = obtener_ruta_blender_nodo(nodo_elegido or "local", nodos) if nodo_elegido else None

        try:
            resultado = ejecutar_render(
                nodo_id=nodo_elegido or "local",
                escena_blend=archivo_blend,
                frame_inicio=frame_inicio,
                frame_fin=frame_fin,
                salida=salida_patron,
                motor=motor,
                resolucion=resolucion,
                metodo_remoto="rsync+ssh" if nodo_elegido and nodo_elegido != "local" else "local",
                ruta_blender_remota=ruta_blender_remota or "blender"
            )
        except ValueError as e:
            # Paquete no confiable (p. ej. ruta insegura): error por escena, sin ejecutar.
            resultados.append({
                "escena_id": escena_id,
                "estado": "error",
                "nodo": nodo_elegido or "local",
                "archivos": [],
                "error": str(e),
            })
            continue
        resultado["escena_id"] = escena_id
        resultados.append(resultado)

    return resultados


def guardar_resultados_bocetos(
    resultados: List[Dict[str, Any]],
    directorio_proyecto: str
) -> None:
    """Guarda los resultados de render en 03 Bocetos Blender del proyecto."""
    bocetos_dir = os.path.join(directorio_proyecto, "03 Bocetos Blender")
    os.makedirs(bocetos_dir, exist_ok=True)

    for res in resultados:
        if res.get("estado") != "completado":
            continue
        escena_id = res.get("escena_id", "escena")
        for i, archivo in enumerate(res.get("archivos", [])):
            if os.path.exists(archivo):
                ext = os.path.splitext(archivo)[1]
                destino = os.path.join(bocetos_dir, f"{escena_id}_frame_{i+1:04d}{ext}")
                shutil.copy2(archivo, destino)

    # Guardar manifiesto JSON
    manifiesto = {
        "fecha": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "resultados": resultados
    }
    with open(os.path.join(bocetos_dir, "manifiesto.json"), "w", encoding="utf-8") as f:
        json.dump(manifiesto, f, indent=2, ensure_ascii=False)


def main() -> int:
    """Punto de entrada principal."""
    import argparse

    parser = argparse.ArgumentParser(description="Blender trabajo en la malla")
    parser.add_argument("--paquete", required=True, help="Ruta al paquete JSON de escenas")
    parser.add_argument("--directorio", required=True, help="Directorio base con archivos .blend")
    parser.add_argument("--ram-min", type=float, default=3.0, help="RAM mínima en GB")
    args = parser.parse_args()

    resultados = procesar_paquete_escenas(args.paquete, args.directorio, args.ram_min)

    # Mostrar resumen
    for r in resultados:
        estado = r.get("estado", "desconocido")
        escena = r.get("escena_id", "?")
        nodo = r.get("nodo", "?")
        print(f"[{estado}] {escena} en {nodo}")
        if estado == "error":
            print(f"  Error: {r.get('error', 'desconocido')}")

    # Guardar en 03 Bocetos Blender
    proyecto = ""
    try:
        with open(args.paquete, "r") as f:
            paquete = json.load(f)
            proyecto = paquete.get("proyecto", "")
    except Exception:
        pass

    if proyecto:
        dir_proyecto = os.path.join(args.directorio, "..", proyecto)
        guardar_resultados_bocetos(resultados, dir_proyecto)

    return 0


if __name__ == "__main__":
    sys.exit(main())
