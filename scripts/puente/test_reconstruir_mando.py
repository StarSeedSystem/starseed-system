# -*- coding: utf-8 -*-
"""El reconstructor de Genesis: cuándo compilar y, sobre todo, cuándo NO insistir."""
import os
import shutil
import tempfile
import unittest
from unittest import mock

import reconstruir_mando as R


class Huella(unittest.TestCase):
    def test_el_orden_del_disco_no_cambia_la_huella(self):
        # Si la huella variase según el orden, el servicio reconstruiría en cada pasada.
        a = R.huella_de([("b.ts", 2, 20), ("a.ts", 1, 10)])
        b = R.huella_de([("a.ts", 1, 10), ("b.ts", 2, 20)])
        self.assertEqual(a, b)

    def test_un_archivo_tocado_cambia_la_huella(self):
        a = R.huella_de([("a.ts", 1, 10)])
        b = R.huella_de([("a.ts", 2, 10)])
        self.assertNotEqual(a, b)

    def test_un_archivo_mas_cambia_la_huella(self):
        a = R.huella_de([("a.ts", 1, 10)])
        b = R.huella_de([("a.ts", 1, 10), ("b.ts", 1, 1)])
        self.assertNotEqual(a, b)


class Decidir(unittest.TestCase):
    def test_sin_build_registrado_se_reconstruye(self):
        hazlo, motivo = R.decidir("aaa", {}, ahora=1000)
        self.assertTrue(hazlo)
        self.assertIn("no hay build", motivo)

    def test_al_dia_no_se_toca(self):
        hazlo, motivo = R.decidir("aaa", {"huella_construida": "aaa", "ok": True}, ahora=1000)
        self.assertFalse(hazlo)
        self.assertIn("al día", motivo)

    def test_fuentes_cambiadas_se_reconstruye(self):
        # Este es el caso de Maggasukha: el arreglo está en el disco y la pantalla es de antes.
        hazlo, motivo = R.decidir("bbb", {"huella_construida": "aaa", "ok": True}, ahora=1000)
        self.assertTrue(hazlo)
        self.assertIn("cambiaron", motivo)

    def test_no_se_insiste_con_un_build_rojo_de_las_mismas_fuentes(self):
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 900}
        hazlo, motivo = R.decidir("bbb", estado, ahora=1000, espera_tras_fallo_s=3600)
        self.assertFalse(hazlo)
        self.assertIn("falló", motivo)

    def test_tras_la_espera_se_vuelve_a_intentar(self):
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 0}
        hazlo, _ = R.decidir("bbb", estado, ahora=99999, espera_tras_fallo_s=3600)
        self.assertTrue(hazlo)

    def test_un_cambio_nuevo_no_espera_al_fallo_anterior(self):
        # Si Maggasukha arregla el error, su cambio entra ya: la espera era para fuentes idénticas.
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 999}
        hazlo, _ = R.decidir("ccc", estado, ahora=1000, espera_tras_fallo_s=3600)
        self.assertTrue(hazlo)

    def test_si_la_paro_el_disco_se_reintenta_a_los_10_min_y_no_a_la_hora(self):
        # 25-09: la build del arreglo del Exocortex la paró el vigilante de disco; con las
        # fuentes bien, esperar 1 h dejaba la pantalla vieja. Vale también el estado antiguo,
        # que solo trae el texto del error.
        viejo = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 0,
                 "error": "PARADA: el disco bajó de 1.5 GB libres en plena build"}
        hazlo, motivo = R.decidir("bbb", viejo, ahora=300, espera_tras_fallo_s=3600, mas_nuevas=2)
        self.assertFalse(hazlo)
        self.assertIn("disco", motivo)
        hazlo, _ = R.decidir("bbb", viejo, ahora=R.ESPERA_TRAS_DISCO_S + 1,
                             espera_tras_fallo_s=3600, mas_nuevas=2)
        self.assertTrue(hazlo)
        nuevo = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 0,
                 "por_disco": True, "error": "otra cosa"}
        hazlo, _ = R.decidir("bbb", nuevo, ahora=R.ESPERA_TRAS_DISCO_S + 1, espera_tras_fallo_s=3600)
        self.assertTrue(hazlo)

    def test_un_error_de_codigo_sigue_esperando_la_hora(self):
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 0,
                  "error": "Type error: algo"}
        hazlo, _ = R.decidir("bbb", estado, ahora=R.ESPERA_TRAS_DISCO_S + 1, espera_tras_fallo_s=3600)
        self.assertFalse(hazlo)
        self.assertFalse(R.fallo_por_disco(estado))

    def test_estado_corrupto_no_rompe_la_decision(self):
        hazlo, _ = R.decidir("aaa", "esto no es un dict", ahora=1000)
        self.assertTrue(hazlo)

    def test_marca_de_tiempo_ilegible_no_bloquea_para_siempre(self):
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": "ayer"}
        hazlo, _ = R.decidir("bbb", estado, ahora=1000)
        self.assertTrue(hazlo)


class ErrorLegible(unittest.TestCase):
    def test_se_queda_con_la_linea_de_tipo(self):
        salida = "creando build...\n./src/a.tsx\nType error: no existe 'foo'.\nmás ruido\n"
        self.assertIn("Type error", R.primera_linea_de_error(salida))

    def test_sin_linea_clara_devuelve_la_ultima_con_texto(self):
        self.assertEqual(R.primera_linea_de_error("uno\ndos\n\n"), "dos")

    def test_sin_salida_lo_dice(self):
        self.assertEqual(R.primera_linea_de_error(""), "sin salida")


class NoReconstruyePorLoQueNoCompila(unittest.TestCase):
    def test_las_colas_y_los_scripts_no_estan_en_las_fuentes(self):
        # Cambian cada minuto por el propio enjambre: reconstruirían sin motivo.
        self.assertNotIn("scripts", R.FUENTES)
        self.assertNotIn("starseed_memory_root", R.FUENTES)

    def test_los_json_de_config_que_importa_src_si_cuentan(self):
        # (1104 · AH) config/repos-libreria-*.json entra en el build por importación estática.
        self.assertIn("config", R.FUENTES)

    def test_el_build_anterior_no_se_cuenta_como_fuente(self):
        self.assertIn(".next", R.IGNORADOS)
        self.assertIn("node_modules", R.IGNORADOS)

    def test_las_pruebas_no_rehacen_la_build(self):
        # (2026-09-25) Arreglar un test rehacía una build de 10-40 min.
        self.assertTrue(R.es_prueba("src/lib/network/culture-discovery.test.ts"))
        self.assertTrue(R.es_prueba("src/lib/mando/__tests__/memorias.ts"))
        self.assertTrue(R.es_prueba("src/components/boton.stories.tsx"))
        self.assertFalse(R.es_prueba("src/lib/test-utils.ts"))
        self.assertFalse(R.es_prueba("src/components/mando/panel-memorias.tsx"))
        raiz = tempfile.mkdtemp()
        try:
            os.makedirs(os.path.join(raiz, "src", "lib", "__tests__"))
            for rel in ("src/lib/a.ts", "src/lib/a.test.ts", "src/lib/__tests__/b.ts"):
                open(os.path.join(raiz, rel), "w").close()
            self.assertEqual([e[0] for e in R._entradas(raiz)], [os.path.join("src", "lib", "a.ts")])
        finally:
            shutil.rmtree(raiz)


class LoEditadoDuranteLaBuildNoSePierde(unittest.TestCase):
    """(2026-09-23) Un archivo editado mientras compilaba debe contar como más nuevo."""

    def test_las_marcas_se_fechan_al_empezar(self):
        import tempfile, time as _t
        raiz = tempfile.mkdtemp()
        dist = os.path.join(raiz, R.DIST_BUILD)
        os.makedirs(dist)
        for nombre in ("BUILD_ID", "build-manifest.json"):
            with open(os.path.join(dist, nombre), "w") as f:
                f.write("x")
        inicio = _t.time() - 540  # la build empezó hace 9 min
        R.marcar_listo(raiz=raiz, dist=R.DIST_BUILD, inicio=inicio)
        for nombre in (R.MARCA_LISTO, "BUILD_ID", "build-manifest.json"):
            self.assertAlmostEqual(os.stat(os.path.join(dist, nombre)).st_mtime, inicio, delta=1)
        editado_durante = int((inicio + 240) * 1e9)  # 4 min después de empezar
        ref = os.stat(os.path.join(dist, R.MARCA_LISTO)).st_mtime_ns
        self.assertEqual(R.cuantas_mas_nuevas(ref, [("src/lib/aurora/engine.ts", editado_durante, 1)]), 1)

    def test_sin_inicio_se_comporta_como_antes(self):
        import tempfile
        raiz = tempfile.mkdtemp()
        os.makedirs(os.path.join(raiz, R.DIST_BUILD))
        R.marcar_listo(raiz=raiz, dist=R.DIST_BUILD)
        self.assertTrue(os.path.exists(os.path.join(raiz, R.DIST_BUILD, R.MARCA_LISTO)))


if __name__ == "__main__":
    unittest.main()


