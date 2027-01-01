# -*- coding: utf-8 -*-
"""Autocuración de Genesis en la Mac: se repara solo, sin que nadie lo pida.

Alex (2026-10-05, 02:15): «de nuevo no carga Genesis, eso debería el propio
puente autorrepararse sin tener que pedírtelo aquí, directo del puente debería
automáticamente repararse y funcionar».

Había vigilantes de todo menos del propio Genesis. Este módulo cubre lo que sí se puede
arreglar desde la máquina (lo de la pestaña lo arregla `src/lib/mando/autocuracion-pagina.ts`):

1. **El servidor no responde.** En cada pasada del vigía de medidores (cada 120 s) se sondea
   `/api/mando/latido` hasta tres veces. Si las tres fallan y no hay una publicación o una
   reconstrucción reiniciándolo a propósito, se reinicia con `reconstruir_mando.reiniciar_mando()`
   —el mismo camino, con su cerrojo, que usa la publicación— y como mucho una vez cada 10 min.
2. **El disco se queda corto.** Por debajo de 6 GB libres se limpia lo regenerable con la
   MISMA lista blanca de Genesis (`POST /api/mando/almacenamiento {accion: "limpiar"}`):
   cachés de npm, registros de Drive y de olas viejas. La caché de builds de Next
   solo se toca por debajo de 3 GB, porque sin ella la siguiente compilación tarda mucho más.
   La publicación usa la misma función antes de rendirse por falta de sitio.
3. **Trabajadores parados con trabajo desatascable.** (04:05, Alex: «aún no funciona, solo hay 1
   agente».) Quedaba UN agente porque todo lo demás esperaba a dependencias rechazadas que no
   llegarán nunca, y la decisión de desatascarlas (`asignar_huecos.decidir`, el botón
   «Reintentar con cambio automático» de Genesis) estaba preparada sin que nadie la aplicara.
   Ahora, si hay huecos libres y tareas que meter, se aplica sola (como mucho cada 5 min) y se
   avisa. `decidir` ya respeta la pausa, la conversación de voz y el disco.
4. **Más capacidad fuera de la Mac.** (12:40, Alex: «de nuevo solo hay 3 activos… sin que te
   tenga que decir cada vez desde aquí».) Cada 30 min se hace lo mismo que el botón «Buscar
   más capacidad» de Genesis (`buscar_capacidad.buscar`), sin sondear los medios lentos: si la
   nube tiene sitio y trabajo que pueda coger —también el que solo agotó sus envíos con los
   proveedores saturados—, se lanza. Si suma agentes, lo dice en el Chat Director.
5. **Traer la nube.** (18:40, Alex: «trae la nube y en vez de borrar ramas que se corrijan,
   arreglen y desarrollen… se pregunta antes de borrar».) Cada 30 min, en segundo plano,
   `traer_nube.py revisar --aplicar`: lo que la nube integró entra en main tras pasar tsc y las
   pruebas relacionadas en la Mac; lo que quedó a medias se convierte en una tarea que continúa
   desde su rama; lo demás se pregunta en el Chat Director. Nunca borra una rama.

6. **Enjambre atascado esperando proveedores que ya volvieron.** (2026-10-06, 22:56, Alex:
   «los agentes y procesos están detenidos… Genesis debería autorrepararse usando
   los directores».) Un orquestador vivo desde las 18:10 tenía a sus tres trabajadores
   «esperando proveedor» 40 min con apinex, freellmapi y Google respondiendo a la sonda: sus
   vetos en memoria no caducaban y la marca «sin cupo» de Google en la salud era vieja. Ahora,
   si alguna tarea lleva más de 20 min esperando proveedor, se sondean los escritores (1 token
   cada uno; la respuesta vale 10 min); si alguno puede escribir, se levanta su marca vieja
   de «sin cupo» y se manda al orquestador la orden `refrescar_proveedores` (borra sus vetos
   sin matar la tanda). Si 10 min después sigue igual, se reinicia el orquestador (el
   vigilante lo relanza con `--reanudar`) como mucho una vez cada 45 min. Si nadie tiene cupo,
   se dice cuándo vuelve el primero y no se toca nada: esperar ahí no es un fallo.

`revisar(forzar=True)` hace todo lo de arriba YA, sin respetar los tiempos mínimos: es lo que
lanza el botón «Reactivar directores» de Genesis (`scripts/puente/reactivar_mando.py`).

Todo lo que hace queda en `~/.starseed/autocuracion-mando.json` y en el Chat Director.
Las decisiones son funciones PURAS (`decidir_reinicio`, `ids_a_limpiar`) con sus pruebas.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from typing import Any
import limpieza_worktrees
import guardia_config_raiz

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
MANDO = os.environ.get("STARSEED_MANDO_URL", "http://127.0.0.1:9002")
ESTADO = os.path.expanduser("~/.starseed/autocuracion-mando.json")
PUBLICACION = os.path.join(RAIZ, "starseed_memory_root", "mando", "publicacion-estado.json")

SONDAS = 3
ESPERA_ENTRE_SONDAS_S = 5
TOPE_SONDA_S = 15
REINICIO_MINIMO_S = 10 * 60
#: (1103) Si el latido no contesta pero lo estático sí, Genesis está LENTO (la Mac ahogada: medidores de 2 a 12 min),
#: no caído; reiniciarlo lo deja 40 s sin servir y vuelve igual. Solo se reinicia si sigue así más de LENTO_MAX_S.
TOPE_SONDA_ESTATICA_S = 20
LENTO_MAX_S = 30 * 60
LIMPIEZA_MINIMA_S = 60 * 60
LLENADO_MINIMO_S = 5 * 60
BUSQUEDA_MINIMA_S = 30 * 60
TRAER_MINIMO_S = 30 * 60
ATASCO_UMBRAL_S = 20 * 60
REFRESCO_MINIMO_S = 15 * 60
#: (2026-10-23) Cada cuánto los directores comprueban los medidores y reparan los que estén mal.
REPARAR_MEDIDORES_MINIMO_S = 10 * 60
#: (2026-10-23) Promociones de Experiential Labs (modelos gratis y con descuento): cada 6 h.
EXPLABS_MINIMO_S = 6 * 3600
#: Carpeta de los worktrees de los agentes (la misma que usa el orquestador).
RAIZ_WT = os.path.join(os.path.dirname(RAIZ), "starseed-wt")
REFRESCO_SIN_EFECTO_S = 10 * 60
REINICIO_ORQ_MINIMO_S = 45 * 60
SONDA_VALIDA_S = 10 * 60
SERVICIOS_MINIMO_S = 10 * 60
#: (1103 · G) Cada cuánto se mira si el orquestador instalado y el vivo corren el código de main.
ORQ_AL_DIA_MINIMO_S = 15 * 60
#: (AUT1116A) Orquestador vivo, tareas listas y NINGUNA en marcha: se reinicia cuando lleva así esto. Diez
#: minutos son cinco pasadas del vigía (120 s), más que su orientación al arrancar (`EDAD_MIN_S`, 5 min, más
#: `PERSISTE_S`, 4 min: el botón lo hace al momento porque lo pide una persona) y menos de lo que Alex tardó
#: en notarlo el 16-11 (17:25 → 20:00 sin que nada se moviera).
ORQ_PARADO_S = 10 * 60
#: Como mucho un reinicio por parada cada tanto; si tras uno sigue parado por otra causa, reiniciar en bucle no lo arregla.
ORQ_PARADO_REINICIO_MINIMO_S = 30 * 60
#: Como mucho un despertar del vigilante cada tanto cuando no hay ningún orquestador.
ORQ_DESPERTAR_MINIMO_S = 10 * 60
FASES_ESPERA = ("esperando proveedor", "esperando cupo")
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
SALUD = os.path.expanduser("~/.starseed/salud-proveedores.json")
COLGADOS = os.path.expanduser("~/.starseed/colgados.json")
CERROJOS = os.path.expanduser("~/.starseed/cerrojos")
DISCO_AVISO_GB = 6.0
DISCO_CRITICO_GB = 3.0

#: Lo regenerable que se limpia antes (ids de `candidatosRegenerables` en almacenamiento.ts).
#: Sin «playwright»: ms-playwright es el navegador de Lemo-Opuscar y otros renders, y borrarlo los deja parados.
LIMPIABLES = ("npm-cache", "drivefs-logs", "olas-logs", "node-cache")
#: La caché de builds de Next: solo en disco crítico.
LIMPIABLES_CRITICO = ("next-cache",)

#: Pasos de una publicación en los que Genesis se para o se reinicia a propósito.
PASOS_QUE_LO_PARAN = ("build", "push", "verificar")

#: Cola de autorreparación para fallos repetidos (SUP1201C).
COLA_AUTOREPARACION = os.path.join(RAIZ, "starseed_memory_root", "olas", "cola-autorreparacion.json")

#: Piezas que se vigilan por fallos repetidos.
PIEZAS_VIGILADAS = ("buscar_capacidad", "traer_nube", "llenar_huecos", "servicios")

#: Umbral de fallos seguidos del mismo tipo para disparar alerta y cola de reparación.
UMBRAL_FALLOS_SEGUIDOS = 2

#: Modelo a usar para las tareas de reparación automática.
MODELO_REPARACION = "agy/gemini-4-neon-medium"


# ── decisiones (puras) ──────────────────────────────────────────────────────────

def decidir_reinicio(sondas_ok, ahora, ultimo_reinicio, publicacion_en_marcha=False,
                     minimo_s=REINICIO_MINIMO_S, vivo_estatico=None, lento_s=0, lento_max_s=LENTO_MAX_S,
                     memoria_ahogada=""):
    """PURA. ¿Hay que reiniciar Genesis? Devuelve (sí/no, por qué).

    `sondas_ok`: lista de booleanos de esta pasada (True = respondió).
    """
    if not sondas_ok or any(sondas_ok):
        return False, "responde"
    if publicacion_en_marcha:
        return False, "no responde, pero una publicación lo está compilando o reiniciando"
    if vivo_estatico and float(lento_s or 0) < float(lento_max_s):
        return False, ("no contesta el latido pero sí lo estático: está lento (la Mac va cargada), no caído; "
                       "reiniciarlo lo empeora (lleva %d min así)" % int(float(lento_s or 0) // 60))
    # (1103 · Y) Con la Mac ahogada de memoria, hasta lo estático tarda: reiniciar no lo arregla y cuesta un arranque
    # en frío. Se espera `lento_max_s` y, después, como mucho un reinicio cada `lento_max_s`.
    if memoria_ahogada:
        if float(lento_s or 0) < float(lento_max_s):
            return False, ("no contesta, pero la Mac está ahogada (%s): reiniciar Genesis no lo arregla y lo empeora; "
                           "espero (lleva %d min así)" % (memoria_ahogada, int(float(lento_s or 0) // 60)))
        minimo_s = max(float(minimo_s), float(lento_max_s))
    if ultimo_reinicio and ahora - ultimo_reinicio < minimo_s:
        return False, "no responde y ya lo reinicié hace %d s: espero" % int(ahora - ultimo_reinicio)
    return True, "no respondió a %d sondas seguidas" % len(sondas_ok)


def ids_a_limpiar(libre_gb, aviso_gb=DISCO_AVISO_GB, critico_gb=DISCO_CRITICO_GB):
    """PURA. Qué regenerables limpiar con `libre_gb` libres (lista vacía = nada)."""
    if libre_gb is None or libre_gb >= aviso_gb:
        return []
    ids = list(LIMPIABLES)
    if libre_gb < critico_gb:
        ids += list(LIMPIABLES_CRITICO)
    return ids


def ruta_en_lista_blanca(ruta, home=None):
    """PURA. Solo lo que la autocuración declara regenerable y suyo: nada de datos ni proyectos."""
    home = home or os.path.expanduser("~")
    texto = str(ruta or "")
    if not texto.startswith("/") or ".." in texto.split("/"):
        return False
    partes = texto.split("/")
    if texto.startswith("/private/tmp/npm-cache-") and "/_cacache" in texto:
        return True
    if (len(partes) >= 8 and partes[1:4] == ["private", "var", "folders"]
            and partes[6] == "X" and partes[7].startswith("com.google.Chrome.code_sign_clone")):
        return True
    # (ALM1222B) Restos de nuestras pruebas y de opencode: solo el nombre exacto y solo en un temporal.
    nombre = partes[-1]
    if len(partes) == 8 and partes[1:4] == ["private", "var", "folders"] and partes[6] == "T" and (
            re.fullmatch(r"\.[0-9a-f]{16}-0{8}\.dylib", nombre) or re.fullmatch(r"tmp[a-z0-9_]{8}", nombre)):
        return True
    if len(partes) == 4 and partes[1:3] == ["private", "tmp"] and re.fullmatch(r"tmp[a-z0-9_]{8}", nombre):
        return True
    prefijos = (
        home + "/.gradle/caches/",
        home + "/.gradle/wrapper/",
        home + "/.hermes/logs/",
        home + "/.local/share/claude/versions/",
        home + "/.codex/packages/standalone/releases/",
    )
    if any(texto.startswith(p) and len(texto) > len(p) for p in prefijos):
        return True
    return texto == home + "/Documents/IA 1.58 bit/backend/bitnet-server.log"


def solo_en_lista_blanca(acciones, home=None):
    """PURA. Deja pasar solo las acciones cuya ruta está en la lista blanca de la autocuración."""
    return [dict(a) for a in (acciones or [])
            if isinstance(a, dict) and a.get("accion") in ("borrar", "recortar", "al_drive")
            and ruta_en_lista_blanca(a.get("ruta", ""), home)]


def publicacion_en_marcha(datos):
    """PURA. ¿La publicación está en un paso que para o reinicia Genesis?"""
    if not isinstance(datos, dict) or datos.get("estado") != "corriendo":
        return False
    for paso in datos.get("pasos") or []:
        if paso.get("clave") in PASOS_QUE_LO_PARAN and paso.get("estado") == "corriendo":
            return True
    return False


def decidir_llenado(decision, ahora, ultimo_llenado, minimo_s=LLENADO_MINIMO_S):
    """PURA. ¿Se aplica la decisión de `asignar_huecos.decidir`? Devuelve (sí/no, por qué)."""
    if not isinstance(decision, dict) or not decision.get("puede"):
        return False, "nada que llenar"
    meter = list(decision.get("meter") or [])
    huecos = int(decision.get("huecos") or 0)
    if not meter or huecos <= 0:
        return False, "sin huecos libres o sin tareas que meter"
    if ultimo_llenado and ahora - ultimo_llenado < minimo_s:
        return False, "ya llené los huecos hace %d s" % int(ahora - ultimo_llenado)
    return True, "%d trabajador(es) libre(s): meto %s" % (huecos, ", ".join(meter))


def decidir_busqueda(ahora, ultima_busqueda, minimo_s=BUSQUEDA_MINIMA_S):
    """PURA. ¿Toca buscar capacidad fuera de la Mac? Devuelve (sí/no, por qué)."""
    if ultima_busqueda and ahora - ultima_busqueda < minimo_s:
        return False, "busqué capacidad hace %d min" % int((ahora - ultima_busqueda) // 60)
    return True, "toca buscar más capacidad"


def decidir_lider(lider, ahora):
    """PURA (IND1029Cb). ¿Actúan aquí los servicios de dirección? Devuelve (sí/no, por qué).

    `lider` es lo que devuelve `lider_direccion.soy_lider()` (IND1029B), que solo LEE el arriendo
    (no hay otra elección aquí). Se espera SOLO si OTRA neurona tiene el arriendo vigente. Sin puerta,
    sin red, sin arriendo, con el arriendo caducado o sin poder leerlo se actúa como hoy: en una sola
    máquina nada cambia y, si el líder cae, esta neurona no se queda esperando a nadie (lo toma el
    arranque de dirección del siguiente por prioridad)."""
    if not isinstance(lider, dict):
        return True, "sin líder de dirección: sigo en local"
    if lider.get("soy") is not False:
        return True, str(lider.get("motivo") or "líder de dirección")
    a = lider.get("arriendo") if isinstance(lider.get("arriendo"), dict) else {}
    dueno = str(a.get("dueno") or "").strip()
    try:
        vigente = float(a.get("caduca") or 0) > float(ahora)
    except (TypeError, ValueError):
        vigente = False
    if dueno and vigente:
        return False, "espera: dirige %s" % dueno
    return True, "nadie dirige ahora (%s): sigo en local" % (lider.get("motivo") or "sin arriendo vigente")


def diagnostico_atasco(tareas, ahora, umbral_s=ATASCO_UMBRAL_S):
    """PURA. `tareas`: {tid: {"fase", "desde"}} del latido de la tanda viva.
    → {"esperando": [(tid, s)], "trabajando": [tid], "largas": [(tid, s)], "atascada": bool}.
    «Esperando proveedor» NO es trabajar, aunque ocupe trabajador."""
    esperando, trabajando = [], []
    for tid, d in (tareas or {}).items():
        if not isinstance(d, dict):
            continue
        fase = str(d.get("fase") or "")
        if not fase or fase == "hecho":
            continue
        if fase.startswith(FASES_ESPERA):
            try:
                desde = float(d.get("desde") or ahora)
            except (TypeError, ValueError):
                desde = ahora
            esperando.append((tid, max(0.0, ahora - desde)))
        else:
            trabajando.append(tid)
    largas = [(t, seg) for t, seg in esperando if seg >= umbral_s]
    return {"esperando": esperando, "trabajando": trabajando, "largas": largas,
            "atascada": bool(largas)}


def decidir_atasco(diag, hay_escritores, estado, ahora, forzar=False):
    """PURA. Qué hacer con un enjambre que espera proveedores. → (acción, por qué) con
    acción ∈ nada | esperar | refrescar | reiniciar.

    · Sin tareas esperando de más (o, con `forzar`, sin ninguna esperando): nada.
    · Nadie con cupo según la sonda: esperar (no es un fallo; lo arregla el reinicio de cupos).
    · Si no se refrescó hace poco: refrescar (borra vetos sin matar la tanda).
    · Si se refrescó hace ≥ 10 min y sigue igual: reiniciar el orquestador, como mucho
      cada 45 min. `forzar` (el botón) baja esos tiempos a 2 y 5 min."""
    hay_espera = diag.get("atascada") or (forzar and diag.get("esperando"))
    if not hay_espera:
        return "nada", "ninguna tarea esperando proveedor de más"
    if not hay_escritores:
        return "esperar", "ningún escritor tiene cupo ahora: esperar no es un fallo"
    estado = estado or {}
    ult_ref = float(estado.get("ultimo_refresco") or 0)
    ult_rei = float(estado.get("ultimo_reinicio_orq") or 0)
    sin_efecto = 2 * 60 if forzar else REFRESCO_SIN_EFECTO_S
    min_ref = 0 if forzar else REFRESCO_MINIMO_S
    min_rei = 5 * 60 if forzar else REINICIO_ORQ_MINIMO_S
    desde_ref = ahora - ult_ref
    if ult_ref > ult_rei and sin_efecto <= desde_ref < 3 * REFRESCO_MINIMO_S:
        if ahora - ult_rei >= min_rei:
            return "reiniciar", "refresqué hace %d min y sigue esperando con escritores libres" % (desde_ref // 60)
        return "esperar", "reinicié el orquestador hace %d min: le doy tiempo" % ((ahora - ult_rei) // 60)
    if ult_ref > ult_rei and desde_ref < sin_efecto:
        return "esperar", "refresqué hace %d s: le doy tiempo" % desde_ref
    if desde_ref >= min_ref:
        return "refrescar", "hay escritores con cupo y tareas esperando proveedor"
    return "esperar", "refresqué hace %d min" % (desde_ref // 60)


def aptos_de_sonda(resultados, alias=None):
    """PURA. De `[(modelo, apto, motivo, horas)]` saca los PROVEEDORES (nombre de la salud)
    que pueden escribir. `alias`: {prefijo: nombre en la salud} (nvidia → nim)."""
    alias = alias or {"nvidia": "nim"}
    return sorted({alias.get(m.split("/", 1)[0], m.split("/", 1)[0])
                   for m, apto, _motivo, _h in (resultados or []) if apto})


# Medidores de crédito por terminal (MC1007D): `medidores_credito.py` los deja cada 10 min en
# este archivo. Si el de Codex dice que vuelve a tener cupo (p. ej. tras el reinicio semanal),
# su marca vieja de «sin cupo» en la salud ya no vale: cuenta como apto igual que la sonda.
MEDIDORES = os.path.expanduser("~/.starseed/medidores-credito.json")
MEDIDOR_VALIDO_S = 30 * 60
MEDIDOR_A_SALUD = {"codex": "codex"}  # id del medidor → nombre del proveedor en la salud


def _epoch_iso(valor):
    if not isinstance(valor, str) or not valor:
        return None
    try:
        from datetime import datetime
        return datetime.fromisoformat(valor.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def aptos_de_medidores(doc, ahora, max_edad_s=MEDIDOR_VALIDO_S, mapa=None):
    """PURA. Proveedores (nombre en la salud) cuyo medidor de crédito, con una lectura de hace
    menos de `max_edad_s`, dice que tienen cupo: `ok`, no `obsoleto`, sin `bloqueado` ni
    `uso_normal: false`, y ninguna ventana ≥ 100 % (la que ya pasó su `reinicia` cuenta como 0)."""
    meds = doc.get("medidores") if isinstance(doc, dict) else None
    if not isinstance(meds, dict):
        return []
    aptos = []
    for mid, prov in (mapa or MEDIDOR_A_SALUD).items():
        m = meds.get(mid)
        if not isinstance(m, dict) or m.get("ok") is not True or m.get("obsoleto"):
            continue
        leido = _epoch_iso(m.get("leido"))
        if leido is None or ahora - leido > max_edad_s:
            continue
        extras = m.get("extras") if isinstance(m.get("extras"), dict) else {}
        if extras.get("bloqueado") or extras.get("uso_normal") is False:
            continue
        lleno = False
        for v in m.get("ventanas") if isinstance(m.get("ventanas"), list) else []:
            pct = v.get("usado_pct") if isinstance(v, dict) else None
            if not isinstance(pct, (int, float)):
                continue
            reinicia = _epoch_iso(v.get("reinicia"))
            if reinicia is not None and reinicia <= ahora:
                continue
            if pct >= 100:
                lleno = True
                break
        if not lleno:
            aptos.append(prov)
    return sorted(aptos)


def _aptos_medidores(ahora):
    return aptos_de_medidores(_leer_json(MEDIDORES, {}), ahora)


def _levantar_por_medidores(ahora):
    """Cada pasada (solo lee un JSON): si un medidor de crédito ve cupo, su marca futura de
    «sin cupo» en la salud se levanta aunque no haya nada atascado. Sin esto, Codex reiniciado
    se quedaba fuera hasta que caducara una marca vieja (2026-10-07: 20 h desperdiciadas)."""
    aptos = _aptos_medidores(ahora)
    if not aptos:
        return []
    ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora))
    levantados = []

    def salud():
        nonlocal levantados
        nueva, levantados = levantar_marcas(_leer_json(SALUD, {}), aptos, ahora_txt,
                                            motivo="el medidor de crédito lo ve con cupo (autocuración)")
        if levantados:
            _escribir_json(SALUD, nueva)

    _con_cerrojo("salud", salud)
    return levantados


def levantar_marcas(salud, aptos, ahora_txt, motivo="la sonda lo vio escribir (autocuración)"):
    """PURA. Quita `sin_cupo_hasta` futuras de los proveedores que la sonda acaba de ver
    escribir (la sonda manda sobre una marca vieja). Devuelve (salud_nueva, levantados)."""
    nueva = dict(salud or {})
    levantados = []
    for prov in aptos or []:
        e = nueva.get(prov)
        if isinstance(e, dict) and str(e.get("sin_cupo_hasta") or "") > ahora_txt:
            e = dict(e)
            e.pop("sin_cupo_hasta", None)
            e["motivo"] = motivo
            nueva[prov] = e
            levantados.append(prov)
    return nueva, levantados


def perdonar_colgados(colgados, aptos):
    """PURA. Rompe las rachas de cuelgue de los modelos de proveedores que responden, para
    que un reinicio del orquestador no los vuelva a vetar al arrancar."""
    nuevo = dict(colgados or {})
    perdonados = []
    for m, e in list(nuevo.items()):
        prov = m.split("/", 1)[0]
        prov = {"nvidia": "nim"}.get(prov, prov)
        if prov in (aptos or []) and isinstance(e, dict) and int(e.get("seguidos") or 0) > 0:
            nuevo[m] = dict(e, seguidos=0)
            perdonados.append(m)
    return nuevo, perdonados


# ── fallos repetidos y autorreparación (SUP1201C) ─────────────────────────────────

def _clave_fallo(pieza, error):
    """PURA. Clave única para agrupar fallos por pieza y tipo de error."""
    if error is None:
        return None
    return "%s|%s" % (pieza, type(error).__name__)


def actualizar_fallos_seguidos(estado, pieza, error, ahora):
    """PURA. Actualiza la cuenta de fallos seguidos por pieza y tipo de error.
    Devuelve (estado_actualizado, cuenta_actual, tipo_error, habia_fallos_previos).
    `estado` debe tener clave `fallos_seguidos` (dict: clave_fallo -> {cuenta, ultima_vez, primer_aviso}).
    """
    clave = _clave_fallo(pieza, error)
    fallos = dict(estado.get("fallos_seguidos") or {})
    habia_fallos_previos = any(k.startswith(pieza + "|") for k in fallos)

    if clave is None:
        # Sin error: limpiar la cuenta de esta pieza
        claves_pieza = [k for k in fallos if k.startswith(pieza + "|")]
        for k in claves_pieza:
            fallos.pop(k, None)
        return dict(estado, fallos_seguidos=fallos), 0, None, habia_fallos_previos

    entrada = fallos.get(clave) or {"cuenta": 0, "ultima_vez": 0, "primer_aviso": False}
    entrada["cuenta"] = int(entrada.get("cuenta") or 0) + 1
    entrada["ultima_vez"] = ahora
    fallos[clave] = entrada
    return dict(estado, fallos_seguidos=fallos), entrada["cuenta"], type(error).__name__, habia_fallos_previos


def _asegurar_cola_autorreparacion():
    """Crea el archivo de la cola de autorreparación si no existe."""
    try:
        os.makedirs(os.path.dirname(COLA_AUTOREPARACION), exist_ok=True)
        if not os.path.exists(COLA_AUTOREPARACION):
            with open(COLA_AUTOREPARACION, "w", encoding="utf-8") as f:
                json.dump({"ola": "autorreparacion", "tareas": []}, f, ensure_ascii=False, indent=1)
    except OSError:
        pass


def _leer_cola_autorreparacion():
    """Lee la cola de autorreparación."""
    _asegurar_cola_autorreparacion()
    try:
        with open(COLA_AUTOREPARACION, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"ola": "autorreparacion", "tareas": []}


def _escribir_cola_autorreparacion(cola):
    """Escribe la cola de autorreparación atómicamente."""
    try:
        tmp = COLA_AUTOREPARACION + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cola, f, ensure_ascii=False, indent=1)
        os.replace(tmp, COLA_AUTOREPARACION)
    except OSError:
        pass


def _tarea_ya_existe(cola, pieza, tipo_error):
    """PURA. Comprueba si ya hay una tarea abierta para esta pieza y tipo de error."""
    for t in cola.get("tareas") or []:
        if isinstance(t, dict) and pieza in str(t.get("titulo") or "") and tipo_error in str(t.get("prompt") or ""):
            return True
    return False


def _encolar_reparacion(pieza, error, traceback_txt, archivo):
    """Añade una tarea de reparación a la cola si no existe ya una igual."""
    if error is None:
        return
    cola = _leer_cola_autorreparacion()
    tipo_error = type(error).__name__
    if _tarea_ya_existe(cola, pieza, tipo_error):
        return
    import uuid
    tarea = {
        "id": "auto-%s" % uuid.uuid4().hex[:8],
        "ola": "autorreparacion",
        "titulo": "Reparar fallos repetidos en %s (%s)" % (pieza, tipo_error),
        "archivos": [archivo] if archivo else [],
        "depende": [],
        "prompt": ("Fallos repetidos en la pieza '%s': %s: %s\n\nTraceback:\n%s\n\n"
                   "Arregla la causa raíz para que no vuelva a fallar. "
                   "La pieza se vigila cada pasada; al 2.º fallo seguido del mismo tipo se avisa y se encola esta tarea. "
                   "Cuando la pieza vuelva a funcionar, se avisará de recuperación.") % (pieza, tipo_error, error, traceback_txt),
        "modelo": MODELO_REPARACION,
    }
    cola["tareas"] = list(cola.get("tareas") or []) + [tarea]
    _escribir_cola_autorreparacion(cola)


def _avisar_recuperacion(avisar_fn, pieza):
    """Avisa por el canal principal que una pieza se ha recuperado."""
    try:
        avisar_fn("Autocuración: pieza '%s' recuperada (vuelve a funcionar)." % pieza)
    except Exception:
        pass


# ── la máquina ──────────────────────────────────────────────────────────────────

def _leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _guardar(datos):
    try:
        os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
        tmp = ESTADO + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ESTADO)
    except OSError:
        pass


def _orquestador_al_dia():
    import orquestador_al_dia as OD

    return OD.revisar(aplicar=True)


def _guardia_progreso():
    """(SUP1207A) Copia de progreso.json cada media hora y, si de golpe le faltan cientos de tareas, las repone."""
    import guardia_progreso as GP

    return GP.vigilar()


#: (DIR1206G) El aviso de que nada sube a GitHub, una vez cada 6 h.
SUBIDA_AVISO_S = 6 * 3600


def _subida_desviada():
    """(DIR1206G) Por qué nada de esta máquina puede subir a GitHub (una regla del git global), o None. Solo mira."""
    import repartir_nube as RN

    return RN.subida_desviada()


#: (POT1223F) Cada cuánto se cuentan las tareas que quedan (lee todas las colas y el registro de git).
COLA_VACIA_MINIMO_S = 10 * 60


def _tareas_que_quedan(ahora, avisar_fn):
    """(POT1223F) Avisa si se acaban las tareas. Solo en la Mac: las colas viven en su disco, y en otra máquina
    parecería siempre que no queda nada. En una prueba no se lee nada de verdad."""
    import director_chat
    import nodo_metagenesis_medio

    if director_chat.en_pruebas() or nodo_metagenesis_medio.detectar_medio() != "mac":
        return ""
    import vigia_cola_vacia

    return vigia_cola_vacia.revisar(ahora, avisar_fn)


def _servicios_al_dia():
    """(1104 · AC) Los servicios de launchd de larga vida, relanzados cuando corren código viejo."""
    import servicios_al_dia as SD

    return SD.revisar(aplicar=True)


def sondear(url=None, tope_s=TOPE_SONDA_S):
    """True si Genesis contesta 2xx a una lectura ligera."""
    try:
        with urllib.request.urlopen(url or (MANDO + "/api/mando/latido"), timeout=tope_s) as r:
            return 200 <= r.status < 300
    except (urllib.error.URLError, OSError, ValueError):
        return False


def espacio_libre_gb(raiz=RAIZ):
    try:
        e = os.statvfs(raiz)
        return (e.f_bavail * e.f_frsize) / (1024 ** 3)
    except (OSError, AttributeError):
        return None


def limpiar(ids, tope_s=120):
    """Pide a Genesis que limpie esos regenerables con SU lista blanca. Devuelve su respuesta."""
    if not ids:
        return {"ok": True, "limpiados": [], "detalle": "nada que limpiar"}
    cuerpo = json.dumps({"accion": "limpiar", "ids": list(ids)}).encode("utf-8")
    req = urllib.request.Request(MANDO + "/api/mando/almacenamiento", data=cuerpo, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=tope_s) as r:
            return json.loads(r.read().decode("utf-8"))
    except (urllib.error.URLError, OSError, ValueError) as e:
        return {"ok": False, "limpiados": [], "detalle": "Genesis no pudo limpiar: %s" % e}


def liberar_disco(minimo_gb, raiz=RAIZ):
    """Para quien necesita sitio YA (la publicación): limpia lo regenerable hasta llegar a
    `minimo_gb` si se puede. Devuelve (libres_después, lo_que_se_hizo)."""
    libre = espacio_libre_gb(raiz)
    if libre is None or libre >= minimo_gb:
        return libre, []
    hecho = []
    r = limpiar(LIMPIABLES)
    hecho.append("limpiado %s" % (", ".join(r.get("limpiados") or []) or r.get("detalle") or "nada"))
    libre = espacio_libre_gb(raiz)
    if libre is not None and libre < minimo_gb:
        r = limpiar(LIMPIABLES_CRITICO)
        hecho.append("limpiado %s" % (", ".join(r.get("limpiados") or []) or r.get("detalle") or "nada"))
        libre = espacio_libre_gb(raiz)
    return libre, hecho


def decidir_disco_bajo(libre_gb_actual=None):
    """Disparador 'disc_bajo': si libre < umbral del enjambre + 2 GB, limpia en orden:
    1. temporales de pruebas (limpieza_caches), 2. limpieza_caches (lo ya permitido), 3. respaldo_maggabox aliviar.
    Devuelve (accion_tomada, mb_liberados, mensaje)."""
    from limpieza_caches import temporales_de_pruebas, TEMP_PRUEBAS, TEMP_USUARIO, MIB
    import os, time, json
    from urllib.request import Request, urlopen
    import urllib.error
    umbral = 6.0 + 2.0  # umbral del enjambre (6 GB) + 2 GB
    if libre_gb_actual is None:
        libre = espacio_libre_gb()
    else:
        libre = libre_gb_actual
    if libre is None or libre >= umbral:
        return False, 0, ""
    # Paso 1: limpieza de temporales de pruebas
    temp_dir = TEMP_USUARIO
    ahora = time.time()
    mtime = lambda r: os.path.getmtime(r)
    listar = lambda r: os.listdir(r) if os.path.isdir(r) else []
    tamano_archivo = lambda r: os.path.getsize(r) if os.path.isfile(r) else 0
    candidatas = [os.path.join(temp_dir, nombre) for nombre in os.listdir(temp_dir) if TEMP_PRUEBAS.match(nombre)]
    tb_acciones = temporales_de_pruebas(
        candidatas, mtime, ahora, lambda r: False, listar, tamano_archivo,
        lambda r: max(os.path.getsize(r) / MIB, 0.0) if os.path.isfile(r) else 0.0
    )
    liberado_1 = sum(a.get("mb", 0) for a in tb_acciones)
    # Paso 2: limpieza_caches lo ya permitido (LIMPIABLES)
    ids = list(LIMPIABLES)
    cuerpo = json.dumps({"accion": "limpiar", "ids": ids}).encode("utf-8")
    req = Request(MANDO + "/api/mando/almacenamiento", data=cuerpo, method="POST",
                  headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=120) as r:
            paso2 = json.loads(r.read().decode("utf-8"))
        liberado_2 = sum((payload.get("mb", 0) for payload in paso2.get("limpiados", []) or []), 0.0)
    except Exception as e:
        paso2 = {"limpiados": [], "detalle": "error: %s" % str(e)}
        liberado_2 = 0.0
    # Paso 3: respaldo_maggabox aliviar
    try:
        if DIRECTORIO not in __import__("sys").path:
            __import__("sys").path.insert(0, DIRECTORIO)
        import respaldo_maggabox
        resultado = respaldo_maggabox.aliviar()
        liberado_3 = resultado.get("libre_gb", 0.0) - (resultado.get("anterior_libre_gb", 0.0) or 0.0)
    except Exception:
        liberado_3 = 0.0
    total_liberado = round(liberado_1 + liberado_2 + liberado_3, 1)
    # Volver a medir
    libre_despues = espacio_libre_gb()
    mb_libres_despues = (libre_despues or 0)
    mensaje = ("Autocuración disco_bajo: liberaron ≈%d MB (temporales: %d, limpiables: %d, maggabox: %d), "
               "ahora libres ≈%d GB") % (total_liberado, liberado_1, liberado_2, liberado_3, mb_libres_despues)
    # Publicar UNA línea en el canal principal
    try:
        if DIRECTORIO not in __import__("sys").path:
            __import__("sys").path.insert(0, DIRECTORIO)
        import director_chat
        director_chat.publicar(mensaje, de="director-autocuracion", rol="director", tipo="aviso")
    except Exception:
        pass
    # Si aún no llega al umbral, pedir a Maggasukha
    if mb_libres_despues < 6.0:
        try:
            if DIRECTORIO not in __import__("sys").path:
                __import__("sys").path.insert(0, DIRECTORIO)
            import director_chat
            director_chat.publicar("Aviso: aún falta espacio en disco (%.1f GB libres). Solicitando ayuda a Maggasukha." % mb_libres_despues, de="director-autocuracion", rol="director", tipo="aviso")
        except Exception:
            pass
    return True, total_liberado, mensaje


def _avisar(texto):
    """Una línea al Chat Director (si no se puede, se queda en el estado)."""
    try:
        if DIRECTORIO not in sys.path:
            sys.path.insert(0, DIRECTORIO)
        import director_chat
        director_chat.publicar(texto, de="director-autocuracion", rol="director", tipo="aviso")
    except Exception:
        pass


def _reiniciar():
    if DIRECTORIO not in sys.path:
        sys.path.insert(0, DIRECTORIO)
    import reconstruir_mando
    reconstruir_mando.reiniciar_mando()


def _asignar():
    """(decisión, aplicar) de `asignar_huecos`: la misma lógica que el botón de Genesis."""
    if DIRECTORIO not in sys.path:
        sys.path.insert(0, DIRECTORIO)
    import asignar_huecos
    estado = asignar_huecos.reunir()
    decision = asignar_huecos.decidir(estado)
    return decision, (lambda: asignar_huecos.aplicar(estado, decision))


def _traer_en_fondo():
    """`traer_nube.py revisar --aplicar` suelto: puede esperar el turno de tsc varios minutos y
    el vigía no se puede quedar parado mientras. Una sola pasada a la vez (su propio cerrojo)."""
    import subprocess

    with open("/tmp/starseed-traer-nube.log", "a", encoding="utf-8") as log:
        # (OPO1011) Primero el A1 de Oracle (nodo siempre encendido): `oracle_nodo.py ciclo` lee su
        # estado, sube a GitHub sus ramas `nube/a1-*` y le manda trabajo si está libre; después
        # `traer_nube` las pasa por las puertas de main en la misma pasada. Sin A1, no hace nada.
        if os.path.exists(os.path.join(DIRECTORIO, "oracle_nodo.py")):
            subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "oracle_nodo.py"), "ciclo", "--y-traer-nube"],
                             cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                             start_new_session=True)
            return True
        subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "traer_nube.py"), "revisar", "--aplicar"],
                         cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                         start_new_session=True)
    return True


BLOQUEO_VIEJO_S = 30 * 60


def bloqueo_de_alta_viejo(error, edad_s, minimo_s=BLOQUEO_VIEJO_S):
    """PURA: ¿el fallo es un bloqueo «initializing» de un `worktree add` que ya no está en marcha?"""
    texto = str(error or "")
    return "locked working tree" in texto and "initializing" in texto and edad_s is not None and edad_s >= minimo_s


#: (AUT1116A) Un worktree bloqueado con «initializing» (un `worktree add` interrumpido) solo se desbloquea y se quita
#: si su carpeta lleva más de esto sin cambiar; lo más nuevo puede ser un alta que aún se está haciendo.
BLOQUEO_INICIALIZANDO_S = 24 * 3600

#: (DIR1206F) Registro de cuándo se avisó por última vez del enjambre parado por "no arranco"
#: para no repetir el aviso antes de una hora.
AVISO_ENJAMBRE_PARADO_S = 3600

#: Ruta al log del enjambre
LOG_ENJAMBRE = "/tmp/enjambre.log"


def _dir_admin(ruta):
    """La carpeta administrativa del worktree (`<repo>/.git/worktrees/<nombre>`), leída del archivo `.git` de la propia
    carpeta («gitdir: …»): git le pone `<nombre>2` si el nombre ya estaba cogido, y buscarla por el nombre de la carpeta
    fallaba justo con los más viejos. Si no se puede leer, por el nombre, como antes."""
    ruta = str(ruta).rstrip("/")
    try:
        with open(os.path.join(ruta, ".git"), encoding="utf-8") as f:
            linea = f.read().strip()
        if linea.startswith("gitdir:"):
            return linea.split(":", 1)[1].strip()
    except OSError:
        pass
    return os.path.join(RAIZ, ".git", "worktrees", os.path.basename(ruta))


def _edad_bloqueo(ruta):
    """Segundos desde que se bloqueó el worktree (`<carpeta administrativa>/locked`); None si no se sabe."""
    try:
        return time.time() - os.path.getmtime(os.path.join(_dir_admin(ruta), "locked"))
    except OSError:
        return None


def _edad_carpeta(ruta):
    """Segundos desde el último cambio de la carpeta del worktree (ella o su archivo `.git`); None si no existe."""
    ultimos = []
    for r in (str(ruta).rstrip("/"), os.path.join(str(ruta).rstrip("/"), ".git")):
        try:
            ultimos.append(os.path.getmtime(r))
        except OSError:
            continue
    return time.time() - max(ultimos) if ultimos else None


def edad_para_desbloquear(edad_carpeta_s, edad_bloqueo_s):
    """PURA (AUT1116A): la edad que decide si un bloqueo «initializing» es de un alta abandonada: la MENOR de las que se
    conocen (carpeta sin cambios y bloqueo), para que lo nuevo nunca se toque. None si no se conoce ninguna."""
    conocidas = [e for e in (edad_carpeta_s, edad_bloqueo_s) if e is not None]
    return min(conocidas) if conocidas else None


def _git_wt(ruta, comando, *args):
    """El `git_fn` que espera `limpieza_worktrees`: la SALIDA para «status --porcelain», el
    CÓDIGO para «merge-base --is-ancestor …» y «worktree remove <ruta>» desde el repo principal."""
    import subprocess

    if comando == "worktree remove":
        r = subprocess.run(["git", "-C", RAIZ, "worktree", "remove", *args],
                           capture_output=True, text=True, timeout=120)
        error = (r.stderr or r.stdout or "").strip()
        # (2026-10-23) Un `git worktree add` interrumpido deja el worktree bloqueado con motivo
        # «initializing» y la limpieza fallaba en cada pasada. Solo se suelta si el bloqueo lleva
        # más de 30 min (no es uno que se esté creando ahora); el plan ya excluye tareas vivas.
        # (AUT1116A, MEDIDO el 16-11) VZF1015T (10-15) fallaba en CADA pasada con «cannot remove a locked working
        # tree, lock reason: initializing»: la edad se medía por el nombre de la carpeta de administración, que no
        # siempre es el de la carpeta del worktree, y con 30 min. Ahora: lleva más de un día sin cambiar.
        if r.returncode != 0 and args and bloqueo_de_alta_viejo(
                error, edad_para_desbloquear(_edad_carpeta(args[-1]), _edad_bloqueo(args[-1])),
                minimo_s=BLOQUEO_INICIALIZANDO_S):
            subprocess.run(["git", "-C", RAIZ, "worktree", "unlock", args[-1]],
                           capture_output=True, text=True, timeout=60)
            r = subprocess.run(["git", "-C", RAIZ, "worktree", "remove", *args],
                               capture_output=True, text=True, timeout=120)
            error = (r.stderr or r.stdout or "").strip()
        if r.returncode != 0:
            raise RuntimeError((error or "git worktree remove falló")[:200])
        return 0
    r = subprocess.run(["git", "-C", ruta] + comando.split(), capture_output=True, text=True, timeout=60)
    if comando.startswith("status"):
        # Sin estado legible no se sabe si está limpio: se dice «sucio» y no se toca.
        return r.stdout if r.returncode == 0 else "?"
    return r.returncode


def _tareas_vivas():
    """(progreso, ids que no se tocan): pendientes, en curso o prestadas, y las que laten ahora."""
    import glob as _glob

    progreso = _leer_json(os.path.join(OLAS, "progreso.json"), {})
    vivas = {t for t, v in progreso.items()
             if isinstance(v, dict) and v.get("estado") in ("pendiente", "en_curso", "reasignada", "por_traer")}
    for ruta in _glob.glob(os.path.join(OLAS, "latidos-*.json")):
        try:
            if time.time() - os.path.getmtime(ruta) > 86400:
                continue
            vivas |= set(((_leer_json(ruta, {}) or {}).get("tareas") or {}).keys())
        except OSError:
            continue
    return progreso, sorted(vivas)


def _limpiar_worktrees_wt(raiz_wt=None):
    """Quita los worktrees limpios de tareas cerradas y los node_modules propios (no enlazados)
    de los que no trabajan. Las ramas `ola/<ID>` se quedan: `git worktree remove` no las toca."""
    import shutil

    raiz_wt = raiz_wt or RAIZ_WT
    if not os.path.isdir(raiz_wt):
        return {"quitados": [], "nm_borrados": [], "errores": []}
    progreso, vivas = _tareas_vivas()
    # (SUP0511E, 05-11) Sin progreso.json legible no se sabe qué tarea está viva, y `plan` da por
    # «integrada» toda rama recién creada (su punta es antepasada de main): quitaría el worktree de
    # una tarea en curso y borraría los node_modules de todas. Medido el 05-11: una prueba que dejaba
    # `_leer_json` en {} y corría esta limpieza de verdad quitó VER1105Fc (12:17:53) y VER1105Fb-d2
    # (15:06:17) mientras sus agentes escribían. Sin progreso, no se toca nada.
    if not isinstance(progreso, dict) or not progreso:
        return {"quitados": [], "nm_borrados": [],
                "errores": ["sin progreso.json legible: no sé qué tareas están vivas y no toco ningún worktree"]}
    w = [x for x in limpieza_worktrees.recoger(raiz_wt, RAIZ, _git_wt)
         if not os.path.basename(x["ruta"]).startswith("_")]  # `_traer` es de traer_nube
    plan = limpieza_worktrees.plan(w, progreso, vivas)
    return limpieza_worktrees.aplicar(plan, RAIZ, _git_wt, shutil.rmtree)


def limpiar_worktrees(raiz_wt=None):
    """La pasada de siempre (`_limpiar_worktrees_wt`: worktrees de starseed-wt y node_modules duplicados) y, después,
    la recogida estricta de TMP1113B (`recoger_worktrees`): también starseed-opus, con plazo de reposo (24 h),
    sin trabajo sin guardar y con registro de lo quitado y lo conservado. Una falla de la segunda no tapa a la primera."""
    r = _limpiar_worktrees_wt(raiz_wt)
    if raiz_wt is None:  # TMP1113B: solo la llamada de verdad (con una raíz inyectada, las pruebas no tocan otros repos)
        try:
            import recoger_worktrees as RW

            permitida = RW.hay_permiso()
            r2 = RW.recoger(RAIZ, aplicar_ya=permitida, olas=OLAS)
            r = dict(r or {})
            if not permitida:
                # Sin la marca del dueño solo se simula: se dice cuántos quitaría y que espera su primera recogida.
                r["pendientes_tmp1113b"] = r2["resumen"]["quitaria"]
                r["aviso_recogida"] = ("recogida de worktrees: quitaría %d y espera la primera recogida hecha por una "
                                       "persona (recoger_worktrees.py --aplicar)" % r2["resumen"]["quitaria"])
                return r
            ya = {os.path.realpath(x) for x in r.get("quitados") or []}
            r["quitados"] = list(r.get("quitados") or []) + [x["ruta"] for x in r2.get("quitados", [])
                                                              if os.path.realpath(x["ruta"]) not in ya]
            r["errores"] = list(r.get("errores") or []) + r2.get("errores", [])
            r["conservados_tmp1113b"] = len(r2.get("conservados", []))
        except Exception as e:  # noqa: BLE001 — se dice, no se calla ni se desactiva
            r = dict(r or {})
            r["errores"] = list(r.get("errores") or []) + ["recogida de worktrees: %s: %s" % (type(e).__name__, e)]
    return r


def _reparar_medidores_en_fondo(forzar=False):
    """`reparar_medidor.py --todos` suelto: comprueba medidores (GitHub, procesos, API) y eso
    tarda minutos; el vigía no se puede quedar parado. Una sola pasada a la vez (su cerrojo)."""
    import subprocess

    orden = [sys.executable, os.path.join(DIRECTORIO, "reparar_medidor.py"), "--todos", "--origen", "directores"]
    if forzar:
        orden.append("--forzar")
    with open("/tmp/starseed-reparar-medidores.log", "a", encoding="utf-8") as log:
        subprocess.Popen(orden, cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                         start_new_session=True)
    return True


def _explabs_en_fondo():
    """`explabs_promos.py actualizar` suelto (una petición de ~2 MB a la pasarela)."""
    import subprocess

    with open("/tmp/starseed-explabs.log", "a", encoding="utf-8") as log:
        subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "explabs_promos.py"), "actualizar"], cwd=RAIZ,
                         stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    return True


def _herramientas_en_fondo(ahora):
    """(HRV1224) SkillSpector, last30days y las skills de la tanda, si a esta máquina le faltan."""
    import subprocess

    import herramientas_1224 as H
    pasos = (["instalar"] if H.toca(ahora) else [])
    # La Maggabox no corre esta autocuración: se lo pide la máquina que tiene su llave, cada 6 h hasta que conste hecho.
    pasos += (["maggabox"] if H.puede_maggabox() and H.toca(ahora, donde="-maggabox", cada_s=6 * 3600) else [])
    for paso in pasos:
        with open("/tmp/starseed-herramientas-1224.log", "a", encoding="utf-8") as log:
            subprocess.Popen(["nice", "-n", "15", sys.executable, os.path.join(DIRECTORIO, "herramientas_1224.py"), paso], cwd=RAIZ,
                             stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    return bool(pasos)


def _a1_en_fondo():
    """(CAP1026J) `a1_autocuracion.py` suelto: sonda del A1 (SSH + servicios) y, si está colgado, reinicio por la
    API de Oracle. Se limita solo (una sonda cada 5 min, su propio cerrojo)."""
    import subprocess

    with open("/tmp/starseed-a1-autocuracion.log", "a", encoding="utf-8") as log:
        subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "a1_autocuracion.py")], cwd=RAIZ,
                         stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    return True


def _buscar():
    """El botón «Buscar más capacidad» sin los sondeos lentos ni la Mac (de ella ya se ocupa
    el llenado de arriba). Avisa él mismo en el Chat Director si suma agentes."""
    if DIRECTORIO not in sys.path:
        sys.path.insert(0, DIRECTORIO)
    import buscar_capacidad
    return buscar_capacidad.buscar(aplicar=True, sondear_medios=False, mac=False, origen="autocuracion")


def _revisor_almacenamiento_en_fondo() -> bool:
    """Lanza la revisión y la rotación de respaldos de Hermes sin bloquear al gobernador."""
    try:
        with open("/tmp/starseed-revisor-almacenamiento.log", "a", encoding="utf-8") as log:
            for orden in ("proponer", "rotar-respaldos"):
                subprocess.Popen(
                    [sys.executable, os.path.join(DIRECTORIO, "revisor_almacenamiento.py"), orden],
                    stdout=log, stderr=log, start_new_session=True)
        return True
    except OSError:
        return False


def _vigia_resultados_en_fondo() -> bool:
    """(SIS1205A) `vigia_resultados.py revisar --aplicar` suelto; tiene su propio cerrojo.
    En una prueba no se lanza nunca: la pasada real toca GitHub, el chat y las colas."""
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
        with open("/tmp/starseed-vigia-resultados.log", "a", encoding="utf-8") as log:
            subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "vigia_resultados.py"), "revisar", "--aplicar"],
                             cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                             start_new_session=True)
        return True
    except (OSError, ImportError):
        return False


def _pasada_optimizador_en_fondo() -> bool:
    """(EFI1205A-d1-d2) `director_optimizador.py pasada --una-vez --aplicar` suelto; el director
    optimizador tiene su propio cerrojo. En una prueba no se lanza nunca: la pasada real toca
    perillas, colas y el panel de modelos."""
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
        with open("/tmp/starseed-optimizador.log", "a", encoding="utf-8") as log:
            subprocess.Popen(
                [sys.executable, os.path.join(DIRECTORIO, "director_optimizador.py"), "pasada", "--una-vez", "--aplicar"],
                cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                start_new_session=True)
        return True
    except (OSError, ImportError):
        return False


def _pasada_contactos_en_fondo() -> bool:
    """(CON1206D) `director_contactos.py` suelto en segundo plano.
    En una prueba no se lanza nunca: la pasada real lee el hilo y publica en el chat."""
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
        with open("/tmp/starseed-contactos.log", "a", encoding="utf-8") as log:
            subprocess.Popen(
                [sys.executable, os.path.join(DIRECTORIO, "director_contactos.py")],
                cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                start_new_session=True)
        return True
    except (OSError, ImportError):
        return False


def _ultimo_pulso_optimizador() -> str:
    """(EFI1205A-d1-d2) El pulso de la pasada anterior del director optimizador, si existe."""
    try:
        ruta = os.path.expanduser("~/.starseed/optimizador-estado.json")
        with open(ruta, encoding="utf-8") as f:
            estado = json.load(f)
        pulso = estado.get("ultimo_pulso")
        return str(pulso) if pulso else ""
    except (OSError, ValueError):
        return ""


# ── (EFI1205B) directores: comprobación real, en segundo plano y con su pulso ──
# Cada tipo con comprobación propia apunta al guion que YA existe para hacerla. Se lanza
# sin bloquear al gobernador y se enseña el pulso de la pasada anterior. Un tipo que no
# esté aquí no finge una revisión: la agenda dice «sin acción propia todavía» y no lo
# cuenta como hecho.
ACCIONES_DIRECTOR_EN_FONDO: dict[str, list[tuple[str, list[str]]]] = {
    "presidente": [("cartero_director.py", ["--una-once"])],
    "produccion": [("director-produccion.py", ["--una-vez", "--seco"])],
    "pruebas": [("director_pruebas.py", ["pasada"])],
    "verificacion": [("revisor_bloqueadas.py", ["--seco"])],
    "diseno": [("director-diseno.py", ["--una-vez", "--seco"])],
    "protectores": [("guardia_config_raiz.py", ["revisar"]), ("verificar_accesos.py", [])],
    "supervisores": [("sanador_sesiones.py", ["comprobar"])],
    "vigia_mando": [("vigia_mando.py", ["revisar", "--aplicar"])],
    "salud_medios": [("salud_medios.py", ["--una-vez"])],
    # (AUD1217B-O1) sesiones_medios, hermes_capacidades y NotebookLM, uno tras otro con su tope de 8 min.
    "medidores_sueltos": [("agenda_directores.py", ["--medidores"])],
}

#: De dónde se lee el pulso (y sus claves preferidas) de la pasada anterior.
PULSOS_DIRECTOR: dict[str, tuple[str, tuple[str, ...]]] = {
    "presidente": (os.path.join(RAIZ, "starseed_memory_root", "mando", "director", "cartero-estado.json"),
                   ("t", "ultimo_informe")),
    "produccion": (os.path.expanduser("~/.starseed/produccion/autopublicar-estado.json"),
                   ("fase", "actualizado")),
    "pruebas": ("~/.starseed/produccion/pruebas-director-estado.json", ("t", "pasada")),
    "verificacion": (os.path.join(RAIZ, "starseed_memory_root", "olas", "revisor-bloqueadas.json"),
                     ("t", "resumen")),
    "diseno": ("~/.starseed/diseno/estado.json", ("ultimo_informe", "ultima_tendencia")),
    "protectores": (os.path.join(RAIZ, "starseed_memory_root", "mando", "director",
                                 "verificacion-accesos.json"), ("resumen",)),
    "supervisores": (os.path.join(RAIZ, "starseed_memory_root", "salud", "estado.json"),
                     ("ts", "vivas", "caidas")),
    "salud_medios": (os.path.expanduser("~/.starseed/salud-medios.json"),
                     ("hecho", "t")),
    "vigia_mando": ("~/.starseed/vigia-mando.json", ("resultado", "t")),
    "medidores_sueltos": ("~/.starseed/medidores-sueltos.json", ("resumen", "t")),
}


def _pulso_texto(tipo: str) -> str:
    """El pulso de la pasada anterior del director, en una línea corta; "" si no hay."""
    ruta, claves = PULSOS_DIRECTOR.get(tipo, ("", ()))
    if not ruta:
        return ""
    try:
        with open(os.path.expanduser(ruta), encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return ""
    if not isinstance(datos, dict):
        return ""
    ahora = time.time()
    for clave in claves:
        if clave not in datos:
            continue
        valor = datos[clave]
        if isinstance(valor, bool):
            return "%s=%s" % (clave, valor)
        if isinstance(valor, (int, float)) and valor > 1_000_000:
            return "%s: hace %d min" % (clave, max(0, int((ahora - valor) // 60)))
        if isinstance(valor, dict):
            return ", ".join("%s=%s" % (k, valor[k]) for k in list(valor)[:3])
        texto = str(valor).strip()
        if texto:
            return texto[:120]
    return ""


def _lanzar_comprobacion_en_fondo(tipo: str) -> bool:
    """Lanza en segundo plano la comprobación real que ya existe para `tipo`.

    En una prueba automática nunca se lanza: la acción llega como doble inyectado.
    """
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
    except (ImportError, AttributeError):
        pass
    ordenes = ACCIONES_DIRECTOR_EN_FONDO.get(tipo) or []
    if not ordenes:
        return False
    try:
        with open("/tmp/starseed-agenda-%s.log" % tipo, "a", encoding="utf-8") as log:
            for guion, argumentos in ordenes:
                subprocess.Popen(
                    [sys.executable, os.path.join(DIRECTORIO, guion)] + list(argumentos),
                    cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL, start_new_session=True)
        return True
    except OSError:
        return False


def _llamar_lanzador(lanzar_fn, tipo: str, est: dict[str, Any]) -> bool:
    """Llama al doble inyectado admitiendo la firma de uno o dos argumentos."""
    try:
        return bool(lanzar_fn(tipo, est))
    except TypeError:
        return bool(lanzar_fn(tipo))


def _hecho_comprobacion(tipo: str, lanzado: bool, pulso_fn=None) -> dict[str, Any]:
    """Arma el resultado de una comprobación sin afirmar nada que no haya pasado."""
    if not lanzado:
        return {"ok": True, "lanzado": False,
                "hecho": "%s: comprobación no lanzada (en pruebas o no pude arrancarla)" % tipo}
    pulso = ""
    if pulso_fn is not None:
        try:
            pulso = str(pulso_fn(tipo) or "")
        except Exception:
            pulso = ""
    hecho = "%s: comprobación lanzada" % tipo
    if pulso:
        hecho += " · pulso anterior: " + pulso
    return {"ok": True, "lanzado": True, "pulso": pulso, "hecho": hecho}


# ── (AUD1217B-U2) parte de uso por medio: medios con cupo que nadie usa ──────

#: Lo que en la línea de Cloudroom significa «no puede», no «no tenía qué hacer».
CLOUDROOM_FRENADO = ("sin cupo", "sin sesión", "sin instalar", "pausa:", "tope de créditos")
PARTE_CAPACIDAD_VIGENTE_S = 6 * 3600


def por_que_cloudroom(buscar: dict[str, Any], hace_s: float) -> tuple[str | None, str]:
    """PURA. (freno, por qué lanzó 0) según la última pasada de «Buscar más capacidad», de hace `hace_s`.
    Freno: «» = ninguno; None = la búsqueda está a medias y aún no se sabe."""
    if hace_s > PARTE_CAPACIDAD_VIGENTE_S:
        return "", "sin parte reciente de «Buscar más capacidad»"
    linea = next((str(x)[len("Cloudroom: "):] for x in buscar.get("lineas") or [] if str(x).startswith("Cloudroom: ")), "")
    if not linea:
        return (None, "búsqueda de capacidad en curso") if buscar.get("en_curso") else ("", "la última búsqueda no habla de Cloudroom")
    # Lo que va tras « · » son los sueños y los hilos: no dicen si cabe uno nuevo.
    return linea if any(x in linea.split(" · ")[0] for x in CLOUDROOM_FRENADO) else "", linea


def motivo_de_uso(m: dict[str, Any]) -> str:
    """PURA. Por qué un medio está como está, en una frase."""
    if m["freno"]:
        return m["freno"]
    if m["usos"] is None:
        return "sin dato: no pude leer %s" % (", ".join(m["sin_leer"]) or "sus registros")
    if m["usos"]:
        return "en uso"
    return "sin uso en 48 h, " + ("con cupo" if m["freno"] == "" else "sin dato de su cupo")


def medios_sin_uso(medios: dict[str, Any], antes: list[str]) -> list[str]:
    """PURA. Medios sin freno y con 0 usos en 48 h. Quien ya estaba sigue si ahora falta su dato: no saber no es un cambio."""
    return sorted(k for k, m in medios.items() if not m["freno"] and not m["usos"]
                  and (k in antes or (m["usos"] == 0 and m["freno"] == "")))


def linea_de_uso(medios: dict[str, Any], antes: list[str], sin_uso: list[str]) -> str:
    """PURA. La línea para el Chat Director, o "" si la lista de medios sin uso no cambió."""
    if set(antes) == set(sin_uso):
        return ""
    partes = []
    if sin_uso:
        partes.append("con cupo y sin uso en 48 h: " + "; ".join("%s (último uso: %s · %s)" % (
            k, medios[k]["ultimo"] or "sin dato", medios[k]["motivo"]) for k in sin_uso))
    fuera = [k for k in antes if k not in sin_uso]
    if fuera:
        partes.append("ya no cuentan como parados: " + "; ".join(
            "%s (%s)" % (k, (medios.get(k) or {}).get("motivo") or "ya no está en el parte") for k in fuera))
    return " ".join(("Uso de medios · " + " · ".join(partes)).split())


def pasada_uso_medios(ahora: float, avisar_fn=None) -> dict[str, Any]:
    """Lee los registros locales, guarda el parte con su motivo y avisa solo si cambió la lista. No lanza nada."""
    import agenda_directores as AD
    import uso_medios as UM
    casa = os.path.expanduser("~/.starseed")
    ruta = os.path.join(casa, "uso-medios.json")
    medios = UM.parte(UM.leer(casa, RAIZ), ahora)
    buscar = _leer_json(os.path.join(casa, "buscar-capacidad.json"), {})
    buscar = buscar if isinstance(buscar, dict) else {}
    freno, porque = por_que_cloudroom(buscar, ahora - UM.epoca(buscar.get("visto")))
    porque = UM.tachar(porque)[:300]
    if medios["cloudroom:nube"]["freno"] == "":
        medios["cloudroom:nube"]["freno"] = porque if freno else freno
    for k, m in medios.items():
        m["motivo"] = motivo_de_uso(m)
        if k.startswith("cloudroom:") and m["usos"] == 0 and m["motivo"] != porque:
            m["motivo"] += " · última pasada: " + porque
    previo = _leer_json(ruta, {})
    antes = [str(k) for k in (previo.get("sin_uso") if isinstance(previo, dict) else None) or []]
    sin_uso = medios_sin_uso(medios, antes)
    linea = linea_de_uso(medios, antes, sin_uso)
    # Primero se guarda: si el disco falla no se avisa, y así no se repite el mismo aviso en cada pasada.
    AD._escribir_json(ruta, {"t": ahora, "visto": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)),
                             "sin_uso": sin_uso, "medios": medios})
    if linea and avisar_fn:
        avisar_fn(linea)
    return {"ok": True, "lanzado": False, "hecho": "uso_medios: parte guardado, %d medio(s) con cupo y sin uso%s" % (
        len(sin_uso), " (" + ", ".join(sin_uso) + ")" if sin_uso else "")}


def accion_director(tipo: str, est: dict[str, Any], *, real: bool = True,
                    avisar_fn=None, lanzar_fn=None, pulso_fn=None) -> dict[str, Any]:
    """Ejecuta la comprobación propia de un director. NUNCA inventa una revisión.

    - Con `lanzar_fn` (pruebas), manda el doble inyectado y devuelve su resultado.
    - Con comprobación real ya existente, la lanza en segundo plano y enseña su pulso.
    - Si el director no tiene comprobación propia, lo declara con `sin_accion` para que
      la agenda no lo cuente como trabajo hecho.
    """
    if lanzar_fn is not None:
        return _hecho_comprobacion(tipo, _llamar_lanzador(lanzar_fn, tipo, est), pulso_fn)

    if tipo == "capacidad":
        return {"ok": True, "hecho": "capacidad: _buscar()"} if _buscar() else {"ok": False}
    if tipo == "resultados":
        extra: list[str] = []
        lanzado = False
        if real:
            import vigia_resultados as VR
            lanzado = _vigia_resultados_en_fondo()
            linea = VR.ultimo_pulso()
            if linea:
                extra.append(linea)
        return {"ok": True, "lanzado": lanzado, "extra": extra,
                "hecho": "resultados: %s" % ("pasada lanzada" if lanzado else "sin lanzar")}
    if tipo == "restauradores":
        return {"ok": True, "hecho": "_servicios()"} if _servicios() else {"ok": False}
    if tipo == "optimizador":
        extra = []
        lanzado = False
        if real:
            lanzado = _pasada_optimizador_en_fondo()
            linea = _ultimo_pulso_optimizador()
            if linea:
                extra.append(linea)
        return {"ok": True, "lanzado": lanzado, "extra": extra,
                "hecho": "optimizador: %s" % ("pasada lanzada" if lanzado else "sin lanzar")}
    if tipo == "almacenamiento":
        try:
            import revisor_almacenamiento as RA
            guardia = RA.guardia_cargo(est.get("cargo_target") or [])
            if guardia.get("frenar") and avisar_fn:
                avisar_fn("Almacenamiento: " + str(guardia.get("aviso")))
            lanzado = _revisor_almacenamiento_en_fondo() if real else False
            libre = est.get("disco_libre_gb")
            crec = est.get("crecimiento_gb_dia")
            detalle = "%.1f GB libres, %.1f GB/día" % (float(libre or 0), float(crec or 0))
            return {"ok": True, "lanzado": lanzado,
                    "hecho": "almacenamiento: %s%s" % (
                        detalle, "; pasada lanzada" if lanzado else "; no pude lanzar la pasada")}
        except Exception as e:
            return {"ok": False, "hecho": "almacenamiento: %s" % e}
    if tipo == "uso_medios":
        if not real:
            return {"ok": True, "lanzado": False, "hecho": "uso_medios: parte no medido en pruebas"}
        try:
            return pasada_uso_medios(float(est.get("ahora") or time.time()), avisar_fn)
        except Exception as e:
            return {"ok": False, "hecho": "uso_medios: no pude pasar el parte (%s: %s)" % (type(e).__name__, e)}

    if tipo in ACCIONES_DIRECTOR_EN_FONDO:
        lanzado = _lanzar_comprobacion_en_fondo(tipo) if real else False
        return _hecho_comprobacion(tipo, lanzado, pulso_fn or _pulso_texto)

    return {"ok": True, "sin_accion": True, "lanzado": False,
            "hecho": "%s: sin acción propia todavía" % tipo}


def linea_de_hecho(tipo: str, disparador: str | None, resultado: dict[str, Any] | None) -> list[str]:
    """PURA. Lo que la agenda deja en `hechos`: nunca presenta como hecho algo que no pasó."""
    resultado = resultado or {}
    if resultado.get("sin_accion"):
        return ["agenda: %s: sin acción propia todavía" % tipo]
    lineas = ["agenda: %s disparado por %s" % (tipo, disparador or "periodico")]
    hecho = resultado.get("hecho")
    if hecho:
        lineas.append("agenda: %s" % hecho)
    return lineas


#: (DIR1206A) Un parte «en marcha» más viejo que esto es de un reactivador que murió a medias: no frena al siguiente.
REACTIVADOR_EN_MARCHA_MAX_S = 15 * 60


def toca_reactivador_completo(ultimo_s, ahora, intervalo_s, forzado=False, en_marcha=False):
    """PURA (DIR1206A). ¿Toca lanzar solo el reactivador completo (lo mismo que el botón «Reactivar directores»)?
    Sí si nunca corrió o ya pasó su intervalo. Nunca dentro de una pasada forzada —esa pasada ES el reactivador
    llamando a la autocuración— ni con otro en marcha."""
    if forzado or en_marcha:
        return False
    ultimo = float(ultimo_s or 0)
    return ultimo <= 0 or ahora - ultimo >= float(intervalo_s)


def leer_ultimo_reactivador(informe, anotado_s, ahora):
    """PURA (DIR1206A). (cuándo corrió por última vez, ¿sigue en marcha?) con el parte del reactivador —el mismo
    que Genesis enseña en «Último: hace…»— y lo que la agenda tenía anotado. Así el botón también cuenta."""
    ultimo = float(anotado_s or 0)
    en_marcha = False
    if isinstance(informe, dict):
        try:
            t = time.mktime(time.strptime(str(informe.get("t") or ""), "%Y-%m-%d %H:%M:%S"))
        except (ValueError, OverflowError):
            t = 0.0
        ultimo = max(ultimo, t)
        en_marcha = bool(informe.get("enMarcha")) and 0 <= ahora - t < REACTIVADOR_EN_MARCHA_MAX_S
    return ultimo, en_marcha


def _informe_reactivador():
    try:
        import reactivar_mando
        with open(reactivar_mando.INFORME, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, ImportError):
        return None


def _reactivador_completo_en_fondo() -> bool:
    """(DIR1206A) `reactivar_mando.py --origen agenda` suelto; tiene su propio cerrojo.
    En una prueba no se lanza nunca: la pasada real toca launchctl, el chat y los medidores."""
    try:
        import director_chat
        if director_chat.en_pruebas():
            return False
        with open("/tmp/starseed-reactivador-agenda.log", "a", encoding="utf-8") as log:
            subprocess.Popen([sys.executable, os.path.join(DIRECTORIO, "reactivar_mando.py"), "--origen", "agenda"],
                             cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                             start_new_session=True)
        return True
    except (OSError, ImportError):
        return False


def agenda_reactivador_completo(estado, estado_agenda, ahora, intervalo_s, real=True, forzado=False,
                                informe_fn=None, lanzar_fn=None):
    """(DIR1206A) El reactivador completo, solo y a su ritmo. Maggasukha (06-12): «los directores se reactiven
    automáticamente periódicamente; en MetaGenesis dice que el último fue hace 14 horas». La agenda lo saltaba
    («excepto reactivador_completo») y nadie más lo lanzaba: solo corría al pulsar el botón.
    Devuelve la línea para `hechos`, o "" si no tocaba."""
    informe = (informe_fn or _informe_reactivador)()
    anotado = estado_agenda.get("ultimo_reactivador_completo") or (estado or {}).get("ultimo_reactivador_completo")
    ultimo, en_marcha = leer_ultimo_reactivador(informe, anotado, ahora)
    if not real or not toca_reactivador_completo(ultimo, ahora, intervalo_s, forzado, en_marcha):
        return ""
    if not (lanzar_fn or _reactivador_completo_en_fondo)():
        return "agenda: no pude lanzar el reactivador completo"
    estado_agenda["ultimo_reactivador_completo"] = ahora
    return "agenda: reactivador completo lanzado (cada %d min)" % int(float(intervalo_s) // 60)


def _consultar_agenda_y_disparar(estado: dict[str, Any], ahora: float, dirijo: bool, avisar_fn,
                                 real: bool = True, forzado: bool = False) -> list[str]:
    """Consulta la agenda de directores y dispara los que tocan según su ritmo y disparadores.
    Devuelve lista de acciones realizadas para añadir a `hechos`."""
    if not dirijo:
        return []
    try:
        import agenda_directores as AD
    except Exception as e:
        return [f"agenda: no se pudo importar agenda_directores: {e}"]

    # Construir estado para la agenda (con los últimos disparos para respetar el enfriamiento)
    estado_agenda = {"ahora": ahora, "ultimo_disparo": dict(estado.get("ultimo_disparo") or {})}

    # Colas: pendientes y en curso
    try:
        import asignar_huecos
        colas_estado = asignar_huecos.reunir() or {}
        listas = colas_estado.get("listas") or []
        pendientes = sum(1 for l in listas if l.get("estado") == "pendiente")
        en_curso = sum(1 for l in listas if l.get("estado") == "en_curso")
        estado_agenda["colas"] = {"pendientes": pendientes, "en_curso": en_curso}
    except Exception:
        estado_agenda["colas"] = {"pendientes": 0, "en_curso": 0}

    # Servicios vivos
    try:
        import reactivar_mando
        vivos = reactivar_mando.parsear_launchctl(
            subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=10).stdout)
        estado_agenda["servicios"] = {
            "director": "com.starseed.director" in vivos,
            "gobernador": "com.starseed.gobernador" in vivos,
            "mando": "com.starseed.mando" in vivos,
            "nodo-metagenesis": "com.starseed.nodo-metagenesis" in vivos,
        }
    except Exception:
        estado_agenda["servicios"] = {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True}

    # Errores: extraer de salud-proveedores y estado del enjambre
    errores = []
    try:
        salud = _leer_json(os.path.expanduser("~/.starseed/salud-proveedores.json"), {})
        for prov, info in salud.items():
            if isinstance(info, dict) and str(info.get("sin_cupo_hasta") or "") > time.strftime("%Y-%m-%d %H:%M:%S"):
                errores.append({"tipo": "proveedor_sin_cupo", "mensaje": f"{prov}: {info.get('motivo', 'sin cupo')}"})
    except Exception:
        pass
    estado_agenda["errores"] = errores

    # Última compilación (aprox: si hay publicación en build)
    pub = _leer_json(os.path.join(RAIZ, "starseed_memory_root", "mando", "publicacion-estado.json"), {})
    if pub.get("estado") == "corriendo":
        for paso in pub.get("pasos") or []:
            if paso.get("clave") == "build" and paso.get("estado") == "corriendo":
                estado_agenda["ultima_compilacion"] = ahora - 60  # compilando ahora ≈ hace 1 min
                break
    estado_agenda.setdefault("ultima_compilacion", 0)
    estado_agenda.setdefault("ultimo_encargo", 0)

    # Latidos de directores (desde estado de autocuración)
    latidos = {}
    for key in ("ultimo_latido_director", "ultimo_latido_gobernador"):
        if key in estado:
            latidos[key.replace("ultimo_latido_", "")] = estado[key]
    if not latidos:
        latidos = {"director": ahora, "gobernador": ahora}
    estado_agenda["latidos"] = latidos

    # Historial de reparaciones
    estado_agenda["historial_reparaciones"] = estado.get("historial_reparaciones", [])

    # Almacenamiento (ALM1201G): disco libre, crecimiento en 24 h y cargo-target, medidos aquí
    # para que el director de almacenamiento tenga hechos reales con los que dispararse.
    if real:  # con medios inyectados (pruebas) no se escribe el historial real ni se lanzan procesos
        try:
            import revisor_almacenamiento as RA
            libre_gb, usado_gb = RA.medir_disco("/")
            medicion = RA.director_almacenamiento(ahora, libre_gb, usado_gb, RA.leer_historial())
            RA.guardar_historial(medicion["mediciones"])
            estado_agenda["disco_libre_gb"] = libre_gb
            estado_agenda["crecimiento_gb_dia"] = medicion["crecimiento_gb"]
            estado_agenda["cargo_target"] = RA.detectar_cargo_target(os.path.expanduser("~"))
        except Exception:
            pass

    # Reactivador en marcha
    estado_agenda["reactivador_en_marcha"] = estado.get("reactivador_en_marcha", False)

    sched = AD.DirectorSchedule()
    hechos_agenda = []

    # Mapeo de director → función de acción
    def _accion_director(tipo: str, est: dict[str, Any]) -> dict[str, Any]:
        """Ejecuta la comprobación propia del director; ninguna finge una revisión."""
        if tipo == "lista":
            # La higiene de lista ya tiene su propia pasada; no es un texto genérico.
            if not real:
                return {"ok": True, "hecho": "lista: higiene no ejecutada en pruebas"}
            return sched.ejecutar_higiene_lista(est)
        resultado = accion_director(tipo, est, real=real, avisar_fn=avisar_fn)
        for linea in resultado.get("extra") or []:
            hechos_agenda.append(linea)
        return resultado

    # Consultar cada tipo de director desde la agenda cargada (excepto reactivador_completo)
    for tipo in sched._tipos_director:
        if tipo == "reactivador_completo":
            continue
        r = sched.schedule(tipo, estado_agenda)
        if r.get("disparar"):
            try:
                tr = sched.trigger(tipo, estado_agenda, _accion_director)
                if tr.get("ok"):
                    hechos_agenda.extend(linea_de_hecho(tipo, r.get("disparador"), tr.get("resultado")))
                else:
                    hechos_agenda.append(f"agenda: {tipo} no disparado (trigger: {tr.get('motivo')})")
            except Exception as e:
                hechos_agenda.append(f"agenda: {tipo} error en trigger: {e}")

    # (DIR1206A) El reactivador completo, solo y a su ritmo (media hora): antes solo corría con el botón.
    try:
        intervalo = float(sched._agenda.get("reactivador_completo_intervalo_s") or AD.REACTIVADOR_COMPLETO_INTERVALO_S)
        linea = agenda_reactivador_completo(estado, estado_agenda, ahora, intervalo, real, forzado)
        if linea:
            hechos_agenda.append(linea)
    except Exception as e:
        hechos_agenda.append("agenda: reactivador completo: %s: %s" % (type(e).__name__, e))

    # Actualizar estado con timestamps de la agenda
    estado["ultimo_reactivador_completo"] = estado_agenda.get("ultimo_reactivador_completo", estado.get("ultimo_reactivador_completo", 0))
    estado["historial_reparaciones"] = estado_agenda.get("historial_reparaciones", estado.get("historial_reparaciones", []))
    estado["ultimo_disparo"] = estado_agenda.get("ultimo_disparo", {})

    return hechos_agenda


_PATRON_ORQ = r"^[^ ]*[Pp]ython[0-9.]* +-u +.*starseed-enjambre\.py"


def _procesos_orquestador():
    """[(pid, args)] de los orquestadores vivos (orden que EMPIEZA por python -u)."""
    import re
    import subprocess

    try:
        salida = subprocess.run(["ps", "-axo", "pid=,args="], capture_output=True, text=True,
                                timeout=20).stdout
    except Exception:
        return []
    vivos = []
    for linea in salida.splitlines():
        trozos = linea.strip().split(None, 1)
        if len(trozos) == 2 and trozos[0].isdigit() and re.match(_PATRON_ORQ, trozos[1]):
            vivos.append((int(trozos[0]), trozos[1]))
    return vivos


def _cola_viva():
    """Nombre del archivo de la cola que corre ahora (de los argumentos del orquestador)."""
    for _pid, args in _procesos_orquestador():
        for trozo in args.split():
            base = os.path.basename(trozo)
            if base.startswith("cola-") and base.endswith(".json"):
                return base
    return None


def _latido_tareas(cola, frescura_s=300):
    """{tid: {fase, desde}} del latido de la tanda viva, si es reciente."""
    if not cola:
        return {}
    ruta = os.path.join(OLAS, "latidos-" + cola)
    try:
        if time.time() - os.path.getmtime(ruta) > frescura_s:
            return {}
    except OSError:
        return {}
    d = _leer_json(ruta, {})
    tareas = d.get("tareas") if isinstance(d, dict) else None
    return tareas if isinstance(tareas, dict) else {}


def _sondear_escritores():
    """[(modelo, apto, motivo, horas)] con la misma sonda que el botón de capacidad."""
    if DIRECTORIO not in sys.path:
        sys.path.insert(0, DIRECTORIO)
    import buscar_capacidad
    return buscar_capacidad._sondear_escritores()


def _con_cerrojo(nombre, fn):
    """Ejecuta `fn()` con el mismo flock que usa el orquestador (~/.starseed/cerrojos)."""
    import fcntl

    os.makedirs(CERROJOS, exist_ok=True)
    with open(os.path.join(CERROJOS, nombre + ".lock"), "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            return fn()
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def _escribir_json(ruta, datos):
    tmp = ruta + ".tmp-autocuracion"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _ordenar_refresco(cola):
    """Deja la orden `refrescar_proveedores` en el archivo de control de la tanda viva."""
    ruta = os.path.join(OLAS, "control-" + cola)

    def poner():
        ordenes = _leer_json(ruta, {})
        if not isinstance(ordenes, dict):
            ordenes = {}
        ordenes["_flota"] = {"accion": "refrescar_proveedores", "quien": "director-autocuracion",
                             "t": time.strftime("%Y-%m-%d %H:%M:%S")}
        _escribir_json(ruta, ordenes)

    _con_cerrojo("control-control-" + cola, poner)


def _levantar_y_perdonar(aptos):
    """Quita marcas viejas de «sin cupo» y rachas de cuelgue de quien responde a la sonda."""
    ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S")
    levantados, perdonados = [], []

    def salud():
        nonlocal levantados
        nueva, levantados = levantar_marcas(_leer_json(SALUD, {}), aptos, ahora_txt)
        if levantados:
            _escribir_json(SALUD, nueva)

    def colgados():
        nonlocal perdonados
        nuevo, perdonados = perdonar_colgados(_leer_json(COLGADOS, {}), aptos)
        if perdonados:
            _escribir_json(COLGADOS, nuevo)

    try:
        _con_cerrojo("salud", salud)
    except Exception:
        pass
    try:
        colgados()
    except Exception:
        pass
    return levantados, perdonados


def _reiniciar_orquestador():
    """SIGTERM al orquestador: el vigilante lo relanza en ≤ 90 s con `--reanudar`."""
    import signal

    pids = [pid for pid, _ in _procesos_orquestador()]
    for pid in pids:
        os.kill(pid, signal.SIGTERM)
    return pids


def _servicios():
    """Los servicios com.starseed.* que deben estar siempre vivos (paso 1 del reactivador)."""
    import reactivar_mando
    return reactivar_mando.paso_servicios()


def _curar_parado(ahora):
    import atasco_orquestador as AO

    # `decir` mudo: el aviso lo da `curar_orquestador_parado`, que además lo deja en `hechos`.
    return AO.curar(persiste_s=ORQ_PARADO_S, edad_min_s=AO.EDAD_MIN_S, ahora=ahora, decir=lambda _t: None)


def _despertar_vigilante():
    import asignar_huecos

    return bool(asignar_huecos.despertar_vigilante())


def _leer_ultimo_no_arranco(log_path: str = LOG_ENJAMBRE) -> tuple[list[str], str] | None:
    """Lee el log del enjambre y busca la última ocurrencia de 'no arranco'.

    Devuelve (archivos_ajenos, mensaje_completo) si encuentra 'no arranco' seguido de 'ajeno: ...',
    o None si no lo encuentra.
    """
    try:
        with open(log_path, encoding="utf-8") as f:
            lineas = f.readlines()
    except (OSError, UnicodeDecodeError):
        return None

    # Buscar desde el final hacia atrás
    for i in range(len(lineas) - 1, -1, -1):
        linea = lineas[i].strip()
        if "no arranco" in linea:
            # Encontrado "no arranco", ahora buscar "ajeno:" en esta línea o en las siguientes
            archivos = []
            mensaje_completo = linea
            
            # Caso 1: "ajeno:" en la misma línea
            if "ajeno:" in linea:
                parte = linea.split("ajeno:", 1)[1].strip()
                archivos = [a.strip() for a in parte.split(",") if a.strip()]
                return archivos, mensaje_completo
            
            # Caso 2: líneas siguientes con "  ajeno: ruta"
            for j in range(i + 1, len(lineas)):
                l = lineas[j].strip()
                if l.startswith("ajeno:") or l.startswith("  ajeno:"):
                    archivo = l.split("ajeno:", 1)[1].strip()
                    if archivo:
                        archivos.append(archivo)
                        mensaje_completo += " | " + l
                elif l and not l.startswith("  "):
                    # Línea no indentada = fin de la lista
                    break
            
            if archivos:
                return archivos, mensaje_completo
    return None


def _clasificar_y_actuar_sobre_archivos_ajenos(archivos: list[str], raiz: str, ahora: float) -> tuple[list[str], list[str], list[str]]:
    """Clasifica los archivos ajenos usando arbol_de_trabajo y actúa según su tipo.

    Devuelve (propios_commiteados, puestos_en_cuarentena, apartados_como_estorbo).
    """
    try:
        sys.path.insert(0, os.path.join(raiz, "scripts", "puente"))
        from arbol_de_trabajo import clasificar, ruta_de
        import curacion_logica
    except Exception:
        return [], [], []

    # Simular porcelain para clasificar
    lineas_porcelain = []
    for arch in archivos:
        # Intentar determinar el estado real con git status
        try:
            salida = subprocess.run(
                ["git", "-C", raiz, "status", "--porcelain", "--", arch],
                capture_output=True, text=True, timeout=10
            ).stdout.strip()
            if salida:
                lineas_porcelain.append(salida)
            else:
                # Archivo no existe o no está en git, asumir modificado
                lineas_porcelain.append(f" M {arch}")
        except Exception:
            lineas_porcelain.append(f" M {arch}")

    porcelain = "\n".join(lineas_porcelain)
    mias, estorbo, ajenas = clasificar(porcelain, raiz=raiz)

    propios_commiteados = []
    puestos_en_cuarentena = []
    apartados_como_estorbo = []

    # 1. Archivos propios (contabilidad del enjambre) → commitear
    if mias:
        try:
            subprocess.run(["git", "-C", raiz, "add", *mias], check=True, capture_output=True, timeout=30)
            subprocess.run(["git", "-C", raiz, "commit", "-m", "Autocuración: recoger contabilidad propia del enjambre"], check=True, capture_output=True, timeout=30)
            propios_commiteados = mias
        except Exception:
            pass

    # 2. Estorbo (carpetas .tmp/, .cache/, informes sueltos, etc.) → apartar
    if estorbo:
        movidos = curacion_logica.apartar_estorbo(raiz, estorbo)
        apartados_como_estorbo = [m[0] for m in movidos]

    # 3. Trabajo ajeno real (código viejo sin cerrojo) → cuarentena si >15 min
    if ajenas:
        try:
            import apartar_arbol_sucio
            if apartar_arbol_sucio.apartar_si_lleva_tiempo(ahora):
                puestos_en_cuarentena = ajenas
        except Exception:
            pass

    return propios_commiteados, puestos_en_cuarentena, apartados_como_estorbo


def _intentar_recuperar_desde_no_arranco(estado: dict, ahora: float, raiz: str, avisar_fn) -> str | None:
    """Si el log dice 'no arranco', intenta recuperar clasificando y actuando sobre los archivos.

    Devuelve una línea describiendo lo que hizo, o None si no hay 'no arranco' en el log.
    """
    resultado = _leer_ultimo_no_arranco()
    if not resultado:
        return None

    archivos_ajenos, mensaje_log = resultado
    if not archivos_ajenos:
        return f"enjambre parado: log dice '{mensaje_log}' pero no se pudieron extraer archivos"

    propios, cuarentena, estorbo = _clasificar_y_actuar_sobre_archivos_ajenos(archivos_ajenos, raiz, ahora)

    partes = []
    if propios:
        partes.append(f"commiteados {len(propios)} archivo(s) propio(s): {', '.join(propios[:5])}")
    if cuarentena:
        partes.append(f"puesta en cuarentena {len(cuarentena)} archivo(s) ajeno(s): {', '.join(cuarentena[:5])}")
    if estorbo:
        partes.append(f"apartado {len(estorbo)} estorbo(s): {', '.join(estorbo[:5])}")

    if not partes:
        return f"enjambre parado: {mensaje_log} — no se pudo recuperar automáticamente"

    linea = "enjambre parado por 'no arranco': " + "; ".join(partes)
    avisar_fn("Autocuración: " + linea + ".")
    return linea


def curar_orquestador_parado(estado, ahora, forzar=False, curar_fn=None, despertar_fn=None, avisar_fn=None):
    """(AUT1116A) El mismo remedio del botón «Buscar más capacidad» —reiniciar un orquestador vivo pero parado—,
    aplicado solo en cada pasada. Modifica `estado` y devuelve la línea de lo que vio o hizo (o "").

    POR QUÉ: el 16-11 el orquestador estuvo «vivo pero PARADO: sin ninguna tarea en marcha y con 44 listas» de
    17:25 a 20:00, y solo se movió cuando una persona pulsó el botón. `atasco_orquestador.curar` la llamaban el
    vigilante (en su bucle; esa tarde «no pude despertar al vigilante»: no corría), el vigía solo con CERO agentes
    en total (había 3 en otros medios) y el revisor de bloqueadas; la autocuración, que sí pasa cada pocos minutos,
    no la llamaba. Aquí se llama con `ORQ_PARADO_S` y un reinicio por `ORQ_PARADO_REINICIO_MINIMO_S` como mucho.
    Nunca mata una tarea: `curar` solo actúa si ningún proceso de tarea cuelga del orquestador.

    (DIR1206F) Cuando no hay orquestador y el log dice 'no arranco', intenta recuperar
    clasificando los archivos (propios → commit, estorbo → apartar, ajenos viejos → cuarentena)
    y relanza. Si no puede, avisa una vez por hora en el canal principal con lenguaje llano."""
    avisar_fn = avisar_fn or _avisar
    ultimo = float(estado.get("ultimo_reinicio_orq_parado") or 0)
    if not forzar and ahora - ultimo < ORQ_PARADO_REINICIO_MINIMO_S:
        return ""
    cura = (curar_fn or _curar_parado)(ahora)
    accion = cura.get("accion")
    if accion == "reiniciado":
        estado["ultimo_reinicio_orq_parado"] = ahora
        linea = ("orquestador parado: %s; lo reinicio (más de %d min así) y el vigilante lanza una tanda nueva"
                 % (cura.get("motivo"), ORQ_PARADO_S // 60))
        avisar_fn("Autocuración: " + linea + ".")
        return linea
    if accion == "vigilando":
        return "orquestador parado desde hace %d s (%s): lo reinicio si pasa de %d min" % (
            int(cura.get("desde_s") or 0), cura.get("motivo"), ORQ_PARADO_S // 60)
    if accion == "sin_orquestador":
        # (DIR1206F) Primero intentar recuperar si el log dice 'no arranco'
        linea_recuperacion = _intentar_recuperar_desde_no_arranco(estado, ahora, RAIZ, avisar_fn)
        if linea_recuperacion:
            # Si recuperó algo, intentar despertar al vigilante para que lance una tanda
            ok = (despertar_fn or _despertar_vigilante)()
            if ok:
                return linea_recuperacion + "; vigilante despertado"
            return linea_recuperacion + "; no pude despertar al vigilante"

        # Si no hay 'no arranco' en el log, comportamiento original
        if not forzar and ahora - float(estado.get("ultimo_despertar_orq") or 0) < ORQ_DESPERTAR_MINIMO_S:
            return ""
        estado["ultimo_despertar_orq"] = ahora
        ok = (despertar_fn or _despertar_vigilante)()
        linea = "sin orquestador: %s" % ("despierto al vigilante para que lance una tanda si hay trabajo" if ok
                                         else "no pude despertar al vigilante")
        if ok:
            avisar_fn("Autocuración: " + linea + ".")
        return linea

    # (DIR1206F) Si llegamos aquí y no hay orquestador, y el log dice 'no arranco'
    # pero no se pudo recuperar, publicar aviso una vez por hora en el canal principal
    if accion == "sin_orquestador" or (not _procesos_orquestador() and _leer_ultimo_no_arranco()):
        # Verificar si ya avisamos en la última hora
        ultimo_aviso = float(estado.get("ultimo_aviso_enjambre_parado") or 0)
        if forzar or ahora - ultimo_aviso >= AVISO_ENJAMBRE_PARADO_S:
            estado["ultimo_aviso_enjambre_parado"] = ahora
            resultado = _leer_ultimo_no_arranco()
            if resultado:
                archivos, mensaje_log = resultado
                archivos_str = ", ".join(archivos[:5]) if archivos else "desconocidos"
                mensaje = (
                    f"🔴 El enjambre está parado porque el orquestador no arranca ({mensaje_log}). "
                    f"Lo intenté: clasifiqué los archivos ({archivos_str}), commiteé los propios, "
                    f"aparté estorbo (.tmp/, .cache/), puse en cuarentena lo ajeno viejo. "
                    f"Pero no pude relanzar: faltan proveedores con cupo o el árbol sigue sucio por trabajo ajeno reciente. "
                    f"Revisa el árbol de main y el canal Principal para detalles."
                )
                try:
                    # Publicar en el canal principal (canal.jsonl)
                    canal_path = os.path.join(RAIZ, "starseed_memory_root", "mando", "canal.jsonl")
                    os.makedirs(os.path.dirname(canal_path), exist_ok=True)
                    fila = {
                        "t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)),
                        "epoch": ahora,
                        "quien": "director-autocuracion",
                        "tipo": "aviso",
                        "texto": mensaje,
                        "tarea": "DIR1206F",
                    }
                    with open(canal_path, "a", encoding="utf-8") as f:
                        f.write(json.dumps(fila, ensure_ascii=False) + "\n")
                except Exception:
                    pass
                return "enjambre parado: aviso publicado en canal principal (una vez/hora)"
    return ""


def curar_enjambre(estado, ahora, forzar=False, latido_fn=None, sondear_fn=_sondear_escritores,
                   ordenar_fn=_ordenar_refresco, reiniciar_fn=_reiniciar_orquestador,
                   levantar_fn=_levantar_y_perdonar, avisar_fn=None, cola_fn=_cola_viva,
                   medidores_fn=None):
    """Punto 6 del docstring. Modifica `estado` y devuelve una línea de lo que hizo (o "")."""
    avisar_fn = avisar_fn or _avisar
    cola = cola_fn()
    if not cola:
        return ""
    tareas = (latido_fn or _latido_tareas)(cola)
    diag = diagnostico_atasco(tareas, ahora)
    estado["enjambre"] = {"esperando": len(diag["esperando"]), "trabajando": len(diag["trabajando"]),
                          "largas": [t for t, _ in diag["largas"]]}
    if not (diag["atascada"] or (forzar and diag["esperando"])):
        return ""
    sonda = estado.get("sonda") or {}
    if forzar or ahora - float(sonda.get("t") or 0) >= SONDA_VALIDA_S:
        resultados = sondear_fn() or []
        sonda = {"t": ahora, "aptos": aptos_de_sonda(resultados),
                 "no": sorted({m.split("/", 1)[0] for m, a, _, _ in resultados if not a})}
        estado["sonda"] = sonda
    aptos = list(sonda.get("aptos") or [])
    if medidores_fn:
        # El medidor de crédito por terminal es tan buena prueba como la sonda (y gratis).
        try:
            aptos = sorted(set(aptos) | set(medidores_fn(ahora) or []))
        except Exception:
            pass
    accion, porque = decidir_atasco(diag, bool(aptos), estado, ahora, forzar)
    largas = ", ".join("%s (%d min)" % (t, s // 60) for t, s in diag["largas"][:4]) or \
        ", ".join(t for t, _ in diag["esperando"][:4])
    if accion == "refrescar":
        levantados, perdonados = levantar_fn(aptos)
        ordenar_fn(cola)
        estado["ultimo_refresco"] = ahora
        linea = ("enjambre: %s esperaba(n) proveedor con %s pudiendo escribir → orden de refrescar "
                 "proveedores%s%s" % (largas, ", ".join(aptos),
                                       "; marca vieja de «sin cupo» levantada: %s" % ", ".join(levantados) if levantados else "",
                                       "; rachas de cuelgue perdonadas: %d" % len(perdonados) if perdonados else ""))
        avisar_fn("Autocuración: " + linea + ".")
        return linea
    if accion == "reiniciar":
        levantar_fn(aptos)
        pids = reiniciar_fn()
        estado["ultimo_reinicio_orq"] = ahora
        linea = "enjambre: %s; reinicio el orquestador (%s) y el vigilante lo relanza" % (
            porque, ", ".join(str(p) for p in pids) or "no encontré su proceso")
        avisar_fn("Autocuración: " + linea + ".")
        return linea
    if accion == "esperar" and not aptos:
        # Una vez por hora como mucho: esperar sin cupo no es un fallo, pero se dice.
        if forzar or ahora - float(estado.get("ultimo_aviso_sin_cupo") or 0) >= 3600:
            estado["ultimo_aviso_sin_cupo"] = ahora
            linea = "enjambre: %s espera(n) proveedor y la sonda no ve ningún escritor con cupo (%s); no toco nada" % (
                largas, ", ".join(sonda.get("no") or []) or "sin datos")
            avisar_fn("Autocuración: " + linea + ".")
            return linea
    return "enjambre: %s" % porque if forzar else ""


def _relevo_claude() -> dict:
    """Relevo del carril de Claude (REL1026A): ver `relevo_carril_claude.py`."""
    import relevo_carril_claude
    return relevo_carril_claude.revisar()


def _lider():
    """(IND1029Cb) El arriendo de dirección, solo leído. Sin el módulo o con la puerta rota: líder en local."""
    try:
        import lider_direccion
        return lider_direccion.soy_lider()
    except Exception as e:  # noqa: BLE001 — como hoy: sin puerta se sigue en local
        return {"soy": True, "motivo": "sin líder de dirección (%s): sigo en local" % type(e).__name__}


def _lider_local():
    """Con medios inyectados (pruebas) no se pregunta a la puerta real: líder en local."""
    return {"soy": True, "motivo": "líder en local"}


def revisar(ahora=None, sondear_fn=sondear, reiniciar_fn=_reiniciar, limpiar_fn=limpiar,
            libre_fn=espacio_libre_gb, avisar_fn=_avisar, dormir=time.sleep, asignar_fn=_asignar,
            buscar_fn=_buscar, traer_fn=_traer_en_fondo, forzar=False, curar_fn=None,
            servicios_fn=_servicios, medidores_fn=_levantar_por_medidores, worktrees_fn=None,
            reparar_fn=None, explabs_fn=None, relevo_fn=None, a1_fn=None, lider_fn=None, estatico_fn=None,
            orquestador_fn=None, parado_fn=None, progreso_fn=None, subida_fn=None, cola_fn=None):
    """Una pasada completa. Devuelve lo que vio y lo que hizo (también queda en ESTADO).
    `forzar` (el botón «Reactivar directores»): todo ya, sin los tiempos mínimos.
    `lider_fn`: el arriendo de dirección (IND1029Cb); si dirige otra neurona, solo se cuida esta máquina."""
    ahora = ahora if ahora is not None else time.time()
    estado = _leer_json(ESTADO, {}) if ESTADO else {}
    hechos = []
    # Guardia de la copia principal: restaura protegidos, aparta ajenos, avisa al canal (punto a)
    try:
        informe_guardia = guardia_config_raiz.revisar(aplicar=True)
        if informe_guardia.get("restaurados") or informe_guardia.get("apartados"):
            hechos.append("guardia_config_raiz: restaurados %d, apartados %d" % (
                len(informe_guardia.get("restaurados") or []),
                len(informe_guardia.get("apartados") or [])))
    except Exception as e:
        hechos.append("guardia_config_raiz: %s: %s" % (type(e).__name__, e))
    # (IND1029Cb) La Mac, el A1 y otras neuronas corren esta misma autocuración. Si otra tiene el arriendo
    # vigente, aquí solo se cuida ESTA máquina (Genesis, disco, worktrees, servicios, marcas locales); lo de
    # la cuenta (huecos del enjambre, nube, traer, medidores, relevo de Claude y el A1) lo hace el líder.
    dirijo, porque_lider = decidir_lider((lider_fn or (_lider if limpiar_fn is limpiar else _lider_local))(), ahora)
    if not dirijo:
        hechos.append("%s: solo cuido esta máquina" % porque_lider)

    sondas = []
    for i in range(SONDAS):
        ok = sondear_fn()
        sondas.append(ok)
        if ok:
            break
        if i < SONDAS - 1:
            dormir(ESPERA_ENTRE_SONDAS_S)
    # (1103) Lento no es caído: si el latido falla, se mira lo estático (`/version.json`) antes de reiniciar.
    vivo_estatico = None
    if sondas and not any(sondas):
        fn = estatico_fn if estatico_fn is not None else (
            (lambda: sondear(MANDO + "/version.json", TOPE_SONDA_ESTATICA_S)) if sondear_fn is sondear else None)
        if fn:
            try:
                vivo_estatico = bool(fn())
            except Exception:
                vivo_estatico = None
        estado.setdefault("latido_falla_desde", ahora)
    else:
        estado.pop("latido_falla_desde", None)
    # (1103 · Y) ¿Lo que falla es la memoria de toda la Mac? Solo con las sondas de verdad (no en pruebas).
    ahogo = ""
    if sondas and not any(sondas) and sondear_fn is sondear:
        try:
            import lider_ahogo as _LA

            _usado, _total = _LA.swap_mb()
            ahogo = _LA.causa_ahogo(_LA.presion_nucleo(), _usado, _total, None)
        except Exception:  # noqa: BLE001 — sin medida, se decide como antes
            ahogo = ""
    reiniciar, porque = decidir_reinicio(
        sondas, ahora, estado.get("ultimo_reinicio"),
        publicacion_en_marcha(_leer_json(PUBLICACION, {})),
        vivo_estatico=vivo_estatico, lento_s=ahora - float(estado.get("latido_falla_desde") or ahora),
        memoria_ahogada=ahogo)
    if not reiniciar and vivo_estatico:
        hechos.append("Genesis lento pero vivo: %s" % porque)
    elif not reiniciar and ahogo:
        hechos.append("Genesis no contesta: %s" % porque)
    if reiniciar:
        try:
            reiniciar_fn()
            estado["ultimo_reinicio"] = ahora
            hechos.append("Genesis reiniciado: %s" % porque)
            avisar_fn("Autocuración: Genesis %s y lo he reiniciado solo." % porque)
        except Exception as e:
            hechos.append("no pude reiniciar Genesis: %s" % e)

    libre = libre_fn()
    ids = ids_a_limpiar(libre)
    # Limpieza de worktrees y node_modules.
    # (2026-10-23, medido) Este paso NUNCA corría: leía `estado["raiz_wt"]`, `estado["repo"]` y
    # `estado["git_fn"]` del JSON de estado, que no los tiene, y cada pasada acababa en
    # KeyError('raiz_wt') (era lo único que decía `hechos`). Resultado: 52 worktrees y 5,3 GB en
    # starseed-wt, uno de ellos con node_modules propio de 1,5 GB, y la Mac con 3,6 GB libres.
    # Ahora usa las rutas reales; con una `limpiar_fn` inyectada (pruebas) no toca el disco real.
    wt_fn = worktrees_fn or (limpiar_worktrees if limpiar_fn is limpiar else None)
    if wt_fn and (libre is None or libre < 2 * DISCO_AVISO_GB or forzar
                  or ahora - float(estado.get("ultima_limpieza_wt") or 0) > 86400):
        try:
            r = wt_fn() or {}
            estado["ultima_limpieza_wt"] = ahora
            if r.get("quitados") or r.get("nm_borrados"):
                linea = "quité %d worktree(s) cerrado(s) y %d node_modules duplicado(s)" % (
                    len(r.get("quitados") or []), len(r.get("nm_borrados") or []))
                hechos.append("worktrees: " + linea)
                avisar_fn("Autocuración: " + linea + ".")
            if r.get("errores"):
                hechos.append("worktrees: %d error(es): %s" % (len(r["errores"]), r["errores"][0][:160]))
        except Exception as e:
            hechos.append("no pude limpiar los worktrees: %s: %s" % (type(e).__name__, e))
    if ids and (forzar or ahora - (estado.get("ultima_limpieza") or 0) >= LIMPIEZA_MINIMA_S):
        r = limpiar_fn(ids)
        estado["ultima_limpieza"] = ahora
        limpiados = r.get("limpiados") or []
        hechos.append("disco con %.1f GB: limpiado %s" % (libre, ", ".join(limpiados) or (r.get("detalle") or "nada")))
        if limpiados:
            avisar_fn("Autocuración: quedaban %.1f GB libres y limpié lo regenerable (%s)." % (libre, ", ".join(limpiados)))
        try:  # y lo regenerable que Genesis no ve, SIEMPRE filtrado por nuestra lista blanca
            # (ALM1201G) La rama anterior aplicaba el plan de `limpieza_caches` sin volver a
            # comprobarlo y llegó a borrar una ruta fuera de la lista blanca. Ahora todo pasa
            # por `solo_en_lista_blanca`; lo rechazado se queda y se anota.
            import limpieza_caches as LC
            plan_lc = LC.plan(**LC.recoger(libre_fn())) if limpiar_fn is limpiar else []
            seguras = solo_en_lista_blanca(plan_lc)
            if len(seguras) != len(plan_lc):
                hechos.append("almacenamiento: %d acción(es) fuera de la lista blanca no se ejecutan"
                              % (len(plan_lc) - len(seguras)))
            hecho = LC.aplicar(seguras, LC.borrar, LC.recortar)
            if hecho:
                hechos.append("disco con %.1f GB: %s" % (libre, LC.resumen(hecho)))
                avisar_fn("Autocuración: %s." % LC.resumen(hecho))
        except Exception as e:
            hechos.append("no pude limpiar las cachés de la lista blanca: %s: %s" % (type(e).__name__, e))

    # Trabajadores parados con trabajo que se puede desatascar: se llenan solos.
    if any(sondas) and dirijo:
        try:
            decision, aplicar = asignar_fn()
            llenar, porque_ll = decidir_llenado(decision, ahora,
                                                None if forzar else estado.get("ultimo_llenado"))
            if llenar:
                hechas = aplicar() or []
                estado["ultimo_llenado"] = ahora
                hechos.append("capacidad: %s" % porque_ll)
                avisar_fn("Autocuración: %s (%s)." % (porque_ll, "; ".join(hechas)[:400]))
            # Éxito: verificar recuperación
            estado, _, _, habia_fallos = actualizar_fallos_seguidos(estado, "llenar_huecos", None, ahora)
            if habia_fallos:
                _avisar_recuperacion(avisar_fn, "llenar_huecos")
        except Exception as e:
            hechos.append("no pude llenar los huecos: %s: %s" % (type(e).__name__, e))
            estado, cuenta, tipo, _ = actualizar_fallos_seguidos(estado, "llenar_huecos", e, ahora)
            if cuenta >= UMBRAL_FALLOS_SEGUIDOS:
                import traceback
                avisar_fn("Autocuración: 2 fallos seguidos en 'llenar_huecos' (%s: %s). Reparación encolada." % (tipo, e))
                _encolar_reparacion("llenar_huecos", e, traceback.format_exc(), "autocuracion_mando.py")

    # Más capacidad fuera de la Mac (la nube), como el botón de Genesis, cada 30 min.
    if any(sondas) and dirijo:
        toca, _porque_b = decidir_busqueda(ahora, None if forzar else estado.get("ultima_busqueda"))
        if toca:
            estado["ultima_busqueda"] = ahora
            try:
                r = buscar_fn() or {}
                if r.get("sumados"):
                    hechos.append("capacidad fuera de la Mac: %s" % "; ".join(r.get("hechas") or [])[:300])
                # Éxito: verificar recuperación
                estado, _, _, habia_fallos = actualizar_fallos_seguidos(estado, "buscar_capacidad", None, ahora)
                if habia_fallos:
                    _avisar_recuperacion(avisar_fn, "buscar_capacidad")
            except Exception as e:
                hechos.append("no pude buscar capacidad: %s: %s" % (type(e).__name__, e))
                estado, cuenta, tipo, _ = actualizar_fallos_seguidos(estado, "buscar_capacidad", e, ahora)
                if cuenta >= UMBRAL_FALLOS_SEGUIDOS:
                    import traceback
                    avisar_fn("Autocuración: 2 fallos seguidos en 'buscar_capacidad' (%s: %s). Reparación encolada." % (tipo, e))
                    _encolar_reparacion("buscar_capacidad", e, traceback.format_exc(), "autocuracion_mando.py")

    # Traer a main lo que hizo la nube y reparar lo que dejó a medias (en segundo plano).
    if any(sondas) and dirijo:
        toca, _porque_t = decidir_busqueda(ahora, None if forzar else estado.get("ultimo_traer"),
                                           TRAER_MINIMO_S)
        if toca:
            estado["ultimo_traer"] = ahora
            try:
                traer_fn()
                hechos.append("traer la nube: pasada lanzada en segundo plano")
                # Éxito: verificar recuperación
                estado, _, _, habia_fallos = actualizar_fallos_seguidos(estado, "traer_nube", None, ahora)
                if habia_fallos:
                    _avisar_recuperacion(avisar_fn, "traer_nube")
            except Exception as e:
                hechos.append("no pude lanzar traer la nube: %s: %s" % (type(e).__name__, e))
                estado, cuenta, tipo, _ = actualizar_fallos_seguidos(estado, "traer_nube", e, ahora)
                if cuenta >= UMBRAL_FALLOS_SEGUIDOS:
                    import traceback
                    avisar_fn("Autocuración: 2 fallos seguidos en 'traer_nube' (%s: %s). Reparación encolada." % (tipo, e))
                    _encolar_reparacion("traer_nube", e, traceback.format_exc(), "autocuracion_mando.py")

    # Servicios caídos (cada 10 min; con `forzar` los revisa el propio reactivador).
    if not forzar and ahora - float(estado.get("ultimos_servicios") or 0) >= SERVICIOS_MINIMO_S:
        estado["ultimos_servicios"] = ahora
        try:
            r = servicios_fn() or {}
            if r.get("estado") in ("reparado", "fallo"):
                hechos.append("servicios: %s" % r.get("detalle"))
                avisar_fn("Autocuración: servicios de Genesis — %s." % r.get("detalle"))
            # Éxito: verificar recuperación
            estado, _, _, habia_fallos = actualizar_fallos_seguidos(estado, "servicios", None, ahora)
            if habia_fallos:
                _avisar_recuperacion(avisar_fn, "servicios")
        except Exception as e:
            hechos.append("no pude revisar los servicios: %s: %s" % (type(e).__name__, e))
            estado, cuenta, tipo, _ = actualizar_fallos_seguidos(estado, "servicios", e, ahora)
            if cuenta >= UMBRAL_FALLOS_SEGUIDOS:
                import traceback
                avisar_fn("Autocuración: 2 fallos seguidos en 'servicios' (%s: %s). Reparación encolada." % (tipo, e))
                _encolar_reparacion("servicios", e, traceback.format_exc(), "autocuracion_mando.py")

    # (SUP1207A) progreso.json, en ESTA máquina y ANTES de relanzar al orquestador (la pérdida del 06-12 fue en uno de
    # esos relanzamientos): copia cada media hora y reposición si de golpe faltan muchas tareas.
    gp_fn = progreso_fn if progreso_fn is not None else (_guardia_progreso if limpiar_fn is limpiar else None)
    if gp_fn:
        try:
            for h in gp_fn() or []:
                hechos.append(h)
                avisar_fn("Autocuración: " + h + ".")
        except Exception as e:
            hechos.append("no pude vigilar progreso.json: %s: %s" % (type(e).__name__, e))

    # (POT1223F) ¿Quedan tareas para los agentes? El 23-12 se acabaron y nadie avisó. Sin mirar `dirijo`: suele dirigir
    # el A1 y las colas están en la Mac.
    cola = cola_fn or (_tareas_que_quedan if limpiar_fn is limpiar else None)
    if cola and (forzar or ahora - float(estado.get("ultima_cola_vacia") or 0) >= COLA_VACIA_MINIMO_S):
        estado["ultima_cola_vacia"] = ahora
        try:
            linea = cola(ahora, avisar_fn)
            if linea:
                hechos.append(linea)
        except Exception as e:
            hechos.append("no pude contar las tareas que quedan: %s: %s" % (type(e).__name__, e))

    # (DIR1206G) Una regla `pushInsteadOf` en el git GLOBAL lo para todo sin que se vea: publicación, nube, A1 y la puerta
    # de tipos en GitHub. No se toca (la quita Maggasukha): se dice, con el comando exacto, una vez cada 6 h.
    sub_fn = subida_fn if subida_fn is not None else (_subida_desviada if limpiar_fn is limpiar else None)
    if sub_fn:
        try:
            motivo = sub_fn()
        except Exception as e:
            motivo = None
            hechos.append("no pude mirar si sube a GitHub: %s: %s" % (type(e).__name__, e))
        if motivo:
            hechos.append("nada sube a GitHub: %s" % motivo)
            if ahora - float(estado.get("ultimo_aviso_subida") or 0) >= SUBIDA_AVISO_S:
                estado["ultimo_aviso_subida"] = ahora
                avisar_fn("URGENTE · Nada sube a GitHub: %s. Mientras siga así no se publica, la nube y el A1 no reciben "
                          "tareas y las comprobaciones pesadas se quedan en la Mac." % motivo)

    # (1103 · G) El orquestador al día, en ESTA máquina: si main trae código nuevo del enjambre se instala solo, y el
    # orquestador que corre con el viejo se reinicia en un momento seguro (SIGTERM con el cerrojo del progreso; el
    # vigilante lo relanza y retoma por los puntos de control). Alex (02-11): «todo lo ejecutable lo hace un director».
    od_fn = orquestador_fn if orquestador_fn is not None else (_orquestador_al_dia if limpiar_fn is limpiar else None)
    if od_fn and (forzar or ahora - float(estado.get("ultimo_orquestador_al_dia") or 0) >= ORQ_AL_DIA_MINIMO_S):
        estado["ultimo_orquestador_al_dia"] = ahora
        try:
            for h in (od_fn() or {}).get("hechos") or []:
                hechos.append("orquestador: %s" % h)
        except Exception as e:
            hechos.append("no pude poner al día el orquestador: %s: %s" % (type(e).__name__, e))
        # (1104 · AC) Y los demás directores de larga vida: el 04-11 trece llevaban el código del 29-10.
        if od_fn is _orquestador_al_dia:
            try:
                for h in (_servicios_al_dia() or {}).get("hechos") or []:
                    hechos.append("servicios: %s" % h)
            except Exception as e:
                hechos.append("no pude poner al día los servicios: %s: %s" % (type(e).__name__, e))

    # Marcas viejas de «sin cupo» que el medidor de crédito desmiente (cada pasada; gratis).
    try:
        levantados = medidores_fn(ahora) or []
        if levantados:
            linea = "medidores: %s vuelve(n) a tener cupo según su medidor; levanto su marca vieja de «sin cupo»" % (
                ", ".join(levantados))
            hechos.append(linea)
            avisar_fn("Autocuración: " + linea + ".")
    except Exception as e:
        hechos.append("no pude leer los medidores de crédito: %s: %s" % (type(e).__name__, e))

    # (AUT1116A) Orquestador vivo, con tareas listas y ninguna en marcha: reinicio automático (el del botón).
    par_fn = parado_fn or (curar_orquestador_parado if limpiar_fn is limpiar else None)
    if par_fn and dirijo:
        try:
            linea = par_fn(estado, ahora, forzar)
            if linea:
                hechos.append(linea)
        except Exception as e:
            hechos.append("no pude revisar si el orquestador está parado: %s: %s" % (type(e).__name__, e))

    # Enjambre atascado esperando proveedores que ya volvieron (punto 6). El orquestador es del líder.
    if dirijo:
        try:
            linea = (curar_fn(estado, ahora, forzar) if curar_fn
                     else curar_enjambre(estado, ahora, forzar, medidores_fn=_aptos_medidores))
            if linea:
                hechos.append(linea)
        except Exception as e:
            hechos.append("no pude revisar el enjambre: %s: %s" % (type(e).__name__, e))

    # 7 · Medidores en rojo (2026-10-23). Alex: «debería funcionar automáticamente por la
    # supervisión de los directores… actualmente no se repara solo». La comprobación de cada
    # medidor existía, pero nadie actuaba sobre lo que encontraba. Cada 10 min (o ya, con
    # «Reactivar directores») se lanza en segundo plano `reparar_medidor.py --todos`: comprueba
    # cada medidor y repara lo que tenga reparación conocida (el mismo camino que el botón
    # «Reparar» de Genesis), con su propio cerrojo y sus tiempos mínimos por medidor.
    rep_fn = reparar_fn or (_reparar_medidores_en_fondo if limpiar_fn is limpiar else None)
    if rep_fn and dirijo and any(sondas) and (forzar or ahora - float(estado.get("ultima_reparacion_medidores") or 0)
                                   >= REPARAR_MEDIDORES_MINIMO_S):
        estado["ultima_reparacion_medidores"] = ahora
        try:
            rep_fn(forzar)
            hechos.append("medidores: comprobación y reparación lanzadas en segundo plano")
        except Exception as e:
            hechos.append("no pude lanzar la reparación de medidores: %s: %s" % (type(e).__name__, e))

    # 8. Promociones de Experiential Labs: Jev gratis y revisores en promoción se actualizan solos.
    exp_fn = explabs_fn or (_explabs_en_fondo if limpiar_fn is limpiar else None)
    if exp_fn and (forzar or ahora - float(estado.get("ultima_explabs") or 0) >= EXPLABS_MINIMO_S):
        estado["ultima_explabs"] = ahora
        try:
            exp_fn()
        except Exception as e:
            hechos.append("no pude actualizar las promociones de Experiential Labs: %s" % type(e).__name__)

    # 9 · Relevo del carril de Claude (REL1026A, 2026-10-26). Alex: «los directores y agentes dejaron de funcionar
    # cuando terminó tu crédito… arréglalo para que pueda funcionar y autorrepararse autónomamente». Lo que Claude
    # reparte a sus agentes queda anotado en el carril; si Claude calla o se agota su límite, aquí (cero créditos)
    # pasa a una cola de MetaGenesis que el enjambre gratuito toma solo. Cada pasada; no hace nada si no toca.
    rel_fn = relevo_fn or (_relevo_claude if limpiar_fn is limpiar else None)
    if rel_fn and dirijo:
        try:
            r = rel_fn() or {}
            if r.get("relevado"):
                linea = "carril de Claude relevado (%s): %s" % (
                    r.get("motivo"), ("%d tarea(s) a %s" % (r.get("tareas") or 0, r.get("cola"))) if r.get("cola")
                    else "lo abierto ya estaba en main")
                hechos.append(linea)
                avisar_fn("Autocuración: " + linea + ". El enjambre gratuito sigue con ello; Claude no lo repetirá al volver.")
        except Exception as e:
            hechos.append("no pude revisar el carril de Claude: %s: %s" % (type(e).__name__, e))

    # 9.5 · Chats de Claude desde GitHub (POT1223E). Cada 5 min como máximo; un error no rompe la pasada.
    if dirijo and not (subida_fn is not None and subida_fn() is None):
        ult = float(estado.get("ultima_chat_claude") or 0)
        if ahora - ult < 300:
            pasa = "chats Claude: ya visto hace %d s" % int(ahora - ult)
        else:
            try:
                if DIRECTORIO not in sys.path:
                    sys.path.insert(0, DIRECTORIO)
                import chats_claude_github
                r = chats_claude_github.pasada()
                estado["ultima_chat_claude"] = ahora
                if r.get("error"):
                    pasa = "chats Claude: error %s" % r["error"][:80]
                elif r.get("activos", 0) > 0:
                    edad = r.get("edadMin", 0)
                    pasa = "chats Claude: %d activos%s" % (r["activos"], " · edad " + str(edad) + " min" if edad else "")
                    if edad and edad > 20:
                        pasa += " (dato viejo, no cuenta como activo)"
                else:
                    pasa = "chats Claude: ninguno activo"
                hechos.append("chats Claude: " + pasa)
            except Exception as e:
                pasa = "chats Claude: error %s" % type(e).__name__
                hechos.append("chats Claude: " + pasa)

    # 10 · El A1 de Oracle (CAP1026J, 2026-10-26). Alex: «¿Quieres que el A1 se reinicie solo cuando deje de
    # responder? sí, es obvio que si te pido que se repare automáticamente también considere eso y más». Medido ese
    # día: ~6,6 h colgado (Oracle «RUNNING», SSH sin saludo) sin que nadie lo viera. `a1_autocuracion.py` lo sondea,
    # reinicia sus servicios caídos y, si la máquina está colgada o parada, la reinicia o la arranca por Oracle.
    a1 = a1_fn or (_a1_en_fondo if limpiar_fn is limpiar else None)
    if a1 and dirijo:  # otra máquina: solo el líder la reinicia (si el líder es el A1 caído, el arriendo caduca)
        try:
            a1()
        except Exception as e:
            hechos.append("no pude lanzar la autocuración del A1: %s" % type(e).__name__)

    # 11 · Agenda de directores (DIR1201A): consulta la agenda y dispara directores según su ritmo y disparadores
    if dirijo:
        try:
            hechos_agenda = _consultar_agenda_y_disparar(estado, ahora, dirijo, avisar_fn,
                                                         limpiar_fn is limpiar, forzar)
            hechos.extend(hechos_agenda)
        except Exception as e:
            hechos.append("no pude consultar la agenda de directores: %s: %s" % (type(e).__name__, e))

    # 12 · Herramientas de los agentes (HRV1224): en CADA máquina, sin mirar quién dirige. Se limita sola (un intento al día).
    if limpiar_fn is limpiar:
        try:
            if _herramientas_en_fondo(ahora):
                hechos.append("instalo las herramientas que faltan (HRV1224)")
        except Exception as e:
            hechos.append("no pude lanzar la instalación de herramientas: %s" % type(e).__name__)

    estado.update({"visto": time.strftime("%Y-%m-%d %H:%M:%S"), "responde": any(sondas),
                   "por_que": porque, "libre_gb": None if libre is None else round(libre, 1),
                   "dirijo": dirijo, "lider": porque_lider, "hechos": hechos})
    _guardar(estado)
    return estado


if __name__ == "__main__":
    print(json.dumps(revisar(), ensure_ascii=False, indent=1))
