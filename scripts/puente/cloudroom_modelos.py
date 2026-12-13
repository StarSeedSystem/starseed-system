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
    """Los modelos de Pi declarados en config/cloudroom-pi-modelos.json ([] si no se puede leer),
    sin los retirados (`_retirados`, CLR1201Rs): un id retirado en la config nunca vuelve a la rueda."""
    datos = _config_pi(ruta)
    lista = datos.get("modelos") if isinstance(datos, dict) else datos
    retirados = retirados_declarados(ruta) if ruta else retirados_declarados()
    return [str(m).strip() for m in lista or []
            if isinstance(m, str) and m.strip() and not es_retirado(str(m).strip(), retirados)]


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

#: Modelos retirados: id completo (`prov/modelo`) → motivo medido. Los de la config
#: (`_retirados`, CLR1201Rs) y estos de respaldo salen de los candidatos: un modelo
#: retirado no se vuelve a probar. Antes era un mapa por proveedor («nvidia»/«xkiro»),
#: que apartaba a TODOS los modelos de ese proveedor, también a los vivos.
MODELOS_RETIRADOS = {
    "nvidia/nvidia/nemotron-3-super-120b-a12b": "NIM 404 «Function not found for account» (2026-10-24)",
    "nvidia/moonshotai/kimi-k3": "NIM 410, fin de vida el 2026-10-15",
    "xkiro/minimax/minimax-m3:free": "xKiro 404 model_retired «ya no es gratis» (2026-12-01)",
    "nvidia/z-ai/glm-5.3": "NIM 410 fin de vida 2026-10-28 (visto 2026-12-01)",
}


def retirados_declarados(ruta=None):
    """(CLR1201Rs) {id: motivo} de la config (`_retirados`); {} si no lo dice."""
    datos = _config_pi(ruta)
    d = datos.get("_retirados") if isinstance(datos, dict) else None
    if not isinstance(d, dict):
        return {}
    return {str(k): str(v) for k, v in d.items() if isinstance(k, str) and k and isinstance(v, str) and v}


def es_retirado(modelo, retirados=None):
    """PURA (CLR1201Rs): ¿este id está retirado? Casa el id completo («nvidia/z-ai/glm-5.3»),
    nunca por prefijo: «glm-5.3-flash» (vivo) no es «glm-5.3» (410)."""
    retirados = MODELOS_RETIRADOS if retirados is None else (retirados or {})
    m = str(modelo or "").strip()
    return bool(m) and m in retirados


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
<<<<<<< HEAD
    ventanas = m.get("ventanas")
    if isinstance(ventanas, list):
        for v in ventanas:
            pct = v.get("usado_pct") if isinstance(v, dict) else None
            if isinstance(pct, bool) or not isinstance(pct, (int, float)):
                continue
            reinicia = _epoch(v.get("reinicia"))
            if reinicia is not None and reinicia <= ahora:
                continue
            usos.append(float(pct))
=======
    for v in (m.get("ventanas") or []) if isinstance(m.get("ventanas"), list) else []:
        pct = v.get("usado_pct") if isinstance(v, dict) else None
        if isinstance(pct, bool) or not isinstance(pct, (int, float)):
            continue
        reinicia = _epoch(v.get("reinicia"))
        if reinicia is not None and reinicia <= ahora:
            continue
        usos.append(float(pct))
>>>>>>> 26197739e (salvavidas · CLR1205C-d1: trabajo del agente antes de las puertas (tsc / vitest))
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


def evaluar_modelos(estado_cloud, medidores, limites, salud, ahora, declarados=None, nombres=None, claves=None, retirados=None):
    """PURA. {"candidatos": [(harness, modelo, motivo)], "descartes": [(harness, motivo)]}: los
    modelos de la nube que pueden abrir un hilo ahora, en el orden de las reglas del módulo, y por
    qué se quedan fuera los demás (un motivo por harness y causa, para decirlo en el parte).

    (CLR1201H) `nombres` son los NOMBRES de `cloud env list` y `claves` el mapa proveedor → NOMBRE
    de la config: un modelo de otro proveedor solo entra si su clave está en la nube. Los gratis
    del propio harness van PRIMERO (la rueda no gasta un hilo en uno de pago si hay uno gratis).
    (CLR1201Rs) `retirados` es el mapa id → motivo que aparta candidatos (por defecto, el de la
    config `_retirados`); inyectable para probar sin leer la config real."""
    claves = claves_declaradas() if claves is None else claves
    # (CLR1201Rs) Los retirados que apartan CANDIDATOS son los de la config (`_retirados`):
    # es la lista medida y versionada. El respaldo `MODELOS_RETIRADOS` solo limpia el
    # models.json de un hilo reutilizado y la lista de Pi sin config; no aparta modelos
    # que el catálogo sigue listando para opencode (kimi-k3, glm-5.3 como reanudación).
    retirados = retirados_declarados() if retirados is None else (retirados or {})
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
                elif es_retirado(m, retirados):
                    # (CLR1201Rs) Un id retirado (config `_retirados` o respaldo) nunca es candidato,
                    # aunque el catálogo lo siga listando: «nvidia/z-ai/glm-5.3» dio 410 el 01-12.
                    descartar(h, "%s retirado: %s" % (m, retirados.get(str(m).strip(), "modelo retirado")))
                elif prov in B.DE_PAGO:
                    descartar(h, "%s es de pago" % prov)
                elif prov in B.NO_ESCRITORES:
                    descartar(h, "%s no escribe código del enjambre" % prov)
                elif prov in B.RETIRADOS:
                    descartar(h, "%s retirado: %s" % (prov, B.RETIRADOS[prov]))
                elif apartado:
                    descartar(h, apartado)
                elif not modelo_en_la_nube(m, claves, nombres, h):
                    # (CLR1201Rs) El motivo nombra la clave que falta en la nube: sin ella Pi
                    # dice «No API key found for gemini» y se pierde el hilo del ciclo.
                    descartar(h, "%s necesita su clave en la nube (%s: room-cli cloud env set)"
                              % (prov or m, clave_de(prov, claves)))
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


