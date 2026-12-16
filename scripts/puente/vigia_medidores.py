#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Vigía de medidores: lee TODOS los medidores de Genesis y arregla lo que pueda, solo.

Alex (2026-09-22): «todos los medidores y todos los procesos activos deben ser analizados
por los directores verificadores en todo el tiempo y solucionar cualquier situación
automáticamente».

POR QUÉ HACÍA FALTA, con el caso que lo provocó. Esta noche el orquestador se quedó 123
MINUTOS repitiendo «tReintento esperando aprobación» —una tarea que había plantado una
prueba y que ya ni estaba en la cola— con los otros dos trabajadores de la Mac parados.
Todo estaba a la vista en los medidores: 1 agente, 7 «listas» que en realidad esperaban a
otra tarea, el pulso sin moverse. Nadie los miraba. Los directores que había vigilaban
cada uno su parcela (la nube, el reparto, la memoria); ninguno miraba el TABLERO, que es
justo lo que mira Alex cuando dice «esto está mal».

Esto lo mira entero cada `INTERVALO_S`, y cada situación que reconoce lleva su remedio:

  · agente atascado en aprobación → soltar la puerta (la rama se conserva)
  · agente callado más de la cuenta → reorganizar (el orquestador vence su arriendo)
  · hay atraso y sitio libre en la nube → desplegar
  · la pantalla es más vieja que el código → reconstruir
  · ninguna tarea se puede coger porque la cadena está rota → decirlo en el canal, con
    nombres, en vez de dejar un «7 listas» que no es verdad

Lo que NO hace, a propósito:
  · No inventa remedios: si no reconoce la situación, la anota y calla. Un vigía que
    adivina es peor que ninguno.
  · No toca nada que esté avanzando: «nada en marcha se interrumpe» vale también aquí.
  · No decide por Alex: lo que necesita sus manos (una clave, un check-in) se queda en
    «Te toca a ti», que para eso está.

  python3 scripts/puente/vigia_medidores.py            # servicio
  python3 scripts/puente/vigia_medidores.py --una-vez  # una pasada, imprime y sale
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
MANDO = os.environ.get("STARSEED_MANDO_URL", "http://localhost:9002")
ESTADO = os.path.join(RAIZ, "starseed_memory_root", "mando", "vigia-medidores.json")
INTERVALO_S = int(os.environ.get("STARSEED_VIGIA_S", "120"))
#: DIR1125O: cada cuánto se recoge el almacenamiento de todos los medios (Mac, Maggabox, A1, Drive).
RECOGER_ALMACEN_S = int(os.environ.get("STARSEED_ALMACEN_S", "600"))
_ULTIMA_RECOGIDA_ALMACEN = 0.0

#: Los medidores que se leen enteros en cada pasada. Son los mismos que ve Alex.
MEDIDORES = ("agentes", "en-curso", "listas", "bloqueadas", "contenedores", "proveedores", "tokens")

#: Minutos que un agente puede estar sin escribir antes de considerarlo atascado. El
#: orquestador ya corta a los 5-15 min por bytes; esto es la red de seguridad de después.
CALLADO_MIN = int(os.environ.get("STARSEED_VIGIA_CALLADO_MIN", "25"))
#: Minutos en «esperando aprobación» antes de soltar la puerta. El orquestador tiene su
#: propio tope (20 min); esto cubre el caso de que ese tope no llegue a aplicarse.
APROBACION_MIN = int(os.environ.get("STARSEED_VIGIA_APROBACION_MIN", "30"))

#: Archivo del medidor de tokens por segundo (contiene también diez_minutos con la media de 10 min).
TOKENS_POR_SEGUNDO = os.path.join(RAIZ, "starseed_memory_root", "mando", "tokens-por-segundo.json")

#: Ruta al archivo de estado del túnel Astraura (se escribe al publicar el túnel).
TUNEL_ASTRAURA = os.path.expanduser("~/.starseed/tunel-astraura.json")
#: URL local del backend Astraura, o la del entorno.
ASTRAURA_LOCAL = os.environ.get("ASTRAURA_LOCAL_URL") or "http://127.0.0.1:8000"
#: Umbral máximo de segundos sin nube (60 min).
NUBE_ASTRAURA_MAX_S = 60 * 60


