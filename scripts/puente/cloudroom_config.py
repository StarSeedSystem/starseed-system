#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""cloudroom_config · configura y prueba Cloudroom (CAP1119).

`configurar` sube a la nube el setup de proveedores gratuitos
(`room-cli cloud setup set < scripts/cloudroom/setup-nube.sh`) y dice qué claves
faltan por NOMBRE; `probar` comprueba sesión, hilos y variables sin abrir la app;
`activar` hace las dos cosas. Nunca escribe valores de claves: los pone su dueño.
Lo puro se prueba en `test_cloudroom_config.py` con un `run` de mentira.
"""
import argparse
import json
import os
import shutil
import subprocess

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(DIRECTORIO))
SETUP = os.path.join(RAIZ, "scripts", "cloudroom", "setup-nube.sh")
MODELOS = os.path.join(RAIZ, "config", "cloudroom-pi-modelos.json")
CLI, TOPE_S = "room-cli", 45


def cli_path(env=None, which=shutil.which):
    """La CLI de Cloudroom: `CLOUDROOM_CLI`, la del PATH o la que instala la app."""
    env = env or os.environ
    ruta = env.get("CLOUDROOM_CLI")
    return (ruta if ruta and os.path.isfile(ruta) else which(ruta) if ruta else "") or which(CLI) or ""


def leer_json(ruta, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def claves_requeridas(datos):
    """PURA: [NOMBRE de variable] que pide el setup de Pi, sin repetir."""
    claves = datos.get("claves") if isinstance(datos, dict) else None
    if not isinstance(claves, dict):
        return []
    return list(dict.fromkeys(str(v).strip() for v in claves.values() if isinstance(v, str) and v.strip()))


def nombres_env(lista):
    """PURA: NOMBRES de `cloud env list --json`; None si no se pudo leer."""
    d = lista.get("data", lista) if isinstance(lista, dict) else None
    variables = d.get("variables") if isinstance(d, dict) else None
    if not isinstance(variables, list):
        return None
    return {str(v.get("name")) for v in variables if isinstance(v, dict) and v.get("name")}


def plan(cli, setup, claves, nombres):
    """PURA: qué falta para dejar Cloudroom configurado (solo NOMBRES, nunca valores)."""
    if not cli:
        return {"listo": False, "faltan": list(claves), "motivo": "falta room-cli: instala Cloudroom",
                "siguiente": "instala la app Cloudroom y vuelve a ejecutar esto"}
    if not setup:
        return {"listo": False, "faltan": list(claves), "motivo": "falta scripts/cloudroom/setup-nube.sh",
                "siguiente": "recupera el setup del repo"}
    if nombres is None:
        return {"listo": False, "faltan": [], "motivo": "no pude leer las variables de la nube",
                "siguiente": "aplica el setup y comprueba la sesión de Cloudroom"}
    faltan = [n for n in claves if n not in nombres]
    if faltan:
        return {"listo": False, "faltan": faltan, "motivo": "faltan claves: %s" % ", ".join(faltan),
                "siguiente": "room-cli cloud env set <NOMBRE> (el valor por la entrada estándar; lo pone Maggasukha)"}
    return {"listo": True, "faltan": [], "motivo": "configurado: %d claves en la nube" % len(claves),
            "siguiente": ""}


def _json_cli(run, orden, timeout=TOPE_S):
    """(JSON, error) de una orden de room-cli; nunca lanza."""
    try:
        p = run(orden, capture_output=True, text=True, timeout=timeout)
        if p.returncode:
            return None, ((p.stderr or p.stdout or "").strip() or "salió con %s" % p.returncode)[-200:]
        return json.loads(p.stdout or "null"), ""
    except (OSError, subprocess.SubprocessError, ValueError) as e:
        return None, type(e).__name__


def aplicar_setup(run, cli, setup=SETUP, timeout=120):
    """Sube el setup por la entrada estándar. (ok, error); nunca lanza."""
    try:
        with open(setup, encoding="utf-8") as f:
            guion = f.read()
        p = run([cli, "cloud", "setup", "set"], input=guion, capture_output=True, text=True, timeout=timeout)
        if p.returncode:
            return False, ((p.stderr or p.stdout or "").strip() or "salió con %s" % p.returncode)[:200]
        return True, ""
    except (OSError, subprocess.SubprocessError) as e:
        return False, type(e).__name__


def _informe(estado, detalle, faltan, siguiente):
    return {"listo": estado == "usable", "estado": estado, "detalle": detalle,
            "claves_faltan": list(faltan), "siguiente": siguiente}


def interpretar_prueba(local, nube, hilos, nombres, claves, errores=()):
    """PURA: informe de `probar` desde las respuestas de room-cli (como `medio_cloudroom`)."""
    motivo = next((str(e) for e in errores if e), "")
    if local is None:
        return _informe("no_disponible", motivo or "la app no contestó", claves,
                        "instala o abre Cloudroom y vuelve a probar")
    if nube is None:
        return _informe("requiere_alex", motivo or "Cloudroom no contestó", claves,
                        "inicia sesión en la app Cloudroom")
    login = nube.get("authenticated", nube.get("logged_in", nube.get("signed_in")))
    if not (login or nube.get("user") or nube.get("account")):
        return _informe("requiere_alex", "sin iniciar sesión en Cloudroom", claves,
                        "inicia sesión en la app Cloudroom")
    if nombres is None:
        return _informe("requiere_alex", motivo or "no pude leer las variables de la nube", claves,
                        "repasa `room-cli cloud env list --json`")
    faltan = [n for n in claves if n not in nombres]
    activos = int(hilos.get("count", 0)) if isinstance(hilos, dict) else 0
    if faltan:
        return _informe("requiere_alex", "faltan claves: %s" % ", ".join(faltan), faltan,
                        "room-cli cloud env set <NOMBRE> (lo pone Maggasukha)")
    return _informe("usable", "cuenta conectada · %d hilo(s) abierto(s)" % activos, [], "")


def configurar(run=subprocess.run, cli=None, setup=SETUP, modelos=MODELOS):
    """Aplica el setup y comprueba, por NOMBRE, las claves de `config/cloudroom-pi-modelos.json`."""
    cli = cli if cli is not None else cli_path()
    claves = claves_requeridas(leer_json(modelos, {}) or {})
    informe = plan(cli, os.path.isfile(setup), claves, None)
    informe["aplicado"] = False
    if not informe["listo"] and informe["faltan"] == claves and not cli:
        return informe
    if not os.path.isfile(setup):
        return informe
    ok, error = aplicar_setup(run, cli, setup)
    if not ok:
        informe.update({"motivo": "no pude subir el setup: %s" % error, "aplicado": False})
        return informe
    env, err = _json_cli(run, [cli, "cloud", "env", "list", "--json"])
    informe = plan(cli, True, claves, nombres_env(env))
    informe.update({"aplicado": True, "error": err, "claves": claves})
    return informe


def probar(run=subprocess.run, cli=None, modelos=MODELOS):
    """Prueba la cuenta y los hilos sin abrir la app ni gastar cupo."""
    cli = cli if cli is not None else cli_path()
    claves = claves_requeridas(leer_json(modelos, {}) or {})
    if not cli:
        return interpretar_prueba(None, None, {}, None, claves, ("falta room-cli",))
    local, error = _json_cli(run, [cli, "status", "--json"])
    if local is None:  # sin app no se toca nada más
        return interpretar_prueba(None, None, {}, None, claves, ("local: %s" % error,))
    nube, error_nube = _json_cli(run, [cli, "cloud", "status", "--json"])
    hilos, err_hilos = _json_cli(run, [cli, "thread", "count", "--json"])
    env, err_env = _json_cli(run, [cli, "cloud", "env", "list", "--json"])
    errores = ["nube: %s" % e for e in (error_nube,) if e]
    errores += ["hilos: %s" % e for e in (err_hilos,) if e]
    errores += ["variables: %s" % e for e in (err_env,) if e]
    return interpretar_prueba(local, nube, hilos, nombres_env(env), claves, errores)


def texto(informe):
    lineas = [informe.get("motivo") or informe.get("detalle") or ""]
    if informe.get("claves_faltan"):
        lineas.append("Faltan claves: " + ", ".join(informe["claves_faltan"]))
    if informe.get("siguiente"):
        lineas.append("Siguiente: " + informe["siguiente"])
    return "\n".join(x for x in lineas if x)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Configura y prueba Cloudroom para MetaGenesis.")
    parser.add_argument("accion", nargs="?", choices=("configurar", "probar", "activar"), default="configurar")
    parser.add_argument("--seco", action="store_true", help="No sube el setup; solo informa.")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    if args.accion == "probar":
        informe = probar()
    elif args.seco:
        claves = claves_requeridas(leer_json(MODELOS, {}) or {})
        informe = plan(cli_path(), os.path.isfile(SETUP), claves, None)
        informe["aplicado"] = False
    else:
        informe = configurar()
        if args.accion == "activar":
            informe["prueba"] = probar()
            informe["listo"] = bool(informe["prueba"]["listo"])
    print(json.dumps(informe, ensure_ascii=False, indent=2) if args.json else texto(informe))
    return 0 if informe.get("listo") else 1


if __name__ == "__main__":
    raise SystemExit(main())