class MirarElBuildEnVezDeUnCuaderno(unittest.TestCase):
    """La pregunta real: ¿el código es más nuevo que lo que se está sirviendo?

    Con esto da igual quién compiló, y eso importa: `publicar.py` ya pasa `next build`
    como puerta antes de empujar, así que su build deja la pantalla al día y este
    servicio no repite otros diez minutos de build detrás. (2026-09-22)
    """

    def test_sin_build_todo_cuenta_como_mas_nuevo(self):
        entradas = [("a.ts", 5, 1), ("b.ts", 7, 1)]
        self.assertEqual(R.cuantas_mas_nuevas(None, entradas), 2)

    def test_solo_cuentan_las_posteriores_al_build(self):
        entradas = [("viejo.ts", 5, 1), ("nuevo.ts", 50, 1), ("igual.ts", 10, 1)]
        self.assertEqual(R.cuantas_mas_nuevas(10, entradas), 1)

    def test_build_mas_nuevo_que_todo_es_estar_al_dia(self):
        entradas = [("a.ts", 5, 1), ("b.ts", 7, 1)]
        self.assertEqual(R.cuantas_mas_nuevas(100, entradas), 0)

    def test_al_dia_manda_sobre_la_huella_distinta(self):
        # Huella distinta pero build recién hecho por otro (publicar.py): no se repite.
        hazlo, motivo = R.decidir("bbb", {"huella_construida": "aaa", "ok": True},
                                  ahora=1000, mas_nuevas=0)
        self.assertFalse(hazlo)
        self.assertIn("al día", motivo)

    def test_con_fuentes_mas_nuevas_se_reconstruye_y_se_dice_cuantas(self):
        hazlo, motivo = R.decidir("bbb", {"huella_construida": "aaa", "ok": True},
                                  ahora=1000, mas_nuevas=3)
        self.assertTrue(hazlo)
        self.assertIn("3 archivo", motivo)

    def test_misma_huella_que_lo_compilado_es_estar_al_dia(self):
        # (2026-10-09) instalar_build anota la huella tras sellar public/version.json: las
        # fechas de lo tocado al instalar no convierten un build recién puesto en «atrasado».
        hazlo, motivo = R.decidir("bbb", {"huella_construida": "bbb", "ok": True},
                                  ahora=1000, mas_nuevas=1)
        self.assertFalse(hazlo)
        self.assertIn("al día", motivo)

    def test_el_sello_de_version_no_cuenta_como_fuente_nueva(self):
        entradas = [("public/version.json", 50, 1), ("src/a.ts", 5, 1)]
        self.assertEqual(R.cuantas_mas_nuevas(10, entradas), 0)

    def test_el_build_rojo_sigue_sin_repetirse(self):
        estado = {"huella_construida": "aaa", "ok": False, "huella_intentada": "bbb", "t": 900}
        hazlo, motivo = R.decidir("bbb", estado, ahora=1000, espera_tras_fallo_s=3600,
                                  mas_nuevas=2)
        self.assertFalse(hazlo)
        self.assertIn("falló", motivo)


class CompilarNoEsServir(unittest.TestCase):
    """`next start` lee `.next` al arrancar: un build nuevo en el disco no se ve solo."""

    def test_un_build_distinto_del_servido_pide_reinicio(self):
        reinicia, motivo = R.decidir_reinicio("abc123def456", "viejo000")
        self.assertTrue(reinicia)
        self.assertIn("más nuevo", motivo)

    def test_el_mismo_build_no_se_reinicia(self):
        reinicia, motivo = R.decidir_reinicio("abc123", "abc123")
        self.assertFalse(reinicia)
        self.assertIn("ya sirve", motivo)

    def test_sin_build_no_hay_nada_que_servir(self):
        reinicia, _ = R.decidir_reinicio(None, "abc123")
        self.assertFalse(reinicia)

    def test_build_ajeno_nunca_servido_pide_reinicio(self):
        # El caso de publicar.py: compiló como puerta y nadie reinició Genesis.
        reinicia, _ = R.decidir_reinicio("nuevo123", None)
        self.assertTrue(reinicia)


class NoCompilarDosVecesLoMismo(unittest.TestCase):
    """Si la publicación va a compilar, su build sirve: aquí se espera."""

    def _pub(self, estado, build):
        return {"estado": estado, "pasos": [{"clave": "tsc", "estado": "ok"},
                                            {"clave": "build", "estado": build}]}

    def test_publicacion_con_build_pendiente_frena(self):
        self.assertTrue(R.publicacion_va_a_compilar(self._pub("corriendo", "pendiente")))

    def test_publicacion_compilando_frena(self):
        self.assertTrue(R.publicacion_va_a_compilar(self._pub("corriendo", "corriendo")))

    def test_publicacion_que_ya_compilo_no_frena(self):
        # Su build ya está en el disco: si hay cambios posteriores, hay que compilarlos.
        self.assertFalse(R.publicacion_va_a_compilar(self._pub("corriendo", "ok")))

    def test_publicacion_terminada_no_frena(self):
        self.assertFalse(R.publicacion_va_a_compilar(self._pub("hecho", "ok")))

    def test_sin_publicacion_no_frena(self):
        self.assertFalse(R.publicacion_va_a_compilar(None))
        self.assertFalse(R.publicacion_va_a_compilar({}))

    def test_publicacion_sin_paso_de_build_no_frena(self):
        self.assertFalse(R.publicacion_va_a_compilar({"estado": "corriendo", "pasos": []}))


class CompilarSinTirarLoServido(unittest.TestCase):
    """(2026-09-22) «Internal Server Error» durante toda la compilación.

    `next start` lee `.next` EN CALIENTE. Compilar encima del directorio servido lo borra
    y lo reescribe, y mientras tanto Genesis contesta:

        ⨯ Error: ENOENT: no such file or directory, open '.next/required-server-files.json'

    Desde hoy se compila en `.next-build` y el cambio se hace con el servidor parado.
    """

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)

    def _build(self, dist, build_id, listo=True, cuando=None):
        os.makedirs(os.path.join(self.raiz, dist), exist_ok=True)
        rutas = [os.path.join(self.raiz, dist, "BUILD_ID")]
        with open(rutas[0], "w", encoding="utf-8") as f:
            f.write(build_id)
        if listo:
            rutas.append(os.path.join(self.raiz, dist, R.MARCA_LISTO))
            with open(rutas[-1], "w", encoding="utf-8") as f:
                f.write("ya")
        if cuando is not None:  # relojes explícitos: el test no depende del disco
            for r in rutas:
                os.utime(r, (cuando, cuando))

    # ── la marca ────────────────────────────────────────────────────────────
    def test_build_a_medias_no_esta_terminado(self):
        """Un `next build` interrumpido también deja BUILD_ID: no basta con mirar eso."""
        self._build(R.DIST_BUILD, "aaa", listo=False)
        self.assertFalse(R.build_terminado(self.raiz))

    def test_build_con_marca_esta_terminado(self):
        self._build(R.DIST_BUILD, "aaa")
        self.assertTrue(R.build_terminado(self.raiz))

    def test_sin_directorio_no_esta_terminado(self):
        self.assertFalse(R.build_terminado(self.raiz))

    def test_marcar_listo_escribe_la_marca(self):
        self._build(R.DIST_BUILD, "aaa", listo=False)
        R.marcar_listo(self.raiz)
        self.assertTrue(R.build_terminado(self.raiz))

    # ── de dónde se lee el identificador ────────────────────────────────────
    def test_id_lee_el_servido_por_defecto(self):
        self._build(R.DIST_SERVIDO, "servido")
        self._build(R.DIST_BUILD, "recien")
        self.assertEqual(R.id_del_build(self.raiz), "servido")

    def test_id_puede_leer_el_recien_compilado(self):
        self._build(R.DIST_SERVIDO, "servido")
        self._build(R.DIST_BUILD, "recien")
        self.assertEqual(R.id_del_build(self.raiz, dist=R.DIST_BUILD), "recien")

    # ── qué build cuenta como «lo más nuevo que hay» ────────────────────────
    def test_mtime_cuenta_el_build_que_espera_el_cambio(self):
        """Si no, se recompilaría una y otra vez lo que ya está hecho esperando turno."""
        self._build(R.DIST_SERVIDO, "viejo", cuando=1000)
        viejo = os.stat(os.path.join(self.raiz, R.DIST_SERVIDO, "BUILD_ID")).st_mtime_ns
        self._build(R.DIST_BUILD, "nuevo", cuando=2000)
        self.assertGreater(R.mtime_del_build(self.raiz), viejo)

    def test_mtime_ignora_un_build_a_medias(self):
        self._build(R.DIST_SERVIDO, "viejo", cuando=1000)
        viejo = os.stat(os.path.join(self.raiz, R.DIST_SERVIDO, "BUILD_ID")).st_mtime_ns
        self._build(R.DIST_BUILD, "nuevo", listo=False, cuando=2000)
        self.assertEqual(R.mtime_del_build(self.raiz), viejo)

    def test_mtime_sin_ningun_build_es_none(self):
        self.assertIsNone(R.mtime_del_build(self.raiz))

    # ── el manifiesto no puede quedar mintiendo ─────────────────────────────
    def test_normalizar_dist_arregla_el_directorio_del_manifiesto(self):
        texto = '{"config":{"distDir":".next-build"},"files":[".next-build/routes.json"]}'
        self.assertEqual(
            R.normalizar_dist(texto),
            '{"config":{"distDir":".next"},"files":[".next/routes.json"]}')

    def test_normalizar_dist_no_toca_un_manifiesto_ya_correcto(self):
        texto = '{"config":{"distDir":".next"},"files":[".next/routes.json"]}'
        self.assertEqual(R.normalizar_dist(texto), texto)

    def test_normalizar_dist_no_estropea_nombres_parecidos(self):
        texto = '{"x":".next-buildero/a"}'
        self.assertEqual(R.normalizar_dist(texto), texto)


