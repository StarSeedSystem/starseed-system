# -*- coding: utf-8 -*-
import re
import unicodedata

def seguro(nombre):
    s = str(nombre or "captura")
    nfkd = unicodedata.normalize("NFKD", s)
    limpio = re.sub(r"[^\w.\-]+", "_", nfkd)
    limpio = re.sub(r"^_+|_+$", "", limpio)
    return limpio[:80] or "captura"

def rutas_pantallas():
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

def resolver_destino(captura, mapa):
    p = str(captura.get("pantalla", "")).strip()
    if not p:
        return "/"
    if p.startswith("http://") or p.startswith("https://") or p.startswith("/"):
        return p
    return mapa.get(p, "/" + seguro(p).lower().replace("_", "-"))
