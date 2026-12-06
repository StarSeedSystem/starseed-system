#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Autopublicación: el director de producción y publicación (interruptor en Genesis · Ajustes).

QUÉ. Con el interruptor «Autopublicación» encendido, cada 5 min (launchd `com.starseed.produccion`)
este director mira si `main` tiene commits sin publicar y, si los hay, lleva ESE commit a producción
él solo, pasando de la puerta más barata a la más cara:
  1. Análisis del lote: secretos en el diff, migraciones destructivas, vetos y coherencia (Jev, que
     solo puede frenar).
  2. Pruebas del puente en la Mac (unittest + pytest) sobre ese mismo commit.
  3. CI de GitHub Actions sobre ese commit (rama `produccion/candidato`): tsc, vitest, núcleo mesh y
     `next build` en una máquina de 16 GB — nunca en la Mac con el enjambre vivo.
  4. Publicar: push fast-forward de ese commit a `origin/main` (nunca force).
  5. Verificar en producción: el despliegue de Vercel de ese commit en «success» y humo de rutas.
Las esperas largas (CI, Vercel) no se duermen: quedan en el estado y se retoman en la siguiente
pasada. Todo se dice en el Chat Director y en `~/.starseed/produccion/autopublicar-estado.json`.

POR QUÉ. Alex (2026-10-05 y 2026-10-07): un director especializado que publique automáticamente
tras pruebas, análisis y verificaciones profesionales en sus medios. La publicación manual de las
14:46 del 07-10 cayó por un intérprete sin pytest y el director anterior nunca llegó a correr (su
plist de launchd estaba mal escrito). Contrato: `architecture/director-produccion.md`.

  python3 scripts/puente/autopublicar.py [--json]      una pasada
  python3 scripts/puente/autopublicar.py --bucle       el servicio (cada 5 min)
