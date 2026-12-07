"""Pruebas de arbol_de_trabajo: separar lo que ensucia el enjambre de lo ajeno."""

import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from arbol_de_trabajo import PROPIAS, RAIZ, clasificar, repartir, ruta_de, solo_es_nuestro


class TestRutaDe(unittest.TestCase):
    def test_modificado_en_el_indice(self):
        self.assertEqual(ruta_de("M  memory/aprendizaje-olas.md"), "memory/aprendizaje-olas.md")

    def test_modificado_en_el_arbol(self):
        self.assertEqual(ruta_de(" M src/app/page.tsx"), "src/app/page.tsx")

    def test_sin_seguimiento(self):
        self.assertEqual(ruta_de("?? scripts/puente/nuevo.py"), "scripts/puente/nuevo.py")

    def test_renombrado_se_queda_con_la_nueva(self):
        self.assertEqual(ruta_de("R  viejo.md -> memory/aprendizaje-olas.md"), "memory/aprendizaje-olas.md")

    def test_ruta_entrecomillada(self):
        self.assertEqual(ruta_de('?? "src/con espacio.tsx"'), "src/con espacio.tsx")

    def test_linea_vacia_o_corta(self):
        self.assertEqual(ruta_de(""), "")
        self.assertEqual(ruta_de("M"), "")


class TestRepartir(unittest.TestCase):
    def test_solo_la_memoria_del_enjambre(self):
        mias, ajenas = repartir("M  memory/aprendizaje-olas.md")
        self.assertEqual(mias, ["memory/aprendizaje-olas.md"])
        self.assertEqual(ajenas, [])

    def test_trabajo_ajeno_no_se_toca(self):
        mias, ajenas = repartir(" M src/app/page.tsx\n?? borrador.txt")
        self.assertEqual(mias, [])
        self.assertEqual(ajenas, ["src/app/page.tsx", "borrador.txt"])

    def test_mezcla(self):
        mias, ajenas = repartir("M  memory/aprendizaje-olas.md\n M src/app/page.tsx")
        self.assertEqual(mias, ["memory/aprendizaje-olas.md"])
        self.assertEqual(ajenas, ["src/app/page.tsx"])

    def test_arbol_limpio(self):
        self.assertEqual(repartir(""), ([], []))
        self.assertEqual(repartir("\n  \n"), ([], []))

    def test_conserva_el_orden(self):
        _, ajenas = repartir(" M b.ts\n M a.ts")
        self.assertEqual(ajenas, ["b.ts", "a.ts"])

    def test_una_ruta_parecida_no_cuela(self):
        # Prefijo del nombre propio: es ajena, y por tanto para el arranque.
        _, ajenas = repartir("?? memory/aprendizaje-olas.md.bak")
        self.assertEqual(ajenas, ["memory/aprendizaje-olas.md.bak"])


class TestClasificar(unittest.TestCase):
    """(2026-10-25, ENJ1025A) El guardia del orquestador separa además el ESTORBO: un
    `informe_analisis.md` suelto en la raíz paró el enjambre ~29 h por contarse como «ajeno»."""

    def test_el_informe_suelto_no_es_ajeno(self):
        mias, estorbo, ajenas = clasificar("?? informe_analisis.md")
        self.assertEqual((mias, estorbo, ajenas), ([], ["informe_analisis.md"], []))

    def test_reparte_en_tres_y_conserva_el_orden(self):
        mias, estorbo, ajenas = clasificar(
            " M src/b.ts\nM  memory/aprendizaje-olas.md\n?? informe_dream.md\n?? x.new\n M src/a.ts"
        )
        self.assertEqual(mias, ["memory/aprendizaje-olas.md"])
        self.assertEqual(estorbo, ["informe_dream.md", "x.new"])
        self.assertEqual(ajenas, ["src/b.ts", "src/a.ts"])

    def test_el_trabajo_ajeno_sigue_siendo_ajeno(self):
        _m, estorbo, ajenas = clasificar("?? borrador.txt\n?? docs/informe.md\n M informe_analisis.md")
        self.assertEqual(estorbo, [])
        self.assertEqual(ajenas, ["borrador.txt", "docs/informe.md", "informe_analisis.md"])

    def test_repartir_se_queda_como_estaba(self):
        # `repartir` no sabe de estorbo (lo usan quienes solo quieren separar lo propio).
        self.assertEqual(repartir("?? informe_analisis.md"), ([], ["informe_analisis.md"]))

    def test_arbol_limpio_y_lista_propia(self):
        self.assertEqual(clasificar(""), ([], [], []))
        self.assertEqual(clasificar("\n  \n"), ([], [], []))
        self.assertEqual(clasificar("?? notas/x.md", propias=("notas/x.md",)), (["notas/x.md"], [], []))


