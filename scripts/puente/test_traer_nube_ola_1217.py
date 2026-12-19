# -*- coding: utf-8 -*-
"""Pruebas para la recuperación de ramas nube-ola/<run>/ola/<id> (NUB1217A).

La nube empuja el trabajo de tareas que no se integraron a
`refs/heads/nube-ola/<run>/ola/<id>` (.github/workflows/enjambre-nube.yml,
paso «Entregar»). `traer_nube.py` solo bajaba `refs/heads/nube/*` y ese
trabajo se perdía. Estas pruebas verifican la nueva pasada que recupera
esas ramas.
"""
import json
import os
import sys
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import traer_nube as T  # noqa: E402


def c(tipo, nuevo=True, vacio=False):
    return {"tipo": tipo, "nuevo": nuevo, "vacio": vacio}


def hace(horas):
    """La fecha de una rama de hace `horas`, como la da `git for-each-ref` (committerdate:iso8601).

    (SUP1219A) Aquí no vale una fecha fija: desde TRA1219A el inventario solo lee las ramas de las últimas 48 h según el
    reloj de verdad. Con «2026-12-17 10:00» estas pruebas caducaron el 19-12 a las 10:00 y a las 11:00, y la publicación
    se quedó bloqueada con las puertas del puente en rojo."""
    return time.strftime("%Y-%m-%d %H:%M:%S +0000", time.gmtime(time.time() - horas * 3600))


def git_sin_fetch(respuestas):
    """`side_effect` de `_git` que contesta el `fetch` con (0, "") sin gastar respuesta.

    (A2389A) En la suite entera el parche de `en_pruebas()` puede no llegar y el inventario hace el `fetch`: con una
    lista simple, el fetch se comía el `for-each-ref` y el inventario salía vacío («0 != 2»)."""
    cola = list(respuestas)
    return lambda args, *a, **k: (0, "") if args and args[0] == "fetch" else cola.pop(0)


def progreso_base():
    return {
        "TASK1": {"estado": "pendiente"},
        "TASK2": {"estado": "en_curso"},
        "TASK3": {"estado": "commit"},
        "TASK4": {"estado": "integrada"},
        "TASK5": {"estado": "esperando_aprobacion"},
        "TASK6": {"estado": "sustituida", "nota": "continúa como TASK6b"},
        "TASK7": {"estado": "fallo_tests"},
        "TASK8": {"estado": "reasignada", "medio": "nube", "nota": "movida a nube-gh (run 123) desde Genesis"},
    }


class RunDeRamaNubeOla(unittest.TestCase):
    """PURA: extraer el run de una rama nube-ola/<run>/ola/<id>."""

    def test_run_de_rama_nube_ola(self):
        self.assertEqual(T.run_de_rama("nube-ola/1234567890/ola/TASK1"), "1234567890")
        self.assertEqual(T.run_de_rama("nube-ola/999/ola/ABC123"), "999")

    def test_run_de_rama_nube_normal(self):
        self.assertEqual(T.run_de_rama("nube/1234567890"), "1234567890")
        self.assertEqual(T.run_de_rama("nube/123/ola/TASK1"), "123")

    def test_run_de_otro_medio(self):
        self.assertIsNone(T.run_de_rama("nube/cr-20261024/ola/CRM1024B"))
        self.assertIsNone(T.run_de_rama("nube/a1-20261012-114650-COL1012B"))
        self.assertIsNone(T.run_de_rama("nube/mg-20261012-114650-MGX123"))


class RamaNubeOlaValida(unittest.TestCase):
    """PURA: ¿es una rama nube-ola válida para recuperar?"""

    def test_formato_correcto(self):
        self.assertTrue(T.es_rama_nube_ola("nube-ola/1234567890/ola/TASK1"))
        self.assertTrue(T.es_rama_nube_ola("nube-ola/999/ola/ABC123"))

    def test_formato_incorrecto(self):
        self.assertFalse(T.es_rama_nube_ola("nube/1234567890"))
        self.assertFalse(T.es_rama_nube_ola("nube-ola/123"))  # sin /ola/
        self.assertFalse(T.es_rama_nube_ola("nube-ola/123/ola/"))  # sin id
        self.assertFalse(T.es_rama_nube_ola("nube-ola/abc/ola/TASK1"))  # run no numérico
        self.assertFalse(T.es_rama_nube_ola(None))
        self.assertFalse(T.es_rama_nube_ola(""))


