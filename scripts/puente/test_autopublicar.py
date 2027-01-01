#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de la autopublicación (director de producción y publicación). Sin red, sin git real,
sin procesos ni ~/.starseed: todo pasa por un `Medios` falso."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autopublicar as A  # noqa: E402

SHA = "a" * 40
T0 = 1_800_000_000.0
CLAVE_FALSA = "sk-" + "x" * 30  # se monta en tiempo de ejecución (protección de secretos de GitHub)


def _g(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=True).stdout.strip()


class Falso(object):
    def __init__(self, **o):
        self.version_servida_valor = o.pop("version_servida", None)
        self.o = dict(dict(encendido=True, manual=False, pendientes=3, diff="+hola\n", archivos="src/a.ts",
                           pruebas=(True, "ok"), jev=False, runs=[], deploys=[], estados=[], http=200,
                           ancestro=True, push_rc=0), **o)
        self.pushes, self.avisos = [], []
        self.colas = {}
        self.filas_capas, self.peticiones_compilar, self.avisos_capas = [], [], []
        if self.version_servida_valor is not None:
            self.version_servida = lambda: self.version_servida_valor

    def interruptor(self):
        return self.o["encendido"]

    def publicando_a_mano(self):
        return self.o["manual"]

    def git(self, args, timeout=None):
        c = args[0]
        if c == "rev-parse":
            return 0, SHA, ""
        if c == "rev-list":
            return 0, str(self.o["pendientes"]), ""
        if c == "diff":
            return 0, (self.o["archivos"] if "--name-only" in args else self.o["diff"]), ""
        if c == "show":
            return 0, self.o.get("sql", ""), ""
        if c == "log":
            return 0, "Ola X · tarea\nOla Y · otra", ""
        if c == "merge-base":
            if args[-1] == "HEAD":  # PUB1115P: «¿main local contiene este sha?»
                return (0 if self.o.get("contiene", True) else 1), "", ""
            return (0 if self.o["ancestro"] else 1), "", ""
        if c == "cherry":
            return 0, self.o.get("cherry", ""), ""
        if c == "push":
            self.pushes.append(args)
            return self.o["push_rc"], "", "rechazado" if self.o["push_rc"] else ""
        return 0, "", ""

    def gh(self, ruta):
        if "actions/workflows" in ruta:
            return {"workflow_runs": self.o["runs"]}
        if ruta.endswith("statuses?per_page=3"):
            return self.o["estados"]
        if "deployments?sha=" in ruta:
            return self.o["deploys"]
        return None

    def log_fallido(self, _id):
        return self.o.get("log_fallido", "Build de producción (next build): heap out of memory")

    def leer_cola(self, nombre):
        return list(self.colas.get(nombre) or [])

    def guardar_cola(self, nombre, tareas):
        self.colas[nombre] = tareas

    def http(self, _url):
        return self.o["http"]

    def pruebas_python(self, _sha):
        return self.o["pruebas"]

    def jev_opina(self, resumen):
        self.resumen_jev = resumen
        j = self.o["jev"]
        if isinstance(j, dict):
            return j
        return {"respuesta": "no", "confianza": 0.97} if j else {"respuesta": "sí", "confianza": 0.9}

    def puerta_estado(self):
        return self.o.get("puerta"), self.o.get("puerta_edad")

    def peticion(self):
        p, self.o["peticion"] = self.o.get("peticion"), None
        return p

    def vetos_externos(self):
        return set(self.o.get("vetos", ()))

    def avisar(self, texto, tipo="informe"):
        self.avisos.append(texto)

    # (capas) lo que toca disco/canal en la publicación: aquí solo se anota, nada real
    def registrar_capas(self, sha, filas):
        self.filas_capas.extend(dict(f, sha=sha) for f in filas)

    def pedir_compilacion(self, sha, cambios):
        self.peticiones_compilar.append({"sha": sha, "cambios": list(cambios)})

    def avisar_capas(self, texto):
        self.avisos_capas.append(texto)


def run(estado, conclusion="success"):
    return {"head_sha": SHA, "status": estado, "conclusion": conclusion, "html_url": "https://ci/1", "id": 1,
            "created_at": "2026-10-07T15:00:00Z"}


# Log de ejemplo de `gh run view --log-failed` en un run de Vitest en rojo (sin red), con un
# encabezado repetido al final (la sección de resumen repite los FAIL con idéntico contenido).
LOG_VITEST = "\n".join([
    "2026-10-29T08:01:01.2Z ##[group]Run npx vitest run",
    " FAIL  src/lib/__tests__/medidores.test.ts > medicion > avanceCombinado suma las capas",
    "AssertionError: expected 3 to be 4",
    "",
    " ❯ src/lib/__tests__/medidores.test.ts:82:35",
    " FAIL  src/lib/__tests__/mension.test.ts > nivelLuego salta la pausa",
    "Error: el nivel no saltó la pausa",
    " ❯ src/lib/__tests__/mension.test.ts:31:9",
    "Test Files  2 failed | 20 passed (22)",
    "     Tests  6 failed | 17050 passed (17056)",
    " FAIL  src/lib/__tests__/medidores.test.ts > medicion > avanceCombinado suma las capas",
    "AssertionError: expected 3 to be 4"])

# El mismo caso con unittest: el archivo sale del traceback (`File "…"`) y ERROR también cuenta.
LOG_UNIT = "\n".join([
    "======================================================================",
    "FAIL: test_emitir_que_lanza (test_publ.C.test_emitir)",
    "Traceback (most recent call last):",
    '  File "scripts/puente/test_publ.py", line 12, in test_emitir',
    "AssertionError: no frenó",
    "======================================================================",
    "ERROR: test_niveles (test_publ.C.test_niveles)",
    "RuntimeError: se agotó el nivel sin prueba"])


