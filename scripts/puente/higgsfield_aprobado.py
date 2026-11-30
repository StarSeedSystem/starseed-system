#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A/HGF1129B): propuestas, aprobación humana, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
La sesión se comprueba con `higgsfield account status --json` (código 0) y se lanza
con HIGGSFIELD_APROBACION=<id> y el argv EXACTO aprobado (mismo sha256). Hay tope de
proyecto y tope mensual de la cuenta (`cuenta.json` → `creditos_mes`); el gasto real
se cruza con `higgsfield account transactions --json`. Nunca reintenta.
"""
from __future__ import annotations
import hashlib, inspect, json, os, shlex, shutil, subprocess
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(RAIZ, "starseed_memory_root", "produccion", "higgsfield")
UMBRAL_AVISO = 0.8

def _argv(comando):
    return shlex.split(comando) if isinstance(comando, str) else [str(x) for x in (comando or [])]

def hash_comando(comando):
    """sha256 del argv normalizado: cambiar un argumento cambia el hash."""
    crudo = json.dumps(_argv(comando), ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()

def aprobar(propuesta, por, ahora=None, aprobada=True, motivo=""):
    """Guarda el sha256 del comando, quién aprueba y cuándo."""
    return {"id": str(propuesta.get("id") or ""), "proyecto": propuesta.get("proyecto"),
            "estado": "aprobada" if aprobada else "rechazada",
            "sha256": hash_comando(propuesta.get("comando")), "por": str(por or "").strip(),
            "cuando": (ahora or datetime.now(timezone.utc)).isoformat(), "motivo": str(motivo or "")}

def rechazar(propuesta, por, ahora=None, motivo=""):
    return aprobar(propuesta, por, ahora=ahora, aprobada=False, motivo=motivo)

def _mes(texto):
    try: fecha = datetime.fromisoformat(str(texto).replace("Z", "+00:00"))
    except (TypeError, ValueError): return None
    return (fecha.year, fecha.month)

def gasto_mes(gastos, ahora=None):
    """Créditos del registro en el mes natural de `ahora` (incluye los que no traen fecha)."""
    ref = ahora or datetime.now(timezone.utc)
    return round(sum(float(g.get("creditos") or 0) for g in gastos or []
                     if _mes(g.get("cuando")) in (None, (ref.year, ref.month))), 4)

def presupuesto(proyecto, gastos, limite, estimado=0.0):
    """(pasa, motivo, aviso): aviso al 80 %, parada al 100 % sin pasarse del límite."""
    if limite is None: return True, "", ""
    usado = round(sum(float(g.get("creditos") or 0) for g in gastos or [] if str(g.get("proyecto")) == str(proyecto)), 4)
    tope = float(limite)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto de %s agotado: %.2f de %.2f créditos" % (proyecto, usado, tope), ""
    if usado >= tope * UMBRAL_AVISO:
        return True, "", "presupuesto de %s al %.0f %% (%.2f de %.2f créditos)" % (proyecto, 100.0 * usado / tope, usado, tope)
    return True, "", ""

def presupuesto_mensual(usado, limite, estimado=0.0):
    """Tope mensual de la cuenta: aviso al 80 % y parada al 100 %."""
    if limite is None: return True, "", ""
    tope, usado = float(limite), float(usado)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), ""
    if usado >= tope * UMBRAL_AVISO:
        return True, "", "presupuesto mensual al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
    return True, "", ""

def puede_ejecutar(propuesta, aprobacion, gastos, limite, limite_mes=None, ahora=None, usado_mes=None):
    """Solo con aprobación completa, hash intacto y presupuesto de proyecto y mes disponibles."""
    if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada": return False, "sin aprobación de una persona", ""
    if not aprobacion.get("por") or not aprobacion.get("cuando"): return False, "la aprobación no dice quién ni cuándo", ""
    if aprobacion.get("proyecto") != propuesta.get("proyecto"): return False, "el proyecto cambió desde la aprobación", ""
    if aprobacion.get("sha256") != hash_comando(propuesta.get("comando")): return False, "el comando cambió desde la aprobación (sha256 no coincide)", ""
    ok, motivo, aviso = presupuesto(propuesta.get("proyecto"), gastos, limite, propuesta.get("creditos_estimados"))
    if not ok: return ok, motivo, aviso
    usado = gasto_mes(gastos, ahora) if usado_mes is None else usado_mes
    ok2, motivo2, aviso2 = presupuesto_mensual(usado, limite_mes, propuesta.get("creditos_estimados"))
    if not ok2: return ok2, motivo2, aviso2
    return True, "", "; ".join(x for x in (aviso, aviso2) if x)

def _leer(base, nombre, defecto):
    try:
        with open(os.path.join(base, nombre), encoding="utf-8") as f: return json.load(f)
    except (OSError, ValueError): return defecto

def _gastos(base):
    try:
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f: return [json.loads(l) for l in f if l.strip()]
    except (OSError, ValueError): return []

def _limite(limites, proyecto):
    valor = (limites.get("proyectos") or limites).get(str(proyecto)) if isinstance(limites, dict) else None
    if isinstance(valor, dict): valor = valor.get("creditos")
    if valor is None: return None
    try: return float(valor)
    except (TypeError, ValueError): return None

def _limite_mes(cuenta):
    valor = cuenta.get("creditos_mes") if isinstance(cuenta, dict) else None
    try: return None if valor is None else float(valor)
    except (TypeError, ValueError): return None

def guardar_aprobacion(aprobacion, base=DIR):
    os.makedirs(base, exist_ok=True)
    datos = _leer(base, "aprobaciones.json", {})
    datos[str(aprobacion["id"])] = aprobacion
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False, indent=1)

def anotar_gasto(gasto, base=DIR):
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "gasto.jsonl"), "a", encoding="utf-8") as f: f.write(json.dumps(gasto, ensure_ascii=False) + "\n")

def _cli(correr, argv):
    """Corre una orden del CLI; devuelve su JSON si el código es 0, o None."""
    try: resultado = correr(argv)
    except (OSError, subprocess.SubprocessError): return None
    if resultado.get("codigo") != 0: return None
    try: return json.loads(resultado.get("stdout") or "null")
    except (TypeError, ValueError): return None

def _num(dato, *claves):
    for clave in claves:
        if isinstance(dato, dict) and dato.get(clave) is not None:
            try: return float(dato[clave])
            except (TypeError, ValueError): pass
    return None

def saldo_cuenta(estado):
    """Saldo real de la cuenta según `account status --json`."""
    return _num(estado, "credits", "creditos", "balance", "saldo", "remaining", "restantes")

def gasto_transacciones(movimientos, ahora=None):
    """Créditos gastados según `account transactions --json` en el mes natural de `ahora`."""
    if isinstance(movimientos, dict): movimientos = movimientos.get("transactions") or movimientos.get("movimientos") or []
    ref = ahora or datetime.now(timezone.utc)
    total = 0.0
    for m in movimientos or []:
        if not isinstance(m, dict): continue
        fecha = m.get("when") or m.get("cuando") or m.get("created_at") or m.get("date") or m.get("fecha")
        if _mes(fecha) not in (None, (ref.year, ref.month)): continue
        total += abs(_num(m, "credits", "creditos", "amount", "monto", "cost") or 0.0)
    return round(total, 4)

def _creditos(resultado, propuesta):
    try:
        valor = _num(json.loads(resultado.get("stdout") or "{}"), "credits", "creditos")
        if valor is not None: return valor
    except (TypeError, ValueError): pass
    try: return float(propuesta.get("creditos_estimados") or 0)
    except (TypeError, ValueError): return 0.0

def _lanzar(argv, env=None):
    entorno = dict(os.environ)
    if env: entorno.update({str(k): str(v) for k, v in env.items()})
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=entorno)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def _invocar(lanzar, argv, env):
    """Usa `_lanzar` por defecto; acepta un `lanzar` antiguo de un solo argumento."""
    if lanzar is None: return _lanzar(argv, env)
    try:
        n = len([p for p in inspect.signature(lanzar).parameters.values()
                 if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)])
    except (TypeError, ValueError): n = 1
    return lanzar(argv, env) if n >= 2 else lanzar(argv)

def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None, cuenta=None,
             lanzar=None, hay_cli=None, hay_sesion=None, anotar=None, ahora=None, base=DIR):
    """Corre el comando aprobado UNA vez; devuelve motivo claro si no puede, sin lanzar."""
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    if isinstance(propuestas, dict): propuestas = propuestas.get("propuestas") or []
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    cuenta = _leer(base, "cuenta.json", {}) if cuenta is None else cuenta
    if not (hay_cli or shutil.which)("higgsfield"):
        return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "reintentado": False}
    correr, usado_mes, aviso_real = lanzar or _lanzar, None, ""
    if hay_sesion is not None:
        if not hay_sesion():
            return {"ok": False, "motivo": "no hay sesión de Higgsfield: `higgsfield account status --json` falló", "reintentado": False}
    else:
        estado = _cli(correr, ["higgsfield", "account", "status", "--json"])
        if not isinstance(estado, dict):
            return {"ok": False, "motivo": "no hay sesión de Higgsfield: `higgsfield account status --json` falló", "reintentado": False}
        movimientos = _cli(correr, ["higgsfield", "account", "transactions", "--json"])
        if movimientos:
            real = gasto_transacciones(movimientos, ahora)
            usado_mes = real
            registrado = gasto_mes(gastos, ahora)
            if abs(real - registrado) > 0.0001:
                aviso_real = "el gasto real de Higgsfield (%.2f) no coincide con el registro (%.2f); manda Higgsfield" % (real, registrado)
    ok, motivo, aviso = puede_ejecutar(propuesta, (aprobaciones or {}).get(str(pid)), gastos,
                                       _limite(limites, propuesta.get("proyecto")), _limite_mes(cuenta), ahora, usado_mes)
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    aviso = "; ".join(x for x in (aviso_real, aviso) if x)
    try: resultado = _invocar(lanzar, _argv(propuesta.get("comando")), {"HIGGSFIELD_APROBACION": str(pid)})
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": propuesta.get("proyecto"), "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": (ahora or datetime.now(timezone.utc)).isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
