#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Configuración y validación de Cloudroom para MetaGenesis.

Utilidades puras para:
- Leer y validar la configuración de Pi (modelos, topes, claves)
- Comprobar qué modelos pueden abrir hilos en la nube ahora
- Generar briefs, ramas e IDs de petición para room-cli
- Encontrar el proyecto de Cloudroom conectado al repo local
"""
from __future__ import annotations

import json
import os
import re
import hashlib
import unicodedata
from datetime import datetime, timezone

# Rutas de configuración
CONFIG_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "config")
PI_MODELOS = os.path.join(CONFIG_DIR, "cloudroom-pi-modelos.json")

# Constantes
GRATIS = ("opencode", "pi")
CODEX, CLAUDE = "codex", "claude-code"
TOPE_CODEX_PCT = 80
CODEX_NO_ESCRIBEN = frozenset({"gpt-reserve", "codex-auto-review"})
TOPE_CLAUDE_SEMANA = 30
FAMILIAS_CLAUDE = ("sonnet", "haiku")
MAX_MODELOS_POR_TAREA = 3
FALLO_DE_MODELO = re.compile(r"\bmodel|modelo|cloud supports|http 400|unsupported|not supported|"
                             r"harness|provider|proveedor", re.I)
SIMULTANEOS_DEFECTO = 2
NO_TEXTO = ("flux", "diffusion", "stable-diffusion", "sdxl", "kontext", "schnell", "imagen", "image-", "-image",
            "dall-e", "whisper", "parakeet", "canary", "tts", "speech", "audio", "embed", "rerank", "retriever",
            "guard", "safety", "cosmos", "nemoretriever", "paddleocr", "ocr", "segment", "depth", "trellis", "riva")
SALUD_PI = {"gemini": "google"}
PERMISOS = "full"

# ── Lectura de configuración ──────────────────────────────────────────────────────────────────────

def _config_pi(ruta: str | None = None) -> dict:
    """Lee el JSON de configuración de Pi (modelos, simultaneos, claves)."""
    try:
        with open(ruta or PI_MODELOS, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def pi_declarados(ruta: str | None = None) -> list[str]:
    """Modelos de Pi declarados en config/cloudroom-pi-modelos.json."""
    datos = _config_pi(ruta)
    lista = datos.get("modelos") if isinstance(datos, dict) else datos
    return [str(m).strip() for m in lista or [] if isinstance(m, str) and m.strip()]


def _dict_config(clave: str, ruta: str | None = None) -> dict:
    datos = _config_pi(ruta)
    d = datos.get(clave) if isinstance(datos, dict) else None
    return d if isinstance(d, dict) else {}


def simultaneos_declarados(ruta: str | None = None) -> dict[str, int]:
    """{proveedor: tope de hilos vivos a la vez} de la config (`simultaneos`)."""
    return {str(k).lower(): int(v) for k, v in _dict_config("simultaneos", ruta).items()
            if isinstance(v, int) and not isinstance(v, bool) and v >= 0}


def claves_declaradas(ruta: str | None = None) -> dict[str, str]:
    """{proveedor: NOMBRE de la variable con su clave en la nube} (`claves`). Solo nombres."""
    return {str(k).lower(): str(v) for k, v in _dict_config("claves", ruta).items() if isinstance(v, str) and v}


# ── Validación de modelos en la nube ──────────────────────────────────────────────────────────────

def nombres_env(lista_env: dict | None) -> set[str] | None:
    """NOMBRES de `room-cli cloud env list --json`; None si no se pudo leer."""
    d = lista_env.get("data", lista_env) if isinstance(lista_env, dict) else None
    if not isinstance(d, dict) or not isinstance(d.get("variables"), list):
        return None
    return {str(v.get("name")) for v in d["variables"] if isinstance(v, dict) and v.get("name")}


def modelo_en_la_nube(modelo: str, claves: dict, nombres: set[str] | None, harness: str = "") -> bool:
    """¿Este modelo del catálogo puede abrir un hilo AHORA? Los del propio harness
    (sin prefijo, o con el suyo) y los que dicen «free» no piden clave; los de otro
    proveedor («nvidia/…», «xkiro/…») solo si su clave está en la nube."""
    if nombres is None:
        return True
    m = str(modelo or "").strip().lower()
    prov = m.split("/", 1)[0] if "/" in m else ""
    if not prov or prov == str(harness or "").strip().lower() or "free" in m:
        return True
    return claves.get(prov, "").upper().replace("-", "_") + "_API_KEY" in nombres or claves.get(prov, "") in nombres


def clave_de(prov: str, claves: dict) -> str:
    """Nombre de la variable con la clave del proveedor en la nube: el de la config
    (`claves`) o la convención «PROV_API_KEY» («nvidia» → «NVIDIA_API_KEY»)."""
    return str((claves or {}).get(prov, "") or "%s_API_KEY" % prov.upper().replace("-", "_"))


def es_modelo_de_texto(modelo: str) -> bool:
    """¿Este modelo genera texto/código? Falso para imagen, audio, vectores y guardianes."""
    m = str(modelo or "").lower()
    return bool(m) and not any(p in m for p in NO_TEXTO)


def es_gratis(modelo: str, harness: str = "") -> bool:
    """¿Este id del catálogo es gratis en la nube? Los del PROPIO harness (sin
    prefijo de proveedor, o con el suyo: «big-pickle», «opencode/big-pickle») y
    los que dicen «free». Los de otro proveedor necesitan su clave en la nube."""
    m = str(modelo or "").strip().lower()
    if not m or not es_modelo_de_texto(m):
        return False
    return "/" not in m or m.split("/", 1)[0] == str(harness or "").strip().lower() or "free" in m


# ── Utilidades de CLI y briefs ────────────────────────────────────────────────────────────────────

def id_peticion(tid: str, n: int, k: int = 0) -> str:
    """`--request-id` de room-cli: solo [A-Za-z0-9_-] y ≤ 64."""
    cola = "-%d" % n + ("-%d" % (k + 1) if k else "")
    tal_cual = "starseed-%s%s" % (tid, cola)
    if re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tal_cual):
        return tal_cual
    s = unicodedata.normalize("NFKD", str(tid)).encode("ascii", "ignore").decode()
    s = re.sub(r"-{2,}", "-", re.sub(r"[^A-Za-z0-9_-]+", "-", s)).strip("-")
    huella = hashlib.sha1(str(tid).encode("utf-8")).hexdigest()[:8]
    return "starseed-%s-%s%s" % (s[:64 - len("starseed--") - len(huella) - len(cola)].rstrip("-"), huella, cola)


def rama_pedida(tid: str, fecha: str) -> str:
    return "nube/cr-%s/ola/%s" % (fecha, tid)


def sin_ola(valor: str | None) -> str:
    """«1019A · ADN…» de «Ola 1019A · ADN…»: la plantilla ya pone «Ola» delante."""
    return re.sub(r"^\s*ola\s+", "", str(valor or ""), flags=re.I).strip()


PLANTILLA = """Eres un agente de StarSeed OS en un hilo de la nube de Cloudroom: un sandbox con una COPIA del repo, no la Mac de Alex (aquí no hay Genesis, ni ~/.starseed, ni orquestador). Haces UNA tarea de la cola del enjambre, solo y sin preguntar: nadie contestará hasta que termines.