class NoCompilarSinSitio(unittest.TestCase):
    """(2026-09-22, medido) El disco de Maggasukha al 99 % y la build muerta a mitad:

        [Error: ENOSPC: no space left on device, open '.next-build/diagnostics/…']

    Compilar aparte cuesta un directorio más. Vale más decirlo antes que fallar después.
    """

    def test_con_sitio_de_sobra_se_compila(self):
        self.assertTrue(R.hay_sitio_para_compilar(40.0))

    def test_justo_en_el_minimo_se_compila(self):
        self.assertTrue(R.hay_sitio_para_compilar(R.MINIMO_LIBRE_GB))

    def test_por_debajo_del_minimo_no_se_compila(self):
        self.assertFalse(R.hay_sitio_para_compilar(3.6))

    def test_sin_medida_no_se_bloquea_el_trabajo(self):
        """No poder medir el disco no puede ser motivo para dejar la pantalla vieja."""
        self.assertTrue(R.hay_sitio_para_compilar(None))


class ServirLoQueHayEnElDisco(unittest.TestCase):
    """(2026-09-22, MEDIDO) Un 200 impecable sirviendo un build que ya no existe.

    El plist de Genesis tiene `KeepAlive`: `launchctl kill SIGTERM` no para nada, launchd
    relanza el servidor antes del cambio de directorio y levanta el build VIEJO. Un
    segundo después ese build se va del disco y la pantalla se queda en «Midiendo el pulso
    del trabajo…» para siempre, con la consola diciendo:

        Refused to execute script … MIME type ('text/html') is not executable
    """

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)
        self.chunks = os.path.join(self.raiz, R.DIST_SERVIDO, "static", "chunks")
        os.makedirs(self.chunks, exist_ok=True)

    def _hay(self, nombre):
        with open(os.path.join(self.chunks, nombre), "w", encoding="utf-8") as f:
            f.write("//")

    def test_saca_el_chunk_del_html(self):
        html = '<script src="/_next/static/chunks/webpack-d2bbf8601d41ad89.js" async></script>'
        self.assertEqual(R.chunk_del_html(html), "webpack-d2bbf8601d41ad89.js")

    def test_sin_chunk_no_hay_pista(self):
        self.assertIsNone(R.chunk_del_html("<html></html>"))
        self.assertIsNone(R.chunk_del_html(""))
        self.assertIsNone(R.chunk_del_html(None))

    def test_el_que_sirve_existe_en_el_disco(self):
        self._hay("webpack-d2bbf8601d41ad89.js")
        html = '<script src="/_next/static/chunks/webpack-d2bbf8601d41ad89.js"></script>'
        self.assertTrue(R.sirve_lo_que_hay_en_disco(html, self.raiz))

    def test_el_caso_real_del_22_de_septiembre(self):
        self._hay("webpack-d2bbf8601d41ad89.js")          # lo que había en el disco
        html = '<script src="/_next/static/chunks/webpack-68ad2f16eee5d4c9.js"></script>'
        self.assertFalse(R.sirve_lo_que_hay_en_disco(html, self.raiz))

    def test_sin_pista_no_se_acusa_a_nadie(self):
        """Un HTML del que no se saca nada no puede declarar roto a Genesis."""
        self.assertTrue(R.sirve_lo_que_hay_en_disco("", self.raiz))
        self.assertTrue(R.sirve_lo_que_hay_en_disco("<html></html>", self.raiz))


class RecogerLoPropioAntesDeRendirse(unittest.TestCase):
    """(2026-09-22) «no compilo: quedan 4,0 GB» con 532 MB de `.next-anterior` en el disco.

    Negarse a compilar sin sitio es correcto. Negarse sin haber recogido primero lo que la
    compilación anterior dejó tirado, no.
    """

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)

    def _crear(self, nombre):
        os.makedirs(os.path.join(self.raiz, nombre), exist_ok=True)
        with open(os.path.join(self.raiz, nombre, "x"), "w", encoding="utf-8") as f:
            f.write("x")

    def test_tira_el_build_anterior_y_el_de_trabajo(self):
        self._crear(".next-anterior")
        self._crear(R.DIST_BUILD)
        quitados = R.liberar_lo_propio(self.raiz)
        self.assertEqual(sorted(quitados), sorted([".next-anterior", R.DIST_BUILD]))
        self.assertFalse(os.path.exists(os.path.join(self.raiz, ".next-anterior")))

    def test_no_toca_el_build_que_se_esta_sirviendo(self):
        self._crear(R.DIST_SERVIDO)
        R.liberar_lo_propio(self.raiz)
        self.assertTrue(os.path.exists(os.path.join(self.raiz, R.DIST_SERVIDO)))

    def test_sin_nada_que_tirar_no_dice_que_tiro_algo(self):
        self.assertEqual(R.liberar_lo_propio(self.raiz), [])


class UnSoloReinicioALaVez(unittest.TestCase):
    """(2026-09-22, MEDIDO) Genesis se quedó apagado DOS veces, las dos igual.

    `publicar.py` y el reconstructor reinician los dos por aquí. Uno hacía `bootout` justo
    entre el `bootstrap` y la comprobación del otro: el segundo veía el servicio cargado,
    escribía «Genesis reiniciado: la pantalla ya sirve el código nuevo» y se iba, mientras el
    primero lo acababa de tirar. Resultado en pantalla: nada, ni en `launchctl list`, ni
    proceso, ni nada escuchando en el 9002.
    """

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)
        self.cerrojo = os.path.join(self.raiz, "reinicio.lock")

    def test_el_primero_se_lo_lleva(self):
        self.assertTrue(R._tomar_cerrojo(self.cerrojo, espera_s=1))

    def test_el_segundo_no_entra_mientras_el_primero_lo_tenga(self):
        R._tomar_cerrojo(self.cerrojo, espera_s=1)
        self.assertFalse(R._tomar_cerrojo(self.cerrojo, espera_s=1))

    def test_al_soltarlo_vuelve_a_estar_libre(self):
        R._tomar_cerrojo(self.cerrojo, espera_s=1)
        R._soltar_cerrojo(self.cerrojo)
        self.assertTrue(R._tomar_cerrojo(self.cerrojo, espera_s=1))

    def test_un_cerrojo_viejo_no_bloquea_para_siempre(self):
        """Si el dueño murió sin soltarlo, nadie podría reiniciar Genesis nunca más."""
        os.makedirs(self.cerrojo)
        os.utime(self.cerrojo, (0, 0))
        self.assertTrue(R._tomar_cerrojo(self.cerrojo, espera_s=1, caduca_s=5))

    def test_esperar_poco_no_convierte_en_basura_un_cerrojo_reciente(self):
        """Esperar poco y dar por muerto a otro son dos cosas distintas."""
        R._tomar_cerrojo(self.cerrojo, espera_s=1)
        self.assertFalse(R._tomar_cerrojo(self.cerrojo, espera_s=1, caduca_s=600))



class LaCacheSeMueveNoSeDuplica(unittest.TestCase):
    """(2026-09-23) El clon APFS dejó el disco en 124 MB: webpack reescribe casi todos sus
    paquetes y cada uno reescrito ocupaba dos veces. La caché se mueve, no se copia."""

    def setUp(self):
        import tempfile
        self.raiz = tempfile.mkdtemp()
        os.makedirs(os.path.join(self.raiz, ".next", "cache", "webpack"))
        os.makedirs(os.path.join(self.raiz, ".next", "cache", "images"))
        with open(os.path.join(self.raiz, ".next", "cache", "webpack", "0.pack"), "w") as f:
            f.write("x")

    def tearDown(self):
        import shutil
        shutil.rmtree(self.raiz, ignore_errors=True)

    def _hay(self, *partes):
        return os.path.exists(os.path.join(self.raiz, *partes))

    def test_preparar_mueve_la_cache_de_webpack_y_deja_la_de_imagenes(self):
        R.preparar_dist_de_build(self.raiz)
        self.assertTrue(self._hay(".next-build", "cache", "webpack", "0.pack"))
        self.assertFalse(self._hay(".next", "cache", "webpack"))
        self.assertTrue(self._hay(".next", "cache", "images"))

    def test_una_build_fallida_devuelve_la_cache_antes_de_limpiar(self):
        R.preparar_dist_de_build(self.raiz)
        quitados = R.liberar_lo_propio(self.raiz)
        self.assertTrue(self._hay(".next", "cache", "webpack", "0.pack"))
        self.assertFalse(self._hay(".next-build"))
        self.assertIn(".next-build", quitados)

    def test_preparar_dos_veces_seguidas_no_pierde_la_cache(self):
        R.preparar_dist_de_build(self.raiz)
        R.preparar_dist_de_build(self.raiz)
        self.assertTrue(self._hay(".next-build", "cache", "webpack", "0.pack"))

    def test_devolver_no_pisa_una_cache_servida(self):
        R.preparar_dist_de_build(self.raiz)
        os.makedirs(os.path.join(self.raiz, ".next", "cache", "webpack"))
        self.assertFalse(R.devolver_cache(self.raiz))
        self.assertTrue(self._hay(".next-build", "cache", "webpack", "0.pack"))

    def test_sin_cache_no_falla(self):
        import shutil
        shutil.rmtree(os.path.join(self.raiz, ".next", "cache", "webpack"))
        R.preparar_dist_de_build(self.raiz)
        self.assertFalse(self._hay(".next-build", "cache", "webpack"))



