#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Qué modelos de la nube de Cloudroom pueden abrir un hilo AHORA y en qué rueda se reparten
(Ola 1024C, CRM1024J · contrato `architecture/cloudroom-servidor-agentes.md` §4.3).

Alex (2026-10-24): «no solo está Codex para Cloudroom, tenemos una librería inmensa de catálogos de
APIs de modelos gratuitos de varios proveedores». Hasta hoy `cloudroom_lanzar` abría todos los hilos
con el primer modelo de Codex, que gasta la MISMA cuota de ChatGPT que el enjambre de la Mac.

Las reglas, en el orden en que se prueban los candidatos:
0. **Solo ids del catálogo, gratis primero** (CLR1201H): un modelo solo entra si `cloud status` lo
   lista para ESE harness; los del propio harness (sin prefijo o con el suyo: «big-pickle») y los
   que dicen «free» van primero. Los de otro proveedor («nvidia/…») necesitan su clave EN LA NUBE
   (`claves` de la config o «PROV_API_KEY» frente a `cloud env list`): sin ella la nube contesta
   HTTP 400 y se pierde un hilo del ciclo (medido el 01-12: 50 hilos sin usar).
1. **opencode y pi** (sin cuota de suscripción): sus modelos del catálogo de la nube cuyo proveedor
   (el prefijo «nvidia/…», «xkiro/…»; si no hay, el `provider` del harness) ni es de pago, ni es de
   los que no escriben código del enjambre, ni está retirado, ni consta caído o sin cupo en la salud
   compartida (`~/.starseed/salud-proveedores.json`, «nvidia» se llama «nim» allí). Se intercalan por
   proveedor: dos hilos seguidos no caen en el mismo.
2. **codex** mientras su medidor (`~/.starseed/medidores-credito.json`) esté por debajo del 80 % en
   todas sus ventanas vigentes; nunca `gpt-reserve` ni `codex-auto-review`, que no escriben código.
3. **los demás harnesses** (cursor, hermes, devin…), solo si la nube les lista modelos.
4. **claude-code**: solo sonnet o haiku (uno por familia) y solo con la semana de Claude por debajo
   del 30 % y una lectura fresca (`alta_capacidad_logica.cupo_claude` sobre `limites-claude.json`):
   es el límite semanal del plan de Alex, el que usan los agentes Opus.

