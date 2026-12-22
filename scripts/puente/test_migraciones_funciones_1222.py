"""Guardia SEG1222B7 · Toda función SQL nueva declara a quién se abre.

Desde el 22-12 (migración 20261222035850) las funciones que crea `postgres` ya no nacen
abiertas a visitantes (anon) ni a PUBLIC; pero sí a `authenticated` y `service_role`.
Para que nadie lo deje al azar, cada migración posterior que cree o reescriba una función
debe decir en el mismo archivo quién puede ejecutarla: un `grant execute on function <f>`
o un `revoke execute on function <f>`. Esta prueba lee las migraciones del repositorio
(solo lectura, sin red ni base de datos) y falla si alguna función queda sin declarar.

Correr: python3 -m unittest scripts/puente/test_migraciones_funciones_1222.py
"""

import os
import re
import unittest

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MIGRACIONES = os.path.join(RAIZ, "supabase", "migrations")
#: Versión de la migración B7. Solo se revisan las migraciones con versión MAYOR.
DESDE = "20261222035850"

_CUERPO = re.compile(r"\$([A-Za-z_][A-Za-z0-9_]*)?\$.*?\$\1\$", re.S)
_BLOQUE = re.compile(r"/\*.*?\*/", re.S)
_LINEA = re.compile(r"--[^\n]*")
_NOMBRE = r'((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)'
_CREA = re.compile(r"\bcreate\s+(?:or\s+replace\s+)?function\s+" + _NOMBRE + r"\s*\(", re.I)
_DECLARA = re.compile(
    r"\b(?:grant|revoke)\s+(?:all(?:\s+privileges)?|execute)\s+on\s+(?:function|routine)s?\s+" + _NOMBRE,
    re.I,
)


def _simple(nombre):
    """`public."Mi_Fn"` → `mi_fn`: sin esquema ni comillas, en minúsculas."""
    ultimo = re.split(r"\s*\.\s*", nombre.strip())[-1]
    return ultimo.strip('"').lower()


def limpiar(sql):
    """Quita cuerpos entre $$…$$ y comentarios, para no contar texto que no es orden. PURA."""
    sql = _CUERPO.sub(" ", sql)
    sql = _BLOQUE.sub(" ", sql)
    return _LINEA.sub(" ", sql)


def funciones_sin_declarar(sql):
    """Nombres (sin esquema) de las funciones creadas en `sql` sin grant/revoke execute. PURA."""
    limpio = limpiar(sql)
    creadas = []
    for m in _CREA.finditer(limpio):
        nombre = _simple(m.group(1))
        if nombre not in creadas:
            creadas.append(nombre)
    declaradas = {_simple(m.group(1)) for m in _DECLARA.finditer(limpio)}
    return [n for n in creadas if n not in declaradas]


def migraciones_a_revisar(nombres, desde=DESDE):
    """De una lista de archivos, los `.sql` con versión (14 cifras) mayor que `desde`. PURA."""
    fuera = []
    for n in sorted(nombres):
        m = re.match(r"^(\d{14})_.*\.sql$", n)
        if m and m.group(1) > desde:
            fuera.append(n)
    return fuera


class Reglas(unittest.TestCase):
    def test_funcion_sin_declarar_se_detecta(self):
        sql = "create or replace function public.prep_recipe(p bigint) returns void language sql as $$ select 1 $$;"
        self.assertEqual(funciones_sin_declarar(sql), ["prep_recipe"])

    def test_grant_o_revoke_la_declara(self):
        base = "create function public.f(a int) returns int language sql as $$ select a $$;\n"
        self.assertEqual(funciones_sin_declarar(base + "grant execute on function public.f(int) to authenticated;"), [])
        self.assertEqual(funciones_sin_declarar(base + "revoke execute on function f(int) from public, anon;"), [])
        self.assertEqual(funciones_sin_declarar(base + 'REVOKE ALL ON FUNCTION "f"(int) FROM PUBLIC;'), [])

    def test_otra_funcion_no_cuenta(self):
        sql = (
            "create function a() returns int language sql as $$ select 1 $$;\n"
            "create function b() returns int language sql as $$ select 2 $$;\n"
            "grant execute on function a() to service_role;"
        )
        self.assertEqual(funciones_sin_declarar(sql), ["b"])

    def test_comentarios_y_cuerpos_no_cuentan(self):
        sql = (
            "-- create function falsa() ...\n"
            "/* grant execute on function g() to anon; */\n"
            "create function g() returns void language plpgsql as $body$\n"
            "begin\n  -- grant execute on function g() to anon;\n  perform 1;\nend $body$;\n"
        )
        self.assertEqual(funciones_sin_declarar(sql), ["g"])

    def test_sin_funciones_no_pide_nada(self):
        self.assertEqual(funciones_sin_declarar("create table t(id int); alter table t enable row level security;"), [])

    def test_solo_versiones_posteriores_a_b7(self):
        nombres = [
            "20261222034048_parte_b.sql",
            "20261222035850_seguridad_1222_b7_funciones_nuevas_cerradas.sql",
            "20261223000000_semillas_tope_por_persona.sql",
            "Icon",
            "notas.md",
        ]
        self.assertEqual(migraciones_a_revisar(nombres), ["20261223000000_semillas_tope_por_persona.sql"])


class Repositorio(unittest.TestCase):
    """La guardia real: las migraciones posteriores a B7 que hay en el repositorio."""

    def test_toda_funcion_nueva_declara_a_quien_se_abre(self):
        if not os.path.isdir(MIGRACIONES):
            self.skipTest("sin supabase/migrations en este árbol")
        fallos = []
        for nombre in migraciones_a_revisar(os.listdir(MIGRACIONES)):
            with open(os.path.join(MIGRACIONES, nombre), encoding="utf-8") as f:
                faltan = funciones_sin_declarar(f.read())
            if faltan:
                fallos.append("%s: %s" % (nombre, ", ".join(faltan)))
        self.assertEqual(
            fallos,
            [],
            "Cada función nueva debe declarar a quién se abre en su migración "
            "(`revoke execute on function … from public, anon` y `grant execute … to authenticated` "
            "o solo `service_role`): " + "; ".join(fallos),
        )


if __name__ == "__main__":
    unittest.main()
