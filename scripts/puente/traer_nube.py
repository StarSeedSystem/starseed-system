# -*- coding: utf-8 -*-
"""Traer a main el trabajo de la nube, y reparar (no borrar) lo que quedó a medias (2026-10-05).

Alex (18:40): «trae la nube y en vez de borrar ramas que se corrijan, arreglen y desarrollen
funcionalmente útil en su contexto con base a su propósito, a menos que sea contraproducente
por su contexto: se pregunta antes de borrar».

Lo que pasaba: cada job de GitHub Actions deja su trabajo en una rama `nube/<run>[/ola/<id>]`
del remoto, y `nube-gh.py traer` (lo único que lo trae a main) solo se corría a mano. Medido a
las 14:40: 66 ramas, con PRD1005L y PRD1005N integradas en la nube (pasaron sus puertas allí) y
fuera de main, y ~60 «salvavidas» (trabajo a medias que no pasó las puertas) sin que nadie las
mirase. La nube trabajaba y su trabajo no llegaba.

Una pasada (`revisar`), automática desde la autocuración de Genesis cada 30 min:

1. **Traer** lo que la nube integró y main no tiene: `cherry-pick` de sus commits con el cerrojo
   `integrar` (el del orquestador) y, ANTES de quedarse, las mismas puertas que un agente en la
   Mac: `tsc` y las pruebas relacionadas con lo que cambia. Si no pasan, o hay conflicto, se
   deshace (`git reset --keep`, que no toca lo que haya sin commitear) y pasa a reparar.
2. **Reparar** lo que quedó a medias (o lo que no pasó al traerlo): una tarea sucesora en
   `cola-reparar-nube.json` que CONTINÚA desde la rama —trae sus commits, comprueba que cumple
   el propósito de la tarea en el contexto de hoy, corrige y completa— y la original queda
   «sustituida» con la pista. Nunca se reparan dos veces la misma tarea ni una que la Mac esté
   escribiendo ahora mismo.
3. **Preguntar** por lo que repararlo sería contraproducente: la tarea ya está en main (otra
   rama o la Mac la hizo), se sustituyó o descartó, ya figura como hecha, o es una propuesta de
   los sueños, que espera a una persona. Esas ramas NO se tocan ni se borran: se listan en el
   Chat Director con la pregunta, una vez. Borrar solo con `borrar --ramas …`, a mano y con la
   palabra de Alex (es un push al remoto).
4. **Revisar las superadas** (2026-10-06, `revisar_ramas_nube.py`, permiso permanente de Alex:
   «borra las demás… y las próximas también»): con `--aplicar`, después de traer y reparar,
   cada rama superada sin revisar se mira frente a main; las pruebas que main no tiene se
   rescatan como tarea (regla + Jev, que solo veta perder), la rama se ARCHIVA
   (`refs/archivo/…` + paquete en `starseed_memory_root/archivo/`), se anota lo aprendido y
   solo entonces se borra del remoto. `--sin-revision` lo salta.

Decisiones PURAS (`tid_de_asunto`, `decidir`, `libre_de_su_reasignacion`, `elegir_por_tarea`,
`siguiente_id`, `tarea_reparacion`, `texto_informe`) con sus pruebas en `test_traer_nube.py`.
Una «reasignada» a un run de nube-gh espera, salvo que la rama sea de OTRO medio y ese run ya no
esté vivo según la API (o, sin dato del run, la reasignación pase de 6 h): OPS1024E, 2026-10-24.

(2026-10-25, CAP1025A) La integración se reconoce por su CUERPO («Enjambre libre v2»), no solo por un asunto
«Ola N · …»: las olas «1020U», «Rescate de las ramas de la nube» o «MetaGenesis · …» salían «a medias» y se
reparaban sin fin. `rescatar` trae, por las mismas puertas, lo que una pasada antigua reparó así.

Uso: python3 traer_nube.py [revisar] [--aplicar] [--json]
     python3 traer_nube.py rescatar [--aplicar] [--max N] [--json]   (sin --aplicar solo dice qué traería)
     python3 traer_nube.py borrar --ramas nube/1/ola/X nube/2 …   (solo con la palabra de Alex)
"""
from __future__ import annotations

import fcntl
import json
import os
import re
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import raiz_pruebas as RAIZ_PRUEBAS  # noqa: E402  # TMP1113B
import vigia_runs_nube as VR  # noqa: E402 — la misma lectura de la reasignación que el vigía
import revisor_bloqueadas_logica as RBL  # noqa: E402 — el tope de las cadenas de rescate (RESC1031A)

OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
PROGRESO = os.path.join(OLAS, "progreso.json")
COLA_REPARAR = os.path.join(OLAS, "cola-reparar-nube.json")
ESTADO = os.path.expanduser("~/.starseed/traer-nube.json")
CERROJOS = os.path.expanduser("~/.starseed/cerrojos")
PREFIJO_RAMA = "nube/"

#: Estados en que alguien DECIDIÓ que la tarea ya no se hace así: repararla sería contraproducente.
DECIDIDAS = {"sustituida", "descartada", "duplicada", "commit", "hecho", "integrada"}
#: La Mac la está escribiendo ahora, o la nube la tiene: se espera a la próxima pasada.
OCUPADAS = {"en_curso", "reasignada"}
PREFIJO_SUENOS = "cola-suenos-"
#: (SUP0111O, 2026-11-01) Lo que es un sueño se ve en la TAREA, no solo en el nombre de la cola: la tanda
#: viva de la Mac se llama `cola-suenos-2026-10-31.json` y lleva 985 tareas (84 sueños y 901 rescates,
#: olas y arreglos). Por el nombre, el trabajo de la nube de 71 tareas que no eran sueños (SUP0111H y K,
#: RTXR…, RESC…, OPS…) se archivaba como «propuesta de los sueños»: volvían a «pendiente» y a la nube.
_OLA_SUENO = re.compile(r"^\s*(sueños?|imaginaci[oó]n)\b", re.I)
_ID_SUENO = re.compile(r"^S[AP]\d")


def es_propuesta_de_suenos(tid, cola, tarea=None):
    """PURA: ¿espera a una persona como propuesta de los sueños? Solo en una cola `cola-suenos-…` y, si
    se tiene su entrada de la cola, solo si la tarea es de los sueños (su ola, `tipo: analisis` o un
    id SA/SP). Sin la entrada, como antes: basta el nombre de la cola."""
    if not str(cola or "").startswith(PREFIJO_SUENOS):
        return False
    if not isinstance(tarea, dict) or not tarea:
        return True
    return bool(_OLA_SUENO.match(str(tarea.get("ola") or "")) or tarea.get("tipo") == "analisis"
                or _ID_SUENO.match(str(tid or tarea.get("id") or "")))
#: (OPS1024E) Una reasignación a nube-gh de más de esto ya no la lleva ningún run (el job muere a las 6 h).
REASIGNADA_VIEJA_S = 6 * 3600

_ID = re.compile(r"·\s*([A-Za-z][A-Za-z0-9-]*\d[A-Za-z0-9-]*)\s*:")
#: (2026-10-25, CAP1025A) El cuerpo que el orquestador escribe en CADA integración
#: (`starseed-enjambre.py`: «<ola> · <ID>: <título>\n\nEnjambre libre v2 (opencode · …)»).
MARCA_INTEGRACION = "Enjambre libre v2"


# ── decisiones (puras) ──────────────────────────────────────────────────────────

def tid_de_asunto(asunto, cuerpo=""):
    """PURA: (tipo, id) de un commit de una rama de la nube.

    tipo: «reparto» (papeleo de la cola), «salvavidas» (trabajo del agente antes de las
    puertas), «ola» (la integración: pasó las puertas en la nube) u «otro». El id es el PRIMER
    «· ID:» con algún dígito: en «Ola 1005H · Producción: … · PRD1005L: …» es PRD1005L, no
    «Producción».

    (2026-10-25, CAP1025A, medido) El asunto de la integración empieza por el campo `ola` de la
    tarea, que ya no es siempre «Ola N» ni un número: «1020U · CLF1020Ab: …», «Rescate de las
    ramas de la nube · RTSUC1018Ed: …», «MetaGenesis · … · MGP1011-1ECCC4: …». Esas salían «otro»,
    `decidir` las tomaba por «trabajo a medias» y creaba una sucesora que heredaba los envíos de la
    cadena: 279 integraciones de la nube en ramas vivas y 966 archivadas nunca llegaron a main, y
    132 de las 292 «agotadas» del 25-10 eran trabajo que la nube YA había integrado. Manda el cuerpo
    (`cuerpo`, la marca `MARCA_INTEGRACION`); sin cuerpo, el asunto con «Ola …» o «<número>[letras] ·»."""
    a = (asunto or "").strip()
    if a.startswith("enjambre: reparto"):
        return "reparto", None
    m = _ID.search(a)
    tid = m.group(1) if m else None
    if a.startswith("salvavidas"):
        return "salvavidas", tid
    if tid and (re.match(r"^(Ola\b|\d+[A-Za-z]*\s*·)", a) or MARCA_INTEGRACION in str(cuerpo or "")):
        return "ola", tid
    return "otro", tid


#: Formato de `git log` con el cuerpo: campos con 0x1f y commits con 0x1e (un cuerpo tiene saltos de línea).
FORMATO_LOG = "%H%x1f%s%x1f%b%x1e"


def commits_de_log(texto):
    """PURA: [(sha, asunto, cuerpo)] de la salida de `git log --format=FORMATO_LOG`."""
    salida = []
    for bloque in str(texto or "").split("\x1e"):
        bloque = bloque.strip("\n")
        if "\x1f" not in bloque:
            continue
        sha, asunto, cuerpo = (bloque.split("\x1f", 2) + ["", ""])[:3]
        if sha.strip():
            salida.append((sha.strip(), asunto.strip(), cuerpo))
    return salida


def run_de_rama(rama):
    """PURA. El run de GitHub de una rama `nube/<run>[/…]`, o None si es de otro medio
    (`nube/cr-<fecha>/ola/<ID>` de Cloudroom, `nube/a1-…` del A1)."""
    partes = str(rama or "").split("/")
    return partes[1] if len(partes) > 1 and partes[0] == "nube" and partes[1].isdigit() else None


def libre_de_su_reasignacion(rama, entrada, run_vivo, ahora):
    """PURA (OPS1024E). ¿La rama llega de OTRO medio que el de una reasignación a nube-gh que ya no
    lleva nadie? → el motivo (entra en las puertas normales) o None (se espera, como siempre).

    (2026-10-24, MEDIDO) CRM1024B/C/D llegaron hechas por Cloudroom (`nube/cr-20261024/ola/…`, pruebas
    en verde) y se quedaban «esperar» para siempre porque la tarea figuraba reasignada a un run de
    nube-gh que ya había terminado. `run_vivo`: True | False | None (sin dato) del run de la nota.
    Run vivo, o la rama ES la de ese run: se espera. Sin dato del run, solo con más de 6 h."""
    if not VR.es_reasignada_a_la_nube(entrada):
        return None
    run = VR.run_de_la_nota(entrada.get("nota"))
    de_la_rama = run_de_rama(rama)
    cambio = VR.ultimo_cambio(entrada)
    vieja = cambio is not None and ahora - cambio > REASIGNADA_VIEJA_S
    if run:
        if de_la_rama == run or run_vivo is True:
            return None
        if run_vivo is False:
            return "la reasignación apuntaba al run %s de nube-gh, que ya terminó, y esta rama es de otro medio" % run
        return ("la reasignación al run %s tiene más de 6 h, GitHub no da su estado y esta rama es de otro medio"
                % run) if vieja else None
    # Sin run en la nota no se sabe cuál la lleva: una rama de un run de GitHub podría ser la suya.
    if de_la_rama is None and vieja:
        return "la reasignación a la nube tiene más de 6 h y esta rama es de otro medio"
    return None


