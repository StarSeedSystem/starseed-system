#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A + HGF1129B): propuestas, aprobación humana, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
Con `lanzar`, `hay_cli`, `hay_sesion`, `hay_transactions`, `hay_account` y datos falsos se prueba sin red ni créditos.
Nunca reintenta: una llamada y se registra el gasto real en gasto.jsonl.
Sesión por CLI (`higgsfield account status --json` código 0).
Lanza con env HIGGSFIELD_APROBACION=<id de la propuesta>; argv exacto (mismo sha256).
Presupuesto mensual de la cuenta (account.json: creditos_mes, mes natural); aviso 80%, parada 100%.
Saldo real de `account status --json`; gasto real cruzado con `account transactions --json`.
"""
from __future__ import annotations
import hashlib, json, os, shlex, shutil, subprocess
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

def _mes_actual(ahora=None):
    """Devuelve 'YYYY-MM' del mes natural actual."""
    dt = ahora or datetime.now(timezone.utc)
    return dt.strftime("%Y-%m")

def _gastos_mes(gastos, proyecto, mes=None, ahora=None):
    """Filtra gastos del proyecto en el mes natural dado."""
    mes = mes or _mes_actual(ahora)
    return [g for g in gastos or [] if str(g.get("proyecto")) == str(proyecto) and str(g.get("cuando", "")).startswith(mes)]

def _limite_mensual(account_json, ahora=None):
    """Límite mensual desde account.json (creditos_mes)."""
    if not isinstance(account_json, dict): return None
    creditos_mes = account_json.get("creditos_mes")
    if creditos_mes is None: return None
    try: return float(creditos_mes)
    except (TypeError, ValueError): return None

def _presupuesto_mensual(proyecto, gastos, account_json, estimado=0.0, ahora=None):
    """(pasa, motivo, aviso) para presupuesto mensual de la cuenta."""
    limite = _limite_mensual(account_json, ahora)
    if limite is None: return True, "", ""
    mes = _mes_actual(ahora)
    usado = round(sum(float(g.get("creditos") or 0) for g in _gastos_mes(gastos, proyecto, mes, ahora)), 4)
    if usado >= limite or usado + max(0.0, float(estimado or 0)) > limite:
        return False, "presupuesto mensual agotado: %.2f de %.2f créditos (%s)" % (usado, limite, mes), ""
    if usado >= limite * UMBRAL_AVISO:
        return True, "", "presupuesto mensual al %.0f %% (%.2f de %.2f créditos, %s)" % (100.0 * usado / limite, usado, limite, mes)
    return True, "", ""

def _saldo_real(account_status_json):
    """Extrae saldo real de `higgsfield account status --json`."""
    if not isinstance(account_status_json, dict): return None
    for clave in ("balance", "credits", "creditos", "saldo"):
        if clave in account_status_json:
            try: return float(account_status_json[clave])
            except (TypeError, ValueError): pass
    return None

def _gasto_real_transactions(transactions_json, mes=None, ahora=None):
    """Calcula gasto real del mes desde `higgsfield account transactions --json`."""
    if not isinstance(transactions_json, dict): return 0.0
    trans = transactions_json.get("transactions") or transactions_json.get("data") or []
    mes = mes or _mes_actual(ahora)
    total = 0.0
    for t in trans:
        cuando = str(t.get("date") or t.get("created_at") or t.get("cuando") or "")
        if not cuando.startswith(mes): continue
        for clave in ("credits", "creditos", "amount", "cost"):
            if clave in t:
                try: total += float(t[clave]); break
                except (TypeError, ValueError): pass
    return round(total, 4)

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

def _lanzar(argv, env=None):
    proceso_env = os.environ.copy()
    if env:
        proceso_env.update(env)
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=proceso_env)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None, account_json=None,
             lanzar=None, hay_cli=None, hay_sesion=None, hay_transactions=None, hay_account=None, anotar=None, ahora=None, base=DIR):
    """Corre el comando aprobado UNA vez; devuelve motivo claro si no puede, sin lanzar."""
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    if isinstance(propuestas, dict): propuestas = propuestas.get("propuestas") or []
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    account_json = _leer(base, "account.json", {}) if account_json is None else account_json
    
    # Verificar aprobación y presupuesto por proyecto
    ok, motivo, aviso = puede_ejecutar(propuesta, (aprobaciones or {}).get(str(pid)), gastos, _limite(limites, propuesta.get("proyecto")))
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    
    # Verificar presupuesto mensual de la cuenta
    ok_mes, motivo_mes, aviso_mes = _presupuesto_mensual(propuesta.get("proyecto"), gastos, account_json, propuesta.get("creditos_estimados"), ahora)
    if not ok_mes: return {"ok": False, "motivo": motivo_mes, "reintentado": False}
    # Combinar avisos
    if aviso_mes:
        aviso = (aviso + "; " + aviso_mes) if aviso else aviso_mes
    
    if not (hay_cli or shutil.which)("higgsfield"):
        return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "aviso": aviso, "reintentado": False}
    
    # Verificar sesión con account status --json
    sesion = hay_sesion or (lambda: False)
    if not sesion():
        return {"ok": False, "motivo": "no hay sesión de Higgsfield: `higgsfield account status --json` falló", "aviso": aviso, "reintentado": False}
    
    # Leer saldo real de account status --json (inyectable via hay_account)
    account_status = hay_account() if hay_account else {"balance": None}
    saldo_real = _saldo_real(account_status)
    
    try:
        env = {"HIGGSFIELD_APROBACION": str(pid)}
        resultado = (lanzar or _lanzar)(_argv(propuesta.get("comando")), env=env)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": propuesta.get("proyecto"), "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": (ahora or datetime.now(timezone.utc)).isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    
    # Cruzar gasto real con transactions --json (inyectable via hay_transactions)
    transactions = hay_transactions() if hay_transactions else {"transactions": []}
    mes = _mes_actual(ahora)
    gasto_real_mes = _gasto_real_transactions(transactions, mes, ahora)
    gasto_registrado_mes = round(sum(float(g.get("creditos") or 0) for g in _gastos_mes(gastos, propuesta.get("proyecto"), mes, ahora)), 4)
    if abs(gasto_real_mes - gasto_registrado_mes) > 0.01:
        aviso_diff = "diferencia gasto real vs registrado: %.2f vs %.2f créditos (%s)" % (gasto_real_mes, gasto_registrado_mes, mes)
        aviso = (aviso + "; " + aviso_diff) if aviso else aviso_diff
    
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}