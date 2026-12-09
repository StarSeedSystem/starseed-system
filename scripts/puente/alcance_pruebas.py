"""alcance_pruebas · qué pruebas tiene que correr la puerta, además de las de siempre.

Por qué existe (2026-09-16). La puerta de pruebas del enjambre corre, fija:

    npx vitest run src/lib/__tests__

Eso son 87 archivos de los 164 que tiene el repo. Todo lo que vive fuera de esa
carpeta —`src/lib/network/*.test.ts`, `src/components/**/__tests__/*`— NO es
puerta: puede entrar en rojo y nadie se entera. Pasó: PS8 (commit 8e6d37f2,
15/09 23:33) integró `src/lib/network/culture-discovery.test.ts` con una
aserción en rojo, y esa prueba bloqueó TODAS las publicaciones durante quince
horas sin que ninguna puerta lo dijera.

La regla que sale de ahí: **una tarea tiene que pasar por las pruebas que ella
misma toca.** Este módulo no ejecuta nada; solo dice qué archivos de prueba hay
que sumar al comando, mirando el diff de la tarea.

Módulo PURO: entran rutas y una función `existe`, sale una lista de rutas.

(2026-10-20, AV1011G-d1) Lo mismo para Python: `pruebas_python_a_sumar` (al final).
"""

import json
import os
import re
import posixpath

BASE = "src/lib/__tests__"
SUFIJOS_PRUEBA = (".test.ts", ".test.tsx", ".spec.ts", ".spec.tsx")
SUFIJOS_FUENTE = (".ts", ".tsx")

UMBRAL_IMPORTADORAS_TS = 12

# (2026-12-05, SUP1205F) Pruebas que LEEN COMO TEXTO un archivo que no es TS (Rust, JSON de
# capabilities, YAML de workflows). MEDIDO sobre el repo real (2676 pruebas TS): un archivo nativo
# lo leen entre 1 y 9 pruebas (`src/lib.rs` 7, `build.rs` 8, `capabilities/default.json` 9,
# `tauri.conf.json` 8, `Cargo.toml` 5, `ci.yml` 1). 16 deja holgura sobre ese máximo y aun así corta
# lo genuinamente «de todos» (`package.json`, `README.md`…), que no merece arrastrar cientos de pruebas.
UMBRAL_LECTORAS_TEXTO = 16
LARGO_MINIMO_AGUJA = 6
PREFIJO_TAURI = "native/src-tauri/"

# Guardas del paquete del NAVEGADOR (2026-10-11). S1010-MGR3b hizo que un componente de
# cliente importara un VALOR de un módulo con `node:child_process`: su tsc y sus pruebas
# hermanas pasaron, se integró a las 07:40 y `next build` quedó roto. Estas guardas lo ven
# en ~0,2 s cada una, pero viven fuera de BASE y ninguna tarea las «tocaba»: main pasó
# horas en rojo y el nodo de MetaGenesis de la A1 dejó de tomar tareas. Ahora toda tarea
# que cambie código de la app (src/**.ts/.tsx) las corre.
GUARDAS_CLIENTE = (
    "src/lib/genesis/__tests__/sin-node-en-cliente.test.ts",
    "src/lib/mando/__tests__/sin-node-en-cliente.test.ts",
)


def toca_la_app(ruta):
    """¿Es código de la app que puede acabar en el paquete del navegador?"""
    return bool(ruta) and ruta.startswith("src/") and ruta.endswith(SUFIJOS_FUENTE) and not es_prueba(ruta)


def es_prueba(ruta):
    """¿Esta ruta es un archivo de pruebas?"""
    return bool(ruta) and ruta.endswith(SUFIJOS_PRUEBA)


def _hermanas(ruta):
    """Rutas donde suele vivir la prueba de una fuente, de la más probable abajo.

    Convenciones del repo: `c.test.ts` al lado, o `__tests__/c.test.ts` dentro de
    la misma carpeta.
    """
    for sufijo in SUFIJOS_FUENTE:
        if not ruta.endswith(sufijo):
            continue
        tronco = ruta[: -len(sufijo)]
        carpeta, _, nombre = tronco.rpartition("/")
        salida = [tronco + ".test.ts", tronco + ".test.tsx"]
        if carpeta:
            salida += [
                "%s/__tests__/%s.test.ts" % (carpeta, nombre),
                "%s/__tests__/%s.test.tsx" % (carpeta, nombre),
            ]
        return salida
    return []


