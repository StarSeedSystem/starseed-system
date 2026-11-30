#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""auto_refresh_dream · refresca el catálogo de modelos antes del Dream sin tumbarlo.

El Dream corre una vez al día (`scripts/hermes/starseed-dream.sh`) y antes de soñar
refresca el catálogo de modelos gratuitos con `hermes model --refresh` (DR1108-3).
El refresco habla con varias pasarelas: puede tardar, colgarse o fallar. Ese fallo
NUNCA debe dejar al Dream mudo; si el catálogo no se refresca, se sueña igual con lo
que haya. Este módulo encapsula esa garantía para poder probarla sin red ni CLI.

Códigos: 0 = refrescado; 124 = agotó el tiempo; otro = error del CLI.
"""
import argparse
import shlex
import subprocess
import sys

SEGUNDOS = 120
ORDEN = ["hermes", "model", "--refresh"]


def resultado_refresh(codigo, error=None, segundos=SEGUNDOS):
    """Traduce el resultado del refresco a un dict con {ok, codigo, mensaje, continuar}.

    `continuar` es SIEMPRE True: el Dream no depende de que el catálogo se refresque.
    """
    if error is not None:
        return {"ok": False, "codigo": codigo, "continuar": True,
                "mensaje": "Error al refrescar el catálogo (%s); el Dream sigue" % error}
    if codigo == 0:
        return {"ok": True, "codigo": 0, "continuar": True,
                "mensaje": "Catálogo de modelos actualizado"}
    if codigo == 124:
        return {"ok": False, "codigo": 124, "continuar": True,
                "mensaje": "El refresco agotó %s s; el Dream sigue" % segundos}
    return {"ok": False, "codigo": codigo, "continuar": True,
            "mensaje": "El refresco falló (código %s); el Dream sigue" % codigo}


def ejecutar_refresh(refrescar=None, segundos=SEGUNDOS, orden=None):
    """Ejecuta el refresco (inyectable en pruebas) y devuelve siempre continuar=True."""
    if refrescar is None:
        orden = list(orden or ORDEN)

        def _correr(tope):
            return subprocess.run(orden, timeout=tope, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL).returncode

        refrescar = _correr
    try:
        codigo = refrescar(segundos)
    except subprocess.TimeoutExpired:
        return resultado_refresh(124, segundos=segundos)
    except Exception as exc:  # una pasarela caída no puede tumbar el Dream
        return resultado_refresh(None, error=str(exc), segundos=segundos)
    return resultado_refresh(codigo, segundos=segundos)


def main(argv=None):
    """CLI del refresco. Devuelve SIEMPRE 0 para no tumbar al script del Dream."""
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--orden", default=" ".join(ORDEN), help="orden del CLI, entre comillas")
    ap.add_argument("--segundos", type=int, default=SEGUNDOS, help="tope de tiempo")
    ap.add_argument("--seco", action="store_true", help="no ejecuta nada; solo enseña el plan")
    args = ap.parse_args(argv)
    if args.seco:
        r = resultado_refresh(0, segundos=args.segundos)
    else:
        r = ejecutar_refresh(segundos=args.segundos, orden=shlex.split(args.orden))
    print(r["mensaje"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