class Puertas(unittest.TestCase):
    def test_apagado_no_toca_nada(self):
        m = Falso(encendido=False)
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "apagado")
        self.assertEqual(m.pushes, [])

    def test_publicacion_manual_en_curso_espera(self):
        self.assertEqual(A.pasada(Falso(manual=True), {}, T0)["fase"], "esperando")

    def test_sin_commits_esta_al_dia(self):
        self.assertEqual(A.pasada(Falso(pendientes=0), {}, T0)["fase"], "al-dia")

    def test_un_secreto_veta_el_lote_sin_publicar_ni_decir_el_valor(self):
        m = Falso(diff="+++ b/src/x.ts\n@@ -0,0 +1 @@\n+const k = '%s'\n" % CLAVE_FALSA)
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn(SHA, e["vetados"])
        self.assertEqual(m.pushes, [])
        self.assertNotIn(CLAVE_FALSA, " ".join(m.avisos) + str(e))

    def test_el_mismo_bloqueo_no_se_repite_en_el_chat_con_cada_commit(self):
        diff = "+++ b/src/x.ts\n@@ -0,0 +1 @@\n+const k = '%s'\n" % CLAVE_FALSA
        m = Falso(diff=diff)
        e = A.pasada(m, {}, T0)
        self.assertEqual(len(m.avisos), 1)
        e = dict(e, vetados={})  # llega un commit nuevo con el mismo problema
        e = A.pasada(m, e, T0 + 300)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(len(m.avisos), 1)

    def test_jev_puede_frenar(self):
        e = A.pasada(Falso(jev=True), {}, T0)
        self.assertEqual((e["fase"], e["detalle"]), ("bloqueado", "Jev frenó el lote (seguro al 0,97)"))
        self.assertEqual(e["jev"]["decision"], "frena")

    def test_una_duda_de_jev_no_frena_y_se_dice(self):
        # (2026-10-08) Jev frenó 8 de 8 lotes con p 0,84–0,85: eso ya no basta para frenar.
        m = Falso(jev={"respuesta": "no", "confianza": 0.85})
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "ci")
        self.assertEqual(e["jev"]["decision"], "duda")
        self.assertIn("Jev dudaba (0,85)", m.avisos[-1])

    def test_jev_ve_tareas_no_salvavidas(self):
        r = A.resumen_para_jev(["salvavidas · X1: trabajo del agente", "chore(memoria): algo",
                                "Ola 1007C · capas · CPA1007A: Capas · catálogo", "Arreglo de la dirección"], 4)
        self.assertEqual(r["tareas_integradas"], ["CPA1007A: Capas · catálogo"])
        self.assertEqual(r["commits_de_respaldo_omitidos"], 2)
        self.assertEqual(r["commits_de_la_direccion"], ["Arreglo de la dirección"])

    def test_jev_ve_las_tareas_con_los_formatos_reales(self):
        """Los asuntos de la casa llevan el ID de tres maneras; Jev debe verlas.

        Con el patrón viejo, `tareas_integradas` llegaba VACÍO a Jev: el juez
        valoraba un lote sin saber qué tareas contenía y frenaba la
        autopublicación sin motivo.
        """
        r = A.resumen_para_jev([
            "LIB1213 · LIB1213G3: IDE de cada canal · skills 1213",
            "fix(pruebas): el catálogo de skills (SUP1213F)",
            "config(skills): fuera del enlace automático (DIR1213A)",
            "SUP1213E: los webhooks leen ~/.starseed/env",
            "chore(memoria): aprendizaje de la ola",
            "salvavidas · LIB1213G3: trabajo del agente",
        ], 3)
        ids = [t.split(":", 1)[0] for t in r["tareas_integradas"]]
        self.assertIn("LIB1213G3", ids)
        self.assertIn("SUP1213F", ids)
        self.assertIn("DIR1213A", ids)
        self.assertIn("SUP1213E", ids)
        # El ruido sigue fuera y el título va con su tarea.
        self.assertEqual(r["commits_de_respaldo_omitidos"], 2)
        self.assertTrue(any(t.startswith("SUP1213E: ") for t in r["tareas_integradas"]))

    def test_jev_ve_las_propuestas_de_cambios(self):
        """(INT0101B) «ID · título (PR #N)» es una tarea, y su unión en main no la cuenta dos veces."""
        r = A.resumen_para_jev([
            "INT0101A · La prueba de cápsulas ya no caduca al cambiar de trimestre (PR #84)",
            "A1V0101 · El vigía del A1 vuelve a mirar: una prueba lo dejó dormido",
            "INT0101A · La prueba de cápsulas ya no caduca al cambiar de trimestre",
            "INT1222-X · Contrato: el dato exacto de la primera ronda",
            "Merge remote-tracking branch 'origin/main'",
            "Apartado · sin identificador",
        ], 10)
        self.assertEqual(r["tareas_integradas"], [
            "INT0101A: La prueba de cápsulas ya no caduca al cambiar de trimestre",
            "A1V0101: El vigía del A1 vuelve a mirar: una prueba lo dejó dormido",
            "INT1222-X: Contrato: el dato exacto de la primera ronda",
        ])
        self.assertEqual(r["commits_de_la_direccion"],
                         ["Merge remote-tracking branch 'origin/main'", "Apartado · sin identificador"])

    def test_publicar_sin_jev_levanta_solo_un_veto_de_jev(self):
        m = Falso(jev=True, peticion={"accion": "saltar-jev", "sha": SHA})
        e = A.pasada(m, {"vetados": {SHA: "Jev frenó el lote (seguro al 0,97)"}, "fase": "bloqueado"}, T0)
        self.assertEqual(e["fase"], "ci")
        self.assertEqual(e["jev"]["decision"], "saltado")
        m = Falso(peticion={"accion": "saltar-jev", "sha": SHA})
        e = A.pasada(m, {"vetados": {SHA: "CI en rojo"}}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn("commit nuevo", e["detalle"])

    def test_revisar_ahora_vuelve_a_preguntar_a_jev(self):
        m = Falso(jev={"respuesta": "no", "confianza": 0.85}, peticion={"accion": "revisar", "sha": SHA})
        e = A.pasada(m, {"vetados": {SHA: "Jev frenó el lote"}, "fase": "bloqueado"}, T0)
        self.assertEqual(e["fase"], "ci")

    def test_pruebas_en_rojo_vetan_y_si_main_se_movio_se_reintenta(self):
        self.assertEqual(A.pasada(Falso(pruebas=(False, "1 failed")), {}, T0)["fase"], "bloqueado")
        self.assertEqual(A.pasada(Falso(pruebas=(None, "main cambió")), {}, T0)["fase"], "esperando")

    def test_un_sha_vetado_espera_un_commit_nuevo(self):
        e = A.pasada(Falso(), {"vetados": {SHA: "CI en rojo"}}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn("commit nuevo", e["detalle"])

    def test_un_veto_de_genesis_frena(self):
        m = Falso(vetos={SHA[:8]})
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(m.pushes, [])

    def test_ventana_entre_publicaciones(self):
        e = A.pasada(Falso(), {"ultima_publicacion": T0 - 60}, T0)
        self.assertEqual(e["fase"], "esperando")
        # dice cuándo sale el lote: «… hacia las HH:MM», 20 min después de la última
        sale = A.time.strftime("%H:%M", A.time.localtime(T0 - 60 + A.VENTANA_S))
        self.assertIn("hacia las %s" % sale, e["detalle"])


class CicloCompleto(unittest.TestCase):
    def test_del_lote_a_produccion_verificada(self):
        m = Falso()
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "ci")
        self.assertEqual(m.pushes[-1], ["push", "--force", "origin", "%s:refs/heads/produccion/candidato" % SHA])

        m.o["runs"] = [run("in_progress", None)]
        e = A.pasada(m, e, T0 + 300)
        self.assertEqual(e["fase"], "ci")

        m.o["runs"] = [run("completed", "success")]
        e = A.pasada(m, e, T0 + 900)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(m.pushes[-1], ["push", "origin", "%s:main" % SHA])  # sin force
        self.assertEqual(e["ultima_publicacion"], T0 + 900)

        m.o["deploys"] = [{"id": 7}]
        m.o["estados"] = [{"state": "in_progress"}]
        self.assertEqual(A.pasada(m, e, T0 + 1000)["fase"], "verificando")
        m.o["estados"] = [{"state": "success", "environment_url": "https://starseed-os.vercel.app"}]
        e = A.pasada(m, e, T0 + 1200)
        self.assertEqual(e["fase"], "publicado")
        self.assertEqual(e["historial"][-1]["resultado"], "publicado")
        self.assertIn("Autopublicación completa", m.avisos[-1])

    def test_ci_en_rojo_veta_y_trae_el_motivo(self):
        m = Falso(runs=[run("completed", "failure")])
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn("heap out of memory", m.avisos[-1])
        self.assertEqual([p for p in m.pushes if p[-1].endswith(":main")], [])

    def test_ci_que_no_termina_se_corta(self):
        m = Falso(runs=[run("in_progress", None)])
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 1)
        self.assertEqual(e["fase"], "bloqueado")

    def test_si_origin_avanzo_no_se_fuerza_nada(self):
        m = Falso(runs=[run("completed", "success")], ancestro=False)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "al-dia")
        self.assertEqual(m.pushes, [])

    def test_vercel_en_rojo_y_humo_fallido(self):
        base = {"fase": "verificando", "sha": SHA, "desde": T0}
        m = Falso(deploys=[{"id": 7}], estados=[{"state": "failure", "target_url": "https://vercel/x"}])
        self.assertEqual(A.pasada(m, base, T0 + 60)["fase"], "bloqueado")
        m = Falso(deploys=[{"id": 7}], estados=[{"state": "success"}], http=500)
        e = A.pasada(m, base, T0 + 60)
        self.assertEqual((e["fase"], e["historial"][-1]["resultado"]), ("bloqueado", "humo-fallido"))


