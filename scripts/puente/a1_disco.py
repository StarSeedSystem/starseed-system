#!/usr/bin/env python3
"""El A1 cuida su propio disco antes de quedarse parado (POT1223L).

El A1 llegó al 99 % y dejó de tomar tareas sin avisar (necesita 5,1 GB libres). Por debajo de `LIMPIAR_GB`
borra SOLO `LISTA_CERRADA` (la descarga de npm, que se rehace sola), nunca con un `npm` en marcha ni a través de
un enlace; lo demás solo se propone. Por debajo de `PARADO_GB` avisa en el Chat Director.

    python3 scripts/puente/a1_disco.py [--simular]      # --simular: mide y dice qué haría; no borra, avisa ni guarda
"""
import json
import os
import sys
import time

ESTADO = os.path.join(os.path.expanduser("~"), ".starseed", "a1-disco.json")
LIMPIAR_GB, PARADO_GB, ENTRE_AVISOS_S = 8.0, 5.5, 6 * 3600
#: Lo ÚNICO que se borra: {ruta exacta: usuario dueño, que es quien la borra}.
LISTA_CERRADA = {"/home/%s/.npm/_cacache" % u: u for u in ("starseed", "ubuntu")}
#: Solo se mide y se propone; borrarlo lo decide una persona.
PROPONIBLES = {"/home/starseed/.local/share/opencode": "historial de opencode",
               "/home/starseed/.claude/projects": "historial de Claude", "/home/starseed/.codex": "historial de Codex",
               "/home/starseed/.hermes": "datos e historial de Hermes",
               "/var/lib/docker": "imágenes de contenedores", "/var/lib/containers": "imágenes de contenedores",
               "/home/starseed/.starseed/venvs": "entornos de Python", "/home/starseed/.venv-hf": "entorno de Hugging Face",
               "/home/starseed/.starseed/produccion": "producciones"}
#: `np[mx]` no se encuentra a sí mismo en la orden que lo busca. pgrep: 0 = hay, 1 = no hay, otro = no se sabe.
BUSCAR_NPM = "pgrep -f '(^|[ /])np[mx]( |$|-cli)' >/dev/null 2>&1"


def decidir(medida):
    """PURA. `medida`: {libre_gb, candidatos: [{ruta, gb, enlace}], npm}. Devuelve {limpiar, proponer, parado, motivo}.

    `gb` None = no dio tiempo a medirlo. `npm` solo es «no hay» si es False: sin saberlo, no se borra nada."""
    try:
        libre = float(medida.get("libre_gb"))
    except (TypeError, ValueError):
        return {"limpiar": [], "proponer": [], "parado": False, "motivo": "no sé cuánto disco le queda al A1"}
    motivo = "al A1 le quedan %.1f GB de disco" % libre
    con_peso = [c for c in medida.get("candidatos") or [] if libre < LIMPIAR_GB and c.get("gb") != 0]
    limpiar = [c["ruta"] for c in con_peso if c["ruta"] in LISTA_CERRADA and c.get("enlace") is False]
    if limpiar and medida.get("npm") is not False:
        limpiar, motivo = [], motivo + "; hay un npm en marcha (o no se pudo saber): no se limpia nada"
    proponer = sorted((c for c in con_peso if c["ruta"] not in LISTA_CERRADA), key=lambda c: -(c.get("gb") or 0))
    return {"limpiar": limpiar, "proponer": proponer, "parado": libre < PARADO_GB, "motivo": motivo}


def texto_aviso(decision):
    """PURA. Lo que se dice en el Chat Director cuando el A1 está parado por disco."""
    lineas = ["- %s (%s): %s" % (PROPONIBLES.get(c["ruta"], "otros datos"), c["ruta"], "tamaño sin medir"
                                 if c.get("gb") is None else "%.1f GB" % c["gb"]) for c in decision["proponer"]]
    return ("El A1 está parado por disco: %s y así no toma tareas. " % decision["motivo"]
            + ("Propongo revisar esto, que no borro solo:\n" + "\n".join(lineas) if lineas
               else "No encontré nada más que proponer: hay que mirar el disco a mano."))