class FiltrarRamasRecientes(unittest.TestCase):
    """PURA: filtrar ramas nube-ola de los últimos 48h y no repetidas."""

    def setUp(self):
        self.ahora = time.time()
        from datetime import datetime, timezone
        self.hace_12h = datetime.fromtimestamp(self.ahora - 12 * 3600, tz=timezone.utc).isoformat()
        self.hace_24h = datetime.fromtimestamp(self.ahora - 24 * 3600, tz=timezone.utc).isoformat()
        self.hace_72h = datetime.fromtimestamp(self.ahora - 72 * 3600, tz=timezone.utc).isoformat()

    def test_solo_ultimas_48h(self):
        ramas = [
            {"rama": "nube-ola/111/ola/TASK1", "fecha": self.hace_24h, "tid": "TASK1"},
            {"rama": "nube-ola/222/ola/TASK2", "fecha": self.hace_72h, "tid": "TASK2"},
        ]
        resultado = T.filtrar_ramas_nube_ola_recientes(ramas, self.ahora)
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["rama"], "nube-ola/111/ola/TASK1")

    def test_ya_recuperada_se_salta(self):
        ramas = [
            {"rama": "nube-ola/111/ola/TASK1", "fecha": self.hace_24h, "tid": "TASK1"},
            {"rama": "nube-ola/222/ola/TASK2", "fecha": self.hace_12h, "tid": "TASK2"},
        ]
        recuperadas = {"nube-ola/111/ola/TASK1"}
        resultado = T.filtrar_ramas_nube_ola_recientes(ramas, self.ahora, recuperadas)
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["rama"], "nube-ola/222/ola/TASK2")