def tope_mensual_hasta(error, ahora=None):
    """PURA (CLR1205C): epoch hasta el que dura el tope mensual de hilos NUEVOS, o None.
    El mensaje real: «HTTP 429: You started 10 new cloud threads this month (resets 2026-12-24)».
    Sin fecha en el texto se calcula el día 24 del mes en curso (reinicio del plan gratis)."""
    texto = str(error or "")
    if "429" not in texto or not re.search(r"new cloud threads|hilos.*nuevo|this month", texto, re.I):
        return None
    import calendar as _cal
    from datetime import datetime as _dt, timezone as _tz
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", texto)
    if m:
        try:
            return _dt(int(m.group(1)), int(m.group(2)), int(m.group(3)), tzinfo=_tz.utc).timestamp()
        except ValueError:
            return None
    ref = _dt.fromtimestamp(float(ahora or 0) or time.time(), _tz.utc)
    dia = min(24, _cal.monthrange(ref.year, ref.month)[1])
    return _dt(ref.year, ref.month, dia, tzinfo=_tz.utc).timestamp()


def clasificar_error(error):
    """PURA: clasifica el error del CLI en tipo y motivo. Devuelve dict con:
<<<<<<< HEAD
    - tipo: 'retirado' | 'cupo' | 'clave' | 'transitorio' | 'otro'
=======
    - tipo: 'retirado' | 'cupo' | 'tope_mensual' | 'clave' | 'otro'
>>>>>>> 26197739e (salvavidas · CLR1205C-d1: trabajo del agente antes de las puertas (tsc / vitest))
    - motivo: descripción corta del problema
    - reintentar: bool (se puede intentar con otro modelo del mismo harness)
    - proximo_modelo: str o None (modelo alternativo sugerido)
    - tope_hasta: epoch (solo en 'tope_mensual'): hasta entonces no hay hilos nuevos.
    (CLR1205C) El 429 del tope mensual NO se reintenta: se apunta hasta cuándo dura y
    el medio vive de los hilos reutilizables."""
    if not error:
        return {"tipo": "otro", "motivo": "", "reintentar": False, "proximo_modelo": None}

    err_str = str(error).lower()

    hasta = tope_mensual_hasta(error)
    if hasta is not None:
        return {"tipo": "tope_mensual",
                "motivo": "tope mensual de hilos nuevos alcanzado (429): vive de los reutilizables",
                "reintentar": False, "proximo_modelo": None, "tope_hasta": hasta}
    
    if "404" in err_str or "model_retired" in err_str or "not found" in err_str:
        return {"tipo": "retirado", "motivo": "modelo retirado", "reintentar": True, "proximo_modelo": None}
    
    if "410" in err_str or "end of life" in err_str or "fin de vida" in err_str:
        return {"tipo": "retirado", "motivo": "modelo de fin de vida (410)", "reintentar": True, "proximo_modelo": None}
    
    if "429" in err_str or "too many requests" in err_str or "rate limit" in err_str:
        return {"tipo": "cupo", "motivo": "cupo agotado (429)", "reintentar": True, "proximo_modelo": None}
    
    if "no api key" in err_str or "missing or malformed api key" in err_str:
        return {"tipo": "clave", "motivo": "clave de API no encontrada", "reintentar": False, "proximo_modelo": None}
    
    # (CLR1201Rs) `thread update` a veces devuelve HTTP 500 transitorio: se reintenta
    # una vez a los 5 s (medido el 01-12 en thr_54ze9ttazb). 502/503 igual.
    if "500" in err_str or "502" in err_str or "503" in err_str:
        return {"tipo": "transitorio", "motivo": "error transitorio del servidor (5xx)",
                "reintentar": True, "proximo_modelo": None}
    return {"tipo": "otro", "motivo": str(error), "reintentar": False, "proximo_modelo": None}