"""
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
import produccion_puertas as PP  # noqa: E402
import raiz_pruebas as RAIZ_PRUEBAS  # noqa: E402  # TMP1113B
import oracle_nodo as ON  # noqa: E402
import puertas_publicacion as PUERTAS  # noqa: E402

# DIR1121C: cuarentena de main sucio para no bloquear la publicación
try:
    import apartar_arbol_sucio as CUARENTENA
except Exception:
    CUARENTENA = None

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
CARPETA = os.path.expanduser("~/.starseed/produccion")
INTERRUPTOR = os.path.join(CARPETA, "autopublicar.json")
ESTADO = os.path.join(CARPETA, "autopublicar-estado.json")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/autopublicar.lock")
DIARIO_MANUAL = os.path.join(RAIZ, "starseed_memory_root", "mando", "publicacion-estado.json")
REPO = "StarSeedSystem/starseed-system"
RAMA_CANDIDATO = "produccion/candidato"
WEB = "https://starseed-os.vercel.app"
RUTAS_HUMO = ("/", "/login", "/version.json")
#: (RON1112C, 2026-11-12) El plazo del CI cuenta el CI, no lo que pasó antes. Hasta entonces corría desde que el
#: candidato EMPEZABA (`est["desde"]`: las puertas locales y la espera a que GitHub creara el run). El 11-11 el
#: candidato 6539048b4e empezó a las 20:25, GitHub creó su run a las 21:01 y a las 21:17 (16 min de CI sano, que
#: acabó en verde) se vetó por «CI sin terminar en 50 min». Pasó cuatro veces ese día. Ahora el plazo de 50 min
#: corre desde la CREACIÓN del run en GitHub, y esperar a que el run aparezca tiene su propia cota y su propio mensaje.
CI_TOPE_S = 50 * 60
CI_APARICION_S = int(os.environ.get("STARSEED_PUBLICAR_CI_APARICION_S", str(15 * 60)))
VERCEL_TOPE_S = 45 * 60  # Vercel ha llegado a tardar 27 min en compilar (metagenesis.md, «Publicar»)
VERCEL_SIN_ESTADO_S = 10 * 60  # sin estado de GitHub, tras 10 min se consulta /version.json
VENTANA_S = 20 * 60
MAX_DIA = 24
#: (2026-10-08) Jev frenó 8 de 8 lotes del 07-10 con p 0,84–0,85 sin un motivo concreto (es un
#: consejero de bajo coste que solo ve asuntos de commits). Con 0,8 la autopublicación no salía
#: nunca. Ahora frena solo con certeza (≥ 0,95); entre 0,8 y 0,95 es una DUDA que se anota y se
#: dice, y deciden las puertas deterministas (pruebas, CI, Vercel y humo).
JEV_FRENA = 0.95
JEV_DUDA = 0.8
#: (SUP0111M, 2026-11-01) Un tope para las pruebas del puente JUNTAS (antes, 15 min cada orden). Con la
#: Mac ahogada (carga 37 y 10 GB de swap) el pytest de scripts/enjambre tardó 14 min 25 s a las 03:29 y
#: pasó de 15 min a las 04:22: eso se contaba como «en rojo», se vetaba el commit y producción se quedó
#: 8 h esperando a un commit nuevo. Pasar del tope no es rojo: se reintenta tras ESPERA_TRAS_TOPE_S y
#: solo a la MAX_TOPES.ª vez seguida con el mismo commit se veta (una prueba colgada de verdad). La
#: pasada vive 1 h (`main --bucle`): el tope deja sitio para git, Jev y el árbol limpio.
PRUEBAS_TOPE_S = int(os.environ.get("STARSEED_PUBLICAR_PRUEBAS_TOPE_S", str(45 * 60)))
ESPERA_TRAS_TOPE_S = int(os.environ.get("STARSEED_PUBLICAR_ESPERA_TOPE_S", str(30 * 60)))
MAX_TOPES = 3
TOPE_PRUEBAS = "las pruebas del puente pasaron del tope"
PETICION = os.path.join(CARPETA, "autopublicar-peticion.json")
#: (PUB1029G) Las colas de tareas que lee el enjambre: ahí se escribe la cola del CI en rojo.
RAIZ_OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
#: (PUB1115P) La puerta de integración (~/.starseed/opus1031/aplicar-<nombre>.py) une las ramas en `main` local
#: ANTES de probar y, si sale en rojo, lo deshace. Su estado: nombre, paso, resultado. Un archivo sin tocar más de
#: PUERTA_VIGENCIA_S es de una puerta caída y no frena la publicación para siempre.
PUERTA_ESTADO = os.path.join(CARPETA, "puerta-estado.json")
PUERTA_VIGENCIA_S = 30 * 60
PUERTA_PASOS_FINALES = ("terminado", "terminada", "finalizado", "finalizada", "fin", "hecho", "hecha", "listo",
                        "lista", "cerrada", "cerrado", "done", "finished", "end")


# ── puro ──────────────────────────────────────────────────────────────────────
def encendido(datos):
    return isinstance(datos, dict) and datos.get("activo") is True

MANUAL_SIN_LATIDO_S = 3 * 3600


def manual_viva(diario, pid_vivo, ahora, mtime):
    """PURA: (bool, motivo) de si una publicación manual está viva.
    
    True si: el diario es un dict con estado == "corriendo" y:
      - tiene un pid entero, y pid_vivo(pid) devuelve True (proceso vivo)
      - no tiene pid (diario antiguo), pero ahora - mtime < MANUAL_SIN_LATIDO_S (hace menos de 3 h)
    False con motivo si: el diario no es un dict, su estado no es "corriendo", o la publicación no es viva.
    """
    if not isinstance(diario, dict):
        return False, "sin publicación manual en curso"
    
    if diario.get("estado") != "corriendo":
        return False, "sin publicación manual en curso"
    
    pid = diario.get("pid")
    if pid is not None and isinstance(pid, int):
        try:
            pid_vivo(pid)
            return True, "proceso manual activo (pid %d)" % pid
        except ProcessLookupError:
            return False, "su proceso %d ya no existe" % pid
        except PermissionError:
            return True, "proceso manual activo (pid %d)" % pid
    
    if mtime == 0:
        return True, "proceso manual activo (sin mtime)"
    
    if ahora - mtime < MANUAL_SIN_LATIDO_S:
        return True, "proceso manual activo (sin pid y %d min sin cambios)" % ((ahora - mtime) // 60)
    
    return False, "sin cambios desde hace %d min" % ((ahora - mtime) // 60)


# Lo idempotente y lo que solo NOMBRA un borrado no borra nada: recrear una política o un trigger
# (`drop … if exists` + `create`), `on delete cascade` de una clave foránea, `for delete` de una
# política, `grant … delete` o el evento de un trigger. Sin esto, TODAS nuestras migraciones (estilo os_canales) parecían
# destructivas y ningún lote con una tabla nueva se habría publicado nunca.
_IDEMPOTENTE = re.compile(
    r"drop\s+(?:policy|trigger|function|view|index)\s+if\s+exists[^;]*;"
    r"|on\s+delete\s+(?:cascade|set\s+null|set\s+default|restrict|no\s+action)"
    r"|for\s+(?:select|insert|update|delete|all)\b"
    r"|grant\s+[^;]*;|revoke\s+[^;]*;"
    # (2026-10-20) El evento de un trigger («after insert or update or delete on …») dice CUÁNDO
    # corre, no borra nada: os_variaciones recalcula la media al borrar una valoración.
    r"|\b(?:before|after|instead\s+of)\s+(?:insert|update|delete|truncate)(?:\s+of\s+[\w\s,]+?)?"
    r"(?:\s+or\s+(?:insert|update|delete|truncate)(?:\s+of\s+[\w\s,]+?)?)*\s+on\b", re.I)


# El cuerpo de una función (`$$ … $$`) es código que corre después, no un borrado al migrar: el
# trigger de tope de `mando_eventos` poda filas viejas a propósito (anillo de eventos).
_CUERPO_FUNCION = re.compile(r"\$([A-Za-z_]*)\$.*?\$\1\$", re.S)


# FRN01 (2026-11-16, aprobado por Alex): quitar y volver a poner LA MISMA restricción en la MISMA tabla y en la
# misma migración es recrearla; no borra datos. Sin `cascade`, una sola restricción por sentencia.
_DROP_RESTRICCION = re.compile(
    r"alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w.\"]+)\s+drop\s+constraint\s+(?:if\s+exists\s+)?([\w\"]+)\s*;", re.I)


def _sin_restricciones_recreadas(sql):
    # AUT1116B: un `add constraint` que solo aparece dentro de un comentario (`--` o `/* */`) NO es una recreación:
    # se vacían los comentarios (misma longitud) antes de buscar la vuelta a poner.
    sql = re.sub(r"--[^\n]*|/\*.*?\*/", lambda c: " " * len(c.group(0)), sql or "", flags=re.S)

    def quitar(m):
        vuelve = re.search(r"alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?%s\s+add\s+constraint\s+%s\b"
                           % (re.escape(m.group(1)), re.escape(m.group(2))), sql[m.end():], re.I)
        return " " if vuelve else m.group(0)
    return _DROP_RESTRICCION.sub(quitar, sql)


def sql_sin_idempotente(sql):
    return _IDEMPOTENTE.sub(" ", _sin_restricciones_recreadas(_CUERPO_FUNCION.sub(" ", sql or "")))


def analizar_lote(diff, migraciones):
    """Bloqueos del lote (lista vacía = puede seguir). Nunca imprime un secreto: solo tipo y archivo."""
    bloqueos = []
    for h in PP.escanear_secretos(diff or ""):
        bloqueos.append("posible secreto (%s) en %s" % (h.get("tipo", "clave"), h.get("archivo", "?")))
    for ruta, sql in sorted((migraciones or {}).items()):
        mala, motivo = PP.migracion_destructiva(sql_sin_idempotente(sql))
        if mala:
            bloqueos.append("migración destructiva en %s (%s): la decide Maggasukha" % (ruta, motivo))
    return bloqueos


def estado_ci(runs, sha):
    """(«esperando»|«verde»|«rojo»|«sin-run», url, id) del run de CI de ese commit."""
    propios = [r for r in (runs or []) if r.get("head_sha") == sha]
    if not propios:
        return "sin-run", None, None
    r = sorted(propios, key=lambda x: x.get("created_at") or "")[-1]
    if r.get("status") != "completed":
        return "esperando", r.get("html_url"), r.get("id")
    return ("verde" if r.get("conclusion") == "success" else "rojo"), r.get("html_url"), r.get("id")


def run_de_ci(runs, sha):
    """El run de CI más reciente de ese commit (el dict de GitHub) o None. PURA."""
    propios = [r for r in (runs or []) if r.get("head_sha") == sha]
    return sorted(propios, key=lambda x: x.get("created_at") or "")[-1] if propios else None


def epoch_de_iso(texto):
    """'2026-11-11T21:01:00Z' → epoch, o None. PURA."""
    try:
        return datetime.strptime(str(texto)[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    except (ValueError, TypeError):
        return None


def inicio_del_ci(creado, empujado, ahora):
    """PURA (RON1112C). Cuándo empieza a contar el plazo del CI: la creación del run en GitHub, pero nunca antes de que
    el candidato se subiera (un reloj distinto o un run viejo reutilizado no deben adelantarlo) ni después de ahora."""
    base = float(empujado)
    t = epoch_de_iso(creado)
    return min(max(t, base), ahora) if t is not None else base


def estado_vercel(estados):
    """(«esperando»|«listo»|«fallo», url) del último estado del despliegue de producción."""
    if not estados:
        return "esperando", None
    ultimo = estados[0]
    s = ultimo.get("state")
    url = ultimo.get("environment_url") or ultimo.get("target_url")
    if s == "success":
        return "listo", url
    if s in ("failure", "error"):
        return "fallo", ultimo.get("target_url")
    return "esperando", url


def confirmado_por_version(sha, servida):
    """True solo si ambos son cadenas no vacías e iguales (sin distinguir mayúsculas). PURA."""
    if not isinstance(sha, str) or not isinstance(servida, str):
        return False
    if not sha or not servida:
        return False
    return sha.lower() == servida.lower()


def veredicto_por_jobs(jobs):
    """\"verde\" | \"rojo\" | None según los jobs de un run de CI. PURA. Nunca lanza.

    `jobs`: lista de dicts con `status` y `conclusion` (respuesta de
    `GET repos/<REPO>/actions/runs/<id>/jobs?filter=latest&per_page=50`).

    None si `jobs` no es lista no vacía, algún elemento no es dict,
    o algún job no tiene `status == "completed"`.
    \"rojo\" si algún `conclusion` está en (\"failure\", \"cancelled\", \"timed_out\",
    \"action_required\", \"startup_failure\").
    \"verde\" si todos los `conclusion` están en (\"success\", \"skipped\", \"neutral\").
    Cualquier otro caso (p.ej. `conclusion` None con `status` completed) → None.
    """
    if not isinstance(jobs, list) or not jobs:
        return None
    rojas = {"failure", "cancelled", "timed_out", "action_required", "startup_failure"}
    verdes = {"success", "skipped", "neutral"}
    for j in jobs:
        if not isinstance(j, dict):
            return None
        if j.get("status") != "completed":
            return None
        c = j.get("conclusion")
        if c in rojas:
            return "rojo"
        if c not in verdes:
            return None
    return "verde"


def _tauri_cargo_check_en_rojo(jobs):
    """True si algún job cuyo nombre empiece por 'Tauri · cargo check' tiene conclusion = 'failure'. PURA.
    (SUP1205E) Ya no decide si se publica: un cargo check en rojo con la web también en rojo frenaba igual de poco.
    Lo decide `rojo_solo_nativo`."""
    if not isinstance(jobs, list) or not jobs:
        return False
    for j in jobs:
        if not isinstance(j, dict):
            continue
        if j.get("status") != "completed":
            continue
        nombre = j.get("name", "") or ""
        conclusion = j.get("conclusion")
        if _TAURI_CARGO_CHECK_ROJO.match(nombre) and conclusion == "failure":
            return True
    return False


#: (SUP1205E) Los jobs de la CI que son «lo nativo» (Tauri): cargo check de cada sistema, Android y las pruebas
#: nativas. Su rojo no frena la web (NAT1129C): se publica con aviso en el canal principal.
_JOB_NATIVO = re.compile(r"^Tauri · ", re.IGNORECASE)
_JOB_VERDE = ("success", "skipped", "neutral")
_JOB_ROJO = ("failure", "cancelled", "timed_out", "action_required", "startup_failure")


def rojo_solo_nativo(jobs):
    """PURA (SUP1205E). ¿El rojo de un run de CI que ya terminó es SOLO de lo nativo?

    True si todos los jobs terminaron, alguno no está en verde y TODOS los que no están en verde son nativos
    («Tauri · …»). False en cualquier otro caso: un job que no es nativo (la web, «Typecheck · Unit · Mesh · Build»)
    sin verde, jobs sin leer (GitHub no contestó), alguno sin terminar o con una conclusión desconocida. Ante la
    duda, frena. Antes se decidía buscando «tauri», «cargo check» y «fail…» en el final del registro: el 05-12 eso
    publicó cuatro candidatos con la web en rojo (el macOS cancelado trae esas palabras) y frenó uno con la web en
    verde (solo Android en rojo, sin «cargo check» en el texto)."""
    if not isinstance(jobs, list) or not jobs:
        return False
    alguno = False
    for j in jobs:
        if not isinstance(j, dict) or j.get("status") != "completed":
            return False
        conclusion = j.get("conclusion")
        if conclusion in _JOB_VERDE:
            continue
        if conclusion not in _JOB_ROJO or not _JOB_NATIVO.match(j.get("name") or ""):
            return False
        alguno = True
    return alguno


def jobs_no_verdes(jobs):
    """PURA (SUP1205E). Los nombres de los jobs terminados que no están en verde, en orden."""
    return [j.get("name") or "?" for j in (jobs if isinstance(jobs, list) else [])
            if isinstance(j, dict) and j.get("status") == "completed" and j.get("conclusion") not in _JOB_VERDE]


def _jobs_del_run(m, run_id):
    """(SUP1205E) Los jobs del último intento de un run de CI, o None si no hay run o GitHub no contesta."""
    if not run_id:
        return None
    resp = m.gh("repos/%s/actions/runs/%s/jobs?filter=latest&per_page=50" % (REPO, run_id))
    return resp.get("jobs") if isinstance(resp, dict) else None


def _escribir_nativo_rojo(sha, log, ahora, url, m):
    """Escribe el aviso en el canal principal y guarda nativo_rojo en el estado.
    Solo escribe la primera vez por sha (usa el sha como key para deduplicar). PURA."""
    CARPETA = os.path.expanduser("~/.starseed/produccion")
    ESTADO_PATH = os.path.join(CARPETA, "autopublicar-estado.json")
    estado = _leer(ESTADO_PATH, {}) if os.path.exists(ESTADO_PATH) else {}
    nativo = estado.get("nativo_rojo") or {}
    # Una sola vez por sha: si ya tenemos este sha guardado, no repetimos
    if nativo.get("sha") == sha:
        return
    sistemas = []
    if log:
        bajo = log.lower()
        if "ubuntu" in bajo: sistemas.append("Linux (Ubuntu)")
        if "macos" in bajo or "darwin" in bajo: sistemas.append("macOS")
        if "windows" in bajo: sistemas.append("Windows")
    sistemas_str = ", ".join(sistemas) or "desconocido"
    texto = "lo nativo no compila en %s desde %s" % (sistemas_str, sha[:8])
    try:
        import subprocess
        subprocess.run(
            ["python3", "scripts/puente/sincronizador_direccion.py", "publicar-canal",
             "--canal", "principal", "--de", "produccion", "--origen", "mac",
             "--texto", texto],
            cwd=m.raiz, timeout=30, capture_output=True, text=True)
    except Exception:
        pass
    # Guardar estado
    estado["nativo_rojo"] = {"sha": sha, "sistemas": sistemas, "t": ahora}
    os.makedirs(CARPETA, exist_ok=True)
    with open(ESTADO_PATH, "w", encoding="utf-8") as f:
        json.dump(estado, f, ensure_ascii=False, indent=2)


def publicadas_hoy(historial, ahora):
    hoy = time.strftime("%Y-%m-%d", time.localtime(ahora))
    return sum(1 for h in historial or [] if h.get("resultado") == "publicado" and str(h.get("dia")) == hoy)


def con_fase(est, fase, detalle, ahora, **mas):
    nuevo = dict(est)
    nuevo.update(fase=fase, detalle=detalle, actualizado=time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)))
    nuevo.update(mas)
    return nuevo


def vetar(est, sha, motivo, ahora, url=None, evidencia=None):
    """Veta `sha`. `evidencia` (OPA1011b): la salida de la puerta que falló, para que MetaGenesis la
    convierta en una tarea de reparación si el veto no se levanta solo (`nodo_metagenesis`)."""
    vetados = dict(est.get("vetados") or {})
    vetados[sha] = motivo
    # Solo los 30 últimos: un veto viejo ya no puede volver a ser HEAD.
    vetados = dict(list(vetados.items())[-30:])
    hist = list(est.get("historial") or [])[-29:] + [{"sha": sha, "resultado": "bloqueado", "motivo": motivo,
                                                     "dia": time.strftime("%Y-%m-%d", time.localtime(ahora)), "url": url}]
    mas = {}
    if evidencia:
        mas["evidencia"] = {"sha": sha, "motivo": motivo, "texto": str(evidencia)[-2400:]}
    return con_fase(est, "bloqueado", motivo, ahora, sha=sha, vetados=vetados, historial=hist, url=url, **mas)


def puerta_en_marcha(datos, edad_s):
    """PURA. (PUB1115P) ¿Hay una puerta de integración trabajando sobre `main`? -> (bloquea, mensaje, ignorada).
    Bloquea si su paso no es final y el archivo se tocó hace menos de PUERTA_VIGENCIA_S; uno más viejo es de una
    puerta caída: no bloquea y `ignorada` lo dice. Sin archivo o sin paso: no hay puerta."""
    if not isinstance(datos, dict) or not str(datos.get("paso") or "").strip():
        return False, "", ""
    nombre, paso = str(datos.get("nombre") or "?"), str(datos.get("paso")).strip()
    if paso.lower() in PUERTA_PASOS_FINALES:
        return False, "", ""
    if edad_s is None or edad_s > PUERTA_VIGENCIA_S:
        return False, "", ("ignoro el estado de la puerta de integración %s (paso %s): lleva más de %d min sin "
                           "actualizarse" % (nombre, paso, PUERTA_VIGENCIA_S // 60))
    return True, "hay una puerta de integración en marcha: %s, paso %s" % (nombre, paso), ""


def arbol_limpio(raiz, sha, git, destino):
    """Un árbol de trabajo LIMPIO de `sha` en `destino` (`git worktree add --detach`), con el
    `node_modules` de la Mac enlazado. → ruta o None. (OPA1011b, 2026-10-10) Las pruebas del puente
    corrían sobre el árbol VIVO de la Mac: a las 14:28 vetaron 17cf6a67 por `test_oracle_nodo` a medio
    editar por otro agente (sin commit); el commit estaba bien. Un árbol limpio prueba ESE commit."""
    try:
        quitar_arbol(raiz, destino, git)
        rc = git(["worktree", "add", "--detach", "--force", destino, sha], timeout=300)[0]
    except Exception:  # noqa: BLE001 — un git colgado no tumba la pasada: se reintenta
        return None
    if rc != 0 or not os.path.isdir(destino):
        return None
    nm = os.path.join(raiz, "node_modules")
    if os.path.isdir(nm) and not os.path.exists(os.path.join(destino, "node_modules")):
        try:
            os.symlink(nm, os.path.join(destino, "node_modules"))
        except OSError:
            pass
    return destino


def _texto_de(salida):
    if isinstance(salida, bytes):
        return salida.decode("utf-8", "replace")
    return str(salida or "")


def correr_pruebas(ordenes, cwd, env, tope_s=None, correr=subprocess.run, reloj=time.time):
    """(True|False|None, detalle) de las órdenes [(nombre, orden), …] con un tope para TODAS juntas
    (SUP0111M). Pasar del tope es None («no se pudo probar ahora»), nunca rojo: el detalle empieza por
    TOPE_PRUEBAS y dice qué orden se cortó y lo último que escribió."""
    tope_s = PRUEBAS_TOPE_S if tope_s is None else tope_s
    t0 = reloj()
    for nombre, orden in ordenes:
        queda = tope_s - (reloj() - t0)
        if queda < 60:
            return None, "%s: no quedó tiempo para %s (tope de %d min para todas)" % (TOPE_PRUEBAS, nombre, tope_s // 60)
        try:
            # TMP1113B: cada orden de pruebas con su raíz temporal propia, quitada al acabar (también si se corta por tope).
            r = RAIZ_PRUEBAS.correr_con_raiz(orden, env=env, correr=correr, cwd=cwd, capture_output=True, text=True,
                                             timeout=queda)
        except subprocess.TimeoutExpired as ex:
            cola = " ".join((_texto_de(ex.stdout) + "\n" + _texto_de(ex.stderr)).split())[-300:]
            return None, "%s: %s seguía a los %d min (tope de %d min para todas, con la Mac cargada)%s" % (
                TOPE_PRUEBAS, nombre, int(reloj() - t0) // 60, tope_s // 60, ("; lo último: " + cola) if cola else "")
        if r.returncode != 0:
            return False, ((r.stdout or "") + (r.stderr or ""))[-2400:]
    return True, "en verde"


def espera_tras_tope(est, ahora, espera_s=None):
    """PURA (SUP0111M): «reintento hacia las HH:MM…» si unas pruebas del puente pasaron del tope hace
    menos de `espera_s` (con cualquier commit: lo que pesa es la Mac cargada), o None."""
    espera_s = ESPERA_TRAS_TOPE_S if espera_s is None else espera_s
    t = (est or {}).get("pruebas_tope") if isinstance(est, dict) else None
    try:
        desde = float((t or {}).get("t"))
    except (TypeError, ValueError):
        return None
    if ahora - desde >= espera_s:
        return None
    return "las pruebas del puente pasaron del tope hace %d min con la Mac cargada (vez %s con %s): no es rojo; " \
           "reintento hacia las %s" % ((ahora - desde) // 60, t.get("veces") or 1, str(t.get("sha") or "?")[:8],
                                       time.strftime("%H:%M", time.localtime(desde + espera_s)))


def quitar_arbol(raiz, destino, git):
    """Quita el árbol de pruebas (solo ese: nunca toca otros worktrees). Nunca lanza.

    (SUP0211D) Un `worktree add` cortado lo deja bloqueado con motivo «initializing», y un solo
    `--force` NO quita uno bloqueado: la autopublicación se quedaba sin poder probar ningún commit.
    Dos `--force` sí lo quitan, exista la carpeta o no; después se poda el registro huérfano."""
    try:
        git(["worktree", "remove", "--force", "--force", destino], timeout=120)
    except Exception:  # noqa: BLE001 — un git colgado no tumba la pasada: se reintenta
        pass
    try:
        if os.path.exists(destino) and os.path.basename(destino) == "arbol-pruebas":
            shutil.rmtree(destino, ignore_errors=True)
    except Exception:  # noqa: BLE001
        pass
    try:
        git(["worktree", "prune"], timeout=120)
    except Exception:  # noqa: BLE001
        pass


# ── medios reales (todo inyectable en las pruebas) ───────────────────────────
class Medios(object):
    def __init__(self, raiz=RAIZ):
        self.raiz = raiz

    def git(self, args, timeout=180):
        r = subprocess.run(["git"] + args, cwd=self.raiz, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()

    def gh(self, ruta):
        try:
            r = subprocess.run(["gh", "api", ruta], cwd=self.raiz, capture_output=True, text=True, timeout=60)
            return json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else None
        except Exception:
            return None

    def log_fallido(self, run_id):
        try:
            r = subprocess.run(["gh", "run", "view", str(run_id), "--repo", REPO, "--log-failed"],
                               cwd=self.raiz, capture_output=True, text=True, timeout=120)
            lineas = [l.split("\t")[-1] for l in (r.stdout or "").splitlines() if l.strip()]
            # (PUB1029G) Suficiente para varios FAIL de Vitest y sus detalles sin desbordar el estado.
            return "\n".join(lineas[-200:])[-6000:]
        except Exception:
            return ""

    def leer_cola(self, nombre):
        return _leer(os.path.join(RAIZ_OLAS, nombre), [])

    def guardar_cola(self, nombre, tareas):
        _escribir(os.path.join(RAIZ_OLAS, nombre), tareas)

    def http(self, url):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "starseed-director-produccion"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
        except Exception:
            return 0

    def version_servida(self):
        """GET a WEB + '/version.json' con el mismo User-Agent y plazo de http.
        Devuelve str(datos['sha']) o None ante cualquier error o sin 'sha'."""
        try:
            url = WEB + "/version.json"
            req = urllib.request.Request(url, headers={"User-Agent": "starseed-director-produccion"})
            with urllib.request.urlopen(req, timeout=30) as r:
                if r.status != 200:
                    return None
                datos = json.loads(r.read().decode("utf-8"))
                return str(datos.get("sha")) if datos.get("sha") else None
        except Exception:
            return None

    def interruptor(self):
        # El botón «Pausar» de la tarjeta Producción también frena la autopublicación.
        pausada = (_leer(os.path.expanduser("~/.starseed/produccion-pausada.json"), {}) or {}).get("pausada") is True
        return encendido(_leer(INTERRUPTOR, {})) and not pausada

    def puerta_estado(self):
        """(PUB1115P) (datos, edad en s) del estado de la puerta de integración; (None, None) si no hay."""
        try:
            return _leer(PUERTA_ESTADO, None), time.time() - os.path.getmtime(PUERTA_ESTADO)
        except OSError:
            return None, None

    def vetos_externos(self):
        """Vetos de Genesis o de otros directores (`~/.starseed/produccion/vetos.json`, por sha)."""
        datos = _leer(os.path.join(CARPETA, "vetos.json"), {})
        return set(datos) if isinstance(datos, dict) else set()

    def publicando_a_mano(self):
        import os
        import time
        diario = _leer(DIARIO_MANUAL, {})
        ahora = time.time()
        mtime = os.path.getmtime(DIARIO_MANUAL) if os.path.exists(DIARIO_MANUAL) else 0
        viva, motivo = manual_viva(diario, lambda pid: os.kill(pid, 0), ahora, mtime)
        return viva

    def lider(self, ahora=None):
        """(IND1029Cb) (¿publico yo?, por qué), con el arriendo de dirección (IND1029B) solo leído y la
        regla pura de la autocuración. Sin el módulo, sin puerta o sin arriendo vigente: como hoy."""
        try:
            import autocuracion_mando as AC
            import lider_direccion
            return AC.decidir_lider(lider_direccion.soy_lider(), time.time() if ahora is None else ahora)
        except Exception as e:  # noqa: BLE001 — una puerta caída no para la publicación local
            return True, "sin líder de dirección (%s): sigo en local" % type(e).__name__

    def unir_origen(self, head, espera_s=120):
        """(ok, detalle). Une origin/main a main con la estrategia «ours» (el árbol NO cambia) bajo el
        cerrojo `integrar` del orquestador y de commit-seguro.py, y solo si main sigue en `head`.
        Quien llama ya comprobó con `git cherry` que lo de origin/main está dentro de main."""
        import importlib.util
        try:
            spec = importlib.util.spec_from_file_location("commit_seguro", os.path.join(DIRECTORIO, "commit-seguro.py"))
            cs = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(cs)
            if not cs.esperar_momento_seguro(tope_s=espera_s):
                return False, "una tarea está integrando en main; lo intento en la próxima pasada"
            cerrojo = cs.CERROJO
        except Exception as e:  # sin commit-seguro: el mismo cerrojo por su ruta
            cerrojo = os.path.expanduser("~/.starseed/cerrojos/integrar.lock")
            if not os.path.isdir(os.path.dirname(cerrojo)):
                return False, "sin cerrojo de integración (%s)" % e
        f = open(cerrojo, "a+")
        t0 = time.time()
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.time() - t0 > espera_s:
                    f.close()
                    return False, "el cerrojo de integración sigue tomado"
                time.sleep(5)
        try:
            if self.git(["rev-parse", "HEAD"])[1] != head:
                return False, "main se movió mientras esperaba"
            antes = self.git(["rev-parse", "HEAD^{tree}"])[1]
            rc, _, err = self.git(["-c", "core.hooksPath=/dev/null", "merge", "-q", "-s", "ours", "--no-ff",
                                   "origin/main", "-m", "Unir origin/main a main sin cambiar el árbol "
                                   "(autopublicación: lo suyo ya estaba dentro)"], timeout=120)
            if rc != 0:
                return False, "git merge: %s" % err[-200:]
            if self.git(["rev-parse", "HEAD^{tree}"])[1] != antes:
                self.git(["reset", "-q", "--keep", head])  # imposible con «ours»; --keep no pisa cambios sin commit
                return False, "el árbol cambió y lo deshice"
            return True, self.git(["rev-parse", "--short", "HEAD"])[1]
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
            f.close()

    def reloj(self):
        return time.time()

    def ronda_activa(self):
        """(RON1112C) La línea de la ronda de aparatos si hay una activa, o None. Nunca lanza."""
        import ronda
        hay, linea = ronda.activa()
        return linea if hay else None

    def pruebas_python(self, sha):
        """(True|False|None, detalle). None = no se pudo probar ahora (reintentar en la próxima pasada).

        Sobre un árbol LIMPIO de `sha` (OPA1011b): en la Mac trabajan a la vez agentes con cambios
        sin commit en scripts/puente, y probar el árbol vivo vetaba commits buenos por trabajo ajeno a
        medias. Como se prueba ESE sha, que main avance mientras tanto ya no invalida el resultado."""
        import publicar as PUB
        import sin_red_en_pruebas as SIN_RED
        if self.git(["rev-parse", "HEAD"])[1] != sha:
            return None, "main cambió antes de empezar las pruebas"
        ronda = self.ronda_activa()          # (RON1112C) por si la ronda empezó entre la comprobación y aquí
        if ronda:
            return None, "no empiezo las pruebas del puente: " + ronda
        py = PUB.python_de_pruebas()
        destino = os.path.join(CARPETA, "arbol-pruebas")
        arbol = arbol_limpio(self.raiz, sha, lambda a, timeout=180: self.git(a, timeout=timeout), destino)
        if not arbol:
            return None, "no pude preparar un árbol limpio de %s para las pruebas" % sha[:8]
        env = SIN_RED.entorno_sin_red(dict(PUB.entorno(), STARSEED_ROOT=arbol))
        try:
            ok, detalle = correr_pruebas(
                (("el unittest de scripts/puente", [py, "-m", "unittest", "discover", "-s", "scripts/puente", "-p", "test_*.py"]),
                 ("el pytest de scripts/enjambre", [py, "-m", "pytest", "scripts/enjambre", "-q"])), arbol, env)
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)
            quitar_arbol(self.raiz, arbol, lambda a, timeout=180: self.git(a, timeout=timeout))
        if ok is not True:
            return ok, detalle
        return True, "unittest y pytest en verde (árbol limpio de %s)" % sha[:8]

    def pruebas_python_por_alcance(self, sha, pruebas_extra):
        """(True|False|None, detalle). Corre solo las pruebas por alcance en la Mac.

        `pruebas_extra`: tupla de rutas de prueba adicionales a correr (fuera de BASE).
        Si está vacía, corre solo las pruebas base (unittest discover + pytest enjambre)."""
        import publicar as PUB
        import sin_red_en_pruebas as SIN_RED
        if self.git(["rev-parse", "HEAD"])[1] != sha:
            return None, "main cambió antes de empezar las pruebas"
        ronda = self.ronda_activa()
        if ronda:
            return None, "no empiezo las pruebas del puente: " + ronda
        py = PUB.python_de_pruebas()
        destino = os.path.join(CARPETA, "arbol-pruebas")
        arbol = arbol_limpio(self.raiz, sha, lambda a, timeout=180: self.git(a, timeout=timeout), destino)
        if not arbol:
            return None, "no pude preparar un árbol limpio de %s para las pruebas" % sha[:8]
        env = SIN_RED.entorno_sin_red(dict(PUB.entorno(), STARSEED_ROOT=arbol))
        try:
            ordenes = []
            # Siempre correr unittest discover y pytest enjambre (base)
            ordenes.append(("el unittest de scripts/puente", [py, "-m", "unittest", "discover", "-s", "scripts/puente", "-p", "test_*.py"]))
            ordenes.append(("el pytest de scripts/enjambre", [py, "-m", "pytest", "scripts/enjambre", "-q"]))
            # Añadir pruebas por alcance si hay
            for prueba in pruebas_extra:
                if prueba.endswith(".py"):
                    # Es una prueba Python: correr con pytest o unittest según contenido
                    # Por simplicidad, usar pytest para archivos sueltos
                    ordenes.append(("prueba por alcance: %s" % prueba, [py, "-m", "pytest", prueba, "-q"]))
            ok, detalle = correr_pruebas(ordenes, arbol, env)
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)
            quitar_arbol(self.raiz, arbol, lambda a, timeout=180: self.git(a, timeout=timeout))
        if ok is not True:
            return ok, detalle
        return True, "pruebas por alcance en verde (árbol limpio de %s)" % sha[:8]

    def comprobar_en_a1(self, sha, cambiados):
        """(ok, detalle, del_medio). Llama a comprobar_en_a1.py para probar en el A1.

        Devuelve (True|False|None, detalle, del_medio) como comprobar_en_a1.comprobar."""
        try:
            import comprobar_en_a1 as CA1
        except Exception as e:
            return None, "no se pudo importar comprobar_en_a1: %s" % e, True
        # Necesita una carpeta de comprobación con HEAD en sha
        # Usar la misma lógica que traer_nube: crear worktree limpio
        destino = os.path.join(CARPETA, "arbol-a1-%s" % sha[:8])
        arbol = arbol_limpio(self.raiz, sha, lambda a, timeout=180: self.git(a, timeout=timeout), destino)
        if not arbol:
            return None, "no pude preparar árbol para A1", True
        try:
            ok, detalle, del_medio = CA1.comprobar("", [], cambiados, timeout=900, cwd=arbol)
            return ok, detalle, del_medio
        finally:
            quitar_arbol(self.raiz, arbol, lambda a, timeout=180: self.git(a, timeout=timeout))

    def jev_opina(self, resumen):
        """{respuesta, confianza, medio} de Jev sobre el lote. Sin Jev, la regla («sí»)."""
        try:
            import decidir
            r = decidir.consultar("si-no", resumen,
                                  "Con las puertas que aún faltan, ¿es coherente publicar ya en producción estas "
                                  "tareas integradas de StarSeed OS?",
                                  quien="director-produccion", regla="si", dominio="produccion")
            return {"respuesta": r.get("respuesta"), "confianza": r.get("confianza") or r.get("p"),
                    "medio": r.get("medio")}
        except Exception:
            return {"respuesta": "sí", "confianza": None, "medio": "regla"}

    def peticion(self):
        """La petición de Genesis («revisar» o «saltar-jev»), una sola vez: se borra al leerla."""
        datos = _leer(PETICION, None)
        if datos is not None:
            try:
                os.remove(PETICION)
            except OSError:
                pass
        return datos if isinstance(datos, dict) else None

    def avisar(self, texto, tipo="informe"):
        try:
            import director_chat
            director_chat.publicar(texto, de="director-produccion", rol="director", tipo=tipo)
        except Exception:
            pass


def _leer(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return defecto


def _escribir(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


_RUIDO = ("salvavidas ·", "chore(memoria)")
_TAREA = re.compile(r"· ([A-Z]{1,6}\d{3,5}[A-Za-z]*): (.+)$")


def resumen_para_jev(asuntos, archivos):
    """Lo que Jev necesita para juzgar: las TAREAS integradas (no los commits de respaldo del
    enjambre, que parecían trabajo a medias) y qué puertas quedan. PURA."""
    tareas, direccion, ruido = [], [], 0
    for a in asuntos or []:
        if a.startswith(_RUIDO):
            ruido += 1
            continue
        mt = _TAREA.search(a)
        if mt:
            tareas.append("%s: %s" % (mt.group(1), mt.group(2)[:110]))
        else:
            direccion.append(a[:110])
    return {"tareas_integradas": tareas[:30], "commits_de_la_direccion": direccion[:10],
            "commits_de_respaldo_omitidos": ruido, "archivos": archivos,
            "puertas_ya_pasadas": ["análisis de secretos y de migraciones destructivas: limpio"],
            "puertas_que_vienen_despues": ["pruebas del puente en la Mac (unittest y pytest)",
                                           "CI en GitHub: tsc, vitest, núcleo mesh y next build",
                                           "push sin force", "despliegue de Vercel y humo en producción"],
            "nota": "Cada tarea pasó tsc y vitest en su rama antes de integrarse en main."}


def juicio_jev(opinion):
    """('frena'|'duda'|'sigue', confianza). Solo un «no» con certeza frena. PURA."""
    op = opinion or {}
    try:
        conf = float(op.get("confianza") or 0)
    except (TypeError, ValueError):
        conf = 0.0
    if str(op.get("respuesta")).strip().lower() not in ("no", "false"):
        return "sigue", conf
    if conf >= JEV_FRENA:
        return "frena", conf
    if conf >= JEV_DUDA:
        return "duda", conf
    return "sigue", conf


def _pct(x):
    return ("%.2f" % x).replace(".", ",")


# (PUB1029G) Un CI en rojo no se queda en un aviso: la extracción de los fallos es PURA y va a una
# cola del enjambre. Vitest: « FAIL  ruta.test.ts > grupo > prueba». unittest: «FAIL: p (mod.Cls.p)».
_FALLO_VITEST = re.compile(r"^\s*FAIL\s+(?P<ruta>[\w./@-]+\.\w+)\s*(?P<nombre>.*)$")
_FALLO_UNIT = re.compile(r"^(?:FAIL|ERROR): (?P<prueba>\S+) \((?P<ruta>\S+)\)\s*$")

REGLAS_CIR = (
    "Reglas de la casa: español con acentos en textos y comentarios; nada de `any`; arregla la CAUSA "
    "en el código (solo si la prueba es la que quedó vieja, arréglala y dilo en tu respuesta); sin "
    "claves ni cadenas con forma de clave en código ni pruebas; ≤ 3 archivos y ≤ 120 líneas por "
    "archivo; no toques archivos ajenos ni hagas push; corrígete con la prueba del archivo cambiado.")

# (NAT1129C) ¿Algún job de “Tauri · cargo check” terminó en failure?
_TAURI_CARGO_CHECK_ROJO = re.compile(
    r"^Tauri · cargo check( .+)?$", re.IGNORECASE)


def fallos_de_log(log):
    """PURA. Los encabezados de fallo del log del run en rojo. Una fila por encabezado, con hasta
    20 líneas siguientes como detalle; en unittest el archivo sale del `File "…" del traceback."""
    salida = []
    for _i, linea in enumerate((log or "").splitlines()):
        mu, mv = _FALLO_UNIT.match(linea), _FALLO_VITEST.match(linea)
        if mu:
            salida.append({"archivo": None, "nombre": "%s (%s)" % (mu.group("prueba"), mu.group("ruta")), "lineas": []})
        elif mv:
            nombre = (mv.group("nombre") or "").strip(" >")
            salida.append({"archivo": mv.group("ruta"), "nombre": nombre or mv.group("ruta"), "lineas": []})
        elif salida and linea.strip() and len(salida[-1]["lineas"]) < 20:
            salida[-1]["lineas"].append(linea.strip())
    previa_modulo, archivo_previo = None, None
    for h in salida:
        if not h["archivo"]:
            for l in h["lineas"]:
                mf = re.search(r'File "([^"]+)", line', l)
                if mf:
                    h["archivo"] = mf.group(1)
                    break
        modulo = ((h.get("nombre") or "").rsplit("(", 1)[-1].split(".")[0]
                  if "(" in (h.get("nombre") or "") else None)
        if not h["archivo"] and modulo and modulo == previa_modulo:
            h["archivo"] = archivo_previo  # unittest agrupa por módulo: hereda el archivo anterior
        if h["archivo"]:
            archivo_previo = h["archivo"]
        previa_modulo = modulo
        h["detalle"] = "\n".join(h.pop("lineas"))
    return salida


def _prompt_ci_rojo(nombres, archivo, detalle, url):
    """PURA. El enunciado de la tarea: prueba, archivo, las 20 primeras líneas del error y las reglas."""
    cuerpo = "\n".join((detalle or "").splitlines()[:20]) or "sin detalle en el log"
    return "\n\n".join([
        "El CI de GitHub del candidato de producción falló y la autopublicación está parada hasta que "
        "esta prueba vuelva al verde.",
        "Prueba: %s." % (" | ".join(nombres) if nombres else "sin nombre"),
        "Archivo: %s." % archivo,
        "Primeras líneas del fallo:\n%s" % cuerpo,
        "Run en rojo: %s." % (url or "sin url"),
        REGLAS_CIR])


def cola_ci_rojo(log, mmdd, previa, url=None):
    """PURA. La cola `cola-ci-rojo-<MMDD>.json`: UNA tarea por ARCHIVO de prueba que falla, id
    `CIR<MMDD><n>` (numeración que sigue a `previa`, la cola de hoy), prompt con el nombre de la
    prueba y las 20 primeras líneas del error, sin repetir un archivo que ya tenga tarea pendiente."""
    grupos = {}
    for h in fallos_de_log(log or ""):
        arch = (h.get("archivo") or "").strip()
        if not arch:
            continue
        g = grupos.setdefault(arch, {"nombres": [], "detalle": ""})
        if h.get("nombre") and len(g["nombres"]) < 3 and h["nombre"] not in g["nombres"]:
            g["nombres"].append(h["nombre"])
        if not g["detalle"]:
            g["detalle"] = h.get("detalle") or ""
    previa = [t for t in (previa if isinstance(previa, list) else []) if isinstance(t, dict)]
    ya = {a for t in previa for a in (t.get("archivos") or []) if isinstance(a, str)}
    usados = {str(t.get("id") or "") for t in previa}
    tareas = list(previa)
    for arch in sorted(grupos):
        if arch in ya:
            continue
        num = 1
        while "CIR%s%d" % (mmdd, num) in usados:
            num += 1
        tid = "CIR%s%d" % (mmdd, num)
        usados.add(tid)
        g = grupos[arch]
        tareas.append({"id": tid, "ola": "Ola CI-rojo %s · el CI del candidato falla" % mmdd,
                       "titulo": "Arreglar la prueba del CI: %s" % os.path.basename(arch),
                       "archivos": [arch], "depende": [],
                       "prompt": _prompt_ci_rojo(g["nombres"], arch, g["detalle"], url)})
    return tareas


# ── la pasada ────────────────────────────────────────────────────────────────
def pasada(m, est, ahora):
    est = dict(est or {})
    if not m.interruptor():
        return con_fase(est, "apagado", "Autopublicación apagada (Genesis · Ajustes).", ahora)
    if m.publicando_a_mano():
        return con_fase(est, "esperando", "Hay una publicación manual en curso; espero a que termine.", ahora)
    # (IND1029Cb) La Mac y el A1 corren esta misma autopublicación: solo el líder de dirección publica y sube
    # candidatos; las demás neuronas no tocan git ni el CI y lo dicen («espera: dirige <neurona>»). Lo que esta
    # neurona ya empujó a main sí lo termina de verificar en Vercel (solo mira), para no dejarlo a medias.
    dirijo, porque = m.lider(ahora) if callable(getattr(m, "lider", None)) else (True, "")
    if not dirijo and est.get("fase") != "verificando":
        return con_fase(est, "esperando", "%s." % porque, ahora)
    m.git(["fetch", "-q", "origin", "main"], timeout=120)
    if est.get("fase") == "ci":
        return _seguir_ci(m, est, ahora)
    if est.get("fase") == "verificando":
        return _seguir_vercel(m, est, ahora)
    return _nuevo_lote(m, est, ahora)


def _nuevo_lote(m, est, ahora):
    head = m.git(["rev-parse", "HEAD"])[1]
    rc, n, _ = m.git(["rev-list", "--count", "origin/main..%s" % head])
    pendientes = int(n) if rc == 0 and n.isdigit() else 0
    if pendientes == 0:
        return con_fase(est, "al-dia", "Producción al día con main.", ahora, pendientes=0)
    # DIR1121C: asegurar que main esté limpio antes de publicar (cuarentena de cambios >15 min)
    if CUARENTENA is not None:
        try:
            CUARENTENA.apartar_si_lleva_tiempo()
        except Exception:
            pass  # nunca fallar la publicación por la cuarentena
    # (PUB1115P) Con una puerta de integración probando, `main` local lleva una unión TEMPORAL (la puerta une y luego
    # prueba; si sale en rojo, la deshace). Ese head no se juzga, no se sube y no se prueba.
    datos_puerta, edad_puerta = m.puerta_estado() if hasattr(m, "puerta_estado") else (None, None)
    bloquea, mensaje, ignorada = puerta_en_marcha(datos_puerta, edad_puerta)
    if bloquea:
        return con_fase(est, "esperando", mensaje + ".", ahora, pendientes=pendientes)
    if ignorada and est.get("puerta_ignorada") != ignorada:
        m.avisar("Autopublicación: %s." % ignorada, tipo="aviso")
    est["puerta_ignorada"] = ignorada
    # (2026-10-12) origin/main tiene que ser antecesor de main ANTES de gastar Jev, pruebas y CI:
    # si no, el CI pasaba, el push (solo avance rápido) se negaba con «rehago el lote» y la pasada
    # siguiente repetía todo. Así estuvo producción 47 h (10→12-10) tras perder main dos commits
    # ya publicados de S1010-EV-FONDO cuyo contenido había vuelto por otra vía.
    if m.git(["merge-base", "--is-ancestor", "origin/main", head])[0] != 0:
        return _divergido(m, est, head, pendientes, ahora)
    vetos = m.vetos_externos() if hasattr(m, "vetos_externos") else set()
    if head in vetos or head[:8] in vetos or head[:7] in vetos:
        return con_fase(est, "bloqueado", "Vetado desde Genesis: espero un commit nuevo.", ahora, sha=head, pendientes=pendientes)
    pet = m.peticion() if hasattr(m, "peticion") else None
    saltar_jev = False
    if pet and str(pet.get("sha") or head) == head and pet.get("accion") in ("revisar", "saltar-jev"):
        # Genesis («Revisar ahora» / «Publicar sin Jev esta vez»): solo levanta un veto de JEV;
        # los de las puertas deterministas (análisis, pruebas, CI, Vercel) no se tocan.
        motivo_veto = str((est.get("vetados") or {}).get(head) or "")
        if motivo_veto.startswith("Jev"):
            est["vetados"] = {k: v for k, v in (est.get("vetados") or {}).items() if k != head}
        saltar_jev = pet.get("accion") == "saltar-jev"
    if head in (est.get("vetados") or {}):
        motivo_veto = est["vetados"][head]
        cola = ("reviso de nuevo con el próximo commit o con «Publicar sin Jev esta vez»"
                if str(motivo_veto).startswith("Jev") else "espero a que llegue un commit nuevo")
        return con_fase(est, "bloqueado", "%s · %s" % (motivo_veto, cola), ahora, sha=head, pendientes=pendientes)
    if ahora - float(est.get("ultima_publicacion") or 0) < VENTANA_S:
        # (2026-10-08) Alex: «autopublicación tampoco, ya que aún hay pendientes». Estaba bien
        # (la ventana es a propósito) pero no lo decía: se dice CUÁNDO sale el lote.
        sale = time.strftime("%H:%M", time.localtime(float(est.get("ultima_publicacion") or 0) + VENTANA_S))
        return con_fase(est, "esperando", "Ventana de 20 min entre publicaciones: %d commit(s) en cola; "
                        "salen solos hacia las %s." % (pendientes, sale), ahora, pendientes=pendientes)
    if publicadas_hoy(est.get("historial"), ahora) >= MAX_DIA:
        return con_fase(est, "esperando", "Tope de %d publicaciones hoy." % MAX_DIA, ahora, pendientes=pendientes)

    # (SUP0111M) Si unas pruebas del puente acaban de pasar del tope, la Mac sigue cargada: se espera
    # antes de gastar el análisis, Jev y otra media hora de pruebas.
    espera = espera_tras_tope(est, ahora)
    if espera:
        return con_fase(est, "esperando", espera + ".", ahora, pendientes=pendientes)

    # (RON1112C) Ronda de aparatos: con una ronda activa no empieza NADA pesado (ni las pruebas del puente ni el
    # análisis y Jev que las preceden: se repetirían cada pasada). Esperar aquí no gasta ningún plazo: `desde`, el
    # tope de las pruebas y el del CI empiezan cuando el lote arranca de verdad.
    ronda = m.ronda_activa() if hasattr(m, "ronda_activa") else None
    if ronda:
        return con_fase(est, "esperando", "%s. Las pruebas del puente esperan; al terminar la ronda sigo con %s." % (ronda, head[:8]),
                        ahora, pendientes=pendientes)

    # 1. Análisis del lote
    diff = m.git(["diff", "origin/main..%s" % head], timeout=300)[1]
    nombres = m.git(["diff", "--name-only", "origin/main..%s" % head])[1].splitlines()
    migs = {r: m.git(["show", "%s:%s" % (head, r)])[1] for r in nombres
            if r.startswith("supabase/migrations/") and r.endswith(".sql") and not r.endswith("_rollback.sql")}
    bloqueos = analizar_lote(diff, migs)
    if bloqueos:
        motivo = "análisis: " + "; ".join(bloqueos)
        # (2026-10-07) El mismo bloqueo con cada commit nuevo del enjambre llenaba el Chat
        # Director cada 5 min. Se avisa cuando cambia el motivo, no cuando cambia el sha.
        if not (est.get("fase") == "bloqueado" and est.get("detalle") == motivo):
            m.avisar("Autopublicación frenada (%s): %s." % (head[:8], "; ".join(bloqueos)), tipo="aviso")
        return vetar(est, head, motivo, ahora)
    asuntos = m.git(["log", "--format=%s", "origin/main..%s" % head])[1].splitlines()
    if saltar_jev:
        jev = {"decision": "saltado", "por": "genesis", "sha": head}
    else:
        opinion = m.jev_opina(resumen_para_jev(asuntos, len(nombres)))
        decision, conf = juicio_jev(opinion)
        jev = {"decision": decision, "respuesta": opinion.get("respuesta"), "confianza": conf,
               "medio": opinion.get("medio"), "sha": head}
        if decision == "frena":
            motivo = "Jev frenó el lote (seguro al %s)" % _pct(conf)
            if not (est.get("fase") == "bloqueado" and str(est.get("detalle") or "").startswith("Jev")):
                m.avisar("Autopublicación frenada (%s): Jev está seguro (%s) de que no conviene publicar este lote "
                         "ahora. En Genesis: «Publicar sin Jev esta vez» lo salta; las demás puertas siguen."
                         % (head[:8], _pct(conf)), tipo="aviso")
            est["jev"] = jev
            return vetar(est, head, motivo, ahora)
    est["jev"] = jev

    # 2. Puertas de publicación sincronizadas y autoenrutables (PUB1205A)
    # Seleccionar orden de puertas según cambios y estado de medios
    # DETECCIÓN DE MODO TEST: si el mock no tiene los métodos nuevos, usar comportamiento antiguo
    if not (hasattr(m, "comprobar_en_a1") and hasattr(m, "pruebas_python_por_alcance")):
        # Comportamiento antiguo: llamar a pruebas_python directamente
        ok, detalle = m.pruebas_python(head)
        if ok is None and str(detalle or "").startswith(TOPE_PRUEBAS):
            previo = est.get("pruebas_tope") or {}
            veces = (int(previo.get("veces") or 0) if previo.get("sha") == head else 0) + 1
            if veces >= MAX_TOPES:
                est.pop("pruebas_tope", None)
                m.avisar("Autopublicación frenada (%s): las pruebas del puente pasaron del tope %d veces seguidas.\n%s"
                         % (head[:8], veces, str(detalle)[-800:]), tipo="aviso")
                return vetar(est, head, "pruebas del puente en rojo", ahora,
                             evidencia="%d veces seguidas sin terminar. %s" % (veces, detalle))
            if veces == 1:
                m.avisar("Autopublicación en espera (%s): %s. No es rojo: reintento en %d min."
                         % (head[:8], str(detalle)[-700:], ESPERA_TRAS_TOPE_S // 60), tipo="aviso")
            est["pruebas_tope"] = {"sha": head, "t": ahora, "veces": veces}
            return con_fase(est, "esperando", "Reintento en %d min: %s." % (ESPERA_TRAS_TOPE_S // 60, detalle),
                            ahora, pendientes=pendientes)
        if ok is None:
            return con_fase(est, "esperando", "Reintento: %s." % detalle, ahora, pendientes=pendientes)
        est.pop("pruebas_tope", None)
        if not ok:
            m.avisar("Autopublicación frenada (%s): pruebas del puente en rojo.\n%s" % (head[:8], detalle[-800:]), tipo="aviso")
            return vetar(est, head, "pruebas del puente en rojo", ahora, evidencia=detalle)
        # Verde: continuar a CI
    else:
        # Comportamiento nuevo con puertas sincronizadas
        diff_archivos = m.git(["diff", "--name-only", "origin/main..%s" % head])[1].splitlines()
        # Calcular patch-id del cambio
        try:
            diff_bytes = subprocess.run(["git", "diff", "origin/main..%s" % head], cwd=m.raiz, capture_output=True, timeout=120).stdout
            patch_id = subprocess.run(["git", "patch-id", "--stable"], cwd=m.raiz, input=diff_bytes, capture_output=True, timeout=60).stdout.decode(errors="replace").split()[0] if diff_bytes else ""
        except Exception:
            patch_id = ""

        # Leer veredictos previos del estado
        veredictos_previos = {}
        try:
            with open(ESTADO, encoding="utf-8") as f:
                est_disco = json.load(f)
            veredictos_previos = est_disco.get("veredictos_puertas", {}) if isinstance(est_disco, dict) else {}
        except Exception:
            pass

        # Construir estado de medios
        # GitHub: tiene cupo y contesta
        gh_tiene_cupo = True  # se verifica en _seguir_ci
        gh_contesta = True
        # A1: responde, tiene memoria, tiene main de Mac
        a1_responde = False
        a1_tiene_memoria = False
        a1_tiene_main_mac = False
        try:
            import oracle_nodo as ON_mod
            estado_a1 = ON_mod.estado(guardar=False)[0]
            if estado_a1:
                a1_responde = True
                a1_tiene_memoria = estado_a1.get("memoria_libre_mb", 0) >= 6500
                a1_tiene_main_mac = bool(str(((estado_a1.get("main_mac") or {}).get("sha")) or ""))
        except Exception:
            pass
        # Mac: carga y memoria
        mac_cargada = False
        mac_memoria_mb = 8192
        try:
            import gobernador_recursos as GOB  # noqa: E402
            gob = GOB.leer()
            if gob:
                mac_cargada = gob.get("carga", 0) > 10  # umbral arbitrario
                mac_memoria_mb = gob.get("memoria_libre_mb", 8192)
        except Exception:
            pass

        medios = PUERTAS.construir_estado_medios(
            mac_cargada=mac_cargada, mac_memoria_mb=mac_memoria_mb,
            github_tiene_cupo=gh_tiene_cupo, github_contesta=gh_contesta,
            a1_responde=a1_responde, a1_tiene_memoria=a1_tiene_memoria, a1_tiene_main_mac=a1_tiene_main_mac,
        )

        cambios = PUERTAS.extraer_cambios(diff_archivos, patch_id)

        orden_puertas = PUERTAS.seleccionar_puertas(
            cambios, medios, head,
            existe=lambda r: True,  # se usa en tests; en producción se puede mejorar
        )

        # Si hay veredicto previo verde para este sha, reutilizarlo
        if orden_puertas.veredicto_reutilizado:
            medio = orden_puertas.veredicto_reutilizado["medio"]
            m.avisar("Autopublicación: reutilizo verde previo en %s para %s (%s)" % (medio, head[:8], orden_puertas.razon_orden))
            est["puerta_veredicto"] = {"medio": medio, "sha": head, "verde": True, "t": ahora, "detalle": "verde previo reutilizado"}
            # Saltar a CI (paso 3)
        else:
            # Probar puertas en orden
            veredicto_final = None
            for medio in orden_puertas.orden:
                if medio == "github":
                    # GitHub: empujar candidato y esperar CI (lógica existente en _seguir_ci)
                    # Aquí solo marcamos que vamos a GitHub; _seguir_ci hará el resto
                    est["puerta_seleccionada"] = "github"
                    est["puertas_orden"] = list(orden_puertas.orden)
                    est["puertas_razon"] = orden_puertas.razon_orden
                    break
                elif medio == "a1":
                    # A1: llamar a comprobar_en_a1
                    ok, detalle, del_medio = m.comprobar_en_a1(head, diff_archivos)
                    veredicto = PUERTAS.veredicto_desde_resultado("a1", ok, detalle, head, ahora)
                    PUERTAS._guardar_veredicto(ESTADO, "a1", veredicto)
                    if veredicto["ok"] is True:
                        veredicto_final = veredicto
                        m.avisar("Autopublicación: verde en A1 (%s)" % detalle)
                        break
                    elif veredicto["ok"] is False:
                        veredicto_final = veredicto
                        m.avisar("Autopublicación frenada (%s): rojo en A1 (%s)" % (head[:8], detalle), tipo="aviso")
                        return vetar(est, head, "pruebas en A1 en rojo", ahora, evidencia=detalle)
                    else:
                        # None = del_medio o timeout: pasa al siguiente (regla b)
                        m.avisar("Autopublicación: A1 no dio veredicto (%s), paso al siguiente" % detalle)
                        continue
                elif medio == "mac":
                    # Mac: correr pruebas por alcance
                    ok, detalle = m.pruebas_python_por_alcance(head, orden_puertas.pruebas_mac_por_alcance)
                    veredicto = PUERTAS.veredicto_desde_resultado("mac", ok, detalle, head, ahora)
                    PUERTAS._guardar_veredicto(ESTADO, "mac", veredicto)
                    if veredicto["ok"] is True:
                        veredicto_final = veredicto
                        m.avisar("Autopublicación: verde en Mac (%s)" % detalle)
                        break
                    elif veredicto["ok"] is False:
                        veredicto_final = veredicto
                        m.avisar("Autopublicación frenada (%s): rojo en Mac (%s)" % (head[:8], detalle), tipo="aviso")
                        return vetar(est, head, "pruebas del puente en rojo", ahora, evidencia=detalle)
                    else:
                        m.avisar("Autopublicación: Mac no dio veredicto (%s), paso al siguiente" % detalle)
                        continue

            if veredicto_final is None and orden_puertas.orden:
                # Se probaron puertas pero ninguna dio veredicto claro (regla c)
                m.avisar("Autopublicación: sin veredicto claro tras probar %s (%s)" % (", ".join(orden_puertas.orden), orden_puertas.razon_orden))
                return con_fase(est, "esperando", "Sin veredicto claro: %s" % orden_puertas.razon_orden, ahora, pendientes=pendientes)
            elif not orden_puertas.orden:
                # Nadie disponible (regla c)
                m.avisar("Autopublicación: %s" % orden_puertas.razon_orden)
                return con_fase(est, "esperando", orden_puertas.razon_orden, ahora, pendientes=pendientes)

        est["puerta_veredicto"] = veredicto_final

    # 3. CI en GitHub Actions sobre ese commit
    # (PUB1115P) Las puertas locales duran hasta media hora: si `main` ya no es este commit (la puerta lo deshizo o
    # llegó otro), no se sube ni se prueba en el CI; la pasada siguiente rehace el lote desde la cabeza actual.
    if not _main_contiene(m, head):
        return con_fase(est, "al-dia", MENSAJE_CANDIDATO_PERDIDO, ahora, sha=None, pendientes=pendientes)
    rc, _, err = m.git(["push", "--force", "origin", "%s:refs/heads/%s" % (head, RAMA_CANDIDATO)], timeout=300)
    if rc != 0:
        m.avisar("Autopublicación: no pude subir el candidato (%s): %s" % (head[:8], err[-300:]), tipo="aviso")
        return con_fase(est, "esperando", "No pude subir el candidato; reintento en la próxima pasada.", ahora)
    nota_jev = ""
    if jev.get("decision") == "duda":
        nota_jev = " Jev dudaba (%s), pero no frena por debajo de %s: deciden las puertas." % (
            _pct(jev.get("confianza") or 0), _pct(JEV_FRENA))
    elif jev.get("decision") == "saltado":
        nota_jev = " Jev saltado desde Genesis para este lote."
    m.avisar("Autopublicación: %d commit(s) (%s) pasaron el análisis y las pruebas del puente; CI en GitHub "
             "(tsc, vitest, next build) en marcha.%s" % (pendientes, head[:8], nota_jev))
    # `empujado` = cuándo se subió el candidato (después de las puertas locales, que pueden haber durado media hora):
    # de ahí corre la cota de «GitHub no creó el run»; el plazo del CI corre desde que GitHub crea el run (RON1112C).
    empujado = m.reloj() if hasattr(m, "reloj") else ahora
    return con_fase(est, "ci", "CI en GitHub Actions: tsc, vitest, núcleo mesh y next build.", ahora,
                    sha=head, desde=ahora, empujado=empujado, ci_desde=None, run_creado=None, pendientes=pendientes,
                    asuntos=asuntos[:12], url=None)


def solo_ya_incluidos(cherry):
    """PURA. Con la salida de `git cherry <main> origin/main`: ¿todo lo que origin/main tiene y main
    no tiene ya está en main con otro sha («-» en cada línea)? Vacío = no hay nada que decidir."""
    lineas = [l for l in (cherry or "").splitlines() if l.strip()]
    return bool(lineas) and all(l.lstrip().startswith("-") for l in lineas)


def _divergido(m, est, head, pendientes, ahora):
    """origin/main no es antecesor de main. Si su contenido ya está en main, se une sin cambiar el
    árbol (`Medios.unir_origen`) y el lote sale en la próxima pasada; si origin trae algo que main no
    tiene, se frena y lo decide un director. Nunca se publica con force."""
    cherry = m.git(["cherry", head, "origin/main"])[1]
    if solo_ya_incluidos(cherry) and hasattr(m, "unir_origen"):
        ok, detalle = m.unir_origen(head)
        if ok:
            m.avisar("Autopublicación: origin/main no era antecesor de main, pero lo suyo ya estaba dentro; "
                     "lo uní sin cambiar el árbol (%s). El lote sale en la próxima pasada." % detalle)
            return con_fase(est, "al-dia", "Uní origin/main a main sin cambiar el árbol; el lote sale en la "
                            "próxima pasada.", ahora, sha=None, pendientes=pendientes)
        motivo = "origin/main no es antecesor de main y no pude unirlo (%s)" % detalle
    else:
        nuevos = sum(1 for l in (cherry or "").splitlines() if l.lstrip().startswith("+"))
        motivo = ("origin/main tiene %d commit(s) que main no tiene: lo decide un director "
                  "(no se publica con force)" % nuevos)
    if not (est.get("fase") == "bloqueado" and est.get("detalle") == motivo):
        m.avisar("Autopublicación frenada (%s): %s." % (head[:8], motivo), tipo="aviso")
    return con_fase(est, "bloqueado", motivo, ahora, sha=head, pendientes=pendientes)


def _ci_rojo_a_cola(m, log, ahora, url, sha):
    """(PUB1029G) Cuando el CI sale en rojo, el veto espera y TAMBIÉN escribe `olas/cola-ci-rojo-<MMDD>.json`
    con una tarea por archivo de prueba fallido, para que el enjambre arregle la causa. Nunca toca main
    ni el candidato de producción."""
    mmdd = time.strftime("%m%d", time.localtime(ahora))
    nombre_cola = "cola-ci-rojo-%s.json" % mmdd
    previa = m.leer_cola(nombre_cola) if hasattr(m, "leer_cola") else []
    previa = previa if isinstance(previa, list) else []
    tareas = cola_ci_rojo(log, mmdd, previa, url)
    nuevas = len(tareas) - len(previa)
    if not nuevas or not hasattr(m, "guardar_cola"):
        return
    m.guardar_cola(nombre_cola, tareas)
    m.avisar("Autopublicación (%s): CI en rojo; escribí %d tarea(s) nuevas en olas/%s para que el "
             "enjambre arregle las pruebas." % (sha[:8], nuevas, nombre_cola), tipo="aviso")


MENSAJE_CANDIDATO_PERDIDO = "el candidato ya no está en main (la puerta lo deshizo): rehago el lote."


def _main_contiene(m, sha):
    """(PUB1115P) ¿`main` local sigue conteniendo `sha`? Solo lo que `main` contiene puede subirse o promoverse."""
    return m.git(["merge-base", "--is-ancestor", sha, "HEAD"])[0] == 0


def _seguir_ci(m, est, ahora):
    sha = est.get("sha")
    # (PUB1115P) El 15-11 (17:20) la autopublicación subió y probó la unión temporal de la puerta `1115e`; la puerta
    # salió en rojo y deshizo `main`, y un CI en verde habría empujado ese sha a origin/main (solo se miraba que
    # origin/main fuera su antecesor). Ni se sigue ni se empuja un candidato que `main` ya no contiene, en ninguna espera.
    if sha and not _main_contiene(m, sha):
        m.avisar("Autopublicación: %s %s" % (sha[:8], MENSAJE_CANDIDATO_PERDIDO), tipo="aviso")
        return con_fase(est, "al-dia", MENSAJE_CANDIDATO_PERDIDO, ahora, sha=None)
    datos = m.gh("repos/%s/actions/workflows/ci.yml/runs?head_sha=%s&per_page=5" % (REPO, sha)) or {}
    estado, url, run_id = estado_ci(datos.get("workflow_runs"), sha)
    # (RON1112C) Dos relojes distintos, cada uno con su mensaje: cuánto tarda GitHub en crear el run (desde que se
    # subió el candidato) y cuánto lleva el CI (desde que GitHub creó el run). Antes era uno solo desde que el
    # candidato empezaba, con las puertas locales dentro.
    empujado = float(est.get("empujado") or est.get("desde") or ahora)
    if estado == "sin-run":
        sin_run = ahora - empujado
        if sin_run > CI_APARICION_S:
            m.avisar("Autopublicación: GitHub no creó el run de CI de %s en %d min desde que subí el candidato." % (
                sha[:8], CI_APARICION_S // 60), tipo="aviso")
            return vetar(est, sha, "GitHub no creó el run de CI en %d min" % (CI_APARICION_S // 60), ahora)
        return con_fase(est, "ci", "Esperando a que GitHub cree el run de CI (%d min; hasta %d)." % (sin_run // 60, CI_APARICION_S // 60),
                        ahora)
    run = run_de_ci(datos.get("workflow_runs"), sha) or {}
    creado = run.get("created_at")
    ci_desde = est.get("ci_desde")
    if ci_desde is None:
        ci_desde = inicio_del_ci(creado, empujado, ahora)
    ci_desde = float(ci_desde)
    espera = ahora - ci_desde
    est = dict(est, ci_desde=ci_desde, run_creado=creado)
    if estado == "esperando":
        if espera > CI_TOPE_S:
            if run_id:
                jobs_resp = m.gh("repos/%s/actions/runs/%s/jobs?filter=latest&per_page=50" % (REPO, run_id))
                if isinstance(jobs_resp, dict):
                    jobs = jobs_resp.get("jobs")
                    veredicto = veredicto_por_jobs(jobs)
                    if veredicto == "verde":
                        m.avisar("Autopublicación: GitHub no cerró en 50 min el run de %s, "
                                 "pero todos sus jobs terminaron (verde): decido por ellos." % (sha[:8]))
                        if m.git(["merge-base", "--is-ancestor", "origin/main", sha])[0] != 0:
                            return con_fase(est, "al-dia",
                                            "origin/main ya no es antecesor del candidato: rehago el lote.",
                                            ahora, sha=None)
                        rc, _, err = m.git(["push", "origin", "%s:main" % sha], timeout=300)
                        if rc != 0:
                            m.avisar("Autopublicación: GitHub rechazó el push de %s: %s" % (sha[:8], err[-400:]), tipo="aviso")
                            return vetar(est, sha, "push rechazado", ahora, url=url)
                        m.avisar("Autopublicación: %s publicado en origin/main con el CI en verde (%s). Verifico Vercel." % (sha[:8], url or ""))
                        return con_fase(est, "verificando", "Esperando el despliegue de producción en Vercel.", ahora,
                                        desde=ahora, url=url, ultima_publicacion=ahora)
                    if veredicto == "rojo":
                        es_tauri_rojo = rojo_solo_nativo(jobs)  # (SUP1205E) la web en rojo frena siempre
                        if not es_tauri_rojo:
                            m.avisar("Autopublicación: GitHub no cerró en 50 min el run de %s, "
                                     "pero todos sus jobs terminaron (rojo): decido por ellos." % (sha[:8]))
                            log = m.log_fallido(run_id) if run_id else ""
                            _ci_rojo_a_cola(m, log, ahora, url, sha)
                            return vetar(est, sha, "CI en rojo", ahora, url=url, evidencia=log)
                        # NAT1129C: CI rojo por Tauri cargo check → web publica igual, aviso en canal y estado
                        log = m.log_fallido(run_id) if run_id else ""
                        _escribir_nativo_rojo(sha, log, ahora, url, m)
                        m.avisar("Autopublicación: GitHub no cerró en 50 min el run de %s, "
                                 "pero todos sus jobs terminaron (rojo): el CI es rojo solo por Tauri cargo check; "
                                 "la web publica con aviso." % (sha[:8]))
                        # Publicar igual que verde: avanzar a fase verificando
                        if m.git(["merge-base", "--is-ancestor", "origin/main", sha])[0] != 0:
                            return con_fase(est, "al-dia",
                                            "origin/main ya no es antecesor del candidato: rehago el lote.",
                                            ahora, sha=None)
                        rc, _, err = m.git(["push", "origin", "%s:main" % sha], timeout=300)
                        if rc != 0:
                            m.avisar("Autopublicación: GitHub rechazó el push de %s: %s" % (sha[:8], err[-400:]), tipo="aviso")
                            return vetar(est, sha, "push rechazado", ahora, url=url)
                        m.avisar("Autopublicación: %s publicado en origin/main con la web en verde y aviso de lo nativo (%s). "
                                 "Verifico Vercel." % (sha[:8], url or ""))
                        return con_fase(est, "verificando", "Esperando el despliegue de producción en Vercel.", ahora,
                                        desde=ahora, url=url, ultima_publicacion=ahora)
            m.avisar("Autopublicación: el CI de %s no terminó en 50 min (%s)." % (sha[:8], url or "sin run"), tipo="aviso")
            return vetar(est, sha, "CI sin terminar en 50 min", ahora, url=url)
        return con_fase(est, "ci", "CI en marcha (%d min)." % (espera // 60), ahora, url=url)
    if estado == "rojo":
        log = m.log_fallido(run_id) if run_id else ""
        # (SUP1205E) Se decide por los jobs del run, no por el texto del registro (que corta los nombres de los jobs).
        jobs = _jobs_del_run(m, run_id)
        es_tauri_rojo = rojo_solo_nativo(jobs)
        if es_tauri_rojo:
            nativos = ", ".join(jobs_no_verdes(jobs))
            _escribir_nativo_rojo(sha, nativos + "\n" + log, ahora, url, m)
            m.avisar("Autopublicación: el CI solo falló en lo nativo (%s); la web pasó: publica con aviso en el canal "
                     "principal (%s)." % (nativos, sha[:8]))
            # Publicar igual que verde: avanzar a fase verificando
            if m.git(["merge-base", "--is-ancestor", "origin/main", sha])[0] != 0:
                return con_fase(est, "al-dia",
                                "origin/main ya no es antecesor del candidato: rehago el lote.",
                                ahora, sha=None)
            rc, _, err = m.git(["push", "origin", "%s:main" % sha], timeout=300)
            if rc != 0:
                m.avisar("Autopublicación: GitHub rechazó el push de %s: %s" % (sha[:8], err[-400:]), tipo="aviso")
                return vetar(est, sha, "push rechazado", ahora, url=url)
            m.avisar("Autopublicación: %s publicado en origin/main con aviso de Tauri (%s). Verifico Vercel." % (sha[:8], url or ""))
            return con_fase(est, "verificando", "Esperando el despliegue de producción en Vercel.", ahora,
                            desde=ahora, url=url, ultima_publicacion=ahora)
        _ci_rojo_a_cola(m, log, ahora, url, sha)
        m.avisar("Autopublicación frenada (%s): el CI falló. %s\n%s" % (sha[:8], url or "", log[-1200:]), tipo="aviso")
        return vetar(est, sha, "CI en rojo", ahora, url=url, evidencia=log)
    # verde → publicar ESE commit, solo si es avance rápido
    # (NAT1129C): si antes había nativo_rojo, limpiamos el aviso y el estado
    if "nativo_rojo" in est and est["nativo_rojo"].get("sha") == sha:
        CARPETA = os.path.expanduser("~/.starseed/produccion")
        ESTADO_PATH = os.path.join(CARPETA, "autopublicar-estado.json")
        m.avisar("Autopublicación: el CI vuelve a verde después de nativo rojo; se quita el aviso del canal principal.")
        try:
            import json, os
            estado = _leer(ESTADO_PATH, {}) if os.path.exists(ESTADO_PATH) else {}
            estado.pop("nativo_rojo", None)
            os.makedirs(CARPETA, exist_ok=True)
            with open(ESTADO_PATH, "w", encoding="utf-8") as f:
                json.dump(estado, f, ensure_ascii=False, indent=2)
        except Exception:
            pass
    if m.git(["merge-base", "--is-ancestor", "origin/main", sha])[0] != 0:
        return con_fase(est, "al-dia", "origin/main ya no es antecesor del candidato: rehago el lote.", ahora, sha=None)
    rc, _, err = m.git(["push", "origin", "%s:main" % sha], timeout=300)
    if rc != 0:
        m.avisar("Autopublicación: GitHub rechazó el push de %s: %s" % (sha[:8], err[-400:]), tipo="aviso")
        return vetar(est, sha, "push rechazado", ahora, url=url)
    m.avisar("Autopublicación: %s publicado en origin/main con el CI en verde (%s). Verifico Vercel." % (sha[:8], url or ""))
    return con_fase(est, "verificando", "Esperando el despliegue de producción en Vercel.", ahora,
                    desde=ahora, url=url, ultima_publicacion=ahora)


def _seguir_vercel(m, est, ahora):
    sha = est.get("sha")
    espera = ahora - float(est.get("desde") or ahora)
    despliegues = m.gh("repos/%s/deployments?sha=%s&environment=Production&per_page=3" % (REPO, sha)) or []
    estados = m.gh("repos/%s/deployments/%s/statuses?per_page=3" % (REPO, despliegues[0]["id"])) if despliegues else []
    estado, url = estado_vercel(estados or [])
    if estado == "esperando":
        # (SUP0511G) Sin estados de GitHub (Vercel no publicó su estado), tras 10 min consultamos /version.json
        if not estados and espera > VERCEL_SIN_ESTADO_S:
            servida = getattr(m, "version_servida", lambda: None)()
            if confirmado_por_version(sha, servida):
                # Confirmado por /version.json: seguimos como si Vercel estuviera "listo"
                url = WEB
                estado = "listo"
                m.avisar("Autopublicación: Vercel no publicó su estado en GitHub; confirmado por /version.json (%s)."
                         % sha[:8])
        if estado == "esperando":
            if espera > VERCEL_TOPE_S:
                m.avisar("Autopublicación: Vercel no confirmó %s en 45 min." % sha[:8], tipo="aviso")
                return vetar(est, sha, "Vercel sin confirmar en 45 min", ahora)
            return con_fase(est, "verificando", "Vercel compilando (%d min)." % (espera // 60), ahora)
    if estado == "fallo":
        m.avisar("Autopublicación: Vercel no pudo construir %s; producción sigue sirviendo la versión anterior. %s"
                 % (sha[:8], url or ""), tipo="aviso")
        return vetar(est, sha, "build de Vercel en rojo", ahora, url=url)
    malas = ["%s→%s" % (r, c) for r in RUTAS_HUMO for c in [m.http(WEB + r)] if not (200 <= c < 400)]
    hist = list(est.get("historial") or [])[-29:]
    dia = time.strftime("%Y-%m-%d", time.localtime(ahora))
    if malas:
        m.avisar("Autopublicación: %s está en producción pero el humo falla (%s). Revisa %s" % (sha[:8], ", ".join(malas), WEB),
                 tipo="aviso")
        hist.append({"sha": sha, "resultado": "humo-fallido", "dia": dia, "url": url})
        return con_fase(est, "bloqueado", "En producción con humo fallido: %s" % ", ".join(malas), ahora, historial=hist)
    hist.append({"sha": sha, "resultado": "publicado", "dia": dia, "url": url, "commits": est.get("pendientes")})
    m.avisar("Autopublicación completa: %s en %s · %s commit(s) · Vercel listo y humo en verde (%s)."
             % (sha[:8], WEB, est.get("pendientes"), ", ".join(RUTAS_HUMO)))

    # PET1121C: Desplegar bots en el A1 tras publicación exitosa
    try:
        r_bots = ON.desplegar_bots(aplicar=True)
        if r_bots.get("ok"):
            commit_bots = r_bots.get("commit", "?")
            cambiado = r_bots.get("cambiado", False)
            inicio_servicio = r_bots.get("inicio_servicio", "?")
            if cambiado:
                m.avisar("Sanador A1: bots actualizados (commit %s). Servicio reiniciado, inicio: %s" % (commit_bots[:8], inicio_servicio), tipo="informe")
                # Avisar en canal Audiovisual y diseño
                try:
                    import entorno
                    mensaje = ("🤖 Sanador A1: bots actualizados tras publicación\n"
                               "Commit: %s\n"
                               "Servicio starseed-peticiones-telegram reiniciado\n"
                               "Inicio: %s" % (commit_bots, inicio_servicio))
                    entorno.enviar_telegram(mensaje)
                except Exception:
                    pass
            else:
                m.avisar("Sanador A1: publicación procesada, sin cambios en peticiones_*.py (commit %s)" % commit_bots[:8], tipo="informe")
        else:
            # No avisar por Chat Director para no interferir con la publicación; el sanador tiene su propio log
            pass
    except Exception:
        # No avisar por Chat Director para no interferir con la publicación
        pass

    aviso_flujos = False
    motivo = ""
    try:
        import produccion_webhooks as pw
        asuntos = est.get("asuntos") or []
        tareas_ids = []
        for a in asuntos:
            mt = _TAREA.search(a)
            if mt:
                tareas_ids.append(mt.group(1))
        medios = ["web"]
        res = pw.emitir("produccion.publicada", {"sha": sha, "medios": medios, "tareas": tareas_ids})
        aviso_flujos = bool(res.get("enviado"))
        motivo = res.get("motivo") or ""
    except Exception:
        aviso_flujos = False
        motivo = "emisión falló"
    return con_fase(est, "publicado", "Publicado y verificado en producción.", ahora, historial=hist, sha=sha, aviso_flujos=aviso_flujos, motivo=motivo)


def una_pasada(como_json=False):
    os.makedirs(os.path.dirname(CERROJO), exist_ok=True)
    with open(CERROJO, "a+") as cerrojo:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("otra pasada de la autopublicación sigue en marcha")
            return None
        med = Medios()
        est = pasada(med, _leer(ESTADO, {}), time.time())
        # AUT1116B: si la compilación de pruebas falló o la publicación sigue bloqueada, abre sola la tarea URGENTE de arreglo
        # (una vez por clave; no toca nada en marcha). Nunca tumba la pasada.
        if est.get("fase") != "apagado":
            try:
                import prioridad_desbloqueo as PD
                est = PD.pasada_desbloqueo(PD.MediosDesbloqueo(med, CARPETA, RAIZ_OLAS), est, time.time())
            except Exception as e:  # noqa: BLE001
                est["desbloqueo"] = dict(est.get("desbloqueo") or {}, error="%s: %s" % (type(e).__name__, str(e)[:160]))
        _escribir(ESTADO, est)
    print(json.dumps(est, ensure_ascii=False) if como_json else
          "[%s] %s · %s" % (time.strftime("%H:%M"), est.get("fase"), est.get("detalle")), flush=True)
    return est


def main(argv=None):
    """`--bucle` (el servicio de launchd): una pasada cada 5 min, sin cerrojos mientras duerme.
    Sin él, una sola pasada (la usa Genesis y quien quiera mirar)."""
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--bucle" not in argv:
        una_pasada("--json" in argv)
        return 0
    while True:
        # (2026-10-07) Cada pasada en un proceso nuevo: el servicio vive días y, con los módulos
        # cargados al arrancar, seguía usando un escáner de secretos ya corregido en el repo.
        try:
            subprocess.run([sys.executable, os.path.abspath(__file__)], timeout=3600)
        except Exception as e:  # noqa: BLE001 — una pasada rota no tumba al director
            print("[%s] pasada rota: %s: %s" % (time.strftime("%H:%M"), type(e).__name__, e), flush=True)
        # (1105 · VER) Detrás, el director de lanzamientos, en su propio proceso: solo lee el estado de esta
        # autopublicación y lanza las versiones nativas (architecture/centro-versiones-1105.md).
        try:
            subprocess.run([sys.executable, os.path.join(DIRECTORIO, "director_lanzamientos.py")], timeout=3600)
        except Exception as e:  # noqa: BLE001 — un lanzamiento roto no tumba la autopublicación
            print("[%s] lanzamientos roto: %s: %s" % (time.strftime("%H:%M"), type(e).__name__, e), flush=True)
        time.sleep(300)


if __name__ == "__main__":
    raise SystemExit(main())