def orden_medir():
    """Una sola orden de lectura. Los tamaños solo se miden si falta sitio (`du` cuesta)."""
    return ("export LC_ALL=C; L=$(df -B1 --output=avail /home/starseed | tail -1 | tr -d ' '); echo \"libre $L\"; "
            "%s; echo \"procesos $?\"; [ \"$L\" -lt %d ] || exit 0; for r in %s; do sudo test -e $r || continue; "
            "E=si; [ \"$(sudo readlink -f $r)\" = $r ] && E=no; "
            "echo \"peso $r $(sudo timeout 40 du -sxB1 $r 2>/dev/null | cut -f1 | grep . || echo x) $E\"; done"
            % (BUSCAR_NPM, int(LIMPIAR_GB * 1e9), " ".join([*LISTA_CERRADA, *PROPONIBLES])))


def leer_medida(salida):
    """PURA. La medida desde la salida de `orden_medir`; las rutas que no pedimos y las líneas raras se ignoran."""
    medida = {"libre_gb": None, "npm": None, "candidatos": []}
    for p in (linea.split() for linea in str(salida or "").splitlines()):
        if len(p) == 2 and p[0] == "libre" and p[1].isdigit():
            medida["libre_gb"] = int(p[1]) / 1e9
        elif len(p) == 2 and p[0] == "procesos":
            medida["npm"] = {"0": True, "1": False}.get(p[1])
        elif len(p) == 4 and p[0] == "peso" and p[1] in {**LISTA_CERRADA, **PROPONIBLES}:
            gb = int(p[2]) / 1e9 if p[2].isdigit() else None
            medida["candidatos"].append({"ruta": p[1], "gb": gb, "enlace": p[3] != "no"})
    return medida


def orden_limpiar(ruta):
    """La orden que borra UNA ruta de la lista cerrada (otra: ValueError). Repite allí lo del npm y lo del enlace."""
    if ruta not in LISTA_CERRADA:
        raise ValueError("ruta fuera de la lista cerrada")
    return ("%s; [ $? -eq 1 ] || exit 75; [ \"$(sudo readlink -f %s)\" = %s ] || exit 76; "
            "sudo -u %s rm -rf --one-file-system -- %s" % (BUSCAR_NPM, ruta, ruta, LISTA_CERRADA[ruta], ruta))


def pasada(ejecutar, avisar, estado=None, simular=False, ahora=None):
    """`ejecutar(orden, timeout=…)` → (rc, salida) en el A1; `avisar(texto)` → Chat Director. Anota en `estado`."""
    estado, ahora = {} if estado is None else estado, time.time() if ahora is None else ahora
    rc, salida = ejecutar(orden_medir(), timeout=600)
    if rc != 0:
        return {"ok": False, "motivo": "no pude medir el disco del A1"}
    decision = decidir(leer_medida(salida))
    if simular:
        return {"ok": True, "simulado": True, **decision}
    limpiado = [r for r in decision["limpiar"] if ejecutar(orden_limpiar(r), timeout=300)[0] == 0]
    if limpiado:  # se avisa con lo que queda DESPUÉS de limpiar
        rc, salida = ejecutar(orden_medir(), timeout=600)
        decision = decidir(leer_medida(salida)) if rc == 0 else decision
    if not decision["parado"]:
        estado.pop("avisado", None)
    elif ahora - float(estado.get("avisado") or 0) >= ENTRE_AVISOS_S:
        avisar(texto_aviso(decision))
        estado["avisado"] = ahora
    return {"ok": True, "limpiado": limpiado, **{k: decision[k] for k in ("parado", "proponer", "motivo")}}


def main(argv=None):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import oracle_nodo as O
    simular, estado = "--simular" in (sys.argv[1:] if argv is None else argv), O._leer(ESTADO, {}) or {}
    resultado = pasada(O.ssh, O._avisar, estado, simular)
    if not simular and resultado["ok"]:
        O._escribir(ESTADO, estado)
    print(json.dumps(resultado, ensure_ascii=False))
    return 0 if resultado["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