def pruebas_a_sumar(rutas, existe, base=BASE, listar=None, leer=None):
    """Archivos de prueba que la puerta debe correr ADEMÁS de `base`.

    `rutas`: lo que devuelve `git diff --name-only main...HEAD`.
    `existe`: función ruta → bool (para no pasarle a vitest lo que no está).
    `listar`, `leer`: si se proporcionan, también suma las pruebas TS que importan
                      las fuentes tocadas (`importadoras_ts`) y las que LEEN COMO TEXTO un
                      archivo tocado que no es TS (`lectoras_de_texto`).

    Se omite lo que ya cae dentro de `base`: correrlo dos veces no añade nada.
    El resultado va ordenado y sin repetidos, para que el comando sea estable y
    dos ejecuciones iguales se parezcan en el registro.
    """
    encontradas = set()
    rutas = [(r or "").strip() for r in (rutas or [])]
    if any(toca_la_app(r) for r in rutas):
        encontradas.update(g for g in GUARDAS_CLIENTE if not g.startswith(base + "/") and existe(g))
    for ruta in rutas:
        if not ruta or ruta.startswith(base + "/") or ruta == base:
            continue
        if es_prueba(ruta):
            if existe(ruta):
                encontradas.add(ruta)
            continue
        for candidata in _hermanas(ruta):
            if candidata.startswith(base + "/"):
                continue
            if existe(candidata):
                encontradas.add(candidata)

    if listar and leer:
        for imp in importadoras_ts(rutas, listar, leer):
            if not imp.startswith(base + "/") and existe(imp):
                encontradas.add(imp)
        for lec in lectoras_de_texto(rutas, listar, leer):
            if not lec.startswith(base + "/") and existe(lec):
                encontradas.add(lec)

    return sorted(encontradas)


def orden_vitest(extras, base=BASE):
    """El comando completo de la puerta: siempre `base`, más lo que toque la tarea."""
    return "npx vitest run " + " ".join([base] + list(extras))


def _resuelve_importador(ruta_prueba, especificador):
    """Resuelve un especificador de importación a una ruta absoluta relativa a la raíz del repo."""
    if especificador.startswith("@/"):
        return "src/" + especificador[2:]
    if especificador.startswith("./") or especificador.startswith("../"):
        carpeta = posixpath.dirname(ruta_prueba)
        return posixpath.normpath(posixpath.join(carpeta, especificador))
    return None


def _sin_extension(ruta):
    """Quita la extensión final .ts, .tsx, .js, .jsx si existe."""
    for ext in (".ts", ".tsx", ".js", ".jsx"):
        if ruta.endswith(ext):
            return ruta[: -len(ext)]
    return ruta


def _nombre_fuente(ruta_fuente):
    """Nombre de la fuente para buscar en el texto: último segmento significativo.
    Para index.ts(x), usa el nombre de la carpeta; si no, el nombre del archivo sin extensión.
    """
    tronco = _sin_extension(ruta_fuente)
    partes = tronco.split("/")
    if partes[-1] == "index":
        return partes[-2] if len(partes) > 1 else "index"
    return partes[-1]


def _importa_ts(texto, ruta_fuente, ruta_prueba):
    """¿El texto de la prueba importa DIRECTAMENTE la fuente dada?"""
    nombre = _nombre_fuente(ruta_fuente)
    if nombre not in texto:
        return False

    patrones = [
        r'from\s+["\']([^"\']+)["\']',
        r'import\s+["\']([^"\']+)["\']',
        r'import\(\s*["\']([^"\']+)["\']\s*\)',
        r'require\(\s*["\']([^"\']+)["\']\s*\)',
    ]

    tronco_fuente = _sin_extension(ruta_fuente)
    # Para index.ts(x), también coincide con su carpeta (ej: src/lib/x/index -> src/lib/x)
    troncos = [tronco_fuente]
    if tronco_fuente.endswith("/index"):
        troncos.append(tronco_fuente[: -len("/index")])

    for patron in patrones:
        for match in re.finditer(patron, texto):
            esp = match.group(1)
            resuelta = _resuelve_importador(ruta_prueba, esp)
            if resuelta is None:
                continue
            resuelta_sin_ext = _sin_extension(resuelta)
            if resuelta_sin_ext in troncos:
                return True
    return False