class LaBuildSeParaAntesDeLlenarElDisco(unittest.TestCase):
    """(2026-09-23) Dos veces hoy hubo que parar la build a mano con 124 MB libres."""

    def test_si_el_disco_baja_del_minimo_se_para_y_lo_dice(self):
        t0 = __import__("time").time()
        rc, salida, por_disco = R.compilar_vigilando_disco(
            ["sleep", "30"], minimo_gb=1.5, cada_s=0.05, medir=lambda: 0.4)
        self.assertTrue(por_disco)
        self.assertNotEqual(rc, 0)
        self.assertIn("PARADA", salida)
        self.assertLess(__import__("time").time() - t0, 5)

    def test_con_disco_de_sobra_termina_normal(self):
        rc, salida, por_disco = R.compilar_vigilando_disco(
            ["sh", "-c", "echo hecho"], minimo_gb=1.5, cada_s=0.05, medir=lambda: 50.0)
        self.assertEqual((rc, por_disco), (0, False))
        self.assertIn("hecho", salida)

    def test_mata_al_grupo_entero_no_solo_al_padre(self):
        import os, tempfile, time
        marca = tempfile.mktemp()
        rc, _, por_disco = R.compilar_vigilando_disco(
            ["sh", "-c", "(sleep 1; touch %s) & wait" % marca],
            minimo_gb=1.5, cada_s=0.05, medir=lambda: 0.1)
        time.sleep(1.5)
        self.assertTrue(por_disco)
        self.assertFalse(os.path.exists(marca), "el nieto siguió vivo y escribió")

    def test_si_no_se_puede_medir_no_se_para(self):
        rc, _, por_disco = R.compilar_vigilando_disco(
            ["true"], minimo_gb=1.5, cada_s=0.05, medir=lambda: None)
        self.assertEqual((rc, por_disco), (0, False))

    def test_el_umbral_de_entrada_ya_no_es_el_de_la_cache_duplicada(self):
        self.assertLessEqual(R.MINIMO_LIBRE_GB, 5.0)
        self.assertGreater(R.MINIMO_LIBRE_GB, R.MINIMO_DURANTE_GB)


class LaBuildCedeSiElEnjambreArrancaAMitad(unittest.TestCase):
    """(2026-10-03, tras un reinicio) La build empezó 6 s antes que el orquestador y siguió
    con tres agentes encima: swap 6,9 GB y 2,1 GB de disco. El freno se mira DURANTE."""

    def test_si_vigilar_da_motivo_se_para_y_sale_cedida(self):
        import time
        t0 = time.time()
        rc, salida, por_disco = R.compilar_vigilando_disco(
            ["sleep", "30"], minimo_gb=1.5, cada_s=0.05, medir=lambda: 50.0,
            vigilar=lambda: "el enjambre está vivo (1 orquestador)", cada_vigilar_s=0.1)
        self.assertEqual(rc, R.RC_CEDIDA)
        self.assertFalse(por_disco)
        self.assertIn("CEDIDA: el enjambre está vivo", salida)
        self.assertLess(time.time() - t0, 5)

    def test_sin_motivo_termina_normal(self):
        rc, salida, _ = R.compilar_vigilando_disco(
            ["sh", "-c", "sleep 0.3; echo hecho"], minimo_gb=1.5, cada_s=0.05,
            medir=lambda: 50.0, vigilar=lambda: None, cada_vigilar_s=0.05)
        self.assertEqual(rc, 0)
        self.assertIn("hecho", salida)

    def test_un_vigilante_que_revienta_no_para_la_build(self):
        def roto():
            raise OSError("ps no responde")
        rc, _, _ = R.compilar_vigilando_disco(
            ["sh", "-c", "sleep 0.3"], minimo_gb=1.5, cada_s=0.05, medir=lambda: 50.0,
            vigilar=roto, cada_vigilar_s=0.05)
        self.assertEqual(rc, 0)

    def test_reconstruir_anota_esperando_maquina_y_no_un_fallo(self):
        guardados = []
        previo = {"build_servido": "SERVIDO123", "huella_construida": "aaa", "ok": True}
        with mock.patch.object(R, "_leer_estado", return_value=dict(previo)), \
                mock.patch.object(R, "_guardar", side_effect=lambda d, *a, **k: guardados.append(dict(d))), \
                mock.patch.object(R, "preparar_dist_de_build"), \
                mock.patch.object(R, "liberar_lo_propio", return_value=[]) as recoger, \
                mock.patch.object(R, "marcar_listo") as listo, \
                mock.patch.object(R, "reiniciar_mando") as reinicio, \
                mock.patch.object(R, "compilar_vigilando_disco",
                                  return_value=(R.RC_CEDIDA, "…\nCEDIDA: el enjambre está vivo (1 orquestador)", False)):
            datos = R.reconstruir("bbb")
        final = guardados[-1]
        self.assertEqual(final["estado"], "esperando-maquina")
        self.assertIn("enjambre", final["freno"])
        self.assertIs(final["ok"], True, "ceder no es fallar: no se marca ok=False")
        self.assertIsNone(final["huella_intentada"])
        self.assertEqual(final["build_servido"], "SERVIDO123")
        self.assertEqual(datos["estado"], "esperando-maquina")
        recoger.assert_called_once()
        listo.assert_not_called()
        reinicio.assert_not_called()
        # La siguiente pasada no espera «por fallo»: vuelve a decidir con el freno.
        hazlo, motivo = R.decidir("bbb", final, ahora=10 ** 10, mas_nuevas=3)
        self.assertTrue(hazlo, motivo)


class NoSeCompilaEnPlenaConversacion(unittest.TestCase):
    def test_lee_la_concesion(self):
        import json, tempfile, time
        ruta = tempfile.mktemp()
        with open(ruta, "w") as f:
            json.dump({"hasta": time.time() + 60}, f)
        self.assertTrue(R.conversando(ruta))
        with open(ruta, "w") as f:
            json.dump({"hasta": time.time() - 1}, f)
        self.assertFalse(R.conversando(ruta))
        self.assertFalse(R.conversando(ruta + ".no-existe"))


class UnFalloNoBorraLoQueSeSirve(unittest.TestCase):
    """25-09: tras una build parada por el disco, el estado perdía `build_servido` y la pasada
    siguiente reiniciaba Genesis sin motivo (y el reinicio anotaba ok=True)."""

    def test_el_fallo_conserva_build_servido_y_anota_el_disco(self):
        guardados = []
        previo = {"build_servido": "SERVIDO123", "huella_construida": "aaa", "ok": True}
        with mock.patch.object(R, "_leer_estado", return_value=dict(previo)), \
                mock.patch.object(R, "_guardar", side_effect=lambda d, *a, **k: guardados.append(dict(d))), \
                mock.patch.object(R, "preparar_dist_de_build"), \
                mock.patch.object(R, "liberar_lo_propio", return_value=[]), \
                mock.patch.object(R, "marcar_listo") as listo, \
                mock.patch.object(R, "reiniciar_mando") as reinicio, \
                mock.patch.object(R, "compilar_vigilando_disco",
                                  return_value=(1, "PARADA: el disco bajó de 1.5 GB libres", True)):
            datos = R.reconstruir("bbb")
        final = guardados[-1]
        self.assertEqual(final["build_servido"], "SERVIDO123")
        self.assertIs(final["ok"], False)
        self.assertIs(final["por_disco"], True)
        self.assertEqual(final["huella_intentada"], "bbb")
        self.assertIs(datos["ok"], False)
        listo.assert_not_called()
        reinicio.assert_not_called()
        hazlo, _ = R.decidir_reinicio("SERVIDO123", final["build_servido"])
        self.assertFalse(hazlo)


class NoSeCompilaConAstrauraEnUso(unittest.TestCase):
    """25-09: una build dejó el BitNet a 0,07 tok/s y Astraura no respondía en ningún medio."""

    def test_uso_reciente_del_usuario_bloquea(self):
        self.assertTrue(R.astraura_en_uso_por({"ultimo_uso_interactivo_hace_s": 8, "dormido": False}))

    def test_sin_uso_reciente_o_dormida_no_bloquea(self):
        self.assertFalse(R.astraura_en_uso_por({"ultimo_uso_interactivo_hace_s": 5000}))
        self.assertFalse(R.astraura_en_uso_por({"ultimo_uso_interactivo_hace_s": 8, "dormido": True}))
        self.assertFalse(R.astraura_en_uso_por({"ultimo_uso_interactivo_hace_s": None}))
        self.assertFalse(R.astraura_en_uso_por("roto"))

    def test_backend_apagado_no_bloquea(self):
        self.assertFalse(R.astraura_en_uso("http://127.0.0.1:9", timeout=1))

    def test_la_pasada_espera_y_no_compila(self):
        with mock.patch.object(R, "_entradas", return_value=[]), \
                mock.patch.object(R, "_porcelain_src", return_value=[]), \
                mock.patch.object(R, "huella_de", return_value="bbb"), \
                mock.patch.object(R, "_leer_estado", return_value={"huella_construida": "aaa", "ok": True}), \
                mock.patch.object(R, "cuantas_mas_nuevas", return_value=3), \
                mock.patch.object(R, "mtime_del_build", return_value=0), \
                mock.patch.object(R, "conversando", return_value=False), \
                mock.patch.object(R, "uso_de_astraura", return_value="uso"), \
                mock.patch.object(R, "freno_de_maquina", return_value=None), \
                mock.patch.object(R, "genesis_caido", return_value=False), \
                mock.patch.object(R, "_guardar"), \
                mock.patch.object(R, "reconstruir") as rec:
            self.assertFalse(R.una_pasada())
        rec.assert_not_called()


