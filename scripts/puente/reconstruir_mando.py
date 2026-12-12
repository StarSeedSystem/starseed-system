#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Reconstruye Genesis cuando su código cambia, sin que nadie lo pida.

POR QUÉ EXISTE (2026-09-22). Alex lleva días diciendo «pero aun no ha cambiado nada de lo
que te he pedido, todo sigue igual» delante de una pantalla que, efectivamente, seguía
igual — y no porque el arreglo no estuviera hecho, sino porque **Genesis se sirve con
`next start`, o sea de un build compilado**. Editar `src/` no cambia nada de lo que se ve:
hasta que alguien corre `next build` y reinicia el servicio, la pantalla enseña el código
de la última compilación. `arrancar-mando.sh` ya lo decía por escrito («'next start' sirve
el build compilado, así que compila primero»), y aun así nadie compilaba: el paso vivía en
la cabeza de quien editaba. Un arreglo que solo existe en el disco no está entregado.

Esto lo cierra: cada `INTERVALO_S` se mira una huella de las fuentes de la pantalla; si no
coincide con la del último build, se reconstruye CON EL TURNO DE LA MÁQUINA (para no
pelearse por la RAM con los agentes) y se reinicia el servicio de Genesis.

Lo que NO hace, a propósito:
  · No reconstruye por un cambio en Python ni en las colas: solo por lo que compila el
    build (`src/`, `public/`, configuración y dependencias).
  · No insiste con un build que ya falló con las MISMAS fuentes: esperaría volver a fallar
    igual, y un bucle de builds rojos deja la Mac de rodillas. Espera a que el código
    cambie (o a que pase `ESPERA_TRAS_FALLO_S`).
  · No interrumpe a nadie: el turno de la máquina se pide, no se arrebata.

  python3 scripts/puente/reconstruir_mando.py            # servicio
  python3 scripts/puente/reconstruir_mando.py --una-vez  # una pasada y salir
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
ESTADO = os.path.join(RAIZ, "starseed_memory_root", "mando", "reconstruccion.json")
#: Lo que escribe `publicar.py` paso a paso. Se lee para no compilar a la vez que él.
PUBLICACION = os.path.join(RAIZ, "starseed_memory_root", "mando", "publicacion-estado.json")
INTERVALO_S = int(os.environ.get("STARSEED_RECONSTRUIR_S", "180"))
ESPERA_TRAS_FALLO_S = int(os.environ.get("STARSEED_RECONSTRUIR_ESPERA_FALLO_S", "3600"))
#: (2026-09-25) Una build que paró el vigilante de DISCO no falló por las fuentes: falló por
#: la máquina. Esperar una hora a unas fuentes que están bien dejaba la pantalla vieja
#: (el arreglo del Exocortex se quedó 1 h sin servir tras liberar 2 GB). Se reintenta antes.
ESPERA_TRAS_DISCO_S = int(os.environ.get("STARSEED_RECONSTRUIR_ESPERA_DISCO_S", "600"))
SERVICIO = "com.starseed.mando"
#: Dónde compila quien no quiere tirar lo que se está sirviendo. Ver `next.config.ts`.
DIST_BUILD = os.environ.get("STARSEED_DIST_BUILD", ".next-build")
DIST_SERVIDO = ".next"
#: La escribe quien compiló, y solo si el compilador salió con 0. Ver `build_terminado`.
MARCA_LISTO = ".listo"
#: Por debajo de esto no se compila: `next build` muere con ENOSPC a mitad y deja basura.
MINIMO_LIBRE_GB = 5.0
#: (2026-09-23) Y DURANTE la build: si el disco baja de aquí, se para. Lo servido no se toca
#: —se compila aparte—, así que parar solo cuesta esa build; seguir podía costar la máquina.
#: Hoy hubo que pararla a mano DOS veces, con 124 MB libres, y el servicio de tokens ya se
#: había caído por ENOSPC. Con este vigilante, el umbral de entrada pudo bajar de 6,0 a 4,5:
#: la caché ya no se duplica (se mueve) y un fallo de cálculo ya no llena el disco.
#: (2026-09-25, MEDIDO) Con 4,9 GB libres al empezar, el swap se comió 3,4 GB y la build se
#: paró a los 363 s: la entrada sube a 5,0 (1,5 de margen + ~3,5 de lo que crece el swap).
MINIMO_DURANTE_GB = float(os.environ.get("STARSEED_MINIMO_DURANTE_GB", "1.5"))
#: Lo que de verdad entra en el build. `scripts/` y `starseed_memory_root/` NO están:
#: cambian cada minuto por el propio enjambre y reconstruirían la pantalla sin motivo.
#: (1104 · AH) Y `config/`: src/ importa sus JSON (tandas de la Librería, capas…) y entran en el build.
FUENTES = ("src", "public", "config")
#: (2026-09-25) También los .env: Next INCRUSTA las NEXT_PUBLIC_* en el paquete del
#: navegador al compilar. Cambiar de proyecto de Supabase en `.env.local` sin rehacer la
#: build dejaba la pantalla llamando al proyecto viejo (restringido) desde el navegador.
ARCHIVOS = ("package.json", "package-lock.json", "next.config.ts", "next.config.js",
            "tailwind.config.ts", "tsconfig.json", "postcss.config.mjs",
            ".env", ".env.local", ".env.production", ".env.production.local")
#: Ni el build ni la pantalla dependen de esto, y cambia constantemente.
#: (2026-09-25) Tampoco las pruebas: arreglar un test rehacía una build entera de 10-40 min.
IGNORADOS = (".next", "node_modules", "__pycache__", ".git", ".DS_Store", "__tests__", "__mocks__")
_PRUEBA = re.compile(r"\.(test|spec|stories)\.[cm]?[jt]sx?$")

#: (2026-10-31, IND1029) Artefacto del build del CI: nombre base para `gh run download`.
ARTIFACTO_CI = "genesis-next-"
#: (2026-10-31) Cuántos segundos esperar buscando artefactos del CI antes de compilar localmente.
ESPERA_ARTIFACTO_CI_S = int(os.environ.get("STARSEED_RECONSTRUIR_ARTIFACTO_CI_S", "60"))
#: Artefactos descargados exitosamente (sha → (t, huella)), para no repetir si el build es el mismo.
ARTIFACTOS_CI = {}


def artefacto_ci_disponible(huella, raiz=RAIZ, espera_s=ESPERA_ARTIFACTO_CI_S) -> tuple[str, str] | None:
    """PURA-ish: busca y descarga artefacto `genesis-next-<sha>` del CI.

    Usa `gh run download` para buscar runs del CI que subieron el artefacto.
    Devuelve (sha, build_id) si el artefacto existe y se descargó, o None si no.
    El artefacto se descarga a `.next-build` y se marca como listo.
    """
    t0 = time.time()
    ultima = None
    try:
        r = subprocess.run(
            ["gh", "run", "list", "--workflow", "ci.yml", "-L", "10", "--json", "headSha,status,artifacts"],
            cwd=raiz, capture_output=True, text=True, timeout=30
        )
        if r.returncode != 0:
            return None
        runs = json.loads(r.stdout or "[]")
        for run in sorted(runs, key=lambda x: x.get("headSha") or "", reverse=True):
            sha = run.get("headSha") or ""
            if not sha:
                continue
            if sha == ultima:
                break
            if sha in ARTIFACTOS_CI:
                t, h = ARTIFACTOS_CI[sha]
                if h == huella:
                    return (sha, h) if h else None
            artifacts = run.get("artifacts") or []
            for art in artifacts:
                art_name = art.get("name") or ""
                if art_name.startswith(ARTIFACTO_CI):
                    ultima = sha
                    break
            if ultima:
                break
    except Exception:
        return None
    if not ultima:
        return None
    rc, salida = subprocess.run(
        ["gh", "run", "download", "--", f"{ARTIFACTO_CI}{ultima[:8]}"],
        cwd=raiz, capture_output=True, text=True, timeout=120,
        env={**os.environ, "GH_TOKEN": os.environ.get("GITHUB_TOKEN", "")}
    )
    if rc != 0 and "not found" not in salida.lower():
        return None
    dist = os.path.join(raiz, DIST_BUILD)
    build_id_path = os.path.join(dist, "BUILD_ID")
    if not os.path.exists(build_id_path):
        return None
    with open(build_id_path, encoding="utf-8") as f:
        build_id = f.read().strip()
    if build_id == huella and huella in ARTIFACTOS_CI:
        return (ultima, build_id)
    marcar_listo(raiz=raiz, dist=DIST_BUILD, inicio=time.time())
    ARTIFACTOS_CI[huella] = (time.time(), build_id)
    return (ultima, build_id)


def es_prueba(ruta: str) -> bool:
    """PURA: ¿es una prueba (o historia) que la build no sirve? Vale para rutas del repo."""
    partes = ruta.replace("\\", "/").split("/")
    return any(p in ("__tests__", "__mocks__") for p in partes[:-1]) or bool(_PRUEBA.search(partes[-1]))


def huella_de(entradas) -> str:
    """PURA: la huella de un conjunto de archivos, como (ruta, mtime_ns, tamaño).

    Se ordena antes de resumir para que el orden en que el disco los devuelva no cambie la
    huella: si la huella variase sola, el servicio reconstruiría en cada pasada.
    """
    h = hashlib.sha256()
    for ruta, mtime, tam in sorted(entradas):
        h.update(("%s|%s|%s\n" % (ruta, mtime, tam)).encode("utf-8"))
    return h.hexdigest()[:16]


def _entradas(raiz=RAIZ):
    for nombre in ARCHIVOS:
        p = os.path.join(raiz, nombre)
        try:
            st = os.stat(p)
        except OSError:
            continue
        yield nombre, st.st_mtime_ns, st.st_size
    for carpeta in FUENTES:
        base = os.path.join(raiz, carpeta)
        for aqui, dirs, archivos in os.walk(base):
            dirs[:] = [d for d in dirs if d not in IGNORADOS]
            for a in archivos:
                if a in IGNORADOS or _PRUEBA.search(a):
                    continue
                p = os.path.join(aqui, a)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                yield os.path.relpath(p, raiz), st.st_mtime_ns, st.st_size


