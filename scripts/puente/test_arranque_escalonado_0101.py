"""MAC0101A (01-01-2027): tras encender, los servicios de MetaGenesis arrancan por turnos y no de golpe."""
import importlib.util
import os
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("arranque_escalonado", os.path.join(AQUI, "arranque_escalonado.py"))
esc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(esc)


class Espera(unittest.TestCase):
    def test_recien_encendida_espera_su_ranura(self):
        self.assertEqual(esc.espera_inicial(10, 0), 50)
        self.assertEqual(esc.espera_inicial(10, 3), 110)

    def test_encendida_hace_rato_no_espera(self):
        self.assertEqual(esc.espera_inicial(3600, 14), 0)

    def test_sin_saber_el_arranque_no_espera(self):
        self.assertEqual(esc.espera_inicial(None, 5), 0)

    def test_carga_alta_recien_encendida_espera_mas(self):
        self.assertTrue(esc.seguir_esperando(200, 300, 8, 0))

    def test_carga_normal_no_espera(self):
        self.assertFalse(esc.seguir_esperando(200, 20, 8, 0))

    def test_la_espera_extra_tiene_tope(self):
        self.assertFalse(esc.seguir_esperando(200, 300, 8, esc.EXTRA_MAX_S))

    def test_fuera_de_la_ventana_no_espera_por_carga(self):
        self.assertFalse(esc.seguir_esperando(esc.VENTANA_S + 1, 300, 8, 0))


class Main(unittest.TestCase):
    def _correr(self, encendida, cargas, entorno="1"):
        dormidas, ejecutado = [], []
        cargas = list(cargas)
        viejo = os.environ.get("STARSEED_ESCALON")
        os.environ["STARSEED_ESCALON"] = entorno
        try:
            esc.main(["2", "--", "/opt/homebrew/bin/python3", "guion.py", "-u"],
                     dormir=dormidas.append, reloj=lambda: encendida,
                     carga=lambda: cargas.pop(0) if cargas else 1.0,
                     ejecutar=lambda prog, args: ejecutado.append((prog, args)))
        finally:
            if viejo is None:
                os.environ.pop("STARSEED_ESCALON", None)
            else:
                os.environ["STARSEED_ESCALON"] = viejo
        return dormidas, ejecutado

    def test_espera_y_luego_se_convierte_en_el_programa(self):
        dormidas, ejecutado = self._correr(30, [1.0])
        self.assertEqual(dormidas, [70])
        self.assertEqual(ejecutado, [("/opt/homebrew/bin/python3", ["/opt/homebrew/bin/python3", "guion.py", "-u"])])

    def test_con_carga_alta_añade_tramos(self):
        dormidas, _ = self._correr(300, [500, 500, 1.0])
        self.assertEqual(dormidas, [esc.TRAMO_S, esc.TRAMO_S])

    def test_desactivado_arranca_ya(self):
        dormidas, ejecutado = self._correr(30, [500], entorno="0")
        self.assertEqual(dormidas, [])
        self.assertEqual(len(ejecutado), 1)

    def test_sin_separador_falla(self):
        with self.assertRaises(ValueError):
            esc.separar(["2", "prog"])



class EnElInstalador(unittest.TestCase):
    def _plist(self, nombre):
        import plistlib
        import sys
        import tempfile
        sys.path.insert(0, AQUI)
        from test_instalar_servicios_produccion import _cargar_con_solo
        with tempfile.TemporaryDirectory() as tmp:
            _cargar_con_solo(tmp, nombre)
            with open(os.path.join(tmp, "Library", "LaunchAgents", "com.starseed.%s.plist" % nombre), "rb") as f:
                return plistlib.load(f)["ProgramArguments"]

    def test_la_guardia_de_memoria_arranca_ya(self):
        self.assertFalse(self._plist("guardia")[1].endswith("arranque_escalonado.py"))

    def test_el_director_espera_su_turno(self):
        args = self._plist("director")
        self.assertTrue(args[1].endswith("arranque_escalonado.py"))
        self.assertTrue(args[args.index("--") + 2].endswith("director-orquestacion.py"))


if __name__ == "__main__":
    unittest.main()
