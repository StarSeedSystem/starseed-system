#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Historial resumido de la bitácora de eventos de la nube (HIS1129 · 2026-11-29).

Decisión de Maggasukha (29-11): la bitácora `public.relevo_eventos` de Supabase se limpia sola, pero ANTES la Mac
guarda una copia; la copia va REDUCIDA (sin perder lo importante, sin almacenar basura) y vive en la Maggabox como
una capa privada de MetaGenesis, para que directores y agentes la usen cuando haga falta: aprender, mejorar y no
repetir los mismos errores. Si un día se acumula basura, se reduce o se elimina lo que no sirva.

Por qué hace falta: el plan gratuito da 500 MB para toda la base y el 29-11 llegó a 692 MB; 660 eran esta tabla.
MEDIDO ese día sobre 99.497 filas: el 96 % de los bytes eran «latidos» del enjambre que repetían cada 10 minutos
una foto de estado de hasta 930 KB. Los fallos, avisos, decisiones, commits y órdenes —lo que sirve para
aprender— no llegaban al 1 %.

Qué se conserva (reglas, versión `REGLAS`):
  · Todo lo que NO es telemetría, entero. Un campo de más de `TOPE_CAMPO` caracteres se corta y deja dicho
    cuánto medía y su huella, para que nada desaparezca en silencio.
  · De la telemetría (`TELEMETRIA`: estado que se repite), una muestra por hora y por emisor —la última—, y por
    día y emisor: cuántas hubo, cuánto pesaban, primera, última y el mayor hueco entre dos (las caídas).
  · De cada mes, un resumen legible (`lecciones/AAAA-MM.md`): fallos agrupados por causa con sus fechas,
    caídas de nodos y volumen por tipo.

Órdenes:
  pasada [--seco]            copia lo de más de `RETENER_DIAS` días, lo sube, lo verifica y solo entonces lo borra
  condensar <copia.jsonl.gz> convierte una copia cruda ya hecha en una parte del historial (no toca la nube)
  estado                     qué hay guardado y cuándo fue la última pasada
  buscar [--texto T] [--tipo fallo] [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD] [--max 40]
  lecciones [--mes AAAA-MM]  el resumen del mes
"""
from __future__ import annotations

import collections
import datetime as dt
import glob
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

REGLAS = 1
RETENER_DIAS = 7
TELEMETRIA = frozenset({"latido", "mg_latido", "mg_foto", "mg_colas", "tunel"})
TOPE_CAMPO = 2000
#: Un `datos` por encima de esto se recorta por claves (en la nube antes de bajarlo, o aquí si viene de una copia).
TOPE_DATOS = 20000
#: Un hueco así entre dos latidos del mismo emisor se anota como caída.
HUECO_CAIDA_S = 20 * 60
#: Con la base por encima de esto y la Maggabox sin contestar, se borra con la copia local y se avisa.
BASE_URGENTE_MB = 400
TANDA_LEER = 2000
TANDA_BORRAR = 2500
#: Reparaciones locales que se conservan para aprendizaje de los directores (DIR1201A).
HISTORIAL_LOCAL_MAX = 400

CARPETA = os.path.expanduser("~/.starseed/historial-eventos")
REMOTO = "StarSeed-almacen/capas/privadas/historial-eventos"
SSH = ["-i", os.path.expanduser("~/.ssh/starseed_nodo1"), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes",
       "-o", "ConnectTimeout=12", "-o", "UserKnownHostsFile=" + os.path.expanduser("~/.ssh/known_hosts_starseed_nodo")]
NODO = "maggasukha@starseed-nodo-1.local"

LEEME = """# Historial resumido de la bitácora de eventos de MetaGenesis

Capa privada de la cuenta. La escribe `scripts/puente/historial_eventos.py` (contrato:
`architecture/historial-eventos.md`). Es lo que queda de la tabla `relevo_eventos` de la nube cuando sus filas
cumplen 7 días: todo lo que no es telemetría, entero; de la telemetría, una muestra por hora y las cifras del día.