#: (SUP1125B) Recordar el aviso de rama equivocada: una vez por hora, no en cada pasada de 30 min.
AVISO_RAMA_S = 3600


def rama_valida_para_traer(rama):
    """PURA (SUP1125B): ¿el main vivo (RAIZ) está en `main`? → (True, "") o (False, motivo).

    (Medido el 25-11) Del 24-11 18:24 al 25-11 11:40 el árbol de RAIZ estuvo en `director/commit-…`;
    `_traer` leía `git rev-parse main` (la rama, 9 commits atrás) y `_avanzar_main_ff` fallaba con
    «Not possible to fast-forward» en cada tarea y cada pasada. Si no está en `main` no se trae nada:
    `traer_nube` avanza la rama `main` y escribiría sobre otra rama. Una cabeza suelta (rama vacía)
    tampoco vale."""
    rama = str(rama or "").strip()
    if rama == "main":
        return True, ""
    donde = "la rama %s" % rama if rama else "una cabeza suelta"
    return False, ("el main vivo está en %s, no en main: no traigo nada hasta que vuelva a main "
                   "(traer_nube avanza la rama main)" % donde)


def decidir(tid, commits, en_main, estado, cola, libre=None, tarea=None):
    """PURA. Qué hacer con el trabajo de UNA tarea en UNA rama: (accion, motivo).

    accion: «traer» | «reparar» | «superada» (se pregunta antes de tocarla) | «esperar».
    `commits`: [{tipo, nuevo, vacio}] de esa tarea en la rama. `libre` (OPS1024E): el motivo de
    `libre_de_su_reasignacion`; con él, una «reasignada» no espera y entra en las puertas normales.
    `tarea` (SUP0111O): su entrada en la cola, para saber si de verdad es un sueño."""
    estado = (estado or "").lower()
    if en_main:
        return "superada", "ya está en main (la integró la Mac u otra rama)"
    if estado in DECIDIDAS:
        # (2026-10-12) «commit» que main no tiene: un director lo anotó leyendo un main a medio
        # comprobar. Si la rama trae la integración de la nube y trabajo que main no tiene, NO es
        # superada (se archivaba y se borraba: 11 tareas el 12-10): se trae, comprobada como siempre.
        trabajo_nuevo = any(x.get("nuevo") and x.get("tipo") in ("salvavidas", "ola", "otro") for x in commits)
        if (estado in ("commit", "hecho", "integrada") and trabajo_nuevo
                and any(x.get("tipo") == "ola" for x in commits)):
            return "traer", "progreso dice «%s» pero main no la tiene: se trae comprobada" % estado
        return "superada", "en progreso figura «%s»: ya se decidió por otro camino" % estado
    if es_propuesta_de_suenos(tid, cola, tarea):
        return "superada", "es una propuesta de los sueños: espera a una persona, no al enjambre"
    trabajo = [c for c in commits if c.get("tipo") in ("salvavidas", "ola", "otro")]
    if not any(c.get("nuevo") or c.get("tipo") == "ola" for c in trabajo):
        return "superada", "no aporta nada que main no tenga"
    libre = libre if estado == "reasignada" else None
    if estado in OCUPADAS and not libre:
        return "esperar", "la tarea está «%s» ahora mismo: no se le pisa el trabajo" % estado
    extra = " (%s)" % libre if libre else ""
    if any(c.get("tipo") == "ola" for c in commits):
        return "traer", "la nube la integró (pasó sus puertas) y main aún no la tiene" + extra
    return "reparar", "trabajo a medias que no pasó las puertas: se continúa desde la rama" + extra


def elegir_por_tarea(entradas):
    """PURA. Si una tarea tiene trabajo en varias ramas, una sola se trae o se repara: la que
    trae la integración y, a igualdad, la más nueva. Las demás pasan a «superada» (otra rama
    de la misma tarea). `entradas`: [{rama, tid, accion, motivo, fecha}] → misma lista."""
    mejores = {}
    for e in entradas:
        if e["accion"] not in ("traer", "reparar"):
            continue
        clave = (e["accion"] == "traer", e.get("fecha") or "")
        actual = mejores.get(e["tid"])
        if actual is None or clave > (actual["accion"] == "traer", actual.get("fecha") or ""):
            mejores[e["tid"]] = e
    salida = []
    for e in entradas:
        mejor = mejores.get(e["tid"])
        if e["accion"] in ("traer", "reparar") and mejor is not e:
            e = dict(e, accion="superada", motivo="la misma tarea tiene trabajo más útil en %s" % mejor["rama"])
        salida.append(e)
    return salida


def base_de(tid):
    """PURA: el id base de una cadena de reintentos (como `obtenerBaseId` de Genesis).
    Distingue el sufijo de rescate/derivación (`-d1`, `-d2b`, etc.) de la letra que forma parte del id."""
    t = str(tid or "")
    # 1. Quitar sufijo de rescate/derivación -d<N>[a-z]?
    m = re.match(r"^(.+?)-d\d+[a-z]?$", t)
    if m:
        t = m.group(1)
    # 2. Quitar letras sucesoras minúsculas al final (b-z precedidas por mayúscula o dígito)
    while len(t) > 1 and t[-1] in "bcdefghijklmnopqrstuvwxyz" and (t[-2].isdigit() or t[-2].isupper()):
        t = t[:-1]
    return t


def siguiente_id(tid, conocidos):
    """PURA: el siguiente sucesor libre de la cadena (`LC1004B` → `LC1004Bb`, o la letra que
    siga a la última que exista)."""
    base = base_de(tid)
    letras = [i[-1] for i in conocidos if len(i) == len(base) + 1 and i.startswith(base) and i[-1] in "bcdefghijklmnopqrstuvwxyz"]
    letra = chr(max(ord(x) for x in letras) + 1) if letras else "b"
    if letra > "z":
        letra = "z"
    return base + letra


# ── nube-ola: recuperación de trabajo de la nube que no se integró (NUB1217A) ──────

#: Prefijo de las ramas nube-ola que empuja el workflow enjambre-nube.yml
PREFIJO_NUBE_OLA = "nube-ola/"
#: Ventana de tiempo para considerar ramas recientes (48 horas en segundos)
VENTANA_NUBE_OLA_S = 48 * 3600
#: Estados en los que NO se recupera la tarea (ya decidida u ocupada)
_ESTADOS_NO_RECUPERAR = {"commit", "hecho", "integrada", "sustituida", "descartada", "duplicada", "rechazada",
                         "informe", "en_curso", "esperando_aprobacion"}


def run_de_rama(rama):
    """PURA. El run de GitHub de una rama `nube/<run>[/…]` o `nube-ola/<run>/ola/<id>`,
    o None si es de otro medio (`nube/cr-<fecha>/ola/<ID>` de Cloudroom, `nube/a1-…` del A1,
    `nube/mg-…` de la Maggabox)."""
    partes = str(rama or "").split("/")
    if len(partes) > 1 and partes[0] == "nube" and partes[1].isdigit():
        return partes[1]
    if len(partes) > 1 and partes[0] == "nube-ola" and partes[1].isdigit():
        return partes[1]
    return None


def es_rama_nube_ola(rama):
    """PURA. ¿Es una rama con formato `nube-ola/<run>/ola/<id>` válida?"""
    if not isinstance(rama, str):
        return False
    partes = rama.split("/")
    return (len(partes) == 4 and partes[0] == "nube-ola"
            and partes[1].isdigit()
            and partes[2] == "ola"
            and partes[3] != "")


def _parse_fecha(fecha):
    """PURA: convierte fecha ISO 8601 o epoch a epoch float."""
    if isinstance(fecha, (int, float)):
        return float(fecha)
    if not isinstance(fecha, str):
        return 0.0
    try:
        # ISO 8601 con zona: 2026-12-17T10:00:00+00:00 o 2026-12-17 10:00:00+00:00
        from datetime import datetime
        fecha = fecha.strip()
        if "T" in fecha:
            return datetime.fromisoformat(fecha.replace("Z", "+00:00")).timestamp()
        # Formato git: 2026-12-17 10:00:00+00:00
        return datetime.fromisoformat(fecha).timestamp()
    except (ValueError, AttributeError):
        return 0.0


#: (TRA1219A) Ventanas del inventario: nube-ola (trabajo suelto de tareas) 48 h; nube/<run> (entregas) 7 días.
HORAS_NUBE_OLA = 48
HORAS_NUBE = 7 * 24


def ref_reciente(fecha, ahora, horas):
    """PURA (TRA1219A): ¿la rama tiene un commit de las últimas `horas`? Sin fecha legible no se descarta.

    Acepta la fecha de `git for-each-ref` (`2026-12-19 03:23:45 -0600`) y las ISO de `_parse_fecha`."""
    t = _parse_fecha(fecha)
    if not t:
        try:
            from datetime import datetime
            t = datetime.strptime(str(fecha).strip(), "%Y-%m-%d %H:%M:%S %z").timestamp()
        except ValueError:
            return True
    return ahora - t <= horas * 3600


def filtrar_ramas_nube_ola_recientes(ramas, ahora, recuperadas=None):
    """PURA. De una lista de [{rama, tid, fecha, ...}], devuelve solo las de `nube-ola/`
    de las últimas 48h, una por tarea (la más nueva), saltando las ya recuperadas.
    `ramas`: lista de dicts con claves 'rama' (str), 'tid' (str), 'fecha' (epoch float o ISO str).
    `recuperadas`: set de nombres de rama ya recuperados en pasadas anteriores.
    Devuelve lista filtrada y ordenada por fecha descendente (más nueva primero)."""
    recuperadas = recuperadas or set()
    por_tid = {}
    for r in ramas:
        rama = r.get("rama")
        tid = r.get("tid")
        fecha_raw = r.get("fecha")
        if not (rama and tid and fecha_raw is not None):
            continue
        if not es_rama_nube_ola(rama):
            continue
        if rama in recuperadas:
            continue
        fecha = _parse_fecha(fecha_raw)
        if fecha == 0.0:
            continue
        if ahora - fecha > VENTANA_NUBE_OLA_S:
            continue
        actual = por_tid.get(tid)
        if actual is None or fecha > _parse_fecha(actual.get("fecha", 0)):
            por_tid[tid] = r
    # Ordenar por fecha descendente
    return sorted(por_tid.values(), key=lambda x: _parse_fecha(x.get("fecha", 0)), reverse=True)


def seleccionar_tareas_nube_ola(tareas, progreso, libre_para=None):
    """PURA. De las tareas candidatas (ya filtradas por `filtrar_ramas_nube_ola_recientes`),
    elige cuáles recuperar según su estado en `progreso`.
    Recupera si el estado NO está en _ESTADOS_NO_RECUPERAR, o si está en 'reasignada'
    y tiene `libre_para[tid]` (motivo por el que la reasignación ya no la retiene).
    Devuelve lista de dicts con: rama, tid, accion='recuperar', motivo, estado_nuevo='pendiente_aprobacion'."""
    libre_para = libre_para or {}
    salida = []
    for t in tareas:
        tid = t.get("tid")
        rama = t.get("rama")
        if not tid or not rama:
            continue
        entrada = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
        estado = (entrada.get("estado") or "").lower()
        if estado in _ESTADOS_NO_RECUPERAR:
            continue
        if estado == "reasignada" and tid not in libre_para:
            continue
        # Verificar que la rama aporta trabajo nuevo (no solo commits viejos)
        commits = t.get("commits") or []
        if not any(c.get("nuevo") or c.get("tipo") == "ola" for c in commits
                   if c.get("tipo") in ("salvavidas", "ola", "otro")):
            continue
        motivo = _NOTA_RECUPERADA + rama
        if estado == "reasignada" and tid in libre_para:
            motivo += " (reasignación liberada: %s)" % libre_para[tid]
        salida.append({
            "rama": rama,
            "tid": tid,
            "accion": "recuperar",
            "motivo": motivo,
            "estado_nuevo": "pendiente_aprobacion",
        })
    return salida