class ConUnion(Falso):
    """Falso con `unir_origen` (el de verdad hace un merge «ours» bajo el cerrojo integrar)."""
    def __init__(self, union=(True, "abc1234"), **o):
        Falso.__init__(self, **o)
        self.union, self.uniones = union, []

    def unir_origen(self, head):
        self.uniones.append(head)
        return self.union


class OrigenNoAntecesor(unittest.TestCase):
    """(2026-10-12) 47 h sin publicar: main perdió dos commits ya publicados cuyo contenido volvió por
    otra vía; el CI pasaba y el push se negaba (no era avance rápido), lote tras lote."""

    def test_si_lo_de_origin_ya_esta_dentro_se_une_sin_gastar_ci(self):
        m = ConUnion(ancestro=False, cherry="- 0ee8171a salvavidas\n- ee6826bd Ola 1010S")
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "al-dia")
        self.assertEqual(m.uniones, [SHA])
        self.assertEqual(m.pushes, [])                     # ni candidato ni main
        self.assertFalse(hasattr(m, "resumen_jev"))         # ni Jev
        self.assertIn("sin cambiar el árbol", m.avisos[-1])

    def test_si_origin_trae_algo_nuevo_se_frena_sin_unir_ni_forzar(self):
        m = ConUnion(ancestro=False, cherry="- 0ee8171a ya está\n+ 1234abcd nuevo")
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn("1 commit(s) que main no tiene", e["detalle"])
        self.assertEqual((m.uniones, m.pushes), ([], []))
        avisos = len(m.avisos)
        e = A.pasada(m, e, T0 + 300)                         # la pasada siguiente no repite el aviso
        self.assertEqual((e["fase"], len(m.avisos), m.pushes), ("bloqueado", avisos, []))

    def test_si_no_se_puede_unir_se_dice_y_se_reintenta(self):
        m = ConUnion(ancestro=False, cherry="- 0ee8171a ya está", union=(False, "main se movió mientras esperaba"))
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertIn("main se movió", e["detalle"])
        self.assertEqual(m.pushes, [])

    def test_sin_unir_origen_en_los_medios_solo_se_frena(self):
        m = Falso(ancestro=False, cherry="- 0ee8171a ya está")
        self.assertEqual(A.pasada(m, {}, T0)["fase"], "bloqueado")
        self.assertEqual(m.pushes, [])

    def test_solo_ya_incluidos(self):
        self.assertTrue(A.solo_ya_incluidos("- a x\n- b y\n"))
        self.assertFalse(A.solo_ya_incluidos("- a x\n+ b y"))
        self.assertFalse(A.solo_ya_incluidos(""))


