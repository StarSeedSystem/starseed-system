# -*- coding: utf-8 -*-
"""Buscar más capacidad en TODOS los medios, de una vez (2026-10-05).

Alex (12:40): «de nuevo solo hay 3 activos, agrega un botón en el medidor de agentes y de
tareas en curso para buscar desde ahí si hay más espacios para más tareas o agentes
disponibles simultáneamente, sin que te tenga que decir cada vez desde aquí».

Había cuatro botones sueltos («Buscar y asignar», «Comprobar si cabe más», «Buscar
contenedores», «Desplegar en la nube») y ninguno contestaba a la pregunta entera: ¿dónde
cabe más trabajo AHORA y por qué no está ya corriendo? Medido a las 12:58: la Mac llena
(3 de 3: su tope por hardware con 8 GB), 12 tareas listas y la nube con CERO elegibles —16 de
ellas solo por haber agotado sus tres envíos, que no fallaron por la tarea sino porque los
proveedores gratuitos de la nube contestaban «saturado (429)»—. Nadie las reabría, así que
la nube se quedaba quieta con trabajo de sobra.

Una pasada (botón «Buscar más capacidad», el ÚNICO botón general de los medidores Agentes,
Tareas en curso, Listas y Contenedores desde las 17:20 —Alex: «son demasiados botones… que
sea solo uno fusionado funcional»—, y la autocuración de Genesis cada 30 min):

1. **Mac**: llena los trabajadores libres con `asignar_huecos` (la misma decisión que
   «Buscar y asignar»). Nunca pasa del tope del gobernador: más procesos en una Mac de 8 GB
   no es más capacidad, es swap.
2. **Nube (GitHub Actions)**: cuenta los jobs en marcha, las tareas que puede coger y por
   qué no coge las demás. Si hay sitio y no bastan las elegibles, REABRE las agotadas que
   solo están fuera por los envíos (una reapertura devuelve un envío; como mucho
   `REAPERTURAS_MAX` por tarea en dos días y separadas `REABRIR_ESPERA_S`), dejando siempre
   en la Mac trabajo para su tope entero. Luego lanza los jobs en segundo plano.
2a. **Cloudroom** (2026-10-24, CRM1024I · `architecture/cloudroom-servidor-agentes.md` §4.3): si el
   medio es usable, `cloudroom_lanzar` sigue los hilos abiertos (trae la rama que empujó el agente,
   sube su diff-patch o devuelve lo varado) y lanza, por prioridad y con el ritmo del cupo (100 en la
   nube cada 30 días en el plan gratis), las MISMAS tareas que la Mac cede a la nube; lo que coge sale
   de lo que se reparte a GitHub Actions. El parte dice «Cloudroom: N lanzadas, quedan M del ciclo» o
   por qué no («sin cupo», «sin sesión», «app sin instalar»).
3. **Los demás medios** (contenedor de Claude, Google Cloud, Hugging Face, Colab): sondeo de
   `medios_disponibles` con lo que falta para encenderlos, y con ese mismo sondeo se vuelve a
   medir el inventario de contenedores (`contenedores_nube`). Desde aquí no se encienden: o
   requieren a Alex o un medio que aún no existe, y se dice cuál.
5. **Trabajo (DIR1201L)**: cuando las tareas listas no llenan los huecos de TODOS los medios,
   reabre por `aprobador_automatico._corregir` las cadenas atascadas y pide al planificador
   (Antigravity, modo plan) encargos nuevos e independientes, que escribe en
   `cola-capacidad-<fecha>.json` (≤ 8 por pasada, sin repetir ids ni títulos).

Las decisiones son PURAS (`plan_nube`, `puede_reabrir`, `texto_mac`, `texto_nube`,
`texto_cloudroom`, `resumen`, `huecos_por_medio`, `cadenas_atascadas`, `plan_trabajo`,
`parsear_encargos`, `texto_trabajo`) y tienen sus pruebas en `test_buscar_capacidad.py` y
`test_capacidad_trabajo_1201.py`.

Uso: python3 buscar_capacidad.py buscar [--aplicar] [--sin-medios] [--sin-mac] [--json]
                                         [--origen boton|autocuracion]
     python3 buscar_capacidad.py desplegar --runs N --trabajadores W   (lo lanza `buscar`)
"""
from __future__ import annotations

import glob
import json
import math
import re
import os
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import urgencia_tarea  # noqa: E402  AUT1116A
from freno_mismo_motivo import frenar_por_mismo_motivo

# Catálogo de skills 1213 (LIB1213H): import opcional, se usa solo si existe
try:
    import catalogo_skills_1213 as CATALOGO_1213
except Exception:  # noqa: BLE001
    CATALOGO_1213 = None

ESTADO = os.path.expanduser("~/.starseed/buscar-capacidad.json")
CANDADO = os.path.expanduser("~/.starseed/buscar-capacidad.lock")
# DIR1201E: se usaba sin definir (NameError en cada búsqueda con --aplicar y candado ocupado). Una búsqueda
# «en curso» más vieja que esto es un candado huérfano y se fuerza.
RESULTADO_VIGENTE_S = 15 * 60
SALUD = os.path.expanduser("~/.starseed/salud-proveedores.json")
ESTADO_FRONTERA = os.path.expanduser("~/.starseed/modelos-frontera-activos.json")
LATIDOS = os.path.join(RAIZ, "starseed_memory_root", "olas")
REGISTRO = "/tmp/starseed-capacidad.log"
WORKFLOW = "enjambre-nube.yml"
#: Reintentos y espera para el empuje a GitHub (nube-gh.py lanzar).
REINTENTOS_GITHUB = 3
ESPERA_REINTENTO_GITHUB_S = 30

#: Jobs de GitHub Actions a la vez cuando no se sabe nada más (sin sondas ni salud): el de siempre.
TOPE_RUNS_NUBE = 2
TRABAJADORES_JOB = 3
#: Tareas por job: dos por trabajador, como el despliegue de siempre.
TAREAS_POR_RUN = TRABAJADORES_JOB * 2
#: (2026-10-10, CAP1010) El tope ya NO es un 2 fijo: crece con las tareas que la nube puede
#: coger y con los escritores vivos que llegan a ella, hasta este techo. El plan gratuito de
#: GitHub deja 20 jobs a la vez en un repo público de una cuenta Free (los minutos de un repo
#: público no se cobran). (2026-10-13, Alex: «solo 2 agentes… deberían ser decenas») De 6 a 14:
#: quedan 6 libres para el CI de la publicación, que comparte esa cola. Los RPM gratuitos ya
#: los protege `RUNS_POR_ESCRITOR` (dos jobs por escritor vivo), no este techo.
MAX_RUNS_NUBE = int(os.environ.get("STARSEED_NUBE_MAX_RUNS") or 14)
#: Jobs por escritor vivo: un job son 3 agentes y un proveedor gratuito aguanta unos 6 a la vez
#: antes de los 429 (NIM: 40 RPM por clave; un agente de opencode hace 3-6 llamadas por minuto).
RUNS_POR_ESCRITOR = 2
#: Escritores cuyas claves viajan a la nube como secretos (`nube-gh.py SECRETOS`). Codex (sesión de la Mac)
#: NO llega allí; Groq llega, pero solo revisa. freellmapi sí desde CAP1026L: cada job arranca el suyo.
PROVEEDORES_NUBE = ("google", "nvidia", "openrouter", "xkiro", "opencode",
                    # (2026-10-26, CAP1026L) FreeLLMAPI corre también DENTRO de cada job (Mistral y el resto de
                    # su flota con las claves que Alex subió). Cuenta como escritor si en la Mac está vivo.
                    "freellmapi")
#: (2026-10-22, ZEN1021B) OpenCode Zen gratis: el escritor principal de la nube desde el 21-10
#: (secreto OPENCODE_API_KEY). No se sondea por HTTP: su API da 403 FreeTierError fuera de
#: opencode. Copia de `MODELOS_ZEN_GRATIS` de starseed-enjambre.py (sin importar el orquestador).
MODELOS_ZEN_GRATIS = ("opencode/deepseek-v4.1-flash-free",
                      "opencode/nemotron-3.5-lightning-free",
                      "opencode/big-pickle",
                      "opencode/flint-v1.1-free",
                      "opencode/muse-ember-1.1-free")
MOTIVO_ZEN = "sin sonda: Zen gratis solo responde dentro de opencode"


def hay_clave_zen(entorno, auth=None):
    """PURA: ¿puede opencode usar Zen aquí? Clave en el entorno o proveedor «opencode» en auth.json."""
    if str((entorno or {}).get("OPENCODE_API_KEY") or "").strip():
        return True
    return isinstance(auth, dict) and "opencode" in auth


def resultado_zen(entorno, salud, ahora_txt, auth=None):
    """PURA: la fila de Zen para los resultados de las sondas, o None (sin clave, o la salud lo
    da por caído o sin cupo de verdad). → (modelo, apto, motivo, horas, muerto)."""
    if not hay_clave_zen(entorno, auth):
        return None
    e = (salud or {}).get("opencode")
    if isinstance(e, dict) and (str(e.get("estado") or "") in ("caido", "caído")
                                or str(e.get("sin_cupo_hasta") or "") > str(ahora_txt or "")):
        return (MODELOS_ZEN_GRATIS[0], False, "Zen sin cupo según la salud compartida", 0, False)
    return (MODELOS_ZEN_GRATIS[0], True, MOTIVO_ZEN, 0, False)
MINUTOS_JOB = 60
#: Lo que se reabre en una pasada, cuánto espera una tarea entre reaperturas y cuántas
#: lleva como mucho en la ventana de envíos (dos días).
#: (2026-10-25, CAP1025B) Antes 6: una pasada reabría como mucho un job de trabajo y, con el tope medido
#: sobre ESE trabajo, la nube salía «1 a la vez» con 2 jobs ya en marcha y 271 agotadas reabribles. Ahora
#: lo que manda es el sitio libre (jobs libres × tareas por job); los frenos por tarea siguen
#: (`REAPERTURAS_MAX` en dos días y `REABRIR_ESPERA_S` entre una y otra) y la Mac conserva su tope.
REABRIR_POR_PASADA = MAX_RUNS_NUBE * TAREAS_POR_RUN
REABRIR_ESPERA_S = 3 * 3600
REAPERTURAS_MAX = 2
#: (1103, medido el 02-11 a las 19:40) 22 de las 34 agotadas volvieron de la nube SIN que nadie las intentara
#: («devuelta de la nube: su run terminó», «no quedaba ningún run», «el carril no dio sesión»): su job acabó antes
#: de llegar a ellas. Con 24 sitios libres en GitHub, la nube se quedaba en 0 jobs. Esas no gastan un intento de
#: verdad: dos reaperturas más en la ventana y 1 h entre una y otra.
NOTAS_SIN_INTENTO = ("devuelta de la nube", "devuelta del carril", "el carril en la nube no dio sesión")
REAPERTURAS_SIN_INTENTO_EXTRA = 2
REABRIR_SIN_INTENTO_ESPERA_S = 3600
#: Un lanzamiento tarda hasta un minuto en verse en GitHub: mientras, cuenta como run vivo
#: para que dos pulsaciones seguidas no lancen el doble.
EN_CAMINO_S = 150

NOMBRES = {
    "mac": "Mac",
    "nube-gh": "Nube (GitHub Actions)",
    "claude": "Contenedor de Claude",
    "claude-nube": "Claude en la nube",
    "cloudroom": "Cloudroom",
    "gcloud": "Google Cloud",
    "hf": "Hugging Face",
    "colab": "Colab / Kaggle",
    "oracle": "Oracle Always Free",
}
ESTADOS = {
    "listo": "trabajando",
    "usable": "disponible",
    "requiere_alex": "te necesita",
    "no_disponible": "descartado",
}


def auto_lanzar(sugerencias, cupos, ajustes, ahora):
    """PURA: elige N agentes sugeridos para lanzar automáticamente."""
    produccion_config = os.path.expanduser("~/.starseed/produccion/agentes-potentes.json")
    try:
        with open(produccion_config, "r") as f:
            if not json.load(f).get("auto", False):
                return []
    except (OSError, ValueError):
        return []

    lanzados_path = os.path.expanduser("~/.starseed/agentes-potentes-lanzados.jsonl")
    hoy = time.strftime("%Y-%m-%d", time.localtime(ahora))
    contados = 0
    if os.path.exists(lanzados_path):
        with open(lanzados_path, "r") as f:
            for line in f:
                try:
                    registro = json.loads(line)
                    if time.strftime("%Y-%m-%d", time.localtime(registro["time"])) == hoy:
                        contados += 1
                except (json.JSONDecodeError, KeyError):
                    continue
    
    n_diario = ajustes.get("N", 4)
    if contados >= n_diario:
        return []

    protegidos = ajustes.get("protegidos", [])
    elegibles = []
    for s in sugerencias:
        if contados >= n_diario:
            break
        archivos = s.get("archivos") or s.get("destino") or s.get("ruta")
        if archivos:
            para_rechazar = False
            for p in protegidos:
                if isinstance(archivos, str) and archivos.startswith(p):
                    para_rechazar = True
                    break
                if isinstance(archivos, list) and any(str(a).startswith(p) for a in archivos):
                    para_rechazar = True
                    break
            if para_rechazar:
                continue
        coste = str(s.get("coste_estimado", "")).lower().strip()
        cupo = s.get("cupo_hoy", 0)
        if s.get("prioridad", 0) >= 90 and coste not in ["pagado", "pago"] and "sin clave api" in coste and cupo > 0:
            elegibles.append(s)
            contados += 1
    
    with open(lanzados_path, "a") as f:
        for e in elegibles:
            f.write(json.dumps({"id": e["id"], "time": ahora}) + "\n")
            
    return elegibles

def puede_reabrir(marcas, ahora, espera_s=REABRIR_ESPERA_S, maximo=REAPERTURAS_MAX):
    """PURA. ¿Se puede reabrir una tarea con estas reaperturas vigentes (marcas de tiempo)?"""
    marcas = sorted(m for m in (marcas or []) if isinstance(m, (int, float)))
    if len(marcas) >= maximo:
        return False
    return not marcas or ahora - marcas[-1] >= espera_s


#: (1103 · S) Lo que el run dijo de la tarea y que prueba que SÍ se intentó. «su run terminó» con «la nube dijo
#: «sin_cambios»» no es «nadie llegó a ella»: 12 tareas iban por su séptimo envío a los mismos modelos.
VEREDICTOS_INTENTADA = ("sin_cambios", "fallo", "fallo_tsc", "fallo_tests", "rechazada", "conflicto", "bloqueada")
_DIJO = re.compile(r"la nube dijo «([a-z_]+)»")


def sin_intento(nota):
    """PURA (1103). ¿La nota dice que la tarea volvió sin que ningún agente la intentara?"""
    n = str(nota or "").strip().lower()
    if not any(n.startswith(p) for p in NOTAS_SIN_INTENTO):
        return False
    dicho = _DIJO.search(n)
    return not (dicho and dicho.group(1) in VEREDICTOS_INTENTADA)