class TestSoloEsNuestro(unittest.TestCase):
    def test_si_cuando_solo_hay_memoria(self):
        self.assertTrue(solo_es_nuestro("M  memory/aprendizaje-olas.md"))

    def test_no_cuando_hay_algo_ajeno(self):
        self.assertFalse(solo_es_nuestro("M  memory/aprendizaje-olas.md\n M src/x.ts"))

    def test_no_con_el_arbol_limpio(self):
        # Sin nada que recoger no es «nuestro»: es que no hay nada.
        self.assertFalse(solo_es_nuestro(""))

    def test_la_lista_es_un_parametro(self):
        self.assertTrue(solo_es_nuestro("?? notas/x.md", propias=("notas/x.md",)))

    def test_la_lista_por_defecto_incluye_la_memoria(self):
        self.assertIn("memory/aprendizaje-olas.md", PROPIAS)


class TestColasVersionadas(unittest.TestCase):
    """(2026-10-28, DEC1028E) Las colas VERSIONADAS que el enjambre re-apunta al dividir tareas
    (`herencia de depende` a las partes `-dN`) dejan ` M cola-*.json` en `main`. Eso es
    contabilidad propia y el guardia la recoge; una cola rota o ilegible sigue siendo ajena."""

    ART = "starseed_memory_root/olas/cola-artcraft-1025.json"
    BLD = "starseed_memory_root/olas/cola-blender-1025.json"
    INV = "starseed_memory_root/olas/cola-investigacion-1025.json"
    LINEAS = " M %s\n M %s\n M %s" % (ART, BLD, INV)

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        for ruta, id_ in ((self.ART, "ART1025B-d3"), (self.BLD, "BLD1025B-d3"),
                          (self.INV, "INV1025A-d2")):
            self.escribe(ruta, '[{"id": "%s", "depende": []}]' % id_)

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def test_las_tres_colas_reales_son_propias(self):
        mias, estorbo, ajenas = clasificar(self.LINEAS, raiz=self.raiz)
        self.assertEqual(mias, [self.ART, self.BLD, self.INV])
        self.assertEqual(estorbo, [])
        self.assertEqual(ajenas, [])

    def test_una_cola_rota_sigue_siendo_ajena(self):
        self.escribe(self.ART, "{esto no es json")
        mias, _estorbo, ajenas = clasificar(" M " + self.ART, raiz=self.raiz)
        self.assertEqual((mias, ajenas), ([], [self.ART]))

    def test_una_cola_archivada_con_forma_de_dict_es_propia(self):
        """(2026-11-30, MND1130) Una cola puede ser un dict `{"ola":..., "tareas":[...]}`.
        `higiene_colas` la archiva en `colas-fuente/` y la borra de `olas/`; el guardia
        debe reconocer ese borrado como PROPIO. Antes solo aceptaba la forma de lista:
        la cola quedaba ajena para siempre y el enjambre no arrancaba."""
        self.escribe(self.ART, '{"ola": "1118", "tareas": [{"id": "ALM1118N1"}]}')
        mias, _estorbo, ajenas = clasificar(" M " + self.ART, raiz=self.raiz)
        self.assertEqual((mias, ajenas), ([self.ART], []))

    def test_una_cola_archivada_borrada_con_forma_de_dict_es_propia(self):
        """El caso real de MND1130: la cola ya no está en `olas/` (borrada por
        `higiene_colas`) y su copia vive en `colas-fuente/`, con forma de dict."""
        self.escribe("starseed_memory_root/colas-fuente/cola-artcraft-1025.json",
                     '{"ola": "1118", "tareas": [{"id": "ALM1118N1"}]}')
        os.remove(os.path.join(self.raiz, self.ART))
        mias, _estorbo, ajenas = clasificar(" D " + self.ART, raiz=self.raiz)
        self.assertEqual((mias, ajenas), ([self.ART], []))

    def test_una_cola_archivada_con_forma_desconocida_sigue_siendo_ajena(self):
        """La puerta se cierra por lo que NO se entiende: sin `id` en las tareas, ajena."""
        self.escribe("starseed_memory_root/colas-fuente/cola-artcraft-1025.json",
                     '{"ola": "1118", "tareas": [{"titulo": "sin id"}]}')
        os.remove(os.path.join(self.raiz, self.ART))
        _m, _e, ajenas = clasificar(" D " + self.ART, raiz=self.raiz)
        self.assertEqual(ajenas, [self.ART])

    def test_una_cola_que_ya_no_es_lista_de_tareas_es_ajena(self):
        for texto in ('{"id": "X"}', '[{"titulo": "sin id"}]', "[]", "[1, 2]"):
            with self.subTest(texto=texto):
                self.escribe(self.ART, texto)
                _m, _e, ajenas = clasificar(" M " + self.ART, raiz=self.raiz)
                self.assertEqual(ajenas, [self.ART])

    def test_si_el_archivo_no_esta_no_se_inventa(self):
        os.remove(os.path.join(self.raiz, self.ART))
        _m, _e, ajenas = clasificar(" M " + self.ART, raiz=self.raiz)
        self.assertEqual(ajenas, [self.ART])

    def test_un_ts_modificado_sigue_siendo_ajeno(self):
        mias, _estorbo, ajenas = clasificar(self.LINEAS + "\n M src/lib/algo.ts", raiz=self.raiz)
        self.assertEqual(mias, [self.ART, self.BLD, self.INV])
        self.assertEqual(ajenas, ["src/lib/algo.ts"])

    def test_una_cola_fuera_de_olas_es_ajena(self):
        # El guardia solo recoge las colas de `olas/`: un `cola-*.json` en cualquier otra
        # carpeta manda aunque el nombre parezca contabilidad del enjambre.
        ruta = "starseed_memory_root/cola-x-1025.json"
        self.escribe(ruta, '[{"id": "X", "depende": []}]')
        mias, _estorbo, ajenas = clasificar(" M " + ruta, raiz=self.raiz)
        self.assertEqual((mias, ajenas), ([], [ruta]))

    def test_una_cola_sin_seguimiento_no_es_propia(self):
        _m, _e, ajenas = clasificar("?? " + self.ART, raiz=self.raiz)
        self.assertEqual(ajenas, [self.ART])

    def test_la_raiz_por_defecto_es_la_del_repo(self):
        self.assertTrue(os.path.isdir(RAIZ))
        if not os.path.isfile(os.path.join(RAIZ, self.ART)):
            self.skipTest("el repo no tiene la cola real")
        mias, _e, ajenas = clasificar(" M " + self.ART)
        self.assertEqual((mias, ajenas), ([self.ART], []))