class ElSilencioDeAstrauraNoBloqueaParaSiempre(unittest.TestCase):
    """26-09: el estado de Astraura se colgaba siempre con el BitNet saturado y Genesis pasó
    5 h sin reconstruirse. El uso medido bloquea; el silencio, como mucho 90 min."""

    def _pasada(self, estado, uso):
        # (2026-10-04) Sin parchear el freno, en la Mac —donde la puerta corre CON el
        # orquestador vivo— una_pasada salía en «esperando-maquina» y estas pruebas fallaban
        # solo allí: tumbaron la puerta de toda tarea de Python (SP092916, SP092918, CDC1004).
        guardados = []
        with mock.patch.object(R, "_entradas", return_value=[]), \
                mock.patch.object(R, "_porcelain_src", return_value=[]), \
                mock.patch.object(R, "huella_de", return_value="bbb"), \
                mock.patch.object(R, "_leer_estado", return_value=dict(estado)), \
                mock.patch.object(R, "cuantas_mas_nuevas", return_value=3), \
                mock.patch.object(R, "mtime_del_build", return_value=0), \
                mock.patch.object(R, "conversando", return_value=False), \
                mock.patch.object(R, "uso_de_astraura", return_value=uso), \
                mock.patch.object(R, "publicacion_va_a_compilar", return_value=False), \
                mock.patch.object(R, "espacio_libre_gb", return_value=50.0), \
                mock.patch.object(R, "freno_de_maquina", return_value=None), \
                mock.patch.object(R, "genesis_caido", return_value=False), \
                mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                mock.patch.object(R, "reconstruir") as rec:
            hecho = R.una_pasada()
        return hecho, rec, guardados

    def test_silencio_reciente_espera_y_anota_desde_cuando(self):
        hecho, rec, guardados = self._pasada({"huella_construida": "aaa", "ok": True}, "sin-respuesta")
        self.assertFalse(hecho)
        rec.assert_not_called()
        self.assertIsInstance(guardados[-1]["silencio_desde"], float)

    def test_silencio_largo_compila_igual(self):
        viejo = R.time.time() - R.ESPERA_MAX_SIN_RESPUESTA_S - 60
        hecho, rec, _ = self._pasada({"huella_construida": "aaa", "ok": True, "silencio_desde": viejo},
                                     "sin-respuesta")
        self.assertTrue(hecho)
        rec.assert_called_once()

    def test_uso_medido_sigue_bloqueando_aunque_haga_horas(self):
        viejo = R.time.time() - 10 * 3600
        hecho, rec, _ = self._pasada({"huella_construida": "aaa", "ok": True, "silencio_desde": viejo}, "uso")
        self.assertFalse(hecho)
        rec.assert_not_called()

    def test_silencio_tolerable_es_pura(self):
        self.assertTrue(R.silencio_tolerable(None, 1000.0))
        self.assertTrue(R.silencio_tolerable(900.0, 1000.0, espera_s=200))
        self.assertFalse(R.silencio_tolerable(700.0, 1000.0, espera_s=200))
        self.assertTrue(R.silencio_tolerable(True, 1000.0))

    def test_backend_que_no_escucha_esta_libre(self):
        self.assertEqual(R.uso_de_astraura("http://127.0.0.1:9", timeout=1), "libre")




def test_uso_tolerable_tiene_techo():
    import reconstruir_mando as R
    assert R.uso_tolerable(None, 1000.0) is True
    assert R.uso_tolerable(1000.0, 1000.0 + 7199, espera_s=7200) is True
    assert R.uso_tolerable(1000.0, 1000.0 + 7200, espera_s=7200) is False


class LiberarPuerto(unittest.TestCase):
    """(2026-09-28) Un `next start` huérfano en el 9002 dejaba las rutas nuevas en 404."""

    def test_sin_nadie_escuchando_no_mata_nada(self):
        with mock.patch.object(R, "pids_escuchando", return_value=[]), mock.patch("os.kill") as matar:
            self.assertEqual(R.liberar_puerto(9002, espera_s=0), [])
            matar.assert_not_called()

    def test_un_huerfano_y_su_npm_reciben_sigterm(self):
        respuestas = iter([[4242], [], []])
        ps = mock.Mock(stdout="4241\n")
        with mock.patch.object(R, "pids_escuchando", side_effect=lambda *_a, **_k: next(respuestas, [])), \
             mock.patch.object(R.subprocess, "run", return_value=ps), \
             mock.patch("os.kill") as matar:
            self.assertEqual(R.liberar_puerto(9002, espera_s=0), [4242])
            matados = sorted(c.args[0] for c in matar.call_args_list)
            self.assertEqual(matados, [4241, 4242])


if __name__ == "__main__":
    unittest.main()


class FrenosDeMaquina(unittest.TestCase):
    """(2026-10-03) Nunca next build con el enjambre vivo, con la mezcla de Next 15/16 ni con el swap lleno."""

    def test_orquestador_vivo_frena(self):
        lineas = ["/opt/homebrew/bin/python3 -u /Users/alex/.local/bin/starseed-enjambre.py "
                  "starseed_memory_root/olas/cola-412.json 3"]
        self.assertIn("1 orquestador", R.motivo_enjambre(lineas))

    def test_orquestador_del_framework_de_python_frena(self):
        lineas = ["/opt/homebrew/Cellar/python@3.14/3.14.7/Frameworks/Python.framework/Versions/3.14/"
                  "Resources/Python.app/Contents/MacOS/Python /Users/alex/.local/bin/starseed-enjambre.py cola.json"]
        self.assertIsNotNone(R.motivo_enjambre(lineas))

    def test_agentes_escribiendo_frenan(self):
        lineas = ["/Users/alex/.opencode/bin/opencode run --model xkiro/qwen3-coder-plus hola",
                  "node /opt/homebrew/bin/opencode run algo"]
        self.assertIn("2 agentes escribiendo", R.motivo_enjambre(lineas))

    def test_un_prompt_que_nombra_el_script_no_es_un_orquestador(self):
        lineas = ["/usr/bin/less mira starseed-enjambre.py antes de tocar nada",
                  "vim scripts/enjambre/starseed-enjambre.py"]
        self.assertIsNone(R.motivo_enjambre(lineas))

    def test_maquina_libre_no_frena(self):
        self.assertIsNone(R.motivo_enjambre(["/usr/sbin/cfprefsd agent", "", None]))

    def test_swap_en_megas(self):
        texto = "total = 3072.00M  used = 1832.69M  free = 1239.31M  (encrypted)"
        self.assertAlmostEqual(R.swap_usado_gb(texto), 1832.69 / 1024, places=3)

    def test_swap_en_gigas_y_basura(self):
        self.assertAlmostEqual(R.swap_usado_gb("used = 5.25G"), 5.25)
        self.assertIsNone(R.swap_usado_gb("sin datos"))

    def test_mezcla_de_next_frena_y_dice_el_arreglo(self):
        motivo = R.motivo_dependencias("16.3.8", "15.5.21")
        self.assertIn("npm ci --include=dev", motivo)

    def test_mismo_next_mayor_no_frena(self):
        self.assertIsNone(R.motivo_dependencias("15.5.21", "15.5.21"))
        self.assertIsNone(R.motivo_dependencias(None, "15.5.21"))

    def test_una_pasada_con_enjambre_vivo_no_compila(self):
        with mock.patch.object(R, "_entradas", return_value=[("src/a.ts", 1, 1)]), \
             mock.patch.object(R, "_leer_estado", return_value={}), \
             mock.patch.object(R, "cuantas_mas_nuevas", return_value=3), \
             mock.patch.object(R, "mtime_del_build", return_value=None), \
             mock.patch.object(R, "freno_de_maquina", return_value="el enjambre está vivo"), \
             mock.patch.object(R, "genesis_caido", return_value=False), \
             mock.patch.object(R, "traer_hecho_del_a1", return_value=False) as previo, \
             mock.patch.object(R, "urgencia_a1", return_value=None), \
             mock.patch.object(R, "compilar_en_el_a1") as a1, \
             mock.patch.object(R, "_guardar") as guardar, \
             mock.patch.object(R, "reconstruir") as reconstruir:
            self.assertFalse(R.una_pasada(forzar=True))
        reconstruir.assert_not_called()
        a1.assert_not_called()
        previo.assert_called_once_with("el enjambre está vivo")  # (SUP0111A) mira si hay algo hecho que traer
        self.assertEqual(guardar.call_args[0][0]["estado"], "esperando-maquina")


