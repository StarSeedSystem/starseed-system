#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Adaptador de créditos de Cloudroom; la lectura se hace con su CLI, sin claves."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from datetime import datetime, timedelta, timezone

import cloudroom_creditos_1208 as CC

CADA_MIN = 20
CUPO_GRATIS = 100

def _objeto(valor):
    if isinstance(valor, (dict, list)):
        return valor
    if isinstance(valor, str):
        try:
            dato = json.loads(valor)
            return dato if isinstance(dato, (dict, list)) else {}
        except ValueError:
            return {}
    return {}
def _datos(valor):
    d = _objeto(valor)
    return d.get("data", d) if isinstance(d, dict) else d
def _numero(d, claves):
    for clave in claves:
        n = d.get(clave)
        if isinstance(n, (int, float)) and not isinstance(n, bool) and n >= 0:
            return n
    return None
def _en_nube(hilo):
    maquina = hilo.get("machine", hilo.get("machineType", hilo.get("machine_type")))
    if isinstance(maquina, dict):
        maquina = maquina.get("type", maquina.get("name"))
    # (CRM1024H) `room-cli thread list` marca la nube con "executionTarget": "cloud" (machine viene null).
    return (hilo.get("cloud") is True or str(maquina or "").lower() == "cloud"
            or str(hilo.get("executionTarget") or "").lower() == "cloud")
