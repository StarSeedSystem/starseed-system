import os
import sys
import tempfile
import unittest
import unittest.mock
import json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import espejo_capa as E
import director_audiovisual as D
import parte_avance as PA


class EspejoDrive1206(unittest.TestCase):
    def test_lee_ruta_y_archivo_de_un_enlace_de_la_biblioteca(self):
        rel = "4 · Identidad y personajes/Avatares de Astraura/Aurora/03 Ronda 3 · look y vestuarios"
        self.assertEqual(E.ruta_de_enlace(D.enlace_biblioteca_capa(rel)), (rel, ""))
        self.assertEqual(E.ruta_de_enlace(D.enlace_biblioteca_capa(rel, "hoja.jpg")), (rel, "hoja.jpg"))
        self.assertEqual(E.ruta_de_enlace("https://drive.google.com/x"), (None, None))

    def test_cada_ubicacion_de_la_capa_recibe_su_gemela_en_drive_y_copia_una_vez(self):
        rel, llamadas = "1 · Películas y ensayos/#03 x/Piloto", []

        def esp(ruta, arch, copiar=True):
            llamadas.append((ruta, arch, copiar))
            return {"ok": True, "enlace": "https://drive.google.com/%s" % ("file" if arch else "folder")}
        p = {"ubicaciones": [{"medio": "Biblioteca (Maggabox)", "que": "carpeta", "enlace": D.enlace_biblioteca_capa(rel)},
                             {"medio": "Biblioteca (Maggabox)", "que": "hoja", "enlace": D.enlace_biblioteca_capa(rel, "a.jpg")},
                             {"medio": "Mac", "enlace": "~/taller"}]}
        q = E.espejar_ubicaciones(p, esp)
        self.assertEqual([u["medio"] for u in q["ubicaciones"]],
                         ["Biblioteca (Maggabox)", "Google Drive", "Biblioteca (Maggabox)", "Google Drive", "Mac"])
        self.assertEqual([c[2] for c in llamadas], [True, False])

    def test_sin_drive_montado_avisa_y_no_falla(self):
        rel = "4 · Identidad y personajes/Avatares de Astraura/Aurora"
        q = E.espejar_ubicaciones({"ubicaciones": [{"medio": "Biblioteca", "enlace": D.enlace_biblioteca_capa(rel)}]},
                                  lambda r, a, copiar=True: {"ok": False, "error": "Google Drive no está montado"})
        self.assertEqual(len(q["ubicaciones"]), 1)
        self.assertIn("no se pudo copiar", q["notas"][0])

    def test_espejar_copia_en_la_misma_ruta_y_toma_el_enlace(self):
        with tempfile.TemporaryDirectory() as raiz:
            vistos = []
            r = E.espejar("1 · Películas y ensayos/#03 x", "", raiz=raiz, traer_fn=lambda rel, dest: vistos.append(dest) or 10,
                          id_fn=lambda ruta: "ABC")
        self.assertTrue(vistos[0].endswith("1 · Películas y ensayos/#03 x"))
        self.assertEqual(r["enlace"], "https://drive.google.com/drive/folders/ABC")

    def test_las_pruebas_del_parte_no_copian_a_drive(self):
        with tempfile.TemporaryDirectory() as d:
            r = PA.publicar({"proyecto": "x", "ubicaciones": [{"medio": "Biblioteca", "enlace": D.enlace_biblioteca_capa("a/b")}]},
                            publicar_fn=lambda *a, **k: {"ok": True, "id": "1"}, libro=os.path.join(d, "l.jsonl"))
        self.assertNotIn("Google Drive", r["texto"])

    def test_manifiesto_unificado_fusiona_drive_y_maggabox_con_gdoc(self):
        import json as _json
        with tempfile.TemporaryDirectory() as tmp:
            drv = os.path.join(tmp, "drive")
            os.makedirs(os.path.join(drv, "1 · Películas/#03 Paz"))
            with open(os.path.join(drv, "1 · Películas/#03 Paz/indice.gdoc"), "w", encoding="utf-8") as f:
                _json.dump({"doc_id": "DOC123"}, f)
            dest = os.path.join(tmp, "manifiesto.json")
            capas = os.path.join(tmp, "capas.json")
            m = E.generar_manifiesto_unificado(sincronizar_maggabox=False, raiz_drv=drv, destino=dest, capas_ruta=capas, consultar_maggabox=False)
            self.assertEqual(m["total_carpetas"], 2)
            self.assertEqual(m["total_archivos"], 1)
            gdoc = next(x for x in m["items"] if x["nombre"] == "indice.gdoc")
            self.assertEqual(gdoc["driveLink"], "https://docs.google.com/document/d/DOC123/edit")
            self.assertTrue(os.path.exists(capas))

    # ─── Nuevas pruebas BIB1213-B ────────────────────────────────────────────────

    def test_generar_manifiesto_unificado_capas_dict_formato(self):
        """capas-cuenta.json con 'capas' como dict: actualiza solo 'produccion-starseed', conserva el resto."""
        import json as _json
        with tempfile.TemporaryDirectory() as tmp:
            drv = os.path.join(tmp, "drive")
            os.makedirs(os.path.join(drv, "1 · Películas/#03 Paz"))
            dest = os.path.join(tmp, "manifiesto.json")
            capas = os.path.join(tmp, "capas-cuenta.json")

            # capas-cuenta.json con formato dict (id -> ficha)
            capas_inicial = {
                "version": 1,
                "capas": {
                    "produccion-starseed": {
                        "id": "produccion-starseed",
                        "nombre": "Producción StarSeed",
                        "maggabox_ruta": "capas_privadas/maggasukha/produccion-starseed",
                        "drive_ruta": "Pláticas y videos/Producción StarSeed",
                        "estado": "activa",
                        "visibilidad": "privada",
                        "permisos": "lectura/escritura · @maggasukha",
                        "medios_enlace": ["P2P Multiantena", "Malla Mesh", "Internet · Servidor StarSeed"],
                        "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
                        "canal_metagenesis": "Producción audiovisual · diseño",
                        "total_carpetas": 5,
                        "total_archivos": 10,
                        "actualizado": "2026-01-01T00:00:00+00:00",
                    },
                    "otra-capa": {
                        "id": "otra-capa",
                        "nombre": "Otra Capa",
                        "maggabox_ruta": "capas_privadas/maggasukha/otra-capa",
                        "drive_ruta": "Otra Capa",
                        "estado": "propuesta",
                        "visibilidad": "privada",
                        "permisos": "lectura · @maggasukha",
                        "medios_enlace": ["Internet"],
                        "drive_id_raiz": "DRIVE_ID_OTRA",
                        "canal_metagenesis": "General",
                        "total_carpetas": 3,
                        "total_archivos": 7,
                        "actualizado": "2026-01-01T00:00:00+00:00",
                    },
                }
            }
            with open(capas, "w", encoding="utf-8") as f:
                _json.dump(capas_inicial, f, ensure_ascii=False, indent=2)

            m = E.generar_manifiesto_unificado(sincronizar_maggabox=False, raiz_drv=drv, destino=dest, capas_ruta=capas, consultar_maggabox=False)

            # Verificar que el manifiesto se generó
            self.assertTrue(os.path.exists(dest))
            self.assertIn("items", m)

            # Verificar capas-cuenta.json: sigue siendo dict, otra-capa intacta, produccion-starseed actualizada
            with open(capas, encoding="utf-8") as f:
                capas_final = _json.load(f)

            self.assertIsInstance(capas_final.get("capas"), dict, "capas debe seguir siendo dict")
            self.assertIn("otra-capa", capas_final["capas"], "otra-capa debe conservarse")
            self.assertEqual(capas_final["capas"]["otra-capa"]["nombre"], "Otra Capa")
            self.assertEqual(capas_final["capas"]["otra-capa"]["total_carpetas"], 3)
            self.assertEqual(capas_final["capas"]["otra-capa"]["total_archivos"], 7)

            self.assertIn("produccion-starseed", capas_final["capas"], "produccion-starseed debe estar")
            prod = capas_final["capas"]["produccion-starseed"]
            self.assertEqual(prod["id"], "produccion-starseed")
            self.assertEqual(prod["nombre"], "Producción StarSeed")
            # total_carpetas y total_archivos deben actualizarse según el manifiesto
            self.assertEqual(prod["total_carpetas"], m["total_carpetas"])
            self.assertEqual(prod["total_archivos"], m["total_archivos"])
            # actualizado debe ser nuevo (diferente del original)
            self.assertNotEqual(prod["actualizado"], "2026-01-01T00:00:00+00:00")
            # version debe conservarse
            self.assertEqual(capas_final["version"], 1)

    def test_generar_manifiesto_unificado_capas_lista_formato(self):
        """capas-cuenta.json con 'capas' como lista: comportamiento actual conservado."""
        import json as _json
        with tempfile.TemporaryDirectory() as tmp:
            drv = os.path.join(tmp, "drive")
            os.makedirs(os.path.join(drv, "1 · Películas/#03 Paz"))
            dest = os.path.join(tmp, "manifiesto.json")
            capas = os.path.join(tmp, "capas-cuenta.json")

            # capas-cuenta.json con formato lista (comportamiento actual)
            capas_inicial = {
                "version": 1,
                "capas": [
                    {
                        "id": "produccion-starseed",
                        "nombre": "Producción StarSeed",
                        "maggabox_ruta": "capas_privadas/maggasukha/produccion-starseed",
                        "drive_ruta": "Pláticas y videos/Producción StarSeed",
                        "estado": "activa",
                        "visibilidad": "privada",
                        "permisos": "lectura/escritura · @maggasukha",
                        "medios_enlace": ["P2P Multiantena", "Malla Mesh", "Internet · Servidor StarSeed"],
                        "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
                        "canal_metagenesis": "Producción audiovisual · diseño",
                        "total_carpetas": 5,
                        "total_archivos": 10,
                        "actualizado": "2026-01-01T00:00:00+00:00",
                    },
                    {
                        "id": "otra-capa",
                        "nombre": "Otra Capa",
                        "maggabox_ruta": "capas_privadas/maggasukha/otra-capa",
                        "drive_ruta": "Otra Capa",
                        "estado": "propuesta",
                        "visibilidad": "privada",
                        "permisos": "lectura · @maggasukha",
                        "medios_enlace": ["Internet"],
                        "drive_id_raiz": "DRIVE_ID_OTRA",
                        "canal_metagenesis": "General",
                        "total_carpetas": 3,
                        "total_archivos": 7,
                        "actualizado": "2026-01-01T00:00:00+00:00",
                    },
                ]
            }
            with open(capas, "w", encoding="utf-8") as f:
                _json.dump(capas_inicial, f, ensure_ascii=False, indent=2)

            m = E.generar_manifiesto_unificado(sincronizar_maggabox=False, raiz_drv=drv, destino=dest, capas_ruta=capas, consultar_maggabox=False)

            with open(capas, encoding="utf-8") as f:
                capas_final = _json.load(f)

            self.assertIsInstance(capas_final.get("capas"), list, "capas debe seguir siendo lista")
            self.assertEqual(len(capas_final["capas"]), 2)
            # produccion-starseed debe estar primero (insertado al inicio)
            self.assertEqual(capas_final["capas"][0]["id"], "produccion-starseed")
            self.assertEqual(capas_final["capas"][0]["total_carpetas"], m["total_carpetas"])
            self.assertEqual(capas_final["capas"][0]["total_archivos"], m["total_archivos"])
            self.assertNotEqual(capas_final["capas"][0]["actualizado"], "2026-01-01T00:00:00+00:00")
            # otra-capa debe conservarse
            self.assertEqual(capas_final["capas"][1]["id"], "otra-capa")
            self.assertEqual(capas_final["capas"][1]["nombre"], "Otra Capa")

    # ─── Nuevas pruebas BIB1213-E ────────────────────────────────────────────────

    def test_generar_manifiesto_unificado_fusiona_nfd_drive_y_nfc_maggabox(self):
        """Drive (NFD) + Maggabox (NFC) misma carpeta → una sola entrada con driveLink y dos orígenes."""
        import json as _json
        import unicodedata
        with tempfile.TemporaryDirectory() as tmp:
            drv = os.path.join(tmp, "drive")
            # Carpeta en Drive con nombre NFD (descompuesto, como macOS)
            nombre_nfd = unicodedata.normalize("NFD", "0 · Índice y tablero")
            os.makedirs(os.path.join(drv, nombre_nfd), exist_ok=True)
            # Simular xattr de Drive
            # No podemos poner xattr real en test, pero la función _xattr devuelve None en CI
            # Así que probamos la fusión por clave NFC

            dest = os.path.join(tmp, "manifiesto.json")
            capas = os.path.join(tmp, "capas.json")

            # Mock _listar_maggabox_remoto para devolver la misma carpeta en NFC
            nombre_nfc = unicodedata.normalize("NFC", "0 · Índice y tablero")
            maggabox_items = {
                nombre_nfc: {
                    "tipo": "folder",
                    "bytes": 1024,
                    "mtime": 1700000000,
                }
            }

            def mock_listar_maggabox(run=None):
                return maggabox_items, True

            # Parchear _listar_maggabox_remoto
            original_listar = E._listar_maggabox_remoto
            E._listar_maggabox_remoto = mock_listar_maggabox
            try:
                m = E.generar_manifiesto_unificado(
                    sincronizar_maggabox=False,
                    raiz_drv=drv,
                    destino=dest,
                    capas_ruta=capas,
                    consultar_maggabox=True,
                )
            finally:
                E._listar_maggabox_remoto = original_listar

            # Debe haber UNA sola entrada para la carpeta
            items_indice = [x for x in m["items"] if x["nombre"].startswith("0 · Índice")]
            self.assertEqual(len(items_indice), 1, "Debe haber una sola entrada fusionada por NFC")

            entrada = items_indice[0]
            # La ruta y nombre deben estar en NFC
            self.assertEqual(entrada["ruta"], nombre_nfc)
            self.assertEqual(entrada["nombre"], nombre_nfc)
            # Debe tener en_drive y en_maggabox ambos True
            self.assertTrue(entrada["en_drive"])
            self.assertTrue(entrada["en_maggabox"])
            # en_mac es True porque raiz_drv se proporciona (simula Drive montado en Mac)
            self.assertTrue(entrada["en_mac"])
            # total_carpetas y total_archivos cuentan entradas únicas
            self.assertEqual(m["total_carpetas"], 1)
            self.assertEqual(m["total_archivos"], 0)


