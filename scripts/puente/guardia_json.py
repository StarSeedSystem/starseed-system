#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Guardia genérica de JSON compartidos: cerrojo por archivo y cambio atómico condicional.

Generaliza el patrón de guardia_progreso.py a cualquier JSON compartido usando puente_io.

Uso:
  python3 scripts/puente/guardia_json.py estado colas.json
  python3 scripts/puente/guardia_json.py restaurar colas.json ~/.starseed/cerrajes/colas-old.json
"""
import contextlib
import fcntl
import json
import os
import sys
import time

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOT = os.path.expanduser("~/.starseed")


class JSONIlegible(TimeoutError):
    """El JSON no se pudo leer entero: quien iba a escribir, no escribe."""


@contextlib.contextmanager
def cerrojo(ruta, espera_s=60):
    """Flock por archivo con espera acotada."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a") as f:
        t0 = time.time()
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.time() - t0 >= espera_s:
                    raise TimeoutError("cerrojo %s ocupado" % ruta)
                time.sleep(0.25)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def leer_para_escribir(ruta, intentos=20, pausa_s=0.25):
    """Devuelve el JSON ENTERO; {} solo si no existe y nunca existió; si no, `JSONIlegible`.

    Es la lectura de quien va a ESCRIBIR después: con «si falla, {}» se borraba todo lo demás.
    """
    import puente_io as IO

    for i in range(max(1, intentos)):
        try:
            datos = IO.leer_para_escribir(ruta)
            if isinstance(datos, dict):
                return datos
        except IOError:
            pass
        if i + 1 < intentos:
            time.sleep(pausa_s)
    raise JSONIlegible("%s no se pudo leer entero: no lo piso" % os.path.basename(ruta))


def escribir(ruta, datos):
    """A un temporal propio y os.replace: nadie ve medio archivo ni pisa el temporal de otro."""
    import puente_io as IO

    IO.escribir_atomico(ruta, datos)


def cambiar_si_siguen_igual(ruta, visto, cambiado, ids, espera_s=60):
    """(DIR1212H) Escribe SOLO las entradas `ids` de `cambiado`, sobre el JSON de AHORA y bajo el cerrojo,
    y solo las que en el disco siguen como en `visto` (lo que leyó quien decidió). → los ids escritos.

    El JSON puede ser una tabla raíz o tener una clave 'tareas' o similar. Se actualiza sobre el
    contenedor apropiado y se escribe atómicamente.
    """
    with cerrojo(ruta + ".lock", espera_s):
        todo = leer_para_escribir(ruta)
        contenedor = todo.get("tareas") if isinstance(todo.get("tareas"), dict) else todo
        visto_cont = visto.get("tareas") if isinstance(visto.get("tareas"), dict) else visto
        cambiado_cont = cambiado.get("tareas") if isinstance(cambiado.get("tareas"), dict) else cambiado
        hechos = [i for i in dict.fromkeys(ids) if i in cambiado_cont and contenedor.get(i) == visto_cont.get(i)]
        for i in hechos:
            contenedor[i] = cambiado_cont[i]
        if hechos:
            escribir(ruta, todo)
    return hechos


def _cerrojo_path(ruta):
    """Ruta del cerrojo para un archivo JSON compartido."""
    nombre = os.path.basename(ruta)
    return os.path.join(DOT, "cerrojos", nombre + ".lock")


def leer_json_cerrajo(ruta):
    """Lee JSON bajo cerrojo de lectura: protege contra escritura concurrente."""
    cerrojo_ruta = _cerrojo_path(ruta)
    try:
        with cerrojo(cerrojo_ruta):
            return leer_para_escribir(ruta)
    except (TimeoutError, JSONIlegible):
        return None


def escribir_json_cerrajo(ruta, datos):
    """Escribe JSON bajo cerrojo: si el archivo no existe, lo crea; si existe, escribe sin comparar."""
    cerrojo_ruta = _cerrojo_path(ruta)
    try:
        with cerrojo(cerrojo_ruta):
            escribir(ruta, datos)
            return True
    except (TimeoutError, JSONIlegible):
        return False


def main(argv):
    orden = argv[0] if argv else "estado"
    if orden == "estado" and len(argv) > 1:
        ruta = argv[1]
        cerrojo_ruta = _cerrojo_path(ruta)
        try:
            datos = leer_json_cerrajo(ruta)
            print("JSON %s: %s legible · cerrojo %s" % (
                ruta, "sí" if datos is not None else "no",
                "activo" if os.path.exists(cerrojo_ruta) else "libre"))
        except Exception as e:
            print("Error leyendo %s: %s" % (ruta, e))
        return 0
    if orden == "restaurar" and len(argv) > 2:
        destino = argv[1]
        origen = argv[2]
        conservar_ids = set()
        if "--conservar" in argv:
            idx = argv.index("--conservar")
            conservar_ids = set(x for x in argv[idx + 1].split(",") if x)
        try:
            datos = leer_para_escribir(origen)
            actual = leer_para_escribir(destino)
            for i in conservar_ids:
                if i in actual:
                    datos[i] = actual[i]
            escribir(destino, datos)
            print("restaurado %s desde %s" % (destino, origen))
        except Exception as e:
            print("Error en restauración: %s" % e)
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))