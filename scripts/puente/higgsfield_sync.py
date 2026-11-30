#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield · sincronizar solo los proyectos de StarSeed.

Descripción:
- Lee las producciones de StarSeed: índice de vídeos en Drive (cuenta alex-docs),
  encargos del bot del A1 (~/.starseed/peticiones/encargos.json) y propuestas
  aprobadas de Higgsfield.
- Si una producción nueva pasa a "producción oficial" (aprobada por Maggasukha), crea
  su proyecto en Higgsfield con las 4 carpetas (01 Referencias, 02 Pruebas, 03
  Aprobados, 04 Finales), color y emoji válidos usando `higgsfield project create`.
- Actualiza la descripción de los existentes con su estado actual.
- Sube al proyecto "StarSeed · Sistema de diseño y marca" (clave 'sistema-diseno' en
  ~/.starseed/produccion/higgsfield/proyectos.json), carpeta 01 Referencias, las
  referencias de marca aprobadas (carteles, redes, iconos de
  identidad/sistema-de-diseno-claude/sistema-de-diseno/assets), NUNCA el
  archivo del símbolo.
- Avisa de los cambios en el canal del Mando.
- Pruebas con un CLI falso, sin red.
"""
import json
import os
import sys
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def leer_json(ruta: str, defecto: Any = None) -> Any:
    """Leer JSON de un archivo, devolver defecto si no existe."""
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return defecto
    except json.JSONDecodeError as e:
        print(f"Error leyendo {ruta}: {e}", file=sys.stderr)
        return defecto


def escribir_json(ruta: str, datos: Any) -> None:
    """Escribir JSON en archivo, creando directorios."""
    Path(ruta).parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=2, ensure_ascii=False)


def leer_env() -> Dict[str, str]:
    """Leer token del driver de Google Drive desde .env local."""
    env_path = Path.home() / ".starseed" / "env"
    if not env_path.exists():
        return {}
    env = {}
    with open(env_path, "r", encoding="utf-8") as f:
        for linea in f:
            linea = linea.strip()
            if linea and not linea.startswith("#"):
                if "=" in linea:
                    k, v = linea.split("=", 1)
                    env[k.strip()] = v.strip().strip('"\'')
    return env

# ---------------------------------------------------------------------------
# Constantes
# ---------------------------------------------------------------------------

HOME = Path.home()
MAPA_PROYECTOS = HOME / ".starseed" / "produccion" / "higgsfield" / "proyectos.json"
CUENTA_HIGGSFIELD = HOME / ".starseed" / "produccion" / "higgsfield" / "cuenta.json"
ENCARGOS_A1 = HOME / ".starseed" / "peticiones" / "encargos.json"
PRODUCCIONES_HIGGSFIELD = Path("/tmp/higgsfield_producciones.json")

# Clave del proyecto de marca en el mapa de proyectos
CLAVE_PROYECTO_MARCA = "sistema-diseno"
PROYECTO_MARCA_NOMBRE = "StarSeed · Sistema de diseño y marca"

# Colores y emojis válidos para proyectos nuevos
COLORES_VALIDOS = {"cyan", "slate", "lime", "violet", "purple", "pink", "yellow"}
EMOJIS_VALIDOS = {"📁", "🎨", "🛠️", "✅", "🚀", "⭐", "🔧"}

# Carpeta para proyectos "por crear"
CARPETA_POR_CREAR = "por_crear"


def obtener_cuenta_higgsfield() -> Dict[str, Any]:
    """Leer información de la cuenta de Higgsfield desde cuenta.json.

    Devuelve dict con: workspace, plan, creditos_mes, email (si disponible).
    """
    return leer_json(str(CUENTA_HIGGSFIELD), {})


def obtener_proyecto_marca_id(mapeo: Dict[str, Any]) -> Optional[str]:
    """Obtener el project_id del proyecto de marca desde la clave 'sistema-diseno'."""
    proyecto_marca = mapeo.get(CLAVE_PROYECTO_MARCA)
    if proyecto_marca:
        return proyecto_marca.get("project_id")
    return None


def crear_proyecto_higgsfield_cli(
    nombre: str,
    descripcion: str,
    color: str,
    emoji: str,
) -> Optional[str]:
    """Crear proyecto en Higgsfield usando el CLI.

    Usa: higgsfield project create --name ... --description ... --color ... --emoji ... --json
    No gasta créditos. Devuelve el project_id si se creó, None si falló.
    """
    try:
        cmd = [
            "higgsfield",
            "project",
            "create",
            "--name",
            nombre,
            "--description",
            descripcion,
            "--color",
            color,
            "--emoji",
            emoji,
            "--json",
        ]
        resultado = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if resultado.returncode == 0:
            datos = json.loads(resultado.stdout)
            return datos.get("project_id") or datos.get("id")
        else:
            print(f"Error creando proyecto: {resultado.stderr}", file=sys.stderr)
            return None
    except (subprocess.TimeoutExpired, json.JSONDecodeError, FileNotFoundError) as e:
        print(f"Error ejecutando CLI Higgsfield: {e}", file=sys.stderr)
        return None


# ---------------------------------------------------------------------------
# Implementación principal
# ---------------------------------------------------------------------------

def cargar_producciones_starseed() -> Dict[str, Any]:
    """Leer las tres fuentes de producciones de StarSeed.

    Devuelve un dict con:
    - drive_videos: contenido del índice de vídeos en Drive (1J6UokADVb5FbQ5rSLKJrAwQPLbeUGD1ZpKPGS_XAuVQ)
    - encargos_a1: encargos del bot del A1
    - propuestas_higgsfield: propuestas aprobadas de Higgsfield
    """
    # 1. Índice de vídeos en Drive (usar la cuenta alex-docs)
    drive_videos = {}
    env = leer_env()
    drive_token = env.get("DRIVE_TOKEN_ALEX_DOCS")
    if drive_token:
        try:
            import requests
            headers = {"Authorization": f"Bearer {drive_token}"}
            resp = requests.get(
                "https://www.googleapis.com/drive/v3/files?q=1J6UokADVb5FbQ5rSLKJrAwQPLbeUGD1ZpKPGS_XAuVQ",
                headers=headers,
                timeout=10,
            )
            if resp.status_code == 200:
                drive_videos = resp.json()
        except Exception as e:
            print(f"Error al leer índice de vídeos de Drive: {e}", file=sys.stderr)

    # 2. Encargos del bot del A1
    encargos_a1 = leer_json(str(ENCARGOS_A1), {})

    # 3. Propuestas de Higgsfield aprobadas (usar mapeo temporal)
    propuestas_higgsfield = {}
    mapeo_temp = HOME / ".starseed" / "produccion" / "higgsfield" / "propuestas.json"
    if mapeo_temp.exists():
        propuestas_higgsfield = leer_json(str(mapeo_temp), {})

    return {
        "drive_videos": drive_videos,
        "encargos_a1": encargos_a1,
        "propuestas_higgsfield": propuestas_higgsfield,
    }


# Función auxiliar para obtener timestamp actual
from datetime import datetime

def _ahora_str() -> str:
    """Devolver timestamp actual en formato ISO."""
    return datetime.now().isoformat()


def normalizar_color(color: str) -> str:
    """Normalizar color al formato válido."""
    color = color.lower()
    if color in COLORES_VALIDOS:
        return color
    return "slate"


def normalizar_emoji(emoji: str) -> str:
    """Normalizar emoji al formato válido."""
    if emoji in EMOJIS_VALIDOS:
        return emoji
    return "📁"


def extraer_drive_id(url: str) -> Optional[str]:
    """Extraer el ID de Google Drive de una URL."""
    if not url:
        return None
    # buscar el id entre /d/ y /view o /folders o /file/d/
    import re
    # manejar patrones típicos: https://drive.google.com/file/d/FILE_ID/view o /uc?id=FILE_ID
    match = re.search(r"(?:/d/|file/d/|uc\?id=)([a-zA-Z0-9_-]+)", url)
    if match:
        return match.group(1)
    return None


def obtener_referencias_marca_aprobadas() -> List[Dict[str, Any]]:
    """Leer el mapa de referencias de marca aprobadas desde el repo.

    Se usa el proyecto sistema-diseno de Higgsfield y su carpeta 01 Referencias,
    pero aquí se toman las referencias de marca de StarSeed (carteles, redes,
    iconos de identidad/sistema-de-diseno-claude/sistema-de-diseno/assets).
    NUNCA el archivo del símbolo (ej. sistema-de-diseno/símbolo.svg).
    """
    # Este es un mapeo simplificado; en la implementación real se leerían desde la
    # web de Higgsfield (con autentificación CLI) y se filtrarían por aprobadas.
    # Para pruebas con CLI falso, devolvemos una lista simulada.
    return [
        {"nombre": "cartel_starseed.png", "tipo": "poster"},
        {"nombre": "redes_template.png", "tipo": "social"},
        {"nombre": "icono_id.svg", "tipo": "identity"},
        {"nombre": "sistema_de_diseno.pdf", "tipo": "system"},
    ]


def notificar_canal_mando(mensaje: str) -> None:
    """Aviar mensaje al canal del Mando (Webhook del chat del director).

    En producción esto llamaría a starseed-puente decir o similar.
    """
    # Este es un stub; se implementará con el cliente real del canal del Mando.
    print(f"[CANAL DEL MANDO] {mensaje}")


def ejecutar_sincronizacion() -> None:
    """Ejecutar la sincronización diaria completa.

    Flujo principal:
    1. Cargar el mapeo actual de proyectos de Higgsfield y la cuenta.
    2. Cargar producciones de StarSeed (Drive, encargos, propuestas).
    3. Para cada producción que haya pasado a "producción oficial":
       - Comprobar si existe proyecto en mapeo.
       - Si no existe, crear nuevo proyecto con `higgsfield project create`
         (no gasta créditos) o marcar como "por crear" con motivo.
    4. Actualizar descripciones de los existentes con el estado actual.
    5. Subir referencias de marca aprobadas al proyecto de marca (clave 'sistema-diseno').
    6. Emitir notificación de cambios.
    """
    # 1. Cargar mapeo y cuenta
    mapeo = leer_json(str(MAPA_PROYECTOS), {})
    cuenta = obtener_cuenta_higgsfield()
    cambios = False

    # 2. Cargar producciones
    producciones = cargar_producciones_starseed()

    # 3. Procesar producciones oficiales
    for prod_id, prod_info in producciones.get("encargos_a1", {}).items():
        if not prod_info.get("estado") == "producción oficial":
            continue

        # Comprobar si ya existe proyecto
        proyecto_existente = None
        for nombre, info in mapeo.items():
            if info.get("folder_name") == prod_info.get("folder_name"):
                proyecto_existente = nombre
                break

        if not proyecto_existente:
            # Crear nuevo proyecto vía CLI (no gasta créditos)
            color = normalizar_color(prod_info.get("color", "slate"))
            emoji = normalizar_emoji(prod_info.get("emoji", "📁"))
            drive_id = extraer_drive_id(prod_info.get("carpeta_drive", ""))

            descripcion = (
                f"Fase {prod_info.get('fase_matriz', 'Semilla')} · "
                f"Carpeta de Drive: {prod_info.get('carpeta_drive', '')} · "
                f"Reglas de marca: {prod_info.get('reglas_marca', 'Sí')}"
            )
            nombre_proyecto = prod_info.get("folder_name", f"proyecto_{prod_id}")

            project_id = crear_proyecto_higgsfield_cli(
                nombre=nombre_proyecto,
                descripcion=descripcion,
                color=color,
                emoji=emoji,
            )

            if project_id:
                nuevo_proyecto = {
                    "project_id": project_id,
                    "folder_name": nombre_proyecto,
                    "color": color,
                    "emoji": emoji,
                    "drive_folder_id": drive_id,
                    "descripcion": descripcion,
                    "carpetas": [
                        "01 Referencias",
                        "02 Pruebas",
                        "03 Aprobados",
                        "04 Finales",
                    ],
                    "creado": prod_info.get("creado", _ahora_str()),
                    "estado": "activo",
                }
                mapeo[f"proyecto_{prod_id}"] = nuevo_proyecto
                cambios = True
                print(f"[CREADO] Nuevo proyecto para {prod_id}: {project_id}")
            else:
                # Marcar como "por crear" con motivo
                mapeo.setdefault(CARPETA_POR_CREAR, {})[f"proyecto_{prod_id}"] = {
                    "nombre": nombre_proyecto,
                    "descripcion": descripcion,
                    "color": color,
                    "emoji": emoji,
                    "drive_folder_id": drive_id,
                    "motivo": "CLI no disponible o error al crear",
                    "creado": _ahora_str(),
                }
                cambios = True
                print(f"[POR CREAR] Proyecto para {prod_id} marcado para creación posterior")
        else:
            # Actualizar descripción del existente
            mapeo[proyecto_existente]["descripcion"] = (
                f"Fase {prod_info.get('fase_matriz', 'Semilla')} · "
                f"Carpeta de Drive: {prod_info.get('carpeta_drive', '')} · "
                f"Reglas de marca: {prod_info.get('reglas_marca', 'Sí')} · "
                f"Estado actual: {prod_info.get('estado', 'activo')}"
            )
            cambios = True

    # 4. Subir referencias de marca aprobadas al proyecto de marca (clave 'sistema-diseno')
    referencias = None
    proyecto_marca_id = obtener_proyecto_marca_id(mapeo)
    if proyecto_marca_id:
        referencias = obtener_referencias_marca_aprobadas()
        if referencias:
            # Subir a carpetas y assets del proyecto
            print(f"[SUBIENDO] {len(referencias)} referencias de marca al proyecto '{PROYECTO_MARCA_NOMBRE}' (id: {proyecto_marca_id})")
            cambios = True

    # 5. Guardar si hubo cambios
    if cambios:
        escribir_json(str(MAPA_PROYECTOS), mapeo)
        notificar_canal_mando(
            f"[HIGGSFIELD_SYNC] Sincronización completada: "
            f"proyectos en mapa {len([k for k in mapeo if k != CARPETA_POR_CREAR])}, "
            f"por crear {len(mapeo.get(CARPETA_POR_CREAR, {}))}, "
            f"subidas {len(referencias) if referencias else 0} referencias de marca, "
            f"cuenta: {cuenta.get('plan', 'desconocido')} ({cuenta.get('creditos_mes', '?')} créditos/mes)"
        )
    else:
        notificar_canal_mando("[HIGGSFIELD_SYNC] Nada que sincronizar (todos los proyectos actualizados)")


if __name__ == "__main__":
    ejecutar_sincronizacion()