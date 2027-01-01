import importlib.util
import json
import os
import tempfile
import time
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


gob = _cargar("gobernador_recursos", os.path.join(AQUI, "gobernador-recursos.py"))


class Decidir(unittest.TestCase):
    """Alex (2026-09-20, 22:40): el máximo posible; el uso interactivo no frena."""

    def test_interactivo_ya_no_baja_el_tope(self):
        d = gob.decidir(idle_s=12, ram_libre_mb=4000, swap_mb=0, maximo=3)
        self.assertEqual(d["trabajadores"], 3)
        self.assertTrue(d["interactivo"])
        self.assertEqual(d["bitnet"], "despertar")

    def test_motivo_interactivo_nombra_a_maggasukha(self):
        # El motivo lo lee una persona en Genesis: su nombre es Maggasukha (25-11).
        d = gob.decidir(idle_s=12, ram_libre_mb=4000, swap_mb=0, maximo=3)
        self.assertIn("Maggasukha al teclado", d["motivo"])
        self.assertNotIn("Alex", d["motivo"])

    def test_interactivo_sin_ram_no_despierta_bitnet(self):
        d = gob.decidir(idle_s=12, ram_libre_mb=200, swap_mb=12800, maximo=3)
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d["bitnet"], "dejar")

    def test_maquina_libre_da_el_maximo(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=3000, swap_mb=1000, maximo=3)
        self.assertEqual(d["trabajadores"], 3)
        self.assertFalse(d["interactivo"])

    def test_el_swap_grande_ya_no_frena(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=1000, swap_mb=14000, maximo=3)
        self.assertEqual(d["trabajadores"], 3)

    def test_ram_al_limite_quita_uno_y_nunca_baja_de_dos(self):
        self.assertEqual(gob.decidir(1800, 90, 100, 4)["trabajadores"], 3)
        self.assertEqual(gob.decidir(1800, 90, 100, 3)["trabajadores"], 2)
        self.assertEqual(gob.decidir(1800, 90, 100, 2)["trabajadores"], 2)
        self.assertIn("límite", gob.decidir(1800, 90, 100, 3)["motivo"])

    def test_sin_medidas_no_frena(self):
        d = gob.decidir(idle_s=None, ram_libre_mb=None, swap_mb=None, maximo=2)
        self.assertEqual(d["trabajadores"], 2)
        self.assertFalse(d["interactivo"])

    def test_maximo_nunca_baja_de_uno(self):
        self.assertEqual(gob.decidir(None, None, None, 0)["trabajadores"], 1)


class ColapsoSwapYDisco(unittest.TestCase):
    """Incidente 2026-10-10: la Mac quedó con RAM real de 75 MB, swap al 96 %
    y 1,1 GB de disco mientras el gobernador contaba la inactiva como libre."""

    def test_caso_medido_swap_llena_sin_ram_pura(self):
        # Incidente del 10-10 medido en la Mac: 3219 s de inactividad, 754 MB de RAM
        # «libre» (la inactiva contada), 75 MB de RAM pura, 9235 de 9728 MB de swap
        # y 1126 MB de disco: el gobernador decía «máximo» y la Mac se quedó sin sitio.
        d = gob.decidir(idle_s=3219, ram_libre_mb=754, swap_mb=9235, maximo=3,
                        ram_pura_mb=75, swap_total_mb=9728, disco_libre_mb=1126)
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("swap", d["motivo"])
        self.assertNotIn("disco", d["motivo"])

    def test_ram_pura_suficiente_con_swap_alta_da_maximo(self):
        d = gob.decidir(3219, 754, 9235, 3, ram_pura_mb=900, swap_total_mb=9728)
        self.assertEqual(d["trabajadores"], 3)

    def test_disco_bajo_quita_uno(self):
        d = gob.decidir(1800, 4000, 0, 3, disco_libre_mb=1500)
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("disco", d["motivo"])

    def test_disco_holgado_y_swap_baja_da_maximo(self):
        d = gob.decidir(1800, 4000, 3800, 3, ram_pura_mb=3000,
                        swap_total_mb=9728, disco_libre_mb=20000)
        self.assertEqual(d["trabajadores"], 3)

    def test_colapso_con_maximo_uno_nunca_baja_de_uno(self):
        d = gob.decidir(1800, 4000, 9500, 1, ram_pura_mb=75,
                        swap_total_mb=9728, disco_libre_mb=5000)
        self.assertEqual(d["trabajadores"], 1)

    def test_kwargs_omitidos_comportamiento_antiguo(self):
        d = gob.decidir(1800, 4000, 9500, 3)
        self.assertEqual(d["trabajadores"], 3)

    def test_disco_justo_en_el_limite_cuenta(self):
        self.assertEqual(gob.decidir(1800, 4000, 0, 3, disco_libre_mb=2047)["trabajadores"], 2)
        self.assertEqual(gob.decidir(1800, 4000, 0, 3, disco_libre_mb=2048)["trabajadores"], 3)

    def test_swap_sin_total_no_hay_colapso_por_swap(self):
        d = gob.decidir(1800, 4000, 9500, 3, ram_pura_mb=75, swap_total_mb=None)
        self.assertEqual(d["trabajadores"], 3)

    def test_caso_medido_1012_swap_que_crece_y_presion_en_aviso(self):
        # 16:53 del 12-10: 9103 de 10240 MB de swap (89 %: macOS había añadido otro archivo),
        # 91 MB de RAM pura, presión 2 y Genesis tardando 5-25 s. Antes: «máximo (máquina libre)».
        d = gob.decidir(1783, 813, 9103, 3, ram_pura_mb=91, swap_total_mb=10240,
                        disco_libre_mb=5689, presion=2)
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("presión", d["motivo"])

    def test_presion_en_aviso_con_ram_pura_no_frena(self):
        d = gob.decidir(1800, 3000, 2000, 3, ram_pura_mb=900, swap_total_mb=4096, presion=2)
        self.assertEqual(d["trabajadores"], 3)

    def test_presion_critica_frena_siempre_y_normal_nunca(self):
        self.assertEqual(gob.decidir(1800, 3000, 0, 3, ram_pura_mb=2000, presion=4)["trabajadores"], 2)
        self.assertEqual(gob.decidir(1800, 3000, 9000, 3, ram_pura_mb=50, swap_total_mb=20000,
                                     presion=1)["trabajadores"], 3)

    def test_prioridad_de_causas_ram_primero(self):
        d = gob.decidir(1800, 90, 9500, 3, ram_pura_mb=75,
                        swap_total_mb=9728, disco_libre_mb=100)
        self.assertIn("RAM libre", d["motivo"])


class MaximoPorHardware(unittest.TestCase):
    def test_escalones_medidos_por_ram(self):
        self.assertEqual(gob.maximo_por_hardware(8192, 8), 2)     # Mac M1 8 GB (MAC0101A: con 3 se reiniciaba)
        self.assertEqual(gob.maximo_por_hardware(16384, 8), 5)
        self.assertEqual(gob.maximo_por_hardware(24576, 4), 3)    # Oracle Free Tier: 4 núcleos frenan
        self.assertEqual(gob.maximo_por_hardware(32768, 16), 8)
        self.assertEqual(gob.maximo_por_hardware(65536, 32), 12)

    def test_los_nucleos_frenan(self):
        self.assertEqual(gob.maximo_por_hardware(8032, 2), 1)     # contenedor de nube 2 vCPU

    def test_sin_medida_vale_dos(self):
        self.assertEqual(gob.maximo_por_hardware(None, 8), 2)


class MacSinAhogo0101(unittest.TestCase):
    """MAC0101A (01-01-2027): la Mac de 8 GB se reinició sola tres veces por falta de memoria."""

    PS_PUBLICANDO = "\n".join([
        "/opt/homebrew/bin/python3 scripts/puente/autopublicar.py",
        "/Users/alex/.starseed/venvs/pytest-315/bin/python3 -m unittest discover -s scripts/puente -p test_*.py",
    ])

    def test_reconoce_las_pruebas_del_puente(self):
        self.assertTrue(gob.pruebas_de_publicacion(self.PS_PUBLICANDO))

    def test_reconoce_el_arbol_de_pruebas(self):
        self.assertTrue(gob.pruebas_de_publicacion(
            "node /Users/alex/.starseed/produccion/arbol-pruebas/node_modules/.bin/vitest run"))

    def test_sin_pruebas_no_hay_publicacion(self):
        self.assertFalse(gob.pruebas_de_publicacion("/opt/homebrew/bin/python3 scripts/puente/autopublicar.py --bucle\n"))
        self.assertFalse(gob.pruebas_de_publicacion(""))

    def test_no_se_cuenta_a_si_mismo(self):
        self.assertFalse(gob.pruebas_de_publicacion(
            "python3 gobernador-recursos.py unittest discover -s scripts/puente"))

    def test_publicando_retiene_arranques_con_caducidad(self):
        d = gob.retener_por_publicacion({"trabajadores": 2, "motivo": "máximo"}, True, 1000.0)
        self.assertTrue(d["retener_arranques"])
        self.assertEqual(d["retener_hasta"], 1240.0)
        self.assertIn("publicación", d["motivo"])

    def test_sin_publicar_no_cambia_nada(self):
        base = {"trabajadores": 2, "motivo": "máximo", "retener_arranques": False, "retener_hasta": 0}
        self.assertEqual(gob.retener_por_publicacion(base, False, 1000.0), base)

    def test_un_espacio_dedicado_que_ya_retiene_se_respeta(self):
        base = {"trabajadores": 1, "motivo": "espacio dedicado a «render»", "retener_arranques": True,
                "retener_hasta": 5000.0}
        self.assertEqual(gob.retener_por_publicacion(base, True, 1000.0), base)

    def test_bitnet_a_demanda_solo_si_se_pide(self):
        self.assertFalse(gob.bitnet_a_demanda(entorno={}))
        self.assertTrue(gob.bitnet_a_demanda(entorno={"STARSEED_BITNET_A_DEMANDA": "1"}))

    def test_a_demanda_no_despierta_bitnet_al_teclado(self):
        d = gob.decidir(idle_s=12, ram_libre_mb=4000, swap_mb=0, maximo=2, bitnet_a_demanda=True)
        self.assertEqual(d["bitnet"], "dejar")
        self.assertEqual(d["trabajadores"], 2)

    def test_recien_encendida_no_despierta_bitnet(self):
        d = gob.decidir(idle_s=12, ram_libre_mb=4000, swap_mb=0, maximo=2, recien_encendida=True)
        self.assertEqual(d["bitnet"], "dejar")
        d = gob.decidir(idle_s=12, ram_libre_mb=4000, swap_mb=0, maximo=2, recien_encendida=False)
        self.assertEqual(d["bitnet"], "despertar")


class Estado(unittest.TestCase):
    def test_escribe_json_atomico_y_conserva_claves_previas(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "gobernador.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"nota": "previa"}, f)
            gob.escribir_estado({"trabajadores": 1, "motivo": "x", "interactivo": True, "bitnet": "dejar"},
                                {"idle_s": 3}, ruta=ruta)
            with open(ruta, encoding="utf-8") as f:
                j = json.load(f)
            self.assertEqual(j["trabajadores"], 1)
            self.assertEqual(j["nota"], "previa")
            self.assertIn("t", j)
            self.assertFalse(os.path.exists(ruta + ".tmp"))

    def test_maximo_configurado_lee_director_config(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "director-config.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"trabajadores": 3}, f)
            self.assertEqual(gob.maximo_configurado(ruta), 3)
            self.assertEqual(gob.maximo_configurado(os.path.join(d, "no-existe.json")), 2)


class TopeEnElOrquestador(unittest.TestCase):
    """El orquestador solo puede BAJAR por el gobernador, nunca subir, y un
    gobernador muerto (archivo viejo) no frena nada."""

    def setUp(self):
        enj = _cargar("starseed_enjambre_gob", os.path.join(AQUI, "..", "enjambre", "starseed-enjambre.py"))
        self.tope = enj.tope_gobernador
        self.estado = enj._GOBERNADOR
        self.estado.update({"mtime": 0.0, "tope": None, "leido": 0.0, "avisado": None})

    def _con(self, contenido, edad_s=0):
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "gobernador.json")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido)
        os.utime(ruta, (time.time() - edad_s, time.time() - edad_s))
        return ruta

    def test_baja_al_tope_del_archivo(self):
        self.assertEqual(self.tope(3, ruta=self._con('{"trabajadores": 1}'), ahora=time.time()), 1)

    def test_nunca_sube_por_encima_de_workers(self):
        self.assertEqual(self.tope(2, ruta=self._con('{"trabajadores": 5}'), ahora=time.time()), 2)

    def test_archivo_viejo_vale_workers(self):
        self.assertEqual(self.tope(3, ruta=self._con('{"trabajadores": 1}', edad_s=4000), ahora=time.time()), 3)

    def test_archivo_ausente_o_roto_vale_workers(self):
        self.assertEqual(self.tope(3, ruta="/no/existe.json", ahora=time.time()), 3)
        self.estado.update({"mtime": 0.0, "tope": None, "leido": 0.0})
        self.assertEqual(self.tope(3, ruta=self._con("{basura"), ahora=time.time()), 3)


