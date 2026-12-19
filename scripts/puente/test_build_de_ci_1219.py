# -*- coding: utf-8 -*-
"""(SUP1219C, 2026-12-19) La pantalla de la Mac se trae el build que la CI ya hizo con 8 GB.

Desde octubre había un artefacto «para el reconstructor» que nunca existió: la CI no subía nada (carpeta oculta) y la Mac
pedía a `gh` un campo inexistente. Aquí se prueban la elección, la descarga y el cambio, sin red ni el `.next` de verdad."""
import os
import shutil
import tempfile
import types
import unittest

import build_de_ci as B

A, C, D = "a" * 40, "c" * 40, "d" * 40
AHORA = 1_797_700_000
REFLOG = "%s main@{%d}\n%s main@{%d}\n%s main@{%d}\n%s main@{%d}\n" % (
    D, AHORA - 600, C, AHORA - 3000, A, AHORA - 9000, C, AHORA - 12000)


def run(sha, n=1, rama="produccion/candidato", estado="completed", hace=1500):
    import time
    return {"id": n, "head_sha": sha, "head_branch": rama, "status": estado,
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(AHORA - hace))}


class Elegir(unittest.TestCase):
    MOMENTOS = B.momentos_de_main(REFLOG + "basura\ncorto main@{3}\n")

    def test_la_hora_es_la_ultima_vez_que_fue_la_cabeza(self):
        self.assertEqual({D: AHORA - 600, C: AHORA - 3000, A: AHORA - 9000}, self.MOMENTOS)

    def test_solo_lo_mas_nuevo_que_el_build_y_de_esas_ramas(self):
        runs = [run(A, 1), run(C, 2), run(D, 3), run(D, 4, rama="comprobar/x"), run("e" * 40, 5)]
        self.assertEqual([3, 2], [r["id"] for _, r in B.candidatos(runs, self.MOMENTOS, AHORA - 9000)])
        self.assertEqual([3, 2, 1], [r["id"] for _, r in B.candidatos(runs, self.MOMENTOS, None)])
        self.assertEqual([], B.candidatos(runs, self.MOMENTOS, AHORA))

    def test_en_marcha_hasta_un_plazo(self):
        self.assertTrue(B.en_marcha(run(D, estado="in_progress"), AHORA))
        self.assertFalse(B.en_marcha(run(D, estado="in_progress", hace=B.CI_EN_MARCHA_S + 60), AHORA))
        self.assertFalse(B.en_marcha(run(D), AHORA))
        self.assertFalse(B.en_marcha({"status": "queued", "created_at": None}, AHORA))


