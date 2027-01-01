#!/usr/bin/env python3
"""El A1 cuida su propio disco antes de quedarse parado (POT1223L).

El A1 llegó al 99 % y dejó de tomar tareas sin avisar (necesita 5,1 GB libres). Por debajo de `LIMPIAR_GB`
borra SOLO `LISTA_CERRADA` (la descarga de npm, que se rehace sola), nunca con un `npm` en marcha ni a través de
un enlace; lo demás solo se propone. Por debajo de `PARADO_GB` avisa en el Chat Director.

    python3 scripts/puente/a1_disco.py [--simular]      # --simular: mide y dice qué haría; no borra, avisa ni guarda

Comprobación de disco para la autocuración (POT1223M).

Se ejecuta en cada pasada de a1_autocuracion.py, como mucho cada 30 minutos
y solo si el A1 responde por SSH. Un fallo se anota y no rompe la reparación
normal. Cuando el disco vuelve a permitir trabajar, se quita la espera para
mandarle trabajo (igual que tras un reinicio).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

# ── POT1223L: Limpieza de disco ────────────────────────────────────────────────

HOME = os.path.expanduser("~")
ESTADO = os.path.join(HOME, ".starseed", "a1-disco.json")
LIMPIAR_GB, PARADO_GB, ENTRE_AVISOS_S = 8.0, 5.5, 6 * 3600
#: Lo ÚNICO que se borra: {ruta exacta: usuario dueño, que es quien la borra}.
LISTA_CERRADA = {"/home/%s/.npm/_cacache" % u: u for u in ("starseed", "ubuntu")}
#: Solo se mide y se propone; borrarlo lo decide una persona.
PROPONIBLES = {"/home/starseed/.local/share/opencode": "historial de opencode",
               "/home/ubuntu/.local/share/opencode": "historial de opencode (ubuntu)",
               "/var/lib/containerd": "imágenes de contenedores",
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
            "sudo -u %s rm -rf -- %s" % (BUSCAR_NPM, ruta, ruta, LISTA_CERRADA[ruta], ruta))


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


# ── POT1223M: Comprobación de disco para autocuración ──────────────────────────

# Umbrales (coherentes con salud_medios.py)
DISCO_MIN_GB = 6.0          # Por debajo: bloquear envío de trabajo nuevo
DISCO_CRITICO_GB = 2.0      # Por debajo: esperar, no intentar limpiar en bucle
COMPROBAR_CADA_S = 30 * 60  # 30 minutos

ESTADO_DISCO = os.path.join(HOME, ".starseed", "a1-disco-autocuracion.json")


# ── Lógica pura ────────────────────────────────────────────────────────────────

def toca_comprobar(estado: dict, ahora: float) -> bool:
    """PURA (A1V0101). ¿Ha pasado el intervalo? Una fecha del futuro no vale: se comprueba ya (el 1-1 el estado decía
    «15 de enero de 2027», que dejó escrito una prueba, y el disco se llenó sin que nadie lo mirara)."""
    return not 0 <= ahora - float((estado or {}).get("ultima_comprobacion_disco") or 0) < COMPROBAR_CADA_S


def decidir_disco(sonda_disco: dict | None, estado: dict | float, ahora: float | None = None) -> tuple[str, str]:
    """PURA. Decide qué hacer según el estado del disco.

    `sonda_disco`: {"disco_libre_gb": float} o None si no hubo respuesta SSH.
    `estado`: dict guardado o timestamp float (compatibilidad).
    Devuelve (accion, motivo). Acciones: nada · bloquear · esperar · desbloquear.
    """
    ahora = time.time() if ahora is None else ahora
    
    # Normalizar estado a dict
    if isinstance(estado, (int, float)):
        estado = {"ultima_comprobacion_disco": estado}
    estado = estado or {}

    # Sin respuesta SSH -> no se consulta el disco
    if sonda_disco is None:
        return "nada", "sin SSH: no se consulta el disco"

    # Intervalo mínimo entre comprobaciones
    if not toca_comprobar(estado, ahora):
        ultima = float(estado.get("ultima_comprobacion_disco") or 0)
        return "nada", f"comprobado hace {(ahora - ultima) // 60:.0f} min"

    disco_gb = float(sonda_disco.get("disco_libre_gb") or 0)
    bloqueo_hasta = float(estado.get("disco_bloqueo_hasta") or 0)

    # Disco suficiente (>= 6 GB)
    if disco_gb >= DISCO_MIN_GB:
        if bloqueo_hasta and ahora < bloqueo_hasta:
            # Estaba bloqueado y ahora hay espacio -> desbloquear y mandar trabajo ya
            return "desbloquear", f"disco recuperado ({disco_gb:.1f} GB): se quita bloqueo y se manda trabajo"
        return "nada", f"disco suficiente ({disco_gb:.1f} GB)"

    # Disco crítico (< 2 GB): solo esperar, no intentar limpiar en bucle
    if disco_gb < DISCO_CRITICO_GB:
        return "esperar", f"disco crítico ({disco_gb:.1f} GB): se espera sin actuar"

    # Disco bajo (2-6 GB): bloquear envío de trabajo nuevo
    if not bloqueo_hasta or ahora >= bloqueo_hasta:
        # Nuevo bloqueo: dura hasta que el disco se recupere (se comprueba cada pasada)
        return "bloquear", f"disco bajo ({disco_gb:.1f} GB): se bloquea envío de trabajo nuevo"
    
    return "esperar", f"disco bajo ({disco_gb:.1f} GB): bloqueo activo"


def sondear_disco() -> dict | None:
    """Ejecuta `df -BG /home/starseed` por SSH y devuelve {"disco_libre_gb": float} o None si falla."""
    import oracle_nodo as O

    if not O._ip():
        return None
    
    # Comando para obtener espacio libre en /home/starseed en GB
    cmd = "df -BG /home/starseed 2>/dev/null | tail -1 | awk '{print $4}' | sed 's/G//'"
    rc, salida = O.ssh(cmd, timeout=30)
    
    if rc != 0:
        return None
    
    try:
        libre_gb = float(salida.strip())
        return {"disco_libre_gb": libre_gb}
    except (ValueError, AttributeError):
        return None


def _leer_estado_disco() -> dict:
    try:
        with open(ESTADO_DISCO, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def _guardar_estado_disco(datos: dict) -> None:
    os.makedirs(os.path.dirname(ESTADO_DISCO), exist_ok=True)
    tmp = ESTADO_DISCO + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ESTADO_DISCO)


def pasada_disco(estado_autocuracion: dict, sonda_ssh: dict, ahora: float | None = None) -> dict:
    """Ejecuta la comprobación de disco y actualiza el estado.

    `estado_autocuracion`: el estado principal de a1_autocuracion (para leer/escribir disco_bloqueo_hasta).
    `sonda_ssh`: resultado de `sondear()` ({"ssh": bool, ...}).
    Devuelve dict con el resultado para integrar en la respuesta de la pasada.
    """
    ahora = time.time() if ahora is None else ahora
    estado = _leer_estado_disco()

    # Solo comprobar si SSH responde
    if not sonda_ssh.get("ssh"):
        return {"hecho": "nada", "motivo": "sin SSH: no se consulta el disco", "disco_libre_gb": None}

    # (A1V0101) Antes se anotaba la hora en CADA pasada, también cuando no tocaba: con una pasada cada 5 min los
    # 30 min no se cumplían nunca y no se volvía a decidir nada.
    if not toca_comprobar(estado, ahora):
        return {"hecho": "nada", "motivo": "disco comprobado hace poco", "disco_libre_gb": estado.get("ultimo_disco_gb"),
                "disco_bloqueo_hasta": estado.get("disco_bloqueo_hasta")}

    sonda_disco = sondear_disco()
    accion, motivo = decidir_disco(sonda_disco, estado, ahora)

    # Actualizar estado
    estado["ultima_comprobacion_disco"] = ahora
    if sonda_disco:
        estado["ultimo_disco_gb"] = sonda_disco.get("disco_libre_gb")
    
    if accion == "bloquear":
        # Bloqueo indefinido hasta que el disco se recupere
        estado["disco_bloqueo_hasta"] = float("inf")
    elif accion == "desbloquear":
        estado["disco_bloqueo_hasta"] = 0
    
    _guardar_estado_disco(estado)

    # (A1V0101) La limpieza de la lista cerrada y el aviso con lo que propone existían, pero nadie los llamaba.
    limpieza = None
    if sonda_disco and sonda_disco["disco_libre_gb"] < LIMPIAR_GB:
        import oracle_nodo as O

        estado_limpieza = O._leer(ESTADO, {}) or {}
        limpieza = pasada(O.ssh, O._avisar, estado_limpieza, ahora=ahora)
        if limpieza["ok"]:
            O._escribir(ESTADO, estado_limpieza)

    # También actualizar el estado principal de autocuración para que oracle_nodo lo vea
    if accion in ("bloquear", "desbloquear"):
        estado_autocuracion["disco_bloqueo_hasta"] = estado["disco_bloqueo_hasta"]

    resultado = {
        "hecho": accion,
        "motivo": motivo,
        "disco_libre_gb": sonda_disco.get("disco_libre_gb") if sonda_disco else None,
        "disco_bloqueo_hasta": estado.get("disco_bloqueo_hasta"),
    }
    if limpieza is not None:
        resultado["limpieza"] = limpieza
    return resultado


# ── Main ───────────────────────────────────────────────────────────────────────

def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--autocuracion" in argv:
        # Modo llamado desde a1_autocuracion.py
        import a1_autocuracion as A
        estado = _leer_estado_disco()
        sonda = A.sondear()
        res = pasada_disco({}, sonda)
        print(json.dumps(res, ensure_ascii=False, indent=1))
        return 0
    # Modo standalone (POT1223L)
    import oracle_nodo as O
    simular, estado = "--simular" in argv, O._leer(ESTADO, {}) or {}
    resultado = pasada(O.ssh, O._avisar, estado, simular)
    if not simular and resultado["ok"]:
        O._escribir(ESTADO, estado)
    print(json.dumps(resultado, ensure_ascii=False))
    return 0 if resultado["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())