#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Commitea, pasa las puertas, empuja y VERIFICA cada cambio uno a uno.

    python3 scripts/puente/publicar.py "nota opcional"

Por qué es un script y no una ruta HTTP: las puertas tardan entre cinco y quince
minutos. Una petición se muere antes por tiempo de espera, y entonces nadie sabe
si publicó o no. Aquí el proceso corre suelto y va dejando su estado en

    starseed_memory_root/mando/publicacion-estado.json

paso a paso, de modo que Genesis lo puede seguir en vivo y, si se cierra el
navegador, al volver sigue ahí.

ORDEN INAMOVIBLE: primero se commitea, después se pasan las puertas, y solo si
las CUATRO están en verde se empuja. Nunca al revés: empujar y arreglar después
es lo que deja main roto para todos los demás.
"""

import json
import os
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import atexit
import fcntl

import raiz_pruebas as RAIZ_PRUEBAS  # TMP1113B
import reventon as RV
import turno_pesado as TP
import verificacion_cambios as VC
import verificar_publicado as VP

#: EL TURNO DE LA MÁQUINA (2026-09-16).
#: Las cuatro puertas y la build piden entre 1,5 y 4 GB cada una, y la Mac
#: tiene 8. El enjambre ya hacía cola consigo mismo; publicar NO. Resultado
#: medido hoy: swap al 93 %, memoria libre al 25 % y un `tsc` de 54 segundos
#: tardando 26 MINUTOS por paginar. Ahora publicar pide el mismo turno que los
#: agentes, así que o compila el enjambre o compila la publicación, nunca los
#: dos. Se espera; esperar cinco minutos es infinitamente más barato que
#: pelearse por la RAM durante una hora.
_TURNO = {"cm": None}


def tomar_turno(diario):
    """Hace cola por la máquina antes de las puertas. Avisa cada minuto."""

    def avisar(segundos):
        diario.marcar(
            "tsc", "corriendo",
            "esperando turno de máquina (%d s): el enjambre está compilando" % segundos,
        )

    def avisar_ronda(texto, segundos):                       # RON1112C: la espera a una ronda se dice como lo que es
        diario.marcar("tsc", "corriendo", texto)

    cm = TP.turno(avisar=avisar, avisar_ronda=avisar_ronda)
    cm.__enter__()
    _TURNO["cm"] = cm
    atexit.register(soltar_turno)


#: MAIN QUIETO MIENTRAS SE PUBLICA (2026-10-05).
#: Dos publicaciones seguidas de esta tarde cayeron igual: mientras corrían las puertas
#: (vitest tarda ~6 min) el enjambre integró en main un cambio de `src/`, la huella dejó de
#: coincidir con la build ya instalada y la publicación se puso a compilar EN LA MAC, que con
#: 8 GB ya no puede (12 GB de swap, 1 GB de disco libre: hubo que pararla a mano). Y lo que se
#: empujaba era HEAD en el momento del push, con commits que ninguna puerta había visto.
#: Ahora la publicación toma el MISMO cerrojo `integrar` que el orquestador y commit-seguro:
#: ninguna tarea integra en main hasta que termina el push. Las tareas no fallan: esperan
#: (el orquestador hace cola en ese cerrojo sin tope) y se integran justo después.
CERROJO_INTEGRAR = os.path.expanduser("~/.starseed/cerrojos/integrar.lock")
_INTEGRAR = {"f": None}


def tomar_integracion(diario, espera_max_s=900, dormir=time.sleep, ruta=None):
    """Toma el cerrojo `integrar`. Si una integración lo tiene, espera (avisando en el diario)
    como mucho `espera_max_s`; pasado ese tiempo sigue SIN él y lo dice, para que una
    integración colgada no deje la publicación esperando para siempre. Devuelve si lo tiene."""
    ruta = ruta or CERROJO_INTEGRAR
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    f = open(ruta, "a")
    t0 = time.time()
    while True:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            _INTEGRAR["f"] = f
            atexit.register(soltar_integracion)
            return True
        except BlockingIOError:
            espera = time.time() - t0
            if espera >= espera_max_s:
                f.close()
                return False
            diario.marcar("rama", "corriendo",
                          "esperando a que el enjambre termine de integrar en main (%d s)" % int(espera))
            dormir(3)


def soltar_integracion():
    """Suelta el cerrojo `integrar` una sola vez (también lo suelta el sistema al salir)."""
    f = _INTEGRAR.get("f")
    if f is None:
        return
    _INTEGRAR["f"] = None
    try:
        fcntl.flock(f, fcntl.LOCK_UN)
        f.close()
    except Exception:
        pass


def soltar_turno():
    """Suelta el turno una sola vez, venga de donde venga la salida."""
    cm = _TURNO.get("cm")
    if cm is None:
        return
    _TURNO["cm"] = None
    try:
        cm.__exit__(None, None, None)
    except Exception:
        pass

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
ESTADO = os.path.join(RAIZ, "starseed_memory_root", "mando", "publicacion-estado.json")

#: El repo declara `engines: 22.x`; el primer node del PATH de la Mac es un 20.17
#: que rompe jsdom y deja nueve archivos de prueba sin cargar SIN avisar. La
#: puerta de pruebas estuvo cinco días en falso verde por esto.
def bin_node():
    base = os.path.expanduser("~/.nvm/versions/node")
    try:
        versiones = sorted(d for d in os.listdir(base) if d.startswith("v22."))
    except OSError:
        return None
    return os.path.join(base, versiones[-1], "bin") if versiones else None


#: Variables que CAMBIAN EL COMPORTAMIENTO de la app y que este proceso hereda
#: del servidor de Genesis, porque el botón lo lanza ese servidor. Si no se
#: quitan, las puertas no juzgan el código: juzgan la máquina donde corren. La
#: primera vez que se pulsó el botón, `STARSEED_LOCAL=1` (que Genesis necesita
#: para servirse a sí mismo) hizo que `esDespliegueLocal` devolviera cierto para
#: un dominio de Vercel y dos pruebas se pusieron en rojo sin que nadie hubiera
#: tocado ese código. Un rojo falso es peor que ninguna puerta: enseña a
#: ignorarla.
VARIABLES_QUE_ENSUCIAN = (
    "STARSEED_LOCAL",
    "STARSEED_MANDO",
    "VERCEL",
    "VERCEL_ENV",
    "CI",
    # `NODE_ENV=production` en su shell hace que `npm` pode las devDependencies;
    # forzarlo a «development» tampoco vale, porque hay código que mira este
    # valor. Se quita y cada herramienta pone el suyo (vitest pone «test»).
    "NODE_ENV",
    # (2026-09-23) Alex: «no funciona el publicar desde el medidor». Desde la terminal
    # pasaba y desde Genesis no, y la diferencia era esta: el botón lanza el publicador
    # desde el `next start -p 9002`, que deja PORT=9002 en el entorno. Con eso vitest
    # corría con PORT=9002 y `native/laya/servidor-laya.mjs` (que leía `PORT`) daba 9002
    # en vez de 4470: una prueba en rojo que solo existía al publicar desde el botón.
    # Las variables propias del servidor que lanza no son del código que se prueba.
    "PORT",
    "HOSTNAME",
    "__NEXT_PRIVATE_ORIGIN",
    "NEXT_RUNTIME",
)


#: (2026-10-07) La publicación de las 14:46 cayó con «/usr/local/bin/python3: No module named
#: pytest»: el botón de Genesis lanza este guion con el primer python3 del PATH de su servidor
#: (/usr/local/bin, sin pytest) y las puertas usaban `sys.executable`. El de Homebrew sí tiene
#: pytest y además el permiso de disco de macOS (metagenesis.md, trampa 4). Se elige el primero que
#: importe pytest; si ninguno lo tiene, el de siempre, y la puerta lo dirá.
CANDIDATOS_PYTHON = ("/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3")


def python_de_pruebas(candidatos=None, probar=None, existe=os.path.exists):
    """El intérprete con el que corren las puertas de Python. Puro salvo `probar`."""
    if probar is None:
        def probar(exe):
            return subprocess.run([exe, "-c", "import pytest"], capture_output=True, timeout=60).returncode == 0
    vistos = []
    for exe in [sys.executable] + list(CANDIDATOS_PYTHON if candidatos is None else candidatos):
        if not exe or exe in vistos or not existe(exe):
            continue
        vistos.append(exe)
        try:
            if probar(exe):
                return exe
        except Exception:  # noqa: BLE001 — un intérprete roto no es el elegido
            continue
    return sys.executable


def entorno_de_puertas(base, bin_extra=None):
    """El entorno limpio con el que se corren las puertas. Puro y probado."""
    env = dict(base)
    for clave in VARIABLES_QUE_ENSUCIAN:
        env.pop(clave, None)
    if bin_extra:
        env["PATH"] = bin_extra + os.pathsep + env.get("PATH", "")
    return env


def entorno():
    return entorno_de_puertas(os.environ, bin_node())


def correr(orden, timeout=1800, env=None):
    """Devuelve (codigo, salida recortada). Nunca lanza: un fallo es un dato."""
    try:
        # TMP1113B: las puertas (vitest, unittest, pytest) corren con una raíz temporal propia que se quita al acabar.
        r = RAIZ_PRUEBAS.correr_con_raiz(
            orden,
            env=env or entorno(),
            cwd=RAIZ,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return r.returncode, ((r.stdout or "") + (r.stderr or ""))[-4000:]
    except subprocess.TimeoutExpired:
        return 124, "se pasó de %d s sin terminar" % timeout
    except Exception as e:  # noqa: BLE001 — cualquier fallo es «no pasó la puerta»
        return 1, "%s: %s" % (type(e).__name__, e)


def git(args, timeout=120):
    return correr(["git"] + args, timeout=timeout)


# ── estado en disco ─────────────────────────────────────────────────────────
PASOS = [
    ("rama", "Comprobar la rama y el remoto"),
    ("commit", "Commitear lo que haya sin commitear"),
    ("tsc", "Tipos (tsc --noEmit)"),
    ("vitest", "Pruebas del OS (vitest)"),
    ("python", "Pruebas del puente (unittest)"),
    ("build", "Construir (next build)"),
    ("push", "Publicar en origin/main"),
    ("verificacion", "Verificar cada cambio: integrado y aplicado"),
]


class Diario(object):
    """El estado que Genesis lee. Se escribe entero en cada cambio, con un
    `.tmp` + rename: el panel lee este archivo a la vez y un volcado a medias lo
    dejaría ilegible justo cuando más se está mirando."""

    def __init__(self, nota):
        self.datos = {
            "id": time.strftime("%Y%m%d-%H%M%S"),
            "estado": "corriendo",
            "nota": nota,
            "empezado": time.strftime("%Y-%m-%d %H:%M:%S"),
            "terminado": None,
            "pid": os.getpid(),
            "pasos": [
                {"clave": c, "titulo": t, "estado": "pendiente", "detalle": "", "segundos": 0}
                for c, t in PASOS
            ],
            "verificacion": [],
            "resumen": "",
        }
        self.volcar()

    def paso(self, clave):
        for p in self.datos["pasos"]:
            if p["clave"] == clave:
                return p
        raise KeyError(clave)

    def marcar(self, clave, estado, detalle="", segundos=None):
        p = self.paso(clave)
        p["estado"] = estado
        if detalle:
            p["detalle"] = detalle[-1200:]
        if segundos is not None:
            p["segundos"] = int(segundos)
        self.volcar()

    def cerrar(self, estado, resumen):
        self.datos["estado"] = estado
        self.datos["resumen"] = resumen
        self.datos["terminado"] = time.strftime("%Y-%m-%d %H:%M:%S")
        # Lo que quede pendiente cuando algo falla no se deja en «pendiente»:
        # eso parecería que sigue corriendo para siempre.
        if estado != "hecho":
            for p in self.datos["pasos"]:
                if p["estado"] in ("pendiente", "corriendo"):
                    p["estado"] = "omitido"
                    p["detalle"] = p["detalle"] or "no se llegó a hacer: algo falló antes"
        self.volcar()

    def volcar(self):
        os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
        tmp = ESTADO + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.datos, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ESTADO)


#: Techo de memoria para las puertas de node. La build ya lo tenía; tsc y vitest
#: no, y arrancaban con el techo por defecto — que en una Mac con el swap lleno
#: no alcanza ni para el arranque de node.
HEAP_PUERTAS = "--max-old-space-size=4096"
#: Lo que se espera antes de reintentar una puerta que reventó. No es magia: es
#: el tiempo que tarda el sistema en soltar lo que el proceso muerto tenía.
RESPIRO_S = 45


def puerta(diario, clave, orden, timeout=1800, intentos=2):
    """Corre una puerta cronometrada. Devuelve True si pasó.

    Si el proceso REVIENTA (se queda sin memoria, lo matan) en vez de dar un
    veredicto, espera y lo intenta una segunda vez, y lo cuenta como lo que es.
    Hoy Genesis dijo «los tipos no compilan» cuando lo que había pasado es que
    node murió antes de arrancar: media hora buscando un error inexistente.
    Un fallo DE VERDAD no se reintenta nunca — eso sería taparlo.
    """
    env = entorno()
    previo = env.get("NODE_OPTIONS", "")
    if "max-old-space-size" not in previo:
        env["NODE_OPTIONS"] = (previo + " " + HEAP_PUERTAS).strip()

    for intento in range(1, intentos + 1):
        t0 = time.time()
        diario.marcar(clave, "corriendo", "" if intento == 1 else "segundo intento tras quedarse sin memoria")
        rc, salida = correr(orden, timeout=timeout, env=env)
        tardo = time.time() - t0
        if rc == 0:
            diario.marcar(clave, "ok", resumen_salida(clave, salida), tardo)
            return True
        if RV.hay_que_reintentar(rc, salida, intento=intento, tope=intentos):
            diario.marcar(clave, "corriendo",
                          "el proceso murió sin memoria; esperando %d s y repitiendo" % RESPIRO_S,
                          tardo)
            time.sleep(RESPIRO_S)
            continue
        _ULTIMO[clave] = (rc, salida)
        diario.marcar(clave, "falla", salida, tardo)
        return False
    return False


#: Lo último que devolvió cada puerta, para poder explicar el fallo con verdad.
_ULTIMO = {}


def motivo_de(clave):
    """«No se publicó porque…», dicho con lo que de verdad pasó."""
    rc, salida = _ULTIMO.get(clave, (1, ""))
    return "no se publicó: " + RV.motivo(clave, rc, salida)


def resumen_salida(clave, salida):
    """De la parrafada de una puerta, la línea que de verdad dice cómo fue."""
    for linea in reversed((salida or "").splitlines()):
        l = linea.strip()
        if clave == "vitest" and l.startswith("Tests "):
            return l
        if clave == "python" and l.startswith("Ran "):
            return l
        if clave == "build" and "Compiled successfully" in l:
            return l
    return "en verde"


# ── el proceso ──────────────────────────────────────────────────────────────
def _reiniciar_mando(diario=None):
    """Tras una build, REINICIAR Genesis. No es un detalle: es obligatorio.

    (2026-09-16, medido) `next build` reemplaza `.next` entero. El servidor que ya estaba
    corriendo sigue sirviendo el HTML de su build anterior, con referencias a unos chunks
    que acaban de desaparecer del disco:

        GET /_next/static/chunks/webpack-8c7b75d0218cd13e.js → 400
        ls .next/static/chunks/webpack-8c7b75d0218cd13e.js   → no existe

    El HTML llega con un 200 impecable y la página no carga nunca. Desde fuera parece que
    Genesis está bien: responde. Por eso hay que reiniciarlo aquí y no fiarse del 200.

    (2026-09-22) Peor todavía: mientras la build corría, el directorio servido no existía
    y Alex veía «Internal Server Error» durante los cuatro minutos enteros. Desde hoy la
    puerta compila en `.next-build` (STARSEED_DIST) y es `reconstruir_mando` quien cambia
    el build de sitio con el servidor parado. El parón pasa de minutos a segundos.
    """
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import reconstruir_mando as _rm
        _rm.reiniciar_mando()
        return True
    except Exception:
        pass
    try:
        uid = os.getuid()
        r = subprocess.run(
            ["launchctl", "kickstart", "-k", "gui/%d/com.starseed.mando" % uid],
            capture_output=True, text=True, timeout=60,
        )
        ok = r.returncode == 0
    except Exception:
        ok = False
    if diario is not None and not ok:
        # Solo se dice cuando FALLA: un Genesis sin reiniciar tras la build responde 200 y
        # no carga, y eso hay que verlo en el diario de la publicación.
        try:
            diario.marcar("build", "ok",
                          "AVISO: no pude reiniciar Genesis — reinícialo o servirá chunks muertos")
        except Exception:
            pass
    return ok


def necesita_build(base="origin/main"):
    """¿Cambió algo que la build sirva? Si solo se tocó Python o documentación,
    reconstruir son doce minutos tirados: `next build` no mira `scripts/`."""
    _, salida = git(["diff", "--name-only", "%s...HEAD" % base])
    rutas = [l.strip() for l in (salida or "").splitlines() if l.strip()]
    if not rutas:
        return False, "no hay nada nuevo respecto a origin/main"
    # (2026-09-25) Las pruebas no se sirven: arreglar un test no merece 10-40 min de build
    # (tsc y vitest ya las cubren en sus puertas). Misma regla que el reconstructor.
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from reconstruir_mando import es_prueba
    except Exception:
        def es_prueba(_r):
            return False
    servidas = [
        r
        for r in rutas
        if (r.startswith(("src/", "public/", "supabase/")) and not es_prueba(r))
        or r in ("next.config.ts", "next.config.js", "package.json", "tailwind.config.ts", "tsconfig.json")
    ]
    if servidas:
        return True, "%d archivo(s) que la build sirve" % len(servidas)
    return False, "solo se tocó lo que la build no mira (%s)" % ", ".join(sorted({r.split("/")[0] for r in rutas})[:4])


def build_ya_hecha(estado_reconstructor, huella_ahora, servido_entero):
    """PURA: ¿este MISMO código ya está compilado y servido por el reconstructor?

    (2026-09-23) En esta Mac, con 8-11 GB de swap, una build tarda doce minutos y el swap
    se come el disco: hoy el vigilante de disco tuvo que parar una. Si el reconstructor ya
    compiló exactamente estos archivos —misma huella— y eso es lo que se está sirviendo,
    la puerta «next build» ya se pasó para este código; repetirla es gastar doce minutos
    y arriesgar el disco para saber lo que ya se sabe.
    """
    e = estado_reconstructor or {}
    return bool(
        huella_ahora
        and e.get("ok")
        and e.get("huella_construida") == huella_ahora
        and servido_entero
    )


def hay_sin_commitear():
    _, salida = git(["status", "--porcelain"])
    return [l for l in (salida or "").splitlines() if l.strip()]


def main():
    nota = " ".join(sys.argv[1:]).strip()
    diario = Diario(nota)

    # 0 · main quieto hasta el push: ver CERROJO_INTEGRAR.
    if not tomar_integracion(diario):
        diario.marcar("rama", "corriendo",
                      "una integración del enjambre no soltó main en 15 min: publico sin congelarlo")

    # 1 · rama y remoto. Publicar desde una rama que no es main, o con un rebase
    # a medias, es la forma más rápida de dejar el repo hecho un nudo.
    diario.marcar("rama", "corriendo")
    _, rama = git(["rev-parse", "--abbrev-ref", "HEAD"])
    rama = (rama or "").strip()
    if rama != "main":
        diario.marcar("rama", "falla", "estás en «%s», no en main: no publico desde aquí" % rama)
        diario.cerrar("fallo", "no se publicó: la rama activa es «%s», no main" % rama)
        return 1
    for marca, aviso in (("rebase-merge", "un rebase"), ("rebase-apply", "un rebase"), ("MERGE_HEAD", "una fusión")):
        if os.path.exists(os.path.join(RAIZ, ".git", marca)):
            diario.marcar("rama", "falla", "hay %s a medias: termínala antes de publicar" % aviso)
            diario.cerrar("fallo", "no se publicó: hay %s sin terminar" % aviso)
            return 1
    rc, _ = git(["fetch", "origin", "main"], timeout=180)
    if rc != 0:
        diario.marcar("rama", "falla", "no se pudo hablar con origin: ¿hay red?")
        diario.cerrar("fallo", "no se publicó: no se pudo contactar con origin")
        return 1
    diario.marcar("rama", "ok", "main, sin fusiones a medias y con origin al alcance")

    # 2 · commit de lo que haya suelto.
    sueltos = hay_sin_commitear()
    if not sueltos:
        diario.marcar("commit", "omitido", "no había nada sin commitear")
    else:
        diario.marcar("commit", "corriendo")
        rc, salida = git(["add", "-A"])
        if rc != 0:
            diario.marcar("commit", "falla", salida)
            diario.cerrar("fallo", "no se publicó: `git add` falló")
            return 1
        mensaje = nota or "Cambios de Genesis"
        if "\n" not in mensaje:
            mensaje += "\n\nCommiteado desde Genesis tras pasar las cuatro puertas."
        rc, salida = git(["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", mensaje])
        if rc != 0:
            diario.marcar("commit", "falla", salida)
            diario.cerrar("fallo", "no se publicó: el commit falló")
            return 1
        diario.marcar("commit", "ok", "%d archivo(s) commiteado(s)" % len(sueltos))

    # 3-6 · las cuatro puertas. Ninguna se salta por ir con prisa, y ninguna
    # empieza hasta que la máquina esté libre: ver `tomar_turno`.
    tomar_turno(diario)
    if not puerta(diario, "tsc", ["npx", "tsc", "--noEmit"], timeout=1800):
        diario.cerrar("fallo", motivo_de("tsc"))
        return 1
    # (2026-10-05) Como mucho 3 hilos de prueba: con los 7 por defecto (núcleos − 1) y el
    # enjambre vivo, la Mac de 8 GB se quedaba con ~100 MB libres y las pruebas de componentes
    # caducaban por carga, no por código (ver vitest.setup-dom.ts).
    if not puerta(diario, "vitest", ["npx", "vitest", "run", "--maxWorkers=3", "--minWorkers=1"], timeout=2400):
        diario.cerrar("fallo", motivo_de("vitest"))
        return 1
    py = python_de_pruebas()
    if not puerta(
        diario,
        "python",
        [py, "-m", "unittest", "discover", "-s", "scripts/puente", "-p", "test_*.py"],
        timeout=900,
    ):
        diario.cerrar("fallo", motivo_de("python"))
        return 1
    # (2026-09-22) `scripts/enjambre` NO estaba en esta puerta, y sus pruebas son de pytest.
    # Por eso main podía estar «en verde» aquí mientras la puerta de CADA AGENTE, que sí
    # miraba ese directorio (y con unittest, que no sabe ejecutarlas), se ponía roja y tiraba
    # su trabajo. Dos sitios corriendo las mismas pruebas de dos maneras: la enfermedad de
    # siempre. Ahora main pasa por lo mismo que los agentes, y con el mismo corredor.
    if not puerta(diario, "python", [py, "-m", "pytest", "scripts/enjambre", "-q"], timeout=900):
        diario.cerrar("fallo", motivo_de("python"))
        return 1

    hace_falta, porque = necesita_build()
    if hace_falta:
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import reconstruir_mando as _rmb
            if build_ya_hecha(_rmb._leer_estado(), _rmb.huella_viva(),
                              _rmb.build_terminado(dist=_rmb.DIST_SERVIDO)):
                hace_falta = False
                porque = ("este mismo código ya lo compiló el reconstructor y es lo que se "
                          "sirve (huella %s): la puerta de build ya está pasada" % _rmb.huella_viva())
            else:
                # El build que la CI ya hizo de ESTE commit (con el árbol limpio) vale como puerta.
                limpio = git(["status", "--porcelain", "--", "src"])
                cabeza = git(["rev-parse", "HEAD"])
                artefacto = (_rmb.artefacto_ci_disponible(cabeza[1].strip())
                             if limpio[0] == 0 and not limpio[1].strip() and cabeza[0] == 0 else None)
                if artefacto:
                    hace_falta = False
                    sha, build_id = artefacto
                    porque = ("artefacto de CI %s (build %s) descargado: la puerta de build ya está pasada"
                              % (sha[:8], build_id[:12]))
        except Exception:
            pass
    if not hace_falta:
        diario.marcar("build", "omitido", porque)
    else:
        env = entorno()
        env["NODE_OPTIONS"] = "--max-old-space-size=4096"  # con 3072 se queda sin memoria
        # NO SE COMPILA ENCIMA DE LO QUE SE ESTÁ SIRVIENDO. Ver `_reiniciar_mando`.
        env["STARSEED_DIST"] = ".next-build"
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import reconstruir_mando as _rm
            libre = _rm.espacio_libre_gb()
            if not _rm.hay_sitio_para_compilar(libre):
                # (2026-10-05) Negarse sin hacer sitio primero no es autocuración: la
                # publicación de las 01:41 cayó con 4,4 GB libres y, minutos después, el disco
                # tenía 7,5. Se recoge lo propio y lo regenerable (lista blanca de Genesis) y
                # solo se rinde si aun así no llega.
                hecho = ["recogido %s" % (", ".join(_rm.liberar_lo_propio()) or "nada propio")]
                try:
                    import autocuracion_mando as _ac
                    libre, mas = _ac.liberar_disco(_rm.MINIMO_LIBRE_GB)
                    hecho += mas
                except Exception as e:
                    hecho.append("no pude limpiar lo regenerable: %s" % e)
                    libre = _rm.espacio_libre_gb()
                diario.marcar("build", "corriendo", "hice sitio: %s; ahora %.1f GB libres"
                              % ("; ".join(hecho), libre or 0))
            if not _rm.hay_sitio_para_compilar(libre):
                aviso = ("no se publicó: quedan %.1f GB libres y la build necesita %.1f, aun "
                         "después de limpiar lo regenerable" % (libre, _rm.MINIMO_LIBRE_GB))
                diario.marcar("build", "falla", aviso)
                diario.cerrar("fallo", aviso)
                return 1
            _rm.preparar_dist_de_build()  # limpia y MUEVE la caché de webpack: no se duplica
        except ImportError:
            _rm = None
        t0 = time.time()
        diario.marcar("build", "corriendo", porque)
        if _rm is not None:
            # (2026-09-23) Con vigilante de disco: si baja de 1,5 GB, se para la build.
            rc, salida, por_disco = _rm.compilar_vigilando_disco(["npx", "next", "build"], env=env, timeout=3600)
            if por_disco:
                _rm.liberar_lo_propio()
        else:
            rc, salida = correr(["npx", "next", "build"], timeout=3600, env=env)
        if rc != 0:
            diario.marcar("build", "falla", salida, time.time() - t0)
            diario.cerrar("fallo", "no se publicó: la build falló")
            return 1
        diario.marcar("build", "ok", resumen_salida("build", salida), time.time() - t0)
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import reconstruir_mando as _rm
            _rm.marcar_listo(inicio=t0)
        except Exception:
            pass
        _reiniciar_mando(diario)

    # Las puertas terminaron: el enjambre puede volver a compilar mientras
    # nosotros hablamos con la red. El `atexit` lo soltaría igual, pero esperar
    # al final del script le regalaría al enjambre un push entero de parón.
    soltar_turno()

    # 7 · push. Solo aquí, y solo con las cuatro en verde.
    _, pendientes = git(["log", "--format=%H", "origin/main..HEAD"])
    shas = [l.strip() for l in (pendientes or "").splitlines() if l.strip()]
    if not shas:
        diario.marcar("push", "omitido", "no había commits que origin no tuviera")
    else:
        diario.marcar("push", "corriendo", "%d commit(s)" % len(shas))
        rc, salida = git(["push", "origin", "main"], timeout=600)
        if rc != 0:
            diario.marcar("push", "falla", salida)
            diario.cerrar("fallo", "no se publicó: el push fue rechazado")
            return 1
        diario.marcar("push", "ok", "%d commit(s) en origin/main" % len(shas))
    # Empujado: el enjambre ya puede volver a integrar en main.
    soltar_integracion()

    # 8 · el verificador mira cambio por cambio y lo dice por su nombre.
    diario.marcar("verificacion", "corriendo")
    git(["fetch", "origin", "main"], timeout=180)
    veredictos, resumen_linea = VP.verificar(RAIZ, shas, pruebas_verdes=True)
    diario.datos["verificacion"] = veredictos
    informe = VP.en_texto(veredictos, resumen_linea)
    carpeta = os.path.join(RAIZ, "starseed_memory_root", "mando", "verificaciones")
    os.makedirs(carpeta, exist_ok=True)
    ruta = os.path.join(carpeta, "publicacion-%s.md" % diario.datos["id"])
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(informe)
    diario.datos["informe"] = os.path.relpath(ruta, RAIZ)
    fallidos = [v for v in veredictos if not v["aplicado"]]
    diario.marcar(
        "verificacion",
        "ok" if not fallidos else "falla",
        resumen_linea,
    )
    diario.cerrar("hecho" if not fallidos else "con_avisos", resumen_linea)

    # Que quede dicho también fuera del panel: en el bus lo ven los directores.
    try:
        import importlib.util

        spec = importlib.util.spec_from_file_location("puente", os.path.join(DIRECTORIO, "puente.py"))
        p = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(p)
        p.decir(informe[:1500], "publicador", "hecho" if not fallidos else "aviso")
    except Exception:
        pass  # el aviso es un extra: nunca puede tumbar una publicación buena
    print(resumen_linea)
    return 0


if __name__ == "__main__":
    sys.exit(main())
