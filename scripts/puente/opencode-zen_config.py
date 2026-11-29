#!/usr/bin/env python3
"""opencode-zen_config · configura y activa OpenCode Zen en opencode.json.

Zen es el proveedor NATIVO «opencode»: los modelos gratuitos se invocan como
`opencode/<modelo>`; nunca se escriben valores de claves.
"""

import argparse
import json
import os

RUTA_POR_DEFECTO = "~/.config/opencode/opencode.json"
RUTA_AUTH = "~/.local/share/opencode/auth.json"
PROVEEDOR = "opencode"
MODELOS_ZEN = (
    "glm-5.3-flash-free",
    "deepseek-v4.1-flash-free",
    "minimax-m3.1-flash-free",
    "big-pickle",
)


def configurar(config):
    """Devuelve una copia con el proveedor Zen y sus modelos, sin pisar lo demás."""
    if not isinstance(config, dict):
        raise ValueError("La configuración de opencode debe ser un objeto JSON.")
    nuevo = json.loads(json.dumps(config))
    proveedores = nuevo.get("provider")
    proveedores = nuevo["provider"] = proveedores if isinstance(proveedores, dict) else {}
    bloque = proveedores.get(PROVEEDOR)
    bloque = proveedores[PROVEEDOR] = bloque if isinstance(bloque, dict) else {}
    bloque.setdefault("name", "OpenCode Zen")
    modelos = bloque.get("models")
    modelos = bloque["models"] = modelos if isinstance(modelos, dict) else {}
    for modelo in MODELOS_ZEN:
        actual = modelos.get(modelo)
        if isinstance(actual, dict):
            actual.setdefault("name", modelo)
        else:
            modelos[modelo] = {"name": modelo}
    return nuevo


def verificar(config):
    """Informa de si están los cuatro modelos gratuitos de Zen."""
    proveedores = config.get("provider") if isinstance(config, dict) else None
    bloque = proveedores.get(PROVEEDOR) if isinstance(proveedores, dict) else None
    modelos = bloque.get("models") if isinstance(bloque, dict) else None
    if not isinstance(modelos, dict):
        modelos = {}
    faltan = [modelo for modelo in MODELOS_ZEN if modelo not in modelos]
    return {"configurado": not faltan, "faltan": faltan,
            "modelos": [modelo for modelo in MODELOS_ZEN if modelo in modelos]}


def clave_disponible(entorno, auth):
    """¿Hay clave de Zen en el entorno o en el auth.json de opencode?"""
    if str((entorno or {}).get("OPENCODE_API_KEY") or "").strip():
        return True
    return isinstance(auth, dict) and "opencode" in auth


def leer_archivo(ruta):
    """Lee un JSON; ausente → {}, roto → None (para no sobrescribir a ciegas)."""
    try:
        with open(os.path.expanduser(ruta), encoding="utf-8") as f:
            datos = json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        return None
    return datos if isinstance(datos, dict) else None


def escribir_atomico(ruta, config):
    """Escribe el JSON con cambio atómico y crea la carpeta si hace falta."""
    ruta = os.path.expanduser(ruta)
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    temporal = "%s.%d.tmp" % (ruta, os.getpid())
    texto = json.dumps(config, ensure_ascii=False, indent=2) + "\n"
    with open(temporal, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(temporal, ruta)


def main(argv=None):
    """Configura, verifica y devuelve 0 solo si está listo y con clave."""
    parser = argparse.ArgumentParser(description="Configura y activa OpenCode Zen.")
    parser.add_argument("--ruta", default=RUTA_POR_DEFECTO)
    parser.add_argument("--comprobar", action="store_true",
                        help="No escribe nada; solo informa del estado.")
    args = parser.parse_args(argv)
    config = leer_archivo(args.ruta)
    if config is None:
        print("opencode.json ilegible: no se toca. Corrige el JSON y vuelve a intentarlo.")
        return 2
    if not args.comprobar:
        escribir_atomico(args.ruta, configurar(config))
        config = leer_archivo(args.ruta) or config
    informe = verificar(config)
    try:
        with open(os.path.expanduser(RUTA_AUTH), encoding="utf-8") as f:
            auth = json.load(f)
    except (OSError, ValueError):
        auth = {}
    activo = clave_disponible(os.environ, auth if isinstance(auth, dict) else {})
    print(json.dumps({"configurado": informe["configurado"], "faltan": informe["faltan"],
                      "clave": activo, "ruta": os.path.expanduser(args.ruta)},
                     ensure_ascii=False))
    if not informe["configurado"]:
        return 1
    if not activo:
        print("Falta la clave: exporta OPENCODE_API_KEY o ejecuta `opencode auth login`.")
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