def importadoras_ts(rutas, listar=None, leer=None, umbral=UMBRAL_IMPORTADORAS_TS):
    """Pruebas TS que importan DIRECTAMENTE alguna de las fuentes tocadas.

    `rutas`: lista de rutas tocadas (relativas a la raíz).
    `listar()` → rutas de archivos de prueba del repo (relativas a la raíz, con `/`).
    `leer(ruta)` → texto del archivo (None si no existe/error).
    `umbral`: si una fuente tiene MÁS de este nº de importadoras, no se suma ninguna (es núcleo).

    Devuelve lista ordenada y sin repetidos de rutas de prueba.
    """
    if not listar or not leer:
        return []

    fuentes = [r for r in (rutas or []) if toca_la_app(r)]
    if not fuentes:
        return []

    textos_cache = {}

    def _leer(ruta):
        if ruta not in textos_cache:
            try:
                textos_cache[ruta] = leer(ruta)
            except Exception:
                textos_cache[ruta] = None
        return textos_cache[ruta]

    try:
        todas_pruebas = listar()
    except Exception:
        return []

    resultado = set()
    for fuente in fuentes:
        importadoras = []
        for prueba in todas_pruebas:
            if prueba.startswith(BASE + "/"):
                continue
            texto = _leer(prueba)
            if not texto:
                continue
            if _importa_ts(texto, fuente, prueba):
                importadoras.append(prueba)

        if len(importadoras) > umbral:
            continue
        resultado.update(importadoras)

    return sorted(resultado)


def _agujas_de(ruta):
    """Textos que delatan que una prueba lee `ruta`: la ruta completa y, si cuelga de
    `native/src-tauri/`, la parte de después (así la leen las pruebas: `leer("src/lib.rs")`).

    Regla anti-genéricas: una aguja vale solo si tiene ≥ LARGO_MINIMO_AGUJA caracteres Y contiene
    `/` o una extensión (`.rs`, `.json`…). Así `lib`, `mod` o `Makefile` suelto no arrastran
    media suite; `build.rs` (8, con extensión) sí vale.

    Y el nombre del archivo ENTRE COMILLAS (`"lib.rs"`, `'default.json'`, `` `ci.yml` ``) cuando no es ya
    una aguja: `contrato-rust.test.ts` lee lib.rs con `rust("lib.rs")` sobre `join(cwd, "native/src-tauri/src")`,
    y ni la ruta entera ni `src/lib.rs` aparecen en su texto (medido el 05-12: sin esto, tocar solo lib.rs no
    la sumaba)."""
    agujas = [ruta]
    if ruta.startswith(PREFIJO_TAURI):
        agujas.append(ruta[len(PREFIJO_TAURI):])
    salida = []
    for a in agujas:
        if len(a) < LARGO_MINIMO_AGUJA:
            continue
        if "/" not in a and not re.search(r"\.[A-Za-z0-9]+$", a):
            continue
        if a not in salida:
            salida.append(a)
    nombre = posixpath.basename(ruta)
    if nombre not in salida and len(nombre) >= LARGO_MINIMO_AGUJA and re.search(r"\.[A-Za-z0-9]+$", nombre):
        salida += ['"%s"' % nombre, "'%s'" % nombre, "`%s`" % nombre]
    return salida