def huella_viva(raiz=RAIZ) -> str:
    return huella_de(_entradas(raiz))


def cuantas_mas_nuevas(mtime_build, entradas) -> int:
    """PURA: cuántas fuentes son más nuevas que el build que se está sirviendo.

    Esta es la pregunta de verdad —«¿lo que se ve es más viejo que el código?»— y se
    responde mirando el build, no un cuaderno de huellas. La ventaja es concreta: da igual
    QUIÉN compiló. `publicar.py` pasa `next build` como puerta antes de empujar, así que un
    build suyo deja la pantalla al día y este servicio ya no repite otro build de diez
    minutos detrás. `None` en `mtime_build` (no hay build) cuenta todo como más nuevo.
    """
    entradas = [e for e in entradas if e[0] not in GENERADOS_TRAS_BUILD]
    if mtime_build is None:
        return len(entradas)
    return sum(1 for _, mtime, _tam in entradas if mtime > mtime_build)


#: (2026-10-09) Archivos que se escriben JUSTO DESPUÉS de poner un build en su sitio
#: (`gen-version` sella public/version.json). Contarlos como «más nuevos que el build» hacía
#: que un build recién instalado se viera atrasado: Genesis decía «hay código nuevo sin
#: compilar» con el código exacto que acababa de compilar.
GENERADOS_TRAS_BUILD = frozenset({"public/version.json"})


def mtime_del_build(raiz=RAIZ):
    """El instante del build MÁS RECIENTE que hay en disco, servido o recién compilado.

    (2026-09-22) Desde que se compila aparte hay dos sitios: `.next` (lo que la pantalla
    está sirviendo) y `.next-build` (lo que acaba de salir del compilador y todavía no se
    ha puesto en su sitio). Mirar solo el servido haría recompilar una y otra vez lo que ya
    está hecho y esperando el cambio.
    """
    tiempos = []
    candidatos = ((DIST_SERVIDO, ("BUILD_ID", "build-manifest.json")),
                  # Del que aún no se sirve solo vale la marca: un `next build` a medias
                  # también tiene BUILD_ID, y contarlo daría «al día» con nada hecho.
                  (DIST_BUILD, (MARCA_LISTO,)))
    for dist, nombres in candidatos:
        for nombre in nombres:
            try:
                tiempos.append(os.stat(os.path.join(raiz, dist, nombre)).st_mtime_ns)
                break
            except OSError:
                continue
    return max(tiempos) if tiempos else None


def hay_sitio_para_compilar(libre_gb, minimo_gb=MINIMO_LIBRE_GB) -> bool:
    """PURA. (2026-09-22, medido) El disco de Alex estaba al 99 % y la build murió así:

        [Error: ENOSPC: no space left on device, open '.next-build/diagnostics/…']

    Compilar aparte cuesta un directorio más. Mejor decirlo antes que fallar a mitad.
    """
    if libre_gb is None:
        return True  # si no se puede medir, no se bloquea el trabajo
    return libre_gb >= minimo_gb


#: Código de salida de una build que CEDIÓ la máquina (no falló): EX_TEMPFAIL de sysexits.
RC_CEDIDA = 75


def compilar_vigilando_disco(orden, env=None, cwd=RAIZ, timeout=3600,
                             minimo_gb=None, cada_s=3.0, medir=None,
                             vigilar=None, cada_vigilar_s=30.0):
    """Corre la build y la PARA si el disco baja de `minimo_gb`.

    Devuelve (rc, salida_recortada, parada_por_disco). Se mata el GRUPO entero: `npx` lanza
    `next build` y este sus trabajadores, y matar solo al primero dejaba vivo al que llena
    el disco (visto hoy: un `next build` de 4,2 GB sobrevivió al kill de su padre).

    `vigilar` (opcional) devuelve un motivo para CEDER la máquina o None; se mira cada
    `cada_vigilar_s`. Si da motivo, la build se para y sale con `RC_CEDIDA`: no es un fallo
    del código. (2026-10-03, tras un reinicio: el reconstructor arrancó la build 6 s antes
    de que el vigilante relanzara el enjambre; el freno solo miraba al empezar y la build
    siguió con tres agentes encima: swap 6,9 GB y 2,1 GB de disco libre.)
    """
    import signal
    import tempfile
    minimo = MINIMO_DURANTE_GB if minimo_gb is None else minimo_gb
    medir = medir or (lambda: espacio_libre_gb(cwd))
    parada = None
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as log:
        p = subprocess.Popen(orden, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT,
                             start_new_session=True)
        empezo = time.time()
        vigilado = empezo
        cedida = None
        while p.poll() is None:
            libre = medir()
            if libre is not None and libre < minimo:
                parada = "disco"
                break
            if time.time() - empezo > timeout:
                parada = "tiempo"
                break
            if vigilar is not None and time.time() - vigilado >= cada_vigilar_s:
                vigilado = time.time()
                try:
                    cedida = vigilar()
                except Exception:
                    cedida = None
                if cedida:
                    parada = "cedida"
                    break
            time.sleep(cada_s)
        if parada:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError, OSError):
                pass
            p.wait()
        log.seek(0)
        salida = log.read()[-4000:]
    if parada == "disco":
        return 1, (salida + "\nPARADA: el disco bajó de %.1f GB libres en plena build; "
                   "se paró antes de llenarlo y lo que se sirve no se tocó" % minimo), True
    if parada == "tiempo":
        return 124, salida + "\nse pasó de %d s sin terminar" % timeout, False
    if parada == "cedida":
        return RC_CEDIDA, salida + "\nCEDIDA: %s" % cedida, False
    return p.returncode, salida, False


def liberar_lo_propio(raiz=RAIZ):
    """Tira lo que la compilación misma dejó y ya no sirve. Devuelve qué quitó.

    (2026-09-22) La publicación se paró con «quedan 4,0 GB libres y la build necesita 6,0»
    mientras en el disco había un `.next-anterior` de 532 MB y restos de `.next-build`: el
    guardia decía que no sin haber recogido primero lo suyo. Negarse es correcto; negarse
    sin mirar lo que uno mismo dejó tirado, no. La caché de webpack NO se toca aquí: es de
    quien está sirviendo y borrarla hace la siguiente compilación mucho más lenta.
    """
    quitados = []
    # (2026-09-23) La caché de webpack ahora viaja DENTRO de `.next-build` mientras se
    # compila. Si una build se quedó a medias, se devuelve antes de tirar los restos.
    if devolver_cache(raiz):
        quitados.append("(caché devuelta a %s)" % DIST_SERVIDO)
    for nombre in (".next-anterior", DIST_BUILD):
        ruta = os.path.join(raiz, nombre)
        if os.path.exists(ruta):
            subprocess.run(["rm", "-rf", ruta], check=False)
            quitados.append(nombre)
    return quitados


def espacio_libre_gb(raiz=RAIZ):
    """Gigas libres donde vive el repo, o None si no se puede medir."""
    try:
        e = os.statvfs(raiz)
        return (e.f_bavail * e.f_frsize) / (1024 ** 3)
    except (OSError, AttributeError):
        return None


def _webpack(raiz, dist):
    return os.path.join(raiz, dist, "cache", "webpack")


def devolver_cache(raiz=RAIZ) -> bool:
    """Si una build a medias se quedó con la caché de webpack, la devuelve al build servido.

    Devuelve True si movió algo. Se llama antes de limpiar `.next-build`: la caché es una
    sola y no se puede tirar con los restos de una compilación fallida.
    """
    en_build = _webpack(raiz, DIST_BUILD)
    servida = _webpack(raiz, DIST_SERVIDO)
    if not os.path.isdir(en_build) or os.path.isdir(servida):
        return False
    try:
        os.makedirs(os.path.dirname(servida), exist_ok=True)
        os.rename(en_build, servida)
        return True
    except OSError:
        return False


def preparar_dist_de_build(raiz=RAIZ) -> None:
    """Deja `.next-build` limpio y con la caché de webpack MOVIDA dentro (no copiada).

    (2026-09-23) Antes se CLONABA con `cp -Rc`: en APFS el clon es gratis… hasta que webpack
    reescribe sus paquetes, y los reescribe casi todos. Medido hoy: `.next-build` llegó a
    3,7 GB con la caché servida intacta al lado, el disco pasó de 6,6 GB libres a 124 MB en
    cuatro minutos y hubo que parar la build a mano antes de que el disco lleno tumbara
    todos los servicios (el de tokens ya se había caído así esta mañana).

    `next start` no lee `cache/webpack`: esa caché solo la usa `next build`. Así que se MUEVE
    —`rename` en el mismo disco: instantáneo y sin copiar un byte— y webpack, al reescribir
    un paquete, borra el viejo en vez de dejarlo duplicado. La caché de imágenes
    (`cache/images`) sí la usa el servidor, y esa no se toca.
    """
    devolver_cache(raiz)
    nuevo = os.path.join(raiz, DIST_BUILD)
    subprocess.run(["rm", "-rf", nuevo], check=False)
    servida = _webpack(raiz, DIST_SERVIDO)
    if not os.path.isdir(servida):
        return
    try:
        os.makedirs(os.path.join(nuevo, "cache"), exist_ok=True)
        os.rename(servida, _webpack(raiz, DIST_BUILD))
    except OSError as e:
        print("sin caché movida (%s): la build será más lenta" % type(e).__name__, flush=True)