class Puro(unittest.TestCase):
    def test_nuestras_migraciones_aditivas_no_son_destructivas(self):
        sql = ("create table if not exists public.t (id uuid, o uuid references auth.users(id) on delete cascade);\n"
               "drop policy if exists p on public.t;\ncreate policy p on public.t for delete using (true);\n"
               "revoke all on public.t from anon;\n"
               "create function f() returns trigger language plpgsql as $$ begin delete from public.t; end $$;")
        self.assertEqual(A.analizar_lote("", {"supabase/migrations/1_t.sql": sql}), [])

    def test_el_evento_de_un_trigger_no_es_un_borrado(self):
        sql = ("drop trigger if exists r on public.v;\n"
               "create trigger r after insert or update or delete on public.v\n"
               "  for each row execute function public.f();\n"
               "create trigger s before update of titulo, clave on public.w for each row execute function public.g();")
        self.assertEqual(A.analizar_lote("", {"supabase/migrations/1_v.sql": sql}), [])
        b = A.analizar_lote("", {"supabase/migrations/1_v.sql": sql + "\ndelete from public.v where true;"})
        self.assertEqual(len(b), 1)

    def test_un_drop_table_si_lo_es(self):
        b = A.analizar_lote("", {"supabase/migrations/1_t.sql": "drop table public.t;"})
        self.assertEqual(len(b), 1)
        self.assertIn("la decide Maggasukha", b[0])

    def test_estado_ci_y_vercel(self):
        self.assertEqual(A.estado_ci([], SHA)[0], "sin-run")
        self.assertEqual(A.estado_ci([run("completed", "success"), {"head_sha": "otro"}], SHA)[0], "verde")
        self.assertEqual(A.estado_vercel([])[0], "esperando")
        self.assertEqual(A.estado_vercel([{"state": "error"}])[0], "fallo")

    def test_interruptor(self):
        self.assertTrue(A.encendido({"activo": True}))
        self.assertFalse(A.encendido({"activo": "si"}))
        self.assertFalse(A.encendido(None))



class EvidenciaYArbolLimpio(unittest.TestCase):
    """(OPA1011b) La salida de la puerta queda para MetaGenesis, y las pruebas corren sobre ESE commit."""

    def test_pruebas_en_rojo_guardan_su_salida(self):
        e = A.pasada(Falso(pruebas=(False, "FAIL: test_x (test_oracle_nodo.C.test_x)")), {}, T0)
        self.assertEqual(e["evidencia"], {"sha": SHA, "motivo": "pruebas del puente en rojo",
                                          "texto": "FAIL: test_x (test_oracle_nodo.C.test_x)"})

    def test_ci_en_rojo_guarda_el_registro(self):
        m = Falso(runs=[run("completed", "failure")])
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertIn("heap out of memory", e["evidencia"]["texto"])
        self.assertEqual(e["evidencia"]["motivo"], "CI en rojo")

    def test_sin_evidencia_no_se_inventa(self):
        self.assertNotIn("evidencia", A.vetar({}, SHA, "Jev frenó el lote", T0))

    def test_arbol_limpio_es_el_commit_y_no_el_arbol_vivo(self):
        import subprocess
        import tempfile

        def g(cwd, *a):
            return subprocess.run(["git", "-C", cwd] + list(a), capture_output=True, text=True)

        with tempfile.TemporaryDirectory() as raiz:
            g(raiz, "init", "-q", "-b", "main")
            g(raiz, "config", "user.email", "p@p")
            g(raiz, "config", "user.name", "p")
            os.makedirs(os.path.join(raiz, "scripts", "puente"))
            os.makedirs(os.path.join(raiz, "node_modules"))
            ruta = os.path.join(raiz, "scripts", "puente", "modulo.py")
            with open(ruta, "w") as f:
                f.write("BIEN = True\n")
            g(raiz, "add", "scripts")
            g(raiz, "commit", "-q", "-m", "c1")
            sha = g(raiz, "rev-parse", "HEAD").stdout.strip()
            with open(ruta, "w") as f:  # otro agente a medias, sin commit
                f.write("BIEN = (\n")

            def git(args, timeout=180):
                r = subprocess.run(["git"] + args, cwd=raiz, capture_output=True, text=True, timeout=timeout)
                return r.returncode, r.stdout.strip(), r.stderr.strip()

            destino = os.path.join(os.path.dirname(raiz), "arbol-pruebas-%d" % os.getpid())
            arbol = A.arbol_limpio(raiz, sha, git, destino)
            try:
                self.assertEqual(arbol, destino)
                with open(os.path.join(arbol, "scripts", "puente", "modulo.py")) as f:
                    self.assertEqual(f.read(), "BIEN = True\n")
                self.assertTrue(os.path.islink(os.path.join(arbol, "node_modules")))
            finally:
                A.quitar_arbol(raiz, destino, git)
            self.assertFalse(os.path.exists(destino))
            with open(ruta) as f:
                self.assertEqual(f.read(), "BIEN = (\n", "el trabajo a medias del otro agente sigue intacto")
            self.assertNotIn(destino, git(["worktree", "list"])[1])
            self.assertIsNone(A.arbol_limpio(raiz, "0" * 40, git, destino), "un sha que no existe no da árbol")


