#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A/HGF1129B): propuestas, aprobación humana, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
La sesión se comprueba con `higgsfield account status --json` (código 0); nada se
lanza sin `HIGGSFIELD_APROBACION`, y el gasto real se cruza con `account transactions`.
Nunca reintenta: una llamada y se registra el gasto real en gasto.jsonl.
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

def _mes(ahora=None):
    return (ahora or datetime.now(timezone.utc)).strftime("%Y-%m")

def gasto_del_mes(gastos, ahora=None):
    """Créditos registrados en el mes natural de `ahora`."""
    mes = _mes(ahora)
    return round(sum(float(g.get("creditos") or 0) for g in gastos or [] if str(g.get("cuando") or "")[:7] == mes), 4)

def presupuesto_mensual(gastos, limite, ahora=None, usado=None):
    """Presupuesto de la cuenta por mes natural: aviso al 80 % y parada al 100 %."""
    if limite is None: return True, "", ""
    usado = gasto_del_mes(gastos, ahora) if usado is None else float(usado)
    tope = float(limite)
    if usado >= tope:
        return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), ""
    if usado >= tope * UMBRAL_AVISO:
        return True, "", "presupuesto mensual de la cuenta al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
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

def _limite_cuenta(cuenta):
    valor = cuenta.get("creditos_mes") if isinstance(cuenta, dict) else None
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

def entorno_lanzamiento(pid, entorno=None):
    """El CLI debe recibir el id aprobado; hereda el resto del entorno."""
    env = dict(os.environ if entorno is None else entorno)
    env["HIGGSFIELD_APROBACION"] = str(pid)
    return env

def _lanzar(argv, entorno=None):
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=entorno)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def _consultar(argv, consultar=None):
    """Ejecuta una consulta del CLI y devuelve su JSON, o None si falla."""
    try:
        resultado = (consultar or _lanzar)(argv)
        if not isinstance(resultado, dict) or resultado.get("codigo") != 0: return None
        return json.loads(resultado.get("stdout") or "null")
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        return None

def saldo_real(datos):
    """Créditos disponibles según `account status --json`."""
    if isinstance(datos, dict) and isinstance(datos.get("data"), dict): datos = datos["data"]
    if not isinstance(datos, dict): return None
    for clave in ("credits", "creditos", "balance", "saldo"):
        if datos.get(clave) is not None:
            try: return float(datos[clave])
            except (TypeError, ValueError): return None
    return None

def _transacciones(datos):
    if isinstance(datos, list): return datos
    if isinstance(datos, dict):
        for clave in ("transactions", "data", "items"):
            if isinstance(datos.get(clave), list): return datos[clave]
    return None

def gasto_transacciones(datos, ahora=None):
    """Suma de créditos reales del mes; None si Higgsfield no da transacciones."""
    items = _transacciones(datos)
    if items is None: return None
    mes = _mes(ahora); total = 0.0
    for it in items:
        if not isinstance(it, dict): continue
        fecha = str(it.get("created_at") or it.get("cuando") or it.get("date") or "")
        if fecha[:7] != mes: continue
        for clave in ("credits", "creditos", "amount"):
            if it.get(clave) is not None:
                try: total += abs(float(it[clave]))
                except (TypeError, ValueError): pass
                break
    return round(total, 4)

def _avisos(partes):
    return "; ".join(p for p in partes if p)

def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None, cuenta=None,
             lanzar=None, consultar=None, hay_cli=None, hay_sesion=None, anotar=None, ahora=None,
             entorno=None, base=DIR):
    """Corre el comando aprobado UNA vez; devuelve motivo claro si no puede, sin lanzar."""
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    if isinstance(propuestas, dict): propuestas = propuestas.get("propuestas") or []
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    ok, motivo, aviso = puede_ejecutar(propuesta, (aprobaciones or {}).get(str(pid)), gastos, _limite(limites, propuesta.get("proyecto")))
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    if not (hay_cli or shutil.which)("higgsfield"):
        return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "aviso": aviso, "reintentado": False}
    cuenta = _leer(base, "cuenta.json", {}) if cuenta is None else cuenta
    en_vivo = consultar is not None or hay_sesion is None
    estado = _consultar(["higgsfield", "account", "status", "--json"], consultar) if en_vivo else None
    sesion = hay_sesion() if hay_sesion is not None else estado is not None
    if not sesion:
        return {"ok": False, "motivo": "no hay sesión de Higgsfield: `higgsfield account status --json` no responde", "aviso": aviso, "reintentado": False}
    saldo = saldo_real(estado)
    usado_mes = gasto_del_mes(gastos, ahora)
    if en_vivo:
        real = gasto_transacciones(_consultar(["higgsfield", "account", "transactions", "--json"], consultar), ahora)
        if real is not None and abs(real - usado_mes) > 0.01:
            aviso = _avisos([aviso, "el gasto real de Higgsfield (%.2f) difiere del registro (%.2f); manda Higgsfield" % (real, usado_mes)])
            usado_mes = real
    pasa, motivo_mes, aviso_mes = presupuesto_mensual(gastos, _limite_cuenta(cuenta), ahora=ahora, usado=usado_mes)
    if not pasa: return {"ok": False, "motivo": motivo_mes, "aviso": aviso, "reintentado": False}
    aviso = _avisos([aviso, aviso_mes])
    estimado = float(propuesta.get("creditos_estimados") or 0)
    if saldo is not None and saldo < estimado:
        return {"ok": False, "motivo": "saldo real insuficiente: %.2f disponibles < %.2f previstos" % (saldo, estimado), "aviso": aviso, "reintentado": False}
    argv = _argv(propuesta.get("comando"))
    try:
        resultado = (lanzar or (lambda a: _lanzar(a, entorno_lanzamiento(pid, entorno))))(argv)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": propuesta.get("proyecto"), "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": (ahora or datetime.now(timezone.utc)).isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "saldo": saldo, "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
