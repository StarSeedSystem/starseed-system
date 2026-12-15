#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tope de gasto diario de los créditos de nube de Cloudroom (CLR1214A).

POR QUÉ EXISTE (14-12). Maggasukha pidió tres veces (05-12, 12-12 y 14-12) que se aprovechen los créditos de la nube
de Cloudroom: el plan gratis da 1000 créditos por ventana de 30 días y quedaban 849 sin gastar. Gastarlos de golpe
tampoco vale (se agotan el primer día y el resto del ciclo no hay nada): aquí se reparte lo que queda entre los días
que faltan para el reinicio y se limita por día.

El tope diario es CONFIGURABLE, por este orden:
  1. variable de entorno `STARSEED_CLOUDROOM_CREDITOS_DIA` (créditos por día; 0 = no gastar créditos de nube),
  2. clave `tope_creditos_dia` de `~/.starseed/cloudroom-uso.json` (se puede editar a mano desde cualquier medio),
  3. `TOPE_DIA_DEFECTO` = 90: con 849 créditos y 10 días hasta el reinicio sale a ~85 al día; el tope de 90 deja
     un margen pequeño y los gasta todos en ~10 días sin agotarlos de golpe.

Lo que se puede gastar HOY = min(tope, reparto) − gastado hoy, donde `reparto` = ceil(créditos al empezar el día ÷
días hasta el reinicio) y «gastado hoy» es lo mayor entre lo medido (usados ahora − usados en la primera lectura del
día) y lo que MetaGenesis acaba de lanzar (coste estimado por tarea, para no pasarse dentro de una misma pasada).