Nunca se inventa un id: solo lo que lista `room-cli cloud status --json` (`thread spawn --machine
cloud` rechaza con HTTP 400 lo que no esté). Todo es PURO (sin disco, sin red, sin reloj): las
lecturas las da `cloudroom_lanzar.leer_fuentes()`. Pruebas en `test_cloudroom_modelos.py`.
"""
from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timezone

import alta_capacidad_logica as A  # cupo_claude: la regla de la semana de Claude, una sola vez
import buscar_capacidad as B  # DE_PAGO, NO_ESCRITORES, RETIRADOS, SALUD_DE y la ruta de la salud
import limites_claude

#: Dónde se leen las tres fuentes (sus dueños las escriben; aquí solo se leen).
#: `medidores_credito.ARCHIVO_SALIDA` (no se importa: arrastra los lectores de terminal).
MEDIDORES = os.path.join(os.path.expanduser("~/.starseed"), "medidores-credito.json")
LIMITES = limites_claude.ARCHIVO
SALUD = B.SALUD

GRATIS = ("opencode", "pi")
CODEX, CLAUDE = "codex", "claude-code"
#: Codex comparte cuota con el enjambre de la Mac: a partir de aquí, sus hilos esperan.
TOPE_CODEX_PCT = 80
#: Modelos del catálogo de Codex que no son para escribir código (medido el 2026-10-24).
CODEX_NO_ESCRIBEN = frozenset({"gpt-reserve", "codex-auto-review"})
#: La semana de Claude por encima de esto es de los agentes Opus, no de los hilos de la nube.
TOPE_CLAUDE_SEMANA = 30
FAMILIAS_CLAUDE = ("sonnet", "haiku")
#: Un hilo que falla por el modelo se prueba con, como mucho, estos candidatos en total.
MAX_MODELOS_POR_TAREA = 3
#: Errores de `thread spawn` que son del MODELO o del harness (el hilo no se abrió): se puede
#: probar el siguiente candidato sin gastar la tarea. Un tiempo agotado NO: quizá se abrió.
FALLO_DE_MODELO = re.compile(r"\bmodel|modelo|cloud supports|http 400|unsupported|not supported|"
                             r"harness|provider|proveedor", re.I)

#: (CLR1205C) El plan gratis limita los hilos de nube NUEVOS a 10 al mes. Ese 429 no es del modelo ni
#: del proveedor: no se reintenta; se apunta hasta cuándo dura y se sigue con los hilos reutilizables.
TOPE_MENSUAL = re.compile(r"new cloud threads this month", re.I)
_MESES = ("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre "
          "january february march april may june july august september october november december").split()


def es_tope_mensual(error):
    """PURA: ¿el error es el 429 del tope de hilos de nube NUEVOS del mes (no del modelo)?"""
    return bool(error) and bool(TOPE_MENSUAL.search(str(error)))


def _mes_num(nombre):
    n = str(nombre or "").strip().lower()
    if len(n) < 3:
        return 0
    for i, mes in enumerate(_MESES):
        if mes.startswith(n[:3]) or n.startswith(mes[:3]):
            return i % 12 + 1
    return 0


def _fecha_iso(texto, ahora):
    m = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", texto)
    if not m:
        return None
    try:
        return time.mktime((int(m.group(1)), int(m.group(2)), int(m.group(3)), 0, 0, 0, 0, 0, -1))
    except (OverflowError, ValueError):
        return None


def _fecha_numerica(texto, ahora):
    m = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b", texto)
    if not m:
        return None
    a, b, anio = int(m.group(1)), int(m.group(2)), m.group(3)
    if a > 12 and b <= 12:
        dia, mes = a, b
    elif b > 12 and a <= 12:
        mes, dia = a, b
    else:
        dia, mes = a, b
    if anio is None:
        anio = time.localtime(ahora).tm_year
    else:
        anio = int(anio) + (2000 if int(anio) < 100 else 0)
    try:
        cuando = time.mktime((anio, mes, dia, 0, 0, 0, 0, 0, -1))
    except (OverflowError, ValueError):
        return None
    return cuando + 365 * 86400 if cuando < ahora - 86400 else cuando


def _fecha_con_mes(texto, ahora):
    for m in re.finditer(r"\b([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\b", texto):
        mes = _mes_num(m.group(1))
        if not mes or len(m.group(1)) < 3:
            continue
        antes = re.search(r"(\d{1,2})\s+(?:de\s+)?$", texto[:m.start()], re.I)
        despues = re.search(r"^\s+(?:de\s+)?(\d{1,2})\b", texto[m.end():], re.I)
        dia = int(antes.group(1)) if antes else (int(despues.group(1)) if despues else 0)
        if not dia:
            continue
        cola = texto[m.end(): m.end() + 30]
        anio = re.search(r"\b(\d{4})\b", cola)
        if not anio and antes:
            anio = re.search(r"\b(\d{4})\b", texto[:antes.start()])
        anio = int(anio.group(1)) if anio else time.localtime(ahora).tm_year
        try:
            cuando = time.mktime((anio, mes, dia, 0, 0, 0, 0, 0, -1))
        except (OverflowError, ValueError):
            continue
        return cuando + 365 * 86400 if cuando < ahora - 86400 else cuando
    return None


def _fin_de_mes(ahora):
    """El primer día del mes siguiente (si el mensaje reconoce el tope pero no trae la fecha)."""
    t = time.localtime(ahora)
    anio, mes = (t.tm_year + 1, 1) if t.tm_mon == 12 else (t.tm_year, t.tm_mon + 1)
    return time.mktime((anio, mes, 1, 0, 0, 0, 0, 0, -1))


def fin_tope_mensual(error, ahora):
    """PURA: epoch hasta el que dura el tope mensual de hilos nuevos, o None si este error no es ese.
    La fecha sale del propio mensaje («resets 2026-12-24», «24/12/2026», «December 24, 2026»…)."""
    if not es_tope_mensual(error):
        return None
    texto = str(error)
    return (_fecha_iso(texto, ahora) or _fecha_numerica(texto, ahora)
            or _fecha_con_mes(texto, ahora) or _fin_de_mes(ahora))


#: (2026-10-24) Pi usa en la nube proveedores gratuitos propios (NIM, xKiro) declarados en el models.json
#: que escribe el setup de Cloudroom; `cloud status` no los lista, así que se declaran aquí.
PI_MODELOS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                          "config", "cloudroom-pi-modelos.json")


def _config_pi(ruta=None):
    try:
        with open(ruta or PI_MODELOS, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def pi_declarados(ruta=None):
    """Los modelos de Pi declarados en config/cloudroom-pi-modelos.json ([] si no se puede leer)."""
    datos = _config_pi(ruta)
    lista = datos.get("modelos") if isinstance(datos, dict) else datos
    return [str(m).strip() for m in lista or [] if isinstance(m, str) and m.strip()]


#: (2026-10-24, CRM1024K) Los 15 hilos de Pi abiertos A LA VEZ contra NIM se quedaron quietos con
#: «429 Too Many Requests»: la clave de un proveedor gratuito aguanta pocos agentes a la vez (y es la
#: MISMA clave que usa el enjambre de la Mac). Tope de hilos vivos por proveedor gratuito: el de la
#: config (`simultaneos`) o este.
SIMULTANEOS_DEFECTO = 2


def _dict_config(clave, ruta=None):
    datos = _config_pi(ruta)
    d = datos.get(clave) if isinstance(datos, dict) else None
    return d if isinstance(d, dict) else {}


def simultaneos_declarados(ruta=None):
    """{proveedor: tope de hilos vivos a la vez} de la config (`simultaneos`); {} si no lo dice."""
    return {str(k).lower(): int(v) for k, v in _dict_config("simultaneos", ruta).items()
            if isinstance(v, int) and not isinstance(v, bool) and v >= 0}


def claves_declaradas(ruta=None):
    """{proveedor: NOMBRE de la variable con su clave en la nube de Cloudroom} (`claves`). Solo nombres."""
    return {str(k).lower(): str(v) for k, v in _dict_config("claves", ruta).items() if isinstance(v, str) and v}


def nombres_env(lista_env):
    """PURA: los NOMBRES de `room-cli cloud env list --json` ({"variables": [{"name"}]}); None si no se
    pudo leer (entonces no se filtra nada: mejor probar que dejar la nube sin modelos)."""
    d = lista_env.get("data", lista_env) if isinstance(lista_env, dict) else None
    if not isinstance(d, dict) or not isinstance(d.get("variables"), list):
        return None
    return {str(v.get("name")) for v in d["variables"] if isinstance(v, dict) and v.get("name")}


def pi_con_clave(declarados, claves, nombres):
    """PURA: los modelos declarados cuyo proveedor tiene su clave en la nube (o no pide ninguna
    conocida). Sin `nombres` (no se pudo leer la lista) se quedan todos."""
    if nombres is None:
        return list(declarados or [])
    salida = []
    for m in declarados or []:
        var = claves.get(m.split("/", 1)[0].lower(), "")
        if not var or var in nombres:
            salida.append(m)
    return salida


def proveedor_fila(fila):
    """PURA: el proveedor gratuito de una fila del registro de hilos («nvidia» de pi/nvidia/z-ai/…);
    "" si el hilo no es de un harness gratuito (Codex y Claude tienen sus propios topes)."""
    if not isinstance(fila, dict) or fila.get("harness") not in GRATIS:
        return ""
    modelo = str(fila.get("modelo") or "")
    return modelo.split("/", 1)[0].lower() if "/" in modelo else ""


def vivos_por_proveedor(filas):
    """PURA: {proveedor: hilos abiertos} de las filas abiertas del registro."""
    vivos = {}
    for f in filas or []:
        prov = proveedor_fila(f)
        if prov:
            vivos[prov] = vivos.get(prov, 0) + 1
    return vivos


def repartir_por_tope(ordenes, vivos, topes, defecto=SIMULTANEOS_DEFECTO):
    """PURA: cada orden de candidatos sin los de proveedores gratuitos ya en su tope, contando los que
    este mismo reparto va dando (el primero de cada orden es el que se usará). Una tarea sin candidato
    con hueco queda en None: espera a la próxima pasada sin gastar un hilo del cupo."""
    cuenta, salida = dict(vivos or {}), []
    for orden in ordenes or []:
        libres = []
        for c in orden:
            prov = proveedor_fila({"harness": c[0], "modelo": c[1]})
            if not prov or cuenta.get(prov, 0) < topes.get(prov, defecto):
                libres.append(c)
        if libres:
            prov = proveedor_fila({"harness": libres[0][0], "modelo": libres[0][1]})
            if prov:
                cuenta[prov] = cuenta.get(prov, 0) + 1
        salida.append(libres or None)
    return salida


def harnesses_nube(estado, declarados=None):
    """PURA: [(id, harness, [modelos])] de `cloud status --json` (harnesses[].models[].model), en su
    orden, sin los que la nube da por no disponibles o no conectados."""
    d = estado.get("data", estado) if isinstance(estado, dict) else {}
    salida = []
    for h in (d.get("harnesses") if isinstance(d, dict) else None) or []:
        if not isinstance(h, dict) or h.get("available") is False or h.get("connected") is False:
            continue
        nombre = next((str(h[k]) for k in ("id", "harness", "name", "provider") if isinstance(h.get(k), str) and h[k]), "")
        modelos = []
        for m in h.get("models") or []:
            modelo = m.get("model") if isinstance(m, dict) else m
            if isinstance(modelo, str) and modelo.strip() and modelo.strip() not in modelos:
                modelos.append(modelo.strip())
        if nombre == "pi":
            for m in (pi_declarados() if declarados is None else declarados):
                if m not in modelos:
                    modelos.append(m)
        if nombre:
            salida.append((nombre, h, modelos))
    return salida


def modelo_fijado(estado, preferido):
    """PURA: (harness, modelo) del catálogo de la nube que nombra `preferido` («modelo» o
    «harness/modelo»), o None. Es la palanca de STARSEED_CLOUDROOM_MODELO."""
    if not preferido:
        return None
    for h, _d, modelos in harnesses_nube(estado):
        for m in modelos:
            if preferido in (m, "%s/%s" % (h, m)):
                return h, m
    return None


def proveedor_de(harness, modelo):
    """PURA: el proveedor del modelo en minúsculas: el prefijo de «prov/modelo» (opencode) o, si no
    lo tiene, el `provider` del harness (pi elige proveedor) cuando no es el propio harness."""
    if "/" in modelo:
        return modelo.split("/", 1)[0].strip().lower()
    prov = harness.get("provider") if isinstance(harness, dict) else None
    nombre = str(harness.get("id") or "") if isinstance(harness, dict) else ""
    return prov.strip().lower() if isinstance(prov, str) and prov.strip() and prov.strip() != nombre else ""


def _hasta(valor):
    """«AAAA-MM-DD HH:MM:SS» comparable como texto (también si viene en ISO con «T»)."""
    return str(valor or "").replace("T", " ")[:19]


#: Proveedores propios de Pi en la nube con otro nombre en la salud compartida (la clave es la misma).
SALUD_PI = {"gemini": "google"}

#: Modelos retirados / fin de vida por proveedor (se mueven a _retirados automáticamente).
MODELOS_RETIRADOS = {
    "nvidia": "NIM 410 fin de vida (modelo retired)",
    "xkiro": "xKiro 404 model_retired (ya no es gratis)",
}


def estado_proveedor(salud, prov, ahora_txt):
    """PURA: por qué la salud compartida aparta al proveedor ("" si no lo aparta). Mira su nombre en
    la salud («nvidia» → «nim») y el de opencode, igual que `buscar_capacidad`."""
    for nombre in dict.fromkeys((B.SALUD_DE.get(prov, prov), SALUD_PI.get(prov, prov), prov)):
        e = (salud or {}).get(nombre) if isinstance(salud, dict) else None
        if not isinstance(e, dict):
            continue
        if str(e.get("estado") or "") in ("caido", "caído"):
            return "%s caído según la salud compartida" % prov
        hasta = _hasta(e.get("sin_cupo_hasta"))
        if hasta and hasta > ahora_txt:
            return "%s sin cupo hasta las %s" % (prov, hasta[11:16] or hasta)
    return ""


def _epoch(valor):
    if not isinstance(valor, str) or not valor:
        return None
    try:
        f = datetime.fromisoformat(valor.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (f if f.tzinfo else f.replace(tzinfo=timezone.utc)).timestamp()


def uso_codex(medidores, ahora):
    """PURA: el mayor `usado_pct` de las ventanas VIGENTES del medidor de Codex (la de 5 h y la
    semanal; una ventana cuyo reinicio ya pasó no cuenta), 100 si el medidor lo da por bloqueado,
    None sin lectura."""
    meds = medidores.get("medidores", medidores) if isinstance(medidores, dict) else {}
    m = meds.get(CODEX) if isinstance(meds, dict) else None
    if not isinstance(m, dict):
        return None
    if isinstance(m.get("extras"), dict) and m["extras"].get("bloqueado"):
        return 100.0
    usos = []
    for v in m.get("ventanas") if isinstance(m.get("ventanas"), list) else []:
        pct = v.get("usado_pct") if isinstance(v, dict) else None
        if isinstance(pct, bool) or not isinstance(pct, (int, float)):
            continue
        reinicia = _epoch(v.get("reinicia"))
        if reinicia is not None and reinicia <= ahora:
            continue
        usos.append(float(pct))
    return max(usos) if usos else None


def _lecturas(limites):
    if isinstance(limites, list):
        return [x for x in limites if isinstance(x, dict)]
    lista = limites.get("lecturas") if isinstance(limites, dict) else None
    return [x for x in lista if isinstance(x, dict)] if isinstance(lista, list) else []


def _intercalar(grupos):
    """[[a1, a2], [b1]] → [a1, b1, a2]: una vuelta por grupo, en el orden en que aparecen."""
    salida, i = [], 0
    while any(i < len(g) for g in grupos):
        salida.extend(g[i] for g in grupos if i < len(g))
        i += 1
    return salida


#: (DIR1201G) Modelos del catálogo de la nube que NO escriben texto (imagen, audio, vectores, guardianes).
#: El 01-12 Cloudroom intentaba abrir hilos con FLUX y difusión («opencode/nvidia/black-forest-labs/flux_1-kontext-dev»)
#: y la nube contestaba HTTP 400 en cada tarea: 50 hilos del ciclo sin usar.
NO_TEXTO = ("flux", "diffusion", "stable-diffusion", "sdxl", "kontext", "schnell", "imagen", "image-", "-image",
            "dall-e", "whisper", "parakeet", "canary", "tts", "speech", "audio", "embed", "rerank", "retriever",
            "guard", "safety", "cosmos", "nemoretriever", "paddleocr", "ocr", "segment", "depth", "trellis", "riva")


def es_modelo_de_texto(modelo):
    """PURA (DIR1201G): ¿este modelo genera texto/código? Falso para imagen, audio, vectores y guardianes."""
    m = str(modelo or "").lower()
    return bool(m) and not any(p in m for p in NO_TEXTO)


def es_gratis(modelo, harness=""):
    """PURA (CLR1201H): ¿este id del catálogo es gratis en la nube? Lo son los del PROPIO harness (no
    llevan prefijo de proveedor, o llevan el suyo: «big-pickle», «opencode/big-pickle») y los que
    dicen «free» («deepseek-v4.1-flash-free», «xkiro/qwen3-coder-plus:free»). Los de otro proveedor
    («nvidia/…») necesitan su clave en la nube y la nube los rechaza con HTTP 400."""
    m = str(modelo or "").strip().lower()
    if not m or not es_modelo_de_texto(m):
        return False
    return "/" not in m or m.split("/", 1)[0] == str(harness or "").strip().lower() or "free" in m


def clave_de(prov, claves):
    """PURA (CLR1201H): el NOMBRE de la variable con la clave del proveedor en la nube: el de la
    config (`claves`) o la convención «PROV_API_KEY» («nvidia» → «NVIDIA_API_KEY»)."""
    return str((claves or {}).get(prov, "") or "%s_API_KEY" % prov.upper().replace("-", "_"))


def modelo_en_la_nube(modelo, claves, nombres, harness=""):
    """PURA (CLR1201H): ¿este modelo del catálogo puede abrir un hilo AHORA? Los del propio harness
    (sin prefijo, o con el suyo) y los que dicen «free» no piden clave; los de otro proveedor
    («nvidia/…», «xkiro/…») solo si su clave está en la nube. Sin `nombres` (no se pudo leer
    `cloud env list`) no se filtra nada: mejor probar que dejar la nube sin modelos."""
    if nombres is None:
        return True
    m = str(modelo or "").strip().lower()
    prov = m.split("/", 1)[0] if "/" in m else ""
    if not prov or prov == str(harness or "").strip().lower() or "free" in m:
        return True
    return clave_de(prov, claves) in nombres


def evaluar_modelos(estado_cloud, medidores, limites, salud, ahora, declarados=None, nombres=None, claves=None):
    """PURA. {"candidatos": [(harness, modelo, motivo)], "descartes": [(harness, motivo)]}: los
    modelos de la nube que pueden abrir un hilo ahora, en el orden de las reglas del módulo, y por
    qué se quedan fuera los demás (un motivo por harness y causa, para decirlo en el parte).

    (CLR1201H) `nombres` son los NOMBRES de `cloud env list` y `claves` el mapa proveedor → NOMBRE
    de la config: un modelo de otro proveedor solo entra si su clave está en la nube. Los gratis
    del propio harness van PRIMERO (la rueda no gasta un hilo en uno de pago si hay uno gratis)."""
    claves = claves_declaradas() if claves is None else claves
    ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora))
    gratis, codex, otros, claude, descartes = {}, [], [], [], []

    def descartar(h, motivo):
        if (h, motivo) not in descartes:
            descartes.append((h, motivo))

    for h, datos, modelos in harnesses_nube(estado_cloud, declarados):
        if h in GRATIS:
            for m in modelos:
                prov = proveedor_de(datos, m)
                apartado = estado_proveedor(salud, prov, ahora_txt)
                if not es_modelo_de_texto(m):
                    descartar(h, "modelos de imagen/audio no escriben código (p. ej. %s)" % str(m).split("/")[-1])
                elif prov in B.DE_PAGO:
                    descartar(h, "%s es de pago" % prov)
                elif prov in B.NO_ESCRITORES:
                    descartar(h, "%s no escribe código del enjambre" % prov)
                elif prov in B.RETIRADOS:
                    descartar(h, "%s retirado: %s" % (prov, B.RETIRADOS[prov]))
                elif apartado:
                    descartar(h, apartado)
                elif not modelo_en_la_nube(m, claves, nombres, h):
                    descartar(h, "%s necesita su clave en la nube (room-cli cloud env set)" % (prov or m))
                else:
                    motivo = "%s · %s, gratis y sin cuota de suscripción" % (h, prov or "proveedor sin nombre")
                    gratis.setdefault((h, prov), []).append((h, m, motivo))
        elif h == CODEX:
            uso = uso_codex(medidores, ahora)
            if uso is not None and uso >= TOPE_CODEX_PCT:
                descartar(h, "Codex al %g %% (tope %d %%; es la cuota del enjambre de la Mac)" % (uso, TOPE_CODEX_PCT))
                continue
            motivo = ("Codex al %g %% de su cuota (tope %d %%)" % (uso, TOPE_CODEX_PCT) if uso is not None
                      else "Codex sin lectura de su medidor")
            codex.extend((h, m, motivo) for m in modelos if m not in CODEX_NO_ESCRIBEN)
        elif h == CLAUDE:
            ok, texto = A.cupo_claude(_lecturas(limites), datetime.fromtimestamp(ahora, timezone.utc),
                                      tope_semana=TOPE_CLAUDE_SEMANA)
            if not ok:
                descartar(h, "%s (solo con la semana < %d %%)" % (texto, TOPE_CLAUDE_SEMANA))
                continue
            vistas = set()
            for m in modelos:
                familia = next((f for f in FAMILIAS_CLAUDE if f in m.lower()), "")
                if familia and familia not in vistas:
                    vistas.add(familia)
                    claude.append((h, m, "Claude Code %s (%s)" % (familia, texto)))
        elif modelos:
            otros.extend((h, m, "%s lista modelos en la nube" % h) for m in modelos)
    return {"candidatos": _gratis_primero(_intercalar(list(gratis.values()))) + codex + otros + claude,
            "descartes": descartes}


def _gratis_primero(candidatos):
    """(CLR1201H) Los modelos del propio harness (gratis) primero, sin tocar el orden de dentro de
    cada grupo: la rueda no gasta un hilo del ciclo en uno de pago si queda uno gratis."""
    return sorted(candidatos, key=lambda c: 0 if es_gratis(c[1], c[0]) else 1)


def candidatos_modelo(estado_cloud, medidores, limites, salud, ahora, declarados=None, nombres=None, claves=None):
    """PURA: [(harness, modelo, motivo)] que pueden abrir un hilo de la nube ahora, en orden:
    opencode/pi (gratis del propio harness primero, intercalados por proveedor) → codex → los demás
    que listen modelos → claude-code."""
    return evaluar_modelos(estado_cloud, medidores, limites, salud, ahora, declarados=declarados,
                           nombres=nombres, claves=claves)["candidatos"]


def texto_descartes(descartes, maximo=4):
    """PURA: «codex: Codex al 85 % …; claude-code: …» para decir por qué no hay modelo."""
    partes = ["%s: %s" % (h, m) for h, m in descartes or []]
    return "; ".join(partes[:maximo]) + (" (y %d más)" % (len(partes) - maximo) if len(partes) > maximo else "")


def inicio_rueda(candidatos, registro):
    """PURA: dónde sigue la rueda: el candidato siguiente al del último hilo del registro (los de
    un mismo lanzamiento comparten `t`: manda el último anotado). 0 si ninguno está en la lista."""
    pares = [(h, m) for h, m, _ in candidatos]
    mejor, pos = None, -1
    for x in registro or []:
        if not isinstance(x, dict) or (x.get("harness"), x.get("modelo")) not in pares:
            continue
        try:
            t = float(x.get("t") or 0)
        except (TypeError, ValueError):
            t = 0.0
        if mejor is None or t >= mejor:
            mejor, pos = t, pares.index((x["harness"], x["modelo"]))
    return (pos + 1) % len(pares) if pares and pos >= 0 else 0


def orden_por_tarea(n, candidatos, inicio=0, fijo=None):
    """PURA: para cada una de `n` tareas, los candidatos en el orden en que se prueban: la tarea i
    empieza en el puesto `inicio + i` de la rueda (no todas al mismo) y, si su modelo falla, sigue
    con los siguientes. Con `fijo` (STARSEED_CLOUDROOM_MODELO) todas empiezan por él."""
    cands = list(candidatos or [])
    if fijo:
        resto = [c for c in cands if (c[0], c[1]) != (fijo[0], fijo[1])]
        return [[tuple(fijo)] + resto for _ in range(n)]
    if not cands:
        return [[] for _ in range(n)]
    return [cands[(inicio + i) % len(cands):] + cands[:(inicio + i) % len(cands)] for i in range(n)]


def fallo_de_modelo(error):
    """PURA: el `thread spawn` falló por el modelo o el harness (HTTP 400, «Select a model…»): el
    hilo no se abrió y se puede probar el siguiente candidato sin gastar la tarea."""
    return bool(error) and bool(FALLO_DE_MODELO.search(str(error)))


def clasificar_error(error):
    """PURA: clasifica el error del CLI en tipo y motivo. Devuelve dict con:
    - tipo: 'retirado' | 'cupo' | 'clave' | 'otro'
    - motivo: descripción corta del problema
    - reintentar: bool (se puede intentar con otro modelo del mismo harness)
    - proximo_modelo: str o None (modelo alternativo sugerido)
    """
    if not error:
        return {"tipo": "otro", "motivo": "", "reintentar": False, "proximo_modelo": None}
    
    err_str = str(error).lower()

    if es_tope_mensual(error):
        return {"tipo": "tope_mensual", "motivo": "tope mensual de hilos de nube nuevos agotado",
                "reintentar": False, "proximo_modelo": None}

    if "404" in err_str or "model_retired" in err_str or "not found" in err_str:
        return {"tipo": "retirado", "motivo": "modelo retirado", "reintentar": True, "proximo_modelo": None}
    
    if "410" in err_str or "end of life" in err_str or "fin de vida" in err_str:
        return {"tipo": "retirado", "motivo": "modelo de fin de vida (410)", "reintentar": True, "proximo_modelo": None}
    
    if "429" in err_str or "too many requests" in err_str or "rate limit" in err_str:
        return {"tipo": "cupo", "motivo": "cupo agotado (429)", "reintentar": True, "proximo_modelo": None}
    
    if "no api key" in err_str or "missing or malformed api key" in err_str:
        return {"tipo": "clave", "motivo": "clave de API no encontrada", "reintentar": False, "proximo_modelo": None}
    
    return {"tipo": "otro", "motivo": str(error), "reintentar": False, "proximo_modelo": None}
