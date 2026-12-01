# -*- coding: utf-8 -*-
"""Agenda de directores (DIR1201A): reloj simulado, disparos, enfriamientos, uno a la vez y
aprendizaje de causas repetidas. No toca GitHub, Telegram, credenciales ni lanza servicios."""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agenda_directores as A  # noqa: E402

T0 = 1_800_000_000.0


def estado_con(actividad=None, reactivador=None, historial=None, en_curso=None):
    estado = {"hecho": {}, "actividad": dict(actividad or {}), "historial": list(historial or [])}
    if reactivador is not None:
        estado["hecho"]["reactivador:completo"] = reactivador
    if en_curso is not None:
        estado["en_curso"] = en_curso
    return estado


def todo_reciente(ahora=T0, reactivador=None):
    """Todos los directores trabajaron hace un segundo: nada toca por reloj."""
    act = {n: {"t": ahora - 1} for n in A.DIRECTORES}
    return estado_con(actividad=act, reactivador=reactivador if reactivador is not None else ahora - 1)


class Disparadores(unittest.TestCase):
    def test_cola_pendiente_sin_curso_y_servicio_caido(self):
        self.assertEqual(A.disparadores_activos("produccion", {"pendientes": 4, "en_curso": 0}),
                         ["4 pendiente(s) y 0 en curso"])
        self.assertEqual(A.disparadores_activos("produccion", {"pendientes": 4, "en_curso": 2}), [])
        self.assertIn("servicio", A.disparadores_activos("supervisores", {"servicios_caidos": ["com.starseed.mando"]})[0])

    def test_error_latido_viejo_y_compilacion(self):
        self.assertTrue(A.disparadores_activos("pruebas", {"errores": 2}))
        self.assertTrue(A.disparadores_activos("protectores", {"latido_viejo_s": A.LATIDO_VIEJO_S + 1}))
        self.assertEqual(A.disparadores_activos("produccion", {"latido_viejo_s": 1}), [])
        self.assertTrue(A.disparadores_activos("pruebas", {"compilacion_terminada": True}))


class Reloj(unittest.TestCase):
    def test_el_reactivador_completo_corre_solo_aunque_no_haya_alarmas(self):
        plan = A.planificar({}, {}, T0)
        auto = [a for a in plan if a["tipo"] == "reactivador"]
        self.assertEqual(len(auto), 1)
        self.assertIn("programado", auto[0]["motivo"])
        self.assertIn(auto[0], plan)

    def test_no_se_repite_antes_de_su_hora_y_la_alarma_lo_adelanta(self):
        estado = todo_reciente(reactivador=T0)
        self.assertEqual([a for a in A.planificar(estado, {}, T0 + 60) if a["tipo"] == "reactivador"], [])
        alarma = {"servicios_caidos": ["com.starseed.mando"]}
        self.assertEqual([a for a in A.planificar(estado, alarma, T0 + 300) if a["tipo"] == "reactivador"], [])
        self.assertEqual(len([a for a in A.planificar(estado, alarma, T0 + 601) if a["tipo"] == "reactivador"]), 1)

    def test_un_solo_reactivador_a_la_vez_y_uno_caducado_no_bloquea(self):
        estado = estado_con(en_curso={"clave": "reactivador:completo", "t": T0 - 10})
        self.assertEqual(A.planificar(estado, {}, T0), [])
        estado["en_curso"] = {"clave": "reactivador:completo", "t": T0 - A.TOPE_EN_CURSO_S - 1}
        self.assertTrue(A.planificar(estado, {}, T0))

    def test_cada_director_tiene_su_ritmo_y_su_enfriamiento(self):
        estado = todo_reciente()
        estado["actividad"]["produccion"] = {"t": T0 - 901}  # su ritmo son 900 s
        hechos = {"pendientes": 3, "en_curso": 0}
        plan = A.planificar(estado, hechos, T0)
        self.assertEqual([a["clave"] for a in plan], ["director:produccion"])
        # Recién mirado, el hecho no lo repite antes del enfriamiento.
        estado["actividad"]["produccion"] = {"t": T0 - 60}
        self.assertEqual(A.planificar(estado, hechos, T0), [])
        self.assertEqual(A.planificar(estado, hechos, T0 + A.ENFRIAMIENTO_S - 61), [])
        self.assertTrue(A.planificar(estado, hechos, T0 + A.ENFRIAMIENTO_S - 60))