def marcar_listo(raiz=RAIZ, dist=DIST_BUILD, inicio=None) -> None:
    """Deja constancia de que ese build terminó entero.

    (2026-09-23) `inicio` = cuándo EMPEZÓ la compilación. Las marcas del build (BUILD_ID,
    build-manifest.json y `.listo`) se fechan ahí, no al acabar: `next build` lee las
    fuentes al principio, así que lo que se edite DURANTE los 6-9 minutos de compilación
    no está dentro. Fechadas al final, esas ediciones quedaban «más viejas que el build» y
    el reconstructor decía «la pantalla está al día» para siempre (pasó con engine.ts:
    editado a las 21:53 de una build que empezó a las 21:49).
    """
    try:
        with open(os.path.join(raiz, dist, MARCA_LISTO), "w", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S"))
    except OSError:
        pass
    if inicio is None:
        return
    for nombre in (MARCA_LISTO, "BUILD_ID", "build-manifest.json"):
        try:
            os.utime(os.path.join(raiz, dist, nombre), (inicio, inicio))
        except OSError:
            pass


def build_terminado(raiz=RAIZ, dist=DIST_BUILD) -> bool:
    """¿Hay ahí un build ENTERO? Un `next build` a medias también tiene BUILD_ID.

    (2026-09-22) El reconstructor mira cada 180 s y `publicar.py` compila por su cuenta:
    sin esta marca los dos pueden cruzarse y poner en la pantalla un build a medio
    escribir —que es la misma enfermedad que veníamos a curar, con otro disfraz.
    """
    return (os.path.exists(os.path.join(raiz, dist, MARCA_LISTO))
            and os.path.exists(os.path.join(raiz, dist, "BUILD_ID")))


def id_del_build(raiz=RAIZ, dist=DIST_SERVIDO):
    """El identificador del build que hay en `dist/BUILD_ID`, o None si no hay."""
    try:
        with open(os.path.join(raiz, dist, "BUILD_ID"), encoding="utf-8") as f:
            return f.read().strip() or None
    except OSError:
        return None


def normalizar_dist(texto, de=DIST_BUILD, a=DIST_SERVIDO) -> str:
    """PURA: deja el manifiesto del build hablando del directorio donde acabó.

    `next start` lee su configuración de `next.config.ts`, no del manifiesto, así que esto
    no cambia cómo se sirve; pero un `required-server-files.json` que sigue diciendo
    `.next-build` después del cambio es una mentira escrita en disco, y de esas ya hemos
    tenido bastantes.
    """
    return texto.replace('"%s/' % de, '"%s/' % a).replace('"%s"' % de, '"%s"' % a)


def decidir_reinicio(build_id, build_servido):
    """PURA: (reiniciar: bool, motivo: str). Compilar no es servir.

    (2026-09-22) `next start` lee `.next` AL ARRANCAR. Cuando el build lo hace otro —
    `publicar.py` lo pasa como puerta antes de empujar— el disco queda al día y el servidor
    sigue sirviendo el build anterior hasta que alguien lo reinicia. Mirar solo «¿hay
    fuentes más nuevas que el build?» daría «al día» con la pantalla vieja delante: por eso
    también se compara el build compilado con el que Genesis tenía cuando arrancó.
    """
    if not build_id:
        return False, "no hay build que servir"
    if build_id == build_servido:
        return False, "Genesis ya sirve este build"
    return True, "hay un build más nuevo que el que sirve Genesis (%s)" % build_id[:12]


def publicacion_va_a_compilar(publicacion) -> bool:
    """PURA: ¿hay una publicación en marcha que todavía tiene que pasar `next build`?

    (2026-09-22) `publicar.py` compila como puerta obligatoria antes de empujar. Si este
    servicio se pone a compilar a la vez, los dos se turnan la máquina y la Mac se pasa
    veinte minutos haciendo dos veces el mismo build — medido: con los dos a la vez, un
    test de tiempos de la suite falló por falta de máquina, no por el código. Así que si la
    publicación va a compilar, aquí se espera: su build sirve, y después basta un reinicio.
    """
    if not isinstance(publicacion, dict):
        return False
    if str(publicacion.get("estado")) != "corriendo":
        return False
    for paso in publicacion.get("pasos") or []:
        if isinstance(paso, dict) and paso.get("clave") == "build":
            return str(paso.get("estado")) in ("pendiente", "corriendo")
    return False


def decidir(huella_actual, estado, ahora, espera_tras_fallo_s=ESPERA_TRAS_FALLO_S,
            mas_nuevas=None):
    """PURA: (reconstruir: bool, motivo: str).

    `estado` es lo guardado del build anterior: `huella_construida`, `ok`, `t` (epoch).
    `mas_nuevas` es cuántas fuentes son más nuevas que el build servido; si se pasa, MANDA
    sobre la huella (mide el disco, no la contabilidad).
    """
    estado = estado if isinstance(estado, dict) else {}
    construida = estado.get("huella_construida")
    if fallo_por_disco(estado):
        espera_tras_fallo_s = min(espera_tras_fallo_s, ESPERA_TRAS_DISCO_S)
    # (2026-10-09) Si las fuentes son EXACTAMENTE las que se compilaron (misma huella: rutas,
    # fechas y tamaños) y ese build salió bien, la pantalla está al día, digan lo que digan
    # las fechas de los archivos que se tocan al instalar.
    if construida and construida == huella_actual and estado.get("ok") is not False:
        return False, "la pantalla está al día"
    if mas_nuevas is not None:
        if mas_nuevas == 0:
            return False, "la pantalla está al día"
        espera = _espera_por_fallo(huella_actual, estado, ahora, espera_tras_fallo_s)
        if espera:
            return False, espera
        return True, "%d archivo(s) de la pantalla son más nuevos que el build servido" % mas_nuevas
    if not construida:
        return True, "no hay build registrado: la pantalla podría ser de cualquier versión"
    if construida == huella_actual:
        if estado.get("ok") is False:
            return False, "el último build falló con estas mismas fuentes: espero un cambio"
        return False, "la pantalla está al día"
    espera = _espera_por_fallo(huella_actual, estado, ahora, espera_tras_fallo_s)
    if espera:
        return False, espera
    return True, "las fuentes de la pantalla cambiaron desde el último build"


def fallo_por_disco(estado) -> bool:
    """PURA: ¿la última build la paró el vigilante de disco (y no un error del código)?"""
    if not isinstance(estado, dict) or estado.get("ok") is not False:
        return False
    return bool(estado.get("por_disco")) or "el disco" in str(estado.get("error") or "")


def _espera_por_fallo(huella_actual, estado, ahora, espera_s):
    """PURA: el motivo para esperar si estas mismas fuentes fallaron hace poco; si no, None."""
    if estado.get("ok") is not False or estado.get("huella_intentada") != huella_actual:
        return None
    if estado.get("por_memoria"):
        return None  # (2026-10-31) la memoria no es culpa de las fuentes: va al A1 (camino_de_build)
    try:
        desde = float(ahora) - float(estado.get("t") or 0)
    except (TypeError, ValueError):
        return None
    if desde >= espera_s:
        return None
    if fallo_por_disco(estado):
        return "la build de hace %d min la paró el disco: reintento a los %d min" % (
            int(desde / 60), int(espera_s / 60))
    return "el build de estas mismas fuentes falló hace %d min: espero" % int(desde / 60)


def _leer_estado(ruta=ESTADO) -> dict:
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _guardar(datos, ruta=ESTADO) -> None:
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
    except OSError:
        pass


def primera_linea_de_error(salida) -> str:
    """PURA: la línea que de verdad explica por qué falló el build."""
    for linea in (salida or "").splitlines():
        l = linea.strip()
        if not l:
            continue
        if l.startswith("Type error:") or l.startswith("Error:") or "error TS" in l:
            return l[:300]
    for linea in reversed((salida or "").splitlines()):
        if linea.strip():
            return linea.strip()[:300]
    return "sin salida"


def reconstruir(huella_actual) -> dict:
    """Construye con el turno de la máquina y reinicia Genesis si salió bien."""
    _guardar(dict(_leer_estado(), estado="reconstruyendo", huella_intentada=huella_actual,
                  t=time.time(), visto=time.strftime("%Y-%m-%d %H:%M:%S")))
    empezo = time.time()
    entorno = dict(os.environ)
    # 2 GB por defecto no bastan con el enjambre vivo: el build muere por memoria.
    # (2026-09-23) 5120 → 4096, lo mismo que usa publicar.py (que con 4096 compila bien y con
    # 3072 no). Con 5 GB el `next build` llegó a 5,7 GB de huella en una Mac de 8: todo lo
    # demás se fue al swap, el swap se comió el disco y el vigilante de disco paró la build
    # a los 454 s (1,4 GB libres). Un giga menos de techo es un giga menos de swap.
    entorno.setdefault("NODE_OPTIONS", "--max-old-space-size=4096")
    # (2026-10-31) Caché de webpack en memoria y no en disco (`next.config.ts`), como en
    # Vercel: el 30-10 el A1 compiló bien así y sin ella el A1 y la Mac murieron por OOM.
    entorno.setdefault("STARSEED_BUILD_LIGERO", "1")
    # SE COMPILA APARTE. `next start` lee de `.next` en caliente, así que compilar encima
    # del directorio servido daba «Internal Server Error» durante toda la compilación
    # (ENOENT: required-server-files.json). Aquí se construye en `.next-build` y el
    # servidor sigue con el `.next` de siempre hasta el cambio. (2026-09-22)
    entorno["STARSEED_DIST"] = DIST_BUILD
    preparar_dist_de_build()
    por_disco, rc = False, None
    try:
        rc, salida, por_disco = compilar_vigilando_disco(
            [sys.executable, os.path.join(RAIZ, "scripts", "puente", "con-turno.py"),
             "--", "npx", "next", "build"],
            # (2026-09-25) 40 min se quedaba corto: con el swap alto la build tardó 37,6 min
            # una vez y la siguiente murió a los 40:02 sin terminar. Mismo techo que publicar.py.
            env=entorno, timeout=60 * 60,
            # (2026-10-03) El freno se mira también DURANTE la build: si el enjambre arranca
            # a mitad, la build cede (la pantalla sigue con lo que ya servía).
            vigilar=lambda: motivo_enjambre(_lineas_ps()),
        )
        if rc == RC_CEDIDA:
            motivo = salida.rsplit("CEDIDA: ", 1)[-1].strip() or "el enjambre arrancó"
            print("[%s] build cedida a mitad: %s" % (time.strftime("%H:%M"), motivo), flush=True)
            liberar_lo_propio()
            # No es un fallo del código: sin `ok=False` ni huella intentada, la siguiente
            # pasada vuelve a decidir con el freno de siempre.
            datos = dict(_leer_estado(), estado="esperando-maquina", freno=motivo,
                         huella_intentada=None, visto=time.strftime("%Y-%m-%d %H:%M:%S"))
            _guardar(datos)
            return datos
        ok = rc == 0
        if por_disco:
            liberar_lo_propio()
    except Exception as e:
        ok, salida = False, "%s: %s" % (type(e).__name__, e)
    segundos = int(time.time() - empezo)
    datos = {
        "estado": "al-dia" if ok else "fallo",
        "ok": ok,
        "segundos": segundos,
        "t": time.time(),
        "visto": time.strftime("%Y-%m-%d %H:%M:%S"),
        "huella_intentada": huella_actual,
        "huella_construida": huella_actual if ok else _leer_estado().get("huella_construida"),
        "error": None if ok else primera_linea_de_error(salida),
        "por_disco": bool(por_disco) and not ok,
        "por_memoria": not ok and not por_disco and fallo_por_memoria(rc, salida),
    }
    # (2026-09-25) Se FUNDE con lo guardado: reescribirlo entero perdía `build_servido`, y
    # la pasada siguiente, al no encontrarlo, reiniciaba Genesis «porque hay un build más
    # nuevo» —el mismo que ya servía— y el reinicio anotaba ok=True, borrando el fallo.
    _guardar(dict(_leer_estado(), **datos))
    print("[%s] build %s en %d s%s" % (time.strftime("%H:%M"), "ok" if ok else "FALLÓ",
                                       segundos, "" if ok else ": " + (datos["error"] or "")),
          flush=True)
    if ok:
        marcar_listo(inicio=empezo)
        reiniciar_mando()
    return datos


def copia_ajena(raiz=None, propia=None) -> bool:
    """True si RAIZ es OTRA copia de trabajo de git que la que contiene este archivo (p. ej. este código
    corre desde el worktree de una tarea y RAIZ cae en el repo principal). Una carpeta temporal de pruebas
    (sin `.git`) no cuenta como ajena."""
    raiz = os.path.realpath(raiz or RAIZ)
    propia = os.path.realpath(propia or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    return raiz != propia and os.path.exists(os.path.join(raiz, ".git"))


def intercambiar_build() -> bool:
    """Pone el build recién hecho en el sitio del servido. Solo si hay uno nuevo.

    (2026-09-22) El cambio se hace con el servidor PARADO —entre el `bootout` y el
    `bootstrap` del reinicio— porque `next start` lee de `.next` en caliente: cambiarlo
    debajo de un servidor vivo es exactamente el «Internal Server Error» que esto viene a
    quitar. La carpeta vieja se guarda como `.next-anterior` hasta el siguiente cambio:
    si el build nuevo estuviera roto, ahí está el que funcionaba.
    """
    if copia_ajena():
        # (DIR1212T) El 12-12 una prueba corrida desde el worktree de una tarea llamó a esto con RAIZ
        # apuntando al repo principal y dejó a MetaGenesis sin build servido. Solo el código que corre
        # desde la misma copia que RAIZ puede mover su `.next`.
        print("no cambio el build: este código corre desde otra copia del repo y RAIZ es %s" % RAIZ, flush=True)
        return False
    nuevo = os.path.join(RAIZ, DIST_BUILD)
    servido = os.path.join(RAIZ, DIST_SERVIDO)
    anterior = os.path.join(RAIZ, ".next-anterior")
    if not build_terminado():
        return False
    try:
        if os.path.exists(anterior):
            subprocess.run(["rm", "-rf", anterior], check=False)
        if os.path.exists(servido):
            os.rename(servido, anterior)
        os.rename(nuevo, servido)
    except OSError as e:
        print("no pude cambiar el build de sitio: %s" % e, flush=True)
        return False
    # El anterior se guarda por si el nuevo sale roto, pero SIN su caché: son 4 GB que no
    # hacen falta para volver atrás y el disco de Alex no los tiene.
    subprocess.run(["rm", "-rf", os.path.join(anterior, "cache")], check=False)
    try:
        manifiesto = os.path.join(servido, "required-server-files.json")
        with open(manifiesto, encoding="utf-8") as f:
            texto = f.read()
        arreglado = normalizar_dist(texto)
        if arreglado != texto:
            with open(manifiesto, "w", encoding="utf-8") as f:
                f.write(arreglado)
    except OSError:
        pass
    return True


def chunk_del_html(html):
    """PURA: el chunk de arranque que pide una página servida, o None.

    Es la huella de QUÉ build tiene el servidor EN MEMORIA, que no siempre es el que hay
    en el disco. Ver `sirve_lo_que_hay_en_disco`.
    """
    m = re.search(r"webpack-[0-9a-f]+\.js", html or "")
    return m.group(0) if m else None


def sirve_lo_que_hay_en_disco(html, raiz=RAIZ):
    """PURA-ish: ¿el servidor sirve el build que está en el disco?

    (2026-09-22, MEDIDO) Aquí se coló la misma enfermedad con otro disfraz. El plist de Genesis tiene `KeepAlive`, así que `launchctl kill SIGTERM` no para nada: launchd
    relanza el servidor EN EL ACTO, antes de que dé tiempo a cambiar los directorios de
    sitio. Genesis volvía a levantar el build VIEJO y, un segundo después, ese build se
    iba del disco. Resultado en la pantalla de Alex:

        HTML servido pide  webpack-68ad2f16eee5d4c9.js
        en el disco había  webpack-d2bbf8601d41ad89.js
        consola → Refused to execute script … MIME type ('text/html') is not executable

    La página se quedaba en «Midiendo el pulso del trabajo…» para siempre, con un 200
    impecable. Por eso esto no se supone: se comprueba.
    """
    chunk = chunk_del_html(html)
    if not chunk:
        return True  # sin pista no se acusa a nadie
    return os.path.exists(os.path.join(raiz, DIST_SERVIDO, "static", "chunks", chunk))


def _html_del_mando(url="http://localhost:9002/genesis", timeout=20):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.read().decode("utf-8", "replace")
    except Exception:
        return ""


def servicio_cargado(etiqueta) -> bool:
    """¿launchd tiene ese servicio? Arrancar no es haber arrancado."""
    r = subprocess.run(["launchctl", "print", etiqueta], capture_output=True, text=True)
    return r.returncode == 0


#: Un solo reinicio a la vez. `publicar.py` y el reconstructor llaman los dos aquí.
CERROJO_REINICIO = os.path.expanduser("~/.starseed/cerrojos/reinicio-mando.lock")


def _tomar_cerrojo(ruta=CERROJO_REINICIO, espera_s=180, caduca_s=600):
    """Directorio atómico: o lo creas tú, o ya lo tiene otro. Devuelve si es tuyo.

    (2026-09-22, MEDIDO) Genesis se quedó APAGADO dos veces —ni en `launchctl list`, ni
    proceso, ni nada en el 9002— y las dos con el mismo patrón: `publicar.py` y el
    reconstructor reiniciándolo a la vez. Uno hacía `bootout` justo entre el `bootstrap`
    y la comprobación del otro, así que el segundo veía el servicio cargado, decía «Genesis
    reiniciado» y se iba tan tranquilo mientras el primero lo acababa de tirar.

    Dos procesos parando y arrancando el mismo servicio a la vez no es una carrera rara:
    es lo normal aquí, y por eso se serializa.
    """
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    limite = time.time() + espera_s
    while True:
        try:
            os.mkdir(ruta)
            return True
        except FileExistsError:
            # Cuánto se espera y cuándo un cerrojo se da por abandonado son dos cosas
            # distintas: con un solo número, esperar poco convertía en basura un cerrojo
            # recién puesto por alguien que estaba trabajando.
            try:
                if time.time() - os.stat(ruta).st_mtime > caduca_s:
                    subprocess.run(["rm", "-rf", ruta], check=False)
                    continue
            except OSError:
                pass
            if time.time() >= limite:
                return False
            time.sleep(2)


def _soltar_cerrojo(ruta=CERROJO_REINICIO):
    subprocess.run(["rm", "-rf", ruta], check=False)


#: Puerto de Genesis.
PUERTO_MANDO = int(os.environ.get("STARSEED_PUERTO_MANDO", "9002"))


def pids_escuchando(puerto: int = PUERTO_MANDO) -> list[int]:
    """PIDs que escuchan en ese puerto (lsof). Lista vacía si no hay o si lsof falla."""
    try:
        r = subprocess.run(["lsof", "-tiTCP:%d" % puerto, "-sTCP:LISTEN"], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return []
    return [int(x) for x in r.stdout.split() if x.strip().isdigit()]


def liberar_puerto(puerto: int = PUERTO_MANDO, espera_s: float = 6.0) -> list[int]:
    """(2026-09-28, MEDIDO) Mata el servidor HUÉRFANO que siga escuchando en el puerto de Genesis con el servicio de launchd ya descargado.

    Un `next start` lanzado fuera de launchd (el `.command` del Escritorio, una prueba a mano)
    se queda con el 9002: el servicio relanzado no puede escuchar y el viejo sigue sirviendo.
    Y engaña a la comprobación de después: las páginas se leen del disco en cada petición, así
    que el HTML lleva el BUILD_ID nuevo, pero la tabla de rutas es la que cargó al arrancar —
    las rutas nuevas daban 404 con «Genesis reiniciado» escrito en el registro. Se llama justo
    después del `bootout`: si alguien sigue escuchando, no es el servicio.
    """
    import signal

    pids = pids_escuchando(puerto)
    if not pids:
        return []
    # También su padre `npm exec next start`, para que no quede un envoltorio colgado.
    padres = []
    for pid in pids:
        try:
            r = subprocess.run(["ps", "-o", "ppid=", "-p", str(pid)], capture_output=True, text=True, timeout=5)
            ppid = int(r.stdout.strip() or 0)
            if ppid > 1:
                padres.append(ppid)
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
    for pid in pids + padres:
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError:
            pass
    limite = time.time() + espera_s
    while time.time() < limite and pids_escuchando(puerto):
        time.sleep(0.5)
    for pid in pids_escuchando(puerto):
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass
    print("había un servidor huérfano en el %d (%s): lo paro" % (puerto, ", ".join(map(str, pids))), flush=True)
    return pids


def reiniciar_mando() -> None:
    """Para Genesis DE VERDAD, cambia el build de sitio y lo vuelve a arrancar."""
    if not _tomar_cerrojo():
        print("otro proceso está reiniciando Genesis; no me meto", flush=True)
        return
    try:
        _reiniciar_mando_sin_cerrojo()
    finally:
        _soltar_cerrojo()


def _reiniciar_mando_sin_cerrojo(cambiar=None) -> bool:
    """`cambiar` (SUP0111D): quien cambia los directorios con Genesis PARADO; por defecto, el build nuevo.
    Devuelve si puso algo en su sitio."""
    uid = os.getuid()
    etiqueta = "gui/%d/%s" % (uid, SERVICIO)
    plist = os.path.expanduser("~/Library/LaunchAgents/%s.plist" % SERVICIO)
    # `kill SIGTERM` NO basta: con `KeepAlive` launchd lo relanza antes del cambio y el
    # Genesis levanta el build viejo. `bootout` lo descarga; nadie lo relanza a mitad.
    subprocess.run(["launchctl", "bootout", etiqueta], capture_output=True, text=True)
    time.sleep(1)
    liberar_puerto()
    hecho = cambiar() if cambiar is not None else intercambiar_build()
    if hecho and cambiar is None:
        print("build nuevo puesto en su sitio (el anterior queda en .next-anterior)", flush=True)
    # (2026-09-22, MEDIDO) `bootstrap` justo después de `bootout` FALLA a veces —launchd
    # todavía está desmontando el servicio— y entonces Genesis se queda APAGADO: ni en
    # `launchctl list`, ni proceso, ni nada escuchando en el 9002. Me pasó hoy y lo tuve
    # que levantar a mano. Parar de verdad era lo correcto; darlo por arrancado sin mirar,
    # no. Se reintenta y se COMPRUEBA que el servicio existe.
    for intento in range(5):
        subprocess.run(["launchctl", "bootstrap", "gui/%d" % uid, plist],
                       capture_output=True, text=True)
        subprocess.run(["launchctl", "kickstart", etiqueta], capture_output=True, text=True)
        if servicio_cargado(etiqueta):
            break
        print("Genesis no arrancó al intento %d; reintento" % (intento + 1), flush=True)
        time.sleep(2)
    else:
        print("NO PUDE ARRANCAR GENESIS tras 5 intentos: la pantalla se queda apagada",
              flush=True)
    # Y se vuelve a mirar unos segundos después: «cargado» justo tras `bootstrap` no
    # significa «sigue vivo». Las dos veces que se apagó, el servicio desapareció DESPUÉS
    # de que alguien dijera «Genesis reiniciado».
    time.sleep(6)
    if not servicio_cargado(etiqueta):
        print("Genesis se cayó después de arrancar: lo levanto otra vez", flush=True)
        subprocess.run(["launchctl", "bootstrap", "gui/%d" % uid, plist],
                       capture_output=True, text=True)
    # Y ahora se COMPRUEBA que sirve lo que hay en el disco, en vez de darlo por hecho.
    time.sleep(8)
    if not sirve_lo_que_hay_en_disco(_html_del_mando()):
        print("Genesis servía un build que ya no está en el disco: lo reinicio otra vez",
              flush=True)
        subprocess.run(["launchctl", "kickstart", "-k", etiqueta], capture_output=True, text=True)
        time.sleep(8)
    servido = id_del_build()
    # `estado` se cierra aquí a propósito: solo se reinicia tras un build bueno o para
    # servir uno ajeno que ya está en el disco, así que en los dos casos la pantalla queda
    # al día. Si no, un intento interrumpido dejaba «reconstruyendo» puesto para siempre.
    _guardar(dict(_leer_estado(), build_servido=servido, estado="al-dia", ok=True,
                  error=None, visto=time.strftime("%Y-%m-%d %H:%M:%S")))
    print("Genesis reiniciado: la pantalla ya sirve el código nuevo (%s)" % (servido or "?"),
          flush=True)
    return bool(hecho)


# ── (SUP0111D) Si el `.next` servido se cae, vuelve el anterior ──────────────────────────
#: El 31-10 un `next build` ajeno borró el `.next` servido y Genesis estuvo caído hasta que alguien repuso
#: `.next-anterior` a mano. Reponerlo es un rename, no una build: no espera a ningún freno ni al A1.
ANTERIOR = ".next-anterior"
CUARENTENA = os.path.expanduser("~/.starseed/cuarentena")


def reponer_anterior_toca(caido, build_entero, anterior_entero) -> bool:
    """PURA: ¿se repone `.next-anterior` como `.next`? Con Genesis caído, SIN un `.next-build` entero (ese
    camino manda: es el más nuevo) y con un anterior que tiene lo mínimo para servir."""
    return bool(caido) and not build_entero and bool(anterior_entero)


def anterior_entero(raiz=RAIZ) -> bool:
    """¿`.next-anterior` tiene BUILD_ID y build-manifest.json? (al guardarlo ya se le quitó el `cache/`)."""
    return all(os.path.isfile(os.path.join(raiz, ANTERIOR, n)) for n in ("BUILD_ID", "build-manifest.json"))


def _puente():
    """`puente.py` cargado por su ruta, como `guardia-memoria.py`: por nombre, con el repo en el path, `puente`
    puede ser la carpeta `scripts/puente` (y no tiene `decir`)."""
    import importlib.util
    espec = importlib.util.spec_from_file_location("puente", os.path.join(os.path.dirname(os.path.abspath(__file__)), "puente.py"))
    modulo = importlib.util.module_from_spec(espec)
    espec.loader.exec_module(modulo)
    return modulo


def _avisar(texto, tipo="aviso") -> None:
    """Al registro y al canal común (`puente.decir`). Un fallo aquí nunca tumba al reconstructor."""
    print("[%s] %s" % (time.strftime("%H:%M"), texto), flush=True)
    try:
        _puente().decir(texto, "reconstruir", tipo)
    except Exception:  # noqa: BLE001
        pass


def reponer_anterior(raiz=RAIZ, cuarentena=CUARENTENA, ahora=None) -> bool:
    """Con Genesis PARADO: el `.next` roto se MUEVE a `<cuarentena>/<AAAAMMDD-HHMM>-next-roto` (nunca se borra)
    y `.next-anterior` ocupa su sitio. True si quedó repuesto; si algo falla, lo dice y no avisa."""
    servido, anterior = os.path.join(raiz, DIST_SERVIDO), os.path.join(raiz, ANTERIOR)
    roto = os.path.join(cuarentena, time.strftime("%Y%m%d-%H%M", time.localtime(ahora)) + "-next-roto")
    hay_roto = os.path.lexists(servido)
    try:
        if hay_roto:
            os.makedirs(cuarentena, exist_ok=True)
            os.rename(servido, roto)
        os.rename(anterior, servido)
    except OSError as e:
        print("no pude reponer %s: %s" % (ANTERIOR, e), flush=True)
        return False
    _avisar("Genesis estaba caído (el %s servido no tenía un build entero): repuse %s como %s%s" % (
        DIST_SERVIDO, ANTERIOR, DIST_SERVIDO,
        "; el roto, en ~/.starseed/cuarentena/%s" % os.path.basename(roto) if hay_roto else ""))
    return True


def reponer_anterior_y_reiniciar() -> bool:
    """Con el cerrojo del reinicio y su misma secuencia (bootout, cambio, bootstrap, comprobación): repone el
    anterior y arranca Genesis. True si lo repuso."""
    if not _tomar_cerrojo():
        print("otro proceso está reiniciando Genesis; no me meto", flush=True)
        return False
    try:
        # Con el cerrojo se vuelve a mirar: si mientras esperaba otro puso un build bueno, no se le pisa.
        if not reponer_anterior_toca(genesis_caido(), build_terminado(), anterior_entero()):
            return False
        hecho = _reiniciar_mando_sin_cerrojo(cambiar=reponer_anterior)
        if hecho:  # el repuesto es más viejo que las fuentes: ni «al día» ni con la huella de otro build (no recompilaría)
            _guardar(dict(_leer_estado(), estado="esperando-maquina", huella_construida=None,
                          freno="Genesis sirve el build anterior (repuesto): falta compilar el de las fuentes de ahora"))
        return hecho
    finally:
        _soltar_cerrojo()


def freno_sin_commit(lineas_porcelain, propias=()):
    from arbol_de_trabajo import ruta_de
    propias_set = set(propias or ())
    rutas_src = []
    for linea in lineas_porcelain or []:
        if not linea or len(linea) < 4:
            continue
        estado = linea[:2]
        if estado.startswith("??"):
            continue
        ruta = ruta_de(linea)
        if not ruta:
            continue
        if not ruta.startswith("src/"):
            continue
        if ruta in propias_set:
            continue
        rutas_src.append(ruta)
    if not rutas_src:
        return None
    n = len(rutas_src)
    muestra = rutas_src[:3]
    lista = ", ".join(muestra)
    mas = "…" if n > 3 else ""
    return "hay %d archivo(s) de src/ cambiados sin commit en main (%s%s): no compilo lo que no está en git" % (n, lista, mas)


# ── Frenos de máquina (2026-10-03) ───────────────────────────────────────────────────────
#: Regla dura del proyecto: NUNCA `next build` con el enjambre vivo. El turno de
#: `con-turno.py` solo ordena las compilaciones entre sí; un orquestador con agentes
#: escribiendo no compila, pero ocupa la RAM de una Mac de 8 GB. El 09-30 esta build y el
#: enjambre juntos llevaron el swap a 12,8 GB. Con el enjambre vivo se espera: la pantalla
#: sigue sirviendo lo que ya hay, y una build hecha en la nube se instala sin compilar aquí.
PATRON_ORQUESTADOR = re.compile(r"^[^ ]*[Pp]ython[0-9.]*( +-[A-Za-z]+)* +[^ ]*starseed-enjambre\.py( |$)")
PATRON_AGENTE = re.compile(r"(^|[ /])opencode +run( |$)")
#: Con más swap que esto ya en uso, la build (que suma ~3,5 GB) se come el disco.
MAXIMO_SWAP_GB = float(os.environ.get("STARSEED_RECONSTRUIR_MAX_SWAP_GB", "4.0"))


def motivo_enjambre(lineas_ps):
    """PURA: por qué no compilar según `ps -axo args=` (orquestador o agentes vivos), o None.

    Solo cuenta un orquestador cuando la orden EMPIEZA por python ejecutando el script: el
    texto de un prompt que nombra `starseed-enjambre.py` no es un orquestador."""
    orq = agentes = 0
    for linea in lineas_ps or []:
        l = (linea or "").strip()
        if PATRON_ORQUESTADOR.match(l):
            orq += 1
        elif PATRON_AGENTE.search(l):
            agentes += 1
    if not orq and not agentes:
        return None
    partes = []
    if orq:
        partes.append("%d orquestador%s" % (orq, "" if orq == 1 else "es"))
    if agentes:
        partes.append("%d agente%s escribiendo" % (agentes, "" if agentes == 1 else "s"))
    return "el enjambre está vivo (%s): nunca next build con el enjambre vivo" % " y ".join(partes)


def swap_usado_gb(texto):
    """PURA: GB de swap en uso a partir de `sysctl -n vm.swapusage`, o None si no se entiende."""
    m = re.search(r"used\s*=\s*([\d.]+)([KMG])", texto or "")
    if not m:
        return None
    try:
        n = float(m.group(1))
    except ValueError:
        return None
    return n / {"K": 1024 * 1024, "M": 1024, "G": 1}[m.group(2)]


def version_mayor(version):
    """PURA: '15.5.21' → 15; '^16.3.8' → 16; ilegible → None."""
    m = re.search(r"(\d+)", str(version or ""))
    return int(m.group(1)) if m else None


def motivo_dependencias(instalada, bloqueada):
    """PURA: motivo si el `next` de node_modules no es el del package-lock (o None).

    (2026-10-03) Un intento de subir a Next 16 a mano dejó node_modules en 16.3.8 (instalado
    con pnpm) y package-lock en 15.5: Genesis no arrancaba («Could not find a production
    build») y compilar con esa mezcla solo podía dar una pantalla distinta de la del repo.
    Se para y se dice el arreglo: reinstalar lo que dice el lock."""
    if not instalada or not bloqueada:
        return None
    if version_mayor(instalada) != version_mayor(bloqueada):
        return ("node_modules trae next %s y package-lock pide %s: no compilo con esa mezcla "
                "(arreglo: npm ci --include=dev)" % (instalada, bloqueada))
    return None


def _version_next(raiz=RAIZ):
    instalada = bloqueada = None
    try:
        with open(os.path.join(raiz, "node_modules", "next", "package.json"), encoding="utf-8") as f:
            instalada = json.load(f).get("version")
    except Exception:
        pass
    try:
        with open(os.path.join(raiz, "package-lock.json"), encoding="utf-8") as f:
            bloqueada = (json.load(f).get("packages", {}).get("node_modules/next") or {}).get("version")
    except Exception:
        pass
    return instalada, bloqueada


def _lineas_ps():
    """Órdenes vivas (`ps -axo args=`; nunca `-E`, que imprime el entorno con secretos)."""
    try:
        return subprocess.run(["ps", "-axo", "args="], capture_output=True, text=True,
                              timeout=20).stdout.splitlines()
    except Exception:
        return []


def freno_de_maquina(forzar=False, raiz=RAIZ):
    """Motivo para NO compilar ahora (enjambre vivo, mezcla de dependencias o swap alto), o None.
    `forzar` salta el freno de swap, nunca los otros dos."""
    motivo = motivo_enjambre(_lineas_ps())
    if motivo:
        return motivo
    motivo = motivo_dependencias(*_version_next(raiz))
    if motivo:
        return motivo
    if forzar:
        return None
    try:
        swap = swap_usado_gb(subprocess.run(["sysctl", "-n", "vm.swapusage"], capture_output=True,
                                            text=True, timeout=5).stdout)
    except Exception:
        swap = None
    if swap is not None and swap > MAXIMO_SWAP_GB:
        return "hay %.1f GB de swap en uso (tope %.1f): la build lo llevaría al disco" % (swap, MAXIMO_SWAP_GB)
    return None


# ── (GEN1030B, 2026-10-31) Si la Mac no puede, compila el A1 ─────────────────────────────
#: El 29-10 Genesis pasó horas caído (`.next` sin BUILD_ID) con «al día» en el registro, y el 31-10
#: repetía «181 archivo(s)… pero hay 7 GB de swap: espero»: pantalla vieja para siempre. Solo el swap
#: o una muerte por memoria van al A1; el enjambre vivo y la mezcla de dependencias se esperan igual.
CAIDO = "Genesis está caído: no hay build servido"
#: Las esperas de `compilar_en_a1` (envío 1 h, npm ci 1 h, build 2 h, traer 1 h) y margen.
A1_TOPE_S = int(os.environ.get("STARSEED_RECONSTRUIR_A1_TOPE_S", str(3600 + 3600 + 7200 + 3600 + 900)))
ESPERA_TRAS_FALLO_A1_S = int(os.environ.get("STARSEED_RECONSTRUIR_ESPERA_A1_S", "1800"))
_OOM = re.compile(r"heap out of memory|out of memory|reached heap limit|\bOOM\b", re.I)


def genesis_caido(raiz=RAIZ) -> bool:
    return not build_terminado(raiz=raiz, dist=DIST_SERVIDO)


def decidir_caido(huella_actual, estado, ahora, espera_s=ESPERA_TRAS_FALLO_S):
    """PURA: sin build servido nunca hay «al día» ni se espera a Astraura; solo si estas mismas
    fuentes acaban de fallar (un bucle de builds rojos tumba la Mac)."""
    estado = estado if isinstance(estado, dict) else {}
    espera = _espera_por_fallo(huella_actual, estado, ahora,
                               min(espera_s, ESPERA_TRAS_DISCO_S) if fallo_por_disco(estado) else espera_s)
    return (False, "%s; %s" % (CAIDO, espera)) if espera else (True, CAIDO)


def fallo_por_memoria(rc, salida) -> bool:
    """PURA: ¿la build murió por memoria? (OOM, «heap out of memory», rc 134/137)."""
    return rc in (134, 137, -6, -9) or bool(_OOM.search(str(salida or "")))


#: (SUP0211B) El freno del enjambre vivo de ESTA Mac (`motivo_enjambre`): con urgencia no frena al A1.
ENJAMBRE_VIVO = "el enjambre está vivo"
A1_COMPILANDO = "el A1 ya está compilando"


def camino_de_build(freno, estado, ahora, huella=None, espera_a1_s=ESPERA_TRAS_FALLO_A1_S, urgente=None):
    """PURA: ("mac" | "a1" | "espera", motivo). `freno_de_maquina` mira el swap el último.

    (SUP0211B) Con `urgente` (`urgencia_a1`: la pantalla vieja más de 6 h o Genesis caído), el enjambre
    vivo de la Mac tampoco frena al A1: la build no corre en la Mac y el enjambre casi siempre está vivo
    (el 01-11 la pantalla pasó 22 h vieja diciendo «espero: el enjambre está vivo»). La mezcla de
    dependencias frena siempre: servir un build de otro `next` es la pantalla rota del 10-03."""
    e = estado if isinstance(estado, dict) else {}
    num = lambda x: float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else None  # noqa: E731
    desde, fin = num(e.get("a1_desde")), num(e.get("a1_t"))
    if desde is not None and ahora - desde < A1_TOPE_S:
        return "espera", "%s (hace %d min): no lanzo otra" % (A1_COMPILANDO, (ahora - desde) // 60)
    if freno and not re.match(r"hay [\d.]+ GB de swap en uso", str(freno)) and not (
            urgente and str(freno).startswith(ENJAMBRE_VIVO)):
        return "espera", freno
    oom = e.get("ok") is False and bool(e.get("por_memoria")) and e.get("huella_intentada") == huella
    if not freno and not oom:
        return "mac", "la Mac puede compilar"
    porque = freno or "la build de la Mac murió por memoria con estas fuentes"
    if e.get("a1_ok") is False and fin is not None and ahora - fin < espera_a1_s and e.get("a1_huella") == huella:
        return "espera", "%s, y el A1 falló hace %d min (%s): reintento a los %d" % (
            porque, (ahora - fin) // 60, e.get("a1_error") or "?", espera_a1_s // 60)
    return "a1", porque


def orden_ligera(orden) -> str:
    """PURA: la build del A1 con STARSEED_BUILD_LIGERO=1 (el 30-10 sin ella murió por OOM);
    desde GEN1031A `compilar_en_a1.orden_compilar` ya la lleva y esto no hace nada (red de seguridad)."""
    orden = str(orden or "")
    return orden if "STARSEED_BUILD_LIGERO=" in orden else orden.replace(
        "STARSEED_DIST=", "STARSEED_BUILD_LIGERO=1 STARSEED_DIST=", 1)


def urgencia_a1(caido, entradas, ahora=None):
    """(GEN1031A) Por qué la build del A1 no espera a su enjambre (Genesis caído o la pantalla vieja
    más de 6 h), o None: con urgencia el A1 le da turno aunque esté en su cola o en su guardián."""
    import compilar_en_a1 as CA  # aquí y no arriba: él importa este módulo
    return CA.urgencia(caido, mtime_del_build(), entradas, time.time() if ahora is None else ahora)


def compilar_en_el_a1(huella, de_espera="esperando-maquina", urgente=None) -> bool:
    """Todas las etapas de `compilar_en_a1` con sus esperas; al traer y cambiar, su `marcar_listo`
    con la hora del envío y `reiniciar_mando`. El estado dice que está en curso. Con `urgente`
    (el motivo, de `urgencia_a1`), el A1 le da turno (GEN1031A)."""
    import compilar_en_a1 as CA  # aquí y no arriba: él importa este módulo
    _guardar(dict(_leer_estado(), estado="compilando-a1", a1_desde=time.time(), a1_huella=huella))
    devolver_cache()  # la caché de webpack vuelve antes a .next (`traer_y_cambiar` reanuda en .next-build: SUP0111A)
    orden = CA.orden_compilar
    CA.orden_compilar = lambda *a, **k: orden_ligera(orden(*a, **k))
    try:
        ok, detalle = CA.compilar(**({"urgente": urgente} if urgente else {}))
    except Exception as ex:  # noqa: BLE001
        ok, detalle = False, CA.oracle_nodo.tachar("%s: %s" % (type(ex).__name__, ex))
    finally:
        CA.orden_compilar = orden
    datos = dict(_leer_estado(), a1_desde=None, a1_t=time.time(), a1_ok=ok, a1_error=None if ok else detalle)
    # (SUP0111A) Un build del A1 traído SIN recompilar es de las fuentes de su envío, no de las de
    # ahora: se queda la huella que apuntó `traer_y_cambiar` y manda lo medido (más nuevas que `.listo`).
    reaprovechado = bool(ok) and CA.REAPROVECHADO in str(detalle or "")
    datos.update(dict(por_memoria=False) if reaprovechado else
                 dict(huella_construida=huella, huella_intentada=huella, por_memoria=False) if ok
                 else dict(estado=de_espera, freno="el A1 no pudo: %s" % detalle))
    _guardar(datos)
    print("[%s] A1: %s" % (time.strftime("%H:%M"), detalle), flush=True)
    return bool(ok)


#: (SUP0111A) Con la Mac frenada (enjambre vivo, o el A1 en su espera tras un fallo) se puede TRAER
#: un build que ya terminó en el A1: aquí no se compila nada. Un intento cada PREVIO_CADA_S como mucho.
PREVIO_CADA_S = int(os.environ.get("STARSEED_RECONSTRUIR_PREVIO_S", "600"))


def toca_traer_previo(freno, estado, ahora, cada_s=PREVIO_CADA_S) -> bool:
    """PURA: ¿se pregunta al A1 por un build ya hecho? Nunca con la mezcla de dependencias (`next start`
    usa el `next` de esta Mac: servir un build de otro `next` es la pantalla rota del 10-03)."""
    if re.match(r"node_modules trae next", str(freno or "")):
        return False
    try:
        return float(ahora) - float((estado or {}).get("previo_t") or 0) >= cada_s
    except (TypeError, ValueError):
        return True


def traer_hecho_del_a1(freno, ahora=None) -> bool:
    """(SUP0111A) Con la Mac frenada, pone el build que ya terminó en el A1 si es más nuevo que el
    servido (`compilar_en_a1.traer_previo`). True solo si lo puso. El 31-10 el build bueno del A1
    esperó horas mientras la Mac decía «espero: el enjambre está vivo»."""
    ahora = time.time() if ahora is None else ahora
    if not toca_traer_previo(freno, _leer_estado(), ahora):
        return False
    _guardar(dict(_leer_estado(), previo_t=ahora))
    import compilar_en_a1 as CA  # aquí y no arriba: él importa este módulo
    devolver_cache()
    try:
        hecho = CA.traer_previo()
    except Exception as ex:  # noqa: BLE001
        hecho = (False, CA.oracle_nodo.tachar("%s: %s" % (type(ex).__name__, ex)))
    if not hecho:
        return False
    ok, detalle = hecho
    _guardar(dict(_leer_estado(), a1_t=time.time(), a1_ok=bool(ok), a1_error=None if ok else detalle))
    print("[%s] TRAIGO DEL A1 lo ya compilado (la Mac sigue frenada: %s): %s"
          % (time.strftime("%H:%M"), freno, detalle), flush=True)
    return bool(ok)


def conversando(ruta=os.path.expanduser("~/.starseed/conversacion.json")) -> bool:
    """¿Hay una conversación en curso con Astraura (concesión de `voz_rt.py`)?"""
    try:
        with open(ruta, encoding="utf-8") as f:
            return float(json.load(f).get("hasta") or 0) > time.time()
    except (OSError, ValueError, TypeError):
        return False


#: (2026-09-25, MEDIDO) Con una build en marcha, el BitNet de Astraura pasó de 11 a 0,07
#: tokens/s: la build (4 GB de montón) echó el modelo de la RAM y cada token se leía del
#: swap. Alex: «la IA de Astraura no responde en ningún medio». La concesión de voz
#: (`conversando`) solo cubre la voz; el chat del OS, la app y la orbe no la escriben. Así
#: que también se mira el reloj de uso DEL USUARIO del propio motor (el fondo no lo toca).
ASTRAURA_URL = (os.environ.get("ASTRAURA_LOCAL_URL") or "http://127.0.0.1:8000").rstrip("/")
#: (2026-09-25, 17:31) 15 min se quedó corto: el último uso era de hacía 18 min, la build
#: arrancó y la generación bajó de 10 a 2 tok/s. Desde hoy la web y la app también hablan
#: con esta Mac (túnel publicado), así que una build aquí frena a todos: 1 h sin uso.
ASTRAURA_EN_USO_S = int(os.environ.get("STARSEED_RECONSTRUIR_ASTRAURA_S", "3600"))


def astraura_en_uso_por(estado, umbral_s=ASTRAURA_EN_USO_S) -> bool:
    """PURA: ¿alguien ha usado a Astraura (chat, orbe, app, web) hace menos de `umbral_s`?"""
    if not isinstance(estado, dict) or estado.get("dormido"):
        return False
    try:
        hace = estado.get("ultimo_uso_interactivo_hace_s")
        return hace is not None and float(hace) < umbral_s
    except (TypeError, ValueError):
        return False


#: (2026-09-26, MEDIDO) Un `/api/bitnet/estado` que no contesta NO es lo mismo que Alex usando
#: a Astraura. Con el BitNet saturado por peticiones de fondo (0,8 tok/s, una cola detrás del
#: único hueco) el estado se colgaba SIEMPRE, cada pasada lo contaba como «en uso» y Genesis
#: pasó 5 h sirviendo un build viejo. Alex: «no aparece lo de las capas de conciencia en los
#: chats». El uso MEDIDO sigue bloqueando sin límite; el SILENCIO bloquea como mucho esto, y
#: después se compila igual: `con-turno.py` le pide la RAM al BitNet antes de empezar.
ESPERA_MAX_SIN_RESPUESTA_S = int(os.environ.get("STARSEED_RECONSTRUIR_SILENCIO_S", "5400"))
# (2026-09-26) Desde que la Mac sirve la capa nube a TODOS los dispositivos (túnel) y la
# malla P2P, «Astraura en uso» puede no acabar nunca y Genesis se quedaba sin actualizar
# para siempre. El uso sigue mandando, pero con techo: pasadas 2 h esperando, se compila
# con el turno de la máquina (el turnero del backend rechaza a tiempo lo que no quepa).
ESPERA_MAX_EN_USO_S = int(os.environ.get("STARSEED_RECONSTRUIR_USO_MAX_S", "7200"))


def uso_tolerable(uso_desde, ahora, espera_s=ESPERA_MAX_EN_USO_S) -> bool:
    """PURA: ¿se puede seguir esperando a que Astraura quede libre desde `uso_desde`?"""
    if not isinstance(uso_desde, (int, float)) or isinstance(uso_desde, bool):
        return True
    return ahora - uso_desde < espera_s


def uso_de_astraura(url=ASTRAURA_URL, timeout=4.0) -> str:
    """«uso» (alguien la usó hace poco), «sin-respuesta» (no contesta a tiempo) o «libre»
    (contesta y nadie la usa, o no está arrancada: no hay nada que proteger)."""
    try:
        with urllib.request.urlopen(url + "/api/bitnet/estado", timeout=timeout) as r:
            return "uso" if astraura_en_uso_por(json.load(r)) else "libre"
    except TimeoutError:
        return "sin-respuesta"
    except OSError as e:
        return "sin-respuesta" if isinstance(getattr(e, "reason", None), TimeoutError) else "libre"
    except ValueError:
        return "libre"


def astraura_en_uso(url=ASTRAURA_URL, timeout=4.0) -> bool:
    """Compatibilidad: en uso o sin contestar."""
    return uso_de_astraura(url, timeout) != "libre"


def silencio_tolerable(silencio_desde, ahora, espera_s=ESPERA_MAX_SIN_RESPUESTA_S) -> bool:
    """PURA: ¿se puede seguir esperando a un Astraura que no contesta desde `silencio_desde`?"""
    if not isinstance(silencio_desde, (int, float)) or isinstance(silencio_desde, bool):
        return True
    return ahora - silencio_desde < espera_s


def _porcelain_src(raiz=RAIZ):
    try:
        r = subprocess.run(["git", "status", "--porcelain", "--", "src"],
                           cwd=raiz, capture_output=True, text=True, timeout=60)
        if r.returncode != 0:
            return []
        return r.stdout.splitlines()
    except Exception:
        return []


def una_pasada(forzar: bool = False) -> bool:
    """`forzar` (orden `--una-vez --ya`): compila aunque Astraura esté en uso o haya
    conversación. Solo a mano; el disco se sigue comprobando."""
    try:  # (SUP0111B) un .ts/.tsx SIN git que no transpila tumba toda build (31-10): se aparta antes de mirar nada
        import cuarentena_sin_git
        cuarentena_sin_git.revisar(RAIZ)
    except Exception as e:  # noqa: BLE001  nunca debe tumbar al reconstructor
        print("cuarentena sin git: %s: %s" % (type(e).__name__, e), flush=True)
    entradas = list(_entradas())
    actual = huella_de(entradas)
    estado = _leer_estado()
    caido = genesis_caido()
    if caido and build_terminado():
        print("[%s] %s, pero hay uno entero en %s: lo pongo" % (time.strftime("%H:%M"), CAIDO, DIST_BUILD))
        reiniciar_mando()
        return True
    if reponer_anterior_toca(caido, build_terminado(), anterior_entero()):
        # (SUP0111D) Un rename y no una build: Genesis vuelve ya y la build de las fuentes de ahora sigue su camino.
        print("[%s] %s y no hay un build entero en %s, pero sí un %s: lo repongo"
              % (time.strftime("%H:%M"), CAIDO, DIST_BUILD, ANTERIOR), flush=True)
        if reponer_anterior_y_reiniciar():
            return True
    hazlo, motivo = decidir_caido(actual, estado, time.time()) if caido else decidir(
        actual, estado, time.time(), mas_nuevas=cuantas_mas_nuevas(mtime_del_build(), entradas))
    if forzar:
        hazlo, motivo = True, "compilación pedida a mano"
    de_espera = "caido-sin-build" if caido else "esperando-maquina"
    if hazlo:
        if not forzar and not caido:
            try:
                import arbol_de_trabajo
                propias = arbol_de_trabajo.PROPIAS
            except Exception:
                propias = ()
            lineas = _porcelain_src(RAIZ)
            texto = freno_sin_commit(lineas, propias)
            if texto:
                print("[%s] espero: %s, pero %s" % (time.strftime("%H:%M"), motivo, texto), flush=True)
                _guardar(dict(_leer_estado(), estado=de_espera, freno=texto, visto=time.strftime("%Y-%m-%d %H:%M:%S")))
                return False
        freno = freno_de_maquina(forzar=forzar)
        urgente = urgencia_a1(caido, entradas) if freno else None  # (SUP0211B) el enjambre vivo no frena al A1
        via, porque = camino_de_build(freno, _leer_estado(), time.time(), actual, urgente=urgente)
        if via == "a1":
            urgente = urgente or urgencia_a1(caido, entradas)
            print("[%s] COMPILO EN EL A1: %s, y %s%s" % (time.strftime("%H:%M"), motivo, porque, (
                "; urgente (%s): el A1 me da turno" % urgente) if urgente else ""), flush=True)
            return compilar_en_el_a1(actual, de_espera, urgente=urgente)
        if via == "espera":
            # (SUP0111A) traer lo hecho no compila aquí: no espera al freno. (SUP0211B) Pero no con una build
            # del A1 en marcha: su `traer_y_cambiar` y este serían dos rsync a la vez sobre .next-build.
            if not str(porque).startswith(A1_COMPILANDO) and traer_hecho_del_a1(freno):
                return True
            print("[%s] espero: %s, pero %s" % (time.strftime("%H:%M"), motivo, porque), flush=True)
            _guardar(dict(_leer_estado(), estado=de_espera, freno=porque,
                          visto=time.strftime("%Y-%m-%d %H:%M:%S")))
            return False
    if hazlo and not forzar and not caido and conversando():
        # (2026-09-22) Una build se come 3-4 GB de RAM en esta Mac: en plena conversación
        # con Astraura dejaría a la voz y a BitNet sin memoria. Se espera a que acabe.
        print("[%s] espero: %s, pero Maggasukha está hablando con Astraura" % (time.strftime("%H:%M"), motivo),
              flush=True)
        return False
    uso = uso_de_astraura() if (hazlo and not forzar and not caido) else "libre"
    if hazlo and uso == "uso":
        ahora = time.time()
        desde = _leer_estado().get("uso_desde")
        desde = desde if isinstance(desde, (int, float)) and not isinstance(desde, bool) else ahora
        if uso_tolerable(desde, ahora):
            print("[%s] espero: %s, pero Astraura está en uso (una build le quita la RAM al BitNet; "
                  "lleva %d min así, compilo a los %d)"
                  % (time.strftime("%H:%M"), motivo, (ahora - desde) // 60, ESPERA_MAX_EN_USO_S // 60), flush=True)
            _guardar(dict(_leer_estado(), silencio_desde=None, uso_desde=desde))
            return False
        print("[%s] Astraura lleva %d min en uso sin pausa: compilo igual con el turno de la máquina"
              % (time.strftime("%H:%M"), (ahora - desde) // 60), flush=True)
    if hazlo and uso == "sin-respuesta":
        ahora = time.time()
        desde = _leer_estado().get("silencio_desde")
        desde = desde if isinstance(desde, (int, float)) and not isinstance(desde, bool) else ahora
        if silencio_tolerable(desde, ahora):
            print("[%s] espero: %s, pero Astraura no contesta (lleva %d min así; compilo a los %d)"
                  % (time.strftime("%H:%M"), motivo, (ahora - desde) // 60,
                     ESPERA_MAX_SIN_RESPUESTA_S // 60), flush=True)
            _guardar(dict(_leer_estado(), silencio_desde=desde))
            return False
        print("[%s] Astraura lleva %d min sin contestar: compilo igual (el turno le pide la RAM)"
              % (time.strftime("%H:%M"), (ahora - desde) // 60), flush=True)
    if hazlo and publicacion_va_a_compilar(_leer_estado(PUBLICACION)):
        print("[%s] espero: %s, pero la publicación en marcha va a compilar: su build sirve"
              % (time.strftime("%H:%M"), motivo), flush=True)
        return False
    # (2026-10-31, IND1029) Intentar artefacto del CI antes de compilar local.
    if hazlo:
        print("[%s] busco artefacto del CI: %s" % (time.strftime("%H:%M"), motivo), flush=True)
        artefacto = artefacto_ci_disponible(actual)
        if artefacto:
            sha, build_id = artefacto
            print("[%s] artefacto del CI: %s (build %s)" % (time.strftime("%H:%M"), sha[:12], build_id[:12]), flush=True)
            return True
    libre = espacio_libre_gb()
    if hazlo and not hay_sitio_para_compilar(libre):
        # Antes de decir que no, se recoge lo que dejó la compilación anterior.
        quitados = liberar_lo_propio()
        if quitados:
            libre = espacio_libre_gb()
            print("[%s] recojo lo mío antes de rendirme (%s): quedan %.1f GB"
                  % (time.strftime("%H:%M"), ", ".join(quitados), libre), flush=True)
    if hazlo and not hay_sitio_para_compilar(libre):
        aviso = ("no compilo: quedan %.1f GB libres y hacen falta %.1f (ya tiré lo mío; "
                 "esto es disco del Mac, no de Genesis)" % (libre, MINIMO_LIBRE_GB))
        print("[%s] %s" % (time.strftime("%H:%M"), aviso), flush=True)
        _guardar(dict(_leer_estado(), estado="sin-sitio", ok=False, error=aviso,
                      visto=time.strftime("%Y-%m-%d %H:%M:%S")))
        return False
    if hazlo:
        print("[%s] RECONSTRUYO: %s" % (time.strftime("%H:%M"), motivo), flush=True)
        _guardar(dict(_leer_estado(), silencio_desde=None, uso_desde=None))
        datos = reconstruir(actual) or {}
        if datos.get("por_memoria") and camino_de_build(None, _leer_estado(), time.time(), actual)[0] == "a1":
            print("[%s] la build de la Mac murió por memoria: COMPILO EN EL A1" % time.strftime("%H:%M"), flush=True)
            compilar_en_el_a1(actual, de_espera, urgente=urgencia_a1(caido, entradas))
        elif caido and datos.get("estado") != "al-dia":
            _guardar(dict(_leer_estado(), estado="caido-sin-build"))
        return True

    # Compilar no es servir: si otro compiló (publicar.py), basta con reiniciar.
    pendiente = id_del_build(dist=DIST_BUILD) if build_terminado() else None
    reinicia, porque = decidir_reinicio(pendiente or id_del_build(),
                                        estado.get("build_servido"))
    if reinicia:
        print("[%s] REINICIO: %s" % (time.strftime("%H:%M"), porque), flush=True)
        reiniciar_mando()
        return True

    print("[%s] espero: %s" % (time.strftime("%H:%M"), motivo), flush=True)
    # Se anota igual: así Genesis puede decir «al día» con fecha, no de memoria.
    _guardar(dict(estado, visto=time.strftime("%Y-%m-%d %H:%M:%S"), huella_vista=actual, silencio_desde=None,
                  **({"estado": "caido-sin-build"} if caido else {})))
    return False


#: (REC1113A, 12-11) El servicio vive días (KeepAlive) y Python no relee lo que ya importó: el arreglo de
#: una build del A1 llegaba a main y el servicio seguía lanzando la build VIEJA hasta que alguien lo
#: reiniciaba a mano. Si cambia su propio código (o el de las piezas que importa para compilar), entre
#: pasada y pasada se reemplaza a sí mismo (`execv`: mismo pid para launchd, nada se mata).
CODIGO_PROPIO = ("reconstruir_mando.py", "compilar_en_a1.py", "oracle_nodo.py", "con-turno.py")


def huella_codigo(carpeta=None, nombres=CODIGO_PROPIO):
    """(ruta, mtime_ns, tamaño) de las piezas del propio servicio; las que faltan cuentan como None."""
    carpeta = carpeta or os.path.dirname(os.path.abspath(__file__))
    filas = []
    for n in nombres:
        try:
            st = os.stat(os.path.join(carpeta, n))
            filas.append((n, st.st_mtime_ns, st.st_size))
        except OSError:
            filas.append((n, None, None))
    return tuple(filas)


def codigo_cambiado(al_arrancar, ahora) -> bool:
    """PURA: ¿hay que releerse? Solo si el propio script sigue ahí (un checkout a medias que lo quita
    no puede dejar al servicio ejecutando un archivo que no existe) y algo cambió desde el arranque."""
    if not al_arrancar or not ahora:
        return False
    propio = dict((n, m) for n, m, _t in ahora).get(CODIGO_PROPIO[0])
    return propio is not None and tuple(ahora) != tuple(al_arrancar)


def main() -> int:
    if "--una-vez" in sys.argv:
        una_pasada(forzar="--ya" in sys.argv)
        return 0
    print("Reconstructor de Genesis · cada %d s · el build va con el turno de la máquina"
          % INTERVALO_S, flush=True)
    al_arrancar = huella_codigo()
    while True:
        try:
            una_pasada()
        except Exception as e:
            print("reconstruir-mando: %s: %s" % (type(e).__name__, e), flush=True)
        time.sleep(INTERVALO_S)
        if codigo_cambiado(al_arrancar, huella_codigo()):
            print("[%s] mi código cambió en el disco: me releo" % time.strftime("%H:%M"), flush=True)
            os.execv(sys.executable, [sys.executable, os.path.abspath(__file__)] + sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main() or 0)
