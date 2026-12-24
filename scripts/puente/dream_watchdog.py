#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""dream_watchdog · rotación inteligente de modelos para el Dream con health-check.

    python3 scripts/puente/dream_watchdog.py --prompt "..." --contexto "..."

Sustituye al bucle bash de starseed-dream.sh por uno más robusto que pregunta
al informe de pasarelas y rota si el modelo no contesta.
"""
import json
import os
import subprocess
import sys
import time

# Modelos prioritarios para el Dream (Adenda DR1223-1)
MODELOS_DREAM = [
    "openrouter|nvidia/nemotron-3-ultra-550b-a55b:free",
    "openrouter|nvidia/nemotron-3-super-120b-a12b:free",
    "openrouter|tencent/hy3:free",
    "openrouter|poolside/laguna-xs-2.1:free",
    "openrouter|nvidia/nemotron-nano-9b-v2:free",
    "apinex|free/glm-5.3-flash",
    "nvidia|moonshotai/kimi-k3",
    "apinex|free/deepseek-v4-pro-0813",
]

INFORME = os.path.expanduser("~/.starseed/pasarelas-informe.json")

def es_utilizable(estado):
    """PURA: ¿el estado permite intentar el modelo?"""
    return estado in ("escribe", "lenta", "saturada")

def reordenar_por_salud(modelos, informe):
    """PURA: pone primero los modelos cuyas pasarelas están vivas."""
    estados = {p.get("clave"): p.get("estado") for p in (informe or {}).get("pasarelas", [])}
    
    def peso(m):
        prov = m.split("|")[0]
        est = estados.get(prov, "desconocido")
        if est == "escribe": return 0
        if est == "lenta": return 1
        if est == "saturada": return 2
        if est == "desconocido": return 3
        return 4 # sin_cupo, caida, etc.
    
    return sorted(modelos, key=peso)

def llamar_hermes(prompt, modelo, proveedor, timeout=420):
    """Ejecuta hermes y devuelve (exito, respuesta)."""
    cmd = ["hermes", "-z", prompt, "-m", modelo, "--provider", proveedor, "--safe-mode"]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return r.returncode == 0, r.stdout
    except subprocess.TimeoutExpired:
        return False, "timeout"
    except Exception as e:
        return False, str(e)

def main():
    import argparse
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--prompt", required=True, help="el prompt para el Dream")
    ap.add_argument("--timeout", type=int, default=420, help="segundos por modelo")
    args = ap.parse_args()

    try:
        with open(INFORME, encoding="utf-8") as f:
            informe = json.load(f)
    except Exception:
        informe = {}

    modelos = reordenar_por_salud(MODELOS_DREAM, informe)
    
    for par in modelos:
        prov, m = par.split("|", 1)
        print(f"Probando {par}...", file=sys.stderr)
        ok, resp = llamar_hermes(args.prompt, m, prov, timeout=args.timeout)
        
        if ok and len(resp.strip()) > 400 and "Top 3" in resp:
            print(resp)
            print(f"\n---\n_Generado por dream_watchdog.py · {par}_", file=sys.stderr)
            return 0
        
        print(f"Fallo o respuesta corta con {par}", file=sys.stderr)

    print("Ningún modelo gratuito respondió correctamente.", file=sys.stderr)
    return 1

if __name__ == "__main__":
    sys.exit(main())