class SeleccionarTareasParaRecuperar(unittest.TestCase):
    """PURA: elegir qué tareas recuperar según su estado en progreso."""

    def test_solo_estados_permitidos(self):
        from datetime import datetime, timezone
        ahora = time.time()
        fecha = datetime.fromtimestamp(ahora, tz=timezone.utc).isoformat()
        progreso = progreso_base()
        tareas = [
            {"rama": "nube-ola/111/ola/TASK1", "tid": "TASK1", "commits": [c("salvavidas"), c("ola")], "fecha": fecha},  # pendiente -> recuperar
            {"rama": "nube-ola/222/ola/TASK2", "tid": "TASK2", "commits": [c("salvavidas")], "fecha": fecha},  # en_curso -> no
            {"rama": "nube-ola/333/ola/TASK3", "tid": "TASK3", "commits": [c("ola")], "fecha": fecha},  # commit -> no
            {"rama": "nube-ola/444/ola/TASK4", "tid": "TASK4", "commits": [c("ola")], "fecha": fecha},  # integrada -> no
            {"rama": "nube-ola/555/ola/TASK5", "tid": "TASK5", "commits": [c("ola")], "fecha": fecha},  # esperando_aprobacion -> no
            {"rama": "nube-ola/666/ola/TASK6", "tid": "TASK6", "commits": [c("ola")], "fecha": fecha},  # sustituida -> no
            {"rama": "nube-ola/777/ola/TASK7", "tid": "TASK7", "commits": [c("salvavidas")], "fecha": fecha},  # fallo_tests -> recuperar
            {"rama": "nube-ola/888/ola/TASK8", "tid": "TASK8", "commits": [c("salvavidas")], "fecha": fecha},  # reasignada -> recuperar (con libre)
        ]
        resultado = T.seleccionar_tareas_nube_ola(tareas, progreso, libre_para={"TASK8": "run terminó"})
        # Debe recuperar TASK1 (pendiente), TASK7 (fallo_tests), TASK8 (reasignada con libre)
        tids = {t["tid"] for t in resultado}
        self.assertEqual(tids, {"TASK1", "TASK7", "TASK8"})
        for t in resultado:
            self.assertEqual(t["accion"], "recuperar")
            self.assertIn("trabajo de la nube recuperado de nube-ola", t["motivo"])
            self.assertEqual(t["estado_nuevo"], "pendiente_aprobacion")

    def test_sin_trabajo_nuevo_no_recupera(self):
        from datetime import datetime, timezone
        ahora = time.time()
        fecha = datetime.fromtimestamp(ahora, tz=timezone.utc).isoformat()
        progreso = {"TASK1": {"estado": "pendiente"}}
        tareas = [
            {"rama": "nube-ola/111/ola/TASK1", "tid": "TASK1", "commits": [c("salvavidas", nuevo=False)], "fecha": fecha},
        ]
        resultado = T.seleccionar_tareas_nube_ola(tareas, progreso, libre_para={})
        self.assertEqual(resultado, [])

    def test_tipo_otro_con_nuevo_true_se_detecta(self):
        """tipo='otro' con nuevo=True debe detectarse como trabajo nuevo (riesgo identificado en revisión)."""
        from datetime import datetime, timezone
        ahora = time.time()
        fecha = datetime.fromtimestamp(ahora, tz=timezone.utc).isoformat()
        progreso = {"TASK1": {"estado": "pendiente"}}
        tareas = [
            {"rama": "nube-ola/111/ola/TASK1", "tid": "TASK1", "commits": [c("otro", nuevo=True)], "fecha": fecha},
        ]
        resultado = T.seleccionar_tareas_nube_ola(tareas, progreso, libre_para={})
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["tid"], "TASK1")
        self.assertEqual(resultado[0]["accion"], "recuperar")

    def test_tipo_otro_sin_nuevo_no_se_detecta(self):
        """tipo='otro' con nuevo=False NO debe detectarse como trabajo nuevo."""
        from datetime import datetime, timezone
        ahora = time.time()
        fecha = datetime.fromtimestamp(ahora, tz=timezone.utc).isoformat()
        progreso = {"TASK1": {"estado": "pendiente"}}
        tareas = [
            {"rama": "nube-ola/111/ola/TASK1", "tid": "TASK1", "commits": [c("otro", nuevo=False)], "fecha": fecha},
        ]
        resultado = T.seleccionar_tareas_nube_ola(tareas, progreso, libre_para={})
        self.assertEqual(resultado, [])

    def test_mixto_salvavidas_y_otro_con_nuevo(self):
        """Mezcla de salvavidas y otro con nuevo=True debe recuperarse."""
        from datetime import datetime, timezone
        ahora = time.time()
        fecha = datetime.fromtimestamp(ahora, tz=timezone.utc).isoformat()
        progreso = {"TASK1": {"estado": "pendiente"}}
        tareas = [
            {"rama": "nube-ola/111/ola/TASK1", "tid": "TASK1", "commits": [c("salvavidas", nuevo=False), c("otro", nuevo=True)], "fecha": fecha},
        ]
        resultado = T.seleccionar_tareas_nube_ola(tareas, progreso, libre_para={})
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["tid"], "TASK1")