class BordeMemoria(unittest.TestCase):
    """Límites exactos de los umbrales de memoria."""

    def test_ram_libre_exacta_en_roja_da_maximo(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=150, swap_mb=0, maximo=4)
        self.assertEqual(d["trabajadores"], 4)

    def test_ram_libre_un_mb_debajo_roja_quita_uno(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=149, swap_mb=0, maximo=4)
        self.assertEqual(d["trabajadores"], 3)

    def test_swap_en_umbral_exacto_no_colapso(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=9216, maximo=3,
                       ram_pura_mb=500, swap_total_mb=10240)
        self.assertEqual(d["trabajadores"], 3)

    def test_swap_mas_del_90_porciento_con_ram_pura_baja(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=754, swap_mb=9217, maximo=3,
                       ram_pura_mb=399, swap_total_mb=10240)
        self.assertEqual(d["trabajadores"], 2)

    def test_swap_en_90_porciento_con_ram_pura_suficiente(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=754, swap_mb=9217, maximo=3,
                       ram_pura_mb=400, swap_total_mb=10240)
        self.assertEqual(d["trabajadores"], 3)


class PresionMemoria(unittest.TestCase):
    """Niveles de presión de memoria del núcleo (macOS)."""

    def test_presion_normal_nunca_frena(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=0, maximo=4,
                       ram_pura_mb=1000, presion=1)
        self.assertEqual(d["trabajadores"], 4)

    def test_presion_aviso_sin_ram_pura_frena(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=3000, swap_mb=0, maximo=4,
                       ram_pura_mb=100, presion=2)
        self.assertEqual(d["trabajadores"], 3)

    def test_presion_aviso_con_ram_pura_suficiente_no_frena(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=3000, swap_mb=0, maximo=4,
                       ram_pura_mb=500, presion=2)
        self.assertEqual(d["trabajadores"], 4)

    def test_presion_critica_frena_siempre(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=0, maximo=4,
                       ram_pura_mb=1000, presion=4)
        self.assertEqual(d["trabajadores"], 3)


class InactividadUsuario(unittest.TestCase):
    """Comportamiento cuando el usuario está o no interactivo."""

    def test_usuario_activo_bajo_300s_despierta_bitnet_con_ram(self):
        d = gob.decidir(idle_s=299, ram_libre_mb=2000, swap_mb=0, maximo=4)
        self.assertTrue(d["interactivo"])
        self.assertEqual(d["bitnet"], "despertar")

    def test_usuario_inactivo_600s_no_despierta_bitnet(self):
        d = gob.decidir(idle_s=600, ram_libre_mb=2000, swap_mb=0, maximo=4)
        self.assertFalse(d["interactivo"])
        self.assertEqual(d["bitnet"], "dejar")

    def test_usuario_activo_sin_ram_para_bitnet_no_despierta(self):
        d = gob.decidir(idle_s=10, ram_libre_mb=1000, swap_mb=0, maximo=4,
                       ram_bitnet=1600)
        self.assertTrue(d["interactivo"])
        self.assertEqual(d["bitnet"], "dejar")


class RetornoDeBitnet(unittest.TestCase):
    """Cálculo del acceso a Bitnet."""

    def test_bitnet_despertar_con_ram_suficiente(self):
        d = gob.decidir(idle_s=10, ram_libre_mb=2000, swap_mb=0, maximo=4,
                       ram_bitnet=1600)
        self.assertEqual(d["bitnet"], "despertar")

    def test_bitnet_dejar_con_ram_insuficiente(self):
        d = gob.decidir(idle_s=10, ram_libre_mb=500, swap_mb=0, maximo=4,
                       ram_bitnet=1600)
        self.assertEqual(d["bitnet"], "dejar")

    def test_bitnet_dejar_sin_interactivo(self):
        d = gob.decidir(idle_s=600, ram_libre_mb=2000, swap_mb=0, maximo=4,
                       ram_bitnet=1600)
        self.assertEqual(d["bitnet"], "dejar")

    def test_bitnet_umbral_exacto_ram_bitnet(self):
        d = gob.decidir(idle_s=10, ram_libre_mb=1600, swap_mb=0, maximo=4,
                       ram_bitnet=1600)
        self.assertEqual(d["bitnet"], "despertar")


if __name__ == "__main__":
    unittest.main()
