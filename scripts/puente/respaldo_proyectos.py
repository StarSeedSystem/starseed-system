import os
import json
import hashlib
from pathlib import Path

def calcular_huella(ruta_dir: str) -> str:
    hash_sha = hashlib.sha256()
    ruta = Path(ruta_dir)
    if not ruta.exists():
        return ""
    for p in sorted(ruta.glob("**/*")):
        if p.is_file() and not any(part in p.parts for part in [".git", "node_modules", ".next"]):
            try:
                with open(p, "rb") as f:
                    for chunk in iter(lambda: f.read(4096), b""):
                        hash_sha.update(chunk)
            except Exception:
                pass
    return hash_sha.hexdigest()

def descubrir_proyectos(directorio_base: str) -> list:
    proyectos = []
    base = Path(directorio_base)
    if not base.exists():
        return []
    for item in base.iterdir():
        if item.is_dir():
            tiene_git = (item / ".git").exists()
            marcado = item.name in ["Audiomorphic FULL", "starseed-opus"]
            if tiene_git or marcado:
                proyectos.append({
                    "nombre": item.name,
                    "ruta": str(item.resolve()),
                    "tiene_git": tiene_git
                })
    return proyectos

def verificar_seguridad_claves(ruta_proyecto: str) -> list:
    prohibidos = [".env", ".env.local", "stripe_backup_code.txt", ".pem"]
    encontrados = []
    ruta = Path(ruta_proyecto)
    if not ruta.exists():
        return []
    for p in ruta.glob("**/*"):
        if p.is_file() and any(p.name == prog or p.name.endswith(".pem") or "backup_code" in p.name for prog in prohibidos):
            if not any(part in p.parts for part in [".git", "node_modules"]):
                encontrados.append(str(p.relative_to(ruta)))
    return encontrados