class SiLaMacNoPuedeCompilaElA1(unittest.TestCase):
    """GEN1030B: sin BUILD_ID Genesis está caído (nunca «al día»); si la Mac no puede, compila el A1."""
    SWAP = "hay 7.0 GB de swap en uso (tope 4.0): la build lo llevaría al disco"
    H = R.huella_de([("src/a.ts", 1, 1)])

    def _pasada(self, caido, freno, estado=None, previo=False, urgente=None, anterior=False, repone=True):
        guardados, log = [], []
        self.addCleanup(mock.patch.stopall)  # primero: si un doble no existe, los ya puestos no se quedan
        self.previo = mock.patch.object(R, "traer_hecho_del_a1", return_value=previo).start()  # (SUP0111A) sin red
        mock.patch.object(R, "urgencia_a1", return_value=urgente).start()  # (SUP0211B) la elige cada prueba
        mock.patch.object(R, "anterior_entero", return_value=anterior).start()  # (SUP0111D) nunca el .next-anterior real
        self.reponer = mock.patch.object(R, "reponer_anterior_y_reiniciar", return_value=repone).start()  # ni launchctl
        with mock.patch.object(R, "_entradas", return_value=[("src/a.ts", 1, 1)]), \
                mock.patch.object(R, "_porcelain_src", return_value=[]), \
                mock.patch.object(R, "_leer_estado", return_value=dict(estado or {})), \
                mock.patch.object(R, "genesis_caido", return_value=caido), \
                mock.patch.object(R, "build_terminado", return_value=False), \
                mock.patch.object(R, "cuantas_mas_nuevas", return_value=181), \
                mock.patch.object(R, "mtime_del_build", return_value=0), \
                mock.patch.object(R, "freno_de_maquina", return_value=freno), \
                mock.patch.object(R, "conversando", return_value=True), \
                mock.patch.object(R, "uso_de_astraura", return_value="uso") as uso, \
                mock.patch.object(R, "publicacion_va_a_compilar", return_value=False), \
                mock.patch.object(R, "espacio_libre_gb", return_value=50.0), \
                mock.patch.object(R, "compilar_en_el_a1", return_value=True) as a1, \
                mock.patch.object(R, "reconstruir", return_value={"estado": "al-dia"}) as rec, \
                mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                mock.patch("builtins.print", side_effect=lambda *a, **k: log.append(" ".join(map(str, a)))):
            self.hecho = R.una_pasada()
        return a1, rec, uso, guardados, "\n".join(log)

    def test_con_enjambre_vivo_trae_lo_ya_hecho_del_a1_sin_compilar(self):  # SUP0111A
        a1, rec, _, guardados, log = self._pasada(False, "el enjambre está vivo (1 orquestador)", previo=True)
        self.assertTrue(self.hecho)
        a1.assert_not_called()
        rec.assert_not_called()
        self.assertNotIn("espero", log)
        self.assertFalse(any(g.get("estado") == "esperando-maquina" for g in guardados))

    def test_sin_build_y_swap_alto_compila_el_a1(self):
        a1, rec, _, _, log = self._pasada(True, self.SWAP)
        self.assertEqual(a1.call_args[0], (self.H, "caido-sin-build"))
        rec.assert_not_called()
        self.assertIn(R.CAIDO, log)
        self.assertNotIn("al día", log)

    def test_caido_con_anterior_entero_lo_repone_antes_de_compilar(self):  # SUP0111D
        a1, rec, _, _, log = self._pasada(True, self.SWAP, anterior=True)
        self.assertTrue(self.hecho)
        self.reponer.assert_called_once_with()
        self.assertEqual((a1.call_count, rec.call_count), (0, 0))
        self.assertIn("lo repongo", log)

    def test_sin_caida_o_sin_anterior_no_se_repone_y_si_no_se_pudo_sigue_el_camino_de_siempre(self):  # SUP0111D
        for caido, anterior, repone, intentos in ((True, False, True, 0), (False, True, True, 0), (True, True, False, 1)):
            a1, _, _, _, _ = self._pasada(caido, self.SWAP, anterior=anterior, repone=repone)
            self.assertEqual((self.reponer.call_count, a1.call_count), (intentos, 1))  # y la build sigue su camino

    def test_con_build_fuentes_nuevas_y_swap_alto_compila_el_a1(self):
        a1, rec, _, _, log = self._pasada(False, self.SWAP)
        self.assertEqual(a1.call_args[0], (self.H, "esperando-maquina"))
        rec.assert_not_called()
        self.assertIn("181 archivo(s)", log)

    def test_con_build_y_enjambre_vivo_espera_como_siempre(self):
        a1, rec, _, guardados, _ = self._pasada(False, "el enjambre está vivo (1 orquestador): nunca next build")
        a1.assert_not_called()
        rec.assert_not_called()
        self.assertEqual(guardados[-1]["estado"], "esperando-maquina")
        self.assertEqual(R.camino_de_build("node_modules trae next 16 y package-lock 15", {}, 9)[0], "espera")

    def test_con_la_pantalla_vieja_el_enjambre_vivo_no_frena_al_a1(self):  # SUP0211B
        vieja = "la pantalla lleva 22.8 h vieja"
        a1, rec, _, _, log = self._pasada(False, "el enjambre está vivo (1 orquestador): nunca next build",
                                          urgente=vieja)
        self.assertEqual(a1.call_args[0], (self.H, "esperando-maquina"))
        self.assertEqual(a1.call_args.kwargs, {"urgente": vieja})
        rec.assert_not_called()
        self.assertIn("COMPILO EN EL A1", log)
        # Genesis caído con el enjambre vivo: también el A1, no «espero» para siempre.
        a1, rec, _, _, _ = self._pasada(True, "el enjambre está vivo (1 orquestador)", urgente="Genesis está caído")
        self.assertEqual(a1.call_args[0], (self.H, "caido-sin-build"))
        rec.assert_not_called()

    def test_la_urgencia_no_salta_la_mezcla_de_dependencias_ni_otra_build_del_a1(self):  # SUP0211B
        mezcla = "node_modules trae next 16.3.8 y package-lock pide 15.5.21: no compilo con esa mezcla"
        vivo = "el enjambre está vivo (1 orquestador)"
        self.assertEqual(R.camino_de_build(mezcla, {}, 9, urgente="x")[0], "espera")
        self.assertEqual(R.camino_de_build(vivo, {}, 9)[0], "espera")
        self.assertEqual(R.camino_de_build(vivo, {}, 9, urgente="x")[0], "a1")
        self.assertEqual(R.camino_de_build(vivo, {"a1_desde": 940.0}, 1000, urgente="x")[0], "espera")
        fallo = {"a1_ok": False, "a1_t": 900, "a1_huella": "h", "a1_error": "A1: sin turno"}
        self.assertEqual(R.camino_de_build(vivo, fallo, 1000, "h", urgente="x")[0], "espera")
        a1, _, _, _, _ = self._pasada(False, mezcla, urgente="la pantalla lleva 30 h vieja")
        a1.assert_not_called()

    def test_con_una_build_del_a1_en_marcha_no_se_trae_a_la_vez(self):  # SUP0211B
        a1, rec, _, _, log = self._pasada(False, "el enjambre está vivo (1 orquestador)",
                                          {"a1_desde": R.time.time() - 60}, previo=True, urgente="vieja")
        self.previo.assert_not_called()
        self.assertEqual((a1.call_count, rec.call_count), (0, 0))
        self.assertIn("A1 ya está compilando", log)

    def test_sin_build_es_caido_nunca_al_dia_y_no_espera_a_astraura(self):
        al_dia = {"huella_construida": self.H, "ok": True}
        self.assertEqual(R.decidir(self.H, al_dia, 1000), (False, "la pantalla está al día"))
        self.assertEqual(R.decidir_caido(self.H, al_dia, 1000), (True, R.CAIDO))
        hazlo, motivo = R.decidir_caido(self.H, {"ok": False, "huella_intentada": self.H, "t": 990}, 1000)
        self.assertFalse(hazlo, "un build rojo con las mismas fuentes no se repite en bucle")
        self.assertIn(R.CAIDO, motivo)
        a1, rec, uso, _, log = self._pasada(True, None, al_dia)
        self.assertEqual((rec.call_count, uso.call_count, a1.call_count), (1, 0, 0))
        self.assertIn(R.CAIDO, log)
        self.assertNotIn("al día", log)
        _, _, _, guardados, log = self._pasada(True, "el enjambre está vivo (1 orquestador)", al_dia)
        self.assertEqual(guardados[-1]["estado"], "caido-sin-build")
        self.assertIn("espero: " + R.CAIDO, log)

    def test_la_build_de_la_mac_muerta_por_memoria_va_al_a1(self):
        self.assertTrue(R.fallo_por_memoria(134, "") and R.fallo_por_memoria(137, ""))
        self.assertTrue(R.fallo_por_memoria(1, "FATAL ERROR: Reached heap limit - JavaScript heap out of memory"))
        self.assertFalse(R.fallo_por_memoria(1, "Type error: 'zoom' no existe en 'room'"))
        guardados = []
        with mock.patch.object(R, "_leer_estado", return_value={}), \
                mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                mock.patch.object(R, "preparar_dist_de_build"), \
                mock.patch.object(R, "reiniciar_mando") as reinicio, \
                mock.patch.object(R, "compilar_vigilando_disco", return_value=(134, "heap out of memory", False)) as c:
            R.reconstruir("h")
        self.assertEqual(c.call_args.kwargs["env"]["STARSEED_BUILD_LIGERO"], "1")
        reinicio.assert_not_called()
        estado = dict(guardados[-1], t=10 ** 9)
        self.assertTrue(estado["por_memoria"])
        self.assertTrue(R.decidir("h", estado, 10 ** 9 + 60, mas_nuevas=3)[0], "no espera la hora de fallo")
        self.assertEqual(R.camino_de_build(None, estado, 10 ** 9 + 60, "h")[0], "a1")
        self.assertEqual(R.camino_de_build(None, estado, 10 ** 9 + 60, "otras")[0], "mac")

    def test_con_el_a1_en_curso_no_se_lanza_otra(self):
        self.assertEqual(R.camino_de_build(self.SWAP, {"a1_desde": 940}, 1000)[0], "espera")
        self.assertIn("A1 ya está compilando", R.camino_de_build(None, {"a1_desde": 940.0}, 1000)[1])
        self.assertEqual(R.camino_de_build(self.SWAP, {"a1_desde": 1000 - R.A1_TOPE_S - 1}, 1000)[0], "a1")
        fallo = {"a1_ok": False, "a1_t": 900, "a1_huella": "h", "a1_error": "A1: el nodo del A1 no late"}
        self.assertEqual(R.camino_de_build(self.SWAP, fallo, 1000, "h")[0], "espera")
        self.assertEqual(R.camino_de_build(self.SWAP, fallo, 1000, "otras")[0], "a1")
        self.assertEqual(R.camino_de_build(self.SWAP, fallo, 900 + R.ESPERA_TRAS_FALLO_A1_S, "h")[0], "a1")
        a1, rec, _, _, _ = self._pasada(False, self.SWAP, {"a1_desde": R.time.time() - 60})
        self.assertEqual((a1.call_count, rec.call_count), (0, 0))

    def test_compila_con_compilar_en_a1_ligero_y_anota_el_curso(self):
        import compilar_en_a1 as CA
        original, ordenes = CA.orden_compilar, []
        for resultado, de_espera in (((True, "compiló en el A1"), "esperando-maquina"),
                                     ((False, "A1: el nodo del A1 no late"), "caido-sin-build")):
            guardados = []
            with mock.patch.object(R, "_leer_estado", return_value={}), \
                    mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                    mock.patch.object(R, "devolver_cache"), \
                    mock.patch.object(CA, "compilar", side_effect=lambda r=resultado: (
                        ordenes.append(CA.orden_compilar()), r)[1]):
                self.assertIs(R.compilar_en_el_a1("h", de_espera), resultado[0])
            self.assertEqual(guardados[0]["estado"], "compilando-a1")
            self.assertIsInstance(guardados[0]["a1_desde"], float)
            self.assertIsNone(guardados[-1]["a1_desde"])
            self.assertIs(guardados[-1]["a1_ok"], resultado[0])
            self.assertIs(CA.orden_compilar, original)
        self.assertEqual(guardados[-1]["estado"], "caido-sin-build")
        self.assertIn("STARSEED_BUILD_LIGERO=1 STARSEED_DIST=", ordenes[0])
        self.assertEqual(R.orden_ligera(ordenes[0]), ordenes[0])