class Traer(unittest.TestCase):
    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)
        self.hechos, self.estado = [], {"huella_construida": "vieja"}
        self.rm = types.SimpleNamespace(
            RAIZ=self.raiz, DIST_BUILD=".next-build", mtime_del_build=lambda: (AHORA - 9000) * 10 ** 9,
            espacio_libre_gb=lambda: 9.0, devolver_cache=lambda: None, copia_ajena=lambda: False,
            marcar_listo=lambda dist, inicio: self.hechos.append(("listo", dist, inicio)),
            id_del_build=lambda dist: "BUILD-NUEVO", _leer_estado=lambda: dict(self.estado),
            _guardar=self.estado.update, reiniciar_mando=lambda: self.hechos.append(("reinicio",)))
        for nombre, valor in (("CARPETA", os.path.join(self.raiz, "baja")), ("SIN_BUILD", set())):
            antes = getattr(B, nombre)
            self.addCleanup(setattr, B, nombre, antes)
            setattr(B, nombre, valor)

    def medios(self, runs, con=(), piezas=B.PIEZAS, error=None):
        def bajar(r, nombre, destino):
            self.hechos.append(("baja", r["id"], nombre))
            for p in piezas:
                os.makedirs(os.path.join(destino, p))
            return error
        return types.SimpleNamespace(runs=lambda: runs, reflog=lambda: REFLOG, bajar=bajar,
                                     tiene_artefacto=lambda r, n: r["id"] in con)

    def traer(self, *args, **kw):
        return B.traer(self.rm, AHORA, self.medios(*args, **kw))

    def test_pone_el_mas_nuevo_con_la_fecha_de_su_commit(self):
        estado, detalle, datos = self.traer([run(C, 2), run(D, 3)], con={2, 3})
        self.assertEqual(("puesto", (D, "BUILD-NUEVO")), (estado, datos))
        self.assertIn(D[:10], detalle)
        self.assertEqual([("baja", 3, "genesis-next-" + D), ("listo", ".next-build", AHORA - 600), ("reinicio",)], self.hechos)
        self.assertEqual([], B.faltan_piezas(os.path.join(self.raiz, ".next-build")))
        self.assertIsNone(self.estado["huella_construida"])  # la huella de antes diría «al día» con otras fuentes

    def test_si_el_mas_nuevo_aun_compila_pone_el_anterior(self):
        self.assertEqual(C, self.traer([run(D, 3, estado="in_progress"), run(C, 2)], con={2})[2][0])

    def test_espera_al_que_esta_compilando(self):
        estado, detalle, _ = self.traer([run(D, 3, estado="in_progress")])
        self.assertEqual("esperar", estado)
        self.assertIn(D[:10], detalle)
        self.assertEqual([], self.hechos)

    def test_un_run_acabado_sin_build_no_se_vuelve_a_mirar(self):
        self.assertEqual("nada", self.traer([run(D, 3)])[0])
        self.assertEqual({D}, B.SIN_BUILD)
        self.assertEqual("nada", self.traer([run(D, 3)], con={3})[0])

    def test_un_build_a_medias_no_toca_la_pantalla(self):
        for kw in ({"piezas": ("BUILD_ID", "static")}, {"error": "HTTP 500"}):
            self.hechos.clear()
            self.assertEqual("fallo", self.traer([run(D, 3)], con={3}, **kw)[0])
            self.assertEqual(["baja"], [h[0] for h in self.hechos])
            self.assertFalse(os.path.exists(os.path.join(self.raiz, ".next-build")))

    def test_sin_sitio_no_baja_nada(self):
        self.rm.espacio_libre_gb = lambda: 1.2
        self.assertEqual("fallo", self.traer([run(D, 3)], con={3})[0])
        self.assertEqual([], self.hechos)

    def test_solo_ese_commit_aunque_la_pantalla_sea_mas_nueva(self):
        self.rm.mtime_del_build = lambda: AHORA * 10 ** 9
        m = self.medios([run(D, 3), run(C, 2)], con={2, 3})
        self.assertEqual(C, B.traer(self.rm, AHORA, m, solo_sha=C)[2][0])
        self.assertEqual("nada", B.traer(self.rm, AHORA, m, solo_sha="f" * 40)[0])

    def test_un_error_no_tumba_al_reconstructor(self):
        self.rm.mtime_del_build = lambda: 1 / 0
        self.assertEqual("fallo", self.traer([run(D, 3)])[0])

    def test_en_pruebas_nunca_sale_a_la_red(self):
        self.assertEqual("nada", B.traer(self.rm, AHORA)[0])


class LaCISube(unittest.TestCase):
    def test_el_artefacto_incluye_la_carpeta_oculta_y_no_la_cache(self):
        """`.next` es oculta: sin `include-hidden-files` la acción no sube nada y el paso sale en verde."""
        ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".github", "workflows", "ci.yml")
        with open(ruta, encoding="utf-8") as f:
            paso = f.read().split("name: genesis-next-${{ github.sha }}")[1].split("retention-days")[0]
        self.assertIn("include-hidden-files: true", paso)
        self.assertIn("!.next/cache/**", paso)


if __name__ == "__main__":
    unittest.main()