# ---------------------------------------------------------------------------
# Diagnóstico: PURO. Entra lo que dicen los medidores, sale una lista de problemas.
# ---------------------------------------------------------------------------

def _min_de(texto) -> int:
    """Minutos que hay en un texto tipo «97 min» o «2 min»; 0 si no se puede leer."""
    for trozo in str(texto or "").split():
        if trozo.isdigit():
            return int(trozo)
    return 0


def _hay_gasto(filas) -> bool:
    """PURA: ¿alguna fuente CON contador mide algo distinto de cero?

    Se miran las dos cifras que trae cada fila —la de los últimos segundos y la media del
    minuto—, porque el gasto va a ráfagas y el instantáneo es cero casi siempre. Mirar
    solo el instantáneo hacía que el vigía gritara con 6,5 tok/s de media en pantalla.
    """
    for f in filas or ():
        for campo in (f.get("etapa"), f.get("porque")):
            for trozo in str(campo or "").replace(",", ".").split():
                try:
                    if float(trozo) > 0:
                        return True
                except ValueError:
                    continue
    return False


def astraura_sin_nube(estado, ahora, backend_vivo, umbral_s=NUBE_ASTRAURA_MAX_S):
    """PURA: devuelve un problema si Astraura lleva más de umbral_s sin nube.

    Devuelve None si `estado` no es un dict, si su `t` no es un número
    (int o float, y no bool) o si `backend_vivo` es falso.
    Si `ahora - t >= umbral_s`, devuelve el problema. Si no, None.
    """
    if not isinstance(estado, dict):
        return None
    t = estado.get("t")
    if not isinstance(t, (int, float)) or isinstance(t, bool):
        return None
    if not backend_vivo:
        return None
    if ahora - t >= umbral_s:
        import time as _time
        porque = "la web y la app no llegan a Astraura: su túnel no se publica desde las %s (el backend local sí responde)" % _time.strftime("%H:%M", _time.localtime(t))
        return {
            "clave": "astraura", "tipo": "astraura_sin_nube", "quien": "túnel de la Mac",
            "porque": porque,
            "remedio": "avisar_astraura_sin_nube",
        }
    return None


def leer_estado_tunel(ruta=None):
    """PURA: lee el estado del túnel Astraura desde la ruta dada.

    Si `ruta` es None, se resuelve a `TUNEL_ASTRAURA` al llamar (no como valor por defecto).
    Devuelve el JSON leído, o `{}` si no existe o no se puede leer.
    """
    if ruta is None:
        ruta = TUNEL_ASTRAURA
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        if isinstance(datos, dict):
            return datos
    except (OSError, ValueError):
        pass
    return {}


