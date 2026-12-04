# -*- coding: utf-8 -*-
"""Funciones puras para capturas_os (Python) — espejo de capturas_os.js.

Estas funciones se usan en el envoltorio Python (taller_produccion.py)
para preparar las capturas antes de llamar a Playwright vía Node.
"""
import unicodedata
import re
from typing import Dict, Any


def seguro(nombre: Any) -> str:
    """Sanitiza un nombre para uso como nombre de archivo.

    - Normaliza Unicode (NFKD)
    - Reemplaza caracteres no alfanuméricos (excepto . - _) por _
    - Recorta guiones bajos al inicio y final
    - Limita a 80 caracteres
    - Devuelve "captura" si queda vacío
    """
    if nombre is None:
        return "captura"
    s = str(nombre)
    s = unicodedata.normalize("NFKD", s)
    s = re.sub(r"[^\w.\-]+", "_", s)
    s = s.strip("_")
    s = s[:80]
    return s or "captura"


def rutas_pantallas() -> Dict[str, str]:
    """Mapa de nombres de pantalla a rutas conocidas en StarSeed OS."""
    return {
        "Dashboard principal": "/dashboard",
        "Network feed": "/network",
        "Hub de comunidades": "/hub",
        "Biblioteca": "/library",
        "Perfil de usuario": "/profile/test-user",
        "Agentes IA": "/agent",
        "Red Mesh 3D": "/red-mesh",
        "Trinity Dock": "/dashboard",
        "Conexiones": "/conexiones",
        "Configuracion": "/agent?tab=settings",
    }


def resolver_destino(captura: Dict[str, Any], mapa: Dict[str, str]) -> str:
    """Resuelve el destino final (URL o ruta) para una captura.

    - Pantalla vacía -> "/"
    - URLs absolutas (http/https) o rutas absolutas (/) -> tal cual
    - Nombres conocidos en el mapa -> ruta del mapa
    - Desconocidos -> kebab-case con "/" delante
    """
    p = str(captura.get("pantalla") or "").strip()
    if not p:
        return "/"
    if p.startswith("http://") or p.startswith("https://") or p.startswith("/"):
        return p
    if p in mapa:
        return mapa[p]
    return "/" + seguro(p).lower().replace("_", "-")