def lectoras_de_texto(rutas, listar=None, leer=None, umbral=UMBRAL_LECTORAS_TEXTO):
    """Pruebas TS que LEEN COMO TEXTO algún archivo tocado que no es TS.

    Por qué (2026-12-05, NEU1125A-d1bs): una tarea borró `"huella_aparato_actual",` de
    `native/src-tauri/build.rs` y su línea en `src/lib.rs`. `contrato-rust.test.ts` lee `lib.rs`
    como texto y habría fallado, pero las puertas solo suman pruebas hermanas o que IMPORTAN un
    `.ts` tocado: un cambio en Rust/JSON/YAML no corría ninguna, y el CI de producción estuvo en
    rojo horas.

    `rutas`: rutas tocadas. Se consideran las que NO son fuente TS/TSX ni prueba.
    `listar()` → rutas de pruebas del repo (`*.test.ts(x)`), `leer(ruta)` → texto (None si no hay).
    `umbral`: si un archivo tiene MÁS lectoras que esto no se suma ninguna para él (es de todos).
    Una prueba es lectora si su texto contiene alguna aguja (`_agujas_de`).

    Devuelve lista ordenada y sin repetidos. Puro: sin `listar`/`leer` devuelve [].
    """
    if not listar or not leer:
        return []
    objetivos = []
    for r in sorted({(x or "").strip() for x in (rutas or [])}):
        if not r or r.endswith(SUFIJOS_FUENTE) or es_prueba(r):
            continue
        agujas = _agujas_de(r)
        if agujas:
            objetivos.append(agujas)
    if not objetivos:
        return []
    try:
        pruebas = [p for p in listar() if p.endswith((".test.ts", ".test.tsx"))]
    except Exception:
        return []
    textos = {}
    for p in pruebas:
        try:
            textos[p] = leer(p) or ""
        except Exception:
            textos[p] = ""
    resultado = set()
    for agujas in objetivos:
        lectoras = [p for p in pruebas if any(a in textos[p] for a in agujas)]
        if len(lectoras) > umbral:
            continue
        resultado.update(lectoras)
    return sorted(resultado)


# ───────────────────────────────── Python ─────────────────────────────────
#
# (2026-10-20, AV1011G-d1) La puerta de Python (`_puerta_python`, p321Jc) corría SIEMPRE
# `unittest discover` sobre TODA la carpeta scripts/puente con 120 s de plazo. MEDIDO: esa
# carpeta son 188 archivos de prueba y 2813 pruebas que tardan ~373 s, así que con un cambio de
# UNA línea en un .py la puerta daba rc=124 «TIMEOUT 120s» a los 120 s y la nota que quedaba era
# la primera línea de ruido de pruebas AJENAS («disco lleno»), que el revisor leía como fallo de
# la tarea. Ninguna tarea de Python podía pasar la puerta en la nube (AV1011G-d1 se quedó en
# Bloqueadas tras tres intentos), y scripts/protomolecula ni siquiera tenía puerta.
# Mismo principio que arriba: una tarea pasa por las pruebas que ELLA toca (la hermana de cada
# módulo y las que lo importan), no por las de media carpeta. La carpeta entera solo corre si lo
# tocado lo importan muchas pruebas (el orquestador, `publicar`…): ahí un cambio sí puede romper
# a cualquiera.

#: Más pruebas que importen el módulo que esto → la carpeta entera (regresión probable).
UMBRAL_IMPORTADORES = 12


def es_prueba_py(ruta):
    """¿Este archivo es una prueba de Python? (`test_x.py` o `x_test.py`)"""
    nombre = (ruta or "").rsplit("/", 1)[-1]
    return nombre.endswith(".py") and (nombre.startswith("test_") or nombre.endswith("_test.py"))


def _nombres_de(modulo):
    """Un módulo con guiones se importa con guiones bajos (y al revés): se prueban los dos."""
    return {modulo, modulo.replace("-", "_"), modulo.replace("_", "-")}