class TraerLoHechoConLaMacFrenada(unittest.TestCase):
    """SUP0111A (01-11): el build bueno del A1 esperó horas mientras la Mac decía «el enjambre está vivo».
    Traerlo no compila aquí: con la Mac frenada se trae igual (salvo con la mezcla de dependencias)."""

    def test_toca_traer_previo(self):
        self.assertTrue(R.toca_traer_previo("el enjambre está vivo", {}, 1000))
        self.assertFalse(R.toca_traer_previo("node_modules trae next 16.3.8 y package-lock pide 15.5", {}, 1000))
        self.assertFalse(R.toca_traer_previo(None, {"previo_t": 900}, 1000, cada_s=600))
        self.assertTrue(R.toca_traer_previo(None, {"previo_t": 300}, 1000, cada_s=600))
        self.assertTrue(R.toca_traer_previo(None, {"previo_t": "ayer"}, 1000))

    def _traer(self, hecho, estado=None, freno="el enjambre está vivo (1 orquestador)"):
        import compilar_en_a1 as CA
        guardados, log = [], []
        with mock.patch.object(R, "_leer_estado", return_value=dict(estado or {})), \
                mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                mock.patch.object(R, "devolver_cache"), \
                mock.patch("builtins.print", side_effect=lambda *a, **k: log.append(" ".join(map(str, a)))), \
                mock.patch.object(CA, "traer_previo", return_value=hecho) as previo:
            puesto = R.traer_hecho_del_a1(freno, ahora=10 ** 9)
        return puesto, previo, guardados, "\n".join(log)

    def test_sin_nada_que_traer_sigue_esperando(self):
        puesto, previo, guardados, log = self._traer(None)
        self.assertFalse(puesto)
        previo.assert_called_once()
        self.assertEqual(guardados, [{"previo_t": 10 ** 9}])  # solo se apunta el intento
        self.assertEqual(log, "")

    def test_lo_trae_y_lo_pone(self):
        puesto, _, guardados, log = self._traer((True, "compiló en el A1 (ya compilado en el A1, build x)"))
        self.assertTrue(puesto)
        self.assertIs(guardados[-1]["a1_ok"], True)
        self.assertNotIn("huella_construida", guardados[-1])  # la huella la apuntó traer_y_cambiar
        self.assertIn("TRAIGO DEL A1", log)

    def test_traerlo_falla_y_queda_para_reanudar(self):
        puesto, _, guardados, log = self._traer((False, "traer del A1 (4 intentos; lo traído se queda para reanudar)"))
        self.assertFalse(puesto)
        self.assertIs(guardados[-1]["a1_ok"], False)
        self.assertIn("reanudar", guardados[-1]["a1_error"])

    def test_un_intento_cada_diez_minutos_y_nunca_con_dependencias_mezcladas(self):
        puesto, previo, guardados, _ = self._traer((True, "x"), estado={"previo_t": 10 ** 9 - 60})
        self.assertFalse(puesto)
        previo.assert_not_called()
        self.assertEqual(guardados, [])
        puesto, previo, _, _ = self._traer((True, "x"), freno="node_modules trae next 16.3.8 y package-lock pide 15.5")
        self.assertFalse(puesto)
        previo.assert_not_called()