class TestColasArchivadas(unittest.TestCase):
    """(2026-11-02, SUP0211J) `higiene_colas` MUEVE a `colas-fuente/` las colas cerradas. Si estaban
    versionadas, en `main` queda ` D olas/cola-*.json`: contabilidad propia, no trabajo ajeno. El
    02-11 las nueve colas 1025 así habrían impedido relanzar el orquestador."""

    ART = "starseed_memory_root/olas/cola-artcraft-1025.json"
    ARCH = "starseed_memory_root/colas-fuente/cola-artcraft-1025.json"

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def test_la_cola_archivada_por_la_higiene_es_propia(self):
        self.escribe(self.ARCH, '[{"id": "ART1025B", "depende": []}]')
        for linea in (" D " + self.ART, "D  " + self.ART):
            with self.subTest(linea=linea):
                self.assertEqual(clasificar(linea, raiz=self.raiz), ([self.ART], [], []))

    def test_el_arbol_del_02_11_deja_arrancar(self):
        nombres = ("agentes", "artcraft", "blender", "capas", "cloudflare", "diseno", "infra",
                   "investigacion", "libreria")
        lineas = [" M PUENTE-DE-MANDO.md"]
        for n in nombres:
            self.escribe("starseed_memory_root/colas-fuente/cola-%s-1025.json" % n, '[{"id": "X-%s"}]' % n)
            lineas.append(" D starseed_memory_root/olas/cola-%s-1025.json" % n)
        mias, estorbo, ajenas = clasificar("\n".join(lineas), raiz=self.raiz)
        self.assertEqual((estorbo, ajenas), ([], []))
        self.assertEqual(len(mias), 10)

    def test_un_borrado_sin_copia_archivada_es_ajeno(self):
        self.assertEqual(clasificar(" D " + self.ART, raiz=self.raiz), ([], [], [self.ART]))

    def test_una_copia_archivada_rota_no_vale(self):
        for texto in ("{rota", "[]", '[{"titulo": "sin id"}]'):
            with self.subTest(texto=texto):
                self.escribe(self.ARCH, texto)
                self.assertEqual(clasificar(" D " + self.ART, raiz=self.raiz), ([], [], [self.ART]))

    def test_solo_cuenta_el_borrado(self):
        self.escribe(self.ARCH, '[{"id": "ART1025B"}]')
        for linea in ("AD " + self.ART, "?? " + self.ART):
            with self.subTest(linea=linea):
                self.assertEqual(clasificar(linea, raiz=self.raiz)[2], [self.ART])

    def test_fuera_de_olas_o_otro_archivo_sigue_siendo_ajeno(self):
        self.escribe("starseed_memory_root/colas-fuente/cola-x-1025.json", '[{"id": "X"}]')
        for ruta in ("starseed_memory_root/cola-x-1025.json", "starseed_memory_root/olas/sub/cola-x-1025.json",
                     "src/lib/algo.ts"):
            with self.subTest(ruta=ruta):
                self.assertEqual(clasificar(" D " + ruta, raiz=self.raiz)[2], [ruta])

