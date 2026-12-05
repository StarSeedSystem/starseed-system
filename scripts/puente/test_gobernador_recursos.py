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


class IntegracionAgendaDirectores(unittest.TestCase):
    """Pruebas de integración del gobernador con la agenda de directores (DIR1201A)."""

    def test_gobernador_tiene_funcion_consultar_agenda(self):
        """El gobernador expone la función de consultar agenda si es líder."""
        self.assertTrue(hasattr(gob, "_consultar_agenda_si_lider"))
        self.assertTrue(callable(gob._consultar_agenda_si_lider))

    def test_gobernador_tiene_funcion_avisar(self):
        """El gobernador tiene su propia función de aviso al Chat Director."""
        self.assertTrue(hasattr(gob, "_avisar_gobernador"))
        self.assertTrue(callable(gob._avisar_gobernador))

    def test_importar_agenda_directores_desde_gobernador(self):
        """El gobernador puede importar agenda_directores y autocuracion_mando."""
        try:
            import agenda_directores as AD
            import autocuracion_mando as AC
            import lider_direccion as LD
        except ImportError as e:
            self.fail(f"No se pudo importar módulo requerido: {e}")

        # Verificar que las clases/funciones clave existen
        self.assertTrue(hasattr(AD, "DirectorSchedule"))
        self.assertTrue(hasattr(AD, "parsear_ritmo"))
        self.assertTrue(hasattr(AC, "_consultar_agenda_y_disparar"))
        self.assertTrue(hasattr(AC, "_leer_json"))
        self.assertTrue(hasattr(AC, "_guardar"))
        self.assertTrue(hasattr(LD, "soy_lider"))


class ParsearRitmoRobusto(unittest.TestCase):
    """Pruebas adicionales de robustez para parsear_ritmo (DIR1201A - objeción 1)."""

    def setUp(self):
        import agenda_directores as AD
        self.AD = AD

    def test_parsear_ritmo_formatos_objecion(self):
        """Los formatos mencionados en la objeción ('15min', '3h') se parsean correctamente."""
        # Estos son los ejemplos exactos de la objeción
        self.assertEqual(self.AD.parsear_ritmo("15min"), 15 * 60)
        self.assertEqual(self.AD.parsear_ritmo("3h"), 3 * 3600)

    def test_parsear_ritmo_no_falla_con_espacios(self):
        """Formatos con espacios (ej. '15 min', '3 h') también funcionan."""
        self.assertEqual(self.AD.parsear_ritmo("15 min"), 15 * 60)
        self.assertEqual(self.AD.parsear_ritmo("3 h"), 3 * 3600)
        self.assertEqual(self.AD.parsear_ritmo("1 día"), 86400)
        self.assertEqual(self.AD.parsear_ritmo("1 dia"), 86400)

    def test_parsear_ritmo_variantes_unidades(self):
        """Todas las variantes de unidades documentadas funcionan."""
        # Segundos
        self.assertEqual(self.AD.parsear_ritmo("30s"), 30)
        self.assertEqual(self.AD.parsear_ritmo("30 seg"), 30)
        self.assertEqual(self.AD.parsear_ritmo("30 segundo"), 30)
        self.assertEqual(self.AD.parsear_ritmo("30 segundos"), 30)
        # Minutos
        self.assertEqual(self.AD.parsear_ritmo("5min"), 5 * 60)
        self.assertEqual(self.AD.parsear_ritmo("5 mins"), 5 * 60)
        self.assertEqual(self.AD.parsear_ritmo("5 minuto"), 5 * 60)
        self.assertEqual(self.AD.parsear_ritmo("5 minutos"), 5 * 60)
        # Horas
        self.assertEqual(self.AD.parsear_ritmo("1hr"), 3600)
        self.assertEqual(self.AD.parsear_ritmo("1 hrs"), 3600)
        self.assertEqual(self.AD.parsear_ritmo("1 hora"), 3600)
        self.assertEqual(self.AD.parsear_ritmo("1 horas"), 3600)
        # Días
        self.assertEqual(self.AD.parsear_ritmo("1d"), 86400)
        self.assertEqual(self.AD.parsear_ritmo("1 dia"), 86400)
        self.assertEqual(self.AD.parsear_ritmo("1 días"), 86400)
        self.assertEqual(self.AD.parsear_ritmo("1 día"), 86400)

    def test_parsear_ritmo_entero_sigue_siendosegundos(self):
        """Enteros se interpretan como segundos (compatibilidad)."""
        self.assertEqual(self.AD.parsear_ritmo(300), 300)
        self.assertEqual(self.AD.parsear_ritmo(3600), 3600)

    def test_parsear_ritmo_invalido_lanza_valueerror_claro(self):
        """Formatos inválidos lanzan ValueError con mensaje útil."""
        with self.assertRaises(ValueError) as cm:
            self.AD.parsear_ritmo("invalido")
        self.assertIn("ritmo", str(cm.exception).lower())

        with self.assertRaises(ValueError) as cm:
            self.AD.parsear_ritmo("5x")
        self.assertIn("ritmo", str(cm.exception).lower())