def reaperturas_sin_intento_ajuste(ruta=None):
    """(1103 · O) «Reaperturas de lo no intentado» de Genesis › Director › Ajustes (0-6); sin dato, el valor por defecto."""
    ruta = ruta or os.path.join(RAIZ, "starseed_memory_root", "mando", "director-config.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            v = json.load(f).get("reaperturas_sin_intento")
        if isinstance(v, int) and not isinstance(v, bool):
            return max(0, min(6, v))
    except (OSError, ValueError, AttributeError):
        pass
    return REAPERTURAS_SIN_INTENTO_EXTRA


#: (1103 · U) Con GitHub potenciado por Alex, las agotadas vuelven hasta estas veces más (una hora entre una y otra).
REAPERTURAS_POTENCIADO = 3


def puede_reabrir_potenciada(marcas, ahora):
    """PURA (1103 · U). Con GitHub potenciado: las agotadas vuelven con los escritores de hoy."""
    return puede_reabrir(marcas, ahora, espera_s=REABRIR_SIN_INTENTO_ESPERA_S,
                         maximo=REAPERTURAS_MAX + REAPERTURAS_SIN_INTENTO_EXTRA + REAPERTURAS_POTENCIADO)


def pregunta_nube_gh(agotadas, reabribles, reaperturas, ahora, runs_libres):
    """PURA (1103 · U). (detalle, gasto) si GitHub tiene sitio y hay agotadas que solo vuelven potenciando; si no, None."""
    if int(runs_libres) <= 0:
        return None
    ya = set(reabribles or ())
    extra = [t for t in agotadas or () if t not in ya and puede_reabrir_potenciada((reaperturas or {}).get(t), ahora)]
    if not extra:
        return None
    return ("%d tarea(s) agotadas (ya mandadas a los mismos modelos) no vuelven y caben %d job(s) más"
            % (len(extra), int(runs_libres)),
            "reabrirlas con los escritores de hoy: no gasta créditos (repo público, minutos gratis), solo intentos")


def puede_reabrir_tarea(marcas, ahora, nota="", extra=None):
    """PURA salvo `extra=None` (1103). `puede_reabrir`, con más margen para lo que volvió sin intentarse."""
    if sin_intento(nota):
        extra = reaperturas_sin_intento_ajuste() if extra is None else extra
        return puede_reabrir(marcas, ahora, espera_s=REABRIR_SIN_INTENTO_ESPERA_S, maximo=REAPERTURAS_MAX + int(extra))
    return puede_reabrir(marcas, ahora)


def dependientes_y_capacidad(colas):
    """PURA (1103). ({id: cuántas tareas esperan a esta}, {ids de importancia «capacidad»}) de todas las colas."""
    dep, cap = {}, set()
    for _nombre, tareas in colas or ():
        for t in tareas or ():
            if not isinstance(t, dict) or not t.get("id"):
                continue
            # (AUT1116A) Lo urgente se ordena como lo que sube la capacidad: delante de todo.
            if str(t.get("importancia") or "") == "capacidad" or urgencia_tarea.es_prioritaria(t):
                cap.add(str(t["id"]))
            for d in list(t.get("depende") or []):
                dep[str(d)] = dep.get(str(d), 0) + 1
    return dep, cap


def ordenar_por_prioridad(ids, dependientes=None, capacidad=()):
    """PURA (1103). Primero lo que sube la capacidad, luego lo que más tareas desbloquea; estable por id."""
    dependientes, capacidad = dependientes or {}, set(capacidad or ())
    return sorted(ids or [], key=lambda t: (0 if str(t) in capacidad else 1, -int(dependientes.get(str(t), 0)), str(t)))


def tope_runs_nube(tareas, escritores, maximo=MAX_RUNS_NUBE, por_run=TAREAS_POR_RUN,
                   por_escritor=RUNS_POR_ESCRITOR, vivos=0):
    """PURA. (tope, motivo): cuántos jobs de la nube a la vez TIENEN SENTIDO ahora.

    Tres límites y manda el más bajo, que es el que se dice: el trabajo (`tareas` que la nube
    puede coger, `por_run` por job), los modelos (`escritores` vivos con su clave en la nube,
    `por_escritor` jobs cada uno) y el techo del plan gratuito (`maximo`). Sin escritor no hay
    job: un job sin modelo que escriba es un «cero commits» de 45 minutos.

    (2026-10-25, CAP1025B, medido a las 12:10) `tareas` son las NUEVAS: las de los `vivos` jobs en
    marcha ya van dentro de ellos. Antes el límite del trabajo era solo ceil(nuevas / por_run) y se
    comparaba con TODOS los jobs vivos: «6 tareas para la nube dan para 1 job de 6» con 2 jobs en
    marcha → «1 a la vez» y ningún job nuevo, con 3 escritores vivos (sitio para 6)."""
    tareas = max(0, int(tareas or 0))
    vivos = max(0, int(vivos or 0))
    escritores = sorted(set(escritores or ()))
    if not escritores:
        return 0, ("ningún escritor con cupo llega a la nube (ni los sueltos ni los de freellmapi; Codex solo vive en la Mac; "
                   "Groq allí solo revisa)")
    if not tareas:
        return 0, "no hay tareas que la nube pueda coger"
    nuevos = int(math.ceil(tareas / float(por_run)))
    por_trabajo = vivos + nuevos
    por_modelos = len(escritores) * int(por_escritor)
    tope = min(int(maximo), por_trabajo, por_modelos)
    if tope == por_trabajo and vivos:
        motivo = "%d job(s) en marcha y %d tarea(s) nuevas para la nube: dan para %d job(s) más de %d" % (
            vivos, tareas, nuevos, por_run)
    elif tope == por_trabajo:
        motivo = "%d tarea(s) para la nube dan para %d job(s) de %d" % (tareas, por_trabajo, por_run)
    elif tope == por_modelos:
        motivo = "%d escritor(es) vivo(s) en la nube (%s) × %d job(s) cada uno" % (
            len(escritores), ", ".join(escritores), por_escritor)
    else:
        motivo = "techo de %d jobs a la vez (STARSEED_NUBE_MAX_RUNS)" % int(maximo)
    return tope, motivo


def _marcado_sin_cupo(entrada, ahora_txt=""):
    """PURA: ¿la salud compartida aparta a este proveedor ahora (caído o «sin cupo hasta» futuro)?"""
    if not isinstance(entrada, dict):
        return False
    if str(entrada.get("estado") or "") in ("caido", "caído"):
        return True
    # (CAP1026K) Un cuelgue de modelos en la Mac no dice nada del proveedor en la nube (no viaja con la cola).
    if "modelos colgados sin escribir" in str(entrada.get("motivo") or ""):
        return False
    return str(entrada.get("sin_cupo_hasta") or "") > str(ahora_txt or "")


def escritores_en_la_nube(resultados=None, salud=None, ahora_txt=""):
    """PURA: proveedores de escritura vivos que la nube puede usar. Con sondas (`resultados`:
    [(modelo, apto, motivo, horas)]) manda la sonda; sin ellas, la salud compartida (con cupo y
    sin «caído»). Solo cuentan los de `PROVEEDORES_NUBE` (sus claves son secretos del repo).

    (2026-10-26, CAP1026F) Con sondas, la salud compartida también aparta a quien tiene una marca
    vigente: la sonda es UNA llamada y la marca sale de los 429 del enjambre entero. MEDIDO a las
    12:04 (hora de la Mac): openrouter y xkiro estaban «sin cupo hasta las 18:00» y la sonda los dio
    aptos → «5 escritores × 2» → 8 jobs de 3 en cuatro minutos (28 agentes en la nube); a las 12:08
    opencode Zen cayó también por 429 y quedó un solo escritor (nvidia) para los 28."""
    if resultados:
        aptos = sorted({m.split("/", 1)[0] for m, apto, _m, _h in resultados
                        if apto and m.split("/", 1)[0] in PROVEEDORES_NUBE})
        if salud:
            aptos = [p for p in aptos if not _marcado_sin_cupo(salud.get(SALUD_DE.get(p, p)), ahora_txt)]
        return aptos
    vivos = []
    for prov in PROVEEDORES_NUBE:
        e = (salud or {}).get(SALUD_DE.get(prov, prov))
        if not isinstance(e, dict):
            if prov == "opencode":  # Zen no tiene sonda: sin marca de fallo, cuenta como vivo
                vivos.append(prov)
            continue
        if _marcado_sin_cupo(e, ahora_txt):
            continue
        vivos.append(prov)
    return vivos


#: Modelo de frontera Amazon Ergo: sólo cuenta como capacidad si su ruta es gratuita.
ERGO = "ergo"


def ergo_activa_para(estado_frontera):
    """PURA: ¿Ergo está activa como escritora gratuita según el estado de frontera?"""
    e = (estado_frontera or {}).get(ERGO) if isinstance(estado_frontera, dict) else None
    return bool(e and isinstance(e, dict) and e.get("activo") and e.get("gratis"))


def ergo_modelo(estado_frontera):
    """PURA: (ruta, modelo) de Ergo si está activa, o (None, None)."""
    e = (estado_frontera or {}).get(ERGO) if isinstance(estado_frontera, dict) else None
    if not isinstance(e, dict) or not e.get("activo"):
        return None, None
    return e.get("ruta"), e.get("modelo")


def escritores_con_ergo(escritores, estado_frontera):
    """PURA: escritores de la nube, sumando Ergo cuando su ruta es gratuita."""
    salida = list(escritores or [])
    if ergo_activa_para(estado_frontera):
        ruta, _modelo = ergo_modelo(estado_frontera)
        if ruta and ruta not in salida:
            salida.append(ruta)
    return salida


def plan_nube(elegibles, agotadas, runs_vivos, pausa, reaperturas, ahora, listas_mac=0, tope_mac=0,
              tope_runs=TOPE_RUNS_NUBE, por_run=TAREAS_POR_RUN, max_reabrir=REABRIR_POR_PASADA,
              motivo_tope="", notas=None, potenciado=False):
    """PURA. Qué hacer con la nube: {"lanzar": n, "reabrir": [ids], "trabajadores": w, "por_que": str}.

    - En pausa o con los jobs al tope: nada, diciendo por qué es ese el tope (`motivo_tope`).
    - Las elegibles van primero. Si no llenan el sitio libre, se reabren agotadas (las que
      `puede_reabrir`), pero nunca tantas que la Mac se quede sin trabajo para su tope:
      la nube suma, no le quita a la Mac lo que la Mac ya puede hacer.
    """
    nada = {"lanzar": 0, "reabrir": [], "trabajadores": 0}
    if pausa:
        return dict(nada, por_que="la nube está en pausa (%s): no despliego" % pausa)
    libres = max(0, int(tope_runs) - int(runs_vivos))
    if libres <= 0:
        if int(tope_runs) <= 0 and motivo_tope:
            return dict(nada, por_que="no lanzo: %s" % motivo_tope)
        return dict(nada, por_que="ya hay %d job(s) en marcha, el tope a la vez%s" % (
            runs_vivos, (" (%s)" % motivo_tope) if motivo_tope else ""))
    sitio = libres * por_run
    elegibles = list(elegibles or [])
    reabrir = []
    if len(elegibles) < sitio:
        sobra_mac = max(0, int(listas_mac) - int(tope_mac))
        cupo = min(max_reabrir, sitio - len(elegibles), sobra_mac)
        candidatas = [t for t in (agotadas or [])
                      if (puede_reabrir_potenciada((reaperturas or {}).get(t), ahora) if potenciado
                          else puede_reabrir_tarea((reaperturas or {}).get(t), ahora, (notas or {}).get(t, "")))]
        reabrir = candidatas[:max(0, cupo)]
    total = len(elegibles) + len(reabrir)
    if total == 0:
        if agotadas:
            return dict(nada, por_que="las agotadas ya se reabrieron hace poco o dejarían a la Mac sin trabajo")
        return dict(nada, por_que="no hay trabajo que la nube pueda coger")
    lanzar = min(libres, int(math.ceil(total / float(por_run))))
    trabajadores = max(1, min(TRABAJADORES_JOB, int(math.ceil(total / float(lanzar)))))
    return {"lanzar": lanzar, "reabrir": reabrir, "trabajadores": trabajadores,
            "por_que": "%d tarea(s) para la nube: lanzo %d job(s) de %d agente(s)" % (total, lanzar, trabajadores)}


def runs_en_marcha(runs):
    """PURA: cuántos runs de la lista de `gh run list` siguen vivos."""
    return sum(1 for r in runs or [] if str((r or {}).get("status") or "") in
               ("queued", "in_progress", "waiting", "pending", "requested"))


def en_camino(estado, ahora):
    """PURA: jobs lanzados hace tan poco que GitHub quizá aún no los enseña."""
    estado = estado or {}
    if ahora < float(estado.get("en_camino_hasta") or 0):
        return int(estado.get("en_camino") or 0)
    return 0


def texto_mac(estado, decision, hechas):
    """PURA: la línea de la Mac."""
    estado = estado or {}
    ocupados = len(estado.get("ocupados") or [])
    tope = estado.get("tope")
    listas = len(estado.get("listas") or [])
    if hechas:
        return "%s: %s" % (NOMBRES["mac"], (decision or {}).get("resumen") or "asigné trabajo")
    base = "%s: %d de %s trabajando · %d lista(s)" % (NOMBRES["mac"], ocupados, tope if tope is not None else "?", listas)
    motivo = str(estado.get("motivo_tope") or "").strip()
    if (decision or {}).get("huecos"):
        return base + " · " + str((decision or {}).get("resumen") or "hay hueco").rstrip(".")
    # (2026-10-08) Con 0 de 3 trabajando y 0 listas decía «sin hueco: 3 es el máximo»: el hueco
    # estaba, lo que faltaba era trabajo listo. Se dice lo que pasa de verdad.
    if not listas and (tope is None or ocupados < int(tope)):
        return base + " · hay sitio, pero ninguna tarea está lista para la Mac"
    return base + " · sin hueco: %s es el máximo de esta Mac%s" % (
        tope if tope is not None else "su tope", " (gobernador: %s)" % motivo if motivo else "")


def cadenas_del_lote(lote, colas):
    """PURA. Cuántas cadenas ENTERAS hay en `lote` (el de `RN.cedibles_y_lote`, el mismo que reciben el
    reparto y el préstamo al A1): sus componentes conexas por `depende`, como las corta
    `RN.sin_cadenas_partidas`. (2026-11-06, CAPC1011Ccsc) El botón decía «cede 5 (3 en cadenas…)» y no
    cuántas cadenas eran; ahora dice «2 sueltas y 1 cadena entera (3 tareas)»."""
    lote = {str(x) for x in lote or ()}
    padre = {x: x for x in lote}

    def raiz(x):
        while padre[x] != x:
            padre[x] = padre[padre[x]]
            x = padre[x]
        return x

    for _nombre, tareas in colas or []:
        for t in tareas or []:
            tid = str(t.get("id") or "") if isinstance(t, dict) else ""
            if tid not in lote:
                continue
            deps = t.get("depende") or t.get("depende_de") or []
            for d in (deps if isinstance(deps, list) else [deps]):
                if str(d) in lote:
                    padre[raiz(tid)] = raiz(str(d))
    return len({raiz(x) for x in lote})


def _frase_cesion(mac):
    """PURA. « y cede N…» del botón. Con `cadenas` (lo pone `reunir_nube` desde CAPC1011Ccsc) separa
    sueltas y cadenas como el reparto; un `mac` anterior, sin ese dato, conserva la frase de antes."""
    cede = len(mac.get("cedibles") or [])
    en_cadenas = int(mac.get("en_cadenas") or 0)
    if not en_cadenas:
        return "cede %d que nadie espera" % cede
    if mac.get("cadenas") is None:
        return "cede %d (%d en cadenas que viajan enteras)" % (cede, en_cadenas)
    n = int(mac["cadenas"])
    return "cede %d: %d suelta(s) y %d cadena%s entera%s (%d tareas)" % (
        cede, max(0, cede - en_cadenas), n, "" if n == 1 else "s", "" if n == 1 else "s", en_cadenas)


def texto_nube(clases, plan, runs_vivos, lanzados=None, aplicado=True, mac=None, tope=None, por_traer=()):
    """PURA: la línea de la nube, con el porqué de lo que no coge. Sin `aplicado` (solo
    comprobar) dice lo que HARÍA, no lo que hizo. `mac`: {"tanda", "se_queda", "cedibles"} de
    la tanda viva de la Mac; `tope`: (tope, motivo) de `tope_runs_nube`.

    `por_traer` (2026-10-25, CAP1025D): agotadas cuyo trabajo la nube YA integró y `traer_nube` trae a main
    (CAP1025A). «Ya se mandaron 3 veces sin integrarse» era falso para ellas: no fallaron, se perdieron
    al volver."""
    from repartir_nube import MOTIVOS_FUERA

    clases = clases or {}
    cabeza = "%s: %d job(s) en marcha" % (NOMBRES["nube-gh"], runs_vivos)
    if tope is not None:
        cabeza += " de %d a la vez ahora (%s)" % (tope[0], tope[1])
    partes = [cabeza, "%d tarea(s) elegible(s)" % len(clases.get("elegibles") or [])]
    if mac and mac.get("tanda"):
        partes.append("la tanda de la Mac tiene %d: se queda %d para sus próximas rondas y %s"
                      % (mac["tanda"], mac.get("se_queda") or 0, _frase_cesion(mac)))
    if mac and mac.get("prestadas"):
        partes.append("%d ya prestada(s) por MetaGenesis a otro medio (no se repiten)" % len(mac["prestadas"]))
    if plan.get("reabrir"):
        partes.append("%s %d que agotaron sus envíos (%s)" % ("reabro" if aplicado else "se pueden reabrir",
                                                             len(plan["reabrir"]), ", ".join(plan["reabrir"])))
    if lanzados is not None:
        partes.append(lanzados)
    else:
        partes.append(plan.get("por_que") or "")
    agotadas = set(clases.get("agotada") or ())
    ya_hechas = len(agotadas & set(por_traer or ()))
    fuera = []
    for k, frase in MOTIVOS_FUERA:
        if k in ("estado", "en-main") or not clases.get(k):
            continue
        texto = "%d %s" % (len(clases[k]), frase)
        if k == "agotada" and ya_hechas:
            texto += (" (de ellas, %d son trabajo que la nube YA integró y que traer_nube trae a main: no se "
                      "reabren)" % ya_hechas)
        fuera.append(texto)
    linea = " · ".join(p for p in partes if p)
    return linea + (". Fuera de la nube: %s" % "; ".join(fuera) if fuera else "")


def texto_medio(m):
    """PURA: la línea de un medio que no es la Mac ni la nube de GitHub."""
    nombre = NOMBRES.get(m.get("id"), m.get("nombre") or m.get("id") or "?")
    estado = ESTADOS.get(m.get("estado"), m.get("estado") or "?")
    detalle = m.get("siguiente_paso") or m.get("detalle") or m.get("capacidad") or ""
    if m.get("id") == "claude":
        detalle = ("2 agentes solo mientras haya una sesión de Claude abierta que arranque el "
                   "orquestador en su contenedor: desde Genesis no se puede encender")
    elif m.get("id") == "oracle":
        # Oracle ya no es «descartado» (OR1007B): su estado real sale de oracle.json (§9 del
        # contrato) y aquí se enseña con su capacidad (§1) delante del paso o del detalle.
        resto = m.get("siguiente_paso") or m.get("detalle") or ""
        detalle = " · ".join(p for p in (m.get("capacidad"), resto) if p)
    return "%s: %s%s" % (nombre, estado, (" · " + detalle) if detalle else "")


# Umbral de latido fresco para el nodo de MetaGenesis (10 min = 600 s), coherente con salud_medios.LATIDO_MAX_SEG.
LATIDO_NODO_MAX_S = 10 * 60


def texto_nodo_metagenesis(nodo: dict | None, ahora: float, salud: dict | None = None) -> str:
    """PURA: texto de estado del nodo de MetaGenesis para el informe de capacidad.

    - «vivo» solo si el latido tiene menos de LATIDO_NODO_MAX_S (10 min).
    - Si no: «caído hace N min (motivo si se sabe)».
    - `salud`: resultado opcional de `salud_medios.comprobar_latido_nodo` (reiniciado, journal, motivo).
    """
    if not isinstance(nodo, dict) or not nodo.get("vivo") or not nodo.get("latido"):
        return "caído (sin latido)"
    try:
        latido = float(nodo["latido"])
    except (TypeError, ValueError):
        return "caído (latido inválido)"
    edad_s = ahora - latido
    if edad_s < LATIDO_NODO_MAX_S:
        fase = nodo.get("fase") or "?"
        g = nodo.get("guardian") or {}
        guardian = ("guardián de main %s" % ("verde" if g.get("ok") else "ROJO")) if g.get("t") else "guardián sin pasada aún"
        return "vivo (fase: %s, %s)" % (fase, guardian)
    min_caido = int(edad_s / 60)
    motivo = ""
    if isinstance(salud, dict):
        if salud.get("reiniciado"):
            motivo = " · servicio reiniciado"
        elif salud.get("journal"):
            motivo = " · journal: %d línea(s)" % len(salud["journal"])
        elif salud.get("motivo"):
            motivo = " · %s" % salud["motivo"]
    return "caído hace %d min%s" % (min_caido, motivo)


#: (2026-10-22, ALT1022C) Lo que tarda como mucho el lanzador de sesiones de Claude en la nube.
LANZAR_CLAUDE_S = 150


def texto_claude_nube(vivas, tope, credito, ahora, lanzado="", nivel=None):
    """PURA: la línea de las sesiones de Claude Code en la nube. Con `nivel` (CAP1222B) manda el nivelador y se
    dice el suyo; el crédito de sesiones es de antes de que existiera."""
    import contenedores_nube as CN

    if isinstance(nivel, dict):
        return "%s: %d de %d sesiones · Potencia de Claude: %s · hasta %d al día%s" % (
            NOMBRES["claude-nube"], vivas, tope, nivel.get("nombre", "?"), int(nivel.get("nube_dia") or 0),
            " · " + lanzado if lanzado else "")

    if not isinstance(credito, dict) or "restante_usd" not in credito:
        cred = "sin crédito declarado"
    else:
        cred = "crédito %.0f $ (vence %s)" % (CN._usd(credito.get("restante_usd")), credito.get("vence") or "sin fecha")
    linea = "%s: %d de %d sesiones · %s · hoy caben %d" % (
        NOMBRES["claude-nube"], vivas, tope, cred, CN.caben_hoy_claude(credito, ahora))
    return linea + (" · " + lanzado if lanzado else "")


def lanzar_claude_nube(estado, hay_lanzador, correr, antes, despues):
    """Lanza sesiones si el medio está listo. `correr()` ejecuta el lanzador; `antes`/`despues`
    leen cuántas sesiones hay anotadas. Devuelve (sumadas, texto). Nunca falla."""
    if not hay_lanzador:
        return 0, "el lanzador aún no está en main"
    if estado != "listo":
        return 0, ""
    n0 = antes()
    try:
        correr()
    except Exception as e:  # noqa: BLE001
        return 0, "no pude lanzar sesiones (%s)" % type(e).__name__
    sumadas = max(0, despues() - n0)
    return sumadas, ("lanzadas %d sesión(es)" % sumadas if sumadas else "el lanzador no abrió ninguna sesión")


def _sesiones_anotadas():
    import contenedores_nube as CN

    d = CN._leer_json(CN.REGISTRO_CLAUDE, {})
    return len(d.get("sesiones") or []) if isinstance(d, dict) else 0


def _correr_lanzador_claude():
    import contenedores_nube as CN

    with open(REGISTRO, "a", encoding="utf-8") as log:
        subprocess.run([sys.executable, CN.LANZADOR_CLAUDE, "lanzar", "--auto"], cwd=RAIZ, stdout=log,
                       stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=LANZAR_CLAUDE_S, check=False)


def claude_nube(aplicar, ahora):
    """Línea y sumados del medio claude-nube; con `aplicar`, lanza por el lanzador si está listo."""
    import contenedores_nube as CN

    credito = CN._leer_json(CN.CREDITO_CLAUDE)
    hay = os.path.exists(CN.LANZADOR_CLAUDE)
    nivel = CN.ajustes_nivelador()
    estado = CN.medio_claude_nube(credito, hay, ahora, nivel)[0]["estado"]
    sumadas, lanzado = 0, ""
    if aplicar:
        sumadas, lanzado = lanzar_claude_nube(estado, hay, _correr_lanzador_claude, _sesiones_anotadas,
                                              _sesiones_anotadas)
    elif not hay:
        lanzado = "el lanzador aún no está en main"
    vivas = CN.vivas_claude_nube(CN._leer_json(CN.REGISTRO_CLAUDE, {}), CN._leer_json(CN.PROGRESO, {}))
    return sumadas, texto_claude_nube(vivas, CN.tope_claude_nube(nivel), credito, ahora, lanzado, nivel)


def texto_suenos(lanzado, seguido=None, aplicado=True):
    """PURA (CLR1214A): la parte de la línea de Cloudroom que habla de los SUEÑOS (análisis): cuántos lanza o
    lanzaría, a dónde y cuántos informes recogió. "" si no hay nada que decir."""
    lanzado = lanzado if isinstance(lanzado, dict) else {}
    ids = list(lanzado.get("lanzadas") or [])
    partes = []
    if ids:
        destino = lanzado.get("destino") or {}
        donde = sorted({str(destino.get(i, "")).split(":")[0] for i in ids if destino.get(i)})
        partes.append("%s %d (%s%s)" % ("lanzados" if aplicado else "lanzaría", len(ids), ", ".join(ids[:3]),
                                        " · " + "/".join(donde) if donde else ""))
    elif lanzado.get("pendientes") and lanzado.get("motivo"):
        partes.append("%d pendiente(s): %s" % (lanzado["pendientes"], str(lanzado["motivo"])[:120]))
    acciones = list(((seguido or {}).get("acciones") or {}).values())
    informes = sum(1 for a in acciones if str(a).startswith("informe"))
    if informes:
        partes.append("%d informe(s) recogido(s)" % informes)
    if lanzado.get("creditos"):
        partes.append(str(lanzado["creditos"]))
    return ("sueños: " + "; ".join(partes)) if partes else ""


def texto_cloudroom(lanzado, seguido=None, aplicado=True, suenos=None, suenos_seguido=None):
    """PURA: la línea de Cloudroom: «Cloudroom: N lanzadas, quedan M del ciclo» o por qué no («sin
    cupo», «sin sesión», «app sin instalar»), y lo que dejaron los hilos que ya estaban abiertos.
    Sin `aplicado` (solo comprobar) dice lo que HARÍA."""
    lanzado = lanzado if isinstance(lanzado, dict) else {}
    ids, quedan = list(lanzado.get("lanzadas") or []), lanzado.get("quedan")
    del_ciclo = (", quedan %d del ciclo" % quedan) if isinstance(quedan, int) else ""
    if ids and aplicado:
        linea = "%s: %d lanzadas%s · %s" % (NOMBRES["cloudroom"], len(ids), del_ciclo, ", ".join(ids))
    elif ids:
        linea = "%s: lanzaría %d (%s)%s" % (NOMBRES["cloudroom"], len(ids), ", ".join(ids), del_ciclo)
    else:
        motivo = lanzado.get("motivo") or "nada que lanzar"
        # (CAP1025C) El motivo del ritmo ya dice «quedan N para D días»: no se repite «quedan N del ciclo».
        linea = "%s: %s%s" % (NOMBRES["cloudroom"], motivo,
                              "" if motivo.startswith("sin cupo:") or "quedan " in motivo else del_ciclo)
    errores = list(lanzado.get("errores") or [])
    if errores:
        linea += " · no se abrió: %s" % "; ".join(errores[:2])
    acciones = list(((seguido or {}).get("acciones") or {}).values())
    partes = ["%d %s" % (acciones.count(a), nombre) for a, nombre in
              (("traer", "traída(s)"), ("parche", "por diff-patch"), ("devolver", "devuelta(s)"), ("esperar", "trabajando"))
              if acciones.count(a)]
    if partes:
        linea += " · hilos: %s" % ", ".join(partes)
    avisos = list((seguido or {}).get("errores") or [])
    extra = texto_suenos(suenos, suenos_seguido, aplicado)
    if extra:
        linea += " · " + extra
    return linea + (" · aviso: %s" % avisos[0] if avisos else "")


def cloudroom(aplicar, elegibles, ahora, cr=None, sondear=None):
    """Cloudroom en esta pasada (CRM1024I). Con `aplicar`, primero sigue los hilos abiertos y luego
    lanza por prioridad las `elegibles` (las que la Mac cede a la nube) que caben en el ritmo del día;
    sin él, solo dice lo que haría. Devuelve (sumadas, línea, ids lanzadas). Nunca falla."""
    try:
        con_suenos = cr is None and sondear is None  # (CLR1214A) solo con Cloudroom de verdad
        if cr is None:
            import cloudroom_lanzar as cr
        CS, pend_suenos = None, []
        if con_suenos:
            try:
                import cloudroom_suenos as CS

                pend_suenos = CS.pendientes(CS.traer_nube._colas_por_id(), CS.traer_nube._progreso(), CS.leer_registro())
            except Exception:  # noqa: BLE001 — los sueños nunca frenan el trabajo de código
                CS, pend_suenos = None, []
        uso, decision = None, {"abrir": False, "motivo": "sin trabajo que darle"}
        if sondear is None:
            # (DIR1129F, 29-11) «No se debe abrir lo que no se usa»: la app solo se abre si hay hilos que
            # seguir o tareas que darle que caben; una pasada de rutina no la despierta, y al acabar se
            # cierra si la abrió la dirección y ya no hace falta.
            import medio_cloudroom as uso

            decision = uso.decidir_uso(aplicar, list(elegibles or []) + list(pend_suenos), ahora, cr,
                                       abiertos_extra=len(CS.abiertos()) if CS else 0)
            medio = uso.sondear(hay_trabajo=decision["abrir"], **({"leer_extra": True} if con_suenos else {}))
        else:
            medio = sondear()
        seguido, suenos_seguido, suenos_lanzado, recogido = None, None, None, ""
        if aplicar:
            # También en reposo: sin hilos abiertos solo devuelve las tareas huérfanas (cuentas locales).
            try:
                seguido = cr.seguir(aplicar=True, ahora=ahora)
            except Exception as e:  # noqa: BLE001 — seguir no frena el lanzamiento
                seguido = {"acciones": {}, "errores": ["no pude seguir los hilos (%s)" % type(e).__name__]}
            if CS and not (isinstance(medio, dict) and medio.get("reposo")):
                try:
                    suenos_seguido = CS.seguir_suenos(aplicar=True, ahora=ahora)
                except Exception as e:  # noqa: BLE001
                    suenos_seguido = {"acciones": {}, "errores": ["no pude seguir los sueños (%s)" % type(e).__name__]}
                try:
                    # (SUP1219J) Las copias de los hilos ya entregados llenaban el disco del A1 (49 · 9,9 GB el 19-12).
                    import cloudroom_archivar

                    recogido = cloudroom_archivar.texto(cloudroom_archivar.pasada(ahora=ahora))
                except Exception:  # noqa: BLE001 — recoger copias nunca frena el reparto
                    recogido = ""
        if isinstance(medio, dict) and medio.get("reposo"):
            return 0, texto_cloudroom({"lanzadas": [], "motivo": "en reposo, app cerrada (%s)" % decision["motivo"]},
                                      seguido, aplicado=aplicar), []
        lanzado = cr.lanzar(list(elegibles or []), seco=not aplicar, priorizar=True, medio=medio, ahora=ahora)
        if CS and pend_suenos:
            try:
                suenos_lanzado = CS.lanzar_suenos(seco=not aplicar, ahora=ahora, medio=medio)
            except Exception as e:  # noqa: BLE001
                suenos_lanzado = {"lanzadas": [], "pendientes": len(pend_suenos),
                                  "motivo": "no pude lanzar los sueños (%s)" % type(e).__name__}
        if uso is not None and aplicar:
            lanzo_algo = dict(lanzado, lanzadas=list(lanzado.get("lanzadas") or []) + list((suenos_lanzado or {}).get("lanzadas") or []))
            if not lanzado.get("lanzadas") and suenos_lanzado and suenos_lanzado.get("lanzadas"):
                lanzo_algo["motivo"] = ""
            uso.tras_la_pasada(lanzo_algo, cr, ahora, abiertos_extra=len(CS.abiertos()) if CS else 0)
    except Exception as e:  # noqa: BLE001
        return 0, "%s: no pude mirarlo (%s)" % (NOMBRES["cloudroom"], type(e).__name__), []
    ids = [str(i) for i in lanzado.get("lanzadas") or []] if aplicar else []
    ids_suenos = [str(i) for i in (suenos_lanzado or {}).get("lanzadas") or []] if aplicar else []
    return (len(ids) + len(ids_suenos),
            texto_cloudroom(lanzado, seguido, aplicado=aplicar, suenos=suenos_lanzado, suenos_seguido=suenos_seguido)
            + (" · " + recogido if recogido else ""),
            ids + ids_suenos)


#: Claves de `salud-proveedores.json` que no son proveedores.
NO_PROVEEDORES = ("claves", "ultimo_revisor_ok")


def texto_modelos(salud, ahora_txt, esperando=0):
    """PURA: la línea de los MODELOS. (2026-10-05, 13:35) Con la nube recién lanzada, los tres
    agentes de la Mac estaban «sin pasarela libre»: más huecos no suman nada si los modelos
    no contestan, y el botón tiene que decirlo en vez de contar solo sitios.
    `ahora_txt`: «AAAA-MM-DD HH:MM:SS» (se compara como texto, igual que lo escribe el
    orquestador)."""
    con_cupo, sin_cupo, caidos = [], [], []
    for nombre, v in sorted((salud or {}).items()):
        if nombre in NO_PROVEEDORES or not isinstance(v, dict):
            continue
        hasta = str(v.get("sin_cupo_hasta") or "")
        if str(v.get("estado") or "") in ("caido", "caído"):
            caidos.append(nombre)
        elif hasta and hasta > ahora_txt:
            sin_cupo.append("%s hasta las %s" % (nombre, hasta[11:16]))
        else:
            con_cupo.append(nombre)
    # (2026-10-25, CAP1025D) «8 con cupo» se leía como «8 que escriben»: se separan los que solo revisan
    # o están retirados (`NO_ESCRITORES`, `RETIRADOS`, `SOLO_REVISAN`).
    escriben = [n for n in con_cupo if n not in NO_ESCRITORES and n not in RETIRADOS and n not in SOLO_REVISAN]
    no_escriben = [n for n in con_cupo if n not in escriben]
    detalle = ""
    if con_cupo:
        detalle = " (escriben: %s%s)" % (", ".join(escriben) or "ninguno",
                                         ("; solo revisan o retirados: %s" % ", ".join(no_escriben)) if no_escriben else "")
    partes = ["Modelos: %d proveedor(es) con cupo%s" % (len(con_cupo), detalle)]
    if sin_cupo:
        partes.append("%d sin cupo (%s)" % (len(sin_cupo), ", ".join(sin_cupo)))
    if caidos:
        partes.append("%d caído(s) (%s)" % (len(caidos), ", ".join(caidos)))
    if esperando:
        partes.append("%d agente(s) de la Mac esperando pasarela: ahora el límite son los modelos, no los huecos" % esperando)
    return " · ".join(partes)


def esperando_pasarela(latidos, ahora, frescura_s=180):
    """PURA: cuántas tareas de la Mac esperan modelo. `latidos`: [(mtime, datos)] de los
    `latidos-cola-auto-*.json`; solo cuentan los frescos."""
    n = 0
    for mtime, d in latidos or []:
        if ahora - float(mtime or 0) > frescura_s or not isinstance(d, dict):
            continue
        for v in (d.get("tareas") or {}).values():
            if isinstance(v, dict) and str(v.get("fase") or "").lower().startswith("esperando"):
                n += 1
    return n


#: Proveedores de pago (por token, con la tarjeta de Alex): no se sondean como escritores.
DE_PAGO = ("xai", "deepseek", "anthropic", "openai")
#: (2026-10-10, CAP1010) Fuera de la escritura con su motivo MEDIDO hoy: el botón lo dice para
#: que nadie vuelva a meterlos a ciegas. Ni se sondean.
RETIRADOS = {
    "apinex": "sus 10M tokens gratis ya se gastaron (402) y lo demás pide suscripción",
    "tokenrouter": "sin modelo gratis: glm-5.3-free sin canal (503) y su único :free pide crédito (403)",
    "github-models": "GitHub Models se retiró el 2026-07-30: su API contesta «200 OK» a todo",
}
#: Revisores que NO escriben, con su porqué (prueba real con opencode, 2026-10-10).
SOLO_REVISAN = {
    "groq": "opencode no cabe en su tramo gratis (7.000 tokens por minuto) y gpt-oss-120b rechaza su historial",
}
#: Proveedores de opencode que no escriben código del enjambre: revisores (groq, aihubmix,
#: tokenrouter), solo Markdown (llm7) y la neurona local de 0,5B. FreeLLMAPI sí cuenta: el
#: 2026-10-06 fue el único escritor vivo (RSC1006Ks), aunque a veces su «auto» devuelve las
#: llamadas a herramientas como texto y la tarea sale «sin cambios».
#: Hugging Face responde a una sonda corta, pero con el crédito mensual agotado opencode recibe
#: 402 en las peticiones de verdad (medido el 2026-10-06): no cuenta como escritor.
NO_ESCRITORES = ("groq", "aihubmix", "tokenrouter", "llm7", "neurona", "huggingface")
#: Nombre del proveedor en la salud compartida cuando difiere del prefijo de opencode.
SALUD_DE = {"nvidia": "nim"}


#: Modelos que se prueban por proveedor como mucho: si el primero está retirado o es de pago,
#: no dice nada del proveedor (2026-10-06: el primero de nvidia, openrouter y apinex lo estaba).
MODELOS_POR_PROVEEDOR = 4


def representantes(cfg_opencode, maximo=MODELOS_POR_PROVEEDOR):
    """PURA: {proveedor: [«prov/modelo», …]} para sondear, sin los de pago ni los que no escriben."""
    salida = {}
    for prov, bloque in sorted(((cfg_opencode or {}).get("provider") or {}).items()):
        if prov in DE_PAGO or prov in NO_ESCRITORES or prov in RETIRADOS or not isinstance(bloque, dict):
            continue
        modelos = list((bloque.get("models") or {}).keys())[:maximo]
        if modelos:
            salida[prov] = ["%s/%s" % (prov, m) for m in modelos]
    return salida


#: Fallos que son del MODELO aunque no lo retiren: en NIM cada modelo es una función aparte y
#: uno saturado no dice nada de los demás (2026-10-10: kimi-k3 tardaba 45 s y el botón daba a
#: NIM entero por «no contesta en 25 s» con nemotron contestando en 0,7 s).
FALLOS_DEL_MODELO = ("no contesta", "error del proveedor")


def veredicto_proveedor(modelos, sondear):
    """PURA salvo `sondear(modelo) → (apto, motivo, horas, muerto)`: prueba en orden hasta que
    uno responde (puede) o falla por algo del PROVEEDOR (cupo del día, sin crédito, saturado);
    un modelo retirado o de pago, o uno lento o con error propio (`FALLOS_DEL_MODELO`), no decide
    por el proveedor y se pasa al siguiente. → (modelo, apto, motivo, horas, muerto)."""
    ultimo, primero_lento = None, None
    for m in modelos:
        apto, motivo, horas, muerto = sondear(m)
        ultimo = (m, apto, motivo, horas, muerto)
        if apto:
            return ultimo
        if muerto:
            continue
        if str(motivo or "").startswith(FALLOS_DEL_MODELO):
            primero_lento = primero_lento or ultimo
            continue
        return ultimo
    return primero_lento or ultimo


def texto_escritores(resultados, ahora=None):
    """PURA: (línea, alguno_puede). `resultados`: [(modelo, apto, motivo, horas)]. (2026-10-06)
    Alex: «llevan mucho tiempo sin funcionar ningún agente y Buscar más capacidad no lo
    arregla». Más huecos no sirven si ningún modelo gratuito tiene cupo: el botón lo dice, con
    cuándo vuelve cada uno, en vez de contar solo sitios."""
    ahora = time.time() if ahora is None else ahora
    pueden = sorted({m.split("/", 1)[0] for m, apto, _, _ in resultados if apto})
    no = []
    for m, apto, motivo, horas in resultados:
        if apto:
            continue
        vuelta = ahora + horas * 3600
        dia = "" if time.strftime("%Y%m%d", time.localtime(vuelta)) == time.strftime("%Y%m%d", time.localtime(ahora)) else "mañana "
        cuando = (" · vuelve %shacia las %s" % (dia, time.strftime("%H:%M", time.localtime(vuelta)))
                  if horas and horas >= 1 else "")
        no.append("%s: %s%s" % (m.split("/", 1)[0], motivo, cuando))
    if not resultados:
        return "Escritores: no pude sondearlos", True
    linea = "Escritores que pueden escribir ahora: %s" % (", ".join(pueden) if pueden else "NINGUNO")
    if no:
        linea += " · sin poder: " + "; ".join(no)
    return linea, bool(pueden)


def texto_fuera_de_escritura():
    """PURA: quién NO escribe y por qué (medido), para que nadie los vuelva a meter a ciegas."""
    partes = ["%s (solo revisa: %s)" % (p, m) for p, m in sorted(SOLO_REVISAN.items())]
    partes += ["%s (%s)" % (p, m) for p, m in sorted(RETIRADOS.items())]
    return "Fuera de la escritura: " + "; ".join(partes)


def texto_ultimo_despliegue(estado, ahora, vigencia_s=3600):
    """PURA: el último despliegue de la nube si NO salió entero y es reciente. (2026-10-10) El
    botón contaba como «en marcha» dos jobs que nunca existieron: el reparto en segundo plano
    había dicho «0 tareas» y nadie lo leía."""
    d = (estado or {}).get("ultimo_despliegue") or {}
    if not isinstance(d, dict) or ahora - float(d.get("t") or 0) > vigencia_s:
        return ""
    pedidos, lanzados = int(d.get("pedidos") or 0), int(d.get("lanzados") or 0)
    if lanzados >= pedidos or not d.get("fallo"):
        return ""
    return "Último despliegue a la nube: salieron %d de %d job(s) · %s" % (lanzados, pedidos, d.get("fallo"))


def texto_sin_trabajo(progreso):
    """PURA: por qué no hay nada listo, con nombres. (2026-10-08) Alex: «aún hay tareas listas para
    trabajar pero al seleccionar Buscar más capacidad dice que no cabe más ahora mismo»."""
    grupos = {"pendiente_aprobacion": [], "bloqueada": [], "bloqueante": []}
    for tid, v in sorted((progreso or {}).items()):
        e = (v or {}).get("estado") if isinstance(v, dict) else None
        if e in grupos:
            grupos[e].append(tid)
    partes = []
    if grupos["pendiente_aprobacion"]:
        ids = grupos["pendiente_aprobacion"]
        partes.append("%d esperan visto bueno de la dirección (%s)" % (len(ids), ", ".join(ids[:6])))
    bloq = grupos["bloqueada"] + grupos["bloqueante"]
    if bloq:
        partes.append("%d bloqueadas (%s): «Bloqueadas» → Recomprobar o Borrar" % (len(bloq), ", ".join(bloq[:6])))
    return "Sin trabajo listo: " + (" · ".join(partes) if partes else "las colas están vacías o esperan a otra tarea")


def causas_sin_suma(estado_mac, plan, linea_cloudroom=""):
    """PURA (2026-10-25, CAP1025D): por qué no se sumó ningún agente, medio por medio y en pocas palabras, para
    la cabecera. Antes decía «no cabe más ahora mismo» a secas, y lo que de verdad frenaba (la memoria de la
    Mac, los escritores de la nube, el cupo de Cloudroom) quedaba enterrado en líneas de 400 caracteres."""
    estado_mac = estado_mac or {}
    causas = []
    ocupados = len(estado_mac.get("ocupados") or [])
    tope = estado_mac.get("tope")
    listas = len(estado_mac.get("listas") or [])
    if tope is not None and ocupados >= int(tope):
        motivo = str(estado_mac.get("motivo_tope") or "")
        por = " por memoria" if ("swap" in motivo or "RAM" in motivo or "memoria" in motivo) else ""
        causas.append("la Mac está en su tope (%d de %d%s)" % (ocupados, int(tope), por))
    elif not listas:
        causas.append("la Mac no tiene tareas listas")
    elif tope is not None:
        causas.append("la Mac tiene %d hueco(s) y %d lista(s) y no las cogió (mira la línea de la Mac)"
                      % (int(tope) - ocupados, listas))
    por_que = str((plan or {}).get("por_que") or "").strip()
    if por_que and not (plan or {}).get("lanzar"):
        causas.append("nube: " + por_que)
    cr = str(linea_cloudroom or "").split(":", 1)
    if len(cr) == 2 and ("sin cupo" in cr[1] or "sin sesión" in cr[1] or "sin instalar" in cr[1]):
        causas.append("Cloudroom: " + cr[1].strip().split(" · ")[0])
    return causas


def resumen(lineas, sumados, sin_escritores=False, sin_trabajo=False, causas=(), posibles=0):
    """PURA: el texto entero que enseña el medidor (una línea por medio). `causas` (CAP1025D): lo que frenó
    cada medio cuando no se sumó nada, en la cabecera. `posibles`: al solo comprobar (sin `--aplicar`), los
    agentes que SÍ cabrían; antes decía «no cabe más» aunque el plan fuera lanzar 2 jobs."""
    if posibles and not sumados:
        cabeza = ("Comprobé todos los medios sin lanzar nada · cabrían %d agente(s) más%s" % (
            posibles, (" · frena: " + " · ".join(causas)) if causas else ""))
        return "\n".join([cabeza] + ["· " + l for l in lineas if l])
    if sin_trabajo and not sumados:
        cabeza = ("Busqué en todos los medios · no hay más trabajo listo para repartir "
                  "(mira la línea «Sin trabajo listo»)")
        return "\n".join([cabeza] + ["· " + l for l in lineas if l])
    if sin_escritores:
        cabeza = ("Busqué en todos los medios · el límite NO son los huecos: ningún modelo gratuito "
                  "tiene cupo ahora mismo; los agentes esperan y retoman solos cuando vuelva alguno")
    else:
        cabeza = ("Busqué en todos los medios · %d agente(s) más en camino" % sumados if sumados
                  else "Busqué en todos los medios · no cabe más ahora mismo" + (
                      ": " + " · ".join(causas) if causas else ""))
    return "\n".join([cabeza] + ["· " + l for l in lineas if l])


# ── DIR1201L · el trabajo listo también es un medio ─────────────────────────────
# Dirección, 01-12: «no puede ser que haya solo 2 agentes si hay tantos medios, modelos y
# proveedores». El límite real no eran los medios: era el TRABAJO LISTO. Cuando las tareas
# listas no llenan los huecos de todos los medios, la capacidad se crea en paralelo.

ESTADOS_MUERTOS_TRABAJO = {"sin_cambios", "rechazada"}
ESTADOS_CERRADOS_TRABAJO = {
    "commit", "hecho", "integrada", "no_aplica", "descartada", "duplicada",
    "sin_cambios", "rechazada", "sustituida",
}
ENCARGOS_POR_PASADA_MAX = 8
ARCHIVOS_MAX_ENCARGO = 3


def _entero(valor, defecto=0):
    """PURA: entero tolerante (None, vacío o basura → defecto), nunca lanza."""
    try:
        return int(valor)
    except (TypeError, ValueError):
        return int(defecto)


def huecos_por_medio(medios):
    """PURA: suma los huecos libres de TODOS los medios y los devuelve por medio.
    Cada medio declara `libres`/`huecos`/`huecos_libres`, o `tope` con `ocupados`/`vivos`/`runs`.
    Acepta una lista de dicts o un dict {nombre: datos}. → (total, {id: huecos})."""
    if isinstance(medios, dict):
        entradas = []
        for clave, valor in medios.items():
            if isinstance(valor, dict):
                entradas.append(dict(valor, id=str(valor.get("id") or clave)))
            else:
                entradas.append({"id": str(clave)})
    else:
        entradas = [m for m in (medios or []) if isinstance(m, dict)]
    por_medio, total = {}, 0
    for m in entradas:
        nombre = str(m.get("id") or m.get("nombre") or "medio")
        libre = None
        for clave in ("libres", "huecos", "huecos_libres"):
            if m.get(clave) is not None:
                libre = _entero(m.get(clave))
                break
        if libre is None and m.get("tope") is not None:
            ocupados = m.get("ocupados")
            if ocupados is None:
                ocupados = m.get("vivos") if m.get("vivos") is not None else m.get("runs")
            libre = _entero(m.get("tope")) - _entero(ocupados)
        libre = max(0, libre or 0)
        por_medio[nombre] = por_medio.get(nombre, 0) + libre
        total += libre
    return total, por_medio


def listas_de_trabajo(estado_mac=None, nube=None):
    """PURA: el trabajo listo de verdad, sin contar dos veces la misma tarea. Une las listas de
    la Mac con las elegibles de la nube (la nube las saca de las mismas colas)."""
    ids = {str(t) for t in ((estado_mac or {}).get("listas") or [])}
    ids |= {str(t) for t in (((nube or {}).get("clases") or {}).get("elegibles") or [])}
    return len(ids)


def _estado_trabajo(progreso, tid):
    e = (progreso or {}).get(tid)
    return str(e.get("estado") or e.get("paso") or "") if isinstance(e, dict) else ""


def _depende_de(tarea):
    d = (tarea or {}).get("depende")
    if isinstance(d, str):
        return [d] if d.strip() else []
    if isinstance(d, (list, tuple)):
        return [str(x) for x in d if str(x).strip()]
    return []


def _sucesora_viva(sucesora, tareas, progreso):
    """PURA: la sucesora existe y no está cerrada ni muerta."""
    if not sucesora:
        return False
    if sucesora in (tareas or {}) or sucesora in (progreso or {}):
        return _estado_trabajo(progreso, sucesora) not in ESTADOS_CERRADOS_TRABAJO
    return False


#: Cerradas porque el trabajo LLEGÓ (o no hacía falta): su madre no se reabre.
ESTADOS_HECHOS_TRABAJO = {"commit", "hecho", "integrada", "no_aplica", "duplicada"}


def _linaje(tid, declarada, ordenados, conocidos):
    """PURA: las sucesoras de `tid`: la declarada en `por` y toda su descendencia por nombre (el id
    de una sucesora empieza por el de su madre: X → X-d1, X-d1b, Xb…). `ordenados` es la lista
    ordenada de ids conocidos: la descendencia es un tramo contiguo, sin recorrerlos todos."""
    import bisect

    salida = []
    i = bisect.bisect_right(ordenados, tid)
    while i < len(ordenados) and ordenados[i].startswith(tid):
        salida.append(ordenados[i])
        i += 1
    if declarada and declarada != tid and declarada in conocidos and declarada not in salida:
        salida.append(declarada)
    return salida


def cadenas_atascadas(tareas, progreso):
    """PURA: cadenas que ya no avanzarán solas y a las que alguien espera. Una dependencia acabada en
    `sin_cambios`/`rechazada` con dependientes abiertos, o una `sustituida` con dependientes abiertos
    cuya descendencia entera murió sin llegar a main. → [{"id", "motivo", "dependientes": [..]}]."""
    tareas = {str(k): v for k, v in (tareas or {}).items() if isinstance(v, dict)}
    progreso = progreso if isinstance(progreso, dict) else {}
    abiertas = [
        tid for tid in tareas
        if _estado_trabajo(progreso, tid) not in ESTADOS_CERRADOS_TRABAJO
    ]
    conocidos = set(tareas) | {str(k) for k in progreso}
    ordenados = sorted(conocidos)
    salida = []
    for tid in sorted(tareas):
        estado = _estado_trabajo(progreso, tid)
        if estado not in ESTADOS_MUERTOS_TRABAJO and estado != "sustituida":
            continue
        dependientes = [
            otro for otro in abiertas
            if otro != tid and tid in _depende_de(tareas.get(otro))
        ]
        if estado == "sustituida":
            # (2026-12-05, DIR1205F) Solo se miraba `por`, y casi ninguna sustituida lo trae (59 de 1 747):
            # todas salían «sin sucesora viva» y, en cuanto había un hueco, se reabrían TODAS a la vez
            # — la madre y cada una de sus partes. El 05-12 había 286 tareas resucitadas así (algunas de
            # octubre) y MAL1201A corría en cinco copias que empezaban de cero: 33 arranques, 0 cambios.
            declarada = str(((progreso.get(tid) or {}).get("por")) or "")
            estados = [_estado_trabajo(progreso, s) for s in _linaje(tid, declarada, ordenados, conocidos)]
            if any(e not in ESTADOS_CERRADOS_TRABAJO for e in estados):
                continue  # una sucesora (o la sucesora de su sucesora) sigue viva
            if any(e in ESTADOS_HECHOS_TRABAJO for e in estados):
                continue  # el trabajo llegó a main por una sucesora: reabrir la madre lo repetiría
            if not dependientes:
                continue  # nadie la espera: reabrirla solo añade trabajo viejo a la tanda
            motivo = "sustituida sin sucesora viva y bloquea a %s" % ", ".join(dependientes[:3])
        else:
            if not dependientes:
                continue
            motivo = "acabó en %s y bloquea a %s" % (estado, ", ".join(dependientes[:3]))
        salida.append({"id": tid, "motivo": motivo, "dependientes": dependientes})
    return salida


def plan_trabajo(listas, huecos, cadenas=(), maximo=ENCARGOS_POR_PASADA_MAX):
    """PURA: si hay más huecos que trabajo listo, pide encargos nuevos (hasta `maximo`) y dice
    qué cadenas reabrir. `crear` = huecos - listas: ni uno de más ni por debajo del umbral."""
    listas = max(0, _entero(listas))
    huecos = max(0, _entero(huecos))
    falta = max(0, huecos - listas)
    # Las cadenas solo se reabren cuando de verdad faltan tareas: si ya hay trabajo de sobra,
    # reabrir añadiría más sin desatascar nada que frene la tanda.
    crear = min(falta, max(0, _entero(maximo, ENCARGOS_POR_PASADA_MAX)))
    # (DIR1205F) Y nunca más cadenas que huecos faltan (ni que el tope por pasada): antes, con un solo
    # hueco libre, se reabrían todas las atascadas de golpe.
    reabrir = ([str(c.get("id")) for c in (cadenas or [])
                if isinstance(c, dict) and c.get("id")][:min(falta, ENCARGOS_POR_PASADA_MAX)] if falta else [])
    if not falta:
        motivo = "hay trabajo listo para los huecos (%d listas, %d huecos)" % (listas, huecos)
    else:
        motivo = "faltan %d encargo(s): %d huecos y solo %d listas" % (crear, huecos, listas)
    return {"huecos": huecos, "listas": listas, "crear": crear,
            "reabrir": reabrir, "motivo": motivo}


def _archivos_existentes(existentes):
    """PURA: rutas ya usadas, a partir de nombres sueltos o de tareas con `archivos`."""
    archivos = set()
    for e in existentes or ():
        if isinstance(e, dict):
            for a in e.get("archivos") or ():
                if isinstance(a, str) and a.strip():
                    archivos.add(a.strip())
        elif isinstance(e, str) and e.strip():
            archivos.add(e.strip())
    return archivos


def _titulos_existentes(titulos):
    return {str(t).strip().casefold() for t in (titulos or ()) if str(t).strip()}


def _archivos_seguros(valor):
    """PURA: rutas relativas, sin saltos de carpeta, sin repetir y como mucho 3."""
    if isinstance(valor, str):
        valor = [valor]
    if not isinstance(valor, (list, tuple)):
        return []
    salida = []
    for a in valor:
        if not isinstance(a, str):
            continue
        a = a.strip()
        if not a or a.startswith("/") or a.startswith("~") or ".." in a:
            continue
        if a not in salida:
            salida.append(a)
    return salida[:ARCHIVOS_MAX_ENCARGO]


def _json_de_texto(texto):
    """PURA: saca el primer JSON útil (lista o dict) del texto del planificador, aunque venga
    dentro de un bloque de código o con prosa alrededor. None si no hay."""
    if isinstance(texto, (list, dict)):
        return texto
    if not isinstance(texto, str):
        return None
    texto = texto.strip()
    intentos = [texto]
    for m in re.finditer(r"```(?:json)?\s*(.+?)```", texto, re.S):
        intentos.append(m.group(1).strip())
    for inicio, cierre in (("[", "]"), ("{", "}")):
        a, b = texto.find(inicio), texto.rfind(cierre)
        if a != -1 and b > a:
            intentos.append(texto[a:b + 1])
    for intento in intentos:
        try:
            return json.loads(intento)
        except (ValueError, TypeError):
            continue
    return None


def _tareas_del_json(datos):
    if isinstance(datos, list):
        return [t for t in datos if isinstance(t, dict)]
    if isinstance(datos, dict):
        for clave in ("tareas", "encargos", "tasks"):
            if isinstance(datos.get(clave), list):
                return [t for t in datos[clave] if isinstance(t, dict)]
        if datos.get("titulo") or datos.get("prompt"):
            return [datos]
    return []


def _id_libre(prefijo, fecha, usados):
    """PURA: un id único con la forma que exige el enjambre («CAP1202», «CAP1202a»…)."""
    letras = re.sub(r"[^A-Z]", "", str(prefijo or "CAP").upper())[:4] or "CAP"
    digitos = re.sub(r"[^0-9]", "", str(fecha or ""))[-4:] or time.strftime("%m%d")
    base = letras if len(letras) >= 2 else "CAP"
    base += digitos
    candidato, i = base, 0
    while candidato in usados:
        i += 1
        sufijo = chr(ord("a") + (i - 1)) if i <= 26 else str(i)
        candidato = base + sufijo
    return candidato


def parsear_encargos(texto, existentes=(), titulos=(), ids=(),
                     maximo=ENCARGOS_POR_PASADA_MAX, prefijo="CAP", fecha=""):
    """PURA: normaliza los encargos del planificador. Solo valen los INDEPENDIENTES (sin
    `depende`), con archivos seguros y distintos de los ya usados, id y título únicos, ≤ 3
    archivos y hasta `maximo` tareas. Rellena id/ola/prompt/archivos de forma segura."""
    archivos_usados = set(_archivos_existentes(existentes))
    titulos_usados = _titulos_existentes(titulos)
    ids_usados = {str(i).strip() for i in (ids or ()) if str(i).strip()}
    salida = []
    limite = max(1, _entero(maximo, ENCARGOS_POR_PASADA_MAX))
    for t in _tareas_del_json(_json_de_texto(texto)):
        if _depende_de(t):
            continue
        titulo = str(t.get("titulo") or t.get("title") or "").strip()
        clave_titulo = titulo.casefold()
        if not titulo or clave_titulo in titulos_usados:
            continue
        archivos = _archivos_seguros(t.get("archivos") or t.get("files"))
        if not archivos or any(a in archivos_usados for a in archivos):
            continue
        tid = str(t.get("id") or "").strip()
        if not re.fullmatch(r"[A-Z]{2,4}\d{4}[A-Z0-9-]*", tid) or tid in ids_usados:
            tid = _id_libre(prefijo, fecha, ids_usados)
        prompt = str(t.get("prompt") or "").strip()
        if not prompt:
            prompt = ("Encargo independiente: %s. Escribe un módulo puro nuevo (máximo 3 "
                      "archivos, ≤ 120 líneas), con pruebas puras y sin red ni credenciales." % titulo)
        salida.append({
            "id": tid,
            "ola": str(t.get("ola") or ("capacidad-%s" % (fecha or "0000"))),
            "titulo": titulo[:160],
            "archivos": archivos,
            "depende": [],
            "prompt": prompt[:6000],
            "origen": "capacidad",
            "importancia": "capacidad",
        })
        ids_usados.add(tid)
        titulos_usados.add(clave_titulo)
        archivos_usados.update(archivos)
        if len(salida) >= limite:
            break
    return salida


def prompt_encargos(fuentes, n, existentes=(), ola="", tope_caracteres=9000):
    """PURA: el prompt para que el planificador (Antigravity en modo plan) proponga `n` encargos
    nuevos e independientes a partir de los planes y las peticiones abiertas."""
    n = max(1, _entero(n))
    archivos = sorted(_archivos_existentes(existentes))
    bloques, gastado = [], 0
    for fuente in fuentes or ():
        if isinstance(fuente, (list, tuple)) and len(fuente) == 2:
            nombre, texto = fuente
        else:
            nombre, texto = "fuente", fuente
        texto = str(texto or "").strip()
        if not texto:
            continue
        hueco = int(tope_caracteres) - gastado
        if hueco <= 200:
            break
        recorte = texto[:min(3000, hueco)]
        bloques.append("### %s\n%s" % (nombre, recorte))
        gastado += len(recorte)
    lista_archivos = "\n".join("- " + a for a in archivos[:60]) or "(ninguno)"
    return (
        "Eres la dirección de capacidad de StarSeed OS. Planifica TRABAJO para el enjambre.\n"
        "Propón exactamente %d encargos NUEVOS e INDEPENDIENTES (ninguno depende de otro).\n"
        "Cada uno: id (2-4 letras y 4 dígitos), ola %r, titulo corto, archivos (1-3 rutas "
        "relativas NUEVAS y distintas), depende [] y prompt en español.\n"
        "Un módulo puro y pequeño por encargo; pruebas puras; sin red, sin credenciales, sin git.\n"
        "No repitas estos archivos ya usados:\n%s\n"
        "Devuelve SOLO un array JSON con las tareas, sin prosa alrededor.\n\n%s"
    ) % (n, str(ola or "capacidad"), lista_archivos, "\n\n".join(bloques))


def texto_trabajo(plan, creados=None, reabiertos=None, aplicado=True):
    """PURA: la línea del paso `trabajo` para el medidor. Con `aplicado` dice lo que hizo
    («creé N encargos porque había H huecos y L listas»); sin él, lo que haría."""
    plan = plan if isinstance(plan, dict) else {}
    huecos, listas = _entero(plan.get("huecos")), _entero(plan.get("listas"))
    creados = _entero(creados if creados is not None else plan.get("crear"))
    nombre = "encargo" if creados == 1 else "encargos"
    if creados > 0:
        linea = "%s %d %s porque había %d huecos y %d listas" % (
            "creé" if aplicado else "crearía", creados, nombre, huecos, listas)
    else:
        linea = "%s encargos: %d huecos y %d listas" % (
            "no creé" if aplicado else "no crearía", huecos, listas)
    reabiertos = [str(x) for x in (reabiertos or ())]
    pendientes = [str(x) for x in (plan.get("reabrir") or ())]
    if reabiertos:
        linea += " · reabrí %d cadena(s) atascada(s): %s" % (
            len(reabiertos), ", ".join(reabiertos[:6]))
    elif not aplicado and pendientes:
        linea += " · reabriría %d cadena(s): %s" % (len(pendientes), ", ".join(pendientes[:6]))
    return "Trabajo: " + linea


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


def _pid_vivo(pid) -> bool:
    """¿Sigue vivo el proceso `pid`? (CAP1217A)"""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def _pid_del_candado():
    try:
        with open(CANDADO, encoding="utf-8") as f:
            return int(f.read().strip() or "0")
    except (OSError, ValueError):
        return None


def _tomar_candado() -> bool:
    """Intenta tomar el candado para ejecución exclusiva. Devuelve True si lo consiguió.
    (CAP1217A) Un candado de un proceso muerto (o ilegible) se retoma: el del 21-11 bloqueó el botón semanas."""
    for _ in range(2):
        try:
            os.makedirs(os.path.dirname(CANDADO), exist_ok=True)
            fd = os.open(CANDADO, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            with os.fdopen(fd, "w") as f:
                f.write(str(os.getpid()))
            return True
        except FileExistsError:
            if _pid_vivo(_pid_del_candado()):
                return False
            try:
                os.remove(CANDADO)  # huérfano: se quita y se vuelve a intentar una vez
            except OSError:
                return False
        except OSError:
            return False
    return False


def _liberar_candado() -> None:
    """Libera el candado, solo si es de este proceso."""
    if _pid_del_candado() not in (None, os.getpid()):
        return
    try:
        os.remove(CANDADO)
    except OSError:
        pass


def busqueda_viva(estado: dict, ahora: float) -> bool:
    """(CAP1217A) ¿Hay de verdad otra búsqueda corriendo? En curso, reciente y con su proceso vivo. Una búsqueda que
    murió a medias dejaba `en_curso` y el botón no hacía nada durante 15 min."""
    if not (estado or {}).get("en_curso"):
        return False
    if ahora - _epoca(estado.get("visto")) > RESULTADO_VIGENTE_S:
        return False
    return _pid_vivo(estado.get("pid"))


def _guardar_estado_parcial(estado_prev: dict, lineas: list, sumados: int, hechas: list, error: str | None = None, en_curso: bool = True) -> None:
    """Guarda el estado parcial para que el medidor pueda leerlo aunque falle."""
    datos = {
        "visto": time.strftime("%Y-%m-%d %H:%M:%S"),
        "origen": "boton",
        "sumados": sumados,
        "hechas": hechas,
        "lineas": lineas,
        "resumen": "\n".join(["· " + l for l in lineas if l]) if lineas else "En curso…",
        "error": error,
        "en_curso": en_curso,
        "pid": os.getpid(),
    }
    try:
        tmp = ESTADO + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ESTADO)
    except OSError:
        pass


def _repartidor():
    """El módulo `repartir-a-nube.py` (con guion: no se importa con `import`)."""
    import importlib.util

    spec = importlib.util.spec_from_file_location("repartir_a_nube", os.path.join(DIRECTORIO, "repartir-a-nube.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _tareas_y_progreso():
    """La foto de todas las colas vivas y su progreso, o ({}, {}) si no se puede leer."""
    tareas, progreso = {}, {}
    try:
        ran = _repartidor()
        for _nombre, lista in ran.colas_fuente():
            for t in lista:
                if isinstance(t, dict) and t.get("id"):
                    tareas[str(t["id"])] = t
        datos = _leer_json(ran.PROGRESO, {})
        progreso = datos if isinstance(datos, dict) else {}
    except Exception:  # noqa: BLE001 — medir el trabajo nunca tumba la búsqueda
        return {}, {}
    return tareas, progreso


def _leer_fuentes_plan(raiz):
    """Los planes de dirección, el plan de pruebas de 1201 y las peticiones abiertas de
    Maggasukha, recortados. Lo que no exista se salta sin ruido."""
    rutas = sorted(glob.glob(os.path.join(raiz, "starseed_memory_root", "planes", "*.md")))
    rutas.append(os.path.join(raiz, "starseed_memory_root", "pruebas", "plan-pruebas-1201.md"))
    rutas.append(os.path.expanduser("~/.starseed/peticiones/cola.json"))
    fuentes = []
    for ruta in rutas:
        try:
            with open(ruta, encoding="utf-8") as f:
                fuentes.append((os.path.basename(ruta), f.read(4000)))
        except OSError:
            continue
    return fuentes


def _pedir_encargos_agy(prompt, crear, ahora=None):
    """La llamada real al planificador: Antigravity en modo plan (`agy`), con su cadena de
    relevo de motores_director. En pruebas se inyecta otra cosa y no se toca `agy`."""
    import motores_director as MD

    resultado = MD.correr_agy_fondo(prompt, segundos=getattr(MD, "SEGUNDOS_AGY_FONDO", 600))
    return getattr(resultado, "texto", "") or ""


def _corregir_aprobador(tid, campos):
    """El canal de siempre para reabrir/reescribir una tarea cerrada."""
    import aprobador_automatico as AA

    return AA._corregir(tid, campos)


def _escribir_cola_capacidad(raiz, encargos, ola, ahora):
    """Añade los encargos al `cola-capacidad-<fecha>.json` del día, sin repetir ids ni títulos
    con lo que ya hubiera. Nunca lanza."""
    fecha = time.strftime("%Y%m%d", time.localtime(ahora))
    carpeta = os.path.join(raiz, "starseed_memory_root", "olas")
    ruta = os.path.join(carpeta, "cola-capacidad-%s.json" % fecha)
    previo = _leer_json(ruta, [])
    if isinstance(previo, dict):
        previas = previo.get("tareas") or []
    elif isinstance(previo, list):
        previas = previo
    else:
        previas = []
    ids = {str(t.get("id")) for t in previas if isinstance(t, dict)}
    titulos = _titulos_existentes(t.get("titulo") for t in previas if isinstance(t, dict))
    nuevas = []
    for t in encargos or ():
        if not isinstance(t, dict):
            continue
        clave = str(t.get("titulo") or "").strip().casefold()
        if str(t.get("id")) in ids or clave in titulos:
            continue
        nuevas.append(t)
        ids.add(str(t.get("id")))
        titulos.add(clave)
    if not nuevas:
        return ruta
    datos = {"ola": ola or ("capacidad-%s" % fecha), "tareas": list(previas) + nuevas}
    try:
        os.makedirs(carpeta, exist_ok=True)
        tmp = ruta + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
            f.write("\n")
        os.replace(tmp, ruta)
    except OSError:
        return ruta
    return ruta


def _medios_de_capacidad(estado_mac, tope_nube, vivos, ahora):
    """Los cuatro medios con sus huecos libres, con lo que se pueda medir sin red. Cloudroom usa
    su ritmo del día; Maggabox (espejo/almacén) solo sumaría si declarara huecos propios."""
    estado_mac = estado_mac or {}
    medios = [
        {"id": "mac", "tope": estado_mac.get("tope"),
         "ocupados": len(estado_mac.get("ocupados") or [])},
        {"id": "nube", "tope": tope_nube, "ocupados": vivos},
    ]
    libres_cr = 0
    try:
        import cloudroom_lanzar as CR

        libres_cr = max(0, _entero(CR.ritmo(CR.leer_registro(), ahora).get("hoy")))
    except Exception:  # noqa: BLE001 — su ritmo no es imprescindible para medir
        libres_cr = 0
    medios.append({"id": "cloudroom", "libres": libres_cr})
    medios.append({"id": "maggabox", "libres": 0})
    return medios


def _pendientes_capacidad_hoy(raiz, ahora):
    """Encargos que ya creó el paso `trabajo` hoy y aún no se han consumido: evita pedir al
    planificador cada 30 min mientras el enjambre no ha cogido los anteriores."""
    fecha = time.strftime("%Y%m%d", time.localtime(ahora))
    ruta = os.path.join(raiz, "starseed_memory_root", "olas", "cola-capacidad-%s.json" % fecha)
    datos = _leer_json(ruta, [])
    tareas = datos.get("tareas") if isinstance(datos, dict) else datos
    return [t for t in (tareas or []) if isinstance(t, dict) and t.get("id")]


def trabajo(aplicar, ahora, medios=None, listas=0, raiz=None, ola=None,
            corregir=None, pedir_plan=None, tareas=None, progreso=None,
            existentes=None, titulos=None, ids=None, maximo=ENCARGOS_POR_PASADA_MAX):
    """Paso DIR1201L: con más huecos que trabajo listo, reabre cadenas atascadas y pide al
    planificador encargos nuevos e independientes. Sin `aplicar` solo dice lo que haría; con
    `aplicar` reabre con `aprobador_automatico._corregir` y escribe la cola del día. Nunca
    lanza: los fallos van en la línea y en `error`."""
    raiz = raiz or RAIZ
    salida = {"huecos": 0, "listas": 0, "crear": 0, "creados": 0, "reabiertos": [],
              "por_medio": {}, "linea": "", "error": None}
    try:
        huecos, por_medio = huecos_por_medio(medios or [])
        if tareas is None or progreso is None:
            tareas_leidas, progreso_leido = _tareas_y_progreso()
            tareas = tareas if tareas is not None else tareas_leidas
            progreso = progreso if progreso is not None else progreso_leido
        cadenas = cadenas_atascadas(tareas, progreso)
        plan = plan_trabajo(listas, huecos, cadenas, maximo)
        pendientes_hoy = _pendientes_capacidad_hoy(raiz, ahora)
        if pendientes_hoy:
            plan["crear"] = max(0, plan["crear"] - len(pendientes_hoy))
        salida["huecos"] = plan["huecos"]
        salida["listas"] = plan["listas"]
        salida["crear"] = plan["crear"]
        salida["por_medio"] = por_medio
        if not aplicar:
            salida["linea"] = texto_trabajo(plan, aplicado=False)
            return salida
        motivo = {c["id"]: c.get("motivo", "") for c in cadenas if isinstance(c, dict)}
        corregir = corregir or _corregir_aprobador
        for tid in plan["reabrir"]:
            try:
                corregir(tid, {"estado": "pendiente",
                               "nota": "reabierta por capacidad (DIR1201L): %s" % motivo.get(tid, "")})
                salida["reabiertos"].append(tid)
            except Exception:  # noqa: BLE001 — una cadena no frena a las demás
                pass
        # DIR1205C (2026-12-05): NO se inventa trabajo de relleno. Del 02 al 05-12 este paso pidió a
        # Antigravity «encargos independientes» y el planificador (con permisos «turbo» y la copia
        # principal como carpeta de trabajo) no se limitó a proponer: escribió 22 colas
        # `capa-capacidad-1002-*`, módulos inventados en `src/lib/capacidad/`, una carpeta `tests/`
        # y un `vitest.config.ts` recortado DIRECTAMENTE en main. Con eso ningún orquestador nuevo
        # podía arrancar y vitest quedó roto 43 h en la copia principal. El trabajo sale del plan y de
        # las peticiones de Maggasukha; cuando falta trabajo listo se reabren cadenas (arriba) y se
        # dice, no se fabrica. Solo con STARSEED_ENCARGOS_RELLENO=1 (o inyectando `pedir_plan`, como
        # hacen las pruebas) se vuelve al comportamiento de DIR1201L.
        if plan["crear"] > 0 and pedir_plan is None and os.environ.get("STARSEED_ENCARGOS_RELLENO") != "1":
            salida["relleno_apagado"] = plan["crear"]
            plan["crear"] = 0
            salida["crear"] = 0
        if plan["crear"] > 0:
            archivos = (set(_archivos_existentes(existentes))
                        if existentes is not None else _archivos_existentes((tareas or {}).values()))
            titulos_previos = (titulos if titulos is not None
                               else [(t or {}).get("titulo") for t in (tareas or {}).values()
                                     if isinstance(t, dict)])
            ids_previos = (ids if ids is not None else list((tareas or {}).keys()))
            fecha = time.strftime("%m%d", time.localtime(ahora))
            prompt = prompt_encargos(_leer_fuentes_plan(raiz), plan["crear"], archivos,
                                     ola or ("capacidad-%s" % fecha))
            pedir_plan = pedir_plan or _pedir_encargos_agy
            texto = pedir_plan(prompt, plan["crear"], ahora)
            encargos = parsear_encargos(texto, existentes=archivos, titulos=titulos_previos,
                                        ids=ids_previos, maximo=plan["crear"],
                                        prefijo="CAP", fecha=fecha)
            if encargos:
                _escribir_cola_capacidad(raiz, encargos, ola, ahora)
                salida["creados"] = len(encargos)
        salida["linea"] = texto_trabajo(plan, salida["creados"], salida["reabiertos"], aplicado=True)
    except Exception as e:  # noqa: BLE001 — la capacidad nunca tumba la búsqueda
        salida["error"] = "%s: %s" % (type(e).__name__, e)
        if not salida["linea"]:
            salida["linea"] = "Trabajo: no pude mirarlo (%s)" % type(e).__name__
    return salida


def reunir_nube(ahora, estado_mac=None, ceder=True):
    """Lo que la nube puede coger y por qué no coge lo demás, con las MISMAS fuentes y el MISMO
    filtro de la tanda de la Mac que el reparto (`repartir-a-nube.py --ceder`). Nunca lanza:
    si algo falla, lo dice en `error`.

    (2026-10-10, CAP1010) Antes no miraba la tanda viva de la Mac y el reparto sí: el botón
    contaba 32 elegibles y «lanzo 2 jobs», el reparto en segundo plano daba «0 tareas» y los dos
    jobs que se anotaban «en camino» nunca existieron."""
    import repartir_nube as RN

    salida = {"clases": {}, "pausa": RN.nube_pausada(), "runs": 0, "error": None, "mac": {}}
    try:
        ran = _repartidor()
        colas = ran.colas_fuente()
        progreso = _leer_json(ran.PROGRESO, {})
        asuntos = ran.asuntos_main(ran.RAIZ)
        colas = [(n, ran.aplicar_a_todas(t, progreso)) for n, t in colas]
        envios = RN.envios_vigentes(ran.DESTINO_DIR, ahora)
        try:
            procesos = subprocess.run(["ps", "-axo", "args="], capture_output=True, text=True, timeout=20).stdout
        except Exception:
            procesos = ""
        colas_mac = RN.colas_de_la_tanda_viva(procesos, ran.OLAS)
        tanda = {i for _n, ids in colas_mac for i in ids}
        ajenas = RN.leer_prestadas(ahora)
        # (2026-10-13, Alex: «de nuevo solo 2 agentes en MetaGenesis») La MISMA cesión que el
        # reparto (`repartir-a-nube.py --ceder`): sueltas + cadenas ENTERAS. Aquí solo se miraban
        # las sueltas («que nadie espera»): el botón contaba 0 elegibles, decidía 0 jobs y el
        # reparto, que sí cede cadenas, nunca llegaba a correr.
        cedibles, lote = [], set()
        if ceder and tanda and estado_mac:
            cedibles, lote = RN.cedibles_y_lote(tanda, estado_mac, colas, progreso, ajenas)
        listas_en_tanda = [t for t in (estado_mac or {}).get("listas") or [] if t in tanda and t not in ajenas]
        salida["mac"] = {"tanda": len(tanda), "cedibles": cedibles, "prestadas": sorted(ajenas),
                         "en_cadenas": len(lote), "cadenas": cadenas_del_lote(lote, colas),
                         "se_queda": max(0, len(listas_en_tanda) - len([t for t in cedibles if t in listas_en_tanda]))}
        # (1103) La prioridad se mide sobre TODAS las colas (también lo que espera en la tanda de la Mac).
        salida["dependientes"], salida["capacidad"] = dependientes_y_capacidad(colas)
        colas = RN.sin_lo_de_la_mac(colas, tanda, cedibles, ajenas)
        salida["clases"] = RN.clasificar(colas, progreso, asuntos, ran.ola_actual(colas), envios, mismo_lote=lote)
        salida["notas"] = {t: str((progreso.get(t) or {}).get("nota") or "")
                           for t in salida["clases"].get("agotada") or [] if isinstance(progreso.get(t), dict)}
        salida["por_traer"] = por_traer_de_la_nube(asuntos)
    except (Exception, SystemExit) as e:  # SystemExit: el reparto aborta así si git falla
        salida["error"] = "%s: %s" % (type(e).__name__, e)
    try:
        r = subprocess.run(["gh", "run", "list", "--workflow", WORKFLOW, "--limit", "12", "--json", "status"],
                           cwd=RAIZ, capture_output=True, text=True, timeout=40)
        salida["runs"] = runs_en_marcha(json.loads(r.stdout or "[]")) if r.returncode == 0 else 0
    except Exception:
        pass
    return salida


def por_traer_de_la_nube(asuntos):
    """(2026-10-25, CAP1025D) Sucesoras abiertas cuyo trabajo la nube YA integró y `traer_nube` trae a main
    (lo que su rescate cerraría). Solo lee (un `git log` y el progreso). Nunca lanza: si falla, ninguna."""
    try:
        import traer_nube as TN

        estado = TN._leer_json(TN.ESTADO, {}) or {}
        r = TN.rescatar(estado.get("ramas") or {}, list(asuntos or []), aplicar=False)
        return sorted({k for p in r.get("plan") or [] if p.get("accion") == "traer" for k in p.get("cierra") or []})
    except Exception:  # noqa: BLE001 — medir nunca tumba el botón
        return []


def _leer_latidos():
    import glob

    salida = []
    for f in glob.glob(os.path.join(LATIDOS, "latidos-cola-auto-*.json")):
        try:
            salida.append((os.path.getmtime(f), _leer_json(f, {})))
        except OSError:
            continue
    return salida


def _sondear_escritores():
    """Una sonda de 1 token por proveedor de escritura (scripts/enjambre/sonda_escritor.py).
    Lo que sale sin cupo para el día se anota en la salud compartida, para que el orquestador
    no pierda 5 minutos por modelo intentándolo. Devuelve [(modelo, apto, motivo, horas)]."""
    from concurrent.futures import ThreadPoolExecutor

    ruta = os.path.join(RAIZ, "scripts", "enjambre")
    if ruta not in sys.path:
        sys.path.insert(0, ruta)
    import sonda_escritor as SE

    cfg = _leer_json(os.path.expanduser("~/.config/opencode/opencode.json"), {})
    entorno = dict(os.environ)
    for r in (os.path.join(RAIZ, ".env.local"), "~/.hermes/.env", "~/.starseed/env"):
        try:
            for l in open(os.path.expanduser(r), encoding="utf-8"):
                l = l.strip()
                if l and not l.startswith("#") and "=" in l:
                    k, v = l.split("=", 1)
                    entorno.setdefault(k.replace("export ", "").strip(), v.strip().strip('"').strip("'"))
        except OSError:
            pass
    grupos = representantes(cfg)
    with ThreadPoolExecutor(8) as ex:
        res = [r for r in ex.map(lambda ms: veredicto_proveedor(ms, lambda m: SE.sondear(m, cfg, entorno)),
                                 grupos.values()) if r]
    salud = _leer_json(SALUD, {})
    try:
        _auth = _leer_json(os.path.expanduser("~/.local/share/opencode/auth.json"), {})
    except Exception:  # noqa: BLE001 — sin auth.json se mira solo el entorno
        _auth = {}
    _zen = resultado_zen(entorno, salud, time.strftime("%Y-%m-%d %H:%M:%S"), _auth)
    if _zen:
        res.append(_zen)
    cambio = False
    for m, apto, motivo, horas, muerto in res:
        prov = SALUD_DE.get(m.split("/", 1)[0], m.split("/", 1)[0])
        e = salud.get(prov) if isinstance(salud.get(prov), dict) else {}
        if not apto and not muerto and horas >= 1:
            hasta = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + horas * 3600))
            if str(e.get("sin_cupo_hasta") or "") < hasta:
                e.update(sin_cupo_hasta=hasta, motivo="sonda del botón: " + motivo)
                salud[prov], cambio = e, True
    if cambio:
        try:
            tmp = SALUD + ".tmp-capacidad"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(salud, f, ensure_ascii=False, indent=1)
            os.replace(tmp, SALUD)
        except OSError:
            pass
    return [(m, apto, motivo, horas) for m, apto, motivo, horas, _ in res]


def _otros_medios():
    """Sondea todos los medios UNA vez y, con lo mismo, vuelve a medir los contenedores de la
    nube (lo que hacía el botón «Buscar contenedores», fusionado aquí el 2026-10-05): así el
    medidor Contenedores y el director de la nube ven la medida nueva."""
    try:
        import medios_disponibles

        medios = medios_disponibles.sondear().get("medios") or []
    except Exception as e:
        return [{"id": "medios", "nombre": "Otros medios", "estado": "?",
                 "detalle": "no pude sondearlos (%s)" % type(e).__name__}]
    try:
        import contenedores_nube

        contenedores_nube.escribir(contenedores_nube.inventario(medios))
    except Exception:
        pass
    # Cloudroom tiene su propia línea (paso 2a), con lo que lanzó y lo que queda del ciclo.
    return [m for m in medios if m.get("id") not in ("mac", "nube-gh", "cloudroom")]


def _avisar(texto):
    try:
        import director_chat

        director_chat.publicar(texto, de="director-capacidad", rol="director", tipo="informe")
    except Exception:
        pass


def _lanzar_en_fondo(runs, trabajadores):
    """Los jobs se lanzan en segundo plano: cada uno tarda hasta un minuto en registrarse."""
    with open(REGISTRO, "a", encoding="utf-8") as log:
        subprocess.Popen(
            [sys.executable, os.path.abspath(__file__), "desplegar", "--runs", str(runs),
             "--trabajadores", str(trabajadores)],
            cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
            start_new_session=True,
        )


def _potenciado(servicio, ahora=None):
    """(1103 · U) ¿Alex potenció este medio desde «Buscar más capacidad»?"""
    try:
        import potenciar_capacidad as PC

        return PC.activo(servicio, ahora)
    except Exception:  # noqa: BLE001
        return False


def _preguntar(servicio, detalle, gasto):
    try:
        import potenciar_capacidad as PC

        PC.anotar_pregunta(servicio, detalle, gasto)
    except Exception:  # noqa: BLE001
        pass


def _preguntas_vigentes(ahora):
    try:
        import potenciar_capacidad as PC

        return PC.preguntas_vigentes(PC.leer(), ahora)
    except Exception:  # noqa: BLE001
        return []


def _texto_preguntas(preguntas):
    try:
        import potenciar_capacidad as PC

        return PC.texto_preguntas(preguntas)
    except Exception:  # noqa: BLE001
        return ""


def _epoca(valor):
    """PURA (DIR1201E). «visto» se guarda como texto «AAAA-MM-DD HH:MM:SS» (líneas ~962/1539/1583) y aquí se
    restaba como número: float('2026-11-30 11:09:46') rompía TODA búsqueda con --aplicar desde el 30-11 11:09, y
    con ella el director de capacidad. Acepta número, texto con fecha o nada (0 = muy viejo)."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return float(valor)
    texto = str(valor or "").strip()
    if not texto:
        return 0.0
    try:
        return float(texto)
    except ValueError:
        pass
    for formato in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return time.mktime(time.strptime(texto[:19], formato))
        except ValueError:
            continue
    return 0.0


def buscar(aplicar=False, sondear_medios=True, mac=True, origen="boton", ahora=None):
    """Una pasada por todos los medios. Devuelve {resumen, lineas, sumados, hechas, nube, ...}."""
    from concurrent.futures import ThreadPoolExecutor
    import repartir_nube as RN

    ahora = time.time() if ahora is None else ahora

    # Candado de ejecución exclusiva (una búsqueda a la vez).
    candado_tomado = False
    if aplicar:
        candado_tomado = _tomar_candado()
        if not candado_tomado:
            estado_actual = _leer_json(ESTADO, {})
            if busqueda_viva(estado_actual, time.time()):
                return {
                    "ok": True,
                    "resumen": "Otra búsqueda en curso…",
                    "lineas": estado_actual.get("lineas", []),
                    "sumados": estado_actual.get("sumados", 0),
                    "hechas": estado_actual.get("hechas", []),
                    "en_curso": True,
                }
            # Candado huérfano: forzar y continuar

    estado_prev = _leer_json(ESTADO, {})
    hechas, lineas, sumados = [], [], 0
    estado_mac = {}
    decision = {}
    nube = {"clases": {}, "pausa": None, "runs": 0, "error": None, "mac": {}}
    linea_cr = ""
    freno_frase = ""
    plan = {"lanzar": 0, "reabrir": [], "trabajadores": 0, "por_que": ""}
    escritores_nube = []
    vivo = 0
    res_trabajo = {}

    try:
        # Estado inicial: "en curso"
        if aplicar:
            _guardar_estado_parcial(estado_prev, ["Buscando capacidad…"], 0, [], None, en_curso=True)

        with ThreadPoolExecutor(2) as ex:
            futuro_medios = ex.submit(_otros_medios) if sondear_medios else None

            # 1 · Mac
            estado_mac, decision = {}, {}
            if aplicar and mac:
                try:
                    import atasco_orquestador

                    cura = atasco_orquestador.curar(
                        persiste_s=0 if origen == "boton" else atasco_orquestador.PERSISTE_S,
                        edad_min_s=atasco_orquestador.EDAD_MIN_S,
                    )
                    if cura.get("accion") == "reiniciado":
                        hechas.append("orquestador parado reiniciado")
                        sumados += len(cura.get("listas") or [])
                        lineas.append(
                            "%s: el orquestador estaba vivo pero PARADO (%s) → lo reinicio y el vigilante "
                            "lanza una tanda nueva ya" % (NOMBRES["mac"], cura.get("motivo"))
                        )
                except Exception as e:  # noqa: BLE001
                    lineas.append(
                        "%s: no pude mirar si el orquestador está parado (%s)" % (NOMBRES["mac"], type(e).__name__)
                    )
            try:
                import asignar_huecos

                estado_mac = asignar_huecos.reunir()
                decision = asignar_huecos.decidir(estado_mac)
                hechas_mac = (
                    asignar_huecos.aplicar(estado_mac, decision)
                    if (aplicar and mac and decision.get("puede"))
                    else []
                )
                if hechas_mac:
                    hechas += hechas_mac
                    sumados += int(decision.get("huecos") or 0)
                    if decision.get("despertar_vigilante") and not decision.get("huecos"):
                        sumados += (
                            min(len(estado_mac.get("listas") or []), int(estado_mac.get("tope") or 3)) or 1
                        )
                lineas.append(texto_mac(estado_mac, decision, hechas_mac))
            except Exception as e:
                lineas.append(
                    "%s: no pude mirarla (%s: %s)" % (NOMBRES["mac"], type(e).__name__, e)
                )
                estado_mac = {}
                decision = {}

            # 1a · Escritores: una sonda de 1 token por proveedor (solo al pulsar el botón).
            sin_escritores = False
            sondas = []
            if origen == "boton" and sondear_medios:
                try:
                    sondas = _sondear_escritores()
                    linea_esc, alguno = texto_escritores(sondas, ahora)
                    lineas.append(linea_esc)
                    lineas.append(texto_fuera_de_escritura())
                    sin_escritores = not alguno
                except Exception as e:
                    lineas.append("Escritores: no pude sondearlos (%s)" % type(e).__name__)

            # 1b · Modelos: sin modelos que contesten, un hueco no es capacidad.
            try:
                lineas.append(
                    texto_modelos(
                        _leer_json(SALUD, {}),
                        time.strftime("%Y-%m-%d %H:%M:%S"),
                        esperando_pasarela(_leer_latidos(), ahora),
                    )
                )
            except Exception:
                pass

            # 2 · Nube
            nube = reunir_nube(ahora, estado_mac)
            # 2a · Cloudroom (CRM1024I): antes que GitHub Actions, para que lo que coja no se reparta dos veces.
            # (1103 · T) Cloudroom es otro medio, con su propia rueda de modelos: también le valen las agotadas (las que los
            # escritores gratuitos de GitHub ya probaron tres veces), detrás de las elegibles y por prioridad.
            para_cr = list(nube["clases"].get("elegibles") or [])
            _traer_cr = set(nube.get("por_traer") or ())
            para_cr += [
                t
                for t in ordenar_por_prioridad(
                    [
                        t
                        for t in nube["clases"].get("agotada") or []
                        if t not in _traer_cr
                    ],
                    nube.get("dependientes") or {},
                    nube.get("capacidad") or (),
                )
                if t not in para_cr
            ]
            sumadas_cr, linea_cr, ids_cr = cloudroom(aplicar, para_cr, ahora)
            if sumadas_cr:
                sumados += sumadas_cr
                hechas.append(
                    "Cloudroom: %d hilo(s) en la nube (%s)" % (sumadas_cr, ", ".join(ids_cr))
                )
            if ids_cr:
                nube["clases"]["elegibles"] = [
                    t for t in nube["clases"].get("elegibles") or [] if t not in ids_cr
                ]
                nube["clases"]["agotada"] = [
                    t for t in nube["clases"].get("agotada") or [] if t not in ids_cr
                ]
            vivos = nube["runs"] + en_camino(estado_prev, ahora)
            reaperturas = RN.leer_reaperturas(ahora)
            # (2026-10-10, CAP1010) El tope crece con el trabajo y con los escritores vivos que
            # llegan a la nube; ya no es un 2 fijo.
            escritores_nube = escritores_en_la_nube(
                sondas, _leer_json(SALUD, {}), time.strftime("%Y-%m-%d %H:%M:%S")
            )
            try:
                _estado_frontera = _leer_json(ESTADO_FRONTERA, {})
                escritores_nube = escritores_con_ergo(escritores_nube, _estado_frontera)
            except Exception:
                pass
            # (CAP1025D) Lo que la nube ya integró no se reabre: se trae (`traer_nube`), no se vuelve a escribir.
            por_traer = set(nube.get("por_traer") or ())
            # (1103) Por prioridad (capacidad, y lo que más desbloquea) y sin gastar intentos lo no intentado.
            notas = nube.get("notas") or {}
            agotadas = ordenar_por_prioridad(
                [
                    t
                    for t in nube["clases"].get("agotada") or []
                    if t not in por_traer
                ],
                nube.get("dependientes") or {},
                nube.get("capacidad") or (),
            )
            pot_gh = _potenciado("nube-gh", ahora)
            reabribles = [
                t
                for t in agotadas
                if (
                    puede_reabrir_potenciada(reaperturas.get(t), ahora)
                    if pot_gh
                    else puede_reabrir_tarea(reaperturas.get(t), ahora, notas.get(t, ""))
                )
            ]
            # (HAL09) Freno por mismo motivo: si varias tareas recientes fallaron igual, no lanzar runs nuevos.
            freno_frase = ""
            try:
                progreso = _leer_json(os.path.join(LATIDOS, "progreso.json"), {})
                entradas = []
                for tid, v in (progreso or {}).items():
                    if not isinstance(v, dict):
                        continue
                    estado = v.get("estado")
                    nota = v.get("nota")
                    fin = v.get("fin")
                    if estado or nota or fin:
                        entradas.append({"estado": estado, "nota": nota, "fin": fin})
                freno, frase = frenar_por_mismo_motivo(entradas)
                if freno:
                    freno_frase = frase
            except Exception:
                lineas.append("Freno por mismo motivo: no se pudo calcular")
            # (CAP1025B) Las nuevas frente a lo que ya llevan los jobs vivos, no frente a todos ellos.
            tope = tope_runs_nube(
                len(nube["clases"].get("elegibles") or []) + min(REABRIR_POR_PASADA, len(reabribles)),
                escritores_nube,
                vivos=vivos,
            )
            if freno_frase:
                tope = (vivos, freno_frase)
            plan = plan_nube(
                nube["clases"].get("elegibles"),
                agotadas,
                vivos,
                nube["pausa"],
                reaperturas,
                ahora,
                listas_mac=len(estado_mac.get("listas") or []),
                tope_mac=int(estado_mac.get("tope") or 0),
                tope_runs=tope[0],
                motivo_tope=tope[1],
                notas=notas,
                potenciado=pot_gh,
            )
            if not pot_gh:
                _q = pregunta_nube_gh(
                    agotadas,
                    reabribles,
                    reaperturas,
                    ahora,
                    max(0, MAX_RUNS_NUBE - vivos),
                )
                if _q:
                    _preguntar("nube-gh", *_q)
            lineas_previas = texto_ultimo_despliegue(estado_prev, ahora)
            if lineas_previas:
                lineas.append(lineas_previas)
            lanzados = None
            if nube["error"]:
                lanzados = "no pude leer el trabajo (%s)" % nube["error"][:160]
            elif aplicar and plan["lanzar"] > 0:
                if plan["reabrir"]:
                    RN.anotar_reaperturas(plan["reabrir"], ahora)
                    hechas.append("reabiertas a la nube: %s" % ", ".join(plan["reabrir"]))
                _lanzar_en_fondo(plan["lanzar"], plan["trabajadores"])
                estado_prev.update(
                    en_camino=plan["lanzar"],
                    en_camino_hasta=ahora + EN_CAMINO_S * plan["lanzar"],
                )
                sumados += plan["lanzar"] * plan["trabajadores"]
                lanzados = "lanzando %d job(s) de %d agente(s) en segundo plano" % (
                    plan["lanzar"],
                    plan["trabajadores"],
                )
                hechas.append(lanzados)
            lineas.append(
                texto_nube(
                    nube["clases"],
                    plan,
                    vivos,
                    lanzados,
                    aplicado=aplicar,
                    mac=nube.get("mac"),
                    tope=tope,
                    por_traer=por_traer,
                )
            )
            lineas.append(linea_cr)

            # 2b · Sesiones de Claude Code en la nube (crédito propio, no el límite semanal).
            try:
                sumadas_claude, linea_claude = claude_nube(aplicar, ahora)
                if sumadas_claude:
                    sumados += sumadas_claude
                    hechas.append("sesiones de Claude en la nube: %d" % sumadas_claude)
                lineas.append(linea_claude)
            except Exception as e:  # noqa: BLE001
                lineas.append(
                    "%s: no pude mirarlas (%s)" % (NOMBRES["claude-nube"], type(e).__name__)
                )

            # 3 · Los demás medios
            if futuro_medios is not None:
                lineas += [texto_medio(m) for m in futuro_medios.result()]

            # 4 · Agentes potentes (CAP1126A): sugerencias de agentes y modelos por tarea.
            sugerencias_result = {"sugerencias": [], "sin_cupo": []}
            try:
                import sugerencias_potentes as SP

                ctx = SP.contexto_desde_disco(ahora)
                sugs, sin_cupo = SP.sugerencias_de_olas(
                    LATIDOS, os.path.join(LATIDOS, "progreso.json"), ctx, ahora
                )
                SP.guardar_sugerencias(SP.RUTA_SUGERENCIAS, sugs, sin_cupo)
                lineas.append(SP.texto_linea(sugs, sin_cupo))
                sugerencias_result = {"sugerencias": sugs, "sin_cupo": sin_cupo}
                # Lanzar agentes potentes automáticamente (con aprobación de Maggasukha)
                if aplicar and sugs:
                    lanzados_autos = auto_lanzar(sugs, cupos={}, ajustes={"N": 4}, ahora=ahora)
                    if lanzados_autos:
                        hechas.append("agentes potentes auto-lanzados: %d" % len(lanzados_autos))
                        sumados += len(lanzados_autos)
            except Exception as e:
                lineas.append("Agentes potentes: no se pudieron calcular (%s)" % type(e).__name__)

            # 5 · Trabajo listo (DIR1201L): los huecos no sirven si no hay nada que poner en ellos.
            res_trabajo = {}
            try:
                res_trabajo = trabajo(
                    aplicar,
                    ahora,
                    medios=_medios_de_capacidad(estado_mac, tope[0], vivos, ahora),
                    listas=listas_de_trabajo(estado_mac, nube),
                    raiz=RAIZ,
                )
                if res_trabajo.get("creados"):
                    hechas.append("encargos de capacidad creados: %d" % res_trabajo["creados"])
                if res_trabajo.get("reabiertos"):
                    hechas.append("cadenas reabiertas: %s" % ", ".join(res_trabajo["reabiertos"]))
                if res_trabajo.get("linea"):
                    lineas.append(res_trabajo["linea"])
            except Exception as e:  # noqa: BLE001 — el paso de trabajo nunca tumba la búsqueda
                lineas.append("Trabajo: no pude mirarlo (%s: %s)" % (type(e).__name__, e))

        sin_trabajo = (
            not (estado_mac.get("listas") or [])
            and not (nube["clases"].get("elegibles") or [])
            and not plan.get("reabrir")
            and not (res_trabajo or {}).get("creados")
        )
        if sin_trabajo:
            try:
                lineas.insert(
                    1,
                    texto_sin_trabajo(_leer_json(os.path.join(LATIDOS, "progreso.json"), {})),
                )
            except Exception:
                pass
        posibles = (
            0
            if aplicar
            else (
                int(plan.get("lanzar") or 0) * int(plan.get("trabajadores") or 0)
                + int((decision or {}).get("huecos") or 0)
            )
        )
        causas = list(causas_sin_suma(estado_mac, plan, linea_cr))
        if freno_frase:
            causas.append(freno_frase)
        texto_res = resumen(
            lineas,
            sumados,
            sin_escritores=sin_escritores,
            sin_trabajo=sin_trabajo,
            causas=causas if causas else (),
            posibles=posibles,
        )
        # (1103 · U) Lo que frenó por un reparto NUESTRO del crédito o del cupo del mes se pregunta, no se calla.
        preguntas = _preguntas_vigentes(ahora)
        if preguntas:
            texto_res = texto_res + "\n" + _texto_preguntas(preguntas)
        estado_prev.update(
            visto=time.strftime("%Y-%m-%d %H:%M:%S"),
            origen=origen,
            sumados=sumados,
            hechas=hechas,
            resumen=texto_res,
        )
        if aplicar:
            _guardar(estado_prev)
            _guardar_estado_parcial(
                estado_prev, lineas, sumados, hechas, None, en_curso=False
            )
        if aplicar and (origen == "boton" or sumados):
            _avisar(
                "Buscar más capacidad (%s):\n"
                % ("botón de Genesis" if origen == "boton" else origen)
                + texto_res
            )
        resultado = {
            "ok": True,
            "resumen": texto_res,
            "lineas": lineas,
            "sumados": sumados,
            "hechas": hechas,
            "plan_nube": plan,
            "runs_nube": vivos,
            "tope_nube": list(tope),
            "escritores_nube": escritores_nube,
            "mac_cede": (nube.get("mac") or {}).get("cedibles") or [],
            "preguntas": preguntas,
            "sugerencias_potentes": sugerencias_result,
        }
        if candado_tomado:
            _liberar_candado()  # (CAP1217A) antes solo se soltaba en el `except`
        return resultado
    except Exception as e:  # noqa: BLE001
        # Error no capturado: guardar en estado para que el medidor lo muestre
        error_msg = "%s: %s" % (type(e).__name__, e)
        lineas.append("Error en la búsqueda: " + error_msg)
        texto_res = resumen(
            lineas,
            sumados,
            sin_escritores=False,
            sin_trabajo=False,
            causas=[error_msg],
        )
        estado_prev.update(
            visto=time.strftime("%Y-%m-%d %H:%M:%S"),
            origen=origen,
            sumados=sumados,
            hechas=hechas,
            resumen=texto_res,
        )
        if aplicar:
            _guardar(estado_prev)
            _guardar_estado_parcial(
                estado_prev, lineas, sumados, hechas, error_msg, en_curso=False
            )
        if candado_tomado:
            _liberar_candado()
        return {
            "ok": False,
            "resumen": texto_res,
            "lineas": lineas,
            "sumados": sumados,
            "hechas": hechas,
            "error": error_msg,
        }


def _lanzar_job_con_reintentos(trabajadores: int, max_reintentos: int = REINTENTOS_GITHUB) -> tuple[bool, str]:
    """Lanza un job con reintentos. Devuelve (exito, salida_o_error)."""
    salida = ""
    for intento in range(max_reintentos):
        r = subprocess.run(
            [sys.executable, os.path.join(DIRECTORIO, "nube-gh.py"), "lanzar", "--tope",
             str(int(trabajadores) * 2), "--trabajadores", str(trabajadores), "--minutos", str(MINUTOS_JOB),
             "--ceder"],
            cwd=RAIZ, capture_output=True, text=True, timeout=600,
        )
        salida = ((r.stdout or "") + (r.stderr or "")).strip()
        print(salida, flush=True)
        lanzado = [l for l in salida.splitlines() if l.startswith("lanzado:")]
        if r.returncode == 0 and lanzado:
            return True, lanzado[-1]
        # Si falló, esperar antes de reintentar (excepto en el último intento)
        if intento < max_reintentos - 1:
            time.sleep(ESPERA_REINTENTO_GITHUB_S)
    # Todos los reintentos fallaron
    fallo = (salida.splitlines() or ["?"])[-1][:200]
    return False, "job no salió tras %d intentos: %s" % (max_reintentos, fallo)


def desplegar(runs, trabajadores):
    """Lanza `runs` jobs seguidos con `nube-gh.py lanzar` (cada uno reparte su propia cola) y
    deja el resultado en el Chat Director. No aborta si un job falla: continúa con los demás."""
    hechos, lanzados, fallos = [], 0, []
    for i in range(max(0, int(runs))):
        # `--ceder` (2026-10-10, CAP1010): la tanda viva de la Mac cede lo que no alcanza pronto.
        exito, resultado = _lanzar_job_con_reintentos(trabajadores)
        if exito:
            lanzados += 1
            hechos.append(resultado)
        else:
            fallos.append("job %d: %s" % (i + 1, resultado))
            # Continuar con el siguiente job en lugar de abortar
    # (2026-10-10, CAP1010) Lo «en camino» pasa a ser lo que SALIÓ de verdad: antes se quedaban
    # contados como vivos los jobs pedidos aunque el reparto hubiera dicho «0 tareas».
    estado = _leer_json(ESTADO, {})
    ahora = time.time()
    fallo_combinado = "; ".join(fallos) if fallos else ""
    estado.update(en_camino=lanzados, en_camino_hasta=(ahora + EN_CAMINO_S) if lanzados else 0,
                  ultimo_despliegue={"t": ahora, "pedidos": int(runs), "lanzados": lanzados, "fallo": fallo_combinado})
    _guardar(estado)
    _avisar("Capacidad en la nube: %s" % ("; ".join(hechos) if hechos else "nada que lanzar"))
    if fallos:
        hechos.append("fallos: %s" % "; ".join(fallos))
    return hechos


def _buscar_skill(
    consulta: str,
    catalogo: str | None = None,
    max_res: int = 5,
    host: str = "starseed-maggabox",
    ide: str = "claude"
) -> list[dict[str, Any]]:
    """Busca en el catálogo de skills 1213 (LIB1213H).
    Returns: lista de hasta max_res resultados con nombre, descripcion, repo, motivo, orden_traer.
    host: host remoto para rsync (default starseed-maggabox, vacío para local)
    ide: IDE destino para el enlace (claude, agents, codex, hermes)"""
    if CATALOGO_1213 is None:
        return [{"error": "catalogo_skills_1213 no disponible"}]
    if catalogo is None:
        catalogo = CATALOGO_1213.CATALOGO_SALIDA
    if not os.path.isfile(catalogo):
        return [{"error": f"catálogo no encontrado en {catalogo}. Ejecuta 'catalogo_skills_1213.py indexar' primero."}]
    return CATALOGO_1213.buscar_capacidad(consulta, catalogo, max_res, host, ide)


def _cmd_skill(argv: list[str]) -> int:
    """Comando 'skill': busca en el catálogo de skills 1213."""
    if len(argv) < 2:
        print("Uso: buscar_capacidad.py skill <consulta> [--catalogo ARCHIVO] [--max N] [--host HOST] [--ide IDE] [--json]")
        return 1
    consulta = argv[1]
    catalogo = None
    max_res = 5
    host = "starseed-maggabox"
    ide = "claude"
    as_json = False
    for i, arg in enumerate(argv[2:], 2):
        if arg == "--catalogo" and i < len(argv) - 1:
            catalogo = argv[i + 1]
        elif arg == "--max" and i < len(argv) - 1:
            max_res = int(argv[i + 1])
        elif arg == "--host" and i < len(argv) - 1:
            host = argv[i + 1]
        elif arg == "--ide" and i < len(argv) - 1:
            ide = argv[i + 1]
        elif arg == "--json":
            as_json = True
    resultados = _buscar_skill(consulta, catalogo, max_res, host, ide)
    if as_json:
        print(json.dumps(resultados, ensure_ascii=False))
    else:
        for r in resultados:
            if "error" in r:
                print(f"Error: {r['error']}")
                continue
            print(f"- {r['nombre']} ({r['repo']}): {r['descripcion'][:80]}")
            print(f"  Motivo: {r['motivo']}")
            print(f"  Traer: {r['orden_traer']}")
        if not resultados:
            print("Sin resultados")
    return 0


def main(argv):
    orden = argv[1] if len(argv) > 1 else "buscar"
    if orden == "desplegar":
        runs = int(argv[argv.index("--runs") + 1]) if "--runs" in argv else 1
        trab = int(argv[argv.index("--trabajadores") + 1]) if "--trabajadores" in argv else TRABAJADORES_JOB
        desplegar(runs, trab)
        return 0
    if orden == "skill":
        return _cmd_skill(argv)
    origen = argv[argv.index("--origen") + 1] if "--origen" in argv else "boton"
    r = buscar(aplicar="--aplicar" in argv, sondear_medios="--sin-medios" not in argv,
               mac="--sin-mac" not in argv, origen=origen)
    print(json.dumps(r, ensure_ascii=False) if "--json" in argv else r["resumen"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
