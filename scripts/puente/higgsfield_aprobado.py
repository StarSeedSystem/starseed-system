#!/usr/bin/env python3
"""Higgsfield (HGF1129B): propuestas, aprobación, sesión por CLI, presupuesto mensual de la cuenta y gasto real cruzado con `account transactions`. Núcleo puro y E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI y nunca reintenta ni usa la API de pago."""
import hashlib, json, os, shlex, shutil, subprocess; from datetime import datetime, timezone
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); DIR = os.path.join(RAIZ, "starseed_memory_root", "produccion", "higgsfield"); UMBRAL_AVISO = 0.8
def _argv(comando):
    return shlex.split(comando) if isinstance(comando, str) else [str(x) for x in (comando or [])]
def hash_comando(comando):
    crudo = json.dumps(_argv(comando), ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()
def aprobar(propuesta, por, ahora=None, aprobada=True, motivo=""):
    return {"id": str(propuesta.get("id") or ""), "proyecto": propuesta.get("proyecto"), "estado": "aprobada" if aprobada else "rechazada",
            "sha256": hash_comando(propuesta.get("comando")), "por": str(por or "").strip(), "cuando": (ahora or datetime.now(timezone.utc)).isoformat(), "motivo": str(motivo or "")}
def rechazar(propuesta, por, ahora=None, motivo=""):
    return aprobar(propuesta, por, ahora=ahora, aprobada=False, motivo=motivo)
def _num(valor):
    try: return None if valor is None else float(valor)
    except (TypeError, ValueError): return None
def _mes(gasto): return str(gasto.get("cuando") or gasto.get("fecha") or "")[:7]
def presupuesto(proyecto, gastos, limite, estimado=0.0):
    if limite is None: return True, "", ""
    usado = round(sum(float(g.get("creditos") or 0) for g in gastos or [] if str(g.get("proyecto")) == str(proyecto)), 4); tope = float(limite)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope: return False, "presupuesto de %s agotado: %.2f de %.2f créditos" % (proyecto, usado, tope), ""
    if usado >= tope * UMBRAL_AVISO: return True, "", "presupuesto de %s al %.0f %% (%.2f de %.2f créditos)" % (proyecto, 100.0 * usado / tope, usado, tope)
    return True, "", ""
def presupuesto_mes(cuenta, gastos, ahora=None, estimado=0.0, real=None):
    if (tope := _num((cuenta or {}).get("creditos_mes"))) is None: return True, "", ""
    registro = round(sum(float(g.get("creditos") or 0) for g in gastos or [] if _mes(g) == (ahora or datetime.now(timezone.utc)).strftime("%Y-%m")), 4)
    usado = registro if real is None else round(float(real), 4)
    aviso = "" if real is None or abs(usado - registro) <= 0.01 else "el gasto real (%.2f) no coincide con el registro (%.2f); manda Higgsfield" % (usado, registro)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope: return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), aviso
    if usado >= tope * UMBRAL_AVISO: return True, "", (aviso + " · " if aviso else "") + "presupuesto mensual al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
    return True, "", aviso
def puede_ejecutar(propuesta, aprobacion, gastos, limite, cuenta=None, ahora=None, real=None):
    if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada": return False, "sin aprobación de una persona", ""
    if not aprobacion.get("por") or not aprobacion.get("cuando"): return False, "la aprobación no dice quién ni cuándo", ""
    if aprobacion.get("proyecto") != propuesta.get("proyecto"): return False, "el proyecto cambió desde la aprobación", ""
    if aprobacion.get("sha256") != hash_comando(propuesta.get("comando")): return False, "el comando cambió desde la aprobación (sha256 no coincide)", ""
    ok, motivo, aviso = presupuesto(propuesta.get("proyecto"), gastos, limite, propuesta.get("creditos_estimados"))
    if not ok: return ok, motivo, aviso
    ok, motivo, aviso_mes = presupuesto_mes(cuenta, gastos, ahora, propuesta.get("creditos_estimados"), real)
    return ok, motivo, " · ".join(x for x in (aviso, aviso_mes) if x)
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
    return _num(valor)
def _json(resultado):
    try: return json.loads((resultado or {}).get("stdout") or "{}")
    except (TypeError, ValueError): return {}