class DirectorScheduleEstadoUnico(unittest.TestCase):
    """Pruebas de que DirectorSchedule usa agenda.json como fuente única (DIR1201A - objeción 3)."""

    def setUp(self):
        import agenda_directores as AD
        self.AD = AD
        import tempfile
        self.tmpdir = tempfile.TemporaryDirectory()
        self.ruta_agenda = os.path.join(self.tmpdir.name, "agenda.json")

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_director_schedule_usa_agenda_json_no_memoria(self):
        """DirectorSchedule lee ritmos desde agenda.json, no desde TIPOS_DIRECTOR en memoria."""
        # Crear agenda.json con ritmos DIFERENTES a los de TIPOS_DIRECTOR
        agenda_personalizada = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "2min",  # 2 min = 120s (en memoria es 5 min = 300s)
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "10min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test",
                },
            },
        }
        with open(self.ruta_agenda, "w", encoding="utf-8") as f:
            json.dump(agenda_personalizada, f, ensure_ascii=False, indent=1)

        # DirectorSchedule debe leer desde el archivo
        sched = self.AD.DirectorSchedule(ruta_agenda=self.ruta_agenda)
        estado = {
            "ahora": 1000000.0,
            "colas": {"pendientes": 1, "en_curso": 0},
            "servicios": {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True},
            "errores": [],
            "ultima_compilacion": 0,
            "ultimo_encargo": 0,
            "latidos": {"director": 999900, "gobernador": 999950},
            "historial_reparaciones": [],
            "reactivador_en_marcha": False,
            "ultimo_reactivador_completo": 0,
        }

        # Verificar que usa el ritmo del archivo (2 min = 120s) no el de memoria (5 min = 300s)
        r = sched.schedule("produccion", estado)
        self.assertTrue(r["ok"])
        self.assertEqual(r["ritmo_efectivo"], 120, 
            f"Esperado 120s (2min del archivo), got {r['ritmo_efectivo']}s (sería 300s de memoria)")

    def test_director_schedule_fallback_a_memoria_si_no_hay_archivo(self):
        """Si no existe agenda.json, usa TIPOS_DIRECTOR por defecto."""
        ruta_inexistente = os.path.join(self.tmpdir.name, "no-existe.json")
        sched = self.AD.DirectorSchedule(ruta_agenda=ruta_inexistente)
        
        # Debería usar los valores por defecto de TIPOS_DIRECTOR
        self.assertEqual(sched._tipos_director["produccion"]["ritmo_s"], 5 * 60)
        self.assertEqual(sched._tipos_director["reactivador_completo"]["ritmo_s"], self.AD.REACTIVADOR_COMPLETO_INTERVALO_S)

    def test_agenda_json_es_fuente_unica_para_ritmos(self):
        """El ritmo efectivo en schedule() proviene exclusivamente de agenda.json (vía _cargar_agenda)."""
        agenda_personalizada = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "pruebas": {
                    "ritmo_s": "1min",  # 60s (en memoria es 5 min = 300s)
                    "disparadores": ["test_fallido"],
                    "enfriamiento_s": 30,
                    "descripcion": "Test",
                },
            },
        }
        with open(self.ruta_agenda, "w", encoding="utf-8") as f:
            json.dump(agenda_personalizada, f, ensure_ascii=False, indent=1)

        sched = self.AD.DirectorSchedule(ruta_agenda=self.ruta_agenda)
        
        # Verificar que el ritmo base cargado es el del archivo
        self.assertEqual(sched._tipos_director["pruebas"]["ritmo_s"], 60)
        
        # Y que _calcular_ritmo_efectivo usa ese ritmo base
        estado = {"ahora": 1000000.0, "historial_reparaciones": []}
        ritmo_efectivo = self.AD._calcular_ritmo_efectivo(sched._tipos_director["pruebas"], estado["historial_reparaciones"], estado["ahora"])
        self.assertEqual(ritmo_efectivo, 60)


if __name__ == "__main__":
    unittest.main()