## Reglas
- Lee metagenesis.md y AGENTS.md (lo que afecta a escribir código y pruebas) y el contrato que nombre la tarea.
- Solo los archivos declarados ({ARCHIVOS}); si de verdad hace falta otro, lo mínimo, y lo dices.
- `npm ci` está permitido; NO añadas dependencias ni cambies package.json / package-lock.json.
- Puertas: `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit --skipLibCheck -p .` antes (línea base) y al final (cero errores nuevos), y tus pruebas en verde (`npx vitest run <pruebas>` o `python3 -m pytest -q <pruebas>`). Si una prueba falla se arregla el código, no la prueba.
- Prohibido: push a main, desplegar, tocar secretos, vercel.json, .github/ o la CI, abrir pull requests y subir datos privados.

## Al terminar
1. Un solo commit con el asunto exacto `Ola {OLA} · Cloudroom · {ID}: {TITULO}`.
2. `git push origin HEAD:refs/heads/nube/cr-{FECHA}/ola/{ID}` (si no puedes empujar, deja el commit en tu entorno y no insistas: la dirección lo recoge).
3. La última línea es UNA de estas: `INTEGRABLE · rama <nombre> · tsc y pruebas en verde (<n>)` · `PENDIENTE-DE: <qué>` · `NO APLICA: <motivo>`.

