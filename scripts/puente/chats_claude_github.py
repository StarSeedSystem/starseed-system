#!/usr/bin/env python3
"""Los chats de Claude que trabajan en la nube, vistos por lo que suben a GitHub (POT1223D).

Un chat en la nube no puede escribir en la Mac, así que MetaGenesis no lo veía aunque subiera código. Aquí se leen
las ramas `claude/*` con su propuesta de cambio abierta y se escribe `~/.starseed/direccion/chats-claude-github.json`:

  leidoMs     cuándo contestó GitHub por última vez (null: nunca). `edadMin` es su edad al escribir el archivo.
  error       por qué no se pudo leer esta vez (null: lectura buena). Se conserva la lectura anterior con su `leidoMs`.
  activos     cuántos chats tienen un commit en los últimos 30 min. Sin ninguna lectura es null, nunca 0.
  parcial     hay más ramas de las que caben en dos llamadas: `activos` es entonces un mínimo.
  chats       [{rama, titulo, ultimaActividadMs, activo}], los de las últimas 24 h, el más reciente primero.

Como mucho dos llamadas a la API por pasada. Solo lee: no abre ni cierra fichas de `procesos_direccion.py`. Los títulos
son texto de terceros: se limpian y se guardan como datos.   Uso: chats_claude_github.py [--json]
"""
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from procesos_direccion import VIDA_MIN, instante, limpiar  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SALIDA = os.path.join(os.path.expanduser("~"), ".starseed", "direccion", "chats-claude-github.json")
PREFIJO = "claude/"
VISIBLE_H = 24
#: Un reloj algo adelantado no apaga un chat; una fecha muy futura no lo deja activo para siempre.
ADELANTO_S = 300
#: `alta-capacidad-nube.py` ya cuenta sus sesiones: avisan en `claude/parada/…` y, si no pueden empujar a `nube/cc-…`,
#: dejan su único commit, con este asunto, en la rama `claude/…` que les dio la sesión.
PARADA = "claude/parada/"
ASUNTO_CARRIL = "Carril de alta capacidad en la nube"

_REFS = """%s: refs(refPrefix: "refs/heads/claude/", first: 100, after: $%s, orderBy: {field: ALPHABETICAL, direction: %s}) {
  pageInfo { endCursor } totalCount
  nodes { name target { ... on Commit { committedDate messageHeadline } }
          associatedPullRequests(first: 1, states: OPEN) { nodes { title } } } }"""
#: Cien ramas desde cada punta del alfabeto: 200 por llamada, 400 por pasada.
CONSULTA = "query($owner: String!, $repo: String!, $a: String, $z: String) { repository(owner: $owner, name: $repo) {\n%s\n%s\n} }" % (
    _REFS % ("inicio", "a", "ASC"), _REFS % ("final", "z", "DESC"))


def gh_real(cursores):
    """Una llamada a GitHub. Lanza RuntimeError con un motivo legible si no hay respuesta completa."""
    orden = ["gh", "api", "graphql", "-F", "owner={owner}", "-F", "repo={repo}", "-f", "query=" + CONSULTA]
    for nombre, valor in cursores.items():
        orden += ["-f", "%s=%s" % (nombre, valor)]
    try:
        r = subprocess.run(orden, cwd=RAIZ, capture_output=True, text=True, timeout=45, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError) as e:
        raise RuntimeError("no se pudo llamar a GitHub (%s)" % type(e).__name__)
    if r.returncode != 0:
        raise RuntimeError("GitHub no dio los datos (gh terminó con código %d)" % r.returncode)
    return json.loads(r.stdout)


def leer(gh=gh_real):
    """(ramas, parcial) con una llamada, o dos si hay más de 200 ramas."""
    ramas, cursores, total = {}, {}, 0
    for _ in range(2):
        repo = gh(cursores)["data"]["repository"]
        for lado, cursor in (("inicio", "a"), ("final", "z")):
            total = repo[lado]["totalCount"]
            cursores[cursor] = repo[lado]["pageInfo"]["endCursor"]
            for n in repo[lado]["nodes"]:
                propuestas = n["associatedPullRequests"]["nodes"]
                ramas[PREFIJO + n["name"]] = {"rama": PREFIJO + n["name"], "fecha": n["target"].get("committedDate"),
                                              "asunto": n["target"].get("messageHeadline") or "",
                                              "titulo": propuestas[0]["title"] if propuestas else None}
        if len(ramas) >= total:
            break
    return list(ramas.values()), len(ramas) < total


def decidir(ramas, ahora):
    """PURA: los chats de las últimas 24 h, con `activo` si su último commit tiene menos de 30 min."""
    chats = []
    for r in ramas:
        if r["rama"].startswith(PARADA) or ASUNTO_CARRIL in r["asunto"]:
            continue
        t = instante(r["fecha"])
        if t is not None and -ADELANTO_S <= ahora - t <= VISIBLE_H * 3600:
            chats.append({"rama": r["rama"], "titulo": limpiar(r["titulo"], 120) or None,
                          "ultimaActividadMs": int(t * 1000), "activo": ahora - t <= VIDA_MIN * 60})
    return sorted(chats, key=lambda c: (-c["ultimaActividadMs"], c["rama"]))


def pasada(gh=gh_real, ruta=SALIDA, ahora=None):
    ahora = time.time() if ahora is None else ahora
    try:
        ramas, parcial = leer(gh)
        chats = decidir(ramas, ahora)
        datos = {"leidoMs": int(ahora * 1000), "error": None, "parcial": parcial,
                 "activos": sum(c["activo"] for c in chats), "chats": chats}
    except (RuntimeError, ValueError, KeyError, TypeError, AttributeError) as e:
        datos = {"leidoMs": None, "parcial": None, "activos": None, "chats": None}
        try:
            with open(ruta, encoding="utf-8") as f:
                anterior = json.load(f)
            datos = {k: anterior[k] for k in datos}
        except (OSError, ValueError, KeyError, TypeError):
            pass
        datos["error"] = str(e) if isinstance(e, RuntimeError) else "GitHub contestó algo que no se entiende"
    datos["edadMin"] = None if datos["leidoMs"] is None else max(0, int((ahora - datos["leidoMs"] / 1000) // 60))
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)
    return datos


if __name__ == "__main__":
    d = pasada()
    cuenta = "sin datos todavía" if d["activos"] is None else "%d activos, leído hace %d min" % (d["activos"], d["edadMin"])
    print(json.dumps(d, ensure_ascii=False) if "--json" in sys.argv else "Chats de Claude: %s%s" % (
        cuenta, " · " + d["error"] if d["error"] else ""))
    sys.exit(1 if d["error"] else 0)