def _saldo(datos):
    for capa in (datos.get("data"), datos.get("account"), datos) if isinstance(datos, dict) else ():
        for clave in ("credits", "creditos", "balance", "saldo"):
            if isinstance(capa, dict) and _num(capa.get(clave)) is not None: return _num(capa.get(clave))
    return None
def _gasto_real(datos, ahora=None):
    if isinstance(datos, dict): datos = datos.get("transactions") or datos.get("data") or datos.get("items") or []
    if not isinstance(datos, list): return None
    mes = (ahora or datetime.now(timezone.utc)).strftime("%Y-%m"); total = 0.0
    for t in datos:
        if not isinstance(t, dict) or str(t.get("created_at") or t.get("date") or t.get("fecha") or t.get("cuando") or "")[:7] != mes: continue
        for clave in ("credits", "creditos", "amount", "importe"):
            valor = _num(t.get(clave))
            if valor is not None: total += abs(valor); break
    return round(total, 4)
def guardar_aprobacion(aprobacion, base=DIR):
    os.makedirs(base, exist_ok=True); datos = _leer(base, "aprobaciones.json", {}); datos[str(aprobacion["id"])] = aprobacion
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False, indent=1)
def anotar_gasto(gasto, base=DIR):
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "gasto.jsonl"), "a", encoding="utf-8") as f: f.write(json.dumps(gasto, ensure_ascii=False) + "\n")
def _creditos(resultado, propuesta):
    dato = _json(resultado)
    for clave in ("credits", "creditos"):
        if isinstance(dato, dict) and clave in dato: return float(dato[clave])
    try: return float(propuesta.get("creditos_estimados") or 0)
    except (TypeError, ValueError): return 0.0
def _lanzar(argv, entorno=None):
    env = dict(os.environ); env.update(entorno or {})
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=env); return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}
def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None, lanzar=None, hay_cli=None, hay_sesion=None,
             consultar=None, consultar_transacciones=None, cuenta=None, transacciones=None, anotar=None, ahora=None, base=DIR):
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    propuestas = propuestas.get("propuestas") or [] if isinstance(propuestas, dict) else propuestas
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos; limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    cuenta = _leer(base, "cuenta.json", {}) if cuenta is None else cuenta; ahora = ahora or datetime.now(timezone.utc); datos = {}
    if hay_sesion is None:
        try: estado = (consultar or (lambda: _lanzar(["higgsfield", "account", "status", "--json"])))()
        except (OSError, subprocess.SubprocessError): estado = {"codigo": 1}
        hay_sesion, datos = estado.get("codigo") == 0, _json(estado)
        if _saldo(datos) is not None: cuenta = dict(cuenta if isinstance(cuenta, dict) else {}, saldo=_saldo(datos))
        if transacciones is None and hay_sesion:
            try: transacciones = _json((consultar_transacciones or (lambda: _lanzar(["higgsfield", "account", "transactions", "--json"])))())
            except (OSError, subprocess.SubprocessError): transacciones = None
    sesion_ok = bool(hay_sesion) if not callable(hay_sesion) else bool(hay_sesion())
    real = _gasto_real(transacciones, ahora) if transacciones is not None else None
    ok, motivo, aviso = puede_ejecutar(propuesta, (aprobaciones or {}).get(str(pid)), gastos, _limite(limites, propuesta.get("proyecto")), cuenta, ahora, real)
    if not ok: return {"ok": False, "motivo": motivo, "aviso": aviso, "reintentado": False}
    if not (hay_cli or shutil.which)("higgsfield"): return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "aviso": aviso, "reintentado": False}
    if not sesion_ok: return {"ok": False, "motivo": "no hay sesión de Higgsfield: `account status` falló", "aviso": aviso, "reintentado": False}
    argv, entorno = _argv(propuesta.get("comando")), {"HIGGSFIELD_APROBACION": str(pid)}
    try:
        try: resultado = (lanzar or _lanzar)(argv, entorno)
        except TypeError: resultado = (lanzar or _lanzar)(argv)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": propuesta.get("proyecto"), "pieza": propuesta.get("pieza"), "creditos": creditos, "cuando": ahora.isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto); codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "aviso": aviso, "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