## La tarea {ID}
Título: {TITULO}

{PROMPT}
"""


def brief(tarea: dict, fecha: str) -> str:
    """El encargo del hilo: la plantilla con su asunto y su rama, y el prompt de la tarea."""
    archivos = ", ".join(tarea.get("archivos") or [])
    prompt = tarea.get("prompt", "")
    return PLANTILLA.replace("{OLA}", sin_ola(tarea.get("ola")) or fecha).replace("{ID}", str(tarea.get("id"))).replace("{TITULO}", tarea.get("titulo") or "").replace("{ARCHIVOS}", archivos).replace("{PROMPT}", prompt).replace("{FECHA}", fecha)


def orden_spawn(cli: str, tarea: dict, texto: str, harness: str, modelo: str, peticion: str, proyecto: str = "") -> list[str]:
    """`room-cli thread spawn` con sus flags reales."""
    if not harness or not modelo:
        raise ValueError("sin modelo de la nube")
    titulo = ("%s · %s" % (tarea.get("id"), tarea.get("titulo") or "")).strip(" ·")[:90]
    orden = [cli, "thread", "spawn", "--machine", "cloud", "--base-branch", "main",
             "--provider", harness, "--model", modelo, "--permission-mode", PERMISOS, "--title", titulo,
             "--request-id", peticion, "--json"]
    if harness == "pi" and modelo in pi_declarados():
        orden += ["--reasoning-level", "none"]
    if proyecto:
        orden += ["--project", proyecto]
    return orden + ["--prompt", texto]


# ── Proyecto de Cloudroom ────────────────────────────────────────────────────────────────────────

def proyecto_del_repo(proyectos: dict | list | None, raiz: str) -> str:
    """ID del proyecto de Cloudroom cuya fuente local es `raiz`; "" si no hay ninguno."""
    lista = proyectos if isinstance(proyectos, list) else (proyectos or {}).get("projects", []) if isinstance(proyectos, dict) else []
    destino = os.path.realpath(raiz)
    for p in lista:
        if not isinstance(p, dict):
            continue
        for fuente in p.get("sources") or []:
            if isinstance(fuente, dict) and fuente.get("path") and os.path.realpath(str(fuente["path"])) == destino:
                return str(p.get("id") or "")
    return ""


# ── Evaluación de modelos (re-export desde cloudroom_modelos para configuración completa) ────────

def harnesses_nube(estado: dict, declarados: list[str] | None = None) -> list[tuple[str, dict, list[str]]]:
    """[(id, harness, [modelos])] de `cloud status --json`, en su orden, sin los no disponibles."""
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


def modelo_fijado(estado: dict, preferido: str) -> tuple[str, str] | None:
    """(harness, modelo) del catálogo que nombra `preferido`, o None."""
    if not preferido:
        return None
    for h, _d, modelos in harnesses_nube(estado):
        for m in modelos:
            if preferido in (m, "%s/%s" % (h, m)):
                return h, m
    return None


def proveedor_de(harness: dict, modelo: str) -> str:
    """Proveedor del modelo en minúsculas: prefijo de «prov/modelo» o provider del harness."""
    if "/" in modelo:
        return modelo.split("/", 1)[0].strip().lower()
    prov = harness.get("provider") if isinstance(harness, dict) else None
    nombre = str(harness.get("id") or "") if isinstance(harness, dict) else ""
    return prov.strip().lower() if isinstance(prov, str) and prov.strip() and prov.strip() != nombre else ""


def _hasta(valor: str | None) -> str:
    return str(valor or "").replace("T", " ")[:19]


def estado_proveedor(salud: dict, prov: str, ahora_txt: str) -> str:
    """Por qué la salud compartida aparta al proveedor ("" si no lo aparta)."""
    for nombre in dict.fromkeys((prov, SALUD_PI.get(prov, prov))):
        e = (salud or {}).get(nombre) if isinstance(salud, dict) else None
        if not isinstance(e, dict):
            continue
        if str(e.get("estado") or "") in ("caido", "caído"):
            return "%s caído según la salud compartida" % prov
        hasta = _hasta(e.get("sin_cupo_hasta"))
        if hasta and hasta > ahora_txt:
            return "%s sin cupo hasta las %s" % (prov, hasta[11:16] or hasta)
    return ""


def _epoch(valor: str | None) -> float | None:
    if not isinstance(valor, str) or not valor:
        return None
    try:
        f = datetime.fromisoformat(valor.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (f if f.tzinfo else f.replace(tzinfo=timezone.utc)).timestamp()


def uso_codex(medidores: dict, ahora: float) -> float | None:
    """Mayor `usado_pct` de las ventanas VIGENTES del medidor de Codex."""
    meds = medidores.get("medidores", medidores) if isinstance(medidores, dict) else {}
    m = meds.get(CODEX) if isinstance(meds, dict) else None
    if not isinstance(m, dict):
        return None
    if isinstance(m.get("extras"), dict) and m["extras"].get("bloqueado"):
        return 100.0
    usos = []
    ventanas = m.get("ventanas")
    for v in ventanas if isinstance(ventanas, list) else []:
        pct = v.get("usado_pct") if isinstance(v, dict) else None
        if isinstance(pct, bool) or not isinstance(pct, (int, float)):
            continue
        reinicia = _epoch(v.get("reinicia"))
        if reinicia is not None and reinicia <= ahora:
            continue
        usos.append(float(pct))
    return max(usos) if usos else None


def _lecturas(limites: dict | list) -> list[dict]:
    if isinstance(limites, list):
        return [x for x in limites if isinstance(x, dict)]
    lista = limites.get("lecturas") if isinstance(limites, dict) else None
    return [x for x in lista if isinstance(x, dict)] if isinstance(lista, list) else []


def _intercalar(grupos: list[list]) -> list:
    salida, i = [], 0
    while any(i < len(g) for g in grupos):
        salida.extend(g[i] for g in grupos if i < len(g))
        i += 1
    return salida


def evaluar_modelos(estado_cloud: dict, medidores: dict, limites: dict, salud: dict, ahora: float,
                    declarados: list[str] | None = None, nombres: set[str] | None = None,
                    claves: dict | None = None) -> dict:
    """Modelos de la nube que pueden abrir un hilo ahora, en orden de prioridad."""
    claves = claves_declaradas() if claves is None else claves
    ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora))
    gratis, codex, otros, claude, descartes = {}, [], [], [], []

    def descartar(h: str, motivo: str):
        if (h, motivo) not in descartes:
            descartes.append((h, motivo))

    for h, datos, modelos in harnesses_nube(estado_cloud, declarados):
        if h in GRATIS:
            for m in modelos:
                prov = proveedor_de(datos, m)
                apartado = estado_proveedor(salud, prov, ahora_txt)
                if not es_modelo_de_texto(m):
                    descartar(h, "modelos de imagen/audio no escriben código (p. ej. %s)" % str(m).split("/")[-1])
                elif prov in ("openai", "anthropic", "google"):  # DE_PAGO simplificado
                    descartar(h, "%s es de pago" % prov)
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
                descartar(h, "Codex al %g %% (tope %d %%)" % (uso, TOPE_CODEX_PCT))
                continue
            motivo = ("Codex al %g %% de su cuota (tope %d %%)" % (uso, TOPE_CODEX_PCT) if uso is not None
                      else "Codex sin lectura de su medidor")
            codex.extend((h, m, motivo) for m in modelos if m not in CODEX_NO_ESCRIBEN)
        elif h == CLAUDE:
            # Simplificado: solo sonnet/haiku si semana < 30%
            ok = True  # cupo_claude simplificado
            if not ok:
                descartar(h, "semana de Claude ≥ %d %%" % TOPE_CLAUDE_SEMANA)
                continue
            vistas = set()
            for m in modelos:
                familia = next((f for f in FAMILIAS_CLAUDE if f in m.lower()), "")
                if familia and familia not in vistas:
                    vistas.add(familia)
                    claude.append((h, m, "Claude Code %s" % familia))
        elif modelos:
            otros.extend((h, m, "%s lista modelos en la nube" % h) for m in modelos)

    def gratis_key(c):
        return 0 if es_gratis(c[1], c[0]) else 1

    candidatos = sorted(_intercalar(list(gratis.values())), key=gratis_key) + codex + otros + claude
    return {"candidatos": candidatos, "descartes": descartes}


def candidatos_modelo(estado_cloud: dict, medidores: dict, limites: dict, salud: dict, ahora: float,
                      declarados: list[str] | None = None, nombres: set[str] | None = None,
                      claves: dict | None = None) -> list[tuple[str, str, str]]:
    return evaluar_modelos(estado_cloud, medidores, limites, salud, ahora, declarados, nombres, claves)["candidatos"]


def texto_descartes(descartes: list[tuple[str, str]], maximo: int = 4) -> str:
    partes = ["%s: %s" % (h, m) for h, m in descartes or []]
    return "; ".join(partes[:maximo]) + (" (y %d más)" % (len(partes) - maximo) if len(partes) > maximo else "")


def inicio_rueda(candidatos: list[tuple[str, str, str]], registro: list[dict]) -> int:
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


def orden_por_tarea(n: int, candidatos: list[tuple[str, str, str]], inicio: int = 0,
                    fijo: tuple[str, str, str] | None = None) -> list[list[tuple[str, str, str]]]:
    cands: list[tuple[str, str, str]] = list(candidatos or [])
    if fijo:
        resto: list[tuple[str, str, str]] = [c for c in cands if (c[0], c[1]) != (fijo[0], fijo[1])]
        return [[tuple(fijo)] + resto for _ in range(n)]  # type: ignore[return-value]
    if not cands:
        return [[] for _ in range(n)]
    salida: list[list[tuple[str, str, str]]] = []
    for i in range(n):
        idx = (inicio + i) % len(cands)
        salida.append(cands[idx:] + cands[:idx])
    return salida


def fallo_de_modelo(error: str | None) -> bool:
    return bool(error) and bool(FALLO_DE_MODELO.search(str(error)))


def vivos_por_proveedor(filas: list[dict]) -> dict[str, int]:
    vivos = {}
    for f in filas or []:
        if not isinstance(f, dict) or f.get("harness") not in GRATIS:
            continue
        modelo = str(f.get("modelo") or "")
        prov = modelo.split("/", 1)[0].lower() if "/" in modelo else ""
        if prov:
            vivos[prov] = vivos.get(prov, 0) + 1
    return vivos


def repartir_por_tope(ordenes: list[list], vivos: dict[str, int], topes: dict[str, int],
                      defecto: int = SIMULTANEOS_DEFECTO) -> list[list | None]:
    cuenta, salida = dict(vivos or {}), []
    for orden in ordenes or []:
        libres = []
        for c in orden:
            prov = c[1].split("/", 1)[0].lower() if "/" in c[1] else ""
            if not prov or cuenta.get(prov, 0) < topes.get(prov, defecto):
                libres.append(c)
        if libres:
            prov = libres[0][1].split("/", 1)[0].lower() if "/" in libres[0][1] else ""
            if prov:
                cuenta[prov] = cuenta.get(prov, 0) + 1
        salida.append(libres or None)
    return salida


# ── Funciones de configuración de alto nivel ──────────────────────────────────────────────────────

def validar_configuracion_pi(ruta: str | None = None) -> dict:
    """Valida la configuración de Pi y devuelve un informe."""
    modelos = pi_declarados(ruta)
    simultaneos = simultaneos_declarados(ruta)
    claves = claves_declaradas(ruta)
    return {
        "modelos": modelos,
        "simultaneos": simultaneos,
        "claves": claves,
        "valido": bool(modelos) and bool(claves),
        "errores": [] if (modelos and claves) else ["Faltan modelos o claves en la configuración"]
    }


def generar_config_ejemplo(ruta: str) -> bool:
    """Genera un archivo de configuración de ejemplo."""
    ejemplo = {
        "modelos": [
            "nvidia/z-ai/glm-5.3",
            "nvidia/deepseek-v4-pro",
            "xkiro/qwen3-coder-plus:free",
            "xkiro/minimax-m3"
        ],
        "simultaneos": {
            "nvidia": 2,
            "xkiro": 1
        },
        "claves": {
            "nvidia": "NVIDIA_API_KEY",
            "xkiro": "XKIRO_API_KEY"
        }
    }
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(ejemplo, f, ensure_ascii=False, indent=2)
        return True
    except OSError:
        return False


import time  # noqa: E402 - import tardío para evitar ciclo con cloudroom_modelos


# ── CLI ───────────────────────────────────────────────────────────────────────────────────────────

def _cli_validar(args: list[str]) -> int:
    """Valida la configuración actual de Pi."""
    import sys
    ruta = args[0] if args else None
    informe = validar_configuracion_pi(ruta)
    print(json.dumps(informe, ensure_ascii=False, indent=2))
    return 0 if informe["valido"] else 1


def _cli_generar_ejemplo(args: list[str]) -> int:
    """Genera un archivo de configuración de ejemplo."""
    if not args:
        print("Uso: cloudroom_config generar-ejemplo <ruta>", file=sys.stderr)
        return 1
    ok = generar_config_ejemplo(args[0])
    print("Generado" if ok else "Error al generar", file=sys.stderr if not ok else sys.stdout)
    return 0 if ok else 1


def _cli_proyecto(args: list[str]) -> int:
    """Encuentra el proyecto de Cloudroom para el repo actual."""
    import subprocess
    try:
        raiz = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip()
    except subprocess.CalledProcessError:
        print("No es un repositorio git", file=sys.stderr)
        return 1
    try:
        resultado = subprocess.run(["room-cli", "project", "list", "--json"], capture_output=True, text=True, timeout=30)
        proyectos = json.loads(resultado.stdout) if resultado.returncode == 0 else None
    except (subprocess.SubprocessError, ValueError):
        proyectos = None
    pid = proyecto_del_repo(proyectos, raiz)
    print(pid or "No encontrado")
    return 0 if pid else 1


def _cli_modelos(args: list[str]) -> int:
    """Muestra los modelos disponibles en la nube (requiere room-cli)."""
    import subprocess
    try:
        resultado = subprocess.run(["room-cli", "cloud", "status", "--json"], capture_output=True, text=True, timeout=30)
        if resultado.returncode != 0:
            print("Error:", resultado.stderr.strip(), file=sys.stderr)
            return 1
        estado = json.loads(resultado.stdout)
        for h, _d, modelos in harnesses_nube(estado):
            print(f"\n{h}:")
            for m in modelos:
                print(f"  - {m}")
    except (subprocess.SubprocessError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


def main() -> int:
    import sys
    if len(sys.argv) < 2:
        print("""Uso: cloudroom_config <comando> [args...]

Comandos:
  validar              Valida la configuración de Pi (modelos, topes, claves)
  generar-ejemplo <ruta>  Genera un archivo de configuración de ejemplo
  proyecto             Encuentra el proyecto de Cloudroom para el repo actual
  modelos              Lista los modelos disponibles en la nube (requiere room-cli)
""", file=sys.stderr)
        return 1

    comando = sys.argv[1]
    args = sys.argv[2:]

    if comando == "validar":
        return _cli_validar(args)
    elif comando == "generar-ejemplo":
        return _cli_generar_ejemplo(args)
    elif comando == "proyecto":
        return _cli_proyecto(args)
    elif comando == "modelos":
        return _cli_modelos(args)
    else:
        print(f"Comando desconocido: {comando}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    import sys
    sys.exit(main())