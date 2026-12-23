#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Carril de alta capacidad en la nube: lanza, sigue y trae sesiones de Claude Code en la nube
(Ola 1022C, ALT1022B). Las decisiones viven en `alta_capacidad_nube_logica.py`; esto solo hace.

Alex (2026-10-22): «¿por qué solo hay 6 agentes y no se agregan solos más simultáneos en más
medios como el contenedor de Claude de los créditos disponibles?». Las sesiones de Claude en la
nube (`claude --model <m> --cloud <descripción>`) gastan SOLO el crédito de sesiones en la nube
(`~/.starseed/credito-claude-nube.json`), no la semana del plan: son un medio más del enjambre.

  alta-capacidad-nube.py lanzar --ids A,B [--modelo claude-opus-5-6] [--seco]
  alta-capacidad-nube.py lanzar --auto [--max N] [--seco]
  alta-capacidad-nube.py seguir [--aplicar]
  alta-capacidad-nube.py ciclo                 # seguir --aplicar + lanzar --auto (lo corre launchd)
  alta-capacidad-nube.py ver [--json]

El CLI de Claude exige una terminal: se lanza dentro de `script -q <log> …` con la entrada de
`tail -f <teclas>` para que no se cierre, y se lee la sesión del log. Mientras trabaja, la tarea
queda `reasignada · claude-nube` (préstamo, no traspaso): si en `gracia_h` horas no aparece su
rama `nube/cc-<AAAAMMDD>/ola/<ID>`, vuelve a `pendiente`. Nunca imprime el entorno ni claves.
Pausa: `~/.starseed/alta-nube-pausada.json` (formato de `repartir_nube.motivo_pausa`).
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import alta_capacidad_nube_logica as L  # noqa: E402
import traer_nube  # noqa: E402

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
STARSEED = os.path.expanduser("~/.starseed")
REGISTRO = os.path.join(STARSEED, "alta-capacidad-nube.json")
#: (2026-10-23) Historial de lanzamientos que NUNCA se poda (una línea JSON por sesión lanzada):
#: de él salen el gasto del día, el saldo estimado y qué tareas no se relanzan. Ver la lógica.
HISTORIAL = os.path.join(STARSEED, "alta-nube-historial.jsonl")
CREDITO = os.path.join(STARSEED, "credito-claude-nube.json")
BRIEFS = os.path.join(STARSEED, "alta-capacidad-nube")
PAUSA = os.path.join(STARSEED, "alta-nube-pausada.json")
PLANTILLA = os.path.join(DIRECTORIO, "plantillas", "alta-capacidad-nube.md")
MODELO_DEFECTO = L.MODELO_CAPAZ
ESPERA_SESION_S = 90
GRACIA_H = 8

#: Si falta la plantilla del repo, la mínima con las reglas que no se negocian.
PLANTILLA_MINIMA = """Eres el carril de alta capacidad de StarSeed OS: haces UNA tarea que el enjambre no ha cerrado.
Lee metagenesis.md y AGENTS.md. Solo los archivos declarados; tsc sin errores nuevos y tus pruebas en verde.
Prohibido: push a main, desplegar, tocar secretos, vercel.json, .github/ o la CI; no abras pull requests.
Un solo commit con el asunto «{ID}: {TITULO}» y empújalo a nube/cc-{FECHA}/ola/{ID}
(git push origin HEAD:refs/heads/nube/cc-{FECHA}/ola/{ID}).
Última línea: INTEGRABLE · rama <nombre> · … | PENDIENTE-DE: <qué> | NO APLICA: <motivo>.

## La tarea {ID}
Título: {TITULO}
Archivos declarados: {ARCHIVOS}

{PROMPT}
"""


# ── E/S pequeña ──────────────────────────────────────────────────────────────────────────────

def _leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def leer_historial():
    salida = []
    try:
        with open(HISTORIAL, encoding="utf-8") as f:
            for linea in f:
                try:
                    d = json.loads(linea)
                except ValueError:
                    continue
                if isinstance(d, dict):
                    salida.append(d)
    except OSError:
        pass
    return salida


