# -*- coding: utf-8 -*-
"""A1C1222B: el reconstructor espera a la CI cuando el A1 no cabe o ya murió con esas fuentes,
y borra el freno viejo al quedar al día."""
import unittest
from unittest import mock

import reconstruir_mando as R


class EsperaCICuandoA1NoCabe(unittest.TestCase):
    """Si el último intento del A1 dice «no cabe» (A1C1222A) o «Killed»/montón agotado
    con estas mismas fuentes, NO se vuelve a pedir al A1: se espera el build de la CI
    de ese sha."""

    H = R.huella_de([("src/a.ts", 1, 1)])

    def test_ultimo_a1_no_cabe_misma_huella_espera_ci(self):
        """Estado con por_memoria=True y error que dice 'no cabe' o A1C1222A: decide esperar CI."""
        estado = {
            "huella_construida": "aaa",
            "ok": False,
            "huella_intentada": self.H,
            "t": 1000,
            "por_memoria": True,
            "error": "A1C1222A: no cabe en el A1",
            "a1_ok": False,
            "a1_huella": self.H,
            "a1_error": "A1C1222A: no cabe en el A1",
        }
        hazlo, motivo = R.decidir(self.H, estado, ahora=2000, mas_nuevas=3)
        self.assertFalse(hazlo)
        self.assertIn("espero el build de la CI", motivo)
        self.assertIn("el A1 no tiene memoria", motivo)

    def test_ultimo_a1_killed_misma_huella_espera_ci(self):
        """Estado con error 'Killed' (sistema mató el proceso por memoria): decide esperar CI."""
        estado = {
            "huella_construida": "aaa",
            "ok": False,
            "huella_intentada": self.H,
            "t": 1000,
            "por_memoria": True,
            "error": "Killed",
            "a1_ok": False,
            "a1_huella": self.H,
            "a1_error": "Killed",
        }
        hazlo, motivo = R.decidir(self.H, estado, ahora=2000, mas_nuevas=3)
        self.assertFalse(hazlo)
        self.assertIn("espero el build de la CI", motivo)
        self.assertIn("el A1 no tiene memoria", motivo)

    def test_ultimo_a1_heap_agotado_misma_huella_espera_ci(self):
        """Estado con error 'heap out of memory' / 'out of memory' / 'OOM': decide esperar CI."""
        for error in ("heap out of memory", "out of memory", "OOM", "reached heap limit"):
            with self.subTest(error=error):
                estado = {
                    "huella_construida": "aaa",
                    "ok": False,
                    "huella_intentada": self.H,
                    "t": 1000,
                    "por_memoria": True,
                    "error": error,
                    "a1_ok": False,
                    "a1_huella": self.H,
                    "a1_error": error,
                }
                hazlo, motivo = R.decidir(self.H, estado, ahora=2000, mas_nuevas=3)
                self.assertFalse(hazlo, f"debería esperar CI para error: {error}")
                self.assertIn("espero el build de la CI", motivo, f"motivo: {motivo}")
                self.assertIn("el A1 no tiene memoria", motivo)

    def test_ultimo_a1_otro_error_memoria_NO_espera_ci(self):
        """Error de memoria genérico SIN patrón 'no cabe'/'Killed'/'OOM' NO espera CI (va al A1)."""
        estado = {
            "huella_construida": "aaa",
            "ok": False,
            "huella_intentada": self.H,
            "t": 1000,
            "por_memoria": True,
            "error": "fallo de memoria desconocido",
            "a1_ok": False,
            "a1_huella": self.H,
            "a1_error": "fallo de memoria desconocido",
        }
        hazlo, motivo = R.decidir(self.H, estado, ahora=2000, mas_nuevas=3)
        # Este caso debería permitir ir al A1 (no bloquear con espera CI)
        self.assertTrue(hazlo or "espero un cambio" in motivo, f"motivo: {motivo}")

    def test_huella_distinta_no_espera_ci(self):
        """Si la huella cambió, no se espera la CI del commit anterior."""
        estado = {
            "huella_construida": "aaa",
            "ok": False,
            "huella_intentada": self.H,
            "t": 1000,
            "por_memoria": True,
            "error": "A1C1222A: no cabe en el A1",
            "a1_ok": False,
            "a1_huella": self.H,
            "a1_error": "A1C1222A: no cabe en el A1",
        }
        otra_huella = R.huella_de([("src/b.ts", 2, 2)])
        hazlo, motivo = R.decidir(otra_huella, estado, ahora=2000, mas_nuevas=3)
        self.assertTrue(hazlo, f"huella distinta debería reconstruir: {motivo}")

    def test_camino_de_build_no_va_a1_si_espera_ci(self):
        """camino_de_build debe devolver 'espera' cuando el freno dice que se espera la CI."""
        estado = {
            "huella_construida": "aaa",
            "ok": False,
            "huella_intentada": self.H,
            "t": 1000,
            "por_memoria": True,
            "error": "A1C1222A: no cabe en el A1",
            "a1_ok": False,
            "a1_huella": self.H,
            "a1_error": "A1C1222A: no cabe en el A1",
        }
        # El freno que pondría decidir en este caso
        freno = "espero el build de la CI: el A1 no tiene memoria"
        via, porque = R.camino_de_build(freno, estado, 2000, self.H)
        self.assertEqual(via, "espera")
        self.assertIn("espero el build de la CI", porque)


