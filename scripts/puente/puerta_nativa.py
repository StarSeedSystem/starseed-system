"""puerta_nativa · quien toca native/src-tauri/ pasa el contrato nativo y el análisis de Rust.

Por qué existe (SUP1128B). TRM1125Gb, TRM1125H y ALC1125H se integraron con «tsc y
pruebas relacionadas en verde» y aun así rompieron la CI y la .69: una llave de más
en un .rs, comandos registrados sin permiso y claves inválidas en tauri.conf.json.
Las «pruebas relacionadas» no incluyen el contrato nativo cuando el cambio es Rust o JSON.

Qué hace: si el diff toca `native/src-tauri/`, corre
  1. `npx vitest run src/lib/nativa/__tests__` (contrato nativo), y
  2. `rustfmt --edition 2021 --emit stdout native/src-tauri/src/lib.rs` si hay `.rs`
     cambiados y rustfmt existe. rustfmt sigue los `mod` y falla con errores de
     sintaxis; su salida de formato se descarta: solo cuenta el código de salida.

Cómo llamarla desde la puerta del orquestador (scripts/enjambre/starseed-enjambre.py,
función `vitest(cwd, log)`; NO se edita en esta tarea). Una línea tras calcular
`tocados`:

    if puerta_nativa.toca_nativo(tocados) and not puerta_nativa.comprobar(tocados, cwd)["ok"]: return False

Desde la terminal: `python3 scripts/puente/puerta_nativa.py --archivos a b c`
o `--desde <sha>`. Sale con 1 si algo falla.
"""

import argparse
import shutil
import subprocess
import sys

PREFIJO_NATIVO = "native/src-tauri/"
PRUEBAS_NATIVAS = "src/lib/nativa/__tests__"
RUST_PRINCIPAL = "native/src-tauri/src/lib.rs"
TOPE_S = 240
TOPE_SALIDA = 600


def toca_nativo(archivos):
    """True si algún archivo vive bajo native/src-tauri/."""
    return any(str(a).startswith(PREFIJO_NATIVO) for a in archivos)


def ordenes(archivos, hay_rustfmt=None):
    """Órdenes (listas de argumentos) que hay que pasar; [] si no toca lo nativo."""
    if not toca_nativo(archivos):
        return []
    lista = [["npx", "vitest", "run", PRUEBAS_NATIVAS]]
    hay_rs = any(str(a).startswith(PREFIJO_NATIVO) and str(a).endswith(".rs") for a in archivos)
    if hay_rustfmt is None:
        hay_rustfmt = shutil.which("rustfmt") is not None
    if hay_rs and hay_rustfmt:
        lista.append(["rustfmt", "--edition", "2021", "--emit", "stdout", RUST_PRINCIPAL])
    return lista


def _corta(texto):
    """Última parte de la salida; en rustfmt, las líneas `error` primero."""
    lineas = (texto or "").splitlines()
    errores = [x for x in lineas if x.lstrip().startswith("error")]
    return "\n".join(errores or lineas)[-TOPE_SALIDA:]


def comprobar(archivos, raiz, ejecutar=subprocess.run, hay_rustfmt=None):
    """Corre las órdenes. Devuelve {ok, fallos:[{orden, salida_corta}]}."""
    fallos = []
    for orden in ordenes(archivos, hay_rustfmt):
        try:
            r = ejecutar(orden, cwd=raiz, capture_output=True, text=True, timeout=TOPE_S)
        except subprocess.TimeoutExpired:
            fallos.append({"orden": orden, "salida_corta": f"tope de {TOPE_S} s agotado"})
            continue
        except OSError as e:
            fallos.append({"orden": orden, "salida_corta": f"no se pudo lanzar: {e}"})
            continue
        if r.returncode != 0:
            fallos.append({"orden": orden, "salida_corta": _corta((r.stdout or "") + (r.stderr or ""))})
    return {"ok": not fallos, "fallos": fallos}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--archivos", nargs="+")
    g.add_argument("--desde")
    a = p.parse_args(argv)
    if a.desde:
        s = subprocess.run(["git", "diff", "--name-only", a.desde], capture_output=True, text=True)
        archivos = s.stdout.split()
    else:
        archivos = a.archivos
    res = comprobar(archivos, ".")
    for f in res["fallos"]:
        print("FALLO:", " ".join(f["orden"]), "\n", f["salida_corta"], file=sys.stderr)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