def backend_astraura_vivo(url=None, timeout=3.0):
    """PURA: comprueba si el backend local de Astraura responde.

    Si `url` es None, usa `ASTRAURA_LOCAL`. True solo si la llamada a /api/ping
    devuelve status == 200; False con cualquier excepción.
    """
    if url is None:
        url = ASTRAURA_LOCAL
    try:
        with urllib.request.urlopen(url.rstrip("/") + "/api/ping", timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


def leer_tokens_diez_min(ruta: str):
    """PURA: lee el `total` de `diez_minutos` del archivo de tokens.

    Devuelve float o None si no hay archivo, JSON roto, `diez_minutos` es null
    o `total` no es un número. Nunca lanza.
    """
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return None
    diez = datos.get("diez_minutos")
    if not isinstance(diez, dict):
        return None
    total = diez.get("total")
    try:
        return float(total)
    except (TypeError, ValueError):
        return None


#: «Buscar más capacidad» guarda aquí lo último que midió (lo lanza la autocuración cada 30 min).
BUSCAR_CAPACIDAD = os.path.expanduser("~/.starseed/buscar-capacidad.json")
BUSCAR_FRESCO_S = 40 * 60


def nube_sin_hueco(estado_buscar, ahora) -> str:
    """PURA: el motivo por el que la nube NO está ociosa por culpa nuestra, o "".

    (2026-10-23) «Nube ociosa» salía con 3 jobs en marcha en el tope a la vez y 0 tareas
    elegibles (175 esperando a otra y 28 con sus tres envíos gastados): los contenedores tenían
    huecos, pero no había trabajo que la nube pudiera coger, y los directores «reparaban» cada
    10 min sin poder cambiar nada. Si «Buscar más capacidad» acaba de medirlo, se le cree."""
    if not isinstance(estado_buscar, dict):
        return ""
    try:
        visto = time.mktime(time.strptime(str(estado_buscar.get("visto") or ""), "%Y-%m-%d %H:%M:%S"))
    except ValueError:
        return ""
    if ahora - visto > BUSCAR_FRESCO_S:
        return ""
    linea = next((l for l in str(estado_buscar.get("resumen") or "").splitlines()
                  if l.startswith("· Nube")), "")
    if "el tope a la vez" in linea:
        return "la nube está en su tope de jobs a la vez"
    if "0 tarea(s) elegible(s)" in linea and not any(
            "reabiertas" in str(h) or "lanzando" in str(h) for h in estado_buscar.get("hechas") or []):
        return "no hay tareas que la nube pueda coger"
    return ""


def diagnosticar(medidores: dict, callado_min=CALLADO_MIN, aprobacion_min=APROBACION_MIN,
                 nube_sin_hueco_porque: str = "", tokens_diez_min=None) -> list:
    """PURA: de los detalles de los medidores a la lista de situaciones con remedio.

    Cada problema es {clave, tipo, quien, porque, remedio}. `remedio` es el nombre de la
    acción, no la acción: quien decide y quien ejecuta van separados a propósito, para que
    esto se pueda probar sin tocar la máquina.

    `tokens_diez_min`: si es un número > 0, hay gasto medido en la media de 10 minutos y
    no se avisa de «tokens_ciegos» aunque las filas del minuto den 0.
    """
    problemas = []

    agentes = (medidores.get("agentes") or {}).get("filas") or []
    for f in agentes:
        estado = str(f.get("estado") or "")
        etapa = str(f.get("etapa") or "")
        desde = _min_de(f.get("desde"))
        if "aprobaci" in etapa.lower() and desde >= aprobacion_min:
            problemas.append({
                "clave": "agentes", "tipo": "aprobacion_eterna", "quien": f.get("id") or "?",
                "porque": "lleva %d min esperando un visto bueno que no llega" % desde,
                "remedio": "soltar_aprobacion",
            })
        elif estado == "callado" and desde >= callado_min:
            problemas.append({
                "clave": "agentes", "tipo": "agente_callado", "quien": f.get("id") or "?",
                "porque": "lleva %d min sin escribir" % desde,
                "remedio": "reorganizar",
            })

    listas = medidores.get("listas") or {}
    filas_listas = listas.get("filas") or []
    atadas = [f for f in filas_listas if "espera" in str(f.get("estado") or "")]
    libres = [f for f in filas_listas if f not in atadas]
    if filas_listas and not libres:
        problemas.append({
            "clave": "listas", "tipo": "cadena_rota", "quien": ", ".join(str(f.get("id")) for f in atadas[:6]),
            "porque": "%d tarea(s) definidas y NINGUNA se puede coger: todas esperan a otra" % len(atadas),
            "remedio": "avisar_cadena_rota",
        })

    cont = medidores.get("contenedores") or {}
    resumen_cont = str(cont.get("resumen") or "")
    n_agentes = len(agentes)
    # `n_agentes` cuenta TODOS los medios (Mac y nube): si hay uno escribiendo, el
    # enjambre está vivo y no hay nada que arrancar.
    if libres and n_agentes == 0:
        problemas.append({
            "clave": "agentes", "tipo": "trabajo_sin_nadie", "quien": str(len(libres)),
            "porque": "hay %d tarea(s) que se pueden coger y ningún agente trabajando" % len(libres),
            "remedio": "arrancar_enjambre",
        })
    # (2026-09-23) Alex: «no funciona la autoverificación, 4 agentes y 0 tokens». Y era
    # verdad que no funcionaba: el vigía no miraba el medidor de tokens siquiera, así que
    # nadie cruzaba «hay agentes escribiendo» con «se miden cero tokens». Esa contradicción
    # es exactamente lo que el vigía existe para cazar, y la cazaba un humano mirando la
    # pantalla. Ahora la caza él: si hay agentes trabajando, se mide 0 y el propio medidor
    # NO nombra a nadie sin contador, es que falta una fuente por medir.
    tokens = medidores.get("tokens") or {}
    if tokens:
        resumen_tok = str(tokens.get("resumen") or "")
        filas_tok = tokens.get("filas") or []
        ciegos = [f for f in filas_tok if "sin contador" in str(f.get("estado") or "")]
        midiendo = _hay_gasto([f for f in filas_tok if f not in ciegos])
        hay_gasto_diez_min = isinstance(tokens_diez_min, (int, float)) and tokens_diez_min > 0
        if n_agentes > 0 and not midiendo and not ciegos and not hay_gasto_diez_min:
            problemas.append({
                "clave": "tokens", "tipo": "tokens_ciegos", "quien": str(n_agentes),
                "porque": "hay %d agente(s) escribiendo y el medidor da 0 tok/s sin decir quién"
                          " no tiene contador: falta una fuente por medir" % n_agentes,
                "remedio": "avisar_tokens_ciegos",
            })
        if not resumen_tok:
            problemas.append({
                "clave": "tokens", "tipo": "tokens_mudos", "quien": "com.starseed.tokens",
                "porque": "el medidor de tokens no escribe su resumen: el servicio puede estar caído",
                "remedio": "avisar_tokens_ciegos",
            })

    if libres and "libre" in resumen_cont and " 0 libre" not in resumen_cont and not nube_sin_hueco_porque:
        problemas.append({
            "clave": "contenedores", "tipo": "nube_ociosa", "quien": "nube",
            "porque": "hay atraso y sitio libre en la nube",
            "remedio": "desplegar_nube",
        })

    return problemas


def resumir(problemas: list) -> str:
    """PURA: una línea legible con lo que se ha encontrado."""
    if not problemas:
        return "todo en orden"
    return " · ".join("%s (%s)" % (p["tipo"], p["quien"]) for p in problemas)


# ---------------------------------------------------------------------------
# Lectura y remedios: aquí SÍ se toca la máquina.
# ---------------------------------------------------------------------------

def leer_medidores() -> dict:
    salida = {}
    for clave in MEDIDORES:
        try:
            with urllib.request.urlopen("%s/api/mando/medidores?clave=%s" % (MANDO, clave), timeout=20) as r:
                salida[clave] = (json.loads(r.read().decode("utf-8")) or {}).get("detalle") or {}
        except (urllib.error.URLError, ValueError, OSError):
            salida[clave] = {}
    return salida


def _sh(orden, timeout=120):
    try:
        r = subprocess.run(orden, cwd=RAIZ, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except Exception as e:
        return 1, "%s: %s" % (type(e).__name__, e)


AVISOS = os.path.expanduser("~/.starseed/vigia-avisos.json")


def _avisar(texto: str, cada_s: int = 3600) -> str:
    """Al Chat Director, como mucho una vez por hora el MISMO aviso. (2026-10-08) Avisaba con
    `scripts/puente/puente-de-mando.py decir`, que desapareció al renombrar el Puente a
    Genesis (2026-10-07): cada aviso salía «no pude avisar» y nadie se enteraba de nada."""
    try:
        with open(AVISOS, encoding="utf-8") as f:
            dados = json.load(f)
    except (OSError, ValueError):
        dados = {}
    if time.time() - float(dados.get(texto, 0)) < cada_s:
        return "ya avisado en la última hora"
    try:
        import director_chat

        director_chat.publicar(texto, de="vigia-medidores", rol="director", tipo="aviso")
    except Exception as e:  # noqa: BLE001
        return "no pude avisar (%s)" % type(e).__name__
    dados[texto] = time.time()
    try:
        with open(AVISOS, "w", encoding="utf-8") as f:
            json.dump({k: v for k, v in dados.items() if time.time() - float(v) < 86400}, f, ensure_ascii=False)
    except OSError:
        pass
    return "avisado en el canal"


# ── DIR1111N · una lectura de límites de Claude que se queda vieja se dice, una vez ───────────
# El 2026-11-11 se vio que la lectura llevaba 5 días parada (el servicio de medidores no existía y
# `claude -p /usage` ya no traía los límites) y nadie lo sabía: el Director presidente nunca elegía a
# Claude («sin lectura no se arriesga»). Ahora el vigía lo dice en el Chat Director.
AVISO_LECTURA = os.path.expanduser("~/.starseed/vigia-lectura-claude.json")
LECTURA_VIEJA_MIN = 180  # el presidente exige < 120 min; con 3 h no se avisa por un hueco normal


def aviso_lectura_claude(datos_limites: dict, ahora, previo: dict, error_medidor: str | None = None):
    """PURA. (texto|None, estado_nuevo). Avisa UNA vez por cada lectura que envejece; al llegar una
    lectura fresca se olvida el aviso y, si vuelve a envejecer, se avisa otra vez."""
    import limites_claude

    est = limites_claude.estado(datos_limites if isinstance(datos_limites, dict) else {}, ahora)
    hace = est.get("lectura_hace_min")
    lecturas = (datos_limites or {}).get("lecturas") or [] if isinstance(datos_limites, dict) else []
    t = lecturas[-1].get("t") if lecturas and isinstance(lecturas[-1], dict) else None
    vieja = hace is None or hace >= LECTURA_VIEJA_MIN
    if not vieja:
        return None, {}
    if (previo or {}).get("avisada") == (t or "sin lectura"):
        return None, previo
    if hace is None:
        cuando = "no hay ninguna lectura de los límites de Claude"
    elif hace >= 2 * 1440:
        cuando = "la última lectura de los límites de Claude es de hace %d días" % round(hace / 1440)
    else:
        cuando = "la última lectura de los límites de Claude es de hace %d h" % round(hace / 60)
    texto = ("AVISO · %s. Mientras no haya una lectura de menos de 2 h, el Director presidente no elige "
             "a Claude («sin lectura no se arriesga»)." % cuando)
    if error_medidor:
        texto += " Último intento del lector por terminal: %s." % str(error_medidor)[:160]
    texto += " Para ver el estado: python3 scripts/puente/limites_claude.py estado"
    return texto, {"avisada": t or "sin lectura", "t": ahora.isoformat()}


def vigilar_lectura_claude(ahora=None, leer_limites=None, ruta=AVISO_LECTURA, publicar=None, ruta_medidores=None) -> str:
    """Lee la lectura de límites, decide con `aviso_lectura_claude` y publica en el chat si toca."""
    from datetime import datetime

    import limites_claude

    ahora = ahora or datetime.now().astimezone()
    datos = (leer_limites or limites_claude.leer)()
    try:
        with open(ruta, encoding="utf-8") as f:
            previo = json.load(f)
    except (OSError, ValueError):
        previo = {}
    error = None
    try:
        with open(ruta_medidores or os.path.expanduser("~/.starseed/medidores-credito.json"), encoding="utf-8") as f:
            error = ((json.load(f).get("medidores") or {}).get("claude") or {}).get("error")
    except (OSError, ValueError, AttributeError):
        pass
    texto, nuevo = aviso_lectura_claude(datos, ahora, previo if isinstance(previo, dict) else {}, error)
    if texto:
        if publicar is None:
            import director_chat

            publicar = lambda t: director_chat.publicar(t, de="vigia-medidores", rol="director", tipo="aviso")  # noqa: E731
        publicar(texto)  # si falla, no se anota y se reintenta en la pasada siguiente
    if nuevo != previo:
        try:
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(nuevo, f)
        except OSError:
            pass
    return "avisado" if texto else ("vieja, ya avisada" if nuevo else "al día")


def orden_repartir_nube(simular=True):
    """PURA (AUT1116A): la orden del reparto que mira si hay atraso para la nube, con la misma cesión que
    usan el director de la nube y el botón «Buscar más capacidad»."""
    orden = [sys.executable, os.path.join(RAIZ, "scripts", "puente", "repartir-a-nube.py"), "--tope", "8", "--ceder"]
    return orden + ["--simular"] if simular else orden


def orden_lanzar_nube():
    """PURA (AUT1116A): la orden que lanza la nube con lo que cede la tanda de la Mac."""
    return [sys.executable, os.path.join(RAIZ, "scripts", "puente", "nube-gh.py"),
            "lanzar", "--tope", "8", "--trabajadores", "4", "--minutos", "45", "--ceder"]


def aplicar(problema: dict) -> str:
    """Ejecuta el remedio y devuelve lo que pasó, en castellano."""
    remedio = problema.get("remedio")
    quien = problema.get("quien") or ""

    if remedio in ("soltar_aprobacion", "reorganizar"):
        # El desatascador es quien sabe soltar puertas y vencer arriendos sin romper nada.
        rc, salida = _sh([sys.executable, os.path.join(RAIZ, "scripts", "puente", "desatascar.py")])
        return "desatascador: %s" % ("ok" if rc == 0 else salida.strip()[-120:] or "falló")

    if remedio == "arrancar_enjambre":
        # (2026-10-08) Aquí el remedio era una frase —«el vigilante lo relanza solo en menos de
        # 90 s»— y durante 35 min no fue verdad: había un orquestador VIVO sin hacer nada (el
        # vigilante solo relanza si no hay ninguno). Ahora se mira de verdad: si hay un
        # orquestador parado con listas, se reinicia; si no hay ninguno, se despierta al
        # vigilante en el acto. Lo único que sigue sin tocarse es un árbol sucio.
        #
        # (2026-11-02, SUP0211J) «Sucio» es lo que el GUARDIA del orquestador llama ajeno
        # (`arbol_de_trabajo.clasificar`), no cualquier línea de `git status`: la contabilidad propia
        # (PUENTE-DE-MANDO.md, colas re-apuntadas o archivadas) la commitea él al arrancar y el
        # estorbo lo aparta. Contándolo todo, el vigía se negaba a curar con solo eso en el árbol.
        rc, salida = _sh(["git", "status", "--porcelain"], timeout=30)
        if rc:
            return "no pude leer el árbol de main: %s" % salida.strip()[-120:]
        try:
            import arbol_de_trabajo

            _mias, _estorbo, sucios = arbol_de_trabajo.clasificar(salida, raiz=RAIZ)
        except Exception:  # noqa: BLE001  sin el clasificador, todo cuenta (el lado seguro)
            sucios = [l[3:].strip() for l in salida.splitlines() if l.strip()]
        if sucios:
            return "el árbol tiene %d archivo(s) ajenos sin commitear y el enjambre no arranca con eso: %s" % (
                len(sucios), ", ".join(sucios[:3]))
        try:
            import atasco_orquestador

            cura = atasco_orquestador.curar()
        except Exception as e:  # noqa: BLE001
            return "no pude mirar el orquestador: %s" % type(e).__name__
        if cura.get("accion") == "reiniciado":
            return "orquestador parado reiniciado: %s" % cura.get("motivo")
        if cura.get("accion") == "vigilando":
            return "orquestador parado desde hace %s s (%s): lo reinicio si sigue así" % (
                cura.get("desde_s", 0), cura.get("motivo"))
        if cura.get("accion") == "sin_orquestador":
            # Como mucho un despertar cada 5 min: si el arranque falla por otra causa, el
            # vigilante ya espera y avisa; reiniciarlo en bucle no lo arregla.
            marca = os.path.expanduser("~/.starseed/vigia-despertar.txt")
            try:
                if time.time() - os.path.getmtime(marca) < 300:
                    return "sin orquestador: ya desperté al vigilante hace menos de 5 min"
            except OSError:
                pass
            try:
                import asignar_huecos

                with open(marca, "w") as f:
                    f.write(time.strftime("%Y-%m-%d %H:%M:%S"))
                return ("sin orquestador: despierto al vigilante ya" if asignar_huecos.despertar_vigilante()
                        else "sin orquestador y no pude despertar al vigilante")
            except Exception as e:  # noqa: BLE001
                return "sin orquestador; despertar falló: %s" % type(e).__name__
        return "el orquestador trabaja (%s): el medidor irá al día en la próxima lectura" % cura.get("motivo")

    if remedio == "desplegar_nube":
        # Se pregunta ANTES si hay algo que mandar. Sin esto el vigía lanzaba un reparto
        # cada dos minutos para que contestara «0 tareas (ninguna)»: ruido y máquina
        # gastada, que es justo lo que este servicio existe para evitar.
        # (AUT1116A, MEDIDO el 16-11 a las 19:59) Sin `--ceder`, el reparto deja en la Mac TODO lo que está
        # en la tanda viva y con el orquestador parado (44 listas, ninguna en marcha) contestaba «0 tareas»:
        # «no hay atraso que la nube pueda coger». Con `--ceder` aplica la misma regla que el director de la
        # nube y el botón: la Mac se guarda sus próximas rondas y lo demás es cedible.
        rc, salida = _sh(orden_repartir_nube(simular=True), timeout=90)
        if "0 tareas" in salida:
            return "no hay atraso que la nube pueda coger: no despliego"
        rc, salida = _sh(orden_lanzar_nube(), timeout=300)
        return "nube: %s" % ("lanzada" if rc == 0 else salida.strip()[-120:] or "no se pudo")

    if remedio == "avisar_cadena_rota":
        # No hay arreglo automático posible: alguien tiene que decidir si se reencola la
        # raíz o se descarta la rama entera. Lo que SÍ se puede es no callárselo.
        return _avisar("AVISO · ninguna tarea se puede coger: %s. La cadena está rota en la raíz." % quien)

    if remedio == "avisar_tokens_ciegos":
        # Tampoco tiene arreglo automático: si hay gasto que nadie cuenta, alguien tiene
        # que añadir la fuente. Lo que no puede pasar es que la pantalla enseñe un 0 y
        # nadie se entere de que ese 0 es una ceguera, no una medida.
        return _avisar("AVISO · el medidor de tokens da 0 con %s agente(s) trabajando: "
                       "hay una fuente sin contador que no está nombrada." % quien)

    if remedio == "avisar_astraura_sin_nube":
        # No hay arreglo automático: el monitor del túnel lo rehace solo.
        # Si sigue avisando, hay que reiniciar el contenedor del túnel.
        return _avisar("AVISO · " + str(problema.get("porque") or "Astraura sin nube") +
                       ". El monitor del túnel lo rehace solo; si sigue, hay que reiniciar com.starseed.astraura.tunnel.")

    return "sin remedio conocido"


def una_pasada(aplicar_remedios=True) -> dict:
    # (2026-10-05) Primero, que el propio Genesis esté vivo y con disco: si no responde se
    # reinicia solo y si falta sitio se limpia lo regenerable (autocuracion_mando.py). Sin
    # esto, todo lo de abajo leía «{}» de un Genesis caído y nadie lo levantaba.
    autocuracion = {}
    if aplicar_remedios:
        try:
            import autocuracion_mando
            autocuracion = autocuracion_mando.revisar()
            for h in autocuracion.get("hechos") or []:
                print("    autocuración: %s" % h, flush=True)
        except Exception as e:
            print("vigia-medidores: autocuración: %s: %s" % (type(e).__name__, e), flush=True)
    medidores = leer_medidores()
    if aplicar_remedios:
        try:
            vigilar_lectura_claude()  # DIR1111N
        except Exception as e:  # noqa: BLE001
            print("vigia-medidores: lectura de Claude: %s: %s" % (type(e).__name__, e), flush=True)
    try:
        with open(BUSCAR_CAPACIDAD, encoding="utf-8") as f:
            sin_hueco = nube_sin_hueco(json.load(f), time.time())
    except (OSError, ValueError):
        sin_hueco = ""
    tokens_diez_min = leer_tokens_diez_min(TOKENS_POR_SEGUNDO)
    problemas = diagnosticar(medidores, nube_sin_hueco_porque=sin_hueco, tokens_diez_min=tokens_diez_min)
    try:
        sin_nube = astraura_sin_nube(leer_estado_tunel(), time.time(), backend_astraura_vivo())
    except Exception as e:
        print("vigia-medidores: astraura: %s: %s" % (type(e).__name__, e), flush=True)
    if sin_nube is not None:
        problemas.append(sin_nube)
    hechos = []
    if aplicar_remedios:
        for p in problemas:
            hechos.append({**p, "resultado": aplicar(p)})
        # (2026-10-08) Ramas con revisión bloqueante que se quedaron en «pendiente_aprobacion»:
        # nadie las miraba y bloqueaban su cadena. Se reparan en cada pasada (idempotente:
        # una vez creada la sucesora, la original queda «sustituida»).
        try:
            import desatascar

            for frase in desatascar.reparar_aprobaciones_pendientes():
                print("    aprobaciones: %s" % frase, flush=True)
            for frase in desatascar.reparar_eslabones_rotos():
                print("    cadenas: %s" % frase, flush=True)
        except Exception as e:  # noqa: BLE001
            print("vigia-medidores: aprobaciones: %s: %s" % (type(e).__name__, e), flush=True)
    datos = {
        "visto": time.strftime("%Y-%m-%d %H:%M:%S"),
        "medidores": {k: (v.get("resumen") or "") for k, v in medidores.items()},
        "problemas": problemas,
        "hechos": hechos,
        "resumen": resumir(problemas),
        "autocuracion": {k: autocuracion.get(k) for k in ("responde", "libre_gb", "hechos") if k in autocuracion},
    }
    try:
        os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
        with open(ESTADO, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
    except OSError:
        pass
    print("[%s] %s" % (time.strftime("%H:%M"), datos["resumen"]), flush=True)
    for h in hechos:
        print("    %s (%s) → %s" % (h["tipo"], h["quien"], h["resultado"]), flush=True)
    return datos


DIRECTORIO = os.path.dirname(os.path.abspath(__file__))


def huellas_del_puente(modulos=None, directorio=DIRECTORIO) -> dict:
    """{archivo: (mtime, tamaño)} de los módulos de `scripts/puente/` que este proceso ya cargó.

    (OPO1011, 2026-10-10) El vigía vive días en el mismo proceso y Python guarda cada `import`
    para siempre: medido hoy, el vigía arrancado el 09-10 a las 23:33 seguía corriendo la
    autocuración de antes de las 05:14, así que el ciclo del A1 de Oracle (y cualquier arreglo
    posterior en `autocuracion_mando`, `desatascar`…) NO se ejecutaba aunque estuviera en main.
    """
    salida = {}
    for m in list((modulos if modulos is not None else sys.modules).values()):
        ruta = getattr(m, "__file__", None) or ""
        if not ruta.endswith(".py") or os.path.dirname(os.path.abspath(ruta)) != directorio:
            continue
        try:
            st = os.stat(ruta)
        except OSError:
            continue
        salida[os.path.abspath(ruta)] = (int(st.st_mtime), st.st_size)
    return salida


def codigo_cambiado(antes: dict, ahora: dict) -> list:
    """PURA. Los archivos ya cargados cuyo contenido cambió en disco (o desaparecieron)."""
    return sorted(r for r, h in (antes or {}).items() if (ahora or {}).get(r) != h)


def main() -> int:
    if "--una-vez" in sys.argv:
        una_pasada(aplicar_remedios="--solo-mirar" not in sys.argv)
        return 0
    print("Vigía de medidores · cada %d s · mira %s" % (INTERVALO_S, ", ".join(MEDIDORES)), flush=True)
    huellas = {}
    while True:
        try:
            una_pasada()
        except Exception as e:
            print("vigia-medidores: %s: %s" % (type(e).__name__, e), flush=True)
        # DIR1125O: el medidor de almacenamiento solo lee `~/.starseed/capacidades-nodos.json`, y nadie lo escribía desde el 23-11.
        global _ULTIMA_RECOGIDA_ALMACEN
        if time.time() - _ULTIMA_RECOGIDA_ALMACEN >= RECOGER_ALMACEN_S:
            _ULTIMA_RECOGIDA_ALMACEN = time.time()
            try:
                subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "recopilar-capacidades-nodos.py")],
                               capture_output=True, timeout=120)
            except Exception as e:
                print("vigia-medidores: almacenamiento: %s: %s" % (type(e).__name__, e), flush=True)
        # Entre pasadas: si cambió el código de algo que ya importó, se vuelve a ejecutar a sí
        # mismo (mismo PID para launchd, mismo python con su permiso de disco) con el código nuevo.
        ahora = huellas_del_puente()
        cambiados = codigo_cambiado(huellas, ahora) if huellas else []
        if cambiados:
            print("vigia-medidores: código nuevo en %s: me recargo" % ", ".join(os.path.basename(c) for c in cambiados[:6]),
                  flush=True)
            os.execv(sys.executable, [sys.executable] + sys.argv)
        huellas = {**ahora, **{r: h for r, h in huellas.items() if r not in ahora}}
        time.sleep(INTERVALO_S)


if __name__ == "__main__":
    sys.exit(main() or 0)
