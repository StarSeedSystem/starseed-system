# -*- coding: utf-8 -*-
"""Validador del entorno de ejecución de StarSeed OS (AB1002 · 2026-12-03).

EL CASO REAL: varias olas perdieron horas por el MEDIO y no por el código (npm
con `omit=dev`, disco lleno, python viejo). Aquí se mide el entorno y sale UN
informe JSON legible. Puro y auto-contenido: importable sin efectos
secundarios, sin módulos de red, sin credenciales (mira SOLO la existencia de
los archivos de entorno, jamás su contenido) y sin git. El freno de disco del
enjambre (6/2 GB) sigue siendo asunto de guardia_disco.py; aquí solo se mide.

Interfaz pequeña, comportamiento profundo detrás:
  · validar_entorno(**fuentes) → dict del informe (JSON-able)
  · informe_json(**fuentes)    → str JSON con indent=2 y acentos intactos
  · main()                     → CLI; sale 0 con «ok»/«aviso» y 1 con «error»
Las lecturas son inyectables (version_python, busca_modulo, existe,
lector_disco, raiz, hogar): las pruebas ejercitan la interfaz con dobles.
"""
import importlib.util
import json
import shutil
import sys
from pathlib import Path

TAREA = "AB1002"
PYTHON_MINIMO = (3, 10)
MINIMO_LIBRE_GIB = 1.0
MODULOS_CLAVE = ("hermes_tools",)
CONFIG_CRITICA = ("starseed.config.json",)
CONFIG_CONSEJO = (("~/.starseed/env", (".starseed", "env")), ("~/.hermes/.env", (".hermes", ".env")))


def _gib(cantidad: float) -> float:
    return round(cantidad / 1024 ** 3, 2)


def _ver_python(version: tuple) -> dict:
    return {"version": ".".join(str(n) for n in version),
            "minima": ".".join(str(n) for n in PYTHON_MINIMO),
            "ok": version[:2] >= PYTHON_MINIMO}


def _ver_modulos(busca_modulo) -> list:
    """Sondea con find_spec (no importa: sin efectos secundarios). No crítico."""
    filas = []
    for nombre in MODULOS_CLAVE:
        try:
            disponible = busca_modulo(nombre) is not None
        except Exception:  # un sondeo no puede tumbar la validación
            disponible = False
        filas.append({"nombre": nombre, "disponible": disponible, "critico": False})
    return filas


def _ver_config(raiz, hogar, existe) -> list:
    """Existencia de la configuración del sistema; NUNCA se lee el contenido (claves)."""
    pares = [(n, raiz / n, True) for n in CONFIG_CRITICA]
    pares += [(e, hogar.joinpath(*p), False) for e, p in CONFIG_CONSEJO]
    return [{"nombre": n, "ruta": str(r), "presente": existe(r), "critico": c} for n, r, c in pares]


def _ver_disco(raiz, lector_disco) -> dict:
    """Espacio libre en la raíz del repo. Umbral: MINIMO_LIBRE_GIB (lo publica el informe)."""
    uso = lector_disco(str(raiz))
    return {"ruta": str(raiz), "total_gib": _gib(uso.total), "usado_gib": _gib(uso.used),
            "libre_gib": _gib(uso.free), "minimo_libre_gib": MINIMO_LIBRE_GIB,
            "ok": uso.free >= MINIMO_LIBRE_GIB * 1024 ** 3}


def validar_entorno(raiz=None, hogar=None, version_python=None, busca_modulo=None,
                    existe=None, lector_disco=None) -> dict:
    """El informe completo del entorno (LA interfaz): «error» ante lo crítico
    (python viejo, sin starseed.config.json, disco bajo el mínimo), «aviso»
    ante lo de Hermes (hermes_tools, archivos de entorno), «ok» si no.
    """
    raiz = Path(raiz) if raiz else Path(__file__).resolve().parent.parent
    hogar = Path(hogar) if hogar else Path.home()
    version_python = version_python or (lambda: sys.version_info[:3])
    busca_modulo = busca_modulo or importlib.util.find_spec
    existe = existe or (lambda ruta: Path(ruta).exists())
    lector_disco = lector_disco or shutil.disk_usage
    python = _ver_python(version_python())
    modulos = _ver_modulos(busca_modulo)
    config = _ver_config(raiz, hogar, existe)
    disco = _ver_disco(raiz, lector_disco)
    errores = []
    if not python["ok"]:
        errores.append("Python %s < mínima %s" % (python["version"], python["minima"]))
    errores += ["Falta la configuración crítica %s" % f["nombre"]
                for f in config if f["critico"] and not f["presente"]]
    if not disco["ok"]:
        errores.append("Solo %.2f GiB libres en %s (mínimo %.2f)"
                       % (disco["libre_gib"], disco["ruta"], MINIMO_LIBRE_GIB))
    avisos = ["El módulo clave %s no está disponible" % f["nombre"]
              for f in modulos if not f["disponible"]]
    avisos += ["Sin %s (solo aviso: vive en la máquina de Hermes)" % f["nombre"]
               for f in config if not f["critico"] and not f["presente"]]
    estado = "error" if errores else ("aviso" if avisos else "ok")
    return {
        "tarea": TAREA, "sistema": "StarSeed OS", "estado": estado,
        "python": python, "modulos": modulos, "configuracion": config, "disco": disco,
        "avisos": avisos, "errores": errores}


def informe_json(**fuentes) -> str:
    """El informe como JSON legible (indent=2, acentos intactos)."""
    return json.dumps(validar_entorno(**fuentes), ensure_ascii=False, indent=2)


def main(argv=None, **fuentes) -> int:
    """CLI: imprime el informe JSON; sale 0 con «ok»/«aviso», 1 con «error»."""
    argv = sys.argv[1:] if argv is None else argv
    if argv:
        print("Uso: python3 scripts/validar-entorno.py (sin argumentos)", file=sys.stderr)
        return 2
    print(informe_json(**fuentes))
    return 1 if validar_entorno(**fuentes)["estado"] == "error" else 0


if __name__ == "__main__":
    sys.exit(main())