#: (CLR1201Rs) Los hilos YA creados guardan en su sandbox un `~/.pi/agent/models.json` viejo:
#: el setup de Cloudroom solo corre al crear el sandbox. Antes de reutilizar un hilo hay que
#: reescribir `providers.nvidia.models` (y quitar los retirados de cualquier proveedor) con `vm run`, sin imprimir claves.
def orden_actualizar_models(hilo, modelos, retirados=None, cli="room-cli"):
    """PURA: `room-cli vm run --thread HILO python3 -c '<código python>'`.

    Reescribe el proveedor «nvidia» de `~/.pi/agent/models.json` con los `modelos` dados
    («nvidia/<id>» → «<id>») y quita los `retirados` de cualquier proveedor presente.
    Para cada id retirado, se prueba tanto el id completo como el id sin el primer
    componente de prefijo (p.ej. «xkiro/minimax/m3:free» y «minimax/m3:free»).
    Nunca imprime ni lleva claves: la clave sigue siendo `$NVIDIA_API_KEY` en el fichero.
    Devuelve la orden como lista de argumentos (sin comillas de shell)."""
    retirados = MODELOS_RETIRADOS if retirados is None else (retirados or {})
    vivos = [str(m).strip() for m in (modelos or []) if str(m).strip() and not es_retirado(str(m).strip(), retirados)]
    # El id que va en el models.json de Pi para nvidia es el modelo sin el prefijo:
    # «nvidia/minimaxai/minimax-m3.1-flash» → «minimaxai/minimax-m3.1-flash».
    ids = [m.split("/", 1)[1] if "/" in m else m for m in vivos if m.split("/", 1)[0].lower() == "nvidia"]
    # Para los retirados: generar ambos formatos (con y sin prefijo de proveedor)
    # para cubrir cómo los almacena cada proveedor en models.json.
    retirados_ids = set()
    for m in (retirados or {}):
        if not isinstance(m, str) or not m.strip():
            continue
        m = m.strip()
        retirados_ids.add(m)  # id completo: «xkiro/minimax/m3:free»
        if "/" in m:
            retirados_ids.add(m.split("/", 1)[1])  # sin prefijo: «minimax/m3:free»
    retirados_ids = sorted(retirados_ids)
    lineas = [
        "import json, os",
        "p = os.path.expanduser('~/.pi/agent/models.json')",
        "try:",
        "    d = json.load(open(p, encoding='utf-8'))",
        "except Exception:",
        "    d = {}",
        "prov = d.setdefault('providers', {})",
        "nv = prov.setdefault('nvidia', {})",
        "nv['models'] = [{'id': _id} for _id in %r]" % (ids,),
        "retirados_ids = %r" % (retirados_ids,),
        "for bloque in list(prov.values()):",
        "    if isinstance(bloque, dict) and isinstance(bloque.get('models'), list):",
        "        bloque['models'] = [mm for mm in bloque['models'] if not (isinstance(mm, dict) and mm.get('id') in retirados_ids)]",
        "os.makedirs(os.path.dirname(p), exist_ok=True)",
        "json.dump(d, open(p, 'w', encoding='utf-8'), indent=2)",
        "print('models.json actualizado:', len(nv.get('models') or []), 'modelo(s) nvidia')",
    ]
    code = "\n".join(lineas)
    return [cli, "vm", "run", "--thread", str(hilo), "python3", "-c", code]


def proveedores_maquina(maquina_json):
    """PURA: lista de proveedores disponibles en una máquina (de `machine providers --json` o `machine show --json`).
    Devuelve lista de strings en minúsculas (ej: ['opencode', 'acp-opencode'])."""
    if not isinstance(maquina_json, dict):
        return []
    # machine providers --json devuelve {"providers": [...]} o lista directa
    provs = maquina_json.get("providers") or maquina_json.get("data") or maquina_json
    if isinstance(provs, dict):
        provs = provs.get("providers", [])
    if not isinstance(provs, list):
        return []
    return [str(p).strip().lower() for p in provs if isinstance(p, str) and p.strip()]


def filtrar_por_maquina(candidatos, maquina_proveedores):
    """PURA: filtra candidatos dejando solo los cuyo proveedor está disponible en la máquina.
    `maquina_proveedores`: lista de strings (ej: ['opencode', 'acp-opencode']) en minúsculas.
    Para harness 'pi', el proveedor viene en el modelo (ej: 'nvidia/...' -> 'nvidia').
    Para 'opencode', el proveedor viene en el modelo (ej: 'opencode/nvidia/...' -> 'nvidia').
    Si la máquina no declara proveedores, no se filtra (mejor probar que bloquear todo)."""
    if not maquina_proveedores:
        return list(candidatos or [])
    provs = set(maquina_proveedores)
    salida = []
    for h, m, motivo in candidatos or []:
        prov = proveedor_de({"id": h, "provider": h}, m)
        # Normalizar nombres de proveedores conocidos
        prov_norm = prov.lower()
        if prov_norm in ("acp-opencode", "opencode-cli"):
            prov_norm = "opencode"
        if prov_norm in provs or prov_norm.replace("acp-", "") in provs:
            salida.append((h, m, motivo))
    return salida
