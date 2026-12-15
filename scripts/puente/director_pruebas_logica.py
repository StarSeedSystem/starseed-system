# -*- coding: utf-8 -*-
"""Director de pruebas: la lógica PURA (PRB1111W · contrato centro-versiones-1105.md §11).

Nada de aquí toca el disco, la red, el reloj ni un shell. `director_pruebas.py` reúne los hechos y actúa.
Petición = un archivo pequeño que escribe Genesis o la orden `pedir`; todo lo que llega se valida con un
conjunto cerrado de acciones y ningún texto de una petición llega jamás a un shell.
"""
import re
from datetime import datetime, timezone

import lanzamientos_logica as LL

ACCIONES = ("compilar", "cancelar", "reintentar", "republicar", "pedir-arreglo", "app-abrir",
            "ronda-iniciar", "ronda-terminar")      # RON1112C: la «ronda de aparatos» (ronda.py)
ACCIONES_RONDA = ("ronda-iniciar", "ronda-terminar")
# BAN1114C: «banco-serie» lanza la serie de llamadas automáticas (banco_llamadas.py; architecture/ronda-automatica-llamadas.md §1.2)
ACCIONES = ACCIONES + ("banco-serie", "banco-cancelar")      # BAN1115O: «banco-cancelar» para la serie en curso
# CB1212: la lista de compilaciones. Solo Maggasukha aprueba o rechaza el grupo que espera (campo «grupo» = su id).
ACCIONES = ACCIONES + ("aprobar-compilacion", "rechazar-compilacion")
ACCIONES_LISTA = ("aprobar-compilacion", "rechazar-compilacion")
TOPE_DIA_DEFECTO = 2             # compilaciones de prueba al día salvo «importante»
RECORDAR_H_DEFECTO = 12          # horas entre una pregunta y su recordatorio
MAX_CAMBIOS = 40
MAX_CAMBIO_LARGO = 160
MAX_HISTORIAL = 30
ESCENARIOS_BANCO = ("ble-video-2min", "corte-ip-vuelve", "tableta-llama", "mudo-camara")       # BAN1115D: fases 2 y 3 (banco_llamadas_logica.ESCENARIOS)       # fase 1: solo c2 y c3 (el resto de escenarios del contrato llega en las fases 2 y 3)
REP_BANCO_MAX = 10
PLATAFORMAS = ("mac", "windows", "linux", "android", "tablet", "telefono")
QUIENES_CONOCIDOS = ("alex", "claude", "hermes", "genesis", "director")
ESPERA_MAX_S = 4 * 3600          # «cuando el commit X esté publicado»: hasta 4 h, como el lanzador de a mano
ESPERA_FETCH_S = 120             # mientras espera, mira origin cada 2 min
GRACIA_MANIFIESTO_S = 360        # tras terminar el run, 6 min antes de publicar los manifiestos nosotros
LANZAMIENTO_MAX_S = 600          # una orden de lanzar sin run visible tras 10 min = no apareció
ARREGLO_REPETIDO_S = 300
NOTA_MAX = 500
MAX_PETICIONES_ESTADO = 12
MAX_ULTIMAS = 8
MAX_PASADA = 20                  # peticiones que se atienden como mucho en una pasada
CADA_S = 60
TERMINALES = ("publicada", "fallo", "cancelada", "publicada-a-medias")
VIVAS = ("en-cola", "compilando", "publicando", "reintentando-parcial")

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{2,39}$")
_QUIEN = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,39}$")
_SHA = re.compile(r"^[0-9a-f]{40}$")
_CID = re.compile(r"^c\d{1,3}$")
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def a_iso(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if epoch is not None else None


def de_iso(texto):
    try:
        return datetime.strptime(str(texto)[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    except (ValueError, TypeError):
        return None


def _entero(v, minimo=1, maximo=10**9):
    if isinstance(v, bool):
        return None
    if isinstance(v, int) and minimo <= v <= maximo:
        return v
    return None


# ── peticiones ──────────────────────────────────────────────────────────────────────────────────────────────────

def validar_peticion(crudo, nombre_archivo=None, ahora=None):
    """PURA. Lo leído de un archivo → (petición normalizada, None) o (None, motivo legible).
    Conjunto cerrado de acciones; commit de 40 hex; enteros de verdad; la nota, solo texto de ≤ 500."""
    if not isinstance(crudo, dict):
        return None, "la petición no es un objeto JSON"
    if crudo.get("formato", 1) != 1:
        return None, "formato %r no soportado (se espera 1)" % (crudo.get("formato"),)
    pid = crudo.get("id")
    if not isinstance(pid, str) or not _ID.match(pid):
        return None, "id no válido (letras minúsculas, cifras y guiones, de 3 a 40)"
    if nombre_archivo is not None and nombre_archivo != pid + ".json":
        return None, "el nombre del archivo no coincide con el id de la petición"
    accion = crudo.get("accion")
    if accion not in ACCIONES:
        return None, "acción no permitida: %s" % (str(accion)[:30] if isinstance(accion, str) else "no es texto")
    quien = crudo.get("quien")
    if not isinstance(quien, str) or not _QUIEN.match(quien.lower()):
        return None, "falta quién la pide (alex, claude, hermes, genesis…)"
    t = crudo.get("t")
    if t is not None and (not isinstance(t, str) or de_iso(t) is None):
        return None, "hora no válida (se espera 2026-11-12T01:10:00Z)"
    p = {"formato": 1, "id": pid, "accion": accion, "quien": quien.lower(), "t": t or a_iso(ahora),
         "sha": None, "numero": None, "prueba": None, "comprobacion": None, "plataforma": None, "nota": None,
         "minutos": None}
    sha = crudo.get("sha")
    if sha is not None:
        if accion != "compilar":
            return None, "«sha» solo vale para compilar"
        if not isinstance(sha, str) or not _SHA.match(sha.lower()):
            return None, "el commit debe ser de 40 caracteres hexadecimales"
        p["sha"] = sha.lower()
    if crudo.get("numero") is not None:
        n = _entero(crudo["numero"], 1, 999999)
        if n is None or accion not in ("cancelar", "reintentar", "republicar"):
            return None, "«numero» no válido (entero de 1 a 999999 y solo para cancelar, reintentar o republicar)"
        p["numero"] = n
    if accion == "pedir-arreglo":
        pr = _entero(crudo.get("prueba"), 1, 99999)
        if pr is None:
            return None, "pedir arreglo necesita la prueba (entero)"
        p["prueba"] = pr
        cid, plat = crudo.get("comprobacion"), crudo.get("plataforma")
        if cid is not None and (not isinstance(cid, str) or not _CID.match(cid)):
            return None, "comprobación no válida (c1, c2…)"
        if plat is not None and plat not in PLATAFORMAS:
            return None, "plataforma no válida (%s)" % ", ".join(PLATAFORMAS)
        if cid is None and plat is None:
            return None, "pedir arreglo necesita una comprobación o una plataforma"
        p["comprobacion"], p["plataforma"] = cid, plat
    elif any(crudo.get(k) is not None for k in ("prueba", "comprobacion", "plataforma")):
        return None, "«prueba», «comprobacion» y «plataforma» solo valen para pedir arreglo"
    # RON1112C: `minutos` (1 a 90) solo vale para iniciar una ronda; el motivo de la ronda viaja en `nota` (≤ 200).
    if crudo.get("minutos") is not None:
        mi = _entero(crudo["minutos"], 1, 90)
        if mi is None or accion != "ronda-iniciar":
            return None, "«minutos» no válido (entero de 1 a 90 y solo para iniciar una ronda)"
        p["minutos"] = mi
    if accion == "ronda-iniciar":
        mot = " ".join(str(crudo.get("nota") or "").split()) if isinstance(crudo.get("nota"), (str, type(None))) else ""
        if not mot:
            return None, "la ronda necesita un motivo (en «nota»: qué se va a probar)"
        if len(mot) > 200:
            return None, "el motivo de la ronda pasa de 200 caracteres (tiene %d)" % len(mot)
    # BAN1114C: `esc` (escenario) y `rep` (repeticiones, 1 a 10) solo valen para «banco-serie», y ahí son obligatorios
    if accion == "banco-serie":
        if crudo.get("esc") not in ESCENARIOS_BANCO:
            return None, "«esc» no válido (%s)" % ", ".join(ESCENARIOS_BANCO)
        rp = _entero(crudo.get("rep"), 1, REP_BANCO_MAX)
        if rp is None:
            return None, "«rep» no válido (entero de 1 a %d)" % REP_BANCO_MAX
        p["esc"], p["rep"] = crudo["esc"], rp
    elif crudo.get("esc") is not None or crudo.get("rep") is not None:
        return None, "«esc» y «rep» solo valen para banco-serie"
    # CB1212: campos opcionales de la lista de compilaciones (las peticiones viejas no los traen y valen igual)
    if crudo.get("origen") is not None:
        if accion != "compilar" or not isinstance(crudo["origen"], str):
            return None, "«origen» es un texto y solo vale para compilar"
        p["origen"] = _CONTROL.sub(" ", crudo["origen"]).strip()[:60] or None
    if crudo.get("cambios") is not None:
        cam = crudo["cambios"]
        if accion != "compilar" or not isinstance(cam, list) or not all(isinstance(x, str) for x in cam) or len(cam) > MAX_CAMBIOS:
            return None, "«cambios» es una lista de textos (hasta %d) y solo vale para compilar" % MAX_CAMBIOS
        p["cambios"] = _limpiar_cambios(cam)
    if crudo.get("importante") is not None:
        if accion != "compilar" or not isinstance(crudo["importante"], bool):
            return None, "«importante» es verdadero o falso y solo vale para compilar"
        p["importante"] = crudo["importante"]
    if crudo.get("aprobada_por_dueno") is not None:
        if accion != "compilar" and accion not in ACCIONES_LISTA:
            return None, "«aprobada_por_dueno» solo vale para compilar y para aprobar o rechazar la lista"
        if not isinstance(crudo["aprobada_por_dueno"], bool):
            return None, "«aprobada_por_dueno» debe ser verdadero o falso"
        p["aprobada_por_dueno"] = crudo["aprobada_por_dueno"]
    if accion in ACCIONES_LISTA and p.get("aprobada_por_dueno") is not True:
        return None, "solo Maggasukha aprueba o rechaza una compilación (falta «aprobada_por_dueno»)"
    if crudo.get("grupo") is not None:
        if accion not in ACCIONES_LISTA or not isinstance(crudo["grupo"], str) or not _ID.match(crudo["grupo"]):
            return None, "«grupo» no válido (id del grupo; solo vale para aprobar o rechazar la lista)"
        p["grupo"] = crudo["grupo"]
    nota = crudo.get("nota")
    if nota is not None:
        if not isinstance(nota, str):
            return None, "la nota debe ser texto"
        if len(nota) > NOTA_MAX:
            return None, "la nota pasa de %d caracteres (tiene %d)" % (NOTA_MAX, len(nota))
        p["nota"] = _CONTROL.sub(" ", nota).strip() or None
    forzar = crudo.get("forzar")
    if forzar is not None:
        if accion != "compilar":
            return None, "«forzar» solo vale para compilar"
        if not isinstance(forzar, bool):
            return None, "«forzar» debe ser booleano"
        p["forzar"] = forzar
    return p, None


# ── estado ──────────────────────────────────────────────────────────────────────────────────────────────────────

def estado_vacio():
    return {"formato": 1, "t": None, "cada_s": CADA_S, "pasada": 0, "pausado": False, "pausa_motivo": None,
            "en_curso": None, "esperando": None, "ultimas": [], "peticiones": [], "avisos": [],
            # CB1212: la lista de compilaciones (grupo abierto, lo lanzado hoy y lo que lee la interfaz)
            "grupo_compilaciones": None, "compilaciones_lanzadas": [], "ultimo_grupo": None,
            "lista_compilaciones": vista_lista(None, [], 0, TOPE_DIA_DEFECTO)}


def normalizar_estado(d):
    """PURA. Lo leído del disco → estado válido; lo que no encaja se descarta (nunca rompe)."""
    e = estado_vacio()
    if not isinstance(d, dict):
        return e
    for k in ("t", "pausa_motivo"):
        if isinstance(d.get(k), str):
            e[k] = d[k][:200]
    if isinstance(d.get("pasada"), int) and not isinstance(d.get("pasada"), bool):
        e["pasada"] = d["pasada"]
    ec = d.get("en_curso")
    if isinstance(ec, dict) and (_entero(ec.get("numero")) or ec.get("lanzando")):
        e["en_curso"] = ec
    es = d.get("esperando")
    if isinstance(es, dict) and isinstance(es.get("peticion_id"), str):
        e["esperando"] = es
    for k, tope in (("ultimas", MAX_ULTIMAS), ("peticiones", MAX_PETICIONES_ESTADO)):
        if isinstance(d.get(k), list):
            e[k] = [x for x in d[k] if isinstance(x, dict)][:tope]
    if isinstance(d.get("avisos"), list):
        e["avisos"] = [str(x)[:200] for x in d["avisos"]][:6]
    g = d.get("grupo_compilaciones")
    if isinstance(g, dict) and isinstance(g.get("id"), str) and g.get("estado") in ("esperando-aprobacion", "aprobada"):
        e["grupo_compilaciones"] = g
    if isinstance(d.get("compilaciones_lanzadas"), list):
        e["compilaciones_lanzadas"] = [x for x in d["compilaciones_lanzadas"] if isinstance(x, str) and de_iso(x) is not None][-MAX_HISTORIAL:]
    if isinstance(d.get("ultimo_grupo"), dict):
        e["ultimo_grupo"] = d["ultimo_grupo"]
    if isinstance(d.get("lista_compilaciones"), dict):
        e["lista_compilaciones"] = d["lista_compilaciones"]
    return e


def anotar_peticion(estado, pet, resultado_estado, texto, ahora):
    """PURA. Pone (o actualiza) la petición en el estado, la más reciente primero."""
    fila = {"id": pet["id"], "accion": pet["accion"], "quien": pet["quien"], "t": pet["t"],
            "estado": resultado_estado, "resultado": texto[:300], "t_fin": a_iso(ahora) if resultado_estado != "pendiente" else None}
    resto = [x for x in estado["peticiones"] if x.get("id") != pet["id"]]
    estado["peticiones"] = ([fila] + resto)[:MAX_PETICIONES_ESTADO]
    return fila


def vivo(en_curso):
    return bool(en_curso) and (bool(en_curso.get("lanzando")) or en_curso.get("estado") in VIVAS)


# ── versiones y runs ────────────────────────────────────────────────────────────────────────────────────────────

def version_de_prueba(base, numero):
    """'0.5.0' + 39 → '0.5.1-prueba.39' (oficial + 1 parche, como el workflow)."""
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)", str(base or ""))
    if not m:
        return None
    return "%s.%s.%d-prueba.%d" % (m.group(1), m.group(2), int(m.group(3)) + 1, numero)


def version_siguiente(base, numero, ultima_publicada=None):
    """(DIR1214 noche) La versión que de verdad pone el workflow: `canal-pruebas.mjs plan` numera la prueba como la
    ÚLTIMA PUBLICADA + 1 y solo usa el número de ejecución si no hay ninguna publicada. El director ponía siempre el
    número de ejecución: el 15-12 el run 89 publicó «0.6.1-prueba.87» y el director lo dio por fallido («no sirve
    0.6.1-prueba.89»). `ultima_publicada` es la versión de latest-prueba.json cuando se lanzó el run."""
    m = re.search(r"-prueba\.(\d+)$", str(ultima_publicada or ""))
    return version_de_prueba(base, int(m.group(1)) + 1 if m else numero)


def es_run_de_pruebas(jobs):
    """El run es del canal de pruebas si tiene el job «canal de pruebas · versión y prerelease» sin omitir."""
    for j in jobs or []:
        n = (j.get("name") or "").lower()
        if "canal de pruebas" in n and "versi" in n and (j.get("conclusion") or "") != "skipped":
            return True
    return False


def plataformas_de_jobs(jobs):
    """Jobs de `gh run view` → [{id, estado, detalle}] de macos/windows/linux/android."""
    fuera = {}
    for p in LL.pasos_de_jobs(jobs):
        medio = p["medio"]
        if medio not in ("macos", "windows", "linux", "android"):
            continue
        estado = {"en-curso": "compilando", "en-cola": "en-cola", "ok": "compilada", "omitido": "omitida",
                  "cancelado": "cancelada", "fallo": "fallo"}[p["estado"]]
        fuera[medio] = {"id": medio, "estado": estado, "detalle": p["job"] if estado == "fallo" else None}
    return [fuera[k] for k in ("macos", "windows", "linux", "android") if k in fuera]


def _publicando(jobs):
    for j in jobs or []:
        n = (j.get("name") or "").lower()
        if "canal de pruebas" in n and "limpieza" in n and j.get("status") == "in_progress":
            return True
    return False


def evaluar_run(run, jobs, manifiestos, version, ahora, publicado_por_director):
    """PURA. Estado de un run → {estado, plataformas, fallo, hacer, parcial} con hacer = None | 'publicar-manifiestos' | 'reintentar-parcial'.
    `manifiestos` = {'escritorio': versión|None, 'android': versión|None}.
    (MAN1130P) Detecta publicación parcial: run success pero faltan plataformas pedidas (p.ej. macOS cancelado por falta de runner).
    """
    plataformas = plataformas_de_jobs(jobs)
    fallidos = [p for p in plataformas if p["estado"] == "fallo"]
    fallo = {"job": fallidos[0]["detalle"], "paso": None} if fallidos else None
    status, concl = run.get("status"), run.get("conclusion") or ""
    if status != "completed":
        if status == "queued" or all(p["estado"] == "en-cola" for p in plataformas):
            est = "en-cola"
        else:
            est = "publicando" if _publicando(jobs) else "compilando"
        if fallo and est != "publicando":
            pass  # un job ya rojo con otros corriendo: sigue compilando; se dirá al terminar
        return {"estado": est, "plataformas": plataformas, "fallo": fallo, "hacer": None, "parcial": None}
    if concl == "cancelled":
        return {"estado": "cancelada", "plataformas": plataformas, "fallo": None, "hacer": None, "parcial": None}
    ok_esc = manifiestos.get("escritorio") == version
    ok_and = manifiestos.get("android") == version
    algun_escritorio = any(p["estado"] in ("compilada", "publicada") for p in plataformas if p["id"] != "android")
    terminado_t = de_iso(run.get("updatedAt"))

    # (MAN1130P) Detectar plataformas que se pidieron pero NO corrieron (canceladas por "no runner assigned")
    # vs las que fallaron de verdad. Buscar en jobs crudos.
    plataformas_pedidas = {"macos", "windows", "linux", "android"}
    plataformas_que_corrieron = set()
    plataformas_canceladas_sin_runner = set()
    for j in jobs or []:
        if not isinstance(j, dict):
            continue
        nombre = (j.get("name") or "").lower()
        conclusion = j.get("conclusion")
        if "os · macos" in nombre or "os · ubuntu" in nombre or "os · windows" in nombre:
            if "os · macos" in nombre:
                plataformas_que_corrieron.add("macos")
            elif "os · ubuntu" in nombre:
                plataformas_que_corrieron.add("linux")
            elif "os · windows" in nombre:
                plataformas_que_corrieron.add("windows")
        elif "android" in nombre and "os ·" in nombre:
            plataformas_que_corrieron.add("android")
        # Detectar cancelación por falta de runner (GitHub: "The job was not acquired by Runner...")
        if conclusion == "cancelled" and ("os · macos" in nombre or "os · ubuntu" in nombre or "os · windows" in nombre):
            if "os · macos" in nombre:
                plataformas_canceladas_sin_runner.add("macos")
            elif "os · ubuntu" in nombre:
                plataformas_canceladas_sin_runner.add("linux")
            elif "os · windows" in nombre:
                plataformas_canceladas_sin_runner.add("windows")

    faltantes_pedidas = plataformas_pedidas - plataformas_que_corrieron
    # Solo considerar "parcial" si al menos una plataforma corrió bien y las que faltan fueron canceladas sin runner
    es_parcial = False
    parcial_info = None
    if faltantes_pedidas and algun_escritorio and concl == "success":
        # Verificar que las faltantes son por "no runner" y no fallos de compilación
        if plataformas_canceladas_sin_runner & faltantes_pedidas:
            es_parcial = True
            faltan_str = ", ".join(sorted(plataformas_canceladas_sin_runner & faltantes_pedidas))
            parcial_info = "falta %s (GitHub no asignó máquina)" % faltan_str

    if not ok_esc and algun_escritorio and not publicado_por_director and terminado_t is not None \
            and ahora - terminado_t >= GRACIA_MANIFIESTO_S:
        return {"estado": "publicando", "plataformas": plataformas, "fallo": fallo, "hacer": "publicar-manifiestos", "parcial": parcial_info}
    if concl == "success" and ok_esc and ok_and:
        for p in plataformas:
            if p["estado"] == "compilada":
                p["estado"] = "publicada"
        if es_parcial:
            return {"estado": "publicada-a-medias", "plataformas": plataformas, "fallo": None, "hacer": None, "parcial": parcial_info}
        return {"estado": "publicada", "plataformas": plataformas, "fallo": None, "hacer": None, "parcial": None}
    if concl == "success" and not (ok_esc and ok_and):
        # terminó bien pero los manifiestos aún no son de esta versión: si no hay nada más que hacer, es un fallo
        if (not algun_escritorio or publicado_por_director) and (terminado_t is None or ahora - terminado_t >= GRACIA_MANIFIESTO_S):
            faltan = [n for n, ok in (("latest-prueba.json", ok_esc), ("latest-prueba-android.json", ok_and)) if not ok]
            return {"estado": "fallo", "plataformas": plataformas,
                    "fallo": {"job": None, "paso": "el run terminó bien pero %s no sirve %s" % (" y ".join(faltan), version)}, "hacer": None, "parcial": parcial_info}
        return {"estado": "publicando", "plataformas": plataformas, "fallo": None, "hacer": None, "parcial": parcial_info}
    if concl == "success" and es_parcial:
        # Run success pero publicación parcial
        return {"estado": "publicada-a-medias", "plataformas": plataformas, "fallo": None, "hacer": "reintentar-parcial", "parcial": parcial_info}
    return {"estado": "fallo", "plataformas": plataformas,
            "fallo": fallo or {"job": None, "paso": "el run terminó con «%s»" % (concl or "sin resultado")}, "hacer": None, "parcial": parcial_info}


# ── decisiones sobre «compilar» ─────────────────────────────────────────────────────────────────────────────────

def decidir_compilar(estado, pet, hechos, ahora):
    """PURA. hechos = {head: 40hex|None, sha_en_main: bool|None, run_vivo: texto|None,
    ci_tauri_rojo: bool, ci_sin: bool, forzar: bool, ci_tauri_android_rojo: bool, ci_tauri_run_url: str|None}.
    → ('lanzar'|'esperar'|'rechazar', motivo, extra). Una sola prueba compila a la vez; solo se construye la última."""
    if vivo(estado["en_curso"]):
        n = estado["en_curso"].get("numero")
        return "rechazar", "ya está compilando la prueba %s; espera a que acabe y vuelve a pedirla" % (n if n else "anterior"), None
    if hechos.get("run_vivo"):
        return "rechazar", "hay otra compilación de native-build en marcha (%s); espera a que acabe" % hechos["run_vivo"], None
    if pet["sha"] is None:
        if not hechos.get("head"):
            return "rechazar", "no pude leer la cabeza de main en origin; no lanzo nada a ciegas", None
        return "lanzar", "cabeza de main %s" % hechos["head"][:10], {"sha": hechos["head"]}
    if hechos.get("sha_en_main"):
        return "lanzar", "el commit %s ya está en main (cabeza %s)" % (pet["sha"][:10], (hechos.get("head") or "?")[:10]), {"sha": pet["sha"]}
    # NAT1129C: verificar CI de Tauri · cargo check antes de compilar (solo si sha NO está en main)
    if not pet.get("forzar"):
        if hechos.get("ci_tauri_android_rojo"):
            run_url = hechos.get("ci_tauri_run_url") or "https://github.com/StarSeedSystem/starseed-system/actions"
            return "rechazar", "lo nativo no compila para Android en %s: %s" % (pet["sha"][:10], run_url), None
        if hechos.get("ci_tauri_rojo"):
            return "rechazar", "el CI de %s tiene Tauri · cargo check en rojo; usa --forzar para saltar" % pet["sha"][:10], None
        if hechos.get("ci_sin"):
            return "rechazar", "sin CI todavía para %s; usa --forzar para saltar" % pet["sha"][:10], None
    return "esperar", "main aún no contiene %s" % pet["sha"][:10], {"hasta": a_iso(ahora + ESPERA_MAX_S)}


def _ci_tauri_rojo_o_sin(sha, repo="StarSeedSystem/starseed-system"):
    """PURA. Para un given sha, revisa el último run de CI en ci.yml.
    Devuelve (rojo_tauri, sin_ci): 
      - rojo_tauri: True si algún job 'Tauri · cargo check' tiene conclusion='failure'
      - sin_ci: True si no hay runs de CI para ese sha"""
    import subprocess, json
    try:
        r = subprocess.run(
            ["gh", "api", "repos/%s/actions/workflows/ci.yml/runs?head_sha=%s&per_page=5" % (repo, sha)],
            capture_output=True, text=True, timeout=30)
        datos = json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else None
    except Exception:
        return False, True
    if not isinstance(datos, dict):
        return False, True
    runs = datos.get("workflow_runs") or []
    if not runs:
        return False, True
    # Tomar el run más reciente
    run = sorted(runs, key=lambda r: r.get("created_at") or "")[-1]
    run_id = run.get("id")
    if not run_id:
        return False, True
    # Obtener jobs del run
    try:
        r2 = subprocess.run(
            ["gh", "api", "repos/%s/actions/runs/%s/jobs?filter=latest&per_page=50" % (repo, run_id)],
            capture_output=True, text=True, timeout=30)
        jobs_data = json.loads(r2.stdout) if r2.returncode == 0 and r2.stdout.strip() else None
    except Exception:
        return False, False
    if not isinstance(jobs_data, dict):
        return False, False
    jobs = jobs_data.get("jobs") or []
    # Buscar si algún job 'Tauri · cargo check' falló
    tauri_rojo = False
    for j in jobs:
        if not isinstance(j, dict):
            continue
        nombre = j.get("name") or ""
        conclusion = j.get("conclusion")
        if conclusion == "failure" and "Tauri · cargo check" in nombre:
            tauri_rojo = True
            break
    # Si hay run_id, hay CI; si no, no hay CI (sin_ci)
    sin_ci = run_id is None
    return tauri_rojo, sin_ci


def espera_vencida(esperando, ahora):
    h = de_iso((esperando or {}).get("hasta"))
    return h is not None and ahora >= h


def cierre_en_ultimas(estado, en_curso, aviso, ahora):
    fila = {"numero": en_curso.get("numero"), "version": en_curso.get("version"), "run_id": en_curso.get("run_id"),
            "estado": en_curso.get("estado"), "fin": a_iso(ahora), "sha": en_curso.get("sha"), "aviso": aviso}
    resto = [x for x in estado["ultimas"] if x.get("numero") != fila["numero"]]
    estado["ultimas"] = ([fila] + resto)[:MAX_ULTIMAS]


# ── textos para el chat (neutros, sin rutas, sin «Mando») ───────────────────────────────────────────────────────

def texto_aviso(en_curso):
    v = en_curso.get("version") or "la prueba"
    url = en_curso.get("url")
    if en_curso["estado"] == "publicada":
        plat = ", ".join(p["id"] for p in en_curso.get("plataformas", []) if p["estado"] == "publicada") or "todas"
        return ("La versión %s está publicada en el canal de pruebas (%s). Las apps de prueba la encuentran en «Buscar actualización».%s"
                % (v, plat, (" Run: %s" % url) if url else ""))
    if en_curso["estado"] == "publicada-a-medias":
        plat_ok = ", ".join(p["id"] for p in en_curso.get("plataformas", []) if p["estado"] == "publicada") or "ninguna"
        parcial = en_curso.get("parcial") or "plataforma desconocida"
        return ("La versión %s se publicó A MEDIAS en el canal de pruebas (%s). %s. La dirección reintentará la pierna faltante una vez.%s"
                % (v, plat_ok, parcial, (" Run: %s" % url) if url else ""))
    if en_curso["estado"] == "cancelada":
        return "La compilación de %s se canceló.%s" % (v, (" Run: %s" % url) if url else "")
    f = en_curso.get("fallo") or {}
    donde = ("el trabajo «%s»" % f["job"]) if f.get("job") else (f.get("paso") or "un paso sin identificar")
    man = en_curso.get("manifiestos") or {}
    return ("La compilación de %s falló en %s. Manifiestos servidos: escritorio %s, Android %s.%s La dirección lo revisa en su siguiente pasada."
            % (v, donde, man.get("escritorio") or "—", man.get("android") or "—", (" Run: %s" % url) if url else ""))


def texto_arreglo(p, version, comprobacion, resumen_banco):
    partes = ["Petición de arreglo de %s para la versión %s." % (p["quien"], version or "prueba.%d" % p["prueba"])]
    if comprobacion:
        partes.append("Comprobación %s: %s" % (comprobacion["id"], comprobacion["texto"]))
        if comprobacion.get("estado") != "pendiente":
            partes.append("Estado marcado: %s%s" % (comprobacion["estado"], (" · " + comprobacion["nota"]) if comprobacion.get("nota") else ""))
    if p.get("plataforma"):
        partes.append("Plataforma: %s" % p["plataforma"])
    if p.get("nota"):
        partes.append("Nota: %s" % p["nota"])
    partes.append("Evidencia de los aparatos:\n%s" % resumen_banco)
    partes.append("Responde en este chat con el arreglo propuesto; no se lanza ninguna compilación sola.")
    return "\n".join(partes)


# ── CB1212 · la lista de compilaciones: nada de prueba sale de las apps sin el sí de Maggasukha ────────────────────
# Todo PURO. `director_pruebas.py` guarda el grupo en su estado y pone el reloj, el aviso y el disco.

def _limpiar_cambios(cambios):
    """Textos de una sola línea, sin vacíos ni repetidos, cada uno de ≤ 160."""
    fuera = []
    for c in cambios or []:
        t = " ".join(_CONTROL.sub(" ", str(c)).split())
        if len(t) > MAX_CAMBIO_LARGO:
            t = t[:MAX_CAMBIO_LARGO - 1].rstrip() + "…"
        if t and t not in fuera:
            fuera.append(t)
    return fuera


def config_pruebas(crudo):
    """Lo leído de config/lanzamientos.json → {tope_dia, recordar_h} con valores seguros si falta o es raro."""
    bloque = crudo.get("pruebas") if isinstance(crudo, dict) else None
    bloque = bloque if isinstance(bloque, dict) else {}
    tope = _entero(bloque.get("tope_dia"), 1, 50)
    horas = bloque.get("recordar_h")
    ok_h = isinstance(horas, (int, float)) and not isinstance(horas, bool) and 0 < horas <= 24 * 14
    return {"tope_dia": tope or TOPE_DIA_DEFECTO, "recordar_h": float(horas) if ok_h else float(RECORDAR_H_DEFECTO)}


def sumar_al_grupo(grupo, peticion, ahora):
    """PURA. Suma una petición `compilar` sin aprobar al grupo abierto (o abre uno). Devuelve un grupo NUEVO.
    Si el grupo ya está aprobado «para mañana», la suma entra en él: esa compilación sale de la cabeza de main igualmente.
    Acumula los cambios sin repetir (máx. 40), cuenta peticiones, guarda el commit más reciente pedido e `importante` (OR)."""
    g = dict(grupo) if isinstance(grupo, dict) and grupo.get("estado") in ("esperando-aprobacion", "aprobada") else {
        "id": "grupo-%d" % int(ahora), "estado": "esperando-aprobacion", "n_peticiones": 0, "cambios": [], "commit": None,
        "abierto_en": a_iso(ahora), "preguntado_en": None, "preguntado_importante": False, "importante": False, "origenes": []}
    cambios = list(peticion.get("cambios") or [])
    if not cambios and peticion.get("nota"):
        cambios = [peticion["nota"]]
    g["cambios"] = _limpiar_cambios(list(g.get("cambios") or []) + cambios)[:MAX_CAMBIOS]
    g["n_peticiones"] = int(g.get("n_peticiones") or 0) + 1
    if peticion.get("sha"):
        g["commit"] = peticion["sha"]
    g["importante"] = bool(g.get("importante")) or bool(peticion.get("importante"))
    origen = peticion.get("origen") or peticion.get("quien")
    origenes = list(g.get("origenes") or [])
    if origen and origen not in origenes:
        origenes.append(origen)
    g["origenes"] = origenes[-8:]
    return g


def toca_preguntar(grupo, ahora, recordar_h=RECORDAR_H_DEFECTO):
    """PURA. ¿Toca preguntar a Maggasukha? Al abrir el grupo; luego como mucho cada `recordar_h` horas;
    y si el grupo pasa a importante, una vez más en el acto."""
    if not isinstance(grupo, dict) or grupo.get("estado") != "esperando-aprobacion":
        return False
    previa = de_iso(grupo.get("preguntado_en"))
    if previa is None:
        return True
    if grupo.get("importante") and not grupo.get("preguntado_importante"):
        return True
    return ahora - previa >= recordar_h * 3600


def marcar_preguntado(grupo, ahora):
    """PURA. Anota que se acaba de preguntar (y si se preguntó ya como importante)."""
    g = dict(grupo)
    g["preguntado_en"] = a_iso(ahora)
    g["preguntado_importante"] = bool(g.get("importante"))
    return g


def decidir_grupo(grupo, decision, ahora):
    """PURA. decision ∈ aprobar|rechazar → grupo NUEVO con estado «aprobada» o «rechazada» (y `decidido_en`).
    Aprobar un grupo ya aprobado lo deja igual; rechazar uno aprobado «para mañana» lo cancela."""
    if decision not in ("aprobar", "rechazar"):
        raise ValueError("decisión no válida: %r" % (decision,))
    if not isinstance(grupo, dict):
        raise ValueError("no hay grupo")
    g = dict(grupo)
    if decision == "aprobar":
        if g.get("estado") != "aprobada":
            g["estado"], g["decidido_en"] = "aprobada", a_iso(ahora)
    else:
        g["estado"], g["decidido_en"] = "rechazada", a_iso(ahora)
    return g


def lanzadas_hoy(historial, ahora):
    """PURA. Cuántas compilaciones de prueba salieron hoy (día UTC de `ahora`)."""
    dia = a_iso(ahora)[:10]
    return sum(1 for x in historial or [] if isinstance(x, str) and x[:10] == dia)


def cabe_hoy(historial, ahora, tope_dia=TOPE_DIA_DEFECTO, importante=False):
    """PURA. ¿Cabe otra compilación de prueba hoy? `importante` se salta el tope."""
    if importante:
        return True
    return lanzadas_hoy(historial, ahora) < tope_dia


def anotar_lanzada(historial, ahora):
    """PURA. Historial con la compilación de ahora (sin pasar de 30 anotaciones)."""
    return (list(historial or []) + [a_iso(ahora)])[-MAX_HISTORIAL:]


def vista_lista(grupo, historial, ahora, tope_dia, ultimo=None):
    """PURA. Lo que lee la interfaz (`lista_compilaciones` en pruebas-director-estado.json)."""
    hoy = {"lanzadas": lanzadas_hoy(historial, ahora), "tope": tope_dia}
    if not isinstance(grupo, dict):
        return {"id": None, "estado": "sin-grupo", "n_peticiones": 0, "cambios": [], "commit": None, "abierto_en": None,
                "preguntado_en": None, "importante": False, "hoy": hoy, "para_manana": False, "origenes": [], "ultimo": ultimo}
    return {"id": grupo.get("id"), "estado": grupo.get("estado"), "n_peticiones": int(grupo.get("n_peticiones") or 0),
            "cambios": list(grupo.get("cambios") or []), "commit": grupo.get("commit"), "abierto_en": grupo.get("abierto_en"),
            "preguntado_en": grupo.get("preguntado_en"), "importante": bool(grupo.get("importante")), "hoy": hoy,
            "para_manana": bool(grupo.get("para_manana")), "origenes": list(grupo.get("origenes") or []), "ultimo": ultimo}


def texto_pregunta(grupo):
    """PURA. El aviso al canal Principal: en llano, con el cómo aprobar."""
    cambios = list(grupo.get("cambios") or [])
    n = len(cambios) or int(grupo.get("n_peticiones") or 1)
    cuales = "; ".join(cambios[:5]) + (" y %d más" % (len(cambios) - 5) if len(cambios) > 5 else "") if cambios else "sin detalle"
    return ("Hay %d %s que solo %s a las apps con una compilación de prueba: %s. ¿Apruebas compilarla? "
            "Puedes aprobarla en MetaGenesis › Publicación o respondiendo aquí."
            % (n, "cambio" if n == 1 else "cambios", "llega" if n == 1 else "llegan", cuales))


def cierre_de_grupo(grupo, resultado, ahora):
    """PURA. Lo que queda anotado de un grupo cerrado («aprobada», «rechazada» o «cubierta»)."""
    return {"id": grupo.get("id"), "resultado": resultado, "t": a_iso(ahora), "n_peticiones": int(grupo.get("n_peticiones") or 0),
            "cambios": list(grupo.get("cambios") or [])[:12]}


def nota_de_grupo(grupo):
    """PURA. Nota humana (≤ 500) para la compilación aprobada: los cambios del grupo, uno por línea."""
    return "\n".join(grupo.get("cambios") or [])[:NOTA_MAX] or None