#: Nota con la que NUB1217A dejaba lo recuperado en «pendiente_aprobacion».
_NOTA_RECUPERADA = "trabajo de la nube recuperado de "


def recuperadas_en_espera(progreso):
    """PURA (NUB1222A). [(tid, rama)] de lo recuperado de `nube-ola/` que sigue en «pendiente_aprobacion».

    (Medido el 22-12) 34 tareas llevaban así desde el 20-12 y frenaban a todas las que dependen de ellas: el aprobador
    solo mira ramas locales `ola/<ID>` y se saltaba estas en silencio. Se leen del progreso, no por fecha: aunque la
    rama pase de 48 h o conste como recuperada, nadie más las recoge."""
    salida = []
    for tid, e in (progreso or {}).items():
        if (isinstance(e, dict) and e.get("estado") == "pendiente_aprobacion" and es_rama_nube_ola(e.get("rama"))
                and str(e.get("nota") or "").startswith(_NOTA_RECUPERADA)):
            salida.append((tid, e["rama"]))
    return sorted(salida)


def cierre_recuperada(entrada, sucesora):
    """PURA (NUB1222A). Campos con los que se cierra una recuperada que ya no hay que traer ni reparar, o None."""
    if entrada.get("accion") != "superada":
        return None
    if sucesora:
        return {"estado": "sustituida", "nota": "continúa como %s (traer_nube)" % sucesora}
    if str(entrada.get("motivo") or "").startswith("ya está en main"):
        return {"estado": "commit", "nota": "ya está en main (traer_nube)"}
    if str(entrada.get("motivo") or "").startswith("no aporta nada"):
        # BLQ1220N: su rama solo llevaba commits de otras tareas del mismo run; la suya sigue sin hacer.
        return {"estado": "pendiente", "nota": "su rama de la nube no traía trabajo propio: vuelve a la cola (traer_nube)"}
    return None


REPARACIONES_MAX = 3


def sucesores_en_cadena(tid, progreso):
    """PURA: los sucesores (`Xb`, `Xc`…) que ya existen en la cadena de `tid`, en orden."""
    base = base_de(tid)
    return sorted(k for k in (progreso or {}) if k != base and len(k) == len(base) + 1
                  and k.startswith(base) and k[-1] in "bcdefghijklmnopqrstuvwxyz")


#: (2026-10-25, CAP1025A) Integraciones mal leídas que se traen por pasada: cada una pasa las puertas
#: completas (tsc en el A1 ~5 min), y la pasada de la autocuración vuelve cada 30 min.
RESCATES_POR_PASADA = int(os.environ.get("STARSEED_TRAER_RESCATES") or 4)
#: Estados con los que una tarea ya no se toca: cerrada o decidida por otro camino.
_CERRADAS_RESCATE = {"commit", "hecho", "integrada", "sustituida", "descartada", "duplicada", "rechazada",
                     "informe"}
#: Alguien la está haciendo (o espera visto bueno con un trabajador ocupado): se espera a otra pasada.
_OCUPADAS_RESCATE = OCUPADAS | {"esperando_aprobacion"}


def posteriores_en_cadena(tid, progreso, nuevo=None):
    """PURA: las sucesoras de `tid` que vienen DESPUÉS de él (`X` → `Xb`, `Xc`…; `Xb` → `Xc`…), con la
    `nuevo` que anotó la reparación aunque el progreso aún no la tenga."""
    salida = {k for k in sucesores_en_cadena(tid, progreso) if k > tid}
    if nuevo:
        salida.add(str(nuevo))
    salida.discard(tid)
    return sorted(salida)


def hermanas_de_division(a, b):
    """PURA (1106): ¿`a` y `b` son partes distintas de la misma división (X-d1 y X-d2, X-d2b)? No se suceden.
    (SUP1114B) `a` también puede llevar ya su letra de reintento: X-d1c y X-d2 siguen siendo hermanas. Sin eso,
    el 14-11 traer_nube archivó RDM1113D-d1c («la cadena sigue viva en RDM1113D-d2») mientras RDM1113D-d2
    esperaba justo a d1c: su trabajo no llegó a main y la cadena se quedó rota en la raíz."""
    ma, mb = re.match(r"^(.+)-d(\d+)[b-z]*$", str(a or "")), re.match(r"^(.+)-d(\d+)", str(b or ""))
    return bool(ma and mb and ma.group(1) == mb.group(1) and ma.group(2) != mb.group(2))


def sucesora_viva(tid, progreso):
    """PURA (TRN1106A): si la cadena de `tid` tiene una sucesora viva en `progreso`, devuelve su id;
    si no, None. Una sucesora viva es: una tarea en progreso cuyo id es sucesor directo (letra b-z o -dN)
    de `tid` o de su base, y que no está en estado cerrado. También busca en la nota de `tid`
    «continúa como X» o «dividida en X, Y» (en este caso da igual el estado de la sucesora)."""
    progreso = progreso or {}
    entrada = progreso.get(tid)
    if not isinstance(entrada, dict):
        return None

    # 1. Buscar en la nota: "continúa como X" o "dividida en X, Y" (estado de la sucesora no importa)
    nota = str(entrada.get("nota") or "")
    m = re.search(r"contin[aúu]a\s+como\s+(\S+)", nota)
    if m:
        cand = m.group(1)
        if cand in progreso and isinstance(progreso[cand], dict):
            return cand
    m = re.search(r"dividida\s+en\s+(\S+)", nota)
    if m:
        cand = m.group(1).split(",")[0].strip()
        if cand in progreso and isinstance(progreso[cand], dict):
            return cand

    # 2. Buscar sucesoras directas en progreso (base + letra b-z o base + -dN) que no estén cerradas
    base = base_de(tid)
    candidatos = []
    for k, v in progreso.items():
        if not isinstance(v, dict):
            continue
        if k == tid or k == base:
            continue
        # Sucesora directa: base + una letra (Xb, Xc...) o base + -dN
        if hermanas_de_division(tid, k):  # (1106) X-d1 y X-d2 son partes de la misma división
            continue
        if k.startswith(base) and (len(k) == len(base) + 1 and k[-1] in "bcdefghijklmnopqrstuvwxyz"
                                   or k.startswith(base + "-d")):
            est = v.get("estado")
            if est not in _CERRADAS_RESCATE:
                candidatos.append(k)
    if candidatos:
        return sorted(candidatos)[0]

    return None


def decidir_rescate(tid, previa, commits, en_main, progreso, en_main_de=lambda _k: False,
                    integrada_en_nube=lambda _k: False):
    """PURA (CAP1025A). Una entrada que una pasada antigua dio por «reparada»: ¿era una integración de la
    nube que hay que traer ahora? → (accion, motivo, a_cerrar).

    accion: «traer» (se intenta con las puertas de siempre), «nunca» (no hay nada que rescatar: no se
    vuelve a mirar) o «luego» (alguien la está haciendo: se mira en otra pasada). `a_cerrar`: las
    sucesoras abiertas que la reparación creó y que, si la integración entra, ya no hacen falta.
    `integrada_en_nube(k)`: ¿la nube integró también la sucesora `k`? Entonces se trae ESA (continúa desde esta
    rama: lleva el trabajo de las dos) y esta no se trae ni la cierra. Medido el 2026-10-25: rescatar MGB1021Bc
    cerraba MGB1021Bd, cuya integración traía el catálogo que pone main en verde."""
    previa = previa or {}
    progreso = progreso or {}
    if previa.get("accion") != "reparada":
        return "nunca", "no es una reparación", []
    if not any(c.get("tipo") == "ola" for c in commits or ()):
        return "nunca", "la rama no trae la integración de la nube: sí era trabajo a medias", []
    if en_main:
        return "nunca", "ya está en main", []
    e = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
    if e.get("estado") != "sustituida" or not str(e.get("nota") or "").startswith("continúa como"):
        return "nunca", "en progreso figura «%s»: lo decidió otro camino" % (e.get("estado") or "—"), []
    posteriores = posteriores_en_cadena(tid, progreso, previa.get("nuevo"))
    for k in posteriores:
        est = (progreso.get(k) or {}).get("estado") if isinstance(progreso.get(k), dict) else None
        if est in ("commit", "hecho", "integrada") or en_main_de(k):
            return "nunca", "su sucesora %s ya llegó a main" % k, []
        if integrada_en_nube(k):
            return "nunca", "su sucesora %s también la integró la nube: se trae esa, que lleva más" % k, []
        if est in _OCUPADAS_RESCATE:
            return "luego", "su sucesora %s está «%s» ahora mismo" % (k, est), []
    a_cerrar = [k for k in posteriores
                if ((progreso.get(k) or {}).get("estado") if isinstance(progreso.get(k), dict) else None)
                not in _CERRADAS_RESCATE]
    return ("traer", "la nube la integró (cuerpo «%s») y una pasada antigua la tomó por «a medias»"
            % MARCA_INTEGRACION, a_cerrar)


def cambios_de_rescate(tid, rama, detalle, a_cerrar):
    """PURA: lo que se escribe en el progreso cuando la integración rescatada entra en main."""
    cambios = {tid: {"estado": "commit", "nota": ("traída de la nube (%s): %s · rescate CAP1025A: la nube la había "
                                                   "integrado y se tomó por «a medias»" % (rama, detalle))[:400]}}
    for k in a_cerrar or ():
        cambios[k] = {"estado": "sustituida", "sustituida_por": tid,
                      "nota": "su trabajo llegó a main con %s, traída de %s (rescate CAP1025A)" % (tid, rama)}
    return cambios


def es_rescate(tid):
    """PURA: ¿es una tarea de rescate de pruebas (`RT…`, de revisar_ramas_nube)? Mismo criterio que
    `revisar_ramas_nube.profundidad_rescate` (que cuenta los `RT` de delante)."""
    return (tid or "").startswith("RT")


#: Cierre de la reparación de una tarea normal.
CIERRE_REPARACION = "Deja tsc y las pruebas en verde, con pruebas nuevas para lo que arregles."
#: (2026-10-20) Cierre de la reparación de un RESCATE (`%s` = los archivos propios de la tarea). Su
#: prompt original ya admite `NO APLICA` (paso 4), pero «con pruebas nuevas» se lo quitaba a la
#: sucesora, y RTOPO1011T1 (cuyos casos ya estaban en main, dos veces) acabó «bloqueada» tras b, c y d.
#: HIPÓTESIS coherente con el código (no se vieron los logs de las puertas de esos intentos): el
#: cierre no dejaba salida, y además la rama final llevaba archivos de otras tareas.
#: Decir `NO APLICA` no basta, y deshacer solo la carpeta tampoco: el orquestador da una tarea por
#: «sin cambios» únicamente si `git status --porcelain` sale vacío Y la rama no lleva commits por
#: delante de main (`starseed-enjambre.py`: con `main..HEAD` > 0 y diff dice «la rama ya lleva N
#: commit(s)… salto a las puertas» y la trata como una escritura). Y el vigilante guarda un punto de
#: control de todo trabajo a medias cada ~20 s (COL1012D, `commit_salvavidas`: `git add -A` + commit en
#: `ola/<id>`), así que a los pocos segundos del `cherry-pick --no-commit` del paso 1 el trabajo de la
#: nube ya está COMMITEADO en HEAD: `reset --hard HEAD` no deshace nada (porcelain vacío, pero
#: `main..HEAD` = 1). Por eso se vuelve a `main` (`reset --hard main`, que quita también esos commits) y
#: los archivos ajenos se devuelven con `checkout main --`, no con `checkout HEAD --`.
CIERRE_REPARACION_RESCATE = (
    "Si la rama no aporta nada que main no tenga ya (con ese nombre o con otro), responde "
    "`NO APLICA: <motivo>` y para: no inventes trabajo. ANTES de responderlo, deshaz todo lo que trajo "
    "el paso 1 con `git reset -q --hard main` (vuelve a main: borra los archivos preparados y también "
    "los commits de punto de control que el vigilante ya haya hecho con ese trabajo; `reset --hard "
    "HEAD` no basta) y comprueba DOS cosas: que `git status --porcelain` no imprime nada y que `git "
    "rev-list --count main..HEAD` da 0. El orquestador solo da la tarea por «sin cambios» con las dos; "
    "si queda algo preparado o la rama lleva commits por delante de main, la trata como una escritura, "
    "la pasa por las puertas y vuelve a pedir reparación.\n"
    "Si aporta algo, déjalo con tsc y las pruebas en verde y quédate solo con los archivos de esta "
    "tarea (%s): el paso 1 puede traer los de otra tarea (el «Archivos que tocó» de arriba es de la "
    "rama, no de la tarea); devuélvelos a como estaban en main (`git rm -rqf --ignore-unmatch -- "
    "<ruta>` si eran nuevos, `git checkout main -- <ruta>` si ya existían; no `git checkout HEAD`: "
    "el punto de control ya puede llevar la versión de la nube)."
)