class FrenoSeBorraAlQuedarAlDia(unittest.TestCase):
    """Al guardar estado 'al-dia' (tras build ok o tras traer build de CI), el campo 'freno' se borra."""

    def test_reconstruir_ok_borra_freno(self):
        """reconstruir() con ok=True guarda estado 'al-dia' SIN freno."""
        guardados = []
        with mock.patch.object(R, "_leer_estado", return_value={
            "freno": "freno viejo",
            "build_servido": "SERVIDO123",
            "huella_construida": "aaa",
            "ok": True,
        }), mock.patch.object(R, "_guardar", side_effect=guardados.append), \
             mock.patch.object(R, "preparar_dist_de_build"), \
             mock.patch.object(R, "liberar_lo_propio", return_value=[]), \
             mock.patch.object(R, "compilar_vigilando_disco", return_value=(0, "ok", False)), \
             mock.patch.object(R, "marcar_listo"), \
             mock.patch.object(R, "reiniciar_mando"):
            R.reconstruir("bbb")
        final = guardados[-1]
        self.assertEqual(final["estado"], "al-dia")
        self.assertIs(final["ok"], True)
        self.assertNotIn("freno", final, "el freno viejo debe borrarse al quedar al día")

    def test_reiniciar_mando_sin_cerrojo_borra_freno(self):
        """_reiniciar_mando_sin_cerrojo guarda 'al-dia' SIN freno."""
        guardados = []
        with mock.patch.object(R, "_leer_estado", return_value={
            "freno": "freno viejo",
            "huella_construida": "aaa",
            "ok": True,
        }), mock.patch.object(R, "_guardar", side_effect=guardados.append), \
             mock.patch.object(R, "intercambiar_build", return_value=True), \
             mock.patch.object(R, "_tomar_cerrojo", return_value=True), \
             mock.patch.object(R, "_soltar_cerrojo"), \
             mock.patch.object(R, "servicio_cargado", return_value=True), \
             mock.patch.object(R, "liberar_puerto", return_value=[]), \
             mock.patch.object(R, "_html_del_mando", return_value=""), \
             mock.patch.object(R, "id_del_build", return_value="NUEVO123"), \
             mock.patch.object(R.subprocess, "run", return_value=mock.Mock(returncode=0)), \
             mock.patch.object(R.time, "sleep"):
            R._reiniciar_mando_sin_cerrojo()
        final = guardados[-1]
        self.assertEqual(final["estado"], "al-dia")
        self.assertIs(final["ok"], True)
        self.assertNotIn("freno", final, "el freno viejo debe borrarse al reiniciar y quedar al día")

    def test_build_de_ci_puesto_borra_freno(self):
        """Cuando build_de_ci.traer devuelve 'puesto', el estado queda 'al-dia' SIN freno."""
        import build_de_ci
        guardados = []
        with mock.patch.object(R, "_leer_estado", return_value={
            "freno": "freno viejo",
            "huella_construida": "aaa",
            "ok": True,
        }), mock.patch.object(R, "_guardar", side_effect=guardados.append), \
             mock.patch.object(R, "reiniciar_mando"), \
             mock.patch.object(build_de_ci, "traer", return_value=("puesto", "build x", ("sha", "build_id"))):
            R.una_pasada(forzar=True)
        final = guardados[-1]
        self.assertEqual(final["estado"], "al-dia")
        self.assertIs(final["ok"], True)
        self.assertNotIn("freno", final, "el freno viejo debe borrarse al poner build de CI")


if __name__ == "__main__":
    unittest.main()
