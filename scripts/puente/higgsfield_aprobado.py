#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A · HGF1129B · HGF1129G): propuestas, aprobación humana, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
Propuestas de tipo «gpu» (alquiler para Blender pesado): llevan GPU y número, motivo, por qué no
basta Blender gratis en la Mac, el A1 o la Maggabox, horas máximas, precio por hora cotizado y
tope de créditos; `gpu_debe_parar()` da la parada automática por horas o por tope. Nadie alquila
solo: `propuesta_gpu()` deja la propuesta pendiente y Maggasukha aprueba y supervisa.
Sesión = `higgsfield account status --json` (código 0); se lanza con
`HIGGSFIELD_APROBACION=<id>` y el argv aprobado (sha256). Presupuesto por proyecto y
mensual de la cuenta (`cuenta.json` → `creditos_mes`, mes natural, aviso al 80 % y parada
al 100 %). El gasto real se cruza con `account transactions` y manda Higgsfield.
Con `lanzar`, `hay_cli`, `hay_sesion`, `transacciones` y datos falsos se prueba sin red.
Nunca reintenta: una llamada y se registra el gasto en gasto.jsonl.
"""
from __future__ import annotations
import hashlib, json, os, shlex, shutil, subprocess
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(RAIZ, "starseed_memory_root", "produccion", "higgsfield")
UMBRAL_AVISO = 0.8
MES_POR_DEFECTO = 1000.0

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

def _mes(cuando):
    return str(cuando or "")[:7]

def _suma(gastos, proyecto=None, mes=None):
    total = 0.0
    for g in gastos or []:
        if not isinstance(g, dict): continue
        if proyecto is not None and str(g.get("proyecto")) != str(proyecto): continue
        if mes is not None and _mes(g.get("cuando")) != mes: continue
        try: total += float(g.get("creditos") or 0)
        except (TypeError, ValueError): pass
    return round(total, 4)

def presupuesto(proyecto, gastos, limite, estimado=0.0):
    """(pasa, motivo, aviso): aviso al 80 %, parada al 100 % sin pasarse del límite."""
    if limite is None: return True, "", ""
    usado, tope = _suma(gastos, proyecto=proyecto), float(limite)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto de %s agotado: %.2f de %.2f créditos" % (proyecto, usado, tope), ""
    if usado >= tope * UMBRAL_AVISO:
        return True, "", "presupuesto de %s al %.0f %% (%.2f de %.2f créditos)" % (proyecto, 100.0 * usado / tope, usado, tope)
    return True, "", ""

def presupuesto_mes(gastos, limite, estimado=0.0, ahora=None, usado_real=None):
    """(pasa, motivo, aviso) del mes natural; `usado_real` manda si viene de Higgsfield."""
    if limite is None: return True, "", ""
    mes = _mes((ahora or datetime.now(timezone.utc)).isoformat())
    usado = round(float(usado_real), 4) if usado_real is not None else _suma(gastos, mes=mes)
    tope = float(limite)
    if usado >= tope or usado + max(0.0, float(estimado or 0)) > tope:
        return False, "presupuesto mensual de la cuenta agotado: %.2f de %.2f créditos" % (usado, tope), ""
    if usado >= tope * UMBRAL_AVISO:
        return True, "", "presupuesto mensual al %.0f %% (%.2f de %.2f créditos)" % (100.0 * usado / tope, usado, tope)
    return True, "", ""

presupuesto_mensual = presupuesto_mes

def es_gpu(propuesta):
    """Una propuesta de alquiler de GPU se marca con tipo «gpu»."""
    return isinstance(propuesta, dict) and str(propuesta.get("tipo") or "").strip().lower() == "gpu"

def _num(valor, defecto=None):
    try: return float(valor)
    except (TypeError, ValueError): return defecto

def _texto(valor):
    return str(valor or "").strip()

def creditos_maximos_gpu(propuesta):
    """Lo máximo que puede gastar: el menor entre el tope y precio × horas × GPUs cotizados."""
    horas = _num(propuesta.get("horas_maximas"), 0) or 0
    precio = _num(propuesta.get("precio_hora_cotizado"), 0) or 0
    gpus = _num(propuesta.get("gpus"), 1) or 1
    tope = _num(propuesta.get("tope_creditos"), 0) or 0
    calculado = precio * horas * gpus
    return round(min(tope, calculado) if tope > 0 else calculado, 4)

def validar_gpu(propuesta):
    """(ok, motivo): GPU y número, motivo, horas máximas, precio cotizado y tope de créditos."""
    if not es_gpu(propuesta): return True, ""
    if not _texto(propuesta.get("gpu")): return False, "la propuesta gpu no dice qué GPU"
    gpus = _num(propuesta.get("gpus"))
    if gpus is None or gpus < 1 or gpus != int(gpus):
        return False, "la propuesta gpu necesita un número entero de GPUs mayor o igual a 1"
    if not _texto(propuesta.get("motivo")): return False, "la propuesta gpu no explica el motivo"
    if not _texto(propuesta.get("motivo_local")):
        return False, ("la propuesta gpu debe explicar por qué no basta Blender gratis en la Mac, "
                       "el A1 o la Maggabox")
    horas = _num(propuesta.get("horas_maximas"))
    if horas is None or horas <= 0:
        return False, "la propuesta gpu necesita horas máximas mayores que cero"
    precio = _num(propuesta.get("precio_hora_cotizado"))
    if precio is None or precio < 0:
        return False, "la propuesta gpu necesita el precio por hora cotizado"
    tope = _num(propuesta.get("tope_creditos"))
    if tope is None or tope <= 0:
        return False, "la propuesta gpu necesita un tope de créditos mayor que cero"
    return True, ""

def gpu_debe_parar(propuesta, horas_usadas=0.0, creditos_usados=0.0):
    """(parar, motivo): parada automática al llegar a las horas máximas o al tope de créditos."""
    horas = _num(propuesta.get("horas_maximas"), 0) or 0
    tope = _num(propuesta.get("tope_creditos"), 0) or 0
    cotizados = creditos_maximos_gpu(propuesta)
    usado_h = _num(horas_usadas, 0) or 0
    usado_c = _num(creditos_usados, 0) or 0
    if horas > 0 and usado_h >= horas:
        return True, "parada automática: llegó a las %.2f horas máximas" % horas
    if tope > 0 and usado_c >= tope:
        return True, "parada automática: llegó al tope de %.2f créditos" % tope
    if cotizados > 0 and usado_c >= cotizados:
        return True, "parada automática: llegó a los %.2f créditos cotizados" % cotizados
    return False, ""

def propuesta_gpu(*, proyecto, pieza, gpu, gpus, horas_maximas, precio_hora_cotizado,
                  tope_creditos, motivo, motivo_local, comando, id=None, ahora=None):
    """Crea una propuesta gpu en estado «pendiente»: solo propone, nunca alquila."""
    propuesta = {"id": str(id or ""), "proyecto": proyecto, "pieza": pieza, "tipo": "gpu",
                 "gpu": gpu, "gpus": gpus, "motivo": motivo, "motivo_local": motivo_local,
                 "horas_maximas": horas_maximas, "precio_hora_cotizado": precio_hora_cotizado,
                 "tope_creditos": tope_creditos, "comando": comando, "estado": "pendiente",
                 "cuando": (ahora or datetime.now(timezone.utc)).isoformat()}
    propuesta["creditos_estimados"] = creditos_maximos_gpu(propuesta)
    return propuesta

def _estimado(propuesta):
    """Créditos reservados: los cotizados de una gpu, los estimados de una generación."""
    if es_gpu(propuesta): return creditos_maximos_gpu(propuesta)
    try: return float(propuesta.get("creditos_estimados") or 0)
    except (TypeError, ValueError): return 0.0

def _aprobacion(propuesta, aprobacion):
    if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada": return False, "sin aprobación de una persona"
    if not aprobacion.get("por") or not aprobacion.get("cuando"): return False, "la aprobación no dice quién ni cuándo"
    if aprobacion.get("proyecto") != propuesta.get("proyecto"): return False, "el proyecto cambió desde la aprobación"
    if aprobacion.get("sha256") != hash_comando(propuesta.get("comando")): return False, "el comando cambió desde la aprobación (sha256 no coincide)"
    return True, ""

def puede_ejecutar(propuesta, aprobacion, gastos, limite, limite_mes=None, ahora=None, usado_mes_real=None):
    """Solo con aprobación completa, hash intacto y presupuesto de proyecto y de mes disponible."""
    okg, motivog = validar_gpu(propuesta)
    if not okg: return False, motivog, ""
    ok, motivo = _aprobacion(propuesta, aprobacion)
    if not ok: return False, motivo, ""
    estimado = _estimado(propuesta)
    ok, motivo, aviso = presupuesto(propuesta.get("proyecto"), gastos, limite, estimado)
    if not ok: return ok, motivo, aviso
    okm, motivom, avisom = presupuesto_mes(gastos, limite_mes, estimado, ahora, usado_mes_real)
    if not okm: return okm, motivom, avisom
    return True, "", aviso or avisom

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
    if not isinstance(cuenta, dict) or not cuenta: return None
    valor = cuenta.get("creditos_mes", MES_POR_DEFECTO)
    try: return float(valor) if valor is not None else None
    except (TypeError, ValueError): return None

def _saldo(cuenta):
    for clave in ("creditos", "credits", "saldo", "balance"):
        if isinstance(cuenta, dict) and cuenta.get(clave) is not None:
            try: return float(cuenta[clave])
            except (TypeError, ValueError): pass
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
    return _estimado(propuesta)

def _lanzar(argv, entorno=None):
    env = dict(os.environ)
    if entorno: env.update(entorno)
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, env=env)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}

def _invocar(lanzar, argv, entorno):
    """Lanza con el entorno puesto (aunque el lanzador inyectado sea de un argumento)."""
    previos = {k: os.environ.get(k) for k in entorno}
    os.environ.update(entorno)
    try:
        try: return lanzar(argv, entorno)
        except TypeError: return lanzar(argv)
    finally:
        for k, v in previos.items():
            if v is None: os.environ.pop(k, None)
            else: os.environ[k] = v

def _json_de(resultado):
    try: dato = json.loads((resultado or {}).get("stdout") or "{}")
    except (TypeError, ValueError, AttributeError): return None
    return dato

def _sesion_cli(lanzar=None):
    """Sesión = `higgsfield account status --json` con código 0; devuelve (ok, datos)."""
    try: r = (lanzar or _lanzar)(["higgsfield", "account", "status", "--json"])
    except (OSError, subprocess.SubprocessError, TypeError): return False, {}
    dato = _json_de(r)
    return bool(isinstance(r, dict) and r.get("codigo") == 0), dato if isinstance(dato, dict) else {}

def _sesion(hay_sesion, lanzar):
    if hay_sesion is None: return _sesion_cli(lanzar)
    try: valor = hay_sesion() if callable(hay_sesion) else hay_sesion
    except TypeError: valor = hay_sesion
    if isinstance(valor, tuple): return bool(valor[0]), (valor[1] if len(valor) > 1 and isinstance(valor[1], dict) else {})
    if isinstance(valor, dict): return True, valor
    return bool(valor), {}

def _credito_tx(tx):
    for clave in ("creditos", "credits", "amount", "credito"):
        if isinstance(tx, dict) and tx.get(clave) is not None:
            try: return abs(float(tx[clave]))
            except (TypeError, ValueError): pass
    return 0.0

def _fecha_tx(tx):
    for clave in ("cuando", "created_at", "created", "date", "fecha", "timestamp"):
        if isinstance(tx, dict) and tx.get(clave): return str(tx[clave])
    return ""

def _transacciones_de(resultado):
    dato = _json_de(resultado)
    if isinstance(dato, list): return [t for t in dato if isinstance(t, dict)]
    if isinstance(dato, dict):
        for clave in ("transactions", "transacciones", "items", "data"):
            if isinstance(dato.get(clave), list): return [t for t in dato[clave] if isinstance(t, dict)]
    return []

def _transacciones_cli(lanzar=None):
    try: return _transacciones_de((lanzar or _lanzar)(["higgsfield", "account", "transactions", "--json"]))
    except (OSError, subprocess.SubprocessError, TypeError): return None

def _gasto_real_mes(transacciones, ahora=None):
    mes = _mes((ahora or datetime.now(timezone.utc)).isoformat())
    return round(sum(_credito_tx(t) for t in transacciones or []
                     if isinstance(t, dict) and (not _fecha_tx(t) or _mes(_fecha_tx(t)) == mes)), 4)

def _real(gastos, transacciones, lanzar, ahora):
    """(gasto real del mes, aviso) cruzado con `account transactions`; manda Higgsfield."""
    lista = transacciones() if callable(transacciones) else transacciones
    if lista is None and transacciones is None and lanzar is None: lista = _transacciones_cli()
    if not lista: return None, ""
    real = _gasto_real_mes(lista, ahora)
    registro = _suma(gastos, mes=_mes((ahora or datetime.now(timezone.utc)).isoformat()))
    if abs(real - registro) <= 0.005: return real, ""
    return real, "el gasto real de Higgsfield (%.2f) difiere del registro (%.2f); manda Higgsfield" % (real, registro)

def ejecutar(pid, *, propuestas=None, aprobaciones=None, gastos=None, limites=None, cuenta=None,
             lanzar=None, hay_cli=None, hay_sesion=None, transacciones=None, hay_transacciones=None,
             anotar=None, ahora=None, base=DIR, entorno=None):
    """Corre el comando aprobado UNA vez; devuelve motivo claro si no puede, sin lanzar."""
    if transacciones is None: transacciones = hay_transacciones
    momento = ahora or datetime.now(timezone.utc)
    if propuestas is None: propuestas = _leer(base, "propuestas.json", [])
    if isinstance(propuestas, dict): propuestas = propuestas.get("propuestas") or []
    propuesta = next((p for p in propuestas if str(p.get("id")) == str(pid)), None)
    if propuesta is None: return {"ok": False, "motivo": "no existe la propuesta %s" % pid, "reintentado": False}
    okg, motivog = validar_gpu(propuesta)
    if not okg: return {"ok": False, "motivo": motivog, "reintentado": False}
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    cuenta = _leer(base, "cuenta.json", {}) if cuenta is None else cuenta
    ok, motivo = _aprobacion(propuesta, (aprobaciones or {}).get(str(pid)))
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    proyecto = propuesta.get("proyecto")
    estimado = _estimado(propuesta)
    ok, motivo, aviso = presupuesto(proyecto, gastos, _limite(limites, proyecto), estimado)
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    if not (hay_cli or shutil.which)("higgsfield"):
        return {"ok": False, "motivo": "el CLI higgsfield no está instalado", "aviso": aviso, "reintentado": False}
    ok_sesion, datos_sesion = _sesion(hay_sesion, lanzar)
    if not ok_sesion:
        return {"ok": False, "motivo": "no hay sesión de Higgsfield: `higgsfield account status --json` no responde "
                "(la HIGGSFIELD_API_KEY de pago no se usa)", "aviso": aviso, "reintentado": False}
    datos = dict(cuenta if isinstance(cuenta, dict) else {})
    datos.update(datos_sesion or {})
    real, aviso_real = _real(gastos, transacciones, lanzar, momento)
    aviso = " · ".join(x for x in (aviso, aviso_real) if x)
    okm, motivom, avisom = presupuesto_mes(gastos, _limite_mes(datos), estimado, momento, real)
    aviso = " · ".join(x for x in (aviso, avisom) if x)
    if not okm: return {"ok": False, "motivo": motivom, "aviso": aviso, "reintentado": False}
    envio = dict(entorno or {})
    envio["HIGGSFIELD_APROBACION"] = str(pid)
    try:
        resultado = _invocar(lanzar or _lanzar, _argv(propuesta.get("comando")), envio)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": proyecto, "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": momento.isoformat(), "codigo": resultado.get("codigo")}
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "saldo": _saldo(datos), "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