def tarea_reparacion(original, nuevo_id, rama, shas, archivos, motivo):
    """PURA: la sucesora que continúa desde la rama de la nube."""
    t = {k: v for k, v in (original or {}).items()
         if k not in ("estado", "nota", "motivo", "modelo", "rama_nube", "origen")}
    prompt = str(t.get("prompt") or "").split("\n## CONTINÚA DESDE LA NUBE")[0].rstrip()
    ref = "refs/remotes/origin/%s" % rama
    cierre = (CIERRE_REPARACION_RESCATE % (", ".join(str(a) for a in t.get("archivos") or []) or "—")
              if es_rescate(nuevo_id) else CIERRE_REPARACION)
    t.update(
        id=nuevo_id,
        origen="nube-reparar",
        rama_nube=rama,
        prompt=(
            "%s\n\n## CONTINÚA DESDE LA NUBE (rama `%s`)\n"
            "Un agente de la nube ya avanzó esta tarea (%s). No empieces de cero:\n"
            "1. Trae su trabajo a tu carpeta: `git fetch -q origin \"+refs/heads/%s:%s\"` y "
            "`git cherry-pick --no-commit %s`. Si hay conflictos (por ejemplo «add/add»: el archivo "
            "ya existe en main), mira la versión de la nube con `git show <sha>:<archivo>`, "
            "combínala A MANO con lo que main tiene hoy y deja el índice limpio (`git add` de cada "
            "archivo resuelto; `git status` sin «AA»/«UU»). Nunca `git checkout --theirs -- .`: "
            "pisaría lo que main ya tiene.\n"
            "2. Comprueba que cumple el PROPÓSITO de la tarea (arriba) en el contexto de hoy: "
            "corrige lo que falle, completa lo que falte y quita lo que sobre o ya no encaje.\n"
            "3. Archivos que tocó: %s.\n"
            "%s"
        ) % (prompt, rama, motivo, rama, ref, " ".join(shas), ", ".join(archivos) or "—", cierre),
    )
    return t


def texto_informe(traidas, reparadas, superadas_nuevas, esperando, recuperadas=None):
    """PURA: el parte para el Chat Director (vacío si no pasó nada nuevo)."""
    partes = []
    if traidas:
        partes.append("Traído a main desde la nube (tsc y pruebas relacionadas en verde en la Mac): %s."
                      % ", ".join("%s (%s)" % (t["tid"], t["rama"]) for t in traidas))
    if recuperadas:
        partes.append("Recuperado de nube-ola y puesto en «pendiente_aprobacion» para que el aprobador lo decida: %s."
                      % ", ".join("%s (%s)" % (r["tid"], r["rama"]) for r in recuperadas))
    if reparadas:
        partes.append("A reparar desde su rama, como tarea sucesora: %s."
                      % ", ".join("%s → %s (%s)" % (r["tid"], r["nuevo"], r["motivo"]) for r in reparadas))
    if esperando:
        unicas = {}
        for e in esperando:
            unicas.setdefault(e["tid"], e["motivo"])
        partes.append("Esperan a la próxima pasada: %s."
                      % ", ".join("%s (%s)" % kv for kv in unicas.items()))
    if superadas_nuevas:
        # Agrupadas por tarea y motivo: 60 ramas se leen como una veintena de líneas.
        grupos = {}
        for s in superadas_nuevas:
            grupos.setdefault((s["tid"] or "?", s["motivo"]), []).append(s["rama"])
        lineas = ["- %s · %s (%s)" % (tid, motivo, ", ".join(ramas) if len(ramas) <= 2 else "%d ramas: %s…" % (len(ramas), ramas[0]))
                  for (tid, motivo), ramas in grupos.items()]
        partes.append("No las toco ni las borro: repararlas sería contraproducente. ¿Las borro del "
                      "remoto? (solo con tu palabra)\n" + "\n".join(lineas))
    return "\n".join(partes)


# ── la máquina ──────────────────────────────────────────────────────────────────

def _reintentar_index_lock(ejecutar):
    """Repite Git solo si falló por index.lock; nunca intenta quitarlo."""
    for intento in range(61):
        rc, salida = ejecutar()
        if rc == 0 or "index.lock" not in salida or intento == 60:
            return rc, salida
        time.sleep(1)


def _git(args, timeout=120):
    try:
        def ejecutar():
            r = subprocess.run(["git", *args], cwd=RAIZ, capture_output=True, text=True, timeout=timeout)
            return r.returncode, (r.stdout or "") + (r.stderr or "")

        return _reintentar_index_lock(ejecutar)
    except Exception as e:  # noqa: BLE001
        return 1, "%s: %s" % (type(e).__name__, e)


def _avanzar_main_ff(destino):
    """El `merge --ff-only` de main que no deja main a medias si muere en un cerrojo (SUP0811B, ver
    `ff_seguro`): el 07-11 el del orquestador dejó dos archivos sin commit y esta misma traída se quedó
    unas 5 h en «no pude avanzar main: Your local changes … would be overwritten by merge»."""
    try:
        import ff_seguro
    except Exception:  # noqa: BLE001
        return _git(["merge", "--ff-only", "-q", destino], timeout=120)
    return ff_seguro.avanzar_ff(RAIZ, destino, extra=("-q",),
                                git=lambda _raiz, args, timeout=120: _git(args, timeout=timeout))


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