class ArbolBloqueado(unittest.TestCase):
    """(SUP0211D) Un `worktree add` cortado deja `arbol-pruebas` bloqueado «initializing»: el
    siguiente árbol limpio tiene que poder crearse, con la carpeta todavía ahí o ya borrada."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.raiz = os.path.join(self.dir, "repo")
        os.makedirs(self.raiz)
        self.destino = os.path.join(self.dir, "arbol-pruebas")
        _g(self.raiz, "init", "-q", "-b", "main")
        _g(self.raiz, "config", "user.email", "prueba@starseed.local")
        _g(self.raiz, "config", "user.name", "Prueba")
        with open(os.path.join(self.raiz, "a.txt"), "w") as f:
            f.write("uno\n")
        _g(self.raiz, "add", "a.txt")
        _g(self.raiz, "commit", "-q", "-m", "base")
        self.sha = _g(self.raiz, "rev-parse", "HEAD")

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def git(self, args, timeout=180):
        r = subprocess.run(["git"] + args, cwd=self.raiz, capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout.strip(), r.stderr.strip()

    def _bloqueado(self, dejar_carpeta):
        os.makedirs(os.path.dirname(self.destino), exist_ok=True)
        _g(self.raiz, "worktree", "add", "-q", "--detach", self.destino, "main")
        with open(os.path.join(self.raiz, ".git", "worktrees", "arbol-pruebas", "locked"), "w") as f:
            f.write("initializing")
        if not dejar_carpeta:
            shutil.rmtree(self.destino)

    def _otro_arbol_intacto(self):
        otro = os.path.join(self.dir, "otro")
        _g(self.raiz, "worktree", "add", "-q", "--detach", otro, "main")
        return otro

    def test_bloqueado_con_carpeta_no_frena_el_siguiente_arbol_limpio(self):
        self._bloqueado(dejar_carpeta=True)
        otro = self._otro_arbol_intacto()
        A.quitar_arbol(self.raiz, self.destino, self.git)
        self.assertFalse(os.path.exists(self.destino))
        self.assertTrue(os.path.isdir(otro), "el otro worktree no se toca")
        self.assertEqual(A.arbol_limpio(self.raiz, self.sha, self.git, self.destino), self.destino)
        A.quitar_arbol(self.raiz, self.destino, self.git)

    def test_bloqueado_sin_carpeta_no_frena_el_siguiente_arbol_limpio(self):
        self._bloqueado(dejar_carpeta=False)
        otro = self._otro_arbol_intacto()
        A.quitar_arbol(self.raiz, self.destino, self.git)
        self.assertNotIn(self.destino, self.git(["worktree", "list"])[1])
        self.assertTrue(os.path.isdir(otro), "el otro worktree no se toca")
        self.assertEqual(A.arbol_limpio(self.raiz, self.sha, self.git, self.destino), self.destino)
        A.quitar_arbol(self.raiz, self.destino, self.git)


class FlujosWebhooks(unittest.TestCase):
    """(FLU1014G) `autopublicar` avisa «publicada» al gancho de Flujos sin frenar nada."""

    def test_publicacion_buena_llama_emitir_una_vez_con_su_sha(self):
        import unittest.mock as umock
        import sys
        mock_pw = umock.MagicMock()
        mock_pw.emitir = umock.MagicMock(return_value={"enviado": True, "motivo": "ok"})
        sys.modules["produccion_webhooks"] = mock_pw
        m = Falso()
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "asuntos": ["Ola X · CPA1000: algo"]}
        m.o["estados"] = [{"state": "success", "environment_url": "https://v/1"}]
        m.o["deploys"] = [{"id": 1}]
        m.o["http"] = 200
        e = A.pasada(m, base, T0 + 1200)
        mock_pw.emitir.assert_called_once()
        args, kwargs = mock_pw.emitir.call_args
        self.assertEqual(args[0], "produccion.publicada")
        datos = args[1]
        self.assertEqual(datos["sha"], SHA)
        self.assertIn("medios", datos)
        self.assertIn("tareas", datos)
        self.assertEqual(e["fase"], "publicado")
        self.assertTrue(e.get("aviso_flujos"))
        self.assertEqual(e.get("motivo"), "ok")

    def test_emitir_que_lanza_no_frena_la_publicacion(self):
        import unittest.mock as umock
        mock_pw = umock.MagicMock()
        mock_pw.emitir.side_effect = RuntimeError("falla simulada")
        sys.modules["produccion_webhooks"] = mock_pw
        # Reimportar autopublicar no es necesario: el import interno busca en sys.modules
        # Pero como `autopublicar` ya cargó su propio código, cuando ejecuta `import produccion_webhooks as pw`
        # busca en sys.modules y encuentra el mock.
        m = Falso()
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "asuntos": ["Ola Y · CPA2000: otra"]}
        m.o["estados"] = [{"state": "success", "environment_url": "https://v/2"}]
        m.o["deploys"] = [{"id": 2}]
        m.o["http"] = 200
        e = A.pasada(m, base, T0 + 1200)
        # Aunque `emitir` lanza, la publicación sigue dándose por publicada
        self.assertEqual(e["fase"], "publicado")
        self.assertFalse(e.get("aviso_flujos"))
        self.assertEqual(e.get("motivo"), "emisión falló")


class ConfirmadoPorVersion(unittest.TestCase):
    """Pruebas de la función pura `confirmado_por_version`."""

    def test_ambos_none_falso(self):
        self.assertFalse(A.confirmado_por_version(None, None))

    def test_uno_none_falso(self):
        self.assertFalse(A.confirmado_por_version(SHA, None))
        self.assertFalse(A.confirmado_por_version(None, SHA))

    def test_vacio_falso(self):
        self.assertFalse(A.confirmado_por_version("", SHA))
        self.assertFalse(A.confirmado_por_version(SHA, ""))

    def test_distintos_falso(self):
        self.assertFalse(A.confirmado_por_version(SHA, "b" * 40))

    def test_iguales_true(self):
        self.assertTrue(A.confirmado_por_version(SHA, SHA))

    def test_mayusculas_true(self):
        self.assertTrue(A.confirmado_por_version(SHA, SHA.upper()))
        self.assertTrue(A.confirmado_por_version(SHA.upper(), SHA))


class VersionServida(unittest.TestCase):
    """Pruebas de la integración de version_servida en _seguir_vercel."""

    def setUp(self):
        import urllib.request
        self.original_urlopen = urllib.request.urlopen

    def tearDown(self):
        import urllib.request
        urllib.request.urlopen = self.original_urlopen

    def _mock_urlopen(self, status=200, body=b'{}'):
        def mock_urlopen(req, timeout=30):
            class Resp:
                def __enter__(self): return self
                def __exit__(self, *a): pass
                def read(self): return body
                status = status
            return Resp()
        import urllib.request
        urllib.request.urlopen = mock_urlopen

    def test_sin_estados_12_min_web_sirve_sha_publica(self):
        """(a) Sin estados, 12 min después, la web sirve el sha del candidato → publica."""
        m = Falso(deploys=[{"id": 7}], estados=[], http=200, version_servida=SHA)
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 1}
        self._mock_urlopen(200, b'{"sha": "%s"}' % SHA.encode())
        e = A.pasada(m, base, T0 + 12 * 60)
        self.assertEqual(e["fase"], "publicado")
        self.assertEqual(e["historial"][-1]["resultado"], "publicado")
        self.assertTrue(any("Vercel no publicó su estado en GitHub; confirmado por /version.json" in a for a in m.avisos))

    def test_sin_estados_web_sirve_otro_sha_sigue_verificando(self):
        """(b) Sin estados y la web sirve OTRO sha → sigue verificando."""
        m = Falso(deploys=[{"id": 7}], estados=[], http=200)
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 1}
        self._mock_urlopen(200, b'{"sha": "%s"}' % ("b" * 40).encode())
        e = A.pasada(m, base, T0 + 12 * 60)
        self.assertEqual(e["fase"], "verificando")

    def test_sin_estados_5_min_no_llama_version_servida(self):
        """(c) Sin estados pero solo 5 min → sigue verificando y no se llama a version_servida."""
        m = Falso(deploys=[{"id": 7}], estados=[], http=200)
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 1}
        called = []
        def mock_urlopen(req, timeout=30):
            called.append(req.full_url)
            class Resp:
                def __enter__(self): return self
                def __exit__(self, *a): pass
                def read(self): return b'{"sha": "%s"}' % SHA.encode()
                status = 200
            return Resp()
        import urllib.request
        urllib.request.urlopen = mock_urlopen
        e = A.pasada(m, base, T0 + 5 * 60)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(len(called), 0, "version_servida no debe llamarse antes de 10 min")

    def test_con_estado_pending_sigue_verificando_aunque_web_sirva_sha(self):
        """(d) Con un estado 'pending' → sigue verificando aunque la web sirva el sha."""
        m = Falso(deploys=[{"id": 7}], estados=[{"state": "pending"}], http=200)
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 1}
        self._mock_urlopen(200, b'{"sha": "%s"}' % SHA.encode())
        e = A.pasada(m, base, T0 + 12 * 60)
        self.assertEqual(e["fase"], "verificando")

    def test_medios_sin_version_servida_como_antes(self):
        """(e) Un Medios sin version_servida → comportamiento anterior (sigue verificando hasta 45 min)."""
        # Falso no tiene version_servida, así que se usa el comportamiento por defecto
        m = Falso(deploys=[{"id": 7}], estados=[], http=200)
        base = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 1}
        self._mock_urlopen(200, b'{"sha": "%s"}' % SHA.encode())
        e = A.pasada(m, base, T0 + 12 * 60)
        # Sin version_servida en Falso, debe seguir verificando (no tiene el método)
        self.assertEqual(e["fase"], "verificando")


class CiRojoACola(unittest.TestCase):
    """(PUB1029G) El CI en rojo no espera solo: se convierte en tareas `CIR<MMDD><n>` del enjambre."""

    def test_fallos_de_log_agrupa_por_archivo_y_no_duplica_el_resumen(self):
        fs = A.fallos_de_log(LOG_VITEST)
        self.assertEqual({f["archivo"] for f in fs},
                         {"src/lib/__tests__/medidores.test.ts", "src/lib/__tests__/mension.test.ts"})
        medidores = [f for f in fs if f["archivo"].endswith("medidores.test.ts")]
        self.assertTrue(any("avanceCombinado suma las capas" in f["nombre"] for f in medidores))
        self.assertIn("AssertionError: expected 3 to be 4", medidores[0]["detalle"])
        self.assertNotIn("Test Files", medidores[0]["detalle"])

    def test_unittest_resuelve_el_archivo_por_el_traceback(self):
        fs = A.fallos_de_log(LOG_UNIT)
        self.assertEqual({f["archivo"] for f in fs}, {"scripts/puente/test_publ.py"})
        self.assertEqual(len(fs), 2)
        self.assertTrue(any("test_emitir_que_lanza" in f["nombre"] for f in fs))
        self.assertTrue(any("test_niveles" in f["nombre"] for f in fs))
        self.assertIn("AssertionError: no frenó", fs[0]["detalle"])

    def test_cola_ci_rojo_una_tarea_por_archivo_con_reglas(self):
        tareas = A.cola_ci_rojo(LOG_VITEST, "1029", [], "https://ci/1")
        self.assertEqual([t["id"] for t in tareas], ["CIR10291", "CIR10292"])
        medidores = [t for t in tareas if t["archivos"] == ["src/lib/__tests__/medidores.test.ts"]]
        self.assertEqual(medidores[0]["titulo"], "Arreglar la prueba del CI: medidores.test.ts")
        self.assertIn("avanceCombinado suma las capas", medidores[0]["prompt"])
        self.assertIn("AssertionError: expected 3 to be 4", medidores[0]["prompt"])
        self.assertIn("Reglas de la casa", medidores[0]["prompt"])
        self.assertIn("https://ci/1", medidores[0]["prompt"])
        self.assertNotIn("sk-", "".join(t["prompt"] for t in tareas))

    def test_no_repite_un_archivo_que_ya_tiene_tarea_pendiente(self):
        previa = [{"id": "CIR10291", "archivos": ["src/lib/__tests__/medidores.test.ts"], "prompt": "antes"}]
        tareas = A.cola_ci_rojo(LOG_VITEST, "1029", previa, None)
        self.assertEqual(len(tareas), 2)
        self.assertEqual(tareas[0]["id"], "CIR10291")
        self.assertEqual(tareas[0]["prompt"], "antes")
        self.assertEqual([t["id"] for t in tareas[1:]], ["CIR10292"])
        self.assertEqual(tareas[1]["archivos"], ["src/lib/__tests__/mension.test.ts"])

    def test_log_sin_fallos_de_codigo_no_escribe_cola(self):
        m = Falso(runs=[run("completed", "failure")])
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(m.colas, {})
        self.assertIn("CI en rojo", e["detalle"])

    def test_pasa_de_ci_rojo_a_tareas_del_enjambre(self):
        m = Falso(runs=[run("completed", "failure")], log_fallido=LOG_VITEST)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "bloqueado")
        mmdd = A.time.strftime("%m%d", A.time.localtime(T0 + 600))
        nombre = "cola-ci-rojo-%s.json" % mmdd
        self.assertEqual(sorted(m.colas), [nombre])
        tareas = m.colas[nombre]
        self.assertEqual(len(tareas), 2)
        self.assertEqual([t["id"] for t in tareas], ["CIR%s1" % mmdd, "CIR%s2" % mmdd])
        self.assertTrue(any("olas/%s" % nombre in a for a in m.avisos))
        self.assertNotIn("heap out of memory", "".join(t["prompt"] for t in tareas))


class TopeDeLasPruebas(unittest.TestCase):
    """(SUP0111M) Pasar del tope no es rojo: se reintenta tras una espera y solo a la tercera vez
    seguida con el mismo commit se veta (el 01-11 un tope vetó 51fb7aab y producción esperó 8 h)."""

    TOPE = A.TOPE_PRUEBAS + ": el pytest de scripts/enjambre seguía a los 45 min"

    def test_pasar_del_tope_espera_sin_vetar_y_avisa_una_vez(self):
        m = Falso(pruebas=(None, self.TOPE))
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "esperando")
        self.assertNotIn(SHA, e.get("vetados") or {})
        self.assertEqual(e["pruebas_tope"], {"sha": SHA, "t": T0, "veces": 1})
        self.assertEqual(len(m.avisos), 1)
        self.assertIn("No es rojo", m.avisos[0])

    def test_durante_la_espera_no_se_repiten_las_pruebas(self):
        llamadas = []
        m = Falso()
        m.pruebas_python = lambda sha: llamadas.append(sha) or (None, self.TOPE)
        e = A.pasada(m, {}, T0)
        e = A.pasada(m, e, T0 + 600)
        self.assertEqual(e["fase"], "esperando")
        self.assertIn("reintento hacia las", e["detalle"])
        self.assertEqual(len(llamadas), 1)
        self.assertEqual(len(m.avisos), 1)

    def test_a_la_tercera_vez_seguida_con_el_mismo_commit_se_veta(self):
        m = Falso(pruebas=(None, self.TOPE))
        e = A.pasada(m, {}, T0)
        e = A.pasada(m, e, T0 + A.ESPERA_TRAS_TOPE_S)
        self.assertEqual((e["fase"], e["pruebas_tope"]["veces"]), ("esperando", 2))
        e = A.pasada(m, e, T0 + 2 * A.ESPERA_TRAS_TOPE_S)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(e["vetados"][SHA], "pruebas del puente en rojo")
        self.assertIn("3 veces seguidas", e["evidencia"]["texto"])
        self.assertNotIn("pruebas_tope", e)

    def test_en_verde_tras_un_tope_sigue_al_ci_y_olvida_el_tope(self):
        m = Falso(pruebas=(None, self.TOPE))
        e = A.pasada(m, {}, T0)
        m.o["pruebas"] = (True, "ok")
        e = A.pasada(m, e, T0 + A.ESPERA_TRAS_TOPE_S)
        self.assertEqual(e["fase"], "ci")
        self.assertNotIn("pruebas_tope", e)

    def test_correr_pruebas_tiene_un_tope_para_todas_y_cortar_no_es_rojo(self):
        import subprocess
        reloj, vistos = [0.0], []

        def correr(orden, timeout=None, **_k):
            vistos.append((orden[0], round(timeout)))
            if orden[0] == "uno":
                reloj[0] += 1000  # la primera se come 1000 s del tope
                return type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()
            raise subprocess.TimeoutExpired(orden, timeout, output=b"....F..", stderr=b"test_lento corriendo")

        ok, detalle = A.correr_pruebas((("la primera", ["uno"]), ("la segunda", ["dos"])), "/tmp", {},
                                       tope_s=2700, correr=correr, reloj=lambda: reloj[0])
        self.assertIsNone(ok)
        self.assertEqual(vistos, [("uno", 2700), ("dos", 1700)])
        self.assertTrue(detalle.startswith(A.TOPE_PRUEBAS))
        self.assertIn("la segunda", detalle)
        self.assertIn("test_lento corriendo", detalle)

    def test_correr_pruebas_en_rojo_devuelve_la_salida(self):
        def correr(_orden, **_k):
            return type("R", (), {"returncode": 1, "stdout": "1 failed", "stderr": ""})()
        self.assertEqual(A.correr_pruebas((("x", ["x"]),), "/tmp", {}, tope_s=600, correr=correr),
                         (False, "1 failed"))


class PuertaDeIntegracion(unittest.TestCase):
    """(PUB1115P) La puerta une en main local, prueba y, en rojo, lo deshace: nada de esa unión se publica."""

    def test_secuencia_del_15_11_no_publica_lo_deshecho(self):
        enmarcha = {"nombre": "1115e", "paso": "pruebas", "resultado": None}
        m = Falso(puerta=enmarcha, puerta_edad=60)
        # 1. con la puerta probando, el lote no arranca: ni Jev, ni pruebas, ni candidato.
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "esperando")
        self.assertIn("hay una puerta de integración en marcha: 1115e, paso pruebas", e["detalle"])
        self.assertEqual(m.pushes, [])
        # 2. aun así un candidato ya subido (la pasada vio la unión antes de que la puerta arrancase):
        #    la puerta sale en rojo y deshace main -> el CI verde NO empuja nada.
        m = Falso(runs=[run("completed", "success")], contiene=False)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 900)
        self.assertEqual(e["fase"], "al-dia")
        self.assertIsNone(e["sha"])
        self.assertIn("el candidato ya no está en main (la puerta lo deshizo): rehago el lote", e["detalle"])
        self.assertEqual(m.pushes, [])
        # 3. la pasada siguiente parte de la cabeza actual (la base que restauró la puerta roja).
        m.o["contiene"] = True
        m.o["pendientes"] = 0
        self.assertEqual(A.pasada(m, e, T0 + 1200)["fase"], "al-dia")
        self.assertEqual(m.pushes, [])
        m.o["pendientes"] = 2
        e = A.pasada(m, e, T0 + 1500)
        self.assertEqual(e["fase"], "ci")
        self.assertEqual(m.pushes[-1][-1], "%s:refs/heads/produccion/candidato" % SHA)

    def test_candidato_perdido_en_cada_espera_no_empuja(self):
        for run_ in (run("in_progress", None), run("completed", "success"), run("completed", "failure")):
            m = Falso(runs=[run_], contiene=False)
            e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 5)
            self.assertEqual((e["fase"], e["sha"]), ("al-dia", None))
            self.assertEqual(m.pushes, [])
        # el CI que no cierra pero cuyos jobs acabaron en verde (segundo sitio de push) tampoco empuja
        m = Falso(runs=[run("in_progress", None)], contiene=False)
        m.gh = lambda ruta: ({"jobs": [{"status": "completed", "conclusion": "success"}]} if "/jobs" in ruta
                             else {"workflow_runs": [run("in_progress", None)]})
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 5)
        self.assertEqual(e["fase"], "al-dia")
        self.assertEqual(m.pushes, [])

    def test_main_cambia_mientras_se_prueba_no_sube_el_candidato(self):
        m = Falso(contiene=False)
        e = A.pasada(m, {}, T0)
        self.assertEqual((e["fase"], e["sha"]), ("al-dia", None))
        self.assertIn("el candidato ya no está en main", e["detalle"])
        self.assertEqual(m.pushes, [])

    def test_archivo_viejo_de_puerta_caida_no_frena_y_se_dice(self):
        viejo = {"nombre": "1115e", "paso": "pruebas"}
        m = Falso(puerta=viejo, puerta_edad=A.PUERTA_VIGENCIA_S + 1)
        e = A.pasada(m, {}, T0)
        self.assertEqual(e["fase"], "ci")
        self.assertTrue(any("ignoro el estado de la puerta de integración 1115e" in a for a in m.avisos))

    def test_puerta_terminada_o_sin_archivo_no_frena(self):
        for puerta in ({"nombre": "1115e", "paso": "terminado", "resultado": "ROJO (vitest): deshecho a ef6f544f3d"}, None):
            m = Falso(puerta=puerta, puerta_edad=10 if puerta else None)
            self.assertEqual(A.pasada(m, {}, T0)["fase"], "ci")
            self.assertFalse(any("ignoro" in a for a in m.avisos))

    def test_camino_verde_normal_intacto(self):
        m = Falso(puerta={"nombre": "1115d", "paso": "terminado"}, puerta_edad=5)
        e = A.pasada(m, {}, T0)
        m.o["runs"] = [run("completed", "success")]
        e = A.pasada(m, e, T0 + 900)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(m.pushes[-1], ["push", "origin", "%s:main" % SHA])

    def test_puro(self):
        self.assertEqual(A.puerta_en_marcha(None, None), (False, "", ""))
        self.assertEqual(A.puerta_en_marcha({"nombre": "x"}, 5), (False, "", ""))
        self.assertTrue(A.puerta_en_marcha({"nombre": "x", "paso": "unir"}, 5)[0])


class CuarentenaMain(unittest.TestCase):
    """(DIR1121C) La autopublicación llama a la cuarentena de main sucio antes de publicar."""

    def test_llama_cuarentena_antes_de_nuevo_lote(self):
        import unittest.mock as umock
        # Mock del módulo CUARENTENA en autopublicar
        mock_cuarentena = umock.MagicMock()
        mock_cuarentena.apartar_si_lleva_tiempo.return_value = False
        original_cuarentena = A.CUARENTENA
        A.CUARENTENA = mock_cuarentena
        try:
            m = Falso()
            e = A.pasada(m, {}, T0)
            # Verificar que se llamó a la cuarentena
            mock_cuarentena.apartar_si_lleva_tiempo.assert_called_once()
            # La publicación debe continuar normalmente (fase "ci")
            self.assertEqual(e["fase"], "ci")
        finally:
            A.CUARENTENA = original_cuarentena

    def test_cuarentena_con_excepcion_no_frena_publicacion(self):
        import unittest.mock as umock
        # Mock que lanza excepción
        mock_cuarentena = umock.MagicMock()
        mock_cuarentena.apartar_si_lleva_tiempo.side_effect = RuntimeError("error cuarentena")
        original_cuarentena = A.CUARENTENA
        A.CUARENTENA = mock_cuarentena
        try:
            m = Falso()
            e = A.pasada(m, {}, T0)
            # La publicación debe continuar aunque la cuarentena falle
            self.assertEqual(e["fase"], "ci")
        finally:
            A.CUARENTENA = original_cuarentena

    def test_sin_cuarentena_disponible_publicacion_normal(self):
        import unittest.mock as umock
        # Simular que CUARENTENA es None (módulo no disponible)
        original_cuarentena = A.CUARENTENA
        A.CUARENTENA = None
        try:
            m = Falso()
            e = A.pasada(m, {}, T0)
            self.assertEqual(e["fase"], "ci")
        finally:
            A.CUARENTENA = original_cuarentena


if __name__ == "__main__":
    unittest.main()