def _importa(texto, modulo):
    """¿Esta prueba carga ese módulo? Cuenta `import x`, `from x import …`, `from p import x`,
    `import_module("x")` y cualquier mención de la ruta `x.py` (así se cargan los de nombre con
    guiones). `import x` y `from x import …` solo cuentan si la línea empieza por ellos (un
    `# import x` no); `import_module("x")` y la mención de `x.py` cuentan DONDE estén, también en
    un comentario o en un docstring: SOBREINCLUYE a propósito (una prueba de más cuesta décimas
    de segundo; una de menos es una regresión que nadie ve)."""
    for n in _nombres_de(modulo):
        n = re.escape(n)
        if re.search(
            r"(?m)^[ \t]*(?:import[ \t]+[\w.,\t ]*\b%s\b"
            r"|from[ \t]+(?:[\w.]+[ \t]+import[ \t]+[\w.,\t ()]*\b%s\b|%s\b[ \t]+import\b))" % (n, n, n),
            texto,
        ):
            return True
        if re.search(r"import_module\(\s*[\"']%s[\"']" % n, texto):
            return True
        if re.search(r"(?<![\w-])%s\.py\b" % n, texto):
            return True
    return False


def pruebas_python_a_sumar(rutas, listar, leer, umbral=UMBRAL_IMPORTADORES):
    """Qué pruebas de Python tiene que correr la puerta para los .py que cambió la tarea.

    `rutas`: lo que devuelve `_tocados_por_la_tarea` (relativas a la raíz del repo).
    `listar`: carpeta → nombres de archivo que hay en ella (`[]` si no existe). Solo se busca en la
    MISMA carpeta del módulo: uno cuyas pruebas viven en una subcarpeta (`tests/`) sale como «sin
    prueba» y la puerta lo dice en su salida en vez de fingir cobertura.
    `leer`: ruta → texto del archivo (`""` si no se puede leer).

    Devuelve `{"por_carpeta": {carpeta: [pruebas]}, "completas": [carpetas], "sin_prueba": [.py]}`:
    las pruebas a correr en cada carpeta; las carpetas que deben correr ENTERAS (porque más de
    `umbral` pruebas importan lo que se tocó); y los .py que no tienen ninguna prueba (la puerta
    solo puede comprobar que compilan, y lo dice). Todo ordenado y sin repetidos.
    """
    por_carpeta, completas, sin_prueba, textos = {}, set(), [], {}

    def texto(ruta):
        if ruta not in textos:
            textos[ruta] = leer(ruta) or ""
        return textos[ruta]

    for ruta in sorted({(r or "").strip() for r in (rutas or [])}):
        carpeta, _, nombre = ruta.rpartition("/")
        if not carpeta or not nombre.endswith(".py") or nombre.startswith("__") or nombre == "conftest.py":
            continue
        pruebas = [n for n in listar(carpeta) if es_prueba_py(n)]
        if es_prueba_py(nombre):
            if nombre in pruebas:
                por_carpeta.setdefault(carpeta, set()).add(ruta)
            continue
        modulo = nombre[:-3]
        propias = {
            n for n in pruebas
            if any(n in ("test_%s.py" % v, "%s_test.py" % v) for v in _nombres_de(modulo))
        }
        importan = {n for n in pruebas if n not in propias and _importa(texto(carpeta + "/" + n), modulo)}
        if not (propias or importan):
            sin_prueba.append(ruta)
            continue
        por_carpeta.setdefault(carpeta, set()).update(carpeta + "/" + n for n in propias | importan)
        if len(importan) > umbral:
            completas.add(carpeta)
    return {
        "por_carpeta": {c: sorted(v) for c, v in sorted(por_carpeta.items())},
        "completas": sorted(completas),
        "sin_prueba": sorted(sin_prueba),
    }


#: Lo que solo pytest entiende: funciones `def test_…` sueltas, `import pytest`, `@pytest.…`.
_PIDE_PYTEST = re.compile(r"(?m)^(?:async[ \t]+)?def[ \t]+test_|^[ \t]*(?:import|from)[ \t]+pytest\b|@pytest\.")


def necesita_pytest(texto):
    """¿Esta prueba hay que correrla con pytest y no con unittest?

    MEDIDO (2026-10-20): `python3 -m unittest test_registro.py` sobre una prueba con funciones
    `def test_…` sueltas (scripts/puente/flujos/test_registro.py, native/astraura-voice/chatterbox/
    test_servidor.py) carga el archivo sin error y dice «Ran 0 tests … OK»: un verde que no comprobó
    nada. pytest, en cambio, corre esas funciones Y las clases `unittest.TestCase`."""
    return bool(_PIDE_PYTEST.search(texto or ""))


