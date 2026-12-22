# -*- coding: utf-8 -*-
"""NUB1222A: lo recuperado de `nube-ola/` no se queda para siempre en «pendiente_aprobacion».

Medido el 22-12: 34 tareas esperaban desde el 20-12 a un aprobador que solo mira ramas locales `ola/<ID>`, y con
ellas se paraban las que dependen de su trabajo (el carril de Claude tenía 0 candidatas)."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alta_capacidad_nube_logica as L  # noqa: E402
import revisor_bloqueadas_logica as RBL  # noqa: E402
import traer_nube as T  # noqa: E402

RAMA = "nube-ola/%s/ola/%s"


def espera(tid, run="111"):
    rama = RAMA % (run, tid)
    return {"estado": "pendiente_aprobacion", "rama": rama, "nota": "trabajo de la nube recuperado de " + rama}


def fila(tid, *tipos, run="111"):
    return {"rama": RAMA % (run, tid), "tid": tid, "fecha": "2026-12-19 03:23:45 -0600",
            "commits": [{"sha": "a" * 40, "asunto": "", "tipo": t, "nuevo": True, "vacio": False, "archivos": ["a.py"]}
                        for t in tipos]}


class Pasada(unittest.TestCase):
    def correr(self, progreso, filas, traer=(True, "ok", False), recientes=()):
        """Una pasada `--aplicar` con git, colas y archivos simulados. → (resultado, progreso, estado, _traer)."""
        guardado = {}

        def actualizar(cambios):
            for tid, campos in cambios.items():
                progreso[tid] = dict(progreso.get(tid) or {}, **campos)

        def git(args, *_a, **_k):
            return (0, "main") if args[0] == "symbolic-ref" else (0, "")

        def leer(ruta, defecto):
            return guardado.get(ruta, defecto)

        por_rama = {f["rama"]: f for f in filas}
        with mock.patch.multiple(
                T, _git=git, _leer_json=leer, _escribir_json=guardado.__setitem__, _progreso=lambda: progreso,
                _actualizar_progreso=actualizar, _colas_por_id=dict, inventario=list,
                inventario_nube_ola=lambda: list(recientes), _avisar=mock.DEFAULT, rescatar=mock.DEFAULT,
                filas_de_ref=lambda ref, rama, fecha="": [por_rama[rama]] if rama in por_rama else []) as m, \
                mock.patch.object(T, "_traer", return_value=traer) as traer_m:
            m["rescatar"].return_value = {"traidas": []}
            r = T._revisar(True, 1)
        return r, progreso, guardado, traer_m

    def test_a_medias_continua_como_sucesora_aunque_la_rama_sea_vieja(self):
        r, p, guardado, traer = self.correr({"FTI1221A": espera("FTI1221A")}, [fila("FTI1221A", "salvavidas", "otro")])
        self.assertEqual([x["nuevo"] for x in r["reparadas"]], ["FTI1221Ab"])
        self.assertEqual((p["FTI1221A"]["estado"], p["FTI1221Ab"]["estado"]), ("sustituida", "pendiente"))
        self.assertIn(RAMA % ("111", "FTI1221A"), guardado[T.COLA_REPARAR]["tareas"][0]["prompt"])
        traer.assert_not_called()

    def test_integrada_en_la_nube_se_trae_comprobada(self):
        r, p, _, traer = self.correr({"LIB1218E": espera("LIB1218E")}, [fila("LIB1218E", "salvavidas", "ola")])
        self.assertEqual([x["tid"] for x in r["traidas"]], ["LIB1218E"])
        self.assertEqual(p["LIB1218E"]["estado"], "commit")
        self.assertEqual(traer.call_count, 1)

    def test_fallo_del_medio_sigue_reservada_para_la_proxima_pasada(self):
        f = fila("NUE1222A", "ola")
        with mock.patch.object(T, "filtrar_ramas_nube_ola_recientes", lambda filas, *_a: filas):
            r, p, _, _ = self.correr({"NUE1222A": {"estado": "pendiente"}}, [f],
                                     traer=(False, "comprobándose en GitHub", True), recientes=[f])
        self.assertEqual(p["NUE1222A"]["estado"], "pendiente_aprobacion")
        self.assertEqual(T.recuperadas_en_espera(p), [("NUE1222A", f["rama"])])
        self.assertEqual(r["reparadas"], [])

    def test_no_comprueba_mas_de_las_que_caben_en_una_pasada(self):
        ids = ["LOT1222%s" % c for c in "ABCDEFG"]
        _, _, _, traer = self.correr({i: espera(i) for i in ids}, [fila(i, "ola") for i in ids])
        self.assertEqual(traer.call_count, T.RESCATES_POR_PASADA)

    def test_con_sucesora_viva_se_cierra_y_no_se_duplica(self):
        r, p, _, _ = self.correr({"PRY1218F": espera("PRY1218F"), "PRY1218Fb": {"estado": "pendiente"}},
                                 [fila("PRY1218F", "salvavidas")])
        self.assertEqual(p["PRY1218F"]["estado"], "sustituida")
        self.assertIn("continúa como PRY1218Fb", p["PRY1218F"]["nota"])
        self.assertEqual(r["reparadas"], [])

    def test_rama_sin_trabajo_propio_devuelve_la_tarea_a_la_cola(self):
        f = fila("BLQ1220N", "otro")
        f["commits"][0]["nuevo"] = False
        r, p, _, traer = self.correr({"BLQ1220N": espera("BLQ1220N")}, [f])
        self.assertEqual(p["BLQ1220N"]["estado"], "pendiente")
        self.assertEqual((r["reparadas"], traer.call_count), ([], 0))

    def test_no_toca_las_que_esperan_visto_bueno_por_otro_camino(self):
        otra = {"estado": "pendiente_aprobacion", "rama": "ola/EDF1214Db"}
        self.assertEqual(T.recuperadas_en_espera({"EDF1214Db": otra, "X": None}), [])


class CandidatasDelCarril(unittest.TestCase):
    def ids(self, progreso):
        return [t["id"] for t, _ in L.candidatas([("c", [{"id": "FTI1221B", "depende": ["FTI1221A"]}])], progreso, {})]

    def test_una_sucesora_integrada_cumple_la_dependencia(self):
        self.assertEqual(self.ids({"FTI1221A": {"estado": "sustituida"}, "FTI1221Ab": {"estado": "commit"}}), ["FTI1221B"])

    def test_una_sucesora_pendiente_no_la_cumple(self):
        self.assertEqual(self.ids({"FTI1221A": {"estado": "sustituida"}, "FTI1221Ab": {"estado": "pendiente"}}), [])

    def test_las_bloqueadas_para_el_carril_entran_con_el_modelo_capaz(self):
        agotada = RBL.cierre_rescate_agotado("GEN1217As")
        cola = [("c", [{"id": "GEN1217As", "archivos": ["a.ts"]}])]
        t = L.candidatas(cola, {"GEN1217As": agotada}, {})[0][0]
        self.assertEqual((t["id"], L.modelo_para(t)), ("GEN1217As", L.MODELO_CAPAZ))
        self.assertNotIn("alta_capacidad", cola[0][1][0])

    def test_otra_bloqueada_no_entra(self):
        self.assertEqual(L.candidatas([("c", [{"id": "X1"}])], {"X1": {"estado": "bloqueada", "nota": "pide tu clave"}}, {}), [])

    def test_una_agotada_ya_lanzada_dos_veces_no_vuelve(self):
        h = [{"tarea": "GEN1217As", "t": 1}, {"tarea": "GEN1217As", "t": 2}]
        p = {"GEN1217As": RBL.cierre_rescate_agotado("GEN1217As")}
        self.assertEqual(L.candidatas([("c", [{"id": "GEN1217As"}])], p, {}, h, 9e8), [])


if __name__ == "__main__":
    unittest.main()
