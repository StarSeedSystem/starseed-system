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
        d = gob.decidir(idle_s=3219, ram_libre_mb=754, swap_mb=9235, maximo=3,
                        ram_pura_mb=75, swap_total_mb=9728, disco_libre_mb=5000)
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("swap", d["motivo"])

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


class TrabajadoresLigeros(unittest.TestCase):
    """Los trabajadores ligeros se activan con swap < 95% y RAM pura > 120 MB."""

    def test_trabajadores_ligeros_con_swap_90_y_ram_pura_500(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=8500, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=500)
        self.assertEqual(d["trabajadores_ligeros"], 2)

    def test_trabajadores_ligeros_con_swap_50_y_ram_pura_500(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=5000, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=500)
        self.assertEqual(d["trabajadores_ligeros"], 2)

    def test_trabajadores_ligeros_con_ram_pura_100_dos(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=5000, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=100)
        self.assertEqual(d["trabajadores_ligeros"], 0)

    def test_trabajadores_ligeros_con_swap_98(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=9800, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=500)
        self.assertEqual(d["trabajadores_ligeros"], 0)

    def test_trabajadores_ligeros_con_ram_pura_120_exacto(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=5000, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=120)
        self.assertEqual(d["trabajadores_ligeros"], 0)

    def test_trabajadores_ligeros_con_ram_pura_121(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=5000, maximo=3,
                        swap_total_mb=10000, ram_pura_mb=121)
        self.assertEqual(d["trabajadores_ligeros"], 2)

    def test_trabajadores_ligeros_no_supera_cinco(self):
        d = gob.decidir(idle_s=1800, ram_libre_mb=4000, swap_mb=5000, maximo=5,
                        swap_total_mb=10000, ram_pura_mb=500)
        total = d["trabajadores"] + d["trabajadores_ligeros"]
        self.assertLessEqual(total, 5)


class MaximoPorHardware(unittest.TestCase):
    def test_escalones_medidos_por_ram(self):
        self.assertEqual(gob.maximo_por_hardware(8192, 8), 3)     # Mac M1 8 GB
        self.assertEqual(gob.maximo_por_hardware(16384, 8), 5)
        self.assertEqual(gob.maximo_por_hardware(24576, 4), 3)    # Oracle Free Tier: 4 núcleos frenan
        self.assertEqual(gob.maximo_por_hardware(32768, 16), 8)
        self.assertEqual(gob.maximo_por_hardware(65536, 32), 12)

    def test_los_nucleos_frenan(self):
        self.assertEqual(gob.maximo_por_hardware(8032, 2), 1)     # contenedor de nube 2 vCPU

    def test_sin_medida_vale_dos(self):
        self.assertEqual(gob.maximo_por_hardware(None, 8), 2)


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


class TopeLigerosRemotos(unittest.TestCase):
    """Los escritores remotos (Antigravity, APIs) usan menos RAM que los puertos pesados.
    Con swap < 95 % y RAM pura > 120 MB, se permite +2 trabajadores ligeros si sus
    escritores son remotos, nunca más de 5 en total."""

    def setUp(self):
        enj = _cargar("starseed_enjambre_gob", os.path.join(AQUI, "..", "enjambre", "starseed-enjambre.py"))
        self.tope_enjambre = enj.tope_gobernador
        self.estado = enj._GOBERNADOR
        self.estado.update({"mtime": 0.0, "tope": None, "leido": 0.0, "avisado": None})

    def _con(self, contenido, edad_s=0):
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "gobernador.json")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido)
        os.utime(ruta, (time.time() - edad_s, time.time() - edad_s))
        return ruta

    def test_ligeros_con_trabajadores_ligeros_adicionales(self):
        """Con trabajadores_ligeros=2, el tope aumenta en 2 (máx 5)."""
        tope_archivo = 5
        ruta_gob = self._con('{"trabajadores": 3, "trabajadores_ligeros": 2}')
        self.assertEqual(
            self.tope_enjambre(tope_archivo, ruta=ruta_gob, ahora=time.time()),
            5,
        )

    def test_ligeros_maximo_cinco(self):
        """Nunca más de 5 trabajadores en total, aunque el archivo diga más."""
        tope_archivo = 10
        ruta_gob = self._con('{"trabajadores": 4, "trabajadores_ligeros": 3}')
        self.assertEqual(
            self.tope_enjambre(tope_archivo, ruta=ruta_gob, ahora=time.time()),
            5,
        )

    def test_sin_trabajadores_ligeros_devuelve_trabajadores(self):
        """Sin campo trabajadores_ligeros, devuelve solo los trabajadores."""
        tope_archivo = 3
        ruta_gob = self._con('{"trabajadores": 3}')
        self.assertEqual(
            self.tope_enjambre(tope_archivo, ruta=ruta_gob, ahora=time.time()),
            3,
        )

    def test_trabajadores_ligeros_negativo_no_afecta(self):
        """Valor 0 o faltante para ligeros no cambia el tope."""
        tope_archivo = 3
        ruta_gob = self._con('{"trabajadores": 3, "trabajadores_ligeros": 0}')
        self.assertEqual(
            self.tope_enjambre(tope_archivo, ruta=ruta_gob, ahora=time.time()),
            3,
        )

    def test_trabajadores_ligeros_suma_correctamente(self):
        """Suma trabajadores + ligeros con límite máximo."""
        tope_archivo = 8
        ruta_gob = self._con('{"trabajadores": 2, "trabajadores_ligeros": 2}')
        self.assertEqual(
            self.tope_enjambre(tope_archivo, ruta=ruta_gob, ahora=time.time()),
            4,
        )


if __name__ == "__main__":
    unittest.main()