class InventarioNubeOla(unittest.TestCase):
    """Integración: inventario de ramas nube-ola (simulado sin red)."""

    def setUp(self):
        # Sin `fetch` real: si `en_pruebas()` diera False (otra prueba lo toca, o el corredor no
        # registra su resultado), el fetch se comería la primera respuesta simulada de `_git` y el
        # inventario saldría con filas de menos.
        parche = mock.patch("sin_red_en_pruebas.en_pruebas", return_value=True)
        parche.start()
        self.addCleanup(parche.stop)

    @mock.patch.object(T, "_git")
    def test_inventario_nube_ola_lee_ramas(self, mock_git):
        # Simular git for-each-ref para nube-ola/*
        mock_git.side_effect = git_sin_fetch([
            (0, "refs/remotes/origin/nube-ola/123/ola/TASK1|%s\nrefs/remotes/origin/nube-ola/456/ola/TASK2|%s" % (hace(3), hace(2))),
            # cherry para TASK1
            (0, "+ abc123\n+ def456"),
            # log para TASK1
            (0, "abc123\x1fsalvavidas · TASK1: trabajo\x1f\x1edef456\x1f1020U · TASK1: integración\x1fEnjambre libre v2\x1e"),
            # diff-tree para abc123
            (0, "a.ts\n"),
            # diff-tree para def456
            (0, "b.ts\n"),
            # cherry para TASK2
            (0, "+ ghi789"),
            # log para TASK2
            (0, "ghi789\x1fsalvavidas · TASK2: trabajo\x1f\x1e"),
            # diff-tree para ghi789
            (0, "c.ts\n"),
        ])
        filas = T.inventario_nube_ola()
        self.assertEqual(len(filas), 2)
        self.assertEqual(filas[0]["tid"], "TASK1")
        self.assertEqual(filas[1]["tid"], "TASK2")
        # TASK1 tiene commits salvavidas + ola
        self.assertEqual([c["tipo"] for c in filas[0]["commits"]], ["salvavidas", "ola"])
        # TASK2 solo salvavidas
        self.assertEqual([c["tipo"] for c in filas[1]["commits"]], ["salvavidas"])

    @mock.patch.object(T, "_git")
    @mock.patch("sin_red_en_pruebas.en_pruebas")
    def test_inventario_nube_ola_refspec_correcto(self, mock_en_pruebas, mock_git):
        """El fetch usa refspec que solo trae nube-ola/*, no otras ramas."""
        mock_en_pruebas.return_value = False  # Forzar fetch real
        mock_git.side_effect = [
            (0, ""),  # fetch
            (0, ""),  # for-each-ref vacío
        ]
        T.inventario_nube_ola()
        # Verificar que la primera llamada es fetch con el refspec correcto
        args_fetch = mock_git.call_args_list[0][0][0]
        self.assertIn("fetch", args_fetch)
        # El refspec debe ser exactamente para nube-ola/*
        refspec_encontrado = False
        for arg in args_fetch:
            if arg.startswith("+refs/heads/nube-ola/") and ":refs/remotes/origin/nube-ola/" in arg:
                refspec_encontrado = True
                self.assertEqual(arg, "+refs/heads/nube-ola/*:refs/remotes/origin/nube-ola/*")
        self.assertTrue(refspec_encontrado, "refspec correcto no encontrado en fetch")

    @mock.patch.object(T, "_git")
    def test_inventario_nube_ola_sin_ramas_remotas_no_falla(self, mock_git):
        """Si no hay ramas nube-ola remotas, no debe fallar."""
        mock_git.side_effect = [
            (0, ""),  # fetch
            (0, ""),  # for-each-ref vacío
        ]
        filas = T.inventario_nube_ola()
        self.assertEqual(filas, [])

    @mock.patch.object(T, "_git")
    def test_inventario_nube_ola_filtra_formato_invalido(self, mock_git):
        """Ramas con formato inválido en nube-ola/* se ignoran."""
        refs = ("refs/remotes/origin/nube-ola/123/ola/TASK1|%s\nrefs/remotes/origin/nube-ola/invalida|%s"
                % (hace(3), hace(2)))

        def git_por_orden(args, **_):
            # Responde por la orden, no por el turno: un `fetch` de más no desplaza las respuestas.
            if args[0] == "for-each-ref":
                return (0, refs)
            if args[0] == "cherry":
                return (0, "+ abc123" if args[-1].endswith("TASK1") else "")
            if args[0] == "log":
                if args[-1].endswith("TASK1"):
                    return (0, "abc123\x1fsalvavidas · TASK1: trabajo\x1f\x1e")
                return (0, "")
            if args[0] == "diff-tree":
                return (0, "a.ts\n")
            return (0, "")

        mock_git.side_effect = git_por_orden
        filas = T.inventario_nube_ola()
        self.assertEqual(len(filas), 1)
        self.assertEqual(filas[0]["tid"], "TASK1")


if __name__ == "__main__":
    unittest.main()