Módulo PURO salvo `main` (que lee `room-cli usage --json` y el archivo de uso): nada de red ni de reloj escondidos.
Las claves de la cuenta nunca pasan por aquí: solo cantidades.
"""
from __future__ import annotations

import json
import math
import os
import subprocess
import sys
import time
from datetime import datetime, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import cloudroom_creditos_1208 as CC  # noqa: E402

ENV_TOPE = "STARSEED_CLOUDROOM_CREDITOS_DIA"
ENV_COSTE = "STARSEED_CLOUDROOM_CREDITOS_POR_TAREA"
#: Créditos por día si nadie dice otra cosa (849 restantes ÷ ~10 días ≈ 85, con un pequeño margen).
TOPE_DIA_DEFECTO = 90
#: Lo que cuesta de media una tarea (hilo reutilizado o nuevo en la nube): 151 créditos en 30 días con ~12 hilos de
#: nube ≈ 12; se reserva esto al lanzar y la lectura real corrige después.
COSTE_TAREA_DEFECTO = 12
#: Sin fecha de reinicio conocida, el reparto supone este número de días.
DIAS_SIN_REINICIO = 10


def _numero(valor, defecto):
    try:
        n = float(valor)
    except (TypeError, ValueError):
        return defecto
    return n if n >= 0 else defecto


def tope_configurado(uso=None, env=None):
    """PURA: (tope por día, de dónde salió: «entorno» | «uso» | «defecto»)."""
    env = os.environ if env is None else env
    crudo = str(env.get(ENV_TOPE) or "").strip()
    if crudo != "":
        n = _numero(crudo, None)
        if n is not None:
            return int(n), "entorno"
    if isinstance(uso, dict) and uso.get("tope_creditos_dia") is not None:
        n = _numero(uso.get("tope_creditos_dia"), None)
        if n is not None:
            return int(n), "uso"
    return TOPE_DIA_DEFECTO, "defecto"


def coste_por_tarea(env=None):
    env = os.environ if env is None else env
    n = _numero(env.get(ENV_COSTE), COSTE_TAREA_DEFECTO)
    return max(1, int(n))


def _dia(ahora):
    return time.strftime("%Y-%m-%d", time.localtime(ahora))


def _fecha_reinicio(reinicia):
    """PURA: datetime UTC del reinicio (texto ISO, segundos o milisegundos); None si no se sabe."""
    if isinstance(reinicia, (int, float)) and not isinstance(reinicia, bool) and reinicia > 0:
        try:
            return datetime.fromtimestamp(reinicia / 1000 if reinicia > 1e11 else reinicia, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(reinicia, str) and reinicia.strip():
        try:
            f = datetime.fromisoformat(reinicia.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
        return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
    return None


def dias_hasta_reinicio(reinicia, ahora):
    """PURA: días (≥ 1, redondeado hacia arriba) hasta el reinicio; `DIAS_SIN_REINICIO` si no se sabe o ya pasó."""
    f = _fecha_reinicio(reinicia)
    if f is None:
        return DIAS_SIN_REINICIO
    dias = (f.timestamp() - ahora) / 86400.0
    return max(1, int(math.ceil(dias))) if dias > 0 else DIAS_SIN_REINICIO


def marcar_dia(uso, usados, ahora):
    """PURA: copia de `uso` con la línea base del día. La primera lectura de cada día fija los créditos usados al
    empezar; una lectura posterior del mismo día no la mueve. El contador de lo lanzado hoy se pone a cero con el día."""
    uso = dict(uso) if isinstance(uso, dict) else {}
    hoy = _dia(ahora)
    previo = uso.get("creditos_dia") if isinstance(uso.get("creditos_dia"), dict) else {}
    if previo.get("dia") == hoy and previo.get("usados_al_empezar") is not None:
        return uso
    if usados is None:
        return uso
    uso["creditos_dia"] = {"dia": hoy, "usados_al_empezar": usados, "lanzados": 0}
    return uso


def anotar_lanzados(uso, n, ahora):
    """PURA: copia de `uso` con `n` tareas más lanzadas hoy contra los créditos (reserva hasta la próxima lectura)."""
    uso = dict(uso) if isinstance(uso, dict) else {}
    hoy = _dia(ahora)
    previo = dict(uso.get("creditos_dia") or {}) if isinstance(uso.get("creditos_dia"), dict) else {}
    if previo.get("dia") != hoy:
        previo = {"dia": hoy, "usados_al_empezar": previo.get("usados_al_empezar"), "lanzados": 0}
    previo["lanzados"] = int(previo.get("lanzados") or 0) + max(0, int(n))
    uso["creditos_dia"] = previo
    return uso


def plan(creditos, uso, ahora, env=None):
    """PURA. Cuánto se puede gastar hoy. `creditos` = `CC.leer_creditos(...)` (usado, limite, restante, reinicia, ok).
    Devuelve {"ok", "tope_dia", "origen_tope", "reparto", "dias", "usados", "limite", "restante", "reinicia",
    "gastados_hoy", "libres_hoy", "coste_tarea", "tareas_hoy", "motivo"}.
    Sin lectura de créditos: ok False y libres_hoy None (quien llama no frena por lo que no sabe)."""
    tope, origen = tope_configurado(uso, env)
    coste = coste_por_tarea(env)
    salida = {"ok": False, "tope_dia": tope, "origen_tope": origen, "coste_tarea": coste, "reparto": None,
              "dias": None, "usados": None, "limite": None, "restante": None, "reinicia": None,
              "gastados_hoy": None, "libres_hoy": None, "tareas_hoy": None,
              "motivo": "sin lectura de los créditos de Cloudroom"}
    if not isinstance(creditos, dict) or not creditos.get("ok") or creditos.get("usado") is None:
        return salida
    usados, limite = creditos["usado"], creditos.get("limite")
    restante = creditos.get("restante")
    if restante is None and limite is not None:
        restante = max(0, limite - usados)
    base = (uso or {}).get("creditos_dia") if isinstance((uso or {}).get("creditos_dia"), dict) else {}
    hoy = _dia(ahora)
    if base.get("dia") == hoy and base.get("usados_al_empezar") is not None:
        al_empezar, lanzados = base["usados_al_empezar"], int(base.get("lanzados") or 0)
    else:
        al_empezar, lanzados = usados, 0  # primer vistazo del día: aún no se ha gastado nada que conozcamos
    medidos = max(0, usados - al_empezar)
    gastados = max(medidos, lanzados * coste)
    dias = dias_hasta_reinicio(creditos.get("reinicia"), ahora)
    restante_al_empezar = (restante if restante is not None else 0) + medidos
    reparto = int(math.ceil(restante_al_empezar / dias)) if dias else restante_al_empezar
    efectivo = min(tope, reparto)
    libres = max(0, min(efectivo - gastados, restante if restante is not None else efectivo))
    salida.update(ok=True, reparto=reparto, dias=dias, usados=usados, limite=limite, restante=restante,
                  reinicia=creditos.get("reinicia"), gastados_hoy=gastados, libres_hoy=int(libres),
                  tareas_hoy=int(libres // coste))
    salida["motivo"] = ("créditos %s/%s · hoy %d de %d (tope %d %s, reparto %d en %d día(s)) · caben %d tarea(s)"
                        % (_n(usados), _n(limite), gastados, efectivo, tope, origen, reparto, dias, salida["tareas_hoy"]))
    return salida


def _n(v):
    return "?" if v is None else ("%g" % v)


def leer_plan(run=subprocess.run, cli=None, uso=None, ahora=None, timeout=45, env=None):
    """(plan, creditos): lee `room-cli usage --json` (solo lectura) y calcula el plan. Nunca lanza; si la orden
    falla, plan con ok False."""
    ahora = time.time() if ahora is None else ahora
    creditos = None
    try:
        if cli is None:
            import medio_cloudroom as MCR

            cli = MCR.cli_path()
        p = run([cli, "usage", "--json"], capture_output=True, text=True, timeout=timeout)
        if p.returncode == 0:
            d = json.loads(p.stdout or "null")
            d = d.get("data", d) if isinstance(d, dict) and isinstance(d.get("data"), dict) else d
            creditos = CC.leer_creditos(d, {}, [], datetime.fromtimestamp(ahora, timezone.utc))
    except (OSError, subprocess.SubprocessError, ValueError):
        creditos = None
    return plan(creditos, uso, ahora, env), creditos


def main(argv):
    import medio_cloudroom as MCR

    uso = MCR.leer_uso()
    p, _c = leer_plan(uso=uso)
    print(json.dumps(p, ensure_ascii=False, indent=1) if "--json" in argv else p["motivo"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