class PublicarManifiestoAlmacen(unittest.TestCase):
    """Pruebas para publicar_manifiesto_almacen (sin red real)."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.manifiesto_path = os.path.join(self.tmpdir.name, "manifiesto.json")
        with open(self.manifiesto_path, "w", encoding="utf-8") as f:
            _json = __import__("json")
            _json.dump({"version": 2, "capa": "produccion-starseed", "items": []}, f)

    def tearDown(self):
        self.tmpdir.cleanup()

    def _pedir_falso(self, responses):
        """Crea una función pedir que devuelve respuestas predefinidas."""
        class PedirFalso:
            def __init__(self, responses):
                self.responses = list(responses)
                self.calls = []
            def __call__(self, metodo, url, cabeceras, cuerpo_bytes):
                self.calls.append((metodo, url, cabeceras, cuerpo_bytes))
                if self.responses:
                    return self.responses.pop(0)
                return (404, b"{}")
        return PedirFalso(responses)

    def test_publicar_manifiesto_bucket_inexistente_crea_privado_y_sube(self):
        """Bucket no existe (404) → POST crea bucket privado → POST sube objeto con x-upsert."""
        # Respuestas: GET bucket 404, POST bucket 200, POST object 200
        pedir = self._pedir_falso([
            (404, b'{"error": "not found"}'),
            (200, b'{"id": "capas-privadas", "name": "capas-privadas", "public": false}'),
            (200, b'{"key": "maggasukha/produccion-starseed/manifiesto.json"}'),
        ])

        env = {
            "NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
            "SUPABASE_SERVICE_ROLE_KEY": "test-key",
            "STARSEED_CAPA_PRODUCCION_BUCKET": "capas-privadas",
            "STARSEED_CAPA_PRODUCCION_OBJETO": "maggasukha/produccion-starseed/manifiesto.json",
        }

        resultado = E.publicar_manifiesto_almacen(ruta=self.manifiesto_path, pedir=pedir, env=env)

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["bucket"], "capas-privadas")
        self.assertEqual(resultado["objeto"], "maggasukha/produccion-starseed/manifiesto.json")
        self.assertGreater(resultado["bytes"], 0)

        # Verificar llamadas
        calls = pedir.calls
        self.assertEqual(len(calls), 3)
        # 1. GET bucket
        self.assertEqual(calls[0][0], "GET")
        self.assertIn("/storage/v1/bucket/capas-privadas", calls[0][1])
        # 2. POST bucket (crear privado)
        self.assertEqual(calls[1][0], "POST")
        self.assertEqual(calls[1][1], "https://test.supabase.co/storage/v1/bucket")
        self.assertIn("public", calls[1][3].decode())
        self.assertIn("false", calls[1][3].decode())
        # 3. POST object (subir con x-upsert)
        self.assertEqual(calls[2][0], "POST")
        self.assertIn("/storage/v1/object/capas-privadas/", calls[2][1])
        self.assertEqual(calls[2][2].get("x-upsert"), "true")
        self.assertEqual(calls[2][2].get("Content-Type"), "application/json")

    def test_publicar_manifiesto_bucket_publico_no_sube(self):
        """Bucket existe y es público → no sube, devuelve ok=False, motivo='bucket público'."""
        pedir = self._pedir_falso([
            (200, b'{"id": "capas-privadas", "name": "capas-privadas", "public": true}'),
        ])

        env = {
            "NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
            "SUPABASE_SERVICE_ROLE_KEY": "test-key",
        }

        resultado = E.publicar_manifiesto_almacen(ruta=self.manifiesto_path, pedir=pedir, env=env)

        self.assertFalse(resultado["ok"])
        self.assertEqual(resultado["motivo"], "bucket público")
        # Solo una llamada (GET bucket)
        self.assertEqual(len(pedir.calls), 1)

    def test_publicar_manifiesto_sin_credenciales(self):
        """Sin credenciales → ok=False, motivo indica falta de credenciales."""
        pedir = self._pedir_falso([])

        env = {}  # Sin credenciales

        # Las rutas se aíslan: sin esto, una casa con ~/.starseed/env o .env.local
        # APORTA sus credenciales, la función hace una llamada de red de verdad y el
        # test falla con «error creando bucket: http 404» en vez de comprobar lo que
        # dice comprobar. (Las pruebas no pueden depender de lo que tenga la casa.)
        casa = self.tmpdir.name
        script = os.path.join(casa, "scripts", "puente", "espejo_capa.py")
        with unittest.mock.patch("os.path.expanduser", lambda p: p.replace("~", "/nonexistent")), \
             unittest.mock.patch("os.path.abspath", lambda p: script if "espejo_capa" in p else p), \
             unittest.mock.patch.dict(os.environ, {}, clear=True):
            resultado = E.publicar_manifiesto_almacen(ruta=self.manifiesto_path, pedir=pedir, env=env)

        self.assertFalse(resultado["ok"])
        self.assertIn("credenciales", resultado["motivo"].lower())
        # No debe hacer llamadas de red
        self.assertEqual(len(pedir.calls), 0)

    def test_publicar_manifiesto_error_http_al_crear_bucket(self):
        """Error HTTP al crear bucket → ok=False con código de error."""
        pedir = self._pedir_falso([
            (404, b'{"error": "not found"}'),
            (403, b'{"error": "forbidden"}'),
        ])

        env = {
            "NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
            "SUPABASE_SERVICE_ROLE_KEY": "test-key",
        }

        resultado = E.publicar_manifiesto_almacen(ruta=self.manifiesto_path, pedir=pedir, env=env)

        self.assertFalse(resultado["ok"])
        self.assertIn("403", resultado["motivo"])


class LeerEnvArchivo(unittest.TestCase):
    """Pruebas para _leer_env_archivo (prioridad: entorno > ~/.starseed/env > .env.local)."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.home_original = os.path.expanduser("~")
        self.env_original = dict(os.environ)
        self.manifiesto_path = os.path.join(self.tmpdir.name, "manifiesto.json")
        with open(self.manifiesto_path, "w", encoding="utf-8") as f:
            json.dump({"version": 2, "capa": "produccion-starseed", "items": []}, f)

    def tearDown(self):
        self.tmpdir.cleanup()
        os.environ.clear()
        os.environ.update(self.env_original)

    def _crear_starseed_env(self, contenido: str):
        starseed_dir = os.path.join(self.tmpdir.name, ".starseed")
        os.makedirs(starseed_dir, exist_ok=True)
        ruta = os.path.join(starseed_dir, "env")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido)
        return ruta

    def _crear_env_local(self, contenido: str):
        ruta = os.path.join(self.tmpdir.name, ".env.local")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido)
        return ruta

    def _patch_rutas(self, home_dir: str | None = None):
        """Devuelve context managers para parchear expanduser y abspath."""
        home = home_dir or self.tmpdir.name
        repo_root = self.tmpdir.name
        script_path = os.path.join(repo_root, "scripts", "puente", "espejo_capa.py")

        expanduser_patch = unittest.mock.patch("os.path.expanduser", lambda p: p.replace("~", home))
        abspath_patch = unittest.mock.patch("os.path.abspath", lambda p: script_path if "espejo_capa" in p else p)
        return expanduser_patch, abspath_patch

    def test_prioridad_entorno_sobre_starseed_env(self):
        """Variables de entorno tienen prioridad sobre ~/.starseed/env."""
        self._crear_starseed_env('SUPABASE_SERVICE_ROLE_KEY="from-starseed"\n')
        os.environ["SUPABASE_SERVICE_ROLE_KEY"] = "from-env"
        os.environ["NEXT_PUBLIC_SUPABASE_URL"] = "https://test.supabase.co"

        expanduser_patch, abspath_patch = self._patch_rutas()
        with expanduser_patch, abspath_patch:
            datos = E._leer_env_archivo()

        self.assertEqual(datos["SUPABASE_SERVICE_ROLE_KEY"], "from-env")

    def test_prioridad_starseed_env_sobre_env_local(self):
        """~/.starseed/env tiene prioridad sobre .env.local."""
        self._crear_starseed_env('SUPABASE_SERVICE_ROLE_KEY="from-starseed"\n')
        self._crear_env_local('SUPABASE_SERVICE_ROLE_KEY="from-env-local"\n')
        os.environ["NEXT_PUBLIC_SUPABASE_URL"] = "https://test.supabase.co"

        expanduser_patch, abspath_patch = self._patch_rutas()
        with expanduser_patch, abspath_patch:
            datos = E._leer_env_archivo()

        self.assertEqual(datos["SUPABASE_SERVICE_ROLE_KEY"], "from-starseed")

    def test_env_local_se_usa_si_no_hay_otros(self):
        """Se lee .env.local si no hay variables de entorno ni ~/.starseed/env."""
        self._crear_env_local('SUPABASE_SERVICE_ROLE_KEY="from-env-local"\nNEXT_PUBLIC_SUPABASE_URL="https://local.supabase.co"\n')

        expanduser_patch, abspath_patch = self._patch_rutas(home_dir="/nonexistent")
        with expanduser_patch, abspath_patch:
            datos = E._leer_env_archivo()

        self.assertEqual(datos["SUPABASE_SERVICE_ROLE_KEY"], "from-env-local")
        self.assertEqual(datos["NEXT_PUBLIC_SUPABASE_URL"], "https://local.supabase.co")

    def test_publicar_manifiesto_con_env_local_sin_entorno(self):
        """publicar_manifiesto_almacen funciona con credenciales solo en .env.local."""
        self._crear_env_local(
            'NEXT_PUBLIC_SUPABASE_URL="https://test.supabase.co"\n'
            'SUPABASE_SERVICE_ROLE_KEY="test-key-from-env-local"\n'
            'STARSEED_CAPA_PRODUCCION_BUCKET="capas-privadas"\n'
            'STARSEED_CAPA_PRODUCCION_OBJETO="maggasukha/produccion-starseed/manifiesto.json"\n'
        )

        def pedir_mock(metodo, url, cabeceras, cuerpo_bytes):
            if metodo == "GET" and "/storage/v1/bucket/capas-privadas" in url:
                return (404, b'{"error": "not found"}')
            if metodo == "POST" and url.endswith("/storage/v1/bucket"):
                return (200, b'{"id": "capas-privadas", "name": "capas-privadas", "public": false}')
            if metodo == "POST" and "/storage/v1/object/capas-privadas/" in url:
                return (200, b'{"key": "maggasukha/produccion-starseed/manifiesto.json"}')
            return (404, b"{}")

        expanduser_patch, abspath_patch = self._patch_rutas(home_dir="/nonexistent")
        with expanduser_patch, abspath_patch:
            resultado = E.publicar_manifiesto_almacen(ruta=self.manifiesto_path, pedir=pedir_mock, env={})

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["bucket"], "capas-privadas")


if __name__ == "__main__":
    unittest.main()
