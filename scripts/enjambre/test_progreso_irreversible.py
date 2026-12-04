# -*- coding: utf-8 -*-
"""Una corrida vieja no puede reabrir trabajo ya cerrado desde Genesis."""
import importlib.util
import os
import sys
import unittest


RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_progreso", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_progreso"] = enjambre
ESPEC.loader.exec_module(enjambre)


class ProgresoIrreversibleTest(unittest.TestCase):
    def test_commit_persistido_no_vuelve_a_en_curso(self):
        memoria = {"T1": {"estado": "en_curso", "nota": "copia vieja"}}
        disco = {"T1": {"estado": "commit", "sha": "abc1234"}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
        self.assertEqual(fundido["T1"], disco["T1"])

    def test_rechazo_persistido_tampoco_se_reabre(self):
        memoria = {"T1": {"estado": "en_curso"}}
        disco = {"T1": {"estado": "rechazada"}}
        self.assertEqual(enjambre.fusionar_progreso(memoria, disco, {"T1"})["T1"], disco["T1"])

    def test_tarea_propia_no_cerrada_conserva_el_avance_nuevo(self):
        memoria = {"T1": {"estado": "revisando"}}
        disco = {"T1": {"estado": "en_curso"}}
        self.assertEqual(enjambre.fusionar_progreso(memoria, disco, {"T1"})["T1"], memoria["T1"])

    def test_tarea_ajena_siempre_toma_la_foto_del_disco(self):
        memoria = {"T2": {"estado": "en_curso"}}
        disco = {"T2": {"estado": "fallo"}}
        self.assertEqual(enjambre.fusionar_progreso(memoria, disco, {"T1"})["T2"], disco["T2"])

    def test_una_propia_prestada_a_otro_medio_toma_lo_del_disco(self):
        memoria = {"AV1": {"estado": "reasignada", "medio": "claude-nube", "nota": "prestada"}}
        disco = {"AV1": {"estado": "pendiente", "medio": "", "nota": "devuelta del carril"}}
        self.assertEqual(enjambre.fusionar_progreso(memoria, disco, {"AV1"})["AV1"], disco["AV1"])

    def test_memoria_pendiente_disco_no_aplica_Conserva_estado_del_disco(self):
        memoria = {"T1": {"estado": "pendiente"}}
        disco = {"T1": {"estado": "no_aplica"}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
        self.assertEqual(fundido["T1"], disco["T1"])

    def test_memoria_pendiente_disco_descartada_Conserva_estado_del_disco(self):
        memoria = {"T1": {"estado": "pendiente"}}
        disco = {"T1": {"estado": "descartada"}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
        self.assertEqual(fundido["T1"], disco["T1"])

    def test_memoria_pendiente_disco_no_aplica_Conserva_estado_del_disco_con_guion(self):
        memoria = {"T1": {"estado": "pendiente"}}
        disco = {"T1": {"estado": "no-aplica"}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
        self.assertEqual(fundido["T1"], disco["T1"])


if __name__ == "__main__":
    unittest.main()


class RechazoMecanicoAF26FCCD1Test(unittest.TestCase):
    """AF26FCCD1: «no tocó NINGUNO de sus 1 archivo(s)» no cierra la tarea.

    La objeción encadenaba «reabierta por el director» con «otra ola ya la cerró
    (rechazada según progreso.json)»: el rechazo de las puertas se trataba como una
    decisión irreversible y la reapertura se perdía al fundir progresos."""

    NOTA = ("revisor: rechazo mecánico de las puertas (no tocó NINGUNO de sus 1 "
            "archivo(s)): se reescribe como tarea:alcance")

    def test_reconoce_la_nota_literal_de_la_objecion(self):
        self.assertTrue(enjambre.es_rechazo_mecanico(
            {"estado": "rechazada", "nota": self.NOTA}))

    def test_no_confunde_una_decision_de_la_direccion(self):
        self.assertFalse(enjambre.es_rechazo_mecanico(
            {"estado": "rechazada", "nota": "Alex decidió descartar: fuera de alcance"}))
        self.assertFalse(enjambre.es_rechazo_mecanico(
            {"estado": "commit", "nota": self.NOTA}))
        self.assertFalse(enjambre.es_rechazo_mecanico(None))

    def test_la_reapertura_no_la_pisa_el_disco(self):
        memoria = {"AF26FCCD1": {"estado": "pendiente",
                                 "nota": "reabierta por el director"}}
        disco = {"AF26FCCD1": {"estado": "rechazada", "nota": self.NOTA}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"AF26FCCD1"})
        self.assertEqual(fundido["AF26FCCD1"], memoria["AF26FCCD1"])

    def test_un_rechazo_por_decision_sigue_siendo_irreversible(self):
        memoria = {"AF26FCCD1": {"estado": "pendiente"}}
        disco = {"AF26FCCD1": {"estado": "rechazada",
                               "nota": "la dirección prefiere otro enfoque"}}
        fundido = enjambre.fusionar_progreso(memoria, disco, {"AF26FCCD1"})
        self.assertEqual(fundido["AF26FCCD1"], disco["AF26FCCD1"])


class ReabrirConPeldanoTest(unittest.TestCase):
    """(2026-10-09) `reabrir` respeta el contador y el modelo que manda la escalera."""

    def test_reabrir_aplica_contador_y_modelo(self):
        from unittest import mock

        enjambre.MIAS.add("T9")
        enjambre.PROG["T9"] = {"estado": "fallo_tests", "intentos_auto": 8}
        orden = {"T9": {"accion": "reabrir", "motivo": "escalada a Codex", "intentos_auto": 9,
                        "modelo": "codex/gpt-5.6-sol"}}
        with mock.patch.object(enjambre, "consumir_control", return_value=orden), \
                mock.patch.object(enjambre, "entregar_mensajes"), \
                mock.patch.object(enjambre, "guardar_prog"), \
                mock.patch.object(enjambre, "evento"), \
                mock.patch.object(enjambre, "asegurar_modelo_opencode", return_value=True):
            enjambre.atender_control()
        self.assertEqual("pendiente", enjambre.PROG["T9"]["estado"])
        self.assertEqual(9, enjambre.PROG["T9"]["intentos_auto"])
        self.assertEqual("codex/gpt-5.6-sol", enjambre.REASIGNADOS.pop("T9"))
        enjambre.MIAS.discard("T9")
        enjambre.PROG.pop("T9", None)
        enjambre.REABRIR.discard("T9")

<<<<<<< HEAD
    def test_tarea_soltada_reabierta_se_quita_de_los_cierres_en_memoria(self):
        from unittest import mock

        tid = "PRESTADA"
        enjambre.MIAS.add(tid)
        enjambre.SOLTADAS.add(tid)
        enjambre.CORTADOS.add(tid)
        enjambre.PROG[tid] = {"estado": "pendiente"}
        orden = {tid: {"accion": "reabrir", "motivo": "devuelta de la nube"}}
        try:
            with mock.patch.object(enjambre, "consumir_control", return_value=orden), \
                    mock.patch.object(enjambre, "entregar_mensajes"), \
                    mock.patch.object(enjambre, "guardar_prog"), \
                    mock.patch.object(enjambre, "evento"):
                enjambre.atender_control()
            self.assertNotIn(tid, enjambre.SOLTADAS)
            self.assertNotIn(tid, enjambre.CORTADOS)
            self.assertEqual("pendiente", enjambre.PROG[tid]["estado"])
        finally:
            enjambre.MIAS.discard(tid)
            enjambre.SOLTADAS.discard(tid)
            enjambre.CORTADOS.discard(tid)
            enjambre.REABRIR.discard(tid)
            enjambre.PROG.pop(tid, None)


class ReaperturaDevolucionNubeTest(unittest.TestCase):
    def test_pide_reabrir_en_la_cola_viva_y_fusiona_control(self):
        from unittest import mock

        import importlib.util
        import json
        import tempfile
        import shutil

        ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "puente", "director-nube.py")
        spec = importlib.util.spec_from_file_location("director_nube_reapertura", ruta)
        director = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(director)
        raiz_antes = director.RAIZ
        temporal = tempfile.mkdtemp()
        director.RAIZ = temporal
        self.addCleanup(setattr, director, "RAIZ", raiz_antes)
        self.addCleanup(shutil.rmtree, temporal, True)
        olas = os.path.join(temporal, "starseed_memory_root", "olas")
        os.makedirs(olas)
        with open(os.path.join(olas, "cola-auto-viva.json"), "w", encoding="utf-8") as f:
            json.dump({"tareas": [{"id": "T1"}]}, f)
        control = os.path.join(olas, "control-cola-auto-viva.json")
        with open(control, "w", encoding="utf-8") as f:
            json.dump({"T0": {"accion": "soltar"}}, f)
        medio = type("Medio", (), {"colas_vivas": staticmethod(lambda: ["cola-auto-viva.json"])})
        with mock.patch.dict(sys.modules, {"nodo_metagenesis_medio": medio}):
            director.ordenar_reapertura_en_colas_vivas(["T1"])
        with open(control, encoding="utf-8") as f:
            ordenes = json.load(f)
        self.assertEqual({"accion": "soltar"}, ordenes["T0"])
        self.assertEqual("reabrir", ordenes["T1"]["accion"])
        self.assertEqual("director-nube", ordenes["T1"]["quien"])
        self.assertEqual("devuelta de la nube: su run terminó", ordenes["T1"]["motivo"])


class GuardarProgresoTest(unittest.TestCase):
    """(SUP0111N, 2026-11-01) Sin el disco entero no se pisa con la copia de memoria; sin cambios no
    se reescribe (1,2 MB cada 3-6 s con 220 «soltar» de tareas ajenas); y siempre con os.replace."""

    def setUp(self):
        import contextlib
        import tempfile
        from unittest import mock

        self.dir = tempfile.mkdtemp()
        self.json = os.path.join(self.dir, "progreso.json")
        self.md = os.path.join(self.dir, "progreso.md")
        for p in (mock.patch.object(enjambre, "PROG_JSON", self.json),
                  mock.patch.object(enjambre, "PROG_MD", self.md),
                  mock.patch.object(enjambre, "MIAS", {"T1"}),
                  mock.patch.object(enjambre, "cerrojo", lambda *_a, **_k: contextlib.nullcontext())):
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        import shutil

        shutil.rmtree(self.dir, ignore_errors=True)

    def _escribir(self, texto):
        with open(self.json, "w", encoding="utf-8") as f:
            f.write(texto)

    def test_con_el_disco_a_medias_no_lo_pisa(self):
        from unittest import mock

        self._escribir('{"T1": {"estado": "commit"}, "T2": {"est')
        with mock.patch.object(enjambre.time, "sleep"):
            self.assertFalse(enjambre.guardar_prog({"T1": {"estado": "en_curso"}}))
        with open(self.json, encoding="utf-8") as f:
            self.assertEqual('{"T1": {"estado": "commit"}, "T2": {"est', f.read())
        self.assertFalse(os.path.exists(self.md))

    def test_sin_cambios_no_reescribe(self):
        import json

        self._escribir(json.dumps({"T1": {"estado": "commit"}, "T2": {"estado": "fallo"}}))
        inodo = os.stat(self.json).st_ino
        prog = {"T2": {"estado": "en_curso"}}  # ajena: manda el disco
        self.assertFalse(enjambre.guardar_prog(prog))
        self.assertEqual(inodo, os.stat(self.json).st_ino)
        self.assertEqual({"estado": "fallo"}, prog["T2"])
        self.assertFalse(os.path.exists(self.md))

    def test_con_cambios_funde_y_escribe_con_os_replace(self):
        import json

        self._escribir(json.dumps({"T1": {"estado": "en_curso"}, "T2": {"estado": "fallo"}}))
        inodo = os.stat(self.json).st_ino
        self.assertTrue(enjambre.guardar_prog({"T1": {"estado": "revisando"}}))
        with open(self.json, encoding="utf-8") as f:
            self.assertEqual({"T1": {"estado": "revisando"}, "T2": {"estado": "fallo"}}, json.load(f))
        self.assertNotEqual(inodo, os.stat(self.json).st_ino)
        self.assertEqual(["progreso.json", "progreso.md"], sorted(os.listdir(self.dir)))
=======

class TestReabrirDespuesSoltarTest(unittest.TestCase):
    """(2026-10-21) Una tarea soltada y luego reabierta vuelve a pendientes
    y no se marca hecha."""

    def test_reabrir_despues_de_soltar_vuelve_a_pendiente(self):
        from unittest import mock

        # Simular una tarea en estado reasignada · nube
        memoria = {"T1": {"estado": "reasignada", "nota": "movida a nube", "medio": "nube"}}
        disco = {"T1": {"estado": "reasignada", "nota": "movida a nube", "medio": "nube"}}

        # Fusionar progreso (como hace guardar_prog)
        fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
        self.assertEqual(fundido["T1"]["estado"], "reasignada")

        # Ahora simular que el orquestador atiende una orden 'reabrir'
        orden = {"T1": {"accion": "reabrir", "motivo": "run de nube terminado"}}
        with mock.patch.object(enjambre, "consumir_control", return_value=orden), \
                mock.patch.object(enjambre, "entregar_mensajes"), \
                mock.patch.object(enjambre, "guardar_prog"), \
                mock.patch.object(enjambre, "evento"), \
                mock.patch.object(enjambre, "asegurar_modelo_opencode", return_value=True):
            enjambre.atender_control()

        # La tarea debería volver a pendiente, no a hecha ni reasignada
        self.assertEqual("pendiente", enjambre.PROG["T1"]["estado"])
        self.assertNotIn("T1", enjambre.PROGRESO_IRREVERSIBLE or set())
>>>>>>> 68f5ccd1c (salvavidas · VAR1021Bb: trabajo del agente antes de las puertas (tsc / vitest))
