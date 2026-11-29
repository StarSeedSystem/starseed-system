# -*- coding: utf-8 -*-
"""opencode-zen_config · deja OpenCode Zen listo en la configuración de opencode.

CAP1119. Zen es el escritor gratuito principal del enjambre, pero solo funciona si
`~/.config/opencode/opencode.json` declara su proveedor y hay credencial
(`OPENCODE_API_KEY` o `opencode auth login`). Este script lo deja configurado sin
pisar nada ni escribir claves: solo el nombre `{env:OPENCODE_API_KEY}`. Lo puro se
prueba en `test_opencode_zen_config.py`.
"""
import argparse
import copy
import json
import os
import sys
PROVEEDOR = "opencode"
BASE_ZEN = "https://opencode.ai/zen/v1"
VARIABLE_CLAVE = "OPENCODE_API_KEY"
RUTA_CONFIG = "~/.config/opencode/opencode.json"
#: Gratuitos del catálogo Zen sin el prefijo `opencode/`; copia de `MODELOS_ZEN_GRATIS`.
MODELOS_ZEN_GRATIS = ("glm-5.3-flash-free", "deepseek-v4.1-flash-free",
                      "minimax-m3.1-flash-free", "big-pickle")

def _mapa(config):
    prov = config.get("provider") if isinstance(config, dict) else None
    return prov if isinstance(prov, dict) else {}

def config_zen(modelos=MODELOS_ZEN_GRATIS):
    """PURA. Bloque de proveedor Zen tal como lo espera opencode."""
    return {
        "npm": "@ai-sdk/openai-compatible", "name": "OpenCode Zen (StarSeed)",
        "options": {"baseURL": BASE_ZEN, "apiKey": "{env:%s}" % VARIABLE_CLAVE},
        "models": {m: {"name": m} for m in modelos},
    }

def tiene_zen(config):
    """PURA. ¿Ya declara Zen (por nombre o por un modelo gratis)?"""
    for nombre, datos in _mapa(config).items():
        if "zen" in str(nombre).lower():
            return True
        if any(m in str(datos) for m in MODELOS_ZEN_GRATIS):
            return True
    return False

def faltan_modelos(config, modelos=MODELOS_ZEN_GRATIS):
    """PURA. Gratuitos que aún no están en el proveedor `opencode`."""
    actual = _mapa(config).get(PROVEEDOR) or {}
    models = actual.get("models") if isinstance(actual, dict) else None
    models = models if isinstance(models, dict) else {}
    return [m for m in modelos if m not in models]

def fusionar(config, modelos=MODELOS_ZEN_GRATIS):
    """PURA. Copia de `config` con Zen añadido; no pisa lo que ya hubiera."""
    salida = copy.deepcopy(config) if isinstance(config, dict) else {}
    prov = salida.get("provider")
    if not isinstance(prov, dict):
        prov = salida["provider"] = {}
    actual = prov.get(PROVEEDOR)
    if not isinstance(actual, dict):
        actual = prov[PROVEEDOR] = {}
    nuevo = config_zen(modelos)
    actual.setdefault("npm", nuevo["npm"])
    actual.setdefault("name", nuevo["name"])
    options = actual.setdefault("options", {})
    for k, v in nuevo["options"].items():
        options.setdefault(k, v)
    models = actual.setdefault("models", {})
    for m, ficha in nuevo["models"].items():
        models.setdefault(m, ficha)
    return salida

def estado(config, modelos=MODELOS_ZEN_GRATIS):
    """PURA. Resumen para la persona: ¿queda listo? ¿qué falta?"""
    faltan = faltan_modelos(config, modelos)
    listo = tiene_zen(config) and not faltan
    if listo:
        motivo = "Zen configurado con sus %d modelos gratuitos" % len(modelos)
    elif not tiene_zen(config):
        motivo = "falta el proveedor Zen en opencode.json"
    else:
        motivo = "faltan modelos gratuitos: " + ", ".join(faltan)
    return {"listo": listo, "faltan": faltan, "motivo": motivo}

def _leer(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}

def _escribir(ruta, config):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as f:
            original = f.read()
        with open(ruta + ".bak-zen", "w", encoding="utf-8") as f:
            f.write(original)
    tmp = ruta + ".tmp-zen"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(config, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, ruta)

def main(argv=None):
    ap = argparse.ArgumentParser(description="Configura OpenCode Zen en opencode.json")
    ap.add_argument("--ruta", default=RUTA_CONFIG, help="configuración de opencode")
    ap.add_argument("--seco", action="store_true", help="enseña el resultado sin escribir")
    args = ap.parse_args(argv)
    ruta = os.path.expanduser(args.ruta)
    despues = fusionar(_leer(ruta))
    if args.seco:
        print(json.dumps(despues, ensure_ascii=False, indent=1))
    else:
        _escribir(ruta, despues)
    e = estado(despues)
    print(e["motivo"])
    print("clave: %s (auth de opencode o variable de entorno)" % VARIABLE_CLAVE)
    return 0 if e["listo"] else 1

if __name__ == "__main__":
    sys.exit(main())