class ReponerElAnteriorSiSeCaeElServido(unittest.TestCase):
    """SUP0111D (31-10): un `next build` ajeno borró el `.next` servido y Genesis estuvo caído hasta que alguien
    repuso `.next-anterior` a mano. Ahora se repone solo, con Genesis parado y el roto a cuarentena."""
    ANTERIOR = {"BUILD_ID": "anterior", "build-manifest.json": "{}"}

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)
        self.cuarentena = os.path.join(self.raiz, "cuarentena")  # nunca la del HOME real

    def _dist(self, dist, archivos):
        os.makedirs(os.path.join(self.raiz, dist), exist_ok=True)
        for nombre, texto in archivos.items():
            with open(os.path.join(self.raiz, dist, nombre), "w", encoding="utf-8") as f:
                f.write(texto)

    def test_la_decision_solo_repone_caido_sin_build_entero_y_con_anterior(self):
        for c, b, a in [(c, b, a) for c in (0, 1) for b in (0, 1) for a in (0, 1)]:
            self.assertIs(R.reponer_anterior_toca(c, b, a), bool(c and not b and a), (c, b, a))

    def test_reponer_anterior_toca_no_hace_nada_si_no_caido(self):
        self.assertFalse(R.reponer_anterior_toca(False, False, True))
        self.assertFalse(R.reponer_anterior_toca(False, True, True))
        self.assertFalse(R.reponer_anterior_toca(False, False, False))

    def test_reponer_anterior_toca_no_hace_nada_si_build_entero(self):
        self.assertFalse(R.reponer_anterior_toca(True, True, True))
        self.assertFalse(R.reponer_anterior_toca(True, True, False))

    def test_reponer_anterior_toca_no_hace_nada_si_anterior_incompleto(self):
        self.assertFalse(R.reponer_anterior_toca(True, False, False))

    def test_reponer_anterior_toca_si_caido_y_anterior_entero(self):
        self.assertTrue(R.reponer_anterior_toca(True, False, True))

    def test_el_anterior_esta_entero_con_build_id_y_manifiesto(self):
        self.assertFalse(R.anterior_entero(self.raiz))
        self._dist(R.ANTERIOR, {"BUILD_ID": "x"})
        self.assertFalse(R.anterior_entero(self.raiz))
        self._dist(R.ANTERIOR, self.ANTERIOR)
        self.assertTrue(R.anterior_entero(self.raiz))

    def test_repone_el_anterior_y_mueve_el_roto_a_cuarentena_sin_borrarlo(self):
        self._dist(R.DIST_SERVIDO, {"roto.txt": "restos"})
        self._dist(R.ANTERIOR, self.ANTERIOR)
        ahora = R.time.mktime((2026, 11, 2, 18, 30, 0, 0, 0, -1))
        with mock.patch.object(R, "_puente") as canal:  # el aviso va al canal común
            self.assertTrue(R.reponer_anterior(self.raiz, self.cuarentena, ahora))
        self.assertEqual(R.id_del_build(self.raiz), "anterior")
        self.assertFalse(os.path.exists(os.path.join(self.raiz, R.ANTERIOR)))
        self.assertTrue(os.path.isfile(os.path.join(self.cuarentena, "20261102-1830-next-roto", "roto.txt")))
        decir = canal.return_value.decir
        self.assertIn("20261102-1830-next-roto", decir.call_args[0][0])
        self.assertEqual(decir.call_args[0][1:], ("reconstruir", "aviso"))

    def test_el_canal_se_carga_por_ruta_y_tiene_decir(self):  # por nombre, bajo pytest, `puente` es la carpeta
        self.assertTrue(callable(R._puente().decir))

    def test_sin_ningun_next_repone_y_un_fallo_al_avisar_no_la_tumba(self):
        self._dist(R.ANTERIOR, self.ANTERIOR)
        with mock.patch.object(R, "_puente", side_effect=OSError("canal")):
            self.assertTrue(R.reponer_anterior(self.raiz, self.cuarentena))
        self.assertEqual((R.id_del_build(self.raiz), os.path.exists(self.cuarentena)), ("anterior", False))

    def test_si_no_puede_mover_nada_no_toca_ni_avisa(self):
        self._dist(R.DIST_SERVIDO, {"roto.txt": "restos"})
        self._dist(R.ANTERIOR, self.ANTERIOR)
        with mock.patch.object(R, "_puente") as canal, mock.patch.object(R.os, "rename", side_effect=OSError("disco")):
            self.assertFalse(R.reponer_anterior(self.raiz, self.cuarentena))
        self.assertTrue(os.path.isfile(os.path.join(self.raiz, R.DIST_SERVIDO, "roto.txt")) and R.anterior_entero(self.raiz))
        canal.assert_not_called()

    def _reinicio(self, llamar=None, caido=True, build=False, anterior=True, cerrojo=True, cambio=True):
        """Todo lo real con doble (launchctl, cerrojo, disco, sueño): devuelve (resultado, eventos, estados guardados)."""
        ev, guardados = [], []
        anota = lambda nombre, valor=None: (lambda *a, **k: (ev.append(nombre), valor)[1])  # noqa: E731
        lanzar = lambda orden, *a, **k: (ev.append(orden[1]), mock.Mock(returncode=0, stdout=""))[1]  # noqa: E731
        dobles = dict(_tomar_cerrojo=anota("cerrojo", cerrojo), _soltar_cerrojo=anota("suelto"), liberar_puerto=anota("puerto"),
                      genesis_caido=lambda *a: caido, build_terminado=lambda *a: build, anterior_entero=lambda *a: anterior,
                      reponer_anterior=anota("repone", cambio), servicio_cargado=lambda *a: True, _html_del_mando=lambda *a: "",
                      id_del_build=lambda *a: "anterior", _leer_estado=lambda *a: {"huella_construida": "h"}, _guardar=guardados.append)
        with mock.patch.multiple(R, **dobles), mock.patch.object(R.subprocess, "run", side_effect=lanzar), \
                mock.patch.object(R.time, "sleep"):
            return (llamar or R.reponer_anterior_y_reiniciar)(), ev, guardados

    def test_repone_con_el_cerrojo_y_con_genesis_parado_y_luego_arrancado(self):
        hecho, ev, guardados = self._reinicio()
        self.assertTrue(hecho)
        self.assertEqual((ev[0], ev[-1]), ("cerrojo", "suelto"))
        self.assertLess(ev.index("bootout"), ev.index("repone"))
        self.assertLess(ev.index("repone"), ev.index("bootstrap"))
        self.assertIsNone(guardados[-1]["huella_construida"])  # el repuesto no es de estas fuentes: tiene que recompilarse
        self.assertNotEqual(guardados[-1]["estado"], "al-dia")

    def test_si_otro_lo_arreglo_mientras_esperaba_el_cerrojo_no_pisa_un_build_bueno(self):
        for arreglo in ({"caido": False}, {"build": True}, {"anterior": False}):
            self.assertEqual(self._reinicio(**arreglo)[:2], (False, ["cerrojo", "suelto"]), arreglo)

    def test_con_el_cerrojo_ocupado_no_se_mete_y_si_el_cambio_falla_no_dice_que_repuso(self):
        self.assertEqual(self._reinicio(cerrojo=False)[:2], (False, ["cerrojo"]))
        hecho, _, guardados = self._reinicio(cambio=False)
        self.assertEqual((hecho, guardados[-1]["huella_construida"]), (False, "h"))  # no marca como repuesto lo que no lo está

    def test_el_reinicio_de_siempre_sigue_cambiando_el_build_nuevo(self):
        with mock.patch.object(R, "intercambiar_build", return_value=True) as cambia:
            hecho, ev, _ = self._reinicio(llamar=R._reiniciar_mando_sin_cerrojo)
        cambia.assert_called_once_with()
        self.assertTrue(hecho)
        self.assertNotIn("repone", ev)


class ArtefactoCI(unittest.TestCase):
    """(2026-11-02, IND1029Abs) Pruebas del reconstructor con artefactos del CI."""

    def _raiz_con_build(self, build_id="BUILD123"):
        import tempfile, os
        raiz = tempfile.mkdtemp()
        dist = os.path.join(raiz, R.DIST_BUILD)
        os.makedirs(dist, exist_ok=True)
        with open(os.path.join(dist, "BUILD_ID"), "w", encoding="utf-8") as f:
            f.write(build_id)
        return raiz

    def test_sin_runs_devuelve_none(self):
        import tempfile
        raiz = self._raiz_con_build()
        with mock.patch.object(R.subprocess, "run", return_value=mock.Mock(returncode=0, stdout="[]", stderr="")):
            self.assertIsNone(R.artefacto_ci_disponible("huella-xyz", raiz=raiz))

    def test_con_artefacto_descarga_y_devuelve_sha_y_build(self):
        import json, os, shutil
        raiz = self._raiz_con_build("BUILD123")
        sha = "abc123def4567890"
        runs = [{"headSha": sha, "status": "success", "artifacts": [{"name": f"genesis-next-{sha}"}]}]
        list_mock = mock.Mock(returncode=0, stdout=json.dumps(runs), stderr="")
        # el código actual hace rc, salida = subprocess.run, así que devolvemos tupla
        download_ret = (0, "")
        with mock.patch.object(R.subprocess, "run", side_effect=[list_mock, download_ret]):
            sha_ret, build = R.artefacto_ci_disponible("huella-t", raiz=raiz)
        self.assertEqual(sha_ret, sha)
        self.assertEqual(build, "BUILD123")

    def test_sin_build_id_devuelve_none(self):
        import tempfile, os, json
        raiz = tempfile.mkdtemp()
        os.makedirs(os.path.join(raiz, R.DIST_BUILD), exist_ok=True)
        sha = "deadbeef"
        runs = [{"headSha": sha, "status": "success", "artifacts": [{"name": f"genesis-next-{sha}"}]}]
        with mock.patch.object(R.subprocess, "run", side_effect=[
            mock.Mock(returncode=0, stdout=json.dumps(runs), stderr=""),
            (0, "")
        ]):
            self.assertIsNone(R.artefacto_ci_disponible("h", raiz=raiz))

    def test_error_en_listado_devuelve_none(self):
        raiz = self._raiz_con_build()
        with mock.patch.object(R.subprocess, "run", return_value=mock.Mock(returncode=1, stdout="", stderr="boom")):
            self.assertIsNone(R.artefacto_ci_disponible("h", raiz=raiz))



class ServicioSeRelee(unittest.TestCase):
    """REC1113A: el servicio no se queda con el código viejo en memoria tras un arreglo en main."""

    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        for n in R.CODIGO_PROPIO:
            with open(os.path.join(self.d, n), "w", encoding="utf-8") as f:
                f.write("x")

    def test_sin_cambios_no_se_relee(self):
        h = R.huella_codigo(self.d)
        self.assertFalse(R.codigo_cambiado(h, R.huella_codigo(self.d)))

    def test_cambia_una_pieza_que_importa_y_se_relee(self):
        h = R.huella_codigo(self.d)
        with open(os.path.join(self.d, "compilar_en_a1.py"), "w", encoding="utf-8") as f:
            f.write("montón a la medida")
        self.assertTrue(R.codigo_cambiado(h, R.huella_codigo(self.d)))

    def test_sin_el_propio_script_no_se_relee(self):
        h = R.huella_codigo(self.d)
        os.remove(os.path.join(self.d, "reconstruir_mando.py"))  # checkout a medias
        self.assertFalse(R.codigo_cambiado(h, R.huella_codigo(self.d)))
        self.assertFalse(R.codigo_cambiado((), R.huella_codigo(self.d)))

    def test_el_bucle_se_relee_entre_pasadas_y_no_a_mitad(self):
        orden = []
        huellas = iter([(("reconstruir_mando.py", 1, 1),), (("reconstruir_mando.py", 2, 1),)])
        with mock.patch.object(R.sys, "argv", ["reconstruir_mando.py"]), \
                mock.patch.object(R, "una_pasada", side_effect=lambda: orden.append("pasada")), \
                mock.patch.object(R.time, "sleep", side_effect=lambda s: orden.append("espera")), \
                mock.patch.object(R, "huella_codigo", side_effect=lambda: next(huellas)), \
                mock.patch.object(R.os, "execv", side_effect=SystemExit("execv")) as execv:
            with self.assertRaises(SystemExit):
                R.main()
        self.assertEqual(orden, ["pasada", "espera"])
        self.assertTrue(execv.call_args[0][1][1].endswith("reconstruir_mando.py"))
