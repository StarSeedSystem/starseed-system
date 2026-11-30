#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A/HGF1129B): propuestas, aprobación, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
Sesión = `higgsfield account status --json` (código 0); al generar se pasa
HIGGSFIELD_APROBACION=<id> con el argv exacto aprobado (mismo sha256). Presupuesto de
proyecto y mensual de la cuenta (`cuenta.json` · `creditos_mes`), mes natural: aviso al
80 %, parada al 100 %. El gasto real se cruza con `account transactions --json`; si
difiere del registro, manda Higgsfield y se avisa. Nunca reintenta: una llamada y se
registra el gasto real en gasto.jsonl.
"""
from __future__ import annotations
import hashlib, inspect, json, os, shlex, shutil, subprocess
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(RAIZ, "starseed_memory_root", "produccion", "higgsfield")
UMBRAL_AVISO = 0.8
FALLO_CLI = (OSError, subprocess.SubprocessError, TypeError, ValueError)

def _argv(comando):
    return shlex.split(comando) if isinstance(comando, str) else [str(x) for x in (comando or [])]

def hash_comando(comando):
    """sha256 del argv normalizado: cambiar un argumento cambia el hash."""
    crudo = json.dumps(_argv(comando), ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()

def aprobar(propuesta, por, ahora=None, aprobada=True, motivo=""):
    """Guarda el sha256 del comando, quién aprueba y cuándo."""
    return {"id": str(propuesta.get("id") or ""), "proyecto": propuesta.get("proyecto"),
            "estado": "aprobada" if aprobada else "rechazada", "sha256": hash_comando(propuesta.get("comando")),
            "por": str(por or "").strip(), "cuando": (ahora or datetime.now(timezone.utc)).isoformat(),
            "motivo": str(motivo or "")}

def rechazar(propuesta, por, ahora=None, motivo=""):
    return aprobar(propuesta, por, ahora=ahora, aprobada=False, motivo=motivo)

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

def _mes_de(cuando):
    return str(cuando or "")[:7]

def _numero(valor):
    try: return float(valor)
    except (TypeError, ValueError): return None

def presupuesto_mensual(gastos, limite, estimado=0.0, hoy=None, transacciones=None):
    """(pasa, motivo, aviso) del presupuesto mensual de la cuenta y mes natural. PURA.
    Si las transacciones reales difieren del registro, manda Higgsfield y se avisa."""
    if limite is None: return True, "", ""
    tope, mes = float(limite), _mes_de(hoy)
    usado = round(sum(float(g.get("creditos") or 0) for g in gastos or []
                      if isinstance(g, dict) and _mes_de(g.get("cuando")) == mes), 4)
    aviso = ""
    if transacciones is not None:
        real = round(sum(abs(_numero(t.get("creditos", t.get("credits", t.get("amount")))) or 0)
                         for t in transacciones if isinstance(t, dict) and _mes_de(
                             t.get("cuando") or t.get("fecha") or t.get("created_at") or t.get("date")) == mes), 4)
        if abs(real - usado) > 0.009:
            aviso, usado = "el gasto real de Higgsfield (%.2f) difiere del registro (%.2f); manda Higgsfield" % (real, usado), real
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), aviso
    if usado >= tope * UMBRAL_AVISO:
        return True, "", (aviso + "; " if aviso else "") + "presupuesto mensual al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
    return True, "", aviso

def puede_ejecutar(propuesta, aprobacion, gastos, limite):
    """Solo con aprobación completa, hash intacto y presupuesto del proyecto disponible."""
    if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada": return False, "sin aprobación de una persona", ""
    if not aprobacion.get("por") or not aprobacion.get("cuando"): return False, "la aprobación no dice quién ni cuándo", ""
    if aprobacion.get("proyecto") != propuesta.get("proyecto"): return False, "el proyecto cambió desde la aprobación", ""
    if aprobacion.get("sha256") != hash_comando(propuesta.get("comando")): return False, "el comando cambió desde la aprobación (sha256 no coincide)", ""
    return presupuesto(propuesta.get("proyecto"), gastos, limite, propuesta.get("creditos_estimados"))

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
    return _numero(valor)

def _limite_mensual(cuenta):
    return _numero((cuenta or {}).get("creditos_mes")) if isinstance(cuenta, dict) else None

def _saldo(estado):
    if not isinstance(estado, dict): return None
    for clave in ("creditos", "credits", "saldo", "credits_available"):
        if clave in estado: return _numero(estado.get(clave))
    return None

def guardar_aprobacion(aprobacion, base=DIR):
    os.makedirs(base, exist_ok=True)
    datos = _leer(base, "aprobaciones.json", {})
    datos[str(aprobacion["id"])] = aprobacion
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False, indent=1)

def anotar_gasto(gasto, base=DIR):
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "gasto.jsonl"), "a", encoding="utf-8") as f: f.write(json.dumps(gasto, ensure_ascii=False) + "\n")

def _creditos(resultado, propuesta):
    try:
        dato = json.loads(resultado.get("stdout") or "{}")
        for clave in ("credits", "creditos"):
            if isinstance(dato, dict) and clave in dato: return float(dato[clave])
    except (TypeError, ValueError): pass
    return _numero(propuesta.get("creditos_estimados")) or 0.0

def _lanzar(argv, env=None):
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=env)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def _invocar(lanzar, argv, env):
    """Pasa el entorno solo si el lanzador inyectado lo acepta; nunca lanza dos veces."""
    try: parametros = inspect.signature(lanzar).parameters
    except (TypeError, ValueError): parametros = {}
    if "env" in parametros or any(p.kind == p.VAR_KEYWORD for p in parametros.values()):
        return lanzar(argv, env=env)
    return lanzar(argv)

def _json_cli(orden, defecto=None):
    try: resultado = _invocar(_lanzar, orden, dict(os.environ))
    except FALLO_CLI: return defecto
    if resultado.get("codigo") != 0: return defecto
    try: return json.loads(resultado.get("stdout") or "null")
    except (TypeError, ValueError): return defecto

def _hay_sesion():
    return _json_cli(["higgsfield", "account", "status", "--json"]) is not None

def _estado_cuenta():
    dato = _json_cli(["higgsfield", "account", "status", "--json"], {})
    return dato if isinstance(dato, dict) else {}

def _transacciones():
    dato = _json_cli(["higgsfield", "account", "transactions", "--json"])
    dato = dato.get("transactions") if isinstance(dato, dict) else dato
    return dato if isinstance(dato, list) else None

def _dato(inyectado, por_defecto):
    return por_defecto() if inyectado is None else (inyectado() if callable(inyectado) else inyectado)

def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None,
             lanzar=None, hay_cli=None, hay_sesion=None, anotar=None, ahora=None, base=DIR,
             cuenta=None, estado_cuenta=None, transacciones=None):
    """Corre el comando aprobado UNA vez; devuelve motivo claro si no puede, sin lanzar."""
    ahora = ahora or datetime.now(timezone.utc)
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    if isinstance(propuestas, dict): propuestas = propuestas.get("propuestas") or []
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    ok, motivo, aviso = puede_ejecutar(propuesta, (aprobaciones or {}).get(str(pid)), gastos,
                                       _limite(limites, propuesta.get("proyecto")))
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    cuenta = (_leer(base, "cuenta.json", {}) if cuenta is None else cuenta) or {}
    tope_mes = _limite_mensual(cuenta)
    if tope_mes is not None:
        ver, reales = _dato(estado_cuenta, _estado_cuenta), _dato(transacciones, _transacciones)
        ok_mes, motivo_mes, aviso_mes = presupuesto_mensual(gastos, tope_mes, propuesta.get("creditos_estimados"), ahora, reales)
        aviso = "; ".join(x for x in (aviso, aviso_mes) if x)
        if not ok_mes: return {"ok": False, "motivo": motivo_mes, "aviso": aviso, "reintentado": False}
        saldo = _saldo(ver)
        if saldo is not None and saldo < float(propuesta.get("creditos_estimados") or 0):
            return {"ok": False, "motivo": "saldo insuficiente: %.2f créditos en la cuenta" % saldo, "aviso": aviso, "reintentado": False}
    if not (hay_cli or shutil.which)("higgsfield"):
        return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "aviso": aviso, "reintentado": False}
    activa = hay_sesion if hay_sesion is not None else _hay_sesion
    activa = activa() if callable(activa) else activa
    if isinstance(activa, dict): activa = activa.get("codigo") == 0
    if not activa:
        return {"ok": False, "motivo": "no hay sesión de Higgsfield: ejecuta `higgsfield auth login` (HIGGSFIELD_API_KEY no se usa)", "aviso": aviso, "reintentado": False}
    env = dict(os.environ, HIGGSFIELD_APROBACION=str(pid))
    try: resultado = _invocar(lanzar or _lanzar, _argv(propuesta.get("comando")), env)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    resultado = resultado or {}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": propuesta.get("proyecto"), "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": ahora.isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
