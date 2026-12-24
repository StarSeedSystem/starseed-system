#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HRV1224 · Escáner de seguridad de skills: ninguna skill de terceros llega a un agente sin pasar por aquí.

Motor: SkillSpector (NVIDIA, Apache-2.0), en local y sin modelos (`--no-llm`); solo puede consultar en OSV.dev el nombre y
la versión de las dependencias. Su nota global no decide: medida el 24-12, marca «DO_NOT_INSTALL» en skills oficiales
porque también cuenta los ejemplos y las pruebas. Aquí decide DÓNDE está el hallazgo:

  frena       un hallazgo crítico en el código o en las instrucciones que lee el agente
  avisa       hallazgos altos en esas mismas partes, o una skill que no se pudo leer entera
  limpia      nada de lo anterior
  sin-revisar no hay escáner, se pasó de tiempo o falló. No frena, pero se dice siempre.

Un falso positivo se acepta en config/skills-aceptadas.json ({"huella": "motivo"}), con su motivo y en un commit.
CLI: escaner_skills.py <carpeta> [<carpeta>…] · sale con 2 si alguna frena. Contrato: architecture/herramientas-video-1224.md
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import tempfile

import herramientas_1224 as H

ACEPTADAS = os.path.join(H.RAIZ, "config", "skills-aceptadas.json")
TOPE_S = 600
#: Lo que un agente ejecuta u obedece. El resto (docs, tests, comments) se cuenta pero no decide.
SUPERFICIES = ("code", "instructions")


def huella_carpeta(carpeta):
    """La huella del contenido: si algo cambia, se vuelve a revisar."""
    h = hashlib.sha256(H.VERSION_ESCANER.encode())
    for raiz, dirs, archivos in os.walk(carpeta):
        dirs[:] = sorted(d for d in dirs if d != ".git")
        for a in sorted(archivos):
            ruta = os.path.join(raiz, a)
            h.update(os.path.relpath(ruta, carpeta).encode() + b"\0")
            if os.path.islink(ruta):
                h.update(os.readlink(ruta).encode())
            else:
                with open(ruta, "rb") as f:
                    h.update(hashlib.sha256(f.read()).digest())
    return h.hexdigest()


def dictamen(informe, aceptadas=()):
    """PURA. {estado, motivos} a partir del JSON de SkillSpector."""
    if not isinstance(informe, dict) or not informe.get("execution_successful"):
        return {"estado": "sin-revisar", "motivos": ["el escáner no terminó"]}
    criticos, altos = [], []
    for i in informe.get("issues") or []:
        # Sin superficie declarada se trata como código: ante la duda, cuenta.
        if (i.get("surface") or "code") not in SUPERFICIES or i.get("match_fingerprint") in aceptadas:
            continue
        lugar = i.get("location") or {}
        dicho = "%s en %s:%s [%s]" % (i.get("pattern") or i.get("id"), lugar.get("file"), lugar.get("start_line"),
                                      str(i.get("match_fingerprint") or "")[:12])
        if i.get("severity") == "CRITICAL":
            criticos.append(dicho)
        elif i.get("severity") == "HIGH":
            altos.append(dicho)
    if criticos:
        return {"estado": "frena", "motivos": criticos}
    if not (informe.get("analysis_completeness") or {}).get("is_complete", False):
        altos.append("no se pudo leer entera")
    return {"estado": "avisa" if altos else "limpia", "motivos": altos}


def _escanear(carpeta, ejecutable):
    with tempfile.TemporaryDirectory() as tmp:
        salida = os.path.join(tmp, "informe.json")
        # Sale con 1 cuando la nota es alta: lo que vale es el informe, no el código de salida.
        subprocess.run([ejecutable, "scan", os.path.abspath(carpeta), "--no-llm", "--format", "json", "--output", salida],
                       cwd=tmp, capture_output=True, timeout=TOPE_S,
                       env={"PATH": os.environ.get("PATH", ""), "HOME": tmp, "LANG": "C.UTF-8"})
        with open(salida, encoding="utf-8") as f:
            return json.load(f)


def _leer(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def revisar(carpeta, casa=None, escanear=None, aceptadas=None):
    """El dictamen de una carpeta. El informe se guarda por contenido: lo que no cambió no se vuelve a escanear."""
    aceptadas = (_leer(ACEPTADAS) or {}) if aceptadas is None else aceptadas
    try:
        cache = os.path.join(casa or os.path.expanduser("~"), ".starseed", "escaner-skills", huella_carpeta(carpeta) + ".json")
        informe = _leer(cache)
        if informe is None:
            if escanear is None:
                ejecutable = H.ruta_escaner(casa)
                if not os.path.exists(ejecutable):
                    return {"estado": "sin-revisar", "motivos": ["SkillSpector no está instalado en este nodo"]}
                escanear = lambda c: _escanear(c, ejecutable)  # noqa: E731
            informe = escanear(carpeta)
            if isinstance(informe, dict) and informe.get("execution_successful"):
                os.makedirs(os.path.dirname(cache), exist_ok=True)
                with open(cache + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(informe, f, ensure_ascii=False)
                os.replace(cache + ".tmp", cache)
    except subprocess.TimeoutExpired:
        return {"estado": "sin-revisar", "motivos": ["tardó más de %d s" % TOPE_S]}
    except (OSError, ValueError) as e:
        return {"estado": "sin-revisar", "motivos": ["el escáner falló (%s)" % type(e).__name__]}
    return dictamen(informe, aceptadas)


def filtrar_plan(plan, revisar_uno=revisar, decir=print):
    """El plan de `skills_1213` sin las skills que frenan. Dice cada skill que no salió limpia."""
    dictamenes, pasan = {}, []
    for a in plan:
        origen = a.get("origen_real") or a["origen"]
        if origen not in dictamenes:
            # Con `--desde HOST` la skill vive en otra máquina: allí se revisó al enlazarla.
            d = dictamenes[origen] = revisar_uno(origen) if os.path.isdir(origen) else \
                {"estado": "sin-revisar", "motivos": ["la carpeta no está en esta máquina"]}
            if d["estado"] != "limpia":
                decir("  seguridad · %s: %s/%s · %s" % (d["estado"], a["repo"], a["nombre"], "; ".join(d["motivos"][:3])))
        if dictamenes[origen]["estado"] != "frena":
            pasan.append(a)
    return pasan


def main(argv):
    if not argv or argv[0].startswith("-"):
        print(__doc__)
        return 1
    frenadas = 0
    for carpeta in argv:
        d = revisar(carpeta)
        frenadas += d["estado"] == "frena"
        print("%s · %s%s" % (d["estado"], carpeta, "".join("\n    " + m for m in d["motivos"])))
    return 2 if frenadas else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