class TestIdentificarEditores(unittest.TestCase):
    """Pruebas de detección de quién edita main (DIR1121C)."""

    def test_generar_informe_editores_no_falla_sin_lsof(self):
        """Si lsof no está disponible o falla, devuelve estructura vacía sin error."""
        from arbol_de_trabajo import generar_informe_editores
        informe = generar_informe_editores("/ruta/inexistente/que/no/existe")
        self.assertIn("timestamp", informe)
        self.assertIn("editores_detectados", informe)
        self.assertIn("otros_procesos", informe)
        self.assertEqual(informe["editores_detectados"], [])
        self.assertEqual(informe["otros_procesos"], [])

    def test_corregir_configuracion_editor_conocidos(self):
        """Editores conocidos devuelven instrucciones específicas."""
        from arbol_de_trabajo import corregir_configuracion_editor
        
        antigravity = corregir_configuracion_editor("Antigravity IDE", "/tmp/wt")
        self.assertIn("comando", antigravity)
        self.assertIn("Antigravity", antigravity["comando"])
        
        codex = corregir_configuracion_editor("Codex CLI", "/tmp/wt")
        self.assertIn("STARSEED_WT", codex["comando"])
        
        opencode = corregir_configuracion_editor("opencode (agente)", "/tmp/wt")
        self.assertIn("worktree", opencode["config"].lower())

    def test_corregir_configuracion_editor_desconocido(self):
        """Editor desconocido devuelve fallback genérico."""
        from arbol_de_trabajo import corregir_configuracion_editor
        resultado = corregir_configuracion_editor("EditorDesconocidoXYZ", "/tmp/wt")
        self.assertEqual(resultado["metodo"], "desconocido")
        self.assertIn("EditorDesconocidoXYZ", resultado["config"])

    def test_identificar_editores_main_estructura(self):
        """identificar_editores_main devuelve lista con estructura esperada."""
        from arbol_de_trabajo import identificar_editores_main
        # Sin lsof o sin permisos, devuelve lista vacía
        resultado = identificar_editores_main("/ruta/inexistente/que/no/existe")
        self.assertIsInstance(resultado, list)


if __name__ == "__main__":
    unittest.main()


class TestLibroDeNotasDelCanalDeDiseno(unittest.TestCase):
    """(DIR1206D, 06-12) El libro de notas del canal de diseño dejó el enjambre en «0 en proceso»."""

    def test_el_libro_de_notas_es_contabilidad_propia(self):
        linea = " M starseed_memory_root/produccion/notas-canal-diseno.jsonl"
        self.assertTrue(solo_es_nuestro(linea))
        mias, ajenas = repartir(linea)
        self.assertEqual(mias, ["starseed_memory_root/produccion/notas-canal-diseno.jsonl"])
        self.assertEqual(ajenas, [])

    def test_otro_archivo_de_produccion_sigue_siendo_ajeno(self):
        _mias, ajenas = repartir(" M starseed_memory_root/produccion/relevo-antigravity.md")
        self.assertEqual(ajenas, ["starseed_memory_root/produccion/relevo-antigravity.md"])
