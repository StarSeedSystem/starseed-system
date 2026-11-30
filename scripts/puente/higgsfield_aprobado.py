#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1129B): propuestas, aprobación humana, presupuesto de proyecto y de cuenta.
La sesión se comprueba con `higgsfield account status --json`; al lanzar se pasa
HIGGSFIELD_APROBACION=<id> y el argv aprobado exacto. El gasto real se cruza con
`higgsfield account transactions --json`: si difiere del registro, manda Higgsfield.
Núcleo puro + E/S inyectable. Nunca reintenta: una llamada y se anota el gasto real.
"""
from __future__ import annotations
import hashlib, json, os, shlex, shutil, subprocess
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(RAIZ, "starseed_memory_root", "produccion", "higgsfield")
UMBRAL_AVISO = 0.8
CUENTA_DEFECTO = {"creditos_mes": 1000}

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

def _mes(cuando, ahora=None):
    if not cuando: return (ahora or datetime.now(timezone.utc)).strftime("%Y-%m")
    return str(cuando)[:7]

def presupuesto_mes(gastos, limite, estimado=0.0, ahora=None, saldo=None, usado_real=None):
    """Presupuesto mensual de la cuenta: mes natural, aviso al 80 %, parada al 100 %."""
    if limite is None: return True, "", ""
    tope, mes = float(limite), _mes(ahora, ahora)
    usado = round(sum(float(g.get("creditos") or 0) for g in gastos or [] if _mes(g.get("cuando"), ahora) == mes), 4)
    aviso = ""
    if saldo is not None:
        real = max(0.0, round(tope - float(saldo), 4))
        if abs(real - usado) > 0.01: aviso = "el saldo real de la cuenta marca %.2f usados y el registro %.2f; manda Higgsfield" % (real, usado)
        usado = max(usado, real)
    if usado_real is not None:
        if abs(float(usado_real) - usado) > 0.01: aviso = "el gasto real del mes en Higgsfield (%.2f) difiere del registro (%.2f); manda Higgsfield" % (float(usado_real), usado)
        usado = max(usado, float(usado_real))
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), aviso
    if usado >= tope * UMBRAL_AVISO:
        return True, "", aviso or "presupuesto mensual de la cuenta al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
    return True, "", aviso

def _lista_transacciones(datos):
    if isinstance(datos, dict): datos = datos.get("transacciones") or datos.get("transactions") or datos.get("items") or []
    return datos if isinstance(datos, list) else []

def _credito_transaccion(t):
    for clave in ("creditos", "credits", "credit", "amount", "cost"):
        if clave in t:
            try: return float(t[clave])
            except (TypeError, ValueError): return None
    return None

def _total_mes_transacciones(transacciones, ahora=None):
    lista, mes, total, vistos = _lista_transacciones(transacciones), _mes(ahora, ahora), 0.0, False
    for t in lista:
        if not isinstance(t, dict) or _mes(t.get("cuando") or t.get("created_at") or t.get("fecha"), ahora) != mes: continue
        c = _credito_transaccion(t)
        if c is not None: total += c; vistos = True
    return round(total, 4) if vistos else None

def conciliar(transacciones, pid, registrado):
    """Si hay una transacción de esta pieza, manda su crédito real sobre el registrado."""
    for t in _lista_transacciones(transacciones):
        if not isinstance(t, dict): continue
        claves = (t.get("id"), t.get("propuesta"), t.get("job_id"), t.get("jobId"), t.get("reference"))
        if str(pid) in {str(c) for c in claves if c is not None}:
            real = _credito_transaccion(t)
            if real is not None:
                aviso = "" if abs(real - float(registrado or 0)) < 0.01 else "el gasto real de Higgsfield (%.2f) difiere del registrado (%.2f); manda Higgsfield" % (real, float(registrado or 0))
                return real, aviso
    return registrado, ""

def puede_ejecutar(propuesta, aprobacion, gastos, limite):
    """Solo con aprobación completa, hash intacto y presupuesto disponible."""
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
    if valor is None: return None
    try: return float(valor)
    except (TypeError, ValueError): return None

def _limite_mes(cuenta):
    valor = (cuenta or {}).get("creditos_mes")
    try: return float(valor) if valor is not None else None
    except (TypeError, ValueError): return None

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
    try: return float(propuesta.get("creditos_estimados") or 0)
    except (TypeError, ValueError): return 0.0

def _lanzar(argv, entorno=None):
    try: proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=entorno)
    except (OSError, subprocess.SubprocessError) as error: return {"codigo": 127, "stdout": "", "stderr": str(error)}
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def _entorno(pid):
    datos = dict(os.environ); datos["HIGGSFIELD_APROBACION"] = str(pid); return datos

def _json(resultado):
    try: return json.loads(resultado.get("stdout") or "{}")
    except (TypeError, ValueError): return {}

def _estado_cuenta():
    r = _lanzar(["higgsfield", "account", "status", "--json"])
    return {"codigo": r.get("codigo"), "datos": _json(r)}

def _transacciones():
    r = _lanzar(["higgsfield", "account", "transactions", "--json"])
    if r.get("codigo") != 0: return []
    return _lista_transacciones(_json(r))

def _saldo(estado):
    datos = estado.get("datos") if isinstance(estado, dict) and isinstance(estado.get("datos"), dict) else estado
    if not isinstance(datos, dict): return None
    if isinstance(datos.get("account"), dict): datos = datos["account"]
    for clave in ("credits", "creditos", "balance", "saldo", "remaining", "credits_remaining"):
        if clave in datos:
            try: return float(datos[clave])
            except (TypeError, ValueError): return None
    return None
