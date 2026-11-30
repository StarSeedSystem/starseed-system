#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de la guardia v2 de Higgsfield (HGF1129B), sin red y sin gastar.

El binario real es `echo`: ninguna prueba genera con Higgsfield. Todo vive en un
directorio temporal; nunca se toca ~/.starseed ni starseed_memory_root del repo.
"""
import json, os, subprocess, sys, tempfile
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higgsfield_aprobado as ha

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GUARDIA = os.path.join(RAIZ, "deploy", "nodo", "higgsfield-guardia.sh")
AHORA = datetime(2026, 11, 29, 10, 0, tzinfo=timezone.utc)
COMANDO = ["higgsfield", "generate", "create", "--prompt", "una pieza de prueba"]

def _base(repo):
    return os.path.join(repo, "starseed_memory_root", "produccion", "higgsfield")

def _entorno(repo, **extra):
    env = dict(os.environ)
    env.update({"HIGGSFIELD_REAL": "echo", "STARSEED_REPO": repo})
    env.pop("HIGGSFIELD_APROBACION", None)
    env.pop("HIGGSFIELD_APROBACIONES", None)
    env.update(extra)
    return env

def _correr(repo, *args, **extra):
    return subprocess.run(["bash", GUARDIA, *args], capture_output=True, text=True,
                          env=_entorno(repo, **extra))

def _guardar(repo, aprobacion, pid="h1"):
    base = _base(repo)
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f:
        json.dump({pid: aprobacion}, f)

def _aprobar(repo, comando=None, pid="h1", **cambios):
    propuesta = {"id": pid, "proyecto": "demo", "comando": comando or COMANDO}
    aprobacion = ha.aprobar(propuesta, "Maggasukha", ahora=AHORA)
    aprobacion.update(cambios)
    _guardar(repo, aprobacion, pid=pid)
    return aprobacion

def test_sin_id_es_codigo_3():
    with tempfile.TemporaryDirectory() as repo:
        _aprobar(repo)
        r = _correr(repo, "generate", "create")
        assert r.returncode == 3 and r.stdout == "" and "HIGGSFIELD_APROBACION" in r.stderr

def test_id_inexistente_es_codigo_3():
    with tempfile.TemporaryDirectory() as repo:
        _aprobar(repo)
        r = _correr(repo, "generate", "create", HIGGSFIELD_APROBACION="no-existe")
        assert r.returncode == 3 and r.stdout == "" and "no existe" in r.stderr

def test_orden_distinta_es_codigo_3():
    with tempfile.TemporaryDirectory() as repo:
        _aprobar(repo)
        r = _correr(repo, "generate", "create", "--prompt", "otra pieza", HIGGSFIELD_APROBACION="h1")
        assert r.returncode == 3 and r.stdout == "" and "sha256" in r.stderr

def test_aprobada_y_misma_orden_pasa():
    with tempfile.TemporaryDirectory() as repo:
        _aprobar(repo)
        r = _correr(repo, "generate", "create", "--prompt", "una pieza de prueba",
                    HIGGSFIELD_APROBACION="h1")
        assert r.returncode == 0 and "generate create" in r.stdout

def test_una_rechazada_no_pasa():
    with tempfile.TemporaryDirectory() as repo:
        propuesta = {"id": "h1", "proyecto": "demo", "comando": COMANDO}
        _guardar(repo, ha.rechazar(propuesta, "Maggasukha", ahora=AHORA))
        r = _correr(repo, "generate", "create", "--prompt", "una pieza de prueba",
                    HIGGSFIELD_APROBACION="h1")
        assert r.returncode == 3 and r.stdout == "" and "quién" in r.stderr

def test_una_aprobacion_sin_quien_no_pasa():
    with tempfile.TemporaryDirectory() as repo:
        _aprobar(repo, por="")
        r = _correr(repo, "generate", "create", "--prompt", "una pieza de prueba",
                    HIGGSFIELD_APROBACION="h1")
        assert r.returncode == 3 and r.stdout == "" and "quién" in r.stderr

def test_sin_archivo_de_aprobaciones_es_codigo_3():
    with tempfile.TemporaryDirectory() as repo:
        r = _correr(repo, "generate", "create", HIGGSFIELD_APROBACION="h1")
        assert r.returncode == 3 and r.stdout == "" and "no existe" in r.stderr

def test_lo_que_no_gasta_pasa_sin_aprobacion():
    with tempfile.TemporaryDirectory() as repo:
        r = _correr(repo, "account", "status", "--json")
        assert r.returncode == 0 and "account status" in r.stdout
        r = _correr(repo, "generate", "cost", "--duration", "5")
        assert r.returncode == 0 and "generate cost" in r.stdout

def test_borrar_sigue_bloqueado_sin_aprobacion():
    with tempfile.TemporaryDirectory() as repo:
        r = _correr(repo, "projects", "delete", "x")
        assert r.returncode == 3 and r.stdout == ""

if __name__ == "__main__":
    pruebas = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    fallos = 0
    for nombre, funcion in pruebas:
        try: funcion(); print("  ok   %s" % nombre)
        except Exception as error:
            fallos += 1
            print("  ROJO %s: %s: %s" % (nombre, type(error).__name__, error))
    print("\n%d passed, %d failed" % (len(pruebas) - fallos, fallos))
    raise SystemExit(1 if fallos else 0)