def _fecha(valor):
    # (CRM1024H) createdAt llega en milisegundos desde la época; también se aceptan segundos.
    if isinstance(valor, (int, float)) and not isinstance(valor, bool) and valor > 0:
        try:
            return datetime.fromtimestamp(valor / 1000 if valor > 1e11 else valor, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(valor, str):
        return None
    try:
        f = datetime.fromisoformat(valor.replace("Z", "+00:00"))
        return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _leer_archivo_json(ruta):
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def _leer_registro_cloudroom():
    ruta = os.path.expanduser("~/.starseed/cloudroom-hilos.json")
    dato = _leer_archivo_json(ruta)
    if isinstance(dato, list):
        return dato
    if isinstance(dato, dict) and isinstance(dato.get("hilos"), list):
        return dato["hilos"]
    return []


def _leer_progreso_olas():
    ruta = os.path.join(os.getenv("STARSEED_MEMORY_ROOT", ""), "olas", "progreso.json")
    if not ruta.startswith(os.sep):
        return None
    return _leer_archivo_json(ruta)


def _estado_hilo(progreso, hilo_id):
    if not isinstance(progreso, dict):
        return None
    hilos = progreso.get("hilos")
    if not isinstance(hilos, list):
        return None
    for h in hilos:
        if isinstance(h, dict) and h.get("id") == hilo_id:
            return h.get("estado")
    return None


def _construir_libro_hilos(nube, registro, progreso, ahora):
    registro_por_hilo = {}
    for r in registro:
        if isinstance(r, dict) and r.get("hilo"):
            registro_por_hilo[r["hilo"]] = r

    libro = []
    for h in nube:
        hilo_id = h.get("id") or h.get("threadId") or h.get("thread_id")
        if not hilo_id:
            continue
        fila_registro = registro_por_hilo.get(hilo_id)
        creado = _fecha(h.get("createdAt", h.get("created_at", h.get("created"))))
        creado_iso = creado.astimezone(timezone.utc).isoformat() if creado else ""
        harness = h.get("harness", h.get("provider", h.get("agent")))
        modelo = h.get("model", h.get("modelId", h.get("model_id")))
        if isinstance(harness, dict):
            harness = harness.get("name", harness.get("id"))
        if isinstance(modelo, dict):
            modelo = modelo.get("name", modelo.get("id"))
        harness = str(harness or "desconocido")
        modelo = str(modelo or "sin modelo")

        final = fila_registro.get("final") if fila_registro else None
        de_metagenesis = fila_registro is not None
        sin_registro = not de_metagenesis
        tarea = fila_registro.get("tarea", "") if fila_registro else ""
        estado_progreso = _estado_hilo(progreso, hilo_id)

        if final == "olvidada":
            estado = "olvidado"
        elif final in ("traida", "parche"):
            estado = "terminado"
        elif estado_progreso == "completado":
            estado = "terminado"
        elif estado_progreso == "en_curso":
            estado = "vivo"
        else:
            estado = "vivo"

        entrego = final in ("traida", "parche")
        es_local = _es_local(h)
        gasto = 0 if es_local else 1

        libro.append({
            "hilo": hilo_id,
            "tarea": tarea,
            "creado": creado_iso,
            "harness": harness,
            "modelo": modelo,
            "estado": estado,
            "final": final,
            "de_metagenesis": de_metagenesis,
            "entrego": entrego,
            "gasto": gasto,
            "sin_registro": sin_registro,
            "es_local": es_local,
        })

    libro.sort(key=lambda x: x["creado"], reverse=True)
    return libro[:50]


def _es_local(hilo):
    """PURA: ¿el hilo es local (máquina propia, no nube)?"""
    maquina = hilo.get("machine", hilo.get("machineType", hilo.get("machine_type")))
    if isinstance(maquina, dict):
        maquina = maquina.get("type", maquina.get("name"))
    # Local si no es cloud: executionTarget != "cloud" o machine != "cloud"
    return not (hilo.get("cloud") is True or str(maquina or "").lower() == "cloud"
                or str(hilo.get("executionTarget") or "").lower() == "cloud")


def _construir_resumen(nube, libro, total_cupo):
    # Separar hilos de nube y locales
    nube_hilos = [f for f in libro if not f.get("es_local", False)]
    local_hilos = [f for f in libro if f.get("es_local", False)]

    usados_nube = len(nube_hilos)
    usados_local = len(local_hilos)
    usados = usados_nube  # Solo los de nube consumen cupo
    quedan = max(0, (total_cupo or CUPO_GRATIS) - usados_nube)

    entregados = sum(1 for f in libro if f.get("entrego"))
    olvidados = sum(1 for f in libro if f.get("estado") == "olvidado")
    sin_registro = sum(1 for f in libro if f.get("sin_registro"))

    por_harness = {}
    por_modelo = {}
    por_harness_nube = {}
    por_modelo_nube = {}
    por_harness_local = {}
    por_modelo_local = {}
    for f in libro:
        h = f.get("harness", "desconocido")
        m = f.get("modelo", "sin modelo")
        por_harness[h] = por_harness.get(h, 0) + 1
        por_modelo[m] = por_modelo.get(m, 0) + 1
        if f.get("es_local", False):
            por_harness_local[h] = por_harness_local.get(h, 0) + 1
            por_modelo_local[m] = por_modelo_local.get(m, 0) + 1
        else:
            por_harness_nube[h] = por_harness_nube.get(h, 0) + 1
            por_modelo_nube[m] = por_modelo_nube.get(m, 0) + 1

    return {
        "usados": usados,
        "quedan": quedan,
        "entregados": entregados,
        "olvidados": olvidados,
        "sin_registro": sin_registro,
        "usados_nube": usados_nube,
        "usados_local": usados_local,
        "por_harness": por_harness,
        "por_modelo": por_modelo,
        "por_harness_nube": por_harness_nube,
        "por_modelo_nube": por_modelo_nube,
        "por_harness_local": por_harness_local,
        "por_modelo_local": por_modelo_local,
    }


def interpretar(estado, cuenta_hilos, lista_hilos, ahora, registro=None, progreso=None,
                usage=None, por_hilos=None, en_curso=None, ritmo_creditos=None):
    """PURA: salidas JSON simuladas → medidor; el ciclo es una ventana de 30 días."""
    estado = _datos(estado)
    estado = estado if isinstance(estado, dict) else {}
    cuenta_hilos = _datos(cuenta_hilos)
    cuenta_hilos = cuenta_hilos if isinstance(cuenta_hilos, dict) else {}
    lista_hilos = _datos(lista_hilos)
    hilos = lista_hilos if isinstance(lista_hilos, list) else lista_hilos.get("threads", []) if isinstance(lista_hilos, dict) else []
    hilos = [h for h in hilos if isinstance(h, dict)] if isinstance(hilos, list) else []
    ciclo = ahora.astimezone(timezone.utc) - timedelta(days=30)

    def _en_ciclo(h):
        creado = _fecha(h.get("createdAt", h.get("created_at", h.get("created"))))
        if creado is None:
            creado = _fecha(h.get("startedAt", h.get("started_at")))
        return creado is not None and creado >= ciclo

    nube = [h for h in hilos if _en_nube(h) and _en_ciclo(h)]
    local = [h for h in hilos if not _en_nube(h) and _en_ciclo(h)]
    todos_en_ciclo = nube + local  # Para el libro de hilos (ambos tipos)
    uso = estado.get("planUsage") or estado.get("plan_usage") or {}
    uso = uso if isinstance(uso, dict) else {}
    plan_obj = estado.get("plan")
    plan = plan_obj.get("name", plan_obj.get("label")) if isinstance(plan_obj, dict) else plan_obj
    gratis = not plan or str(plan).strip().lower() in ("free", "gratis")
    usado = _numero(uso, ("agentsUsed", "agents_used", "cloudAgentsUsed", "cloud_agents_used", "used"))
    total = _numero(uso, ("agentsTotal", "agents_total", "cloudAgentsTotal", "cloud_agents_total", "total", "limit"))
    if usado is None:
        usado = len(nube)
    if total is None and gratis and estado:
        total = CUPO_GRATIS
    if not estado:
        total = None
    ventanas = []

    # Créditos reales (usage) - ventana creditos_cloud
    creditos_dict = None
    usage_ok = False
    usage_intentado = usage is not None
    # (CLR1214A) `room-cli usage --json` real trae `credits`/`credits_limit` (no `used`/`total`): la puerta de antes
    # lo rechazaba y el medidor decía «estimado por hilos (usage no contestó)» con 151 de 1000 créditos a la vista.
    if usage and isinstance(usage, dict):
        try:
            leidos = CC.leer_creditos(usage, por_hilos or {}, registro or [], ahora)
            if leidos.get("ok"):
                creditos_dict = leidos
                usage_ok = True
        except Exception:
            creditos_dict = None

    if creditos_dict:
        usado_c = creditos_dict.get("usado", 0)
        total_c = creditos_dict.get("total", 1000)
        reset_c = creditos_dict.get("reset")
        pct = round(min(100, usado_c / total_c * 100), 1) if total_c else 0
        ventanas.append({
            "id": "creditos_cloud",
            "etiqueta": "Créditos Cloudroom: %g/%g" % (usado_c, total_c),
            "usado_pct": pct,
            "usado": usado_c,
            "total": total_c,
            "reinicia": reset_c,
        })

    # Ventana cloudroom_30d (hilos con sandbox en 30 días - estimado)
    if total and usado is not None:
        etiqueta_30d = "Hilos con sandbox en 30 días (estimado): %g/%g" % (usado, total)
        if usage_intentado and not usage_ok:
            etiqueta_30d = "Hilos con sandbox en 30 días (estimado, usage no contestó): %g/%g" % (usado, total)
        ventanas.append({"id": "cloudroom_30d", "etiqueta": etiqueta_30d,
                         "usado_pct": round(min(100, usado / total * 100), 1), "reinicia": None,
                         "usado": usado, "total": total})

    ventanas.append({"id": "local", "etiqueta": "Agentes locales: sin límite", "usado_pct": 0, "reinicia": None})

    # Determinar fuente al final
    if usage_ok:
        fuente = "API Cloudroom"
    elif usage_intentado and not usage_ok:
        fuente = "estimado por hilos (usage no contestó)"
    elif total is not None and usado is not None and gratis and estado and not uso:
        fuente = "cupo publicado en cloudroom.dev/pricing, sin dato de la API"
    elif not estado:
        fuente = "sin lectura"
    else:
        fuente = "API Cloudroom"

    plan_texto = str(plan or ("gratis" if estado else "sin lectura"))
    total_hilos = _numero(cuenta_hilos, ("count", "total", "threads"))
    agentes = []
    vistos = set()
    # (CRM1024H) Los agentes y sus modelos disponibles en la nube salen de `cloud status` → harnesses.
    for h in estado.get("harnesses") or []:
        if isinstance(h, dict) and h.get("id"):
            modelos = [m.get("model") for m in (h.get("models") or []) if isinstance(m, dict) and m.get("model")]
            vistos.add((str(h["id"]), str(h.get("model") or "sin modelo")))
            agentes.append({"harness": str(h["id"]), "modelo": str(h.get("model") or "sin modelo"), "modelos": modelos})
    for hilo in nube:
        harness = hilo.get("harness", hilo.get("provider", hilo.get("agent")))
        modelo = hilo.get("model", hilo.get("modelId", hilo.get("model_id")))
        if isinstance(harness, dict):
            harness = harness.get("name", harness.get("id"))
        if isinstance(modelo, dict):
            modelo = modelo.get("name", modelo.get("id"))
        clave = (str(harness or "desconocido"), str(modelo or "sin modelo"))
        if clave not in vistos:
            vistos.add(clave)
            agentes.append({"harness": clave[0], "modelo": clave[1]})
    libro = _construir_libro_hilos(todos_en_ciclo, registro or [], progreso or {}, ahora)
    resumen = _construir_resumen(nube, libro, total)
    extras = {"cuenta": bool(estado.get("account") or estado.get("connected")),
              "agentes": agentes, "agentes_nube_ciclo": len(nube), "agentes_local_ciclo": len(local),
              "hilos_total": total_hilos, "libro_hilos": libro, "resumen": resumen}
    if creditos_dict:
        extras["creditos"] = creditos_dict
    # (CLR1214A) Qué corre AHORA por Cloudroom (código y sueños) y cuánto se puede gastar hoy.
    if en_curso is not None:
        extras["en_curso"] = en_curso
    if ritmo_creditos is not None:
        extras["ritmo_creditos"] = ritmo_creditos
    return {"id": "cloudroom", "proveedor": "cloudroom", "nombre": "Cloudroom", "tipo": "plan",
            "plan": plan_texto, "ventanas": ventanas, "saldo": None,
            "extras": extras,
            "fuente": fuente, "leido": ahora.astimezone().isoformat(), "ok": bool(estado),
            "error": None if estado else "Cloudroom no devolvió el estado del plan"}

def ruta_cli(entorno=None, existe=None, buscar=None):
    """(CRM1024H) La CLI: CLOUDROOM_CLI, ~/.local/bin/room-cli (launchd no la tiene en el PATH) o el PATH."""
    import os
    entorno = os.environ if entorno is None else entorno
    existe = existe or os.path.exists
    buscar = buscar or shutil.which
    for candidata in (entorno.get("CLOUDROOM_CLI"), os.path.expanduser("~/.local/bin/room-cli")):
        if candidata and existe(candidata):
            return candidata
    return buscar("room-cli")

def disponible():
    return ruta_cli() is not None

def _correr(orden):
    try:
        # (1103) 45 s: `room-cli` tarda más de 15 s con la Mac cargada y el medidor salía vacío.
        r = subprocess.run(orden, capture_output=True, text=True, timeout=45, check=False)
        return r.stdout if r.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""

def _en_curso_y_ritmo(usage, por_hilos, registro, ahora):
    """(CLR1214A) (en_curso, ritmo_creditos): los hilos abiertos por Cloudroom (código en la nube o en una máquina
    propia, y sueños) y el plan de gasto del día. Nunca lanza: sin dato devuelve (None, None)."""
    en_curso, ritmo = None, None
    try:
        import cloudroom_lanzar as CL
        import cloudroom_suenos as CS
        import medio_cloudroom as MCR

        en_curso = [{"tipo": "codigo", "tarea": str(x.get("tarea")), "hilo": str(x.get("hilo")),
                     "donde": x.get("maquina") if x.get("medio") == CL.MEDIO_LOCAL else "nube"}
                    for x in CL.abiertos(CL.leer_registro())]
        en_curso += [{"tipo": "sueno", "tarea": str(x["tarea"]), "hilo": str(x["hilo"]),
                      "donde": x.get("maquina") or "nube"} for x in CS.abiertos()]
        import cloudroom_creditos_dia as CD

        c = CC.leer_creditos(usage, por_hilos or {}, registro or [], ahora) if isinstance(usage, dict) else None
        ritmo = CD.plan(c, MCR.leer_uso(), ahora.timestamp())
    except Exception:  # noqa: BLE001 — el medidor nunca cae por esto
        pass
    return en_curso, ritmo


def leer_medidor(cfg, ahora):
    if not disponible():
        return interpretar({}, {}, {}, ahora)
    cli = ruta_cli()
    estado_json = _correr([cli, "cloud", "status", "--json"])
    cuenta_json = _correr([cli, "thread", "count", "--json"])
    hilos_json = _correr([cli, "thread", "list", "--json", "--include-archived", "--include-hidden"])
    # CLR1208B: leer créditos reales (usage y usage --threads)
    usage_json = _correr([cli, "usage", "--json"])
    por_hilos_json = _correr([cli, "usage", "--threads", "--json"])
    usage = _objeto(usage_json)
    por_hilos = _objeto(por_hilos_json)
    registro = _leer_registro_cloudroom()
    progreso = _leer_progreso_olas()
    en_curso, ritmo = _en_curso_y_ritmo(usage, por_hilos, registro, ahora)
    return interpretar(estado_json, cuenta_json, hilos_json, ahora, registro=registro, progreso=progreso,
                       usage=usage, por_hilos=por_hilos, en_curso=en_curso, ritmo_creditos=ritmo)
