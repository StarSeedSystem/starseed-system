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

Las decisiones son PURAS (`plan_nube`, `puede_reabrir`, `texto_mac`, `texto_nube`,
`texto_cloudroom`, `resumen`) y tienen sus pruebas en `test_buscar_capacidad.py`.

Uso: python3 buscar_capacidad.py buscar [--aplicar] [--sin-medios] [--sin-mac] [--json]
                                         [--origen boton|autocuracion]
     python3 buscar_capacidad.py desplegar --runs N --trabajadores W   (lo lanza `buscar`)
"""
from __future__ import annotations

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
MODELOS_ZEN_GRATIS = ("opencode/glm-5.3-flash-free", "opencode/deepseek-v4.1-flash-free",
                      "opencode/minimax-m3.1-flash-free", "opencode/big-pickle")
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


# ── DIR1201L · paso `trabajo`: cuando falta trabajo listo, se crea ──────────────────
#: Una dependencia en estos estados ya no va a llegar. `sustituida` solo cuenta como muerta
#: si su cadena no tiene ninguna sucesora viva (la regla de `asignar_huecos._cadena_de`).
DEP_MUERTA_CAPACIDAD = ("sin_cambios", "rechazada", "descartada", "sustituida")
DEP_CUMPLIDA_CAPACIDAD = ("commit", "hecho", "integrada", "informe")
#: Tope de encargos nuevos por pasada: lo pidió la dirección (8) para no inundar las colas.
MAX_ENCARGOS_CAPACIDAD = 8


def _estado_tarea(progreso, tid):
    """PURA: estado de una tarea en `progreso` (acepta dict o texto)."""
    v = (progreso or {}).get(str(tid))
    if isinstance(v, dict):
        return str(v.get("estado") or "")
    return str(v or "")


def _base_de_cadena(tid):
    """PURA: «RM6b» → «RM6», la misma regla que el vigilante y Genesis."""
    tid = str(tid or "")
    if len(tid) > 1 and tid[-1] in "bcdefghijklmnopqrstuvwxyz" and (tid[-2].isdigit() or tid[-2].isupper()):
        return tid[:-1]
    return tid


def _orden_en_cadena(tid):
    """PURA: posición dentro de la cadena (0 la cabeza)."""
    return 0 if _base_de_cadena(tid) == str(tid) else ord(str(tid)[-1]) - 97


def _por_id(tareas):
    """PURA: {id: tarea} a partir de una lista o de un diccionario."""
    if isinstance(tareas, dict):
        return {str(k): v for k, v in tareas.items() if isinstance(v, dict)}
    return {str(t.get("id")): t for t in (tareas or ()) if isinstance(t, dict) and t.get("id")}


def _sucesora_viva(dep, progreso, tareas):
    """PURA: ¿la cadena de `dep` tiene alguna sucesora que aún pueda llegar?"""
    base, propio = _base_de_cadena(dep), _orden_en_cadena(dep)
    for k in set(_por_id(tareas)) | set(progreso or {}):
        if str(k) == str(dep) or _base_de_cadena(k) != base or _orden_en_cadena(k) <= propio:
            continue
        if _estado_tarea(progreso, k) not in DEP_MUERTA_CAPACIDAD:
            return True
    return False


def cadenas_atascadas(tareas, progreso):
    """PURA (DIR1201L): tareas abiertas cuyas dependencias ya no van a llegar.

    Una dependencia en `sin_cambios`/`rechazada`/`descartada` es muerte; una `sustituida`
    solo lo es si su cadena no tiene ninguna sucesora viva. Se devuelven solo las tareas que
    esperan EXCLUSIVAMENTE a muertas (las que esperan a algo vivo no están atascadas).
    → [{"tid", "muertas": [ids], "accion": "reabrir"|"reescribir"}]."""
    tareas = _por_id(tareas)
    fuera = []
    for tid, t in tareas.items():
        if _estado_tarea(progreso, tid) not in ("", "pendiente", "bloqueada"):
            continue
        deps = t.get("depende") or t.get("depende_de") or []
        if isinstance(deps, str):
            deps = [deps]
        muertas, vivas, accion = [], [], ""
        for d in deps:
            d = str(d)
            est = _estado_tarea(progreso, d)
            if est in DEP_CUMPLIDA_CAPACIDAD:
                continue
            if est not in DEP_MUERTA_CAPACIDAD:
                vivas.append(d)
                continue
            if est == "sustituida" and _sucesora_viva(d, progreso, tareas):
                vivas.append(d)
                continue
            muertas.append(d)
            accion = "reescribir" if est == "sustituida" else "reabrir"
        if muertas and not vivas:
            fuera.append({"tid": str(tid), "muertas": muertas, "accion": accion or "reabrir"})
    return fuera


def huecos_de_medios(medios):
    """PURA (DIR1201L): suma de huecos libres de todos los medios (Mac, nube, Cloudroom, Maggabox)."""
    total = 0
    for v in (medios or {}).values():
        if isinstance(v, dict):
            total += max(0, int(v.get("libres") or 0))
        elif isinstance(v, (int, float)) and not isinstance(v, bool):
            total += max(0, int(v))
    return total


def contar_listas(colas, progreso):
    """PURA (DIR1201L): tareas que se pueden coger YA (estado abierto y dependencias cumplidas)."""
    total, vistos = 0, set()
    for _nombre, tareas in colas or ():
        for t in tareas or ():
            if not isinstance(t, dict) or not t.get("id"):
                continue
            tid = str(t["id"])
            if tid in vistos:
                continue
            vistos.add(tid)
            if _estado_tarea(progreso, tid) not in ("", "pendiente"):
                continue
            deps = t.get("depende") or t.get("depende_de") or []
            if isinstance(deps, str):
                deps = [deps]
            if any(_estado_tarea(progreso, str(d)) not in DEP_CUMPLIDA_CAPACIDAD for d in deps):
                continue
            total += 1
    return total


def _archivos_de(t):
    """PURA: los archivos declarados por una tarea, siempre como lista de textos."""
    a = (t or {}).get("archivos") or (t or {}).get("destino") or (t or {}).get("ruta")
    if isinstance(a, str):
        return [a]
    return [str(x) for x in (a or ()) if str(x).strip()]


def _titulo_normal(titulo):
    return re.sub(r"\s+", " ", str(titulo or "").strip().lower())


def encargos_nuevos(candidatos, existentes=(), n=MAX_ENCARGOS_CAPACIDAD, maximo=MAX_ENCARGOS_CAPACIDAD):
    """PURA (DIR1201L): de `candidatos`, los N encargos NUEVOS e INDEPENDIENTES que caben.

    Independiente = sin `depende`, con archivos propios (ni de lo existente ni de otro nuevo) y
    con id y título únicos (también frente a lo existente). Se respeta el orden de los candidatos.
    """
    limite = max(0, min(int(n or 0), int(maximo or 0)))
    ids = {str(t.get("id")) for t in existentes or () if isinstance(t, dict)}
    titulos = {_titulo_normal(t.get("titulo")) for t in existentes or () if isinstance(t, dict)}
    archivos = set()
    for t in existentes or ():
        if isinstance(t, dict):
            archivos.update(_archivos_de(t))
    salida = []
    for c in candidatos or ():
        if len(salida) >= limite:
            break
        if not isinstance(c, dict) or c.get("depende") or c.get("depende_de"):
            continue
        tid = str(c.get("id") or "").strip()
        tit = _titulo_normal(c.get("titulo"))
        if not tid or not tit or tid in ids or tit in titulos:
            continue
        arch = _archivos_de(c)
        if not arch or any(a in archivos for a in arch):
            continue
        salida.append(dict(c, depende=[]))
        ids.add(tid)
        titulos.add(tit)
        archivos.update(arch)
    return salida


def plan_trabajo(listas, huecos, cadenas=(), maximo=MAX_ENCARGOS_CAPACIDAD):
    """PURA (DIR1201L): ¿hay que crear trabajo? Compara tareas listas con huecos libres.

    Si las listas no llenan los huecos, primero se reabren las cadenas atascadas (esas ya son
    trabajo) y solo lo que falte se pide como encargos nuevos, como mucho `maximo` por pasada.
    → {"actuar", "falta", "crear", "reabrir", "por_que"}."""
    listas = max(0, int(listas or 0))
    huecos = max(0, int(huecos or 0))
    falta = max(0, huecos - listas)
    reabrir = [str(c["tid"]) for c in (cadenas or ()) if isinstance(c, dict) and c.get("tid")]
    crear = min(max(0, falta - len(reabrir)), max(0, int(maximo or 0)))
    if falta <= 0:
        porque = "hay %d lista(s) para %d hueco(s): no falta trabajo" % (listas, huecos)
    else:
        porque = "faltan %d para llenar %d hueco(s) con %d lista(s)" % (falta, huecos, listas)
    return {"actuar": falta > 0, "falta": falta, "crear": crear, "reabrir": reabrir, "por_que": porque}


def texto_trabajo(creados, huecos, listas, reabiertas=(), aplicado=True):
    """PURA (DIR1201L): la línea del paso «trabajo».

    Con `aplicado` dice lo hecho («creé N encargos porque había H huecos y L listas»); sin él,
    lo que haría. Añade las cadenas atascadas reabiertas, si hubo.
    """
    def plural(n, uno, varios):
        return "%d %s" % (n, uno if n == 1 else varios)

    frase = "%s %s porque había %s y %s" % (
        "creé" if aplicado else "crearía",
        plural(int(creados or 0), "encargo", "encargos"),
        plural(int(huecos or 0), "hueco", "huecos"),
        plural(int(listas or 0), "lista", "listas"),
    )
    if reabiertas:
        frase += "; reabrí %s atascada(s) (%s)" % (
            plural(len(reabiertas), "cadena", "cadenas"), ", ".join(str(t) for t in reabiertas))
    return frase


def prompt_planificador(fuentes, n, existentes=()):
    """PURA (DIR1201L): el encargo al planificador para que proponga N tareas nuevas.

    `fuentes`: [{"nombre", "texto"}] (planes, plan de pruebas y peticiones abiertas). Se le
    enseñan también los ids y archivos ya usados para que no repita trabajo.
    """
    partes = [
        "Eres el planificador de capacidad de StarSeed OS. Faltan tareas listas: propón %d "
        "encargos NUEVOS e INDEPENDIENTES." % int(n),
        "Reglas: módulo puro nuevo y pequeño (≤3 archivos, ≤120 líneas), sin `depende`, con "
        "archivos distintos entre sí y de los ya existentes; ids y títulos únicos.",
        'Devuelve SOLO un JSON: [{"id","ola","titulo","area","archivos","prompt"}].',
    ]
    existentes = [t for t in (existentes or ()) if isinstance(t, dict)]
    if existentes:
        ids = sorted({str(t.get("id")) for t in existentes if t.get("id")})
        arch = sorted({a for t in existentes for a in _archivos_de(t)})
        if ids:
            partes.append("Ids ya usados: " + ", ".join(ids[:60]))
        if arch:
            partes.append("Archivos ya usados: " + ", ".join(arch[:60]))
    for f in fuentes or ():
        if not isinstance(f, dict):
            continue
        partes.append("### %s\n%s" % (f.get("nombre") or "fuente", str(f.get("texto") or "")[:4000]))
    return "\n\n".join(partes)


def parsear_encargos(texto):
    """PURA (DIR1201L): saca la lista de encargos del texto del planificador.

    Tolera cercas de código y prosa alrededor del JSON; si no hay lista válida, devuelve [].
    """
    texto = str(texto or "")
    inicio, fin = texto.find("["), texto.rfind("]")
    if inicio < 0 or fin <= inicio:
        return []
    try:
        datos = json.loads(texto[inicio:fin + 1])
    except ValueError:
        return []
    if not isinstance(datos, list):
        return []
    return [d for d in datos if isinstance(d, dict)]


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


#: (2026-10-22, ALT1022C) Lo que tarda como mucho el lanzador de sesiones de Claude en la nube.
LANZAR_CLAUDE_S = 150


def texto_claude_nube(vivas, tope, credito, ahora, lanzado=""):
    """PURA: la línea de las sesiones de Claude Code en la nube (crédito propio, no el semanal)."""
    import contenedores_nube as CN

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
    estado, _ = CN.estado_claude_nube(credito, hay, ahora)
    sumadas, lanzado = 0, ""
    if aplicar:
        sumadas, lanzado = lanzar_claude_nube(estado, hay, _correr_lanzador_claude, _sesiones_anotadas,
                                              _sesiones_anotadas)
    elif not hay:
        lanzado = "el lanzador aún no está en main"
    vivas = CN.vivas_claude_nube(CN._leer_json(CN.REGISTRO_CLAUDE, {}), CN._leer_json(CN.PROGRESO, {}))
    return sumadas, texto_claude_nube(vivas, CN.tope_claude_nube(), credito, ahora, lanzado)


def texto_cloudroom(lanzado, seguido=None, aplicado=True):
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
    return linea + (" · aviso: %s" % avisos[0] if avisos else "")


def cloudroom(aplicar, elegibles, ahora, cr=None, sondear=None):
    """Cloudroom en esta pasada (CRM1024I). Con `aplicar`, primero sigue los hilos abiertos y luego
    lanza por prioridad las `elegibles` (las que la Mac cede a la nube) que caben en el ritmo del día;
    sin él, solo dice lo que haría. Devuelve (sumadas, línea, ids lanzadas). Nunca falla."""
    try:
        if cr is None:
            import cloudroom_lanzar as cr
        uso, decision = None, {"abrir": False, "motivo": "sin trabajo que darle"}
        if sondear is None:
            # (DIR1129F, 29-11) «No se debe abrir lo que no se usa»: la app solo se abre si hay hilos que
            # seguir o tareas que darle que caben; una pasada de rutina no la despierta, y al acabar se
            # cierra si la abrió la dirección y ya no hace falta.
            import medio_cloudroom as uso

            decision = uso.decidir_uso(aplicar, elegibles, ahora, cr)
            medio = uso.sondear(hay_trabajo=decision["abrir"])
        else:
            medio = sondear()
        seguido = None
        if aplicar:
            # También en reposo: sin hilos abiertos solo devuelve las tareas huérfanas (cuentas locales).
            try:
                seguido = cr.seguir(aplicar=True, ahora=ahora)
            except Exception as e:  # noqa: BLE001 — seguir no frena el lanzamiento
                seguido = {"acciones": {}, "errores": ["no pude seguir los hilos (%s)" % type(e).__name__]}
        if isinstance(medio, dict) and medio.get("reposo"):
            return 0, texto_cloudroom({"lanzadas": [], "motivo": "en reposo, app cerrada (%s)" % decision["motivo"]},
                                      seguido, aplicado=aplicar), []
        lanzado = cr.lanzar(list(elegibles or []), seco=not aplicar, priorizar=True, medio=medio, ahora=ahora)
        if uso is not None and aplicar:
            uso.tras_la_pasada(lanzado, cr, ahora)
    except Exception as e:  # noqa: BLE001
        return 0, "%s: no pude mirarlo (%s)" % (NOMBRES["cloudroom"], type(e).__name__), []
    ids = [str(i) for i in lanzado.get("lanzadas") or []] if aplicar else []
    return len(ids), texto_cloudroom(lanzado, seguido, aplicado=aplicar), ids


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


def _tomar_candado() -> bool:
    """Intenta tomar el candado para ejecución exclusiva. Devuelve True si lo consiguió."""
    try:
        os.makedirs(os.path.dirname(CANDADO), exist_ok=True)
        fd = os.open(CANDADO, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        with os.fdopen(fd, "w") as f:
            f.write(str(os.getpid()))
        return True
    except FileExistsError:
        return False
    except OSError:
        return False


def _liberar_candado() -> None:
    """Libera el candado."""
    try:
        os.remove(CANDADO)
    except OSError:
        pass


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


def _leer_texto(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _colas_de_codigo(raiz=None):
    """Las colas de código vivas (para no duplicar ids ni títulos al crear encargos)."""
    from vigilante_logica import es_cola_de_codigo

    olas = os.path.join(raiz or RAIZ, "starseed_memory_root", "olas")
    salida = []
    try:
        nombres = sorted(os.listdir(olas), reverse=True)
    except OSError:
        return salida
    for nombre in nombres:
        if not es_cola_de_codigo(nombre):
            continue
        d = _leer_json(os.path.join(olas, nombre), None)
        if d is None:
            continue
        tareas = d.get("tareas", d) if isinstance(d, dict) else d
        if isinstance(tareas, list):
            salida.append((nombre, tareas))
    return salida


def _fuentes_del_plan(raiz=None):
    """PURA salvo disco (DIR1201L): planes, plan de pruebas 1201 y peticiones abiertas de Maggasukha."""
    raiz = raiz or RAIZ
    fuentes = []
    dir_planes = os.path.join(raiz, "starseed_memory_root", "planes")
    try:
        for nombre in sorted(os.listdir(dir_planes)):
            if nombre.endswith(".md"):
                fuentes.append({"nombre": nombre, "texto": _leer_texto(os.path.join(dir_planes, nombre))})
    except OSError:
        pass
    plan = os.path.join(raiz, "starseed_memory_root", "pruebas", "plan-pruebas-1201.md")
    if os.path.exists(plan):
        fuentes.append({"nombre": "plan-pruebas-1201.md", "texto": _leer_texto(plan)})
    peticiones = _leer_json(os.path.join(os.path.expanduser("~/.starseed/peticiones"), "cola.json"), None)
    if isinstance(peticiones, list) and peticiones:
        abiertas = [p for p in peticiones if isinstance(p, dict) and str(p.get("estado") or "pendiente") in
                    ("pendiente", "abierta", "nueva", "en_curso")]
        if abiertas:
            fuentes.append({"nombre": "peticiones abiertas de Maggasukha",
                            "texto": json.dumps(abiertas[:40], ensure_ascii=False)})
    return fuentes


def _ruta_cola_capacidad(ahora=None, raiz=None):
    fecha = time.strftime("%Y%m%d", time.localtime(ahora or time.time()))
    return os.path.join(raiz or RAIZ, "starseed_memory_root", "olas", "cola-capacidad-%s.json" % fecha)


def _escribir_cola_capacidad(ruta, nuevos):
    """Añade `nuevos` a la cola de capacidad del día sin duplicar ids."""
    previos = _leer_json(ruta, [])
    previos = previos if isinstance(previos, list) else []
    ids = {str(t.get("id")) for t in previos if isinstance(t, dict)}
    for t in nuevos or ():
        if isinstance(t, dict) and str(t.get("id")) not in ids:
            previos.append(t)
            ids.add(str(t.get("id")))
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(previos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _corregir_capacidad(tid, campos):
    import aprobador_automatico as AA

    AA._corregir(tid, campos)


def _pedir_al_planificador(prompt, n, segundos=600):
    """Pregunta al planificador (Antigravity en modo plan) y devuelve sus encargos."""
    import motores_director as MD

    r = MD.correr_agy_fondo(prompt, papel="directores_produccion_pruebas_capacidad", segundos=segundos)
    return parsear_encargos(getattr(r, "texto", ""))


def _medios_de_capacidad(estado_mac, tope_nube, vivos, ahora):
    """Huecos libres de Mac, nube, Cloudroom y Maggabox; lo que no se pueda medir cuenta 0."""
    medios = {
        "mac": {"libres": max(0, int((estado_mac or {}).get("tope") or 0)
                              - len((estado_mac or {}).get("ocupados") or []))},
        "nube": {"libres": max(0, int(tope_nube or 0) - int(vivos or 0))},
    }
    try:
        import cloudroom_lanzar as CRL

        registro = _leer_json(os.path.expanduser("~/.starseed/cloudroom-hilos.json"), [])
        medios["cloudroom"] = {"libres": int((CRL.ritmo(registro, ahora) or {}).get("hoy") or 0)}
    except Exception:  # noqa: BLE001
        medios["cloudroom"] = {"libres": 0}
    try:
        mb = _leer_json(os.path.expanduser("~/.starseed/maggabox-capacidad.json"), {})
        medios["maggabox"] = {"libres": int((mb or {}).get("libres") or 0)}
    except Exception:  # noqa: BLE001
        medios["maggabox"] = {"libres": 0}
    return medios


def trabajo(aplicar=False, listas=None, huecos=None, colas=None, progreso=None, ahora=None,
            cadenas=None, candidatos=None, medios=None, maximo=MAX_ENCARGOS_CAPACIDAD,
            escribir=None, corregir=None, planificador=None, raiz=None):
    """Paso `trabajo` (DIR1201L): si faltan tareas listas para los huecos, crea trabajo.

    Con `aplicar`: (1) reabre por el canal de siempre (`aprobador_automatico._corregir`) las
    cadenas atascadas; (2) pide al planificador N encargos nuevos e independientes y los deja en
    `cola-capacidad-<fecha>.json`. Sin `aplicar` solo dice lo que haría. Las dependencias de
    disco/agy se pueden inyectar (`escribir`, `corregir`, `planificador`) para probarlo sin red.
    → {"actuar", "creados", "reabiertas", "linea", "plan"}.
    """
    ahora = time.time() if ahora is None else ahora
    raiz = raiz or RAIZ
    if colas is None:
        colas = _colas_de_codigo(raiz)
    if progreso is None:
        progreso = _leer_json(os.path.join(raiz, "starseed_memory_root", "olas", "progreso.json"), {})
    tareas = {}
    for _nombre, lista in colas or ():
        for t in lista or ():
            if isinstance(t, dict) and t.get("id") and str(t["id"]) not in tareas:
                tareas[str(t["id"])] = t
    if listas is None:
        listas = contar_listas(colas, progreso)
    if huecos is None:
        huecos = huecos_de_medios(medios or {})
    if cadenas is None:
        cadenas = cadenas_atascadas(tareas, progreso)
    plan = plan_trabajo(listas, huecos, cadenas, maximo)
    if not plan["actuar"]:
        return {"actuar": False, "creados": [], "reabiertas": [], "linea": "", "plan": plan}

    reabiertas = []
    if aplicar and plan["reabrir"]:
        corregir = corregir or _corregir_capacidad
        for c in cadenas:
            if str(c.get("tid")) not in plan["reabrir"]:
                continue
            campos = {
                "estado": "pendiente",
                "quitar_dependencias": list(c.get("muertas") or []),
                "nota": "DIR1201L: cadena atascada reabierta (dependencias muertas: %s)"
                        % ", ".join(c.get("muertas") or []),
            }
            try:
                corregir(str(c["tid"]), campos)
                reabiertas.append(str(c["tid"]))
            except Exception:  # noqa: BLE001 — una reapertura fallida no frena las demás
                pass

    nuevos = []
    if plan["crear"] > 0:
        existentes = list(tareas.values())
        if candidatos is None and aplicar:
            prompt = prompt_planificador(_fuentes_del_plan(raiz), plan["crear"], existentes)
            planificador = planificador or _pedir_al_planificador
            try:
                candidatos = planificador(prompt, plan["crear"])
            except Exception:  # noqa: BLE001 — sin planificador se sigue con lo reabierto
                candidatos = []
        nuevos = encargos_nuevos(candidatos or [], existentes, plan["crear"], maximo)
        if aplicar and nuevos:
            escribir = escribir or _escribir_cola_capacidad
            try:
                escribir(_ruta_cola_capacidad(ahora, raiz), nuevos)
            except Exception:  # noqa: BLE001 — no se cuentan como creados si no se guardaron
                nuevos = []

    linea = texto_trabajo(len(nuevos) if aplicar else plan["crear"], huecos, listas,
                          reabiertas, aplicado=aplicar)
    return {"actuar": True, "creados": nuevos, "reabiertas": reabiertas, "linea": linea, "plan": plan}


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
            if estado_actual.get("en_curso"):
                ya = time.time() - _epoca(estado_actual.get("visto"))
                if ya <= RESULTADO_VIGENTE_S:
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

            # 2c · Trabajo (DIR1201L): si hay más huecos que tareas listas, crear encargos.
            # Lo hace el director de capacidad (origen «boton», cada 30 min); la autocuración
            # ligera no despierta al planificador.
            if origen == "boton":
                try:
                    medios_cap = _medios_de_capacidad(estado_mac, tope[0], vivos, ahora)
                    trabajo_res = trabajo(
                        aplicar=aplicar,
                        listas=len(estado_mac.get("listas") or []) + len(nube["clases"].get("elegibles") or []),
                        medios=medios_cap,
                        colas=_colas_de_codigo(),
                        progreso=_leer_json(os.path.join(LATIDOS, "progreso.json"), {}),
                        ahora=ahora,
                    )
                    if trabajo_res.get("linea"):
                        lineas.append(trabajo_res["linea"])
                    if trabajo_res.get("creados"):
                        hechas.append("encargos de capacidad: %s" % ", ".join(
                            str(t.get("id")) for t in trabajo_res["creados"]))
                    if trabajo_res.get("reabiertas"):
                        hechas.append("cadenas atascadas reabiertas: %s" % ", ".join(trabajo_res["reabiertas"]))
                except Exception as e:  # noqa: BLE001 — crear trabajo nunca tumba la búsqueda
                    lineas.append("Trabajo: no pude crear encargos (%s)" % type(e).__name__)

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

            sin_trabajo = (
            not (estado_mac.get("listas") or [])
            and not (nube["clases"].get("elegibles") or [])
            and not plan.get("reabrir")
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


def main(argv):
    orden = argv[1] if len(argv) > 1 else "buscar"
    if orden == "desplegar":
        runs = int(argv[argv.index("--runs") + 1]) if "--runs" in argv else 1
        trab = int(argv[argv.index("--trabajadores") + 1]) if "--trabajadores" in argv else TRABAJADORES_JOB
        desplegar(runs, trab)
        return 0
    origen = argv[argv.index("--origen") + 1] if "--origen" in argv else "boton"
    r = buscar(aplicar="--aplicar" in argv, sondear_medios="--sin-medios" not in argv,
               mac="--sin-mac" not in argv, origen=origen)
    print(json.dumps(r, ensure_ascii=False) if "--json" in argv else r["resumen"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