def anotar_historial(fila):
    os.makedirs(os.path.dirname(HISTORIAL), exist_ok=True)
    with open(HISTORIAL, "a", encoding="utf-8") as f:
        f.write(json.dumps({k: fila.get(k) for k in ("tarea", "t", "modelo", "coste_usd", "sesion")},
                           ensure_ascii=False) + "\n")


def marcar_parada(sesion):
    """(CAP1222D) Anota en el historial que esa sesión no pudo empezar: la tarea se puede relanzar sin esperar 24 h."""
    filas = leer_historial()
    if not sesion or not any(h.get("sesion") == sesion for h in filas):
        return
    tmp = "%s.tmp-%d" % (HISTORIAL, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        for h in filas:
            f.write(json.dumps(dict(h, parada=True) if h.get("sesion") == sesion else h, ensure_ascii=False) + "\n")
    os.replace(tmp, HISTORIAL)


def max_dia():
    try:
        return max(0, int(os.environ.get("STARSEED_ALTA_NUBE_DIA") or L.MAX_LANZAMIENTOS_DIA))
    except ValueError:
        return L.MAX_LANZAMIENTOS_DIA


def leer_registro():
    r = _leer_json(REGISTRO, {})
    if not isinstance(r, dict) or not isinstance(r.get("sesiones"), list):
        return {"sesiones": []}
    return r


def colas():
    """[(nombre, tareas)] de `starseed_memory_root/olas/cola-*.json`, de la más reciente a la más vieja."""
    rutas = sorted(glob.glob(os.path.join(traer_nube.OLAS, "cola-*.json")), key=os.path.getmtime, reverse=True)
    salida = []
    for ruta in rutas:
        d = _leer_json(ruta, [])
        tareas = d.get("tareas", d) if isinstance(d, dict) else d
        if isinstance(tareas, list):
            salida.append((os.path.basename(ruta), tareas))
    return salida


def buscar_tarea(tid, lista_colas):
    for nombre, tareas in lista_colas:
        for t in tareas:
            if isinstance(t, dict) and str(t.get("id")) == tid:
                return t, nombre
    return None, None


def plantilla():
    try:
        with open(PLANTILLA, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return PLANTILLA_MINIMA


def fecha_de(ahora):
    return time.strftime("%Y%m%d", time.localtime(ahora))


def inicio_del_dia(ahora):
    lt = time.localtime(ahora)
    return ahora - (lt.tm_hour * 3600 + lt.tm_min * 60 + lt.tm_sec)


def max_vivas():
    try:
        return max(1, int(os.environ.get("STARSEED_ALTA_NUBE_MAX") or 4))
    except ValueError:
        return 4


def pausada():
    try:
        import repartir_nube
    except Exception:  # noqa: BLE001 — sin el módulo, la pausa se lee igual de simple
        repartir_nube = None
    datos = _leer_json(PAUSA, None)
    if datos is None:
        return None
    if repartir_nube is not None:
        return repartir_nube.motivo_pausa(datos)
    return str(datos.get("motivo") or "pausada a mano") if isinstance(datos, dict) else None


# ── Medios reales (se inyectan otros en las pruebas) ─────────────────────────────────────────

def lanzador_real(orden, log, teclas, espera_s=ESPERA_SESION_S):
    """Corre `orden` en una pseudoterminal y devuelve lo que escribió hasta dar la sesión (o 90 s)."""
    os.makedirs(os.path.dirname(log), exist_ok=True)
    open(teclas, "a").close()
    tail = subprocess.Popen(["tail", "-f", teclas], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    if sys.platform == "darwin":
        pty = ["script", "-q", log] + orden
    else:
        pty = ["script", "-q", "-c", subprocess.list2cmdline(orden), log]
    proc = subprocess.Popen(pty, stdin=tail.stdout, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            start_new_session=True)
    if tail.stdout:
        tail.stdout.close()
    texto, t0 = "", time.time()
    try:
        while time.time() - t0 < espera_s:
            time.sleep(2)
            try:
                with open(log, encoding="utf-8", errors="replace") as f:
                    texto = f.read()
            except OSError:
                texto = ""
            if L.sesion_de_salida(texto) or proc.poll() is not None:
                break
    finally:
        if tail:
            tail.kill()
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            proc.terminate()
    return texto


def sesion_cli_real():
    """(SUP0211M) La salida de `claude auth status` (JSON), o "" si no se puede preguntar."""
    try:
        r = subprocess.run(["claude", "auth", "status"], capture_output=True, text=True, timeout=30,
                           stdin=subprocess.DEVNULL)
        return r.stdout or ""
    except Exception:  # noqa: BLE001 — sin CLI o colgado: se intenta como antes
        return ""


def ramas_remotas_real():
    r = subprocess.run(["git", "ls-remote", "origin", "refs/heads/nube/cc-*", "refs/heads/claude/parada/*"], cwd=traer_nube.RAIZ,
                       capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError("git ls-remote falló: %s" % (r.stderr or "").strip()[:200])
    return ramas_de_ls_remote(r.stdout)


def asuntos_main_real():
    """(sin publicar, todo main): asuntos de los commits de la Mac, o None si git no contesta."""
    def asuntos(*rango):
        r = subprocess.run(["git", "log", "--format=%s"] + list(rango), cwd=traer_nube.RAIZ, capture_output=True,
                           text=True, timeout=60)
        if r.returncode != 0:
            raise RuntimeError((r.stderr or "").strip()[:200])
        return r.stdout.splitlines()

    try:
        return asuntos("origin/main..main"), asuntos("-n", "4000", "main")
    except (OSError, RuntimeError, subprocess.TimeoutExpired):
        return None


def ramas_de_ls_remote(texto):
    ramas = set()
    for linea in (texto or "").splitlines():
        partes = linea.split("\t")
        if len(partes) == 2 and partes[1].startswith("refs/heads/"):
            ramas.add(partes[1][len("refs/heads/"):].strip())
    return ramas


def traer_real():
    r = subprocess.run([sys.executable, os.path.join(DIRECTORIO, "traer_nube.py"), "revisar", "--aplicar"],
                       cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=3600)
    return r.returncode, (r.stdout or "")[-2000:]


# ── Subórdenes ───────────────────────────────────────────────────────────────────────────────

def _lanzar_una(t, cola, modelo, ahora, seco, lanzador, decir, reservada=False):
    tid = str(t["id"])
    fecha = fecha_de(ahora)
    rama = L.rama_pedida(tid, fecha)
    parada = L.rama_parada(tid, ahora)
    texto = L.brief(plantilla(), t, fecha, parada)
    ruta_brief = os.path.join(BRIEFS, tid + ".md")
    os.makedirs(BRIEFS, exist_ok=True)
    with open(ruta_brief, "w", encoding="utf-8") as f:
        f.write(texto)
    orden = L.orden_cli(modelo, texto)
    coste = L.coste_estimado(modelo)
    if seco:
        decir("(seco) %s · %s · ~%.0f $ · rama %s · brief %s" % (tid, modelo, coste, rama, ruta_brief))
        return None
    try:
        traer_nube._actualizar_progreso({tid: {"estado": L.ESTADO_PRESTADA, "medio": L.MEDIO,
                                               "nota": "prestada al carril en la nube (%s)" % modelo}})
    except TimeoutError as e:
        # (NIV1222B) El cerrojo del progreso ocupado tumbaba el ciclo entero: el 21-12 salió 1 sesión de las que cabían.
        # En automático la tarea ya quedó reservada con el reparto cerrado, así que se lanza igual; a mano, no.
        if not reservada:
            decir("%s: no la lanzo, no pude anotarla (%s)" % (tid, e))
            return None
    log = os.path.join(BRIEFS, tid + ".log")
    teclas = os.path.join(BRIEFS, tid + ".teclas")
    try:
        salida = lanzador(orden, log, teclas)
    except Exception as e:  # noqa: BLE001 — un fallo del CLI devuelve la tarea, no tumba el ciclo
        salida = ""
        decir("%s: el CLI falló (%s)" % (tid, type(e).__name__))
    sesion = L.sesion_de_salida(salida)
    if not sesion:
        try:
            traer_nube._actualizar_progreso({tid: {"estado": "pendiente", "medio": "",
                                                   "nota": "el carril en la nube no dio sesión: vuelve al enjambre"}})
        except TimeoutError:
            pass  # `huerfanas` la devuelve en la próxima vuelta: prestada y sin sesión en el registro
        decir("%s: no salió ninguna sesión del CLI; vuelve a pendiente" % tid)
        return None
    fila = {"tarea": tid, "sesion": sesion["sesion"], "url": sesion["url"], "titulo": sesion["titulo"],
            "rama_pedida": rama, "rama_parada": parada, "modelo": modelo, "coste_usd": coste, "t": ahora, "cola": cola}
    reg = leer_registro()
    reg["sesiones"].append(fila)
    _escribir_json(REGISTRO, reg)
    anotar_historial(fila)
    if lanzador is lanzador_real:
        soltar_de_la_mac(tid)
    decir("%s: sesión %s · %s · rama %s" % (tid, sesion["url"], modelo, rama))
    return fila


def fuera_por_otros_medios(lista_colas, progreso, toda_la_tanda=False):
    """Ids que este carril NO debe coger: lo que la tanda viva de la Mac se queda para sus
    próximas rondas (todo su tanda menos lo cedible, el mismo cálculo que la nube y el A1) y lo
    que MetaGenesis ya prestó a otro medio. (2026-10-22, medido) Sin esto, el carril lanzó
    CAP1018Ab-d1b en la nube mientras la Mac la escribía con Codex: el mismo trabajo dos veces.
    Si la foto de la Mac falla, devuelve None y el carril no lanza nada por su cuenta.

    (CAP1222A) `toda_la_tanda`, con el nivelador al máximo: la Mac solo se queda lo que ya está escribiendo. El 22-12
    guardaba para luego las 5 tareas de código listas, con 2 trabajadores ocupados y la nube a 0 sesiones."""
    try:
        import repartir_nube as RN  # noqa: PLC0415
        import asignar_huecos  # noqa: PLC0415

        procesos = subprocess.run(["ps", "-axo", "args="], capture_output=True, text=True, timeout=20).stdout
        colas_mac = RN.colas_de_la_tanda_viva(procesos, traer_nube.OLAS)
        tanda = {str(i) for _n, ids_ in colas_mac for i in ids_}
        ajenas = {str(x) for x in (RN.leer_prestadas() or ())}
        # (22-12) Lo que acaba de irse a GitHub ya viaja, aunque la foto de la Mac lo deje «pendiente» un rato:
        # MNU1217P salió en un job a las 21:36 y este carril la lanzó otra vez a las 21:44.
        ahora_ts = time.time()
        ajenas |= set(RN.en_vuelo(RN.leer_colas_nube(os.path.join(traer_nube.RAIZ, "enjambre", "colas"), ahora_ts), ahora_ts,
                                  progreso=progreso))
        cedibles = set()
        if tanda:
            estado_mac = asignar_huecos.reunir()
            if toda_la_tanda:
                cedibles = tanda - {str(x) for x in (estado_mac.get("ocupados") or [])}
            else:
                cedibles, _lote = RN.cedibles_y_lote(tanda, estado_mac, lista_colas, progreso, ajenas)
                cedibles = {str(x) for x in cedibles}
        return (tanda - cedibles) | ajenas
    except Exception as e:  # noqa: BLE001
        print("carril: no pude ver la tanda de la Mac (%s: %s); no lanzo en automático" % (type(e).__name__, e),
              file=sys.stderr)
        return None


def soltar_de_la_mac(tid):
    """(CAP1222A) Avisa a la tanda viva de la Mac de que esta tarea ya la lleva una sesión en la nube, para que no la
    empiece. Con `solo_si_libre`: si ya la está escribiendo, no se corta. Nunca lanza."""
    try:
        import cloudroom_lanzar  # noqa: PLC0415

        return cloudroom_lanzar.avisar_a_la_tanda({tid: {
            "accion": "soltar", "donde": "Claude en la nube", "medio": L.MEDIO, "solo_si_libre": True}},
            quien="carril-claude")
    except Exception:  # noqa: BLE001
        return []


def _potenciado():
    """(1103 · U) ¿Alex potenció el carril desde «Buscar más capacidad» (`potenciar_capacidad.py`)?"""
    try:
        import potenciar_capacidad as PC

        return PC.activo("claude-nube")
    except Exception:  # noqa: BLE001 — sin el módulo, el ritmo de siempre
        return False


def _plan(credito, ahora):
    """(NIV1222A) (nivel, motivo del freno) si, sin crédito de nube, el nivelador deja lanzar con el uso del plan."""
    if L.cupo_nube(credito, ahora, 0)[0]:
        return None, ""
    try:
        import nivelador_claude

        nivel = nivelador_claude.ajustes()
        if not (nivel and nivel["activo"] and nivel["nube_vivas"]):
            return None, ""
        puede, motivo = nivelador_claude.claude_puede()
        return (nivel, "") if puede else (None, motivo)
    except Exception:  # noqa: BLE001 — sin nivelador, solo con crédito
        return None, ""


def _preguntar(detalle, gasto):
    """(1103 · U) Deja la pregunta «¿potenciar?» para la próxima vez que Alex pulse «Buscar más capacidad»."""
    try:
        import potenciar_capacidad as PC

        PC.anotar_pregunta("claude-nube", detalle, gasto)
    except Exception:  # noqa: BLE001
        pass


def lanzar(ids=None, modelo=None, seco=False, auto=False, maximo=None, ahora=None,
           lanzador=lanzador_real, decir=print, fuera_de_otros=None, sesion_cli=None, asuntos=None):
    """Lanza las tareas pedidas (o las que elige `--auto`). Devuelve las filas anotadas.

    (2026-11-02, SUP0211S) En automático, antes de elegir nada se pregunta si el CLI tiene sesión de
    claude.ai (`sesion_cli`; por defecto `claude auth status` con el lanzador de verdad): `buscar_capacidad`
    llama a `lanzar --auto` sin pasar por `ciclo`. A mano (`--ids`) no se pregunta."""
    ahora = time.time() if ahora is None else ahora
    reg = leer_registro()
    progreso = traer_nube._progreso()
    pot = _potenciado()
    tope = max(max_vivas(), L.MAX_VIVAS_POTENCIADO) if pot else max_vivas()
    dia_tope = max(max_dia(), L.MAX_DIA_POTENCIADO) if pot else max_dia()
    vivas = L.sesiones_vivas(reg, progreso)
    historial = leer_historial()
    credito = dict(_leer_json(CREDITO, {}) or {})
    credito["restante_usd"] = L.restante_estimado(credito, historial)
    nivel, freno = _plan(credito, ahora)
    if nivel:
        tope, dia_tope = nivel["nube_vivas"], nivel["nube_dia"]
    ok, motivo, hoy = L.cupo_nube(credito, ahora, vivas, max_vivas=tope, potenciado=pot, plan=bool(nivel))
    if not ok:
        decir("sin cupo: %s" % (freno or motivo))
        return []
    inicio = inicio_del_dia(ahora)
    lanzadas_hoy = L.lanzadas_desde(historial, inicio)
    gastado = L.gastado_desde(historial, inicio)
    lista = colas()
    if auto:
        if sesion_cli is None and lanzador is lanzador_real:
            sesion_cli = sesion_cli_real
        if sesion_cli is not None:
            sin = L.motivo_sin_sesion(sesion_cli())
            if sin:
                decir("no lanzo en automático: %s" % sin)
                return []
        import repartir_nube as RN  # noqa: PLC0415

        # Un solo repartidor a la vez (el mismo cerrojo que la nube y el A1): se elige y se
        # marca «reasignada · claude-nube» dentro; los lanzamientos (hasta 90 s cada uno), fuera.
        with RN.CerrojoReparto():
            progreso = traer_nube._progreso()
            fuera = fuera_de_otros() if fuera_de_otros else fuera_por_otros_medios(
                lista, progreso, toda_la_tanda=bool(nivel and nivel.get("nube_tanda")))
            if fuera is None:
                decir("no lanzo en automático: sin la foto de la tanda de la Mac")
                return []
            cands = [c for c in L.candidatas(lista, progreso, reg, historial, ahora) if str(c[0].get("id")) not in fuera]
            if asuntos is None and lanzador is lanzador_real:
                asuntos = asuntos_main_real
            commits = asuntos() if asuntos else None
            if commits:
                depende_de, listas = L.dependencias_de(lista), []
                for c in cands:
                    tid = str(c[0]["id"])
                    faltan = L.faltan_en_github(depende_de.get(tid), progreso, *commits)
                    if faltan:
                        decir("%s: espera a que se publique %s (la sesión clona GitHub)" % (tid, ", ".join(faltan)))
                    else:
                        listas.append(c)
                cands = listas
            # (1103 · U) Potenciado: el presupuesto de hoy es lo gastado MÁS todo lo que queda sobre la reserva.
            plan = L.elegir_auto(cands, vivas, tope, (hoy + gastado) if pot else hoy, gastado, maximo,
                                 lanzadas_hoy=lanzadas_hoy, max_dia=dia_tope)
            if plan and not seco:
                traer_nube._actualizar_progreso({str(t.get("id")): {
                    "estado": L.ESTADO_PRESTADA, "medio": L.MEDIO,
                    "nota": "reservada por el carril en la nube (lanzando la sesión)"} for t, _c, _m, _x in plan})
        if not plan:
            decir("nada que lanzar: %d candidatas, %d/%d vivas, %.2f de %.2f $ gastados hoy, %d de %d lanzamientos hoy"
                  % (len(cands), vivas, tope, gastado, hoy, lanzadas_hoy, dia_tope))
            if not pot and not nivel:
                pregunta = L.pregunta_ritmo(len(cands), vivas, tope, hoy, gastado, lanzadas_hoy, dia_tope,
                                            L.cupo_nube(credito, ahora, 0, max_vivas=99, potenciado=True)[2])
                if pregunta:
                    _preguntar(*pregunta)
    else:
        plan = []
        for tid in ids or []:
            t, cola = buscar_tarea(tid, lista)
            if t is None:
                decir("%s: no está en ninguna cola de %s" % (tid, traer_nube.OLAS))
                continue
            if L._prestada(progreso, tid):
                decir("%s: ya está en el carril en la nube; no la lanzo dos veces" % tid)
                continue
            if tid in L.bloqueadas_por_historial(historial, ahora):
                decir("%s: ya se lanzó en las últimas %d h (o %d veces): no la relanzo"
                      % (tid, L.REPETIR_TRAS_H, L.MAX_LANZAMIENTOS_TAREA))
                continue
            m = modelo or L.modelo_para(t, progreso.get(tid))
            plan.append((t, cola, m, L.coste_estimado(m)))
    hechas = []
    for t, cola, m, _ in plan:
        ok, motivo, _ = L.cupo_nube(credito, ahora, vivas, max_vivas=tope, potenciado=pot, plan=bool(nivel))
        if not ok:
            decir("paro: %s" % motivo)
            break
        fila = _lanzar_una(t, cola, m, ahora, seco, lanzador, decir, reservada=auto)
        if fila:
            hechas.append(fila)
            vivas += 1
    return hechas


def seguir(aplicar=False, ahora=None, ramas=ramas_remotas_real, traer=traer_real, decir=print):
    """Mira qué sesiones dejaron su rama y, con `aplicar`, trae, devuelve u olvida."""
    ahora = time.time() if ahora is None else ahora
    reg = leer_registro()
    progreso = traer_nube._progreso()
    acciones = L.seguir(reg, ramas(), progreso, ahora, gracia_h=GRACIA_H)
    por_tarea = {str(s["tarea"]): s for s in L.abiertas(reg)}
    # (2026-10-23) Prestadas sin sesión abierta en el registro: nadie las devolvería nunca.
    for tid in L.huerfanas(progreso, reg):
        acciones.setdefault(tid, "devolver")
        por_tarea.setdefault(tid, {"tarea": tid, "url": "sin sesión en el registro", "t": 0})
    for tid, accion in sorted(acciones.items()):
        decir("%-9s %-14s %s" % (accion, tid, por_tarea[tid].get("url", "")))
    if not aplicar or not acciones:
        return acciones
    cambios = {}
    for tid, accion in acciones.items():
        s = por_tarea[tid]
        if accion == "traer":
            cambios[tid] = {"estado": "pendiente", "medio": "", "nota": "traída del carril en la nube (%s)" % s.get("url")}
        elif accion == "reservar":
            cambios[tid] = {"estado": L.ESTADO_PRESTADA, "medio": L.MEDIO,
                            "nota": "sigue en el carril en la nube (%s)" % s.get("url")}
            if ramas is ramas_remotas_real:
                soltar_de_la_mac(tid)
        elif accion == "parada":
            cambios[tid] = {"estado": "pendiente", "medio": "",
                            "nota": "la sesión en la nube no pudo empezar (%s)" % s.get("url")}
            marcar_parada(s.get("sesion"))
        elif accion == "devolver":
            horas = int((ahora - float(s.get("t") or 0)) // 3600) if s.get("t") else None
            cambios[tid] = {"estado": "pendiente", "medio": "",
                            "nota": ("devuelta del carril en la nube: sin rama tras %d h (sesión %s)" % (horas, s.get("url")))
                            if horas is not None else "devuelta del carril en la nube: prestada sin sesión viva en el registro"}
    if cambios:
        traer_nube._actualizar_progreso(cambios)
    if any(a == "traer" for a in acciones.values()):
        rc, cola = traer()
        decir("traer_nube revisar --aplicar → %s" % ("bien" if rc == 0 else "salió con %s" % rc))
    reg = leer_registro()
    nuevas = []
    for s in reg["sesiones"]:
        tid = str(s.get("tarea"))
        accion = acciones.get(tid) if not s.get("final") else None
        if accion == "olvidar":
            continue
        if accion in ("traer", "parada", "devolver"):
            s = dict(s, final={"traer": "traida", "parada": "parada"}.get(accion, "devuelta"), t_final=ahora)
        nuevas.append(s)
    reg["sesiones"] = nuevas
    _escribir_json(REGISTRO, reg)
    return acciones


def ciclo(ahora=None, ramas=ramas_remotas_real, traer=traer_real, lanzador=lanzador_real, decir=print,
          sesion_cli=None):
    """Lo que corre launchd cada 15 min: traer lo que llegó y llenar los huecos.

    (2026-11-02, SUP0211M) Antes de lanzar con el CLI de verdad se pregunta si tiene sesión de
    claude.ai (`sesion_cli`, por defecto `claude auth status`): sin ella no se presta ninguna tarea."""
    seguir(aplicar=True, ahora=ahora, ramas=ramas, traer=traer, decir=decir)
    motivo = pausada()
    if motivo:
        decir("carril en la nube en pausa: %s (no lanzo)" % motivo)
        return []
    if sesion_cli is None and lanzador is lanzador_real:
        sesion_cli = sesion_cli_real
    texto = sesion_cli() if sesion_cli is not None else None
    sin = L.motivo_sin_sesion(texto) if texto is not None else None
    if sin:
        decir("carril en la nube sin lanzar: %s" % sin)
        return []
    # Ya se preguntó: `lanzar` no vuelve a llamar a `claude auth status`.
    return lanzar(auto=True, ahora=ahora, lanzador=lanzador, decir=decir,
                  sesion_cli=(lambda: texto) if texto is not None else None)


def ver(ahora=None):
    ahora = time.time() if ahora is None else ahora
    reg = leer_registro()
    progreso = traer_nube._progreso()
    historial = leer_historial()
    credito = dict(_leer_json(CREDITO, {}) or {})
    declarado = credito.get("restante_usd")
    credito["restante_usd"] = L.restante_estimado(credito, historial)
    vivas = L.sesiones_vivas(reg, progreso)
    nivel, _freno = _plan(credito, ahora)
    tope = nivel["nube_vivas"] if nivel else max_vivas()
    ok, motivo, hoy = L.cupo_nube(credito, ahora, vivas, max_vivas=tope, plan=bool(nivel))
    hoy = None if nivel else hoy
    sesiones = []
    for s in L.abiertas(reg):
        tid = str(s["tarea"])
        e = progreso.get(tid) if isinstance(progreso, dict) and isinstance(progreso.get(tid), dict) else {}
        estado = e.get("estado") if isinstance(e, dict) else "pendiente"
        medio = e.get("medio") if isinstance(e, dict) else "-"
        sesiones.append({"tarea": tid, "url": s.get("url"), "modelo": s.get("modelo"),
                         "horas": round((ahora - float(s.get("t") or 0)) / 3600, 1),
                         "estado": "%s · %s" % (estado or "pendiente", medio or "-")})
    inicio = inicio_del_dia(ahora)
    return {"restante_usd": credito.get("restante_usd"), "restante_declarado_usd": declarado,
            "lanzadas_hoy": L.lanzadas_desde(historial, inicio), "max_dia": nivel["nube_dia"] if nivel else max_dia(),
            "gastado_hoy_usd": L.gastado_desde(historial, inicio), "vence": credito.get("vence"),
            "presupuesto_hoy_usd": hoy, "puede_lanzar": ok, "motivo": motivo, "vivas": vivas,
            "max_vivas": tope, "pausa": pausada(), "sesiones": sesiones}


def _valor(argv, nombre):
    if nombre in argv:
        i = argv.index(nombre)
        if i + 1 < len(argv):
            return argv[i + 1]
    return None


def main(argv: list[str]):
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    sub = ap.add_subparsers(dest="orden", required=True)

    lan = sub.add_parser("lanzar", help="lanza una sesión de Claude en la nube por tarea")
    lan.add_argument("--ids", help="ids separados por comas")
    lan.add_argument("--modelo", default=MODELO_DEFECTO)
    lan.add_argument("--seco", action="store_true", help="hace todo menos lanzar y marcar")
    lan.add_argument("--auto", action="store_true", help="elige y lanza candidatas automáticamente")
    lan.add_argument("--max", type=int, help="máximo de lanzamientos en modo --auto")

    seg = sub.add_parser("seguir", help="mira las ramas de la nube y trae, devuelve u olvida")
    seg.add_argument("--aplicar", action="store_true", help="trae de verdad (sin esto solo informa)")

    cic = sub.add_parser("ciclo", help="traer + lanzar --auto (lo corre launchd cada 15 min)")

    ver_p = sub.add_parser("ver", help="crédito, presupuesto de hoy y sesiones vivas")
    ver_p.add_argument("--json", action="store_true")

    a = ap.parse_args(argv[1:])
    if a.orden == "lanzar":
        ids = [x.strip() for x in (a.ids or "").split(",") if x.strip()]
        if not a.auto and not ids:
            print("lanzar necesita --ids A,B o --auto")
            return 2
        lanzar(ids=ids, modelo=a.modelo, seco=a.seco, auto=a.auto, maximo=a.max)
        return 0
    if a.orden == "seguir":
        seguir(aplicar=a.aplicar)
        return 0
    if a.orden == "ciclo":
        print(time.strftime("── ciclo %Y-%m-%d %H:%M:%S"))
        ciclo()
        return 0
    if a.orden == "ver":
        v = ver()
        if a.json:
            print(json.dumps(v, ensure_ascii=False, indent=1))
            return 0
        print("Crédito: ~%s $ estimado (declarado %s $, vence %s) · hoy %.2f de %s · %d de %d lanzamientos · %d/%d vivas · %s"
              % (v["restante_usd"], v["restante_declarado_usd"], v["vence"], v["gastado_hoy_usd"],
                 "uso del plan" if v["presupuesto_hoy_usd"] is None else "%.2f $" % v["presupuesto_hoy_usd"],
                 v["lanzadas_hoy"], v["max_dia"], v["vivas"], v["max_vivas"], v["motivo"]))
        if v["pausa"]:
            print("En pausa: %s" % v["pausa"])
        for s in v["sesiones"]:
            print("  %-14s %-16s %5.1f h  %-24s %s" % (s["tarea"], s["modelo"], s["horas"], s["estado"], s["url"]))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