class Aprendizaje(unittest.TestCase):
    def historial(self, veces, causa="servicio caído en Genesis", director="supervisores"):
        return [{"t": T0 - i * 60, "director": director, "causa": causa, "arreglo": "relanzado"} for i in range(veces)]

    def test_una_causa_repetida_adelanta_la_comprobacion_y_pide_arreglo_de_fondo(self):
        a = A.aprendizaje(self.historial(2))
        self.assertEqual(a["adelantar"], {})
        self.assertEqual(a["encargos"], [])
        a = A.aprendizaje(self.historial(3))
        self.assertIn("supervisores", a["adelantar"])
        self.assertLess(a["adelantar"]["supervisores"], A.DIRECTORES["supervisores"]["ritmo_s"])
        self.assertEqual(len(a["encargos"]), 1)
        self.assertEqual(a["encargos"][0]["causa"], "servicio caído en genesis")
        self.assertEqual(a["encargos"][0]["veces"], 3)

    def test_la_causa_normalizada_junta_el_mismo_fallo(self):
        a = A.aprendizaje(self.historial(2) + self.historial(1, causa="SERVICIO   caído en Genesis"))
        self.assertEqual(a["encargos"][0]["veces"], 3)

    def test_el_ritmo_adelantado_manda_en_el_plan(self):
        estado = todo_reciente()
        estado["actividad"]["supervisores"] = {"t": T0 - 120}  # base 300 s; con causa repetida, 75 s
        aprendiz = A.aprendizaje(self.historial(3))
        plan = A.planificar(estado, {}, T0, aprendiz)
        self.assertIn("director:supervisores", [a["clave"] for a in plan])


class Medidor(unittest.TestCase):
    def test_dice_ultima_actividad_real_y_proxima_programada(self):
        estado = todo_reciente()
        estado["actividad"]["pruebas"] = {"t": T0 - 600, "causa": "error", "arreglo": "reintentado"}
        m = A.medidor(estado, T0)
        fila = next(f for f in m["directores"] if f["director"] == "pruebas")
        self.assertEqual(fila["ultima_actividad"], T0 - 600)
        self.assertEqual(fila["proxima_programada"], T0 - 600 + A.DIRECTORES["pruebas"]["ritmo_s"])
        self.assertEqual(fila["causa"], "error")
        self.assertNotIn("ultima_activacion", fila)
        self.assertTrue(m["reactivador_completo"]["es_boton_de_emergencia"])

    def test_registrar_guarda_actividad_y_reparacion(self):
        estado = A.registrar({}, "director:pruebas", T0, causa="vitest rojo", arreglo="reintentado")
        self.assertEqual(estado["actividad"]["pruebas"]["t"], T0)
        self.assertEqual(estado["historial"][-1]["causa"], "vitest rojo")
        self.assertEqual(A.causas_repetidas(estado), [])
        estado = A.registrar(estado, "reactivador:completo", T0 + 10, causa="programado", arreglo="corrido")
        self.assertEqual(estado["actividad"]["presidente"]["t"], T0 + 10)
        self.assertNotIn("en_curso", estado)


class HistorialLocal(unittest.TestCase):
    def test_anota_y_lee_reparaciones_con_causa_y_arreglo(self):
        import historial_eventos as H
        with tempfile.TemporaryDirectory() as carpeta:
            H.anotar_reparacion("servicio caído: mando", "relanzado con kickstart",
                                director="supervisores", origen="agenda", t=T0, carpeta=carpeta)
            H.anotar_reparacion("servicio caído: mando", "relanzado con kickstart",
                                director="supervisores", origen="agenda", t=T0 + 60, carpeta=carpeta)
            filas = H.leer_reparaciones(carpeta)
            self.assertEqual(len(filas), 2)
            self.assertEqual(filas[0]["causa"], "servicio caído: mando")
            self.assertEqual(filas[0]["arreglo"], "relanzado con kickstart")
            self.assertEqual(filas[0]["director"], "supervisores")


if __name__ == "__main__":
    unittest.main()
