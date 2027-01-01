#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield (HGF1113A · HGF1129B): propuestas, aprobación humana, presupuesto y gasto.
Núcleo puro + E/S inyectable; `ejecutar()` es lo único que toca disco o lanza el CLI.
Sesión = `higgsfield account status --json` (código 0); se lanza con
`HIGGSFIELD_APROBACION=<id>` y el argv aprobado (sha256). Presupuesto por proyecto y
mensual de la cuenta (`cuenta.json` → `creditos_mes`, mes natural, aviso al 80 % y parada
al 100 %). El gasto real se cruza con `account transactions` y manda Higgsfield.
Con `lanzar`, `hay_cli`, `hay_sesion`, `transacciones` y datos falsos se prueba sin red.
Nunca reintenta: una llamada y se registra el gasto en gasto.jsonl.
Propuestas de tipo «gpu» (HGF1129G): GPU y número, motivo, horas máximas, precio por
hora COTIZADO, tope de créditos y parada automática; exigen justificar por qué no basta
el Blender gratis y nunca se alquilan solas: solo propone y Maggasukha aprueba.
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
    return {"id": str(propuesta.get("id") or ""), "proyecto": propuesta.get("proyecto"), "tipo": propuesta.get("tipo"),
            "estado": "aprobada" if aprobada else "rechazada",
            "sha256": hash_comando(propuesta.get("comando")), "creditos": _estimado(propuesta), "por": str(por or "").strip(),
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

TIPO_GPU = "gpu"

def validar_gpu(propuesta):
    """(pasa, motivo): una GPU solo se propone con modelo y número, motivo profesional,
    horas máximas, precio por hora cotizado, tope de créditos y el porqué no basta el
    Blender gratis de la Mac, el A1 o la Maggabox (regla 5 de HGF1129)."""
    if not isinstance(propuesta, dict) or propuesta.get("tipo") != TIPO_GPU:
        return False, "no es una propuesta de tipo «gpu»"
    if not str(propuesta.get("gpu") or "").strip():
        return False, "la propuesta no dice qué GPU"
    try: numero = int(propuesta.get("numero") or 0)
    except (TypeError, ValueError): numero = 0
    if numero < 1:
        return False, "la propuesta no dice cuántas GPU (número entero ≥ 1)"
    if not str(propuesta.get("motivo") or "").strip():
        return False, "la propuesta no explica el motivo del trabajo pesado"
    if not str(propuesta.get("porque_no_basta_gratis") or "").strip():
        return False, "la propuesta no explica por qué no basta el Blender gratis (Mac, A1 o Maggabox)"
    try:
        horas = float(propuesta.get("horas_max") or 0)
        precio = float(propuesta.get("precio_hora_cotizado") or 0)
        tope = float(propuesta.get("creditos_tope") or 0)
    except (TypeError, ValueError):
        return False, "las horas, el precio por hora o el tope no son números"
    if horas <= 0:
        return False, "la propuesta no fija horas máximas"
    if precio <= 0:
        return False, "la propuesta no trae el precio por hora cotizado del catálogo de GPU"
    if tope <= 0:
        return False, "la propuesta no fija un tope de créditos"
    cotizado = round(precio * horas * numero, 4)
    if tope > cotizado + 0.005:
        return False, "el tope de créditos (%.2f) supera lo cotizado (%.2f); no se propone" % (tope, cotizado)
    return True, ""

def creditos_gpu(propuesta):
    """Créditos cotizados del trabajo GPU (precio/hora × número × horas), sin pasar del tope."""
    try:
        bruto = (float(propuesta.get("precio_hora_cotizado") or 0)
                 * float(propuesta.get("horas_max") or 0) * int(propuesta.get("numero") or 1))
        tope = float(propuesta.get("creditos_tope") or 0)
    except (TypeError, ValueError):
        return 0.0
    if tope > 0: bruto = min(bruto, tope)
    return round(bruto, 4)

def propuesta_gpu(pid, proyecto, pieza, gpu, numero, horas_max, precio_hora_cotizado,
                  creditos_tope, motivo, porque_no_basta_gratis, comando=None):
    """Arma una propuesta de GPU. Solo propone, nunca alquila: Maggasukha aprueba y
    supervisa. Lanza ValueError si le falta algo de la regla 5."""
    propuesta = {"id": str(pid), "tipo": TIPO_GPU, "proyecto": proyecto, "pieza": pieza,
                 "gpu": str(gpu or ""), "numero": numero, "horas_max": horas_max,
                 "precio_hora_cotizado": precio_hora_cotizado, "creditos_tope": creditos_tope,
                 "motivo": str(motivo or ""), "porque_no_basta_gratis": str(porque_no_basta_gratis or ""),
                 "comando": _argv(comando) if comando is not None else []}
    ok, motivo_error = validar_gpu(propuesta)
    if not ok: raise ValueError(motivo_error)
    return propuesta

def parada_gpu(propuesta, horas_transcurridas=0.0, creditos_gastados=0.0):
    """(parar, motivo, aviso): para al llegar a las horas máximas o al tope de créditos;
    avisa al 80 % de cualquiera de los dos. Ningún trabajo GPU sigue solo."""
    try:
        horas = float(horas_transcurridas or 0)
        horas_max = float(propuesta.get("horas_max") or 0)
        gastado = float(creditos_gastados or 0)
        tope = float(propuesta.get("creditos_tope") or 0)
    except (TypeError, ValueError):
        return True, "la propuesta de GPU no dice horas ni tope", ""
    if horas_max <= 0 or tope <= 0:
        return True, "la propuesta de GPU no fija horas máximas ni tope de créditos", ""
    if horas >= horas_max:
        return True, "tope de horas alcanzado (%.2f de %.2f h); se para el trabajo GPU" % (horas, horas_max), ""
    if gastado >= tope:
        return True, "tope de créditos alcanzado (%.2f de %.2f); se para el trabajo GPU" % (gastado, tope), ""
    avisos = []
    if horas >= horas_max * UMBRAL_AVISO:
        avisos.append("trabajo GPU al %.0f %% de las horas (%.2f de %.2f)" % (100.0 * horas / horas_max, horas, horas_max))
    if gastado >= tope * UMBRAL_AVISO:
        avisos.append("trabajo GPU al %.0f %% del tope de créditos (%.2f de %.2f)" % (100.0 * gastado / tope, gastado, tope))
    return False, "", " · ".join(avisos)


def listar_gpus(lanzar=None):
    """Devuelve la lista de GPUs disponibles desde `higgsfield gpu list --json`.
    Si el CLI falla o no está, devuelve lista vacía."""
    try:
        r = (lanzar or _lanzar)(["higgsfield", "gpu", "list", "--json"])
    except (OSError, subprocess.SubprocessError, TypeError):
        return []
    if not isinstance(r, dict) or r.get("codigo") != 0:
        return []
    dato = _json_de(r)
    if isinstance(dato, list):
        return [g for g in dato if isinstance(g, dict)]
    return []


def cotizar_gpu(gpu, horas, numero=1, lanzar=None):
    """Pide cotización a `higgsfield gpu job quote --gpu <gpu> --horas <horas> --numero <numero> --json`.
    Devuelve dict con precio_hora, gpu, horas, numero o None si falla."""
    try:
        argv = ["higgsfield", "gpu", "job", "quote", "--gpu", str(gpu), "--horas", str(horas), "--numero", str(numero), "--json"]
        r = (lanzar or _lanzar)(argv)
    except (OSError, subprocess.SubprocessError, TypeError):
        return None
    if not isinstance(r, dict) or r.get("codigo") != 0:
        return None
    dato = _json_de(r)
    if isinstance(dato, dict) and dato.get("precio_hora") is not None:
        return {"precio_hora": float(dato["precio_hora"]), "gpu": str(gpu), "horas": float(horas), "numero": int(numero)}
    return None


def _estimado(propuesta):
    """Créditos estimados que cuentan al presupuesto: para GPU, el tope cotizado."""
    if propuesta.get("tipo") == TIPO_GPU: return creditos_gpu(propuesta)
    try: return float(propuesta.get("creditos_estimados") or 0)
    except (TypeError, ValueError): return 0.0

def _suma_por_id(gastos, pid):
    total = 0.0
    for g in gastos or []:
        if not isinstance(g, dict) or str(g.get("id")) != str(pid): continue
        try: total += float(g.get("creditos") or 0)
        except (TypeError, ValueError): pass
    return round(total, 4)

def _aprobacion(propuesta, aprobacion):
    if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada": return False, "sin aprobación de una persona"
    if not aprobacion.get("por") or not aprobacion.get("cuando"): return False, "la aprobación no dice quién ni cuándo"
    if aprobacion.get("proyecto") != propuesta.get("proyecto"): return False, "el proyecto cambió desde la aprobación"
    if aprobacion.get("sha256") != hash_comando(propuesta.get("comando")): return False, "el comando cambió desde la aprobación (sha256 no coincide)"
    try: tope = None if aprobacion.get("creditos") is None else float(aprobacion["creditos"])
    except (TypeError, ValueError): return False, "la aprobación no dice cuántos créditos se aprobaron"
    if tope is not None and _estimado(propuesta) > tope + 0.005:
        return False, "el precio subió desde la aprobación (%.2f aprobados, %.2f ahora)" % (tope, _estimado(propuesta))
    return True, ""

def _ya_usada(pid, aprobacion, gastos):
    """La aprobación cubre una generación: usada si hay un gasto suyo posterior (o sin fecha) a cuando se aprobó."""
    desde = str((aprobacion or {}).get("cuando") or "")
    return any(isinstance(g, dict) and str(g.get("id")) == str(pid)
               and (not g.get("cuando") or str(g["cuando"]) >= desde) for g in gastos or [])

def puede_pagar(propuesta, gastos, saldo, aprobacion=None):
    """(pasa, motivo). PURA. Cada aprobación vale una vez, con un precio cotizado y saldo real suficiente."""
    estimado = _estimado(propuesta)
    if propuesta.get("tipo") != TIPO_GPU and _ya_usada(propuesta.get("id"), aprobacion, gastos):
        return False, "la aprobación %s ya se usó; otra toma necesita otra aprobación" % propuesta.get("id")
    if estimado <= 0: return False, "la propuesta no trae los créditos cotizados"
    if saldo is None: return False, "Higgsfield no dice el saldo; sin saldo no se gasta"
    if saldo < estimado: return False, "no alcanza el saldo: quedan %.2f créditos y cuesta %.2f" % (saldo, estimado)
    return True, ""

def puede_ejecutar(propuesta, aprobacion, gastos, limite, limite_mes=None, ahora=None, usado_mes_real=None):
    """Solo con aprobación completa, hash intacto y presupuesto de proyecto y de mes disponible."""
    if propuesta.get("tipo") == TIPO_GPU:
        ok_gpu, motivo_gpu = validar_gpu(propuesta)
        if not ok_gpu: return False, motivo_gpu, ""
        parar, motivo_parada, _aviso = parada_gpu(propuesta,
                                                  propuesta.get("horas_consumidas"),
                                                  _suma_por_id(gastos, propuesta.get("id")))
        if parar: return False, motivo_parada, ""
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
    """Línea a línea: una línea cortada no borra de la cuenta todo lo demás."""
    lista = []
    try:
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f:
            for linea in f:
                try: lista.append(json.loads(linea))
                except ValueError: continue
    except OSError: pass
    return lista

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

_ABONOS = ("grant", "refund", "cashback", "top_up", "topup", "top-up", "renewal", "recarga", "devoluc", "abono", "bonus")

def _es_cargo(tx, con_signo):
    """Una recarga o una devolución no es gasto. Si la lista trae negativos, el signo lo dice."""
    if con_signo:
        valor = next((tx[c] for c in ("creditos", "credits", "amount", "credito") if tx.get(c) is not None), 0)
        try: return float(valor) < 0
        except (TypeError, ValueError): return False
    texto = " ".join(str(tx.get(c) or "") for c in ("type", "kind", "action", "tipo", "display_name", "description")).lower()
    return not any(a in texto for a in _ABONOS)

def _gasto_real_mes(transacciones, ahora=None):
    transacciones = [t for t in transacciones or [] if isinstance(t, dict)]
    def negativo(t):
        try: return any(float(t.get(c) or 0) < 0 for c in ("creditos", "credits", "amount", "credito"))
        except (TypeError, ValueError): return False
    con_signo = any(negativo(t) for t in transacciones)
    transacciones = [t for t in transacciones if _es_cargo(t, con_signo)]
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
    if aprobaciones is None: aprobaciones = _leer(base, "aprobaciones.json", {})
    gastos = _gastos(base) if gastos is None else gastos
    limites = _leer(base, "presupuestos.json", {}) if limites is None else limites
    cuenta = _leer(base, "cuenta.json", {}) if cuenta is None else cuenta
    aviso_gpu = ""
    if propuesta.get("tipo") == TIPO_GPU:
        ok_gpu, motivo_gpu = validar_gpu(propuesta)
        if not ok_gpu: return {"ok": False, "motivo": motivo_gpu, "reintentado": False}
        if not _argv(propuesta.get("comando")):
            return {"ok": False, "motivo": "la propuesta de GPU no trae la orden exacta", "reintentado": False}
        parar, motivo_parada, aviso_gpu = parada_gpu(propuesta, propuesta.get("horas_consumidas"),
                                                     _suma_por_id(gastos, pid))
        if parar: return {"ok": False, "motivo": motivo_parada, "aviso": aviso_gpu, "reintentado": False}
    ok, motivo = _aprobacion(propuesta, (aprobaciones or {}).get(str(pid)))
    if not ok: return {"ok": False, "motivo": motivo, "reintentado": False}
    proyecto = propuesta.get("proyecto")
    estimado = _estimado(propuesta)
    ok, motivo, aviso = presupuesto(proyecto, gastos, _limite(limites, proyecto), estimado)
    aviso = " · ".join(x for x in (aviso, aviso_gpu) if x)
    if not ok: return {"ok": False, "motivo": motivo, "aviso": aviso, "reintentado": False}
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
    # el saldo se mira en la sesión viva, nunca en la copia de cuenta.json
    okp, motivop = puede_pagar(propuesta, gastos, _saldo(datos_sesion), (aprobaciones or {}).get(str(pid)))
    if not okp: return {"ok": False, "motivo": motivop, "aviso": aviso, "saldo": _saldo(datos_sesion), "reintentado": False}
    envio = dict(entorno or {})
    envio["HIGGSFIELD_APROBACION"] = str(pid)
    try:
        resultado = _invocar(lanzar or _lanzar, _argv(propuesta.get("comando")), envio)
    except (OSError, subprocess.SubprocessError) as error:
        return {"ok": False, "motivo": "no se pudo lanzar el CLI: %s" % error, "aviso": aviso, "reintentado": False}
    creditos = _creditos(resultado, propuesta)
    gasto = {"id": str(pid), "proyecto": proyecto, "pieza": propuesta.get("pieza"),
             "creditos": creditos, "cuando": momento.isoformat(), "codigo": resultado.get("codigo")}
    if propuesta.get("tipo") == TIPO_GPU:
        gasto.update({"tipo": TIPO_GPU, "gpu": propuesta.get("gpu")})
    (anotar or (lambda g: anotar_gasto(g, base)))(gasto)
    codigo = resultado.get("codigo")
    return {"ok": codigo == 0, "codigo": codigo, "creditos": creditos, "saldo": _saldo(datos), "aviso": aviso,
            "motivo": "" if codigo == 0 else "el CLI falló (código %s)" % codigo, "reintentado": False}