class _Cerrojo:
    """flock con espera acotada (el mismo archivo que usan el orquestador y commit-seguro)."""

    def __init__(self, nombre, espera_s):
        self.ruta = os.path.join(CERROJOS, nombre + ".lock")
        self.espera_s = espera_s
        self.f = None

    def __enter__(self):
        os.makedirs(CERROJOS, exist_ok=True)
        self.f = open(self.ruta, "a")
        t0 = time.time()
        while True:
            try:
                fcntl.flock(self.f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return self
            except BlockingIOError:
                if time.time() - t0 >= self.espera_s:
                    self.f.close()
                    self.f = None
                    raise TimeoutError("cerrojo %s ocupado" % self.ruta)
                time.sleep(2)

    def __exit__(self, *exc):
        if self.f:
            try:
                fcntl.flock(self.f, fcntl.LOCK_UN)
            finally:
                self.f.close()


def _colas_por_id():
    """{id: (nombre de la cola, tarea)} de las colas fuente (las vivas y colas-fuente/)."""
    import glob

    salida = {}
    rutas = sorted(glob.glob(os.path.join(OLAS, "cola-*.json")), key=os.path.getmtime, reverse=True)
    rutas += glob.glob(os.path.join(RAIZ, "starseed_memory_root", "colas-fuente", "cola-*.json"))
    rutas += sorted(glob.glob(os.path.join(RAIZ, "enjambre", "colas", "cola-nube-*.json")), reverse=True)
    for ruta in rutas:
        nombre = os.path.basename(ruta)
        d = _leer_json(ruta, [])
        tareas = d.get("tareas", d) if isinstance(d, dict) else d
        for t in tareas if isinstance(tareas, list) else []:
            if isinstance(t, dict) and t.get("id"):
                tid = str(t["id"])
                # La cola auto o nube es copia: manda la fuente; se queda la primera que no lo es.
                if tid not in salida or salida[tid][0].startswith(("cola-auto-", "cola-nube-")):
                    salida[tid] = (nombre, t)
    return salida


def dueno_de_sueltos(rama, por_tid):
    """PURA: a qué tarea pertenecen los commits sin id de una rama, o None si a ninguna.

    (ALM1125H2) La Maggabox entrega por `nube/mg-<fecha>-<hora>-<ID>` (la cola entera, sin id, cae a
    sus commits, como la del A1). Se lee el id de las dos igual.
    (2026-10-12) Las ramas del A1 se llaman `nube/a1-<fecha>-<hora>-<ID>` (no `…/ola/<ID>`) y la
    rama de la cola entera (`nube/a1-<fecha>-<hora>`) a veces solo trae «chore(memoria): aprendizaje de
    la ola …», que no es de ninguna tarea. Antes eso daba una fila con id None y `traer_nube` moría
    en `base_de(None)` en CADA pasada (74 veces desde el 11-10 01:02 UTC): nada de la nube ni del A1
    se reparaba y el trabajo del A1 no llegaba a main.
    (NUB1217A) También maneja ramas `nube-ola/<run>/ola/<ID>`."""
    m = re.search(r"/ola/([^/]+)$", rama) or re.search(
        r"^nube/(?:a1|mg)-\d{8}-\d{6}-([A-Za-z0-9][A-Za-z0-9-]*)$", rama)
    if m:
        return m.group(1)
    return next(iter(por_tid), None)


def inventario_nube_ola():
    """[{rama, tid, commits:[{sha, asunto, tipo, nuevo, vacio, archivos}], fecha}] de las ramas
    nube-ola/* del remoto con algo que main no tenga. Solo ramas de las últimas 48h."""
    try:
        import sin_red_en_pruebas as SIN_RED
        en_pruebas = SIN_RED.en_pruebas()
    except Exception:
        en_pruebas = False
    if not en_pruebas:
        _git(["fetch", "-q", "origin", "+refs/heads/nube-ola/*:refs/remotes/origin/nube-ola/*"], timeout=300)
    _, salida = _git(["for-each-ref", "--format=%(refname:short)|%(committerdate:iso8601)",
                      "refs/remotes/origin/nube-ola/"])
    filas = []
    ahora = time.time()
    for linea in salida.splitlines():
        if "|" not in linea:
            continue
        ref, fecha = linea.split("|", 1)
        # (TRA1219A) Antes se leían las 11 781 ramas (git cherry + log + diff-tree cada una): horas por pasada.
        if not ref_reciente(fecha.strip(), ahora, HORAS_NUBE_OLA):
            continue
        filas += filas_de_ref(ref, ref.replace("origin/", "", 1), fecha.strip())
    return filas


def inventario():
    """[{rama, tid, commits:[{sha, asunto, tipo, nuevo, vacio, archivos}], fecha}] de las ramas
    nube/* del remoto con algo que main no tenga."""
    _git(["fetch", "-q", "origin", "+refs/heads/nube/*:refs/remotes/origin/nube/*"], timeout=300)
    _, salida = _git(["for-each-ref", "--format=%(refname:short)|%(committerdate:iso8601)",
                      "refs/remotes/origin/nube/"])
    filas = []
    ahora = time.time()
    for linea in salida.splitlines():
        if "|" not in linea:
            continue
        ref, fecha = linea.split("|", 1)
        if not ref_reciente(fecha.strip(), ahora, HORAS_NUBE):  # (TRA1219A) 2 379 ramas nube/*: solo las de 7 días
            continue
        filas += filas_de_ref(ref, ref.replace("origin/", "", 1), fecha.strip())
    return filas


def filas_de_ref(ref, rama, fecha=""):
    """[{rama, tid, commits, fecha}] de UNA ref (viva `origin/nube/…` o archivada `refs/archivo/nube/…`)
    con lo que main no tiene. La misma lectura para `inventario` y para el rescate (CAP1025A)."""
    _, cherry = _git(["cherry", "main", ref])
    nuevos = {l[2:].strip() for l in cherry.splitlines() if l.startswith("+ ")}
    _, log = _git(["log", "--reverse", "--format=" + FORMATO_LOG, "main.." + ref])
    por_tid = {}
    for sha, asunto, cuerpo in commits_de_log(log):
        tipo, tid = tid_de_asunto(asunto, cuerpo)
        if tipo == "reparto":
            continue
        _, nombres = _git(["diff-tree", "--no-commit-id", "--name-only", "-r", sha])
        archivos = [n for n in nombres.splitlines() if n.strip()]
        por_tid.setdefault(tid, []).append({"sha": sha, "asunto": asunto, "tipo": tipo,
                                             "nuevo": sha in nuevos, "vacio": not archivos,
                                             "archivos": archivos})
    # Lo que no lleva id propio (un arreglo suelto en la rama de una tarea) va con esa tarea.
    sueltos = por_tid.pop(None, [])
    if sueltos:
        dueno = dueno_de_sueltos(rama, por_tid)
        if dueno:
            por_tid.setdefault(dueno, []).extend(sueltos)
    return [{"rama": rama, "tid": tid, "commits": commits, "fecha": fecha} for tid, commits in por_tid.items()]


def _progreso():
    p = _leer_json(PROGRESO, {})
    return p if isinstance(p, dict) else {}


def _progreso_para_escribir():
    """(SUP1207A) El progreso ENTERO, o `guardia_progreso.ProgresoIlegible`: la lectura de quien va a escribir."""
    import guardia_progreso

    return guardia_progreso.leer_para_escribir(PROGRESO)


def _actualizar_progreso(cambios):
    """Aplica {tid: {campos}} a progreso.json con el cerrojo de progreso y escritura atómica.

    (SUP1207A) Con `_progreso()` una lectura fallida era {} y aquí se escribía SOLO lo cambiado: el 06-12 se
    borraron así más de 8 000 tareas. Ahora lanza `ProgresoIlegible` (un TimeoutError) y no escribe."""
    with _Cerrojo("progreso", 60):
        p = _progreso_para_escribir()
        for tid, campos in cambios.items():
            entrada = dict(p.get(tid) or {}) if isinstance(p.get(tid), dict) else {}
            entrada.update(campos)
            p[tid] = entrada
        _escribir_json(PROGRESO, p)


#: Carpeta donde se comprueba lo que llega de la nube ANTES de tocar main (ver `_traer`).
CARPETA_COMPROBAR = os.path.join(os.path.dirname(RAIZ), "starseed-wt", "_traer")

#: (SUP0411F) Plazo del `worktree add` de esa carpeta (antes 300 s). El 04-11, con la Mac a carga 50–60, el
#: checkout de los ~8 300 archivos pasó de 300 s y RTXR1010AMb-d1 se quedó fuera de main con su trabajo de la
#: nube ya en verde («no pude preparar la carpeta de comprobación: TimeoutExpired»). Cada pasada empieza de cero
#: (`_soltar_carpeta`), así que el plazo ha de bastar para el checkout entero.
PLAZO_CARPETA_S = int(os.environ.get("STARSEED_TRAER_CARPETA_S", "900"))

#: tsc con memoria propia y sin revisar las librerías (como la puerta del orquestador y tsc-turno.sh).
#: (2026-10-12) Sin esto `npx tsc --noEmit` moría en la Mac de 8 GB con «JavaScript heap out of memory»
#: (el registro solo enseñaba `node::LoadEnvironment…`) y TODO lo que traía la nube iba a «reparar».
ORDEN_TSC = ["npx", "tsc", "--noEmit", "--skipLibCheck"]
MEMORIA_TSC = "--max-old-space-size=3072"
_SENALES_MEDIO = ("heap out of memory", "FATAL ERROR", "node::LoadEnvironment", "se pasó de", "Killed",
                  "ENOMEM", "another git process", "index.lock", "la Mac no tiene memoria",
                  # (CAP1026N) comprobándose en GitHub: el veredicto llega en la próxima pasada.
                  "comprobándose en GitHub", "GitHub: no pude")


def presion_memoria():
    """Nivel de presión de memoria del núcleo de macOS (1 normal, 2 aviso, 4 crítico); 0 si no se sabe."""
    try:
        r = subprocess.run(["sysctl", "-n", "kern.memorystatus_vm_pressure_level"],
                           capture_output=True, text=True, timeout=5)
        return int((r.stdout or "0").strip() or 0)
    except Exception:  # noqa: BLE001 — fuera de macOS no hay dato
        return 0


def tsc_cabe_aqui(nivel):
    """PURA. ¿Se puede lanzar aquí un tsc completo (~3 GB)? No con la presión en aviso o peor.

    (2026-10-13, medido) Con la presión en 2, 108 MB libres y el compresor en 2,7 GB, el tsc de
    traer (763 MB y subiendo) dejó Genesis sin responder: /api/mando/estado pasaba de 50 s y
    MetaGenesis «no carga». Esperar a la próxima pasada es un fallo del medio, no de la tarea."""
    return int(nivel or 0) < 2


def es_fallo_del_medio(detalle):
    """PURA: ¿el fallo es de la máquina (memoria, tiempo, cerrojo), no del trabajo de la tarea?
    Un fallo del medio no crea una sucesora: se reintenta en la próxima pasada."""
    return any(s in str(detalle or "") for s in _SENALES_MEDIO)


def archivos_ts(cambiados):
    """PURA: lo que obliga a pasar tsc (código TS o la configuración que lo cambia)."""
    return [c for c in cambiados or () if re.search(r"\.(ts|tsx|mts|cts)$", c)
            or os.path.basename(c) in ("tsconfig.json", "package.json", "package-lock.json")]


def reaplicable(propios, de_main):
    """PURA: ¿lo comprobado sobre el main de antes sigue valiendo sobre el de ahora? Sí si main no
    tocó ninguno de nuestros archivos y no hay TS en los dos lados (los tipos cruzan archivos)."""
    if set(propios) & set(de_main):
        return False
    return not (archivos_ts(propios) and archivos_ts(de_main))


def pruebas_python(cambiados, existe=os.path.exists):
    """PURA (con `existe` inyectable): pruebas del puente que tocan lo que llega: las propias
    `test_*.py` cambiadas y la hermana `test_<módulo>.py` de cada módulo cambiado."""
    salida = []
    for c in cambiados or ():
        if not (c.startswith("scripts/") and c.endswith(".py")):
            continue
        carpeta, nombre = os.path.split(c)
        cand = c if nombre.startswith("test_") else os.path.join(carpeta, "test_" + nombre)
        if cand not in salida and existe(cand):
            salida.append(cand)
    return salida


def _correr_en(cwd, orden, timeout, memoria=None):
    import publicar

    env = publicar.entorno()
    if memoria:
        env = dict(env, NODE_OPTIONS=memoria)
    # SEG1130G: una corrida de pruebas de la nube tampoco toca GitHub ni hace `git push`.
    sin_red = None
    try:
        import sin_red_en_pruebas as SIN_RED

        if SIN_RED.es_orden_de_pruebas(orden):
            sin_red = SIN_RED
            env = SIN_RED.entorno_sin_red(env)
    except Exception:  # noqa: BLE001 — sin el módulo, la corrida sigue como antes
        sin_red = None
    try:
        # TMP1113B: raíz temporal propia por orden de pruebas, quitada al acabar.
        r = RAIZ_PRUEBAS.correr_con_raiz(orden, env=env, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return r.returncode, ((r.stdout or "") + (r.stderr or ""))[-4000:]
    except subprocess.TimeoutExpired:
        return 124, "se pasó de %d s sin terminar" % timeout
    except Exception as e:  # noqa: BLE001
        return 1, "%s: %s" % (type(e).__name__, e)
    finally:
        if sin_red is not None:
            sin_red.limpiar_entorno_sin_red(env)


def _git_en(cwd, args, timeout=120):
    try:
        r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except Exception as e:  # noqa: BLE001
        return 1, "%s: %s" % (type(e).__name__, e)


def _lectoras_nativas(cwd, cambiados, listar=None, leer=None):
    """Pruebas TS que leen como texto algún archivo tocado que no es TS (contrato-rust, inventario-nativo…).
    `listar()` por defecto: `git ls-files -z -- src` en `cwd`; `leer(ruta)`: el archivo dentro de `cwd`.
    Sin el módulo `alcance_pruebas` devuelve [] (la puerta nativa sigue con rustfmt): traer_nube no se cae por esto."""
    try:
        import alcance_pruebas
    except Exception:  # noqa: BLE001
        return []

    if listar is None:
        def listar():
            rc, salida = _git_en(cwd, ["ls-files", "-z", "--", "src"])
            if rc != 0:
                return []
            return [r for r in salida.split("\0") if r.endswith((".test.ts", ".test.tsx"))]
    if leer is None:
        def leer(ruta):
            try:
                with open(os.path.join(cwd, ruta), encoding="utf-8", errors="replace") as f:
                    return f.read()
            except OSError:
                return None
    return alcance_pruebas.lectoras_de_texto(cambiados, listar, leer)


def _puerta_nativa(cwd, cambiados, correr=None, listar=None, leer=None, lectoras=None):
    """Puerta barata para lo que la tarea tocó en `native/`. (ok, detalle). NUNCA llama a cargo.

    (SUP1205G) Por qué: aquí corría `cargo check --no-default-features --target linux` en la carpeta de
    comprobación (raíz del repo, SIN Cargo.toml; y `linux` ni es un triple válido). Fallaba SIEMPRE:
    118 veces «could not find `Cargo.toml`» en /tmp/starseed-traer-nube.log desde ENJ1126A (26-11), y cada
    tarea nativa rebotaba a «reparar» → tarea sucesora → rebote otra vez. Compilar Tauri en la Mac no es
    opción (target compartido vacío, poco disco, swap lleno); eso lo compila el CI en GitHub. Lo que sí
    cazamos barato es el fallo real del 05-12 (NEU1125A-d1bs: se quitó un comando de build.rs/lib.rs
    mientras puente.ts y las capabilities lo seguían usando):
      1. sintaxis: `rustfmt --edition 2021 --emit stdout` de cada .rs tocado (solo analiza; si no está
         instalado se omite y se dice);
      2. las pruebas TS que LEEN esos archivos como texto (`alcance_pruebas.lectoras_de_texto`).
    `correr(cwd, orden, timeout)` → (rc, salida): inyectable para probar sin ejecutar nada."""
    correr = correr or _correr_en
    if not [c for c in cambiados if c.startswith("native/")]:
        return True, "sin cambios en native/"
    notas = []
    rs = [c for c in cambiados if c.startswith("native/") and c.endswith(".rs")
          and os.path.exists(os.path.join(cwd, c))]
    for ruta in rs:
        rc, salida = correr(cwd, ["rustfmt", "--edition", "2021", "--emit", "stdout", ruta], 120)
        if rc == 127 or (rc == 1 and "FileNotFoundError" in (salida or "")):
            notas.append("rustfmt no está instalado: sintaxis de .rs sin comprobar")
            break
        if rc != 0:
            return False, "rustfmt no analiza %s: %s" % (ruta, (salida or "")[-600:])
    if lectoras is None:
        lectoras = _lectoras_nativas(cwd, cambiados, listar, leer)
    if lectoras:
        rc, salida = correr(cwd, ["npx", "vitest", "run", "--maxWorkers=2", "--minWorkers=1", *lectoras], 1200)
        if rc != 0:
            return False, "pruebas que leen lo nativo: " + (salida or "")[-600:]
        time.sleep(3)  # evitar sobrecarga de memoria entre procesos
    return True, "native/ en verde (%d .rs, %d pruebas lectoras)%s" % (len(rs), len(lectoras), "; " + "; ".join(notas) if notas else "")


def _puertas(base_sha, shas, cambiados, cwd=None):
    """First try to check on A1, if A1 is busy or not responding, fall back to local check.
    tsc (solo si cambió TS) + pruebas relacionadas de TS y del puente, con el turno de las puertas,
    en la carpeta `cwd`. (ok, detalle)."""
    # Con TS, primero el A1 (TRA1012A). (2026-10-13) Aquí ponía `traer_nube.archivos_ts` y
    # `from . import comprobar_en_a1` DENTRO de este mismo módulo, que corre como guion: NameError
    # en cada tarea con TS y traer_nube caído otra vez (§15 de metagenesis.md). El A1 es un extra: si
    # su comprobación falla por lo que sea, se comprueba aquí.
    # (2026-10-13) Al A1 se le manda la carpeta `cwd` (HEAD ya cherry-pickeado): lo empaqueta
    # sobre el main de la Mac que el A1 ya tiene y lo comprueba en un clon aparte.
    if archivos_ts(cambiados):
        # (2026-10-26, CAP1026N) Primero GitHub: un runner de 16 GB pasa el tsc en minutos; la Mac (8 GB) y el A1
        # (con su enjambre y su guardián) ya no podían y main estuvo 7 h quieto con 25 tareas de la nube esperando.
        # Es asíncrono: «comprobándose en GitHub» es un fallo del medio (próxima pasada) y entonces no se gasta
        # memoria de nadie más; si GitHub no está (None) o no pudo subir la rama, se sigue como antes.
        try:
            if DIRECTORIO not in sys.path:
                sys.path.insert(0, DIRECTORIO)
            import comprobar_en_github

            gh = comprobar_en_github.comprobar(base_sha, shas, cambiados, cwd=cwd)
        except Exception as e:  # noqa: BLE001
            gh = (False, "GitHub: no pude comprobar (%s)" % type(e).__name__, True)
        if gh is not None:
            ok, detalle, del_medio = gh
            if not del_medio:
                return ok, detalle
            if "comprobándose en GitHub" in detalle:
                return False, detalle
        motivo_a1 = ""
        try:
            if DIRECTORIO not in sys.path:
                sys.path.insert(0, DIRECTORIO)
            import comprobar_en_a1

            ok, detalle, del_medio = comprobar_en_a1.comprobar(base_sha, shas, cambiados, timeout=900, cwd=cwd)
            if not del_medio:
                return ok, detalle
            motivo_a1 = detalle
        except Exception as e:  # noqa: BLE001
            motivo_a1 = "A1: %s" % type(e).__name__
        if not tsc_cabe_aqui(presion_memoria()):
            return False, ("la Mac no tiene memoria para un tsc completo ahora (presión en aviso): en la próxima pasada"
                           + (" (%s)" % motivo_a1[:160] if motivo_a1 else ""))

    # Local check (original logic)
    import contextlib

    import turno_pesado

    cwd = cwd or RAIZ
    codigo_ts = [c for c in cambiados if c.startswith("src/") and re.search(r"\.(ts|tsx)$", c)]
    # El turno de la máquina (uno pesado a la vez) solo hace falta para tsc y vitest; unas pocas
    # pruebas del puente en Python no esperan detrás de un tsc de 15 min de otra tarea.
    if not (archivos_ts(cambiados) or codigo_ts):
        turno_pesado.esperar_ronda(nombre="las pruebas del puente")     # RON1112C: sin turno, pero sin ronda tampoco
    # (SUP1205G) Si hay pruebas que leen lo nativo, también corren con turno (vitest).
    nativos = any(c.startswith("native/") for c in cambiados)
    lectoras_nativas = _lectoras_nativas(cwd, cambiados) if nativos else []
    turno = (turno_pesado.turno() if (archivos_ts(cambiados) or codigo_ts or lectoras_nativas)
             else contextlib.nullcontext())
    with turno:
        if archivos_ts(cambiados):
            rc, salida = _correr_en(cwd, ORDEN_TSC, 1800, MEMORIA_TSC)
            if rc != 0:
                return False, "tsc: " + salida[-600:]
            time.sleep(3)  # evitar sobrecarga de memoria entre procesos
        codigo = [c for c in cambiados if c.startswith("src/") and re.search(r"\.(ts|tsx)$", c)]
        if codigo:
            rc, salida = _correr_en(cwd, ["npx", "vitest", "related", "--run", "--maxWorkers=2",
                                           "--minWorkers=1", "--passWithNoTests", *codigo], 1200)
            if rc != 0:
                return False, "pruebas: " + salida[-600:]
            time.sleep(3)  # evitar sobrecarga de memoria entre procesos
        py = pruebas_python(cambiados, lambda r: os.path.exists(os.path.join(cwd, r)))
        if py:
            rc, salida = _correr_en(cwd, [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", *py], 900)
            if rc not in (0, 5):  # 5 = no encontró pruebas
                return False, "pruebas del puente: " + salida[-600:]
            time.sleep(3)  # evitar sobrecarga de memoria entre procesos
        if nativos:
            ok, detalle = _puerta_nativa(cwd, cambiados, _correr_en, lectoras=lectoras_nativas)
            if not ok:
                return False, detalle

    return True, "tsc y pruebas relacionadas en verde"


def _soltar_carpeta(wt):
    """Quita la carpeta de comprobación y su registro en git, también si quedó BLOQUEADA.

    (SUP0211A) Un `worktree add` cortado (su tope de 300 s con la Mac ahogada) deja el worktree
    bloqueado con motivo «initializing». Con un solo `--force` git no quita uno bloqueado, el rmtree
    lo dejaba «missing but locked», `prune` no poda los bloqueados y cada `add` de esa tarea fallaba
    en todas las pasadas («no pude preparar la carpeta de comprobación»: el 01-11, HFR1018H, HFR1018I,
    VZF1015T, XR1010Q, IND1029G y RTBLD1025B-d3-d1). `--force` dos veces sí lo quita, exista la
    carpeta o no. La carpeta es de esta tarea y de esta pasada (traer_nube no corre dos a la vez)."""
    import shutil

    _git(["worktree", "remove", "--force", "--force", wt])
    shutil.rmtree(wt, ignore_errors=True)
    _git(["worktree", "prune"])


def _traer(fila, espera_integrar_s=60):
    """Trae la tarea a main SIN tocar main hasta que pasa. (ok, detalle, del_medio).

    (2026-10-12) Antes se hacía cherry-pick EN main y, si no pasaba, `reset --keep`: main subía y
    bajaba cada 30 min (16 veces el 12-10), el revisor de bloqueadas leía `git log main` en ese hueco
    y daba por integradas tareas que no lo estaban (COL1012A, COL1012B…), y las carpetas de tareas
    nuevas nacían con commits sin comprobar. Ahora se comprueba en una carpeta aparte y main solo
    avanza (fast-forward) si todo pasa y nadie lo movió mientras tanto."""
    import shutil

    _, orig = _git(["rev-parse", "main"])
    orig = orig.strip()
    shas = [c["sha"] for c in fila["commits"] if c["nuevo"] or (c["tipo"] == "ola" and c["vacio"])]
    wt = os.path.join(CARPETA_COMPROBAR, re.sub(r"[^A-Za-z0-9._-]", "-", str(fila["tid"])))
    _soltar_carpeta(wt)
    os.makedirs(CARPETA_COMPROBAR, exist_ok=True)
    rc, salida = _git(["worktree", "add", "-q", "--detach", wt, orig], timeout=PLAZO_CARPETA_S)
    if rc != 0:
        return False, "no pude preparar la carpeta de comprobación: " + salida.strip()[-200:], True
    try:
        nm = os.path.join(RAIZ, "node_modules")
        if os.path.isdir(nm) and not os.path.exists(os.path.join(wt, "node_modules")):
            os.symlink(nm, os.path.join(wt, "node_modules"))
        rc, salida = _git_en(wt, ["-c", "core.hooksPath=/dev/null", "cherry-pick", "--allow-empty",
                                  "--keep-redundant-commits", *shas], timeout=300)
        if rc != 0:
            _git_en(wt, ["cherry-pick", "--abort"])
            return False, "conflicto al traerla sobre el main de hoy: " + salida.strip()[-300:], es_fallo_del_medio(salida)
        _, cambiados = _git_en(wt, ["diff", "--name-only", orig, "HEAD"])
        cambiados_list = [c for c in cambiados.splitlines() if c.strip()]
        ok, detalle = _puertas(base_sha=orig, shas=shas, cambiados=cambiados_list, cwd=wt)
        if not ok:
            donde = "no pasa " if detalle.startswith(("en el A1", "en GitHub", "comprobándose en GitHub")) else "en la Mac no pasa: "
            return False, donde + detalle, es_fallo_del_medio(detalle)
        propios = [c for c in cambiados.splitlines() if c.strip()]
        _, nuevo = _git_en(wt, ["rev-parse", "HEAD"])
        try:
            with _Cerrojo("integrar", espera_integrar_s):
                _, actual = _git(["rev-parse", "main"])
                actual = actual.strip()
                if actual != orig:
                    # main avanzó mientras se comprobaba (el orquestador integró otra tarea). Si lo nuevo de
                    # main no toca nuestros archivos y no mezcla TS con TS, lo comprobado sigue valiendo:
                    # se reaplica encima en segundos. Si no, se reintenta en la próxima pasada.
                    _, de_main = _git(["diff", "--name-only", orig, actual])
                    de_main = [c for c in de_main.splitlines() if c.strip()]
                    if not reaplicable(propios, de_main):
                        return False, "main avanzó mientras se comprobaba y toca lo mismo: se reintenta", True
                    _git_en(wt, ["reset", "-q", "--hard", actual])
                    rc, salida = _git_en(wt, ["-c", "core.hooksPath=/dev/null", "cherry-pick", "--allow-empty",
                                              "--keep-redundant-commits", *shas], timeout=300)
                    if rc != 0:
                        _git_en(wt, ["cherry-pick", "--abort"])
                        return False, "main avanzó mientras se comprobaba y no se reaplica limpio: se reintenta", True
                    _, nuevo = _git_en(wt, ["rev-parse", "HEAD"])
                rc, salida = _avanzar_main_ff(nuevo.strip())
        except TimeoutError:
            return False, "main ocupado (publicación o integración): se reintenta en la próxima pasada", True
        if rc != 0:
            return False, "no pude avanzar main: " + salida.strip()[-200:], True
        return True, detalle, False
    finally:
        _soltar_carpeta(wt)


def _crear_reparacion(fila, motivo, colas, progreso):
    """Escribe la sucesora en cola-reparar-nube.json y marca la original. Devuelve el id nuevo."""
    original = (colas.get(fila["tid"]) or (None, {"id": fila["tid"]}))[1]
    conocidos = set(progreso) | set(colas)
    cola = _leer_json(COLA_REPARAR, {"ola": "Reparar lo que dejó la nube", "tareas": []})
    if isinstance(cola, list):
        cola = {"ola": "Reparar lo que dejó la nube", "tareas": cola}
    conocidos |= {str(t.get("id")) for t in cola.get("tareas") or [] if isinstance(t, dict)}
    nuevo = siguiente_id(fila["tid"], conocidos)
    trabajo = [c for c in fila["commits"] if c["nuevo"] and not c["vacio"]]
    archivos = sorted({a for c in trabajo for a in c["archivos"]})
    tarea = tarea_reparacion(original, nuevo, fila["rama"], [c["sha"][:12] for c in trabajo], archivos, motivo)
    cola["tareas"] = [tarea] + [t for t in cola.get("tareas") or [] if isinstance(t, dict) and t.get("id") != nuevo]
    _escribir_json(COLA_REPARAR, cola)
    _actualizar_progreso({
        fila["tid"]: {"estado": "sustituida", "nota": "continúa como %s desde la rama %s (traer_nube)"
                      % (nuevo, fila["rama"])},
        nuevo: {"estado": "pendiente", "adelantar": True,
                "nota": "reparación desde la nube: %s" % motivo[:200]},
    })
    return nuevo


def _avisar(texto):
    try:
        import director_chat

        director_chat.publicar(texto, de="director-nube", rol="director", tipo="informe")
    except Exception:
        pass


def integradas_fuera_de_main():
    """{id: {refs}} de las integraciones de la nube (vivas o archivadas) que main no tiene: UN solo `git log`
    con `--source` (la ref por la que se llega a cada commit)."""
    _, salida = _git(["log", "--source", "--glob=refs/remotes/origin/nube/*", "--glob=refs/archivo/nube/*",
                      "--not", "main", "--format=%S%x1f%s%x1f%b%x1e"], timeout=600)
    ids = {}
    for ref, asunto, cuerpo in commits_de_log(salida):
        tipo, tid = tid_de_asunto(asunto, cuerpo)
        if tipo == "ola" and tid:
            ids.setdefault(tid, set()).add(ref if ref.startswith("refs/") else "refs/" + ref)
    return ids


def rescatar(hechas_antes, asuntos, aplicar=False, maximo=RESCATES_POR_PASADA, espera_integrar_s=60):
    """(CAP1025A) Trae las integraciones de la nube que una pasada antigua tomó por «a medias».

    Recorre las entradas «reparada» de `hechas_antes` (el estado de traer) que aún no se miraron con la
    lectura nueva, de la más reciente a la más vieja. Lo barato primero: un solo `git log` dice qué ramas
    llevan una integración y `decidir_rescate` mira el progreso; solo lo que se va a traer lee su rama
    entera. Con `aplicar` trae como mucho `maximo` (con `_traer`: carpeta aparte, puertas y avance rápido)
    y cierra las sucesoras que la reparación creó. Marca con `rescate` lo ya mirado para no volver a
    mirarlo, salvo «luego» y los fallos del medio. → {plan, traidas, no_pasan}."""
    from vigilante_logica import id_en_asuntos

    pendientes = {k: v for k, v in (hechas_antes or {}).items()
                  if isinstance(v, dict) and v.get("accion") == "reparada" and not v.get("rescate") and "|" in k}
    salida = {"plan": [], "traidas": [], "no_pasan": []}
    if not pendientes:
        return salida
    con_integracion = integradas_fuera_de_main()
    progreso = _progreso()
    hechas, vistas = 0, set()
    for clave, previa in sorted(pendientes.items(), key=lambda kv: str(kv[1].get("t") or ""), reverse=True):
        rama, tid = clave.split("|", 1)
        refs = con_integracion.get(tid) or set()
        if not refs:
            previa["rescate"] = "sin integración: era trabajo a medias"
            continue
        if tid in vistas:
            continue  # otra rama de la misma tarea ya está en el plan de esta pasada
        vistas.add(tid)
        # La integración de ESTA rama o, si fue otro envío el que la integró, la más reciente de la tarea.
        ref = next((r for r in ("refs/remotes/origin/" + rama, "refs/archivo/" + rama) if r in refs),
                   None) or sorted(refs)[-1]
        if ref not in ("refs/remotes/origin/" + rama, "refs/archivo/" + rama):
            rama = ref[len("refs/remotes/origin/"):] if ref.startswith("refs/remotes/origin/") else ref[len("refs/archivo/"):]
        accion, motivo, a_cerrar = decidir_rescate(tid, previa, [{"tipo": "ola"}], id_en_asuntos(tid, asuntos),
                                                   progreso, lambda k: id_en_asuntos(k, asuntos),
                                                   lambda k: bool(con_integracion.get(k)))
        salida["plan"].append({"rama": rama, "tid": tid, "accion": accion, "motivo": motivo, "cierra": a_cerrar,
                               "ref": ref})
        if accion == "nunca":
            previa["rescate"] = motivo
            continue
        if accion != "traer" or not aplicar:
            continue
        if hechas >= maximo:
            break  # el resto, en las próximas pasadas
        fila = next((f for f in filas_de_ref(ref, rama) if f["tid"] == tid), None)
        if fila is None or not any(c.get("tipo") == "ola" for c in fila["commits"]):
            previa["rescate"] = "la rama no trae commits de %s que main no tenga" % tid
            continue
        hechas += 1
        ok, detalle, del_medio = _traer(fila, espera_integrar_s)
        if ok:
            _actualizar_progreso(cambios_de_rescate(tid, rama, detalle, a_cerrar))
            progreso = _progreso()
            previa.update(accion="traida", rescate="traída (CAP1025A)", t_rescate=time.strftime("%Y-%m-%d %H:%M:%S"))
            salida["traidas"].append({"tid": tid, "rama": rama, "cierra": a_cerrar})
        elif del_medio:
            # La máquina no puede ahora (memoria, main ocupado): la próxima pasada, sin marcar nada.
            break
        else:
            previa["rescate"] = "no pasa en la Mac: %s" % detalle[:200]
            salida["no_pasan"].append({"tid": tid, "rama": rama, "motivo": detalle[:200]})
    return salida


def revisar(aplicar=False, espera_integrar_s=60):
    """Una pasada. Sin `aplicar` solo dice lo que haría. Con `aplicar`, una sola a la vez."""
    if aplicar:
        try:
            with _Cerrojo("traer-nube", 0):
                return _revisar(True, espera_integrar_s)
        except TimeoutError:
            return {"traidas": [], "reparadas": [], "esperando": [], "superadas_nuevas": [],
                    "texto": "", "plan": [], "ocupado": "ya hay otra pasada de traer la nube en marcha"}
    return _revisar(False, espera_integrar_s)


def _revisar(aplicar, espera_integrar_s):
    estado = _leer_json(ESTADO, {}) or {}
    if aplicar:
        # (SUP1125B) Solo se trae si el main vivo está en `main`: con RAIZ en otra rama, `_traer` lee
        # `git rev-parse main` (viejo) y `_avanzar_main_ff` falla con «Not possible to fast-forward».
        rc, rama = _git(["symbolic-ref", "--short", "-q", "HEAD"])
        valida, motivo = rama_valida_para_traer(rama if rc == 0 else "")
        if not valida:
            ahora = int(time.time())
            if ahora - int(estado.get("aviso_rama_t") or 0) >= AVISO_RAMA_S:
                _avisar(motivo)
                estado["aviso_rama_t"] = ahora
                _escribir_json(ESTADO, estado)
            return {"traidas": [], "reparadas": [], "esperando": [], "superadas_nuevas": [],
                    "texto": "", "plan": [], "ocupado": motivo}
    hechas_antes = estado.get("ramas") or {}
    anunciadas = set(estado.get("anunciadas") or [])
    progreso = _progreso()
    colas = _colas_por_id()
    _, asuntos = _git(["log", "main", "--format=%s"])
    from vigilante_logica import id_en_asuntos

    asuntos = asuntos.splitlines()
    entradas = []
    vivos_por_run = {}  # una pregunta a GitHub por run y pasada

    def _vivo(run):
        if run not in vivos_por_run:
            vivos_por_run[run] = VR.run_vivo(VR.estado_del_run(run, RAIZ))
        return vivos_por_run[run]

    for fila in inventario():
        tid = fila["tid"]
        if not tid:  # commits que no son de ninguna tarea: ni se traen ni se reparan
            continue
        clave = "%s|%s" % (fila["rama"], tid)
        previa = hechas_antes.get(clave) or {}
        if previa.get("accion") in ("traida", "reparada"):
            continue
        entrada_p = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
        en_main, (cola_t, tarea_t) = bool(tid) and id_en_asuntos(tid, asuntos), (colas.get(tid) or ("", {}))
        accion, motivo = decidir(tid, fila["commits"], en_main, entrada_p.get("estado"), cola_t, tarea=tarea_t)
        if accion == "esperar" and VR.es_reasignada_a_la_nube(entrada_p):
            # (OPS1024E) ¿La rama es de otro medio y el run de la reasignación ya no la lleva?
            run = VR.run_de_la_nota(entrada_p.get("nota"))
            vivo = _vivo(run) if run and run_de_rama(fila["rama"]) != run else None
            libre = libre_de_su_reasignacion(fila["rama"], entrada_p, vivo, time.time())
            if libre:
                accion, motivo = decidir(tid, fila["commits"], en_main, entrada_p.get("estado"), cola_t, libre=libre,
                                         tarea=tarea_t)
        entradas.append(dict(fila, accion=accion, motivo=motivo, clave=clave))

    # NUB1217A: recuperar trabajo de ramas nube-ola/<run>/ola/<id> que la nube empujó
    # pero que nadie recogió (tareas que no se integraron dentro del run).
    recuperadas_antes = set(estado.get("nube_ola_recuperadas") or [])
    ahora_ts = time.time()
    try:
        filas_ola = inventario_nube_ola()
    except Exception:  # noqa: BLE001 — si falla el fetch, se intenta en la próxima pasada
        filas_ola = []
    filas_ola = filtrar_ramas_nube_ola_recientes(filas_ola, ahora_ts, recuperadas_antes)
    # Calcular libre_para para tareas reasignadas (mismo criterio que arriba)
    libre_para = {}
    for f in filas_ola:
        tid = f.get("tid")
        if not tid:
            continue
        entrada_p = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
        if VR.es_reasignada_a_la_nube(entrada_p):
            run = VR.run_de_la_nota(entrada_p.get("nota"))
            vivo = _vivo(run) if run and run_de_rama(f["rama"]) != run else None
            libre = libre_de_su_reasignacion(f["rama"], entrada_p, vivo, ahora_ts)
            if libre:
                libre_para[tid] = libre
    seleccionadas = {s["tid"]: s["rama"] for s in seleccionar_tareas_nube_ola(filas_ola, progreso, libre_para)}
    # (NUB1222A) Lo recuperado en pasadas anteriores que nadie decidió: se relee su rama, tenga la fecha que tenga.
    en_espera = dict(recuperadas_en_espera(progreso))
    for tid, rama in en_espera.items():
        if seleccionadas.setdefault(tid, rama) == rama and not any(f["rama"] == rama for f in filas_ola):
            filas_ola += filas_de_ref("origin/" + rama, rama)
    for tid, rama in seleccionadas.items():
        clave = "%s|%s" % (rama, tid)
        fila = next((f for f in filas_ola if f["rama"] == rama and f["tid"] == tid), None)
        if fila is None or any(e["clave"] == clave for e in entradas):
            continue
        # Las mismas reglas que `nube/*`: lo que la nube integró se trae comprobado; lo que quedó a medias se continúa.
        cola_t, tarea_t = colas.get(tid) or ("", {})
        accion, motivo = decidir(tid, fila["commits"], id_en_asuntos(tid, asuntos), (progreso.get(tid) or {}).get("estado"),
                                 cola_t, libre=libre_para.get(tid), tarea=tarea_t)
        entradas.append(dict(fila, accion=accion, motivo=motivo, clave=clave, recuperada=True))
    entradas = elegir_por_tarea(entradas)

    # TRN1106A: si una tarea tiene sucesora viva, archivar en lugar de traer/reparar
    for e in entradas:
        suc = sucesora_viva(e["tid"], progreso)
        if suc:
            e["accion"] = "superada"
            e["motivo"] = "archivar → la cadena sigue viva en %s" % suc
            e["sucesora"] = suc

    traidas, reparadas, esperando, superadas_nuevas = [], [], [], []
    recuperadas_ahora = []
    if aplicar:
        # (RESC1031A) Las cadenas de rescate de más de 2 niveles (RT×3…RT×7, nacidas antes del 19-10)
        # salen del enjambre gratuito: «bloqueada» para el carril de alta capacidad.
        agotadas = RBL.rescates_agotados(_progreso(), "traer_nube")
        if agotadas:
            ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S")
            _actualizar_progreso({k: dict(v, t=ahora_txt) for k, v in agotadas.items()})
        # (2026-10-12) Sin el cerrojo `integrar` mientras se comprueba: cada tarea se comprueba en su
        # carpeta y `_traer` solo lo toma para el avance rápido de main. Antes se tenía durante TODA la
        # pasada (tsc de hasta 30 min en la Mac) y el orquestador no podía integrar nada mientras.
        for e in [x for x in entradas if x.get("recuperada")]:
            if e["accion"] == "traer":
                # Reservada mientras se comprueba: sin esto seguiría «pendiente» y otro medio la repetiría.
                recuperadas_antes.add(e["rama"])
                if e["tid"] not in en_espera:
                    _actualizar_progreso({e["tid"]: {"estado": "pendiente_aprobacion", "rama": e["rama"],
                                                     "nota": _NOTA_RECUPERADA + e["rama"]}})
                    recuperadas_ahora.append({"tid": e["tid"], "rama": e["rama"]})
            elif e["tid"] in en_espera and not any(
                    x["tid"] == e["tid"] and x["accion"] in ("traer", "reparar", "esperar") for x in entradas):
                cierre = cierre_recuperada(e, e.get("sucesora"))
                if cierre:
                    _actualizar_progreso({e["tid"]: cierre})
        estado["nube_ola_recuperadas"] = sorted(recuperadas_antes)
        comprobadas = 0
        for e in [x for x in entradas if x["accion"] == "traer"]:
            if e.get("recuperada"):
                comprobadas += 1
                if comprobadas > RESCATES_POR_PASADA:  # cada una prepara una carpeta entera en la Mac
                    e["accion"], e["motivo"] = "esperar", "recuperada de la nube: se comprueba en la próxima pasada"
                    continue
            ok, detalle, del_medio = _traer(e, espera_integrar_s)
            if not ok and del_medio:
                # Fallo de la máquina, no de la tarea: se reintenta, sin crear sucesora.
                e["accion"], e["motivo"] = "esperar", detalle
                continue
            if ok:
                _actualizar_progreso({e["tid"]: {"estado": "commit", "nota": "traída de la nube (%s): %s"
                                                 % (e["rama"], detalle)}})
                hechas_antes[e["clave"]] = {"accion": "traida", "t": time.strftime("%Y-%m-%d %H:%M:%S")}
                traidas.append({"tid": e["tid"], "rama": e["rama"]})
            else:
                e["accion"], e["motivo"] = "reparar", detalle
        progreso = _progreso()
        for e in [x for x in entradas if x["accion"] == "reparar"]:
            if RBL.rescate_agotado(e["tid"]):
                # (RESC1031A) Su sucesora sería otro rescate de más de 2 niveles: no nace.
                if not RBL.en_alta_capacidad(progreso.get(e["tid"])):
                    cierre = RBL.cierre_rescate_agotado(e["tid"], "su rama %s no se repara" % e["rama"])
                    _actualizar_progreso({e["tid"]: dict(cierre, t=time.strftime("%Y-%m-%d %H:%M:%S"))})
                    progreso = _progreso()
                hechas_antes[e["clave"]] = {"accion": "tope", "t": time.strftime("%Y-%m-%d %H:%M:%S")}
                esperando.append({"tid": e["tid"], "motivo": RBL.MOTIVO_RESCATE_AGOTADO})
                continue
            sucesores = sucesores_en_cadena(e["tid"], progreso)
            if len(sucesores) >= REPARACIONES_MAX:
                # (2026-10-06) Tope de la cadena: RSC1006Q pasó por Qb, Qc, Qd y Qe en doce horas,
                # cada una con tres envíos nuevos a la nube que fallaba igual. Sin tope, un bucle.
                _actualizar_progreso({e["tid"]: {
                    "estado": "bloqueada",
                    "nota": "la nube no la integra tras %d reparaciones encadenadas (%s): se queda para "
                            "la Mac y su revisor; el último trabajo está en %s"
                            % (len(sucesores), ", ".join(sucesores), e["rama"])}})
                progreso = _progreso()
                hechas_antes[e["clave"]] = {"accion": "tope", "t": time.strftime("%Y-%m-%d %H:%M:%S")}
                esperando.append({"tid": e["tid"], "motivo": "tope de reparaciones: a Bloqueadas, en la Mac"})
                continue
            nuevo = _crear_reparacion(e, e["motivo"], colas, progreso)
            progreso = _progreso()
            # `rescate` ya mirado: con la lectura nueva (CAP1025A) una «reparada» es de verdad trabajo a medias.
            hechas_antes[e["clave"]] = {"accion": "reparada", "nuevo": nuevo, "t": time.strftime("%Y-%m-%d %H:%M:%S"),
                                        "rescate": "reparada con la lectura de CAP1025A"}
            reparadas.append({"tid": e["tid"], "nuevo": nuevo, "motivo": e["motivo"][:160]})
        # (2026-10-25, CAP1025A) Lo que una pasada antigua tomó por «a medias» siendo una integración de la nube.
        try:
            rescate = rescatar(hechas_antes, asuntos, aplicar=True, espera_integrar_s=espera_integrar_s)
            traidas += [{"tid": x["tid"], "rama": x["rama"]} for x in rescate["traidas"]]
        except Exception as e:  # noqa: BLE001 — el rescate nunca tumba la pasada de traer
            print("rescate CAP1025A: %s: %s" % (type(e).__name__, e), flush=True)
    for e in entradas:
        if e["accion"] == "esperar":
            esperando.append({"tid": e["tid"], "motivo": e["motivo"]})
        elif e["accion"] == "superada" and e["clave"] not in anunciadas:
            superadas_nuevas.append({"rama": e["rama"], "tid": e["tid"], "motivo": e["motivo"]})

    texto = texto_informe(traidas, reparadas, superadas_nuevas,
                          esperando if (traidas or reparadas or recuperadas_ahora) else [],
                          recuperadas_ahora if recuperadas_ahora else None)
    if aplicar:
        estado.update(
            visto=time.strftime("%Y-%m-%d %H:%M:%S"), ramas=hechas_antes,
            anunciadas=sorted(anunciadas | {"%s|%s" % (s["rama"], s["tid"]) for s in superadas_nuevas}),
            superadas=[{"rama": e["rama"], "tid": e["tid"], "motivo": e["motivo"]}
                       for e in entradas if e["accion"] == "superada"],
        )
        _escribir_json(ESTADO, estado)
        if texto:
            _avisar("Traer la nube:\n" + texto)
    return {"traidas": traidas, "reparadas": reparadas, "esperando": esperando,
            "superadas_nuevas": superadas_nuevas, "recuperadas": recuperadas_ahora,
            "texto": texto,
            "plan": [{k: e[k] for k in ("rama", "tid", "accion", "motivo")} for e in entradas]}


def borrar(ramas):
    """Borra del remoto SOLO las ramas nombradas, y solo si constan como superadas. Es un push:
    se corre a mano y con la palabra de Alex. Nunca la llama la autocuración."""
    superadas = {s["rama"] for s in (_leer_json(ESTADO, {}) or {}).get("superadas") or []}
    hechas, rechazadas = [], []
    for r in ramas:
        if not r.startswith(PREFIJO_RAMA) or r not in superadas:
            rechazadas.append(r)
            continue
        rc, _ = _git(["push", "-q", "origin", "--delete", r], timeout=120)
        (hechas if rc == 0 else rechazadas).append(r)
    return {"borradas": hechas, "no_borradas": rechazadas}


def main(argv):
    orden = argv[1] if len(argv) > 1 and not argv[1].startswith("--") else "revisar"
    if orden == "borrar":
        ramas = argv[argv.index("--ramas") + 1:] if "--ramas" in argv else []
        print(json.dumps(borrar(ramas), ensure_ascii=False))
        return 0
    if orden == "rescatar":
        # (CAP1025A) Sin --aplicar solo dice qué traería (no escribe nada). Con --aplicar, una pasada a la vez.
        maximo = int(argv[argv.index("--max") + 1]) if "--max" in argv else RESCATES_POR_PASADA
        _, asuntos = _git(["log", "main", "--format=%s"])
        if "--aplicar" not in argv:
            r = rescatar((_leer_json(ESTADO, {}) or {}).get("ramas") or {}, asuntos.splitlines(), aplicar=False)
        else:
            try:
                with _Cerrojo("traer-nube", 0):
                    estado = _leer_json(ESTADO, {}) or {}
                    ramas = estado.get("ramas") or {}
                    r = rescatar(ramas, asuntos.splitlines(), aplicar=True, maximo=maximo)
                    estado.update(ramas=ramas, visto=time.strftime("%Y-%m-%d %H:%M:%S"))
                    _escribir_json(ESTADO, estado)
                if r["traidas"]:
                    _avisar("Traer la nube · rescate CAP1025A: traídas a main %d integración(es) de la nube que se "
                            "habían tomado por «a medias»: %s." % (len(r["traidas"]), ", ".join(x["tid"] for x in r["traidas"])))
            except TimeoutError:
                print("ya hay otra pasada de traer la nube en marcha: prueba en unos minutos")
                return 1
        if "--json" in argv:
            print(json.dumps(r, ensure_ascii=False, indent=1))
        else:
            from collections import Counter

            for p in r["plan"]:
                print("%-6s %-24s %-44s %s%s" % (p["accion"], p["tid"], p["rama"], p["motivo"],
                                                 (" · cierra " + ", ".join(p["cierra"])) if p.get("cierra") else ""))
            print("plan: %s · traídas %d · no pasan %d" % (dict(Counter(p["accion"] for p in r["plan"])),
                                                        len(r["traidas"]), len(r["no_pasan"])))
        return 0
    r = revisar(aplicar="--aplicar" in argv)
    if "--aplicar" in argv and "--sin-revision" not in argv and not r.get("ocupado"):
        try:
            import revisar_ramas_nube

            r["revision"] = revisar_ramas_nube.revisar(aplicar=True)
        except Exception as e:  # noqa: BLE001 — revisar nunca tumba la pasada de traer
            r["revision"] = {"error": "%s: %s" % (type(e).__name__, e)}
    if "--json" in argv:
        print(json.dumps(r, ensure_ascii=False, indent=1))
    else:
        for p in r["plan"]:
            print("%-9s %-12s %-44s %s" % (p["accion"], p["tid"], p["rama"], p["motivo"]))
        if r["texto"]:
            print("\n" + r["texto"])
        rv = r.get("revision") or {}
        for n in rv.get("notas") or []:
            print("revisada  %-12s %-44s %s → %s" % (n["tarea"], n["rama"], n["decision"], n["motivo"]))
        if rv.get("error"):
            print("revisión de superadas: " + rv["error"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
