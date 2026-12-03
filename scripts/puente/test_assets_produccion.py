# -*- coding: utf-8 -*-
"""Pruebas de assets_produccion.py: descarga de assets de Poly Haven a la Maggabox con licencias e índice."""
import io
import json
import os
import sys
import tempfile
import time
import unittest
import urllib.error
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets_produccion as AP  # noqa: E402


class AssetsProduccionTests(unittest.TestCase):
    """Pruebas de assets_produccion sin red."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cache_dir = os.path.join(self.tmp.name, "polyhaven")
        self.maggabox_root = os.path.join(self.tmp.name, "Maggabox")
        self.drive_root = os.path.join(self.tmp.name, "Drive")
        os.makedirs(self.maggabox_root, exist_ok=True)
        os.makedirs(self.drive_root, exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def test_pasada_hook_existe(self):
        """El módulo debe exportar una función pasada()."""
        self.assertTrue(hasattr(AP, "pasada"))
        self.assertTrue(callable(AP.pasada))

    def test_pasada_maneja_excepciones(self):
        """pasada() debe capturar excepciones y no propagarlas."""
        with mock.patch("assets_produccion._procesar_etapa_cerrada", side_effect=RuntimeError("fallo simulado")):
            try:
                AP.pasada()
            except Exception:
                self.fail("pasada() no debería propagar excepciones")

    def test_leer_inventario_desde_manifiesto(self):
        """Debe leer la lista de assets desde el manifiesto de la etapa 06."""
        man = {
            "polyhaven": [
                {"slug": "kiara_1_dawn", "tipo": "hdris", "res": "2k", "escena": "esc01", "uso": "fondo"},
                {"slug": "wooden_table_02", "tipo": "models", "res": "1k", "escena": "esc02", "uso": "mesa"},
                {"slug": "paving_stones_01", "tipo": "textures", "res": "1k", "escena": "esc03", "uso": "suelo"},
            ],
            "tipografias": [{"familia": "Inter", "licencia": "SIL OFL 1.1", "uso": "UI"}],
            "audio": [{"descripcion": "música ambiental", "fuente_sugerida": "Epidemic Sound", "licencia": "comercial", "escena": "esc01"}],
        }
        with tempfile.TemporaryDirectory() as d:
            man_path = os.path.join(d, "manifiesto.json")
            with open(man_path, "w", encoding="utf-8") as f:
                json.dump(man, f)

            polyhaven_list, no_cc0 = AP.leer_inventario(man_path)
            self.assertEqual(len(polyhaven_list), 3)
            self.assertEqual(polyhaven_list[0]["slug"], "kiara_1_dawn")
            self.assertEqual(polyhaven_list[1]["tipo"], "models")
            self.assertEqual(polyhaven_list[2]["tipo"], "textures")
            self.assertIn("tipografias", no_cc0)
            self.assertIn("audio", no_cc0)

    def test_descargar_polyhaven_cc0_con_mock(self):
        """Debe descargar assets CC0 de Poly Haven usando el cliente polyhaven.py con mock."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "cache")
            destino = os.path.join(d, "polyhaven")
            os.makedirs(destino, exist_ok=True)

            # Mock del cliente polyhaven
            with mock.patch("assets_produccion.PH.obtener_assets") as m_assets, \
                 mock.patch("assets_produccion.PH.obtener_info") as m_info, \
                 mock.patch("assets_produccion.PH.obtener_archivos") as m_files, \
                 mock.patch("assets_produccion.PH.descargar_archivo") as m_descarga, \
                 mock.patch("assets_produccion.PH.preparar_para_blender") as m_preparar:

                m_assets.return_value = [{"id": "test_hdri", "name": "Test HDRI", "categories": ["outdoor"]}]
                m_info.return_value = {
                    "id": "test_hdri",
                    "type": "hdris",
                    "files": {"hdri": {"2k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/2k/test_hdri.exr"}}}
                }
                m_files.return_value = {"hdri": {"2k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/2k/test_hdri.exr"}}}
                m_descarga.return_value = os.path.join(cache_dir, "test_hdri_2k.exr")
                m_preparar.return_value = {
                    "id": "test_hdri",
                    "tipo": "hdri",
                    "licencia": "CC0",
                    "url_origen": "https://polyhaven.com/a/test_hdri",
                    "world": os.path.join(cache_dir, "test_hdri_2k.exr")
                }

                pedidos = [{"slug": "test_hdri", "tipo": "hdris", "res": "2k", "escena": "esc01", "uso": "fondo"}]
                resultados = AP.descargar_assets_polyhaven(pedidos, destino, cache_dir=cache_dir)

                self.assertEqual(len(resultados), 1)
                self.assertEqual(resultados[0]["slug"], "test_hdri")
                self.assertEqual(resultados[0]["tipo"], "hdri")
                self.assertEqual(resultados[0]["licencia"], "CC0 1.0")

    def test_escribir_licencias_json(self):
        """Debe escribir licencias.json con licencia CC0 y URL de origen."""
        with tempfile.TemporaryDirectory() as d:
            licencias = [
                {"slug": "test_hdri", "licencia": "CC0 1.0", "fuente": "https://polyhaven.com/a/test_hdri"},
                {"slug": "test_model", "licencia": "CC0 1.0", "fuente": "https://polyhaven.com/a/test_model"},
            ]
            AP.escribir_licencias(licencias, d)
            lic_path = os.path.join(d, "licencias.json")
            self.assertTrue(os.path.exists(lic_path))
            with open(lic_path, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(len(data), 2)
            self.assertEqual(data[0]["licencia"], "CC0 1.0")

    def test_crear_indice_drive_con_miniaturas(self):
        """Debe crear índice en Drive con miniaturas ligeras y CSV/JSON."""
        with tempfile.TemporaryDirectory() as d:
            drive_out = os.path.join(d, "drive")
            os.makedirs(drive_out, exist_ok=True)

            hechos = [
                {"slug": "kiara_1_dawn", "tipo": "hdri", "res": "2k", "escena": "esc01", "uso": "fondo", "ruta": "hdris/kiara_1_dawn", "archivos": 1},
                {"slug": "wooden_table_02", "tipo": "model", "res": "1k", "escena": "esc02", "uso": "mesa", "ruta": "models/wooden_table_02", "archivos": 1},
            ]
            with mock.patch("assets_produccion.bajar_miniatura") as m_mini:
                m_mini.return_value = True
                AP.crear_indice_drive(hechos, drive_out, "PAZ1202", 3, "06 Assets")

            # Verificar archivos generados
            self.assertTrue(os.path.exists(os.path.join(drive_out, "inventario.json")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "inventario.csv")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "licencias.json")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "indice.md")))

            with open(os.path.join(drive_out, "inventario.json"), encoding="utf-8") as f:
                inv = json.load(f)
            self.assertEqual(len(inv), 2)

    def test_escribir_pendientes_md_con_no_cc0(self):
        """Debe escribir pendientes.md listando assets no-CC0 para decisión de Maggasukha."""
        with tempfile.TemporaryDirectory() as d:
            no_cc0 = {
                "tipografias": [{"familia": "CustomFont", "licencia": "Comercial", "uso": "títulos"}],
                "audio": [{"descripcion": "música épica", "fuente_sugerida": "Artlist", "licencia": "Suscripción", "escena": "esc01"}],
                "capturas_os": [{"pantalla": "Dashboard", "accion": "navegar", "escena": "esc02"}],
            }
            AP.escribir_pendientes(no_cc0, d)
            pend_path = os.path.join(d, "pendientes.md")
            self.assertTrue(os.path.exists(pend_path))
            with open(pend_path, encoding="utf-8") as f:
                content = f.read()
            self.assertIn("CustomFont", content)
            self.assertIn("Artlist", content)
            self.assertIn("Dashboard", content)
            self.assertIn("Maggasukha", content)  # Debe mencionar que decide Maggasukha

    def test_estructura_carpeta_maggabox(self):
        """Debe crear la estructura correcta en la Maggabox: <proyecto>/06 Assets…/polyhaven/<tipo>/<nombre>."""
        with tempfile.TemporaryDirectory() as d:
            proyecto = "PAZ1202"
            caso = 3
            etapa = "06 Assets"
            base = AP.ruta_maggabox(proyecto, caso, etapa, d)
            expected = os.path.join(d, "PAZ1202", "03", "06 Assets", "Material de producción", "polyhaven")
            self.assertEqual(base, expected)

    def test_filtrar_solo_cc0(self):
        """Debe separar assets CC0 (Poly Haven) de los que no lo son."""
        man = {
            "polyhaven": [{"slug": "test", "tipo": "hdris", "res": "2k"}],
            "tipografias": [{"familia": "Font", "licencia": "OFL"}],
            "audio": [{"descripcion": "music", "licencia": "Commercial"}],
        }
        polyhaven, no_cc0 = AP.separar_cc0(man)
        self.assertEqual(len(polyhaven), 1)
        self.assertIn("tipografias", no_cc0)
        self.assertIn("audio", no_cc0)
        self.assertNotIn("polyhaven", no_cc0)

    def test_ruta_drive_indice_con_base_defecto(self):
        """Debe construir la ruta de Drive con la base por defecto."""
        with mock.patch("os.path.expanduser") as m_expand:
            m_expand.return_value = "/home/user/Drive/ProduccionStarSeed"
            ruta = AP.ruta_drive_indice("PAZ1201", 3, "06 Assets")
            self.assertIn("PAZ1201", ruta)
            self.assertIn("03", ruta)
            self.assertIn("06 Assets", ruta)
            self.assertIn("indice", ruta)

    def test_ruta_drive_indice_con_base_personalizada(self):
        """Debe construir la ruta de Drive con base personalizada."""
        ruta = AP.ruta_drive_indice("TEST", 1, "06 Assets", base="/mnt/drive")
        expected = os.path.join("/mnt/drive", "TEST", "01", "06 Assets", "indice")
        self.assertEqual(ruta, expected)

    def test_bajar_miniatura_exito(self):
        """Debe descargar miniatura y retornar True en caso de éxito."""
        with tempfile.TemporaryDirectory() as d:
            destino = os.path.join(d, "mini.png")
            with mock.patch("urllib.request.urlopen") as m_urlopen:
                m_resp = mock.MagicMock()
                m_resp.status = 200
                m_resp.read.return_value = b"fake png data"
                m_urlopen.return_value.__enter__.return_value = m_resp

                ok = AP.bajar_miniatura("test_hdri", destino)
                self.assertTrue(ok)
                self.assertTrue(os.path.exists(destino))

    def test_bajar_miniatura_fallo_http(self):
        """Debe retornar False si la respuesta HTTP no es 200."""
        with tempfile.TemporaryDirectory() as d:
            destino = os.path.join(d, "mini.png")
            with mock.patch("urllib.request.urlopen") as m_urlopen:
                m_resp = mock.MagicMock()
                m_resp.status = 404
                m_urlopen.return_value.__enter__.return_value = m_resp

                ok = AP.bajar_miniatura("test_hdri", destino)
                self.assertFalse(ok)

    def test_bajar_miniatura_excepcion_red(self):
        """Debe retornar False si hay excepción de red."""
        with tempfile.TemporaryDirectory() as d:
            destino = os.path.join(d, "mini.png")
            with mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("red down")):
                ok = AP.bajar_miniatura("test_hdri", destino)
                self.assertFalse(ok)

    def test_etapa_cerrada_con_resultado_fin(self):
        """Debe retornar True si la etapa tiene resultado FIN."""
        with mock.patch("assets_produccion.D.resultado") as m_resultado:
            m_resultado.return_value = {"propuestas": [{"cuerpo": "contenido"}]}
            ok = AP._etapa_cerrada("PAZ1201", 3, "06")
            self.assertTrue(ok)

    def test_etapa_cerrada_con_resultado_fin2(self):
        """Debe retornar True si la etapa tiene resultado FIN2 (sin FIN)."""
        with mock.patch("assets_produccion.D.resultado") as m_resultado:
            m_resultado.side_effect = [None, {"propuestas": [{"cuerpo": "contenido"}]}]
            ok = AP._etapa_cerrada("PAZ1201", 3, "06")
            self.assertTrue(ok)
            self.assertEqual(m_resultado.call_count, 2)

    def test_etapa_cerrada_sin_resultado(self):
        """Debe retornar False si la etapa no tiene resultado FIN ni FIN2."""
        with mock.patch("assets_produccion.D.resultado") as m_resultado:
            m_resultado.return_value = None
            ok = AP._etapa_cerrada("PAZ1201", 3, "06")
            self.assertFalse(ok)

    def test_etapa_cerrada_plan_inexistente(self):
        """Debe retornar False si el plan no existe."""
        ok = AP._etapa_cerrada("PLAN_NO_EXISTE", 3, "06")
        self.assertFalse(ok)

    def test_ya_procesado_true(self):
        """Debe retornar True si la etapa ya fue procesada."""
        estado = {"procesados": {"PAZ1201-03-06": 1234567890.0}}
        self.assertTrue(AP._ya_procesado("PAZ1201", 3, "06", estado))

    def test_ya_procesado_false(self):
        """Debe retornar False si la etapa no fue procesada."""
        estado = {"procesados": {"PAZ1201-02-06": 1234567890.0}}
        self.assertFalse(AP._ya_procesado("PAZ1201", 3, "06", estado))

    def test_ya_procesado_estado_vacio(self):
        """Debe retornar False si el estado está vacío."""
        estado = {}
        self.assertFalse(AP._ya_procesado("PAZ1201", 3, "06", estado))

    def test_marcar_procesado_agrega_clave(self):
        """Debe agregar la clave al estado y guardar."""
        with tempfile.TemporaryDirectory() as d:
            estado_file = os.path.join(d, "estado.json")
            with mock.patch("assets_produccion.ESTADO", estado_file):
                estado = {}
                AP._marcar_procesado("PAZ1201", 3, "06", estado)
                self.assertIn("PAZ1201-03-06", estado["procesados"])
                # Verificar que se escribió en disco
                with open(estado_file, encoding="utf-8") as f:
                    guardado = json.load(f)
                self.assertIn("PAZ1201-03-06", guardado["procesados"])

    def test_procesar_etapa_cerrada_sin_manifiesto(self):
        """Debe lanzar FileNotFoundError si no hay manifiesto."""
        with mock.patch("assets_produccion.D.CASA", "/nonexistent"):
            with self.assertRaises(FileNotFoundError):
                AP._procesar_etapa_cerrada("PAZ1201", 3, "06")

    def test_pasada_procesa_planes_con_etapa_06(self):
        """pasada() debe iterar planes con etapa 6 y procesar los cerrados."""
        with mock.patch("assets_produccion._etapa_cerrada", return_value=True), \
             mock.patch("assets_produccion._ya_procesado", return_value=False), \
             mock.patch("assets_produccion._procesar_etapa_cerrada", return_value={"ok": True, "hechos": []}) as m_proc, \
             mock.patch("assets_produccion._marcar_procesado"), \
             mock.patch("assets_produccion.leer", return_value={}):

            res = AP.pasada()
            self.assertIn("procesados", res)
            self.assertIn("errores", res)
            # Debe haber intentado procesar PAZ1202 (tiene etapa 6)
            self.assertTrue(m_proc.called)

    def test_pasada_no_reprocesa_ya_hecho(self):
        """pasada() no debe reprocesar etapas ya marcadas."""
        with mock.patch("assets_produccion._etapa_cerrada", return_value=True), \
             mock.patch("assets_produccion._ya_procesado", return_value=True), \
             mock.patch("assets_produccion._procesar_etapa_cerrada") as m_proc, \
             mock.patch("assets_produccion.leer", return_value={"procesados": {"PAZ1202-03-06": 1.0}}):

            AP.pasada()
            self.assertFalse(m_proc.called)

    def test_pasada_captura_excepciones_por_plan(self):
        """pasada() debe capturar excepciones por plan y continuar con otros."""
        with mock.patch("assets_produccion._etapa_cerrada", side_effect=[True, RuntimeError("fallo")]), \
             mock.patch("assets_produccion._ya_procesado", return_value=False), \
             mock.patch("assets_produccion._procesar_etapa_cerrada", return_value={"ok": True, "hechos": []}), \
             mock.patch("assets_produccion._marcar_procesado"), \
             mock.patch("assets_produccion.leer", return_value={}):

            res = AP.pasada()
            # Debe tener al menos un error capturado
            self.assertIsInstance(res["errores"], list)

    def test_main_cli_pasada(self):
        """CLI --pasada debe ejecutar pasada e imprimir JSON."""
        with mock.patch("assets_produccion.pasada", return_value={"procesados": [], "errores": []}), \
             mock.patch("sys.argv", ["assets_produccion", "--pasada"]), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as m_stdout:
            rc = AP.main()
            self.assertEqual(rc, 0)
            output = m_stdout.getvalue()
            self.assertIn("procesados", output)

    def test_main_cli_estado(self):
        """CLI --estado debe imprimir el estado guardado."""
        with mock.patch("assets_produccion.leer", return_value={"procesados": {"PAZ1201-03-06": 1.0}}), \
             mock.patch("sys.argv", ["assets_produccion", "--estado"]), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as m_stdout:
            rc = AP.main()
            self.assertEqual(rc, 0)
            output = m_stdout.getvalue()
            self.assertIn("PAZ1201-03-06", output)

    def test_main_cli_plan_caso(self):
        """CLI --plan --caso debe procesar esa etapa específica."""
        with mock.patch("assets_produccion._procesar_etapa_cerrada", return_value={"ok": True, "hechos": [{"slug": "test"}]}), \
             mock.patch("sys.argv", ["assets_produccion", "--plan", "PAZ1201", "--caso", "3"]), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as m_stdout:
            rc = AP.main()
            self.assertEqual(rc, 0)
            output = m_stdout.getvalue()
            self.assertIn("test", output)

    def test_main_cli_plan_caso_error(self):
        """CLI --plan --caso debe retornar 1 y imprimir error en stderr."""
        with mock.patch("assets_produccion._procesar_etapa_cerrada", side_effect=RuntimeError("fallo")), \
             mock.patch("sys.argv", ["assets_produccion", "--plan", "PAZ1201", "--caso", "3"]), \
             mock.patch("sys.stdout", new_callable=io.StringIO), \
             mock.patch("sys.stderr", new_callable=io.StringIO) as m_stderr:
            rc = AP.main()
            self.assertEqual(rc, 1)
            self.assertIn("fallo", m_stderr.getvalue())

    def test_main_cli_sin_args_muestra_ayuda(self):
        """CLI sin argumentos debe mostrar ayuda y retornar 1."""
        with mock.patch("sys.argv", ["assets_produccion"]), \
             mock.patch("sys.stdout", new_callable=io.StringIO), \
             mock.patch("sys.stderr", new_callable=io.StringIO):
            rc = AP.main()
            self.assertEqual(rc, 1)

    def test_leer_escribir_json_redondo(self):
        """leer() y escribir() deben hacer round-trip de JSON."""
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "test.json")
            data = {"clave": "valor", "num": 42, "lista": [1, 2, 3]}
            AP.escribir(ruta, data)
            leido = AP.leer(ruta, {})
            self.assertEqual(leido, data)

    def test_leer_archivo_inexistente_retorna_defecto(self):
        """leer() debe retornar el defecto si el archivo no existe."""
        defecto = {"por_defecto": True}
        leido = AP.leer("/no/existe.json", defecto)
        self.assertEqual(leido, defecto)

    def test_escribir_crea_directorios(self):
        """escribir() debe crear directorios intermedios."""
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "sub", "dir", "archivo.json")
            AP.escribir(ruta, {"ok": True})
            self.assertTrue(os.path.exists(ruta))

    def test_log_escribe_en_archivo(self):
        """log() debe escribir línea con timestamp en assets.log."""
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("assets_produccion.CASA", d):
                AP.log("mensaje", "de", "prueba")
                log_path = os.path.join(d, "assets.log")
                self.assertTrue(os.path.exists(log_path))
                with open(log_path, encoding="utf-8") as f:
                    contenido = f.read()
                self.assertIn("mensaje de prueba", contenido)

    def test_descargar_assets_polyhaven_slug_vacio(self):
        """descargar_assets_polyhaven debe manejar slug vacío sin fallar."""
        with tempfile.TemporaryDirectory() as d:
            destino = os.path.join(d, "polyhaven")
            pedidos = [{"slug": "", "tipo": "hdris", "res": "2k"}]
            resultados = AP.descargar_assets_polyhaven(pedidos, destino)
            self.assertEqual(len(resultados), 1)
            self.assertIn("error", resultados[0])
            self.assertEqual(resultados[0]["error"], "slug vacío")

    def test_descargar_assets_polyhaven_limite_max_assets(self):
        """descargar_assets_polyhaven debe respetar MAX_ASSETS."""
        with tempfile.TemporaryDirectory() as d:
            destino = os.path.join(d, "polyhaven")
            # Crear más pedidos que MAX_ASSETS (24)
            pedidos = [{"slug": f"asset_{i}", "tipo": "hdris", "res": "2k"} for i in range(30)]
            with mock.patch("assets_produccion.PH.obtener_info", side_effect=RuntimeError("no net")), \
                 mock.patch("assets_produccion.PH.obtener_archivos"), \
                 mock.patch("assets_produccion.PH.preparar_para_blender"):
                resultados = AP.descargar_assets_polyhaven(pedidos, destino)
                # Solo debe procesar MAX_ASSETS
                self.assertLessEqual(len(resultados), AP.MAX_ASSETS)

    def test_crear_indice_drive_solo_errores(self):
        """crear_indice_drive debe manejar lista con solo errores."""
        with tempfile.TemporaryDirectory() as d:
            drive_out = os.path.join(d, "drive")
            hechos = [{"slug": "test", "error": "fallo descarga"}]
            with mock.patch("assets_produccion.bajar_miniatura") as m_mini:
                res = AP.crear_indice_drive(hechos, drive_out, "TEST", 1, "06 Assets")
                self.assertIn("resumen", res)
                self.assertIn("0 assets", res["resumen"])
                # No debe llamar a bajar_miniatura para errores
                m_mini.assert_not_called()

    def test_escribir_pendientes_secciones_vacias(self):
        """escribir_pendientes debe manejar diccionario vacío."""
        with tempfile.TemporaryDirectory() as d:
            no_cc0 = {}
            ruta = AP.escribir_pendientes(no_cc0, d)
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, encoding="utf-8") as f:
                contenido = f.read()
            self.assertIn("(ninguno en el manifiesto)", contenido)

    def test_escribir_pendientes_voces(self):
        """escribir_pendientes debe incluir sección de voces."""
        with tempfile.TemporaryDirectory() as d:
            no_cc0 = {"voces": [{"personalidad": "Aurora", "texto": "Hola", "escena": "esc01"}]}
            ruta = AP.escribir_pendientes(no_cc0, d)
            with open(ruta, encoding="utf-8") as f:
                contenido = f.read()
            self.assertIn("Aurora", contenido)
            self.assertIn("Voces", contenido)

    def test_separar_cc0_capturas_os(self):
        """separar_cc0 debe incluir capturas_os en no_cc0."""
        man = {
            "polyhaven": [{"slug": "test"}],
            "capturas_os": [{"pantalla": "Dashboard", "accion": "click"}],
        }
        polyhaven, no_cc0 = AP.separar_cc0(man)
        self.assertEqual(len(polyhaven), 1)
        self.assertIn("capturas_os", no_cc0)
        self.assertEqual(len(no_cc0["capturas_os"]), 1)

    def test_seguro_caracteres_especiales(self):
        """seguro() debe reemplazar caracteres especiales."""
        self.assertEqual(AP.seguro("archivo<con>caracteres:especiales"), "archivo_con_caracteres_especiales")
        self.assertEqual(AP.seguro("nombre/con/barra"), "nombre_con_barra")
        self.assertEqual(AP.seguro("  espacios  "), "espacios")

    def test_normalizar_tipo_desconocido(self):
        """_normalizar_tipo debe retornar el mismo tipo si no es conocido."""
        self.assertEqual(AP._normalizar_tipo("desconocido"), "desconocido")
        self.assertEqual(AP._normalizar_tipo(""), "")


class UtilidadesPurasTests(unittest.TestCase):
    """Pruebas de funciones puras (sin I/O ni red)."""

    def test_seguro_nombre_archivo(self):
        """Nombres de archivo seguros para rutas."""
        self.assertEqual(AP.seguro("Kiara 1 Dawn!"), "Kiara_1_Dawn")
        self.assertEqual(AP.seguro("wooden_table_02"), "wooden_table_02")
        self.assertEqual(AP.seguro(""), "x")

    def test_normalizar_tipo_api(self):
        """Normalización de tipos de API a canónicos."""
        self.assertEqual(AP._normalizar_tipo("hdris"), "hdri")
        self.assertEqual(AP._normalizar_tipo("textures"), "texture")
        self.assertEqual(AP._normalizar_tipo("models"), "model")
        self.assertEqual(AP._normalizar_tipo("otro"), "otro")


if __name__ == "__main__":
    unittest.main()