def repartir_por_corredor(pruebas, leer):
    """Parte las rutas de prueba entre sus dos corredores: `{"unittest": […], "pytest": […]}`.

    `leer`: ruta → texto (`""` si no se puede leer; entonces va a unittest, el corredor de siempre
    de estas carpetas). Cada lista sale ordenada y sin repetidos."""
    salida = {"unittest": [], "pytest": []}
    for ruta in sorted(set(pruebas or [])):
        salida["pytest" if necesita_pytest(leer(ruta)) else "unittest"].append(ruta)
    return salida


# ───────────────────────────────── Guardia de pruebas ─────────────────────────────────

GUARDIA_CONFIG_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "config", "pruebas-guardia.json")


def _leer_guardia_config():
    """Lee config/pruebas-guardia.json y devuelve la lista de guardias."""
    try:
        with open(GUARDIA_CONFIG_PATH, encoding="utf-8") as f:
            return json.load(f).get("guardia_pruebas", [])
    except (OSError, ValueError):
        return []


def _descubrir_pruebas_recursivas(raiz_repo, patron="src/**/__tests__/*.test.ts", excluye=None):
    """Descubre TODOS los archivos de prueba bajo src/ recursivamente (readdirSync).

    `excluye`: lista de prefijos de ruta a excluir (ej. ["src/lib/__tests__/"]).
    Devuelve lista ordenada de rutas relativas a la raíz del repo.
    """
    import glob
    excluye = excluye or []
    patron_abs = os.path.join(raiz_repo, patron)
    encontrados = glob.glob(patron_abs, recursive=True)
    relativas = []
    for abs_path in encontrados:
        try:
            rel = os.path.relpath(abs_path, raiz_repo)
            rel = rel.replace("\\", "/")
            if not any(rel.startswith(e) for e in excluye):
                relativas.append(rel)
        except ValueError:
            continue
    return sorted(relativas)


def pruebas_guardia_a_sumar(rutas_tocadas, existe, raiz_repo=None):
    """Qué pruebas de la guardia hay que sumar para las rutas tocadas.

    Lee config/pruebas-guardia.json y:
    - Para guardias de tipo "test-file": suma si la ruta tocada está bajo su "ruta"
    - Para guardias de tipo "recursive-discovery": descubre todas las pruebas bajo src/
      recursivamente (readdirSync) y suma las que NO estén en "excluye"

    Devuelve lista ordenada y sin repetidos de rutas de prueba adicionales.
    """
    raiz_repo = raiz_repo or os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
    guardias = _leer_guardia_config()
    extra = set()

    for g in guardias:
        if g.get("tipo") == "test-file":
            ruta_guardia = g.get("ruta", "")
            if ruta_guardia and any(r.startswith(ruta_guardia) for r in (rutas_tocadas or [])):
                archivo = g.get("archivo")
                if archivo and existe(archivo):
                    extra.add(archivo)
        elif g.get("tipo") == "recursive-discovery":
            if any(r.startswith("src/") for r in (rutas_tocadas or [])):
                excluye = g.get("excluye", [])
                descubiertas = _descubrir_pruebas_recursivas(raiz_repo, g.get("patron", "src/**/__tests__/*.test.ts"), excluye)
                for d in descubiertas:
                    if existe(d):
                        extra.add(d)

    return sorted(extra)


def orden_vitest_con_guardia(extras, base="src/lib/__tests__", raiz_repo=None, rutas_tocadas=None, existe=None):
    """El comando completo de la puerta: siempre `base`, más lo que toque la tarea, más la guardia."""
    if rutas_tocadas is not None and existe is not None:
        guardia_extras = pruebas_guardia_a_sumar(rutas_tocadas, existe, raiz_repo)
        extras = list(set(extras) | set(guardia_extras))
    return "npx vitest run " + " ".join([base] + list(extras))