- `partes/*.jsonl.gz`  una línea por evento conservado; al final, las cifras por día (`_dia`).
- `lecciones/AAAA-MM.md`  resumen del mes para leer: fallos por causa, caídas de nodos, volumen por tipo.
- `indice.json`  qué cubre cada parte y su huella.
- `crudo/`  copias completas anteriores a este historial; candidatas a borrarse cuando Maggasukha lo diga.

Consultar: `python3 scripts/puente/historial_eventos.py buscar --tipo fallo --texto "CI en rojo"`.
Regla: si se acumula basura, se reduce o se elimina lo que no se use; nunca es el único medio (hay copia en la Mac).
"""


# ───────────────────────────── lógica pura ─────────────────────────────

def huella(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8", "replace")).hexdigest()[:16]


def recortar_campo(valor):
    """Un texto largo se corta dejando dicho cuánto medía y su huella."""
    if isinstance(valor, str) and len(valor) > TOPE_CAMPO:
        return valor[:TOPE_CAMPO] + " «…cortado: %d caracteres, huella %s»" % (len(valor), huella(valor))
    return valor


def recortar_datos(datos):
    """`datos` grande → se quedan las claves pequeñas; cada clave grande deja dicho qué era y cuánto pesaba."""
    if datos is None:
        return None
    texto = json.dumps(datos, ensure_ascii=False) if not isinstance(datos, str) else datos
    if len(texto) <= TOPE_DATOS:
        return datos
    if not isinstance(datos, dict):
        return "«omitido: %s, %d B, huella %s»" % (type(datos).__name__, len(texto), huella(texto))
    salida = {}
    for clave, v in datos.items():
        t = json.dumps(v, ensure_ascii=False)
        if len(t) > TOPE_CAMPO:
            forma = "lista de %d" % len(v) if isinstance(v, list) else "objeto de %d claves" % len(v) if isinstance(v, dict) else "texto"
            salida[clave] = "«omitido: %s, %d B»" % (forma, len(t))
        else:
            salida[clave] = v
    return salida


def _instante(t) -> float:
    try:
        s = str(t).replace(" ", "T").replace("Z", "+00:00")
        if re.search(r"[+-]\d\d$", s):
            s += ":00"
        d = dt.datetime.fromisoformat(s)
        return (d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)).timestamp()
    except (TypeError, ValueError):
        return 0.0


def condensar(filas):
    """(conservadas, cifras, cuenta). `filas` en orden de id. No pierde nada que no sea telemetría."""
    conservadas, ultima_de_hora = [], {}
    cifras = {}  # (día, tipo, quien) → n, bytes, primero, ultimo, hueco_max_s
    leidas = telemetria = 0
    for f in filas:
        leidas += 1
        tipo, quien, t = str(f.get("tipo")), str(f.get("quien")), str(f.get("t"))
        peso = int(f.get("bytes_datos") or 0) or len(json.dumps(f.get("datos"), ensure_ascii=False)) if f.get("datos") is not None else 0
        c = cifras.setdefault((t[:10], tipo, quien), {"n": 0, "bytes": 0, "primero": t, "ultimo": t, "hueco_max_s": 0})
        ahora = _instante(t)
        if c["n"]:
            c["hueco_max_s"] = max(c["hueco_max_s"], int(ahora - _instante(c["ultimo"])))
        c["n"] += 1
        c["bytes"] += peso
        c["ultimo"] = t
        limpia = {"id": f.get("id"), "t": t, "tipo": tipo, "quien": quien, "tarea": f.get("tarea"),
                  "texto": recortar_campo(f.get("texto")), "datos": recortar_datos(f.get("datos"))}
        if tipo in TELEMETRIA:
            telemetria += 1
            limpia["_muestra"] = True
            ultima_de_hora[(tipo, quien, t[:13])] = limpia  # la última de cada hora gana
        else:
            conservadas.append(limpia)
    conservadas.extend(ultima_de_hora.values())
    conservadas.sort(key=lambda x: (x.get("id") or 0))
    lista = [dict(dia=k[0], tipo=k[1], quien=k[2], **v) for k, v in sorted(cifras.items())]
    return conservadas, lista, {"leidas": leidas, "telemetria": telemetria, "conservadas": len(conservadas)}


_NUM = re.compile(r"\b\d+([.,]\d+)?\b")
_HEX = re.compile(r"\b[0-9a-f]{7,40}\b")
_RAMA = re.compile(r"\b(ola|nube|dir|sup)/[\w./-]+")


def causa(texto) -> str:
    """El mismo fallo con otro número, otra rama u otro commit cuenta como la misma causa."""
    s = str(texto or "").strip().lower()
    s = _RAMA.sub(r"\1/…", s)
    s = _HEX.sub("#", s)
    return _NUM.sub("N", s)[:160]


REPARACIONES = "reparaciones.jsonl"


def normalizar_reparacion(causa_txt, arreglo, director="", origen="", t=None):
    """PURA. Una reparación con su causa y su arreglo, lista para el historial local (DIR1201A).

    Se guarda lo justo para aprender: la causa normalizada (misma causa = mismo texto), el
    arreglo que se aplicó, qué director la hizo y cuándo. Sin claves, sin rutas del disco.
    """
    return {"t": float(t) if t is not None else time.time(),
            "director": str(director or "")[:80], "origen": str(origen or "")[:40],
            "causa": causa(str(causa_txt or ""))[:200], "arreglo": recortar_campo(str(arreglo or ""))}


def anotar_reparacion(causa_txt, arreglo, director="", origen="", t=None, carpeta=CARPETA):
    """Añade una reparación al historial local (`reparaciones.jsonl`), una línea por reparación.

    Es la memoria que consulta `agenda_directores.aprendizaje`: si la misma causa se repite,
    adelanta la comprobación y propone el arreglo de fondo como encargo. Nunca lanza.
    """
    fila = normalizar_reparacion(causa_txt, arreglo, director, origen, t)
    try:
        os.makedirs(carpeta, exist_ok=True)
        with open(os.path.join(carpeta, REPARACIONES), "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
        return fila
    except OSError:
        return None


def leer_reparaciones(carpeta=CARPETA, maximo=HISTORIAL_LOCAL_MAX):
    """Las últimas reparaciones guardadas (las más nuevas al final)."""
    ruta = os.path.join(carpeta, REPARACIONES)
    try:
        with open(ruta, encoding="utf-8") as f:
            lineas = f.readlines()[-maximo:]
    except OSError:
        return []
    filas = []
    for linea in lineas:
        try:
            d = json.loads(linea)
            if isinstance(d, dict):
                filas.append(d)
        except ValueError:
            continue
    return filas


def lecciones(conservadas, cifras, mes: str) -> str:
    """Resumen legible del mes: fallos por causa, caídas y volumen. Se regenera entero cada vez."""
    fallos = collections.OrderedDict()
    for e in conservadas:
        if e.get("tipo") in ("fallo", "estancado", "rechazada", "error") and str(e.get("t", "")).startswith(mes):
            g = fallos.setdefault((e["tipo"], causa(e.get("texto"))), {"n": 0, "primero": e["t"], "ultimo": e["t"], "tareas": [], "ejemplo": e.get("texto")})
            g["n"] += 1
            g["ultimo"] = max(g["ultimo"], e["t"])
            g["primero"] = min(g["primero"], e["t"])
            if e.get("tarea") and e["tarea"] not in g["tareas"] and len(g["tareas"]) < 6:
                g["tareas"].append(e["tarea"])
    lineas = ["# Lecciones de %s · bitácora de eventos de MetaGenesis" % mes, "",
              "Generado solo por `historial_eventos.py` (reglas v%d). Fuente: `partes/*.jsonl.gz`." % REGLAS, "",
              "## Fallos por causa (los que más se repiten primero)", ""]
    orden = sorted(fallos.items(), key=lambda kv: -kv[1]["n"])
    if not orden:
        lineas.append("Ninguno registrado.")
    for (tipo, _c), g in orden[:60]:
        lineas.append("- **%d×** `%s` · %s → %s · %s%s" % (
            g["n"], tipo, g["primero"][:10], g["ultimo"][:10], str(g["ejemplo"] or "")[:150].replace("\n", " "),
            (" · tareas: " + ", ".join(map(str, g["tareas"]))) if g["tareas"] else ""))
    if len(orden) > 60:
        lineas.append("- … y %d causas más con menos repeticiones." % (len(orden) - 60))
    caidas = [c for c in cifras if c["dia"].startswith(mes) and c["tipo"] in ("mg_latido", "latido") and c["hueco_max_s"] >= HUECO_CAIDA_S]
    lineas += ["", "## Caídas (huecos de más de %d min entre latidos)" % (HUECO_CAIDA_S // 60), ""]
    if not caidas:
        lineas.append("Ninguna.")
    for c in sorted(caidas, key=lambda c: -c["hueco_max_s"])[:40]:
        lineas.append("- %s · %s · hueco de %d min (%d latidos ese día)" % (c["dia"], c["quien"], c["hueco_max_s"] // 60, c["n"]))
    por_tipo = collections.Counter()
    peso = collections.Counter()
    for c in cifras:
        if c["dia"].startswith(mes):
            por_tipo[c["tipo"]] += c["n"]
            peso[c["tipo"]] += c["bytes"]
    lineas += ["", "## Volumen por tipo", "", "| Tipo | Eventos | Peso en la nube |", "|---|---:|---:|"]
    for tipo, n in por_tipo.most_common(30):
        lineas.append("| %s | %d | %.1f MB |" % (tipo, n, peso[tipo] / 1e6))
    return "\n".join(lineas) + "\n"


def puede_borrar(subida_ok: bool, copia_local_ok: bool, base_mb) -> tuple:
    """(sí/no, por qué). Nunca sin copia verificada; sin la Maggabox solo si la base aprieta."""
    if not copia_local_ok:
        return False, "sin copia local verificada"
    if subida_ok:
        return True, "copia verificada en la Maggabox y en la Mac"
    try:
        if float(base_mb) >= BASE_URGENTE_MB:
            return True, "la Maggabox no contestó y la base va en %s MB: se borra con la copia de la Mac y queda pendiente de subir" % base_mb
    except (TypeError, ValueError):
        pass
    return False, "la Maggabox no contestó: se guarda aquí y no se borra hasta subirla"


SQL_CORTE = "select (now() - interval '%d days')::text as corte" % RETENER_DIAS


def sql_leer(desde_id: int, corte: str, tanda: int = TANDA_LEER) -> str:
    """Las filas anteriores a `corte` (un instante FIJO, pedido una vez al reloj de la base), con los `datos`
    gigantes ya recortados en la nube (no se bajan cientos de MB cada noche)."""
    omitido = ("to_jsonb('«omitido: ' || jsonb_typeof(k.value) || coalesce(' de ' || case when jsonb_typeof(k.value) = 'array' "
               "then jsonb_array_length(k.value)::text end, '') || ', ' || octet_length(k.value::text) || ' B»')")
    return ("select id, t, tipo, quien, tarea, texto, octet_length(coalesce(datos::text, '')) as bytes_datos, "
            "case when datos is null then null when octet_length(datos::text) <= %d then datos "
            "when jsonb_typeof(datos) = 'object' then (select jsonb_object_agg(k.key, case when octet_length(k.value::text) > %d "
            "then %s else k.value end) from jsonb_each(datos) k) "
            "else to_jsonb('«omitido: ' || jsonb_typeof(datos) || ', ' || octet_length(datos::text) || ' B»') end as datos "
            "from public.relevo_eventos where t < '%s' and id > %d order by id limit %d"
            % (TOPE_DATOS, TOPE_CAMPO, omitido, _corte_seguro(corte), int(desde_id), int(tanda)))


def _corte_seguro(corte) -> str:
    """El corte viene de la propia base; aun así solo se acepta con forma de fecha (va dentro de una consulta)."""
    s = str(corte)
    if not re.fullmatch(r"[0-9T:+. -]{19,40}", s):
        raise ValueError("corte con forma inesperada")
    return s


def sql_borrar(ids) -> str:
    """Quita EXACTAMENTE las filas que se leyeron y copiaron, por su id. (La primera pasada real, el 29-11, borraba
    «lo viejo hasta el último id leído» con `now()`: entre leer y borrar pasaron unos segundos, dos filas más
    cumplieron los 7 días y se fueron sin copia. Nunca más por rango ni por reloj.)"""
    lista = ",".join(str(int(i)) for i in ids)
    return "with b as (delete from public.relevo_eventos where id in (%s) returning 1) select count(*) as n from b" % lista


# ───────────────────────────── disco ─────────────────────────────

def _indice(carpeta=CARPETA):
    try:
        with open(os.path.join(carpeta, "indice.json"), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {"partes": []}
    except (OSError, ValueError):
        return {"reglas": REGLAS, "partes": []}


def _sha(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def guardar_parte(conservadas, cifras, cuenta, origen, carpeta=CARPETA, ahora=None):
    """Escribe la parte, la relee para comprobarla y la apunta en el índice. Devuelve su ficha o None."""
    if not conservadas and not cifras:
        return None
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    os.makedirs(os.path.join(carpeta, "partes"), exist_ok=True)
    ids = [e["id"] for e in conservadas if isinstance(e.get("id"), int)]
    fechas = sorted(str(c["dia"]) for c in cifras)
    nombre = "eventos-%s_%s-%s.jsonl.gz" % (fechas[0] if fechas else "s", fechas[-1] if fechas else "f", ahora.strftime("%Y%m%dT%H%M%SZ"))
    ruta = os.path.join(carpeta, "partes", nombre)
    cabecera = {"_cabecera": {"reglas": REGLAS, "origen": origen, "creada": ahora.isoformat(), "desde": fechas[0] if fechas else None,
                              "hasta": fechas[-1] if fechas else None, **cuenta}}
    with gzip.open(ruta + ".tmp", "wt", encoding="utf-8") as f:
        f.write(json.dumps(cabecera, ensure_ascii=False) + "\n")
        for e in conservadas:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
        for c in cifras:
            f.write(json.dumps({"_dia": c}, ensure_ascii=False) + "\n")
    with gzip.open(ruta + ".tmp", "rt", encoding="utf-8") as f:  # relectura: lo escrito se puede leer entero
        lineas = sum(1 for _ in f)
    if lineas != 1 + len(conservadas) + len(cifras):
        os.remove(ruta + ".tmp")
        return None
    os.replace(ruta + ".tmp", ruta)
    ficha = {"archivo": "partes/" + nombre, "sha256": _sha(ruta), "bytes": os.path.getsize(ruta), "desde": cabecera["_cabecera"]["desde"],
             "hasta": cabecera["_cabecera"]["hasta"], "id_min": min(ids) if ids else None, "id_max": max(ids) if ids else None,
             "origen": origen, "creada": ahora.isoformat(), "subida": False, **cuenta}
    ind = _indice(carpeta)
    ind.setdefault("partes", []).append(ficha)
    ind["reglas"] = REGLAS
    _guardar_json(os.path.join(carpeta, "indice.json"), ind)
    return ficha


def _guardar_json(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def leer_partes(carpeta=CARPETA, desde="", hasta="9999"):
    """(evento | cifra) de todas las partes locales que tocan el rango de fechas."""
    for ficha in _indice(carpeta).get("partes", []):
        if (ficha.get("hasta") or "9999") < desde or (ficha.get("desde") or "") > hasta:
            continue
        try:
            with gzip.open(os.path.join(carpeta, ficha["archivo"]), "rt", encoding="utf-8") as f:
                for linea in f:
                    try:
                        yield json.loads(linea)
                    except ValueError:
                        continue
        except OSError:
            continue


def rehacer_lecciones(carpeta=CARPETA, meses=None):
    eventos, cifras = [], []
    for x in leer_partes(carpeta):
        if "_dia" in x:
            cifras.append(x["_dia"])
        elif "_cabecera" not in x:
            eventos.append(x)
    todos = sorted({str(c["dia"])[:7] for c in cifras})
    hechos = []
    for mes in (meses or todos):
        if mes in todos:
            ruta = os.path.join(carpeta, "lecciones", mes + ".md")
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as f:
                f.write(lecciones(eventos, cifras, mes))
            hechos.append(ruta)
    with open(os.path.join(carpeta, "LEEME.md"), "w", encoding="utf-8") as f:
        f.write(LEEME)
    return hechos


# ───────────────────────────── nube y Maggabox ─────────────────────────────

def _sql(consulta, tope=120):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import vigia_consumo as v
    cred = v.credenciales()
    if not cred.get("ref") or not cred.get("token"):
        raise RuntimeError("sin credenciales de Supabase")
    for intento in range(4):
        pet = urllib.request.Request("https://api.supabase.com/v1/projects/%s/database/query" % cred["ref"], method="POST",
                                     headers={"Authorization": "Bearer " + cred["token"], "Content-Type": "application/json", "User-Agent": v.AGENTE},
                                     data=json.dumps({"query": consulta}).encode())
        try:
            with urllib.request.urlopen(pet, timeout=tope) as r:
                return json.loads(r.read().decode() or "null")
        except Exception as e:  # noqa: BLE001 — la API de gestión da 5xx sueltos: se reintenta
            if intento == 3:
                raise RuntimeError("la nube no contestó (%s)" % type(e).__name__)
            time.sleep(8)


def subir(carpeta=CARPETA, run=subprocess.run):
    """Sube lo que falte (partes, índice, lecciones, LEEME) y comprueba la huella de cada parte allí. Devuelve (ok, detalle)."""
    ind = _indice(carpeta)
    pendientes = [p for p in ind.get("partes", []) if not p.get("subida")]
    try:
        r = run(["ssh", "-T", *SSH, NODO, "mkdir -p %s/partes %s/lecciones %s/crudo" % (REMOTO, REMOTO, REMOTO)], capture_output=True, text=True, timeout=40)
        if r.returncode != 0:
            return False, "la Maggabox no contestó"
        for p in pendientes:
            local = os.path.join(carpeta, p["archivo"])
            r = run(["scp", "-q", *SSH, local, "%s:%s/%s" % (NODO, REMOTO, p["archivo"])], capture_output=True, text=True, timeout=600)
            if r.returncode != 0:
                return False, "no pude subir %s" % p["archivo"]
            r = run(["ssh", "-T", *SSH, NODO, "sha256sum %s/%s" % (REMOTO, p["archivo"])], capture_output=True, text=True, timeout=120)
            if r.returncode != 0 or (r.stdout or "").split()[:1] != [p["sha256"]]:
                return False, "la huella de %s no coincide en la Maggabox" % p["archivo"]
            p["subida"] = True
            _guardar_json(os.path.join(carpeta, "indice.json"), ind)
        sueltos = [os.path.join(carpeta, "indice.json"), os.path.join(carpeta, "LEEME.md")]
        r = run(["scp", "-q", *SSH, *[s for s in sueltos if os.path.isfile(s)], "%s:%s/" % (NODO, REMOTO)], capture_output=True, text=True, timeout=120)
        lecc = sorted(glob.glob(os.path.join(carpeta, "lecciones", "*.md")))
        if lecc:
            run(["scp", "-q", *SSH, *lecc, "%s:%s/lecciones/" % (NODO, REMOTO)], capture_output=True, text=True, timeout=120)
        return (r.returncode == 0), ("%d parte(s) subida(s) y verificada(s)" % len(pendientes))
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, "la Maggabox no contestó (%s)" % type(e).__name__


def pasada(seco=False, sql=_sql, subir_fn=subir, carpeta=CARPETA, registrar=print):
    """Copia → verifica → borra. Devuelve el parte de lo hecho (también queda en `estado.json`)."""
    os.makedirs(carpeta, exist_ok=True)
    parte = {"t": dt.datetime.now(dt.timezone.utc).isoformat(), "seco": bool(seco), "leidas": 0, "conservadas": 0, "borradas": 0}
    filas, desde = [], 0
    try:
        corte = _corte_seguro(sql(SQL_CORTE)[0]["corte"])
    except Exception:  # noqa: BLE001
        parte["fallo"] = "corte"
        registrar(json.dumps(parte, ensure_ascii=False))
        return parte
    parte["corte"] = corte
    while True:
        tanda = sql(sql_leer(desde, corte))
        if not isinstance(tanda, list):
            parte["fallo"] = "lectura"
            break
        filas.extend(tanda)
        if len(tanda) < TANDA_LEER:
            break
        desde = max(int(f["id"]) for f in tanda)
    if "fallo" not in parte and filas:
        conservadas, cifras, cuenta = condensar(filas)
        parte.update(leidas=cuenta["leidas"], conservadas=cuenta["conservadas"], telemetria=cuenta["telemetria"])
        hasta_id = max(int(f["id"]) for f in filas)
        if seco:
            parte["haria"] = "guardar %d de %d y quitar esas %d filas de la nube (ids hasta %d)" % (cuenta["conservadas"], cuenta["leidas"], cuenta["leidas"], hasta_id)
        else:
            ficha = guardar_parte(conservadas, cifras, cuenta, "nube", carpeta)
            rehacer_lecciones(carpeta)
            ok_subida, detalle = subir_fn(carpeta)
            parte["maggabox"] = detalle
            base = None
            try:
                base = round(int(sql("select pg_database_size(current_database()) as b")[0]["b"]) / 1048576, 1)
            except Exception:  # noqa: BLE001
                pass
            si, motivo = puede_borrar(ok_subida, ficha is not None, base)
            parte["decision"] = motivo
            if si:
                ids = [int(f["id"]) for f in filas]
                for i in range(0, len(ids), TANDA_BORRAR):
                    r = sql(sql_borrar(ids[i:i + TANDA_BORRAR]))
                    parte["borradas"] += int(r[0]["n"]) if isinstance(r, list) and r else 0
                if parte["borradas"] != len(ids):
                    parte["aviso"] = "se leyeron %d y se quitaron %d" % (len(ids), parte["borradas"])
                try:
                    sql("vacuum (analyze) public.relevo_eventos", 300)
                except Exception:  # noqa: BLE001 — la limpieza de la tabla la hace igual el autovacuum
                    pass
    elif "fallo" not in parte:
        parte["nada"] = "no hay eventos de más de %d días" % RETENER_DIAS
        if not seco:
            ok_subida, detalle = subir_fn(carpeta)  # por si quedó algo pendiente de subir
            parte["maggabox"] = detalle
    if not seco:
        est = _leer_estado(carpeta)
        est["ultima"] = parte
        est.setdefault("pasadas", []).append(parte)
        est["pasadas"] = est["pasadas"][-60:]
        _guardar_json(os.path.join(carpeta, "estado.json"), est)
    registrar(json.dumps(parte, ensure_ascii=False))
    return parte


def _leer_estado(carpeta=CARPETA):
    try:
        with open(os.path.join(carpeta, "estado.json"), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


#: Si una pasada se lanzó y no dejó parte (se cortó), no se relanza hasta pasado este rato.
ESPERA_TRAS_INTENTO_S = 6 * 3600


def toca_hoy(carpeta=CARPETA, ahora=None) -> bool:
    """Una pasada real al día como mucho (la llama el vigía de consumo cuando ve eventos viejos)."""
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    est = _leer_estado(carpeta)
    if str((est.get("ultima") or {}).get("t", "")).startswith(ahora.date().isoformat()):
        return False
    return ahora.timestamp() - _instante(est.get("intento")) >= ESPERA_TRAS_INTENTO_S


def anotar_intento(carpeta=CARPETA, ahora=None):
    est = _leer_estado(carpeta)
    est["intento"] = (ahora or dt.datetime.now(dt.timezone.utc)).isoformat()
    _guardar_json(os.path.join(carpeta, "estado.json"), est)


def condensar_archivo(ruta, carpeta=CARPETA):
    """Una copia cruda ya hecha (jsonl.gz, una fila por línea) → una parte del historial."""
    def filas():
        with gzip.open(ruta, "rt", encoding="utf-8") as f:
            for linea in f:
                try:
                    yield json.loads(linea)
                except ValueError:
                    continue
    conservadas, cifras, cuenta = condensar(filas())
    ficha = guardar_parte(conservadas, cifras, cuenta, "copia:" + os.path.basename(ruta), carpeta)
    rehacer_lecciones(carpeta)
    return ficha


def buscar(texto="", tipo="", desde="", hasta="9999", maximo=40, carpeta=CARPETA):
    hallados, aguja = [], texto.lower()
    for x in leer_partes(carpeta, desde, hasta):
        if "_dia" in x or "_cabecera" in x:
            continue
        if tipo and x.get("tipo") != tipo:
            continue
        if not (desde <= str(x.get("t", ""))[:10] <= hasta):
            continue
        if aguja and aguja not in (str(x.get("texto") or "") + " " + json.dumps(x.get("datos"), ensure_ascii=False)).lower():
            continue
        hallados.append(x)
    return hallados[-int(maximo):]


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    orden = argv[0] if argv else "estado"
    def opcion(nombre, defecto=""):
        return argv[argv.index(nombre) + 1] if nombre in argv and argv.index(nombre) + 1 < len(argv) else defecto
    if orden == "pasada":
        p = pasada(seco="--seco" in argv)
        return 1 if p.get("fallo") else 0
    if orden == "condensar" and len(argv) > 1:
        print(json.dumps(condensar_archivo(os.path.expanduser(argv[1])), ensure_ascii=False, indent=1))
        return 0
    if orden == "subir":
        print(json.dumps(subir(), ensure_ascii=False))
        return 0
    if orden == "buscar":
        for e in buscar(opcion("--texto"), opcion("--tipo"), opcion("--desde"), opcion("--hasta", "9999"), int(opcion("--max", "40"))):
            print("%s · %s · %s · %s · %s" % (str(e.get("t"))[:16], e.get("tipo"), e.get("quien"), e.get("tarea") or "-", str(e.get("texto") or "")[:200]))
        return 0
    if orden == "lecciones":
        mes = opcion("--mes", dt.datetime.now(dt.timezone.utc).strftime("%Y-%m"))
        ruta = os.path.join(CARPETA, "lecciones", mes + ".md")
        print(open(ruta, encoding="utf-8").read() if os.path.isfile(ruta) else "Sin lecciones de %s todavía." % mes)
        return 0
    ind, est = _indice(), _leer_estado()
    print(json.dumps({"carpeta": CARPETA, "maggabox": REMOTO, "partes": len(ind.get("partes", [])),
                      "sin_subir": sum(1 for p in ind.get("partes", []) if not p.get("subida")),
                      "bytes": sum(int(p.get("bytes") or 0) for p in ind.get("partes", [])),
                      "cubre": [min((p.get("desde") or "9") for p in ind.get("partes", [])) if ind.get("partes") else None,
                                max((p.get("hasta") or "") for p in ind.get("partes", [])) if ind.get("partes") else None],
                      "ultima_pasada": est.get("ultima")}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
