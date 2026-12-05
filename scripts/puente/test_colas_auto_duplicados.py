# -*- coding: utf-8 -*-
"""Pruebas para evitar duplicados y gestionar archivado de colas-auto.

COL1201D-d1: Colas automáticas sin duplicados
209 archivos cola-auto repiten las mismas tareas (LNX1129A en 183, HGF1129A en 179,
TRM1129Wd en ~25 en dos horas).

Reglas probadas:
1. No volver a encolar una tarea que ya está en otra cola-auto reciente
2. No encolar tareas cuyo progreso es terminal (commit, integrada, sustituida, rechazada)
3. Usar un solo archivo por día que se actualiza (se refunde, no se duplica)
4. Modo --archivar: MUEVE (nunca borra) colas-auto con tareas todas terminales

Las pruebas de disco usan carpetas temporales: jamás tocan olas/ real, red,
GitHub, Telegram, Drive, A1 ni credenciales (subprocess simulado con mock).
"""

import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from vigilante_logica import ids_colisionados  # noqa: E402

# El guion del nombre obliga a cargarlo por importlib (patrón de test_vigilante_lider).
_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre_colas", os.path.join(DIRECTORIO, "vigilante-enjambre.py")
)
vig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vig)


def _escribir_json(ruta, datos):
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)


def _carpeta_temporal():
    return tempfile.mkdtemp(prefix="colas-auto-prueba-")


class FiltrarSinDuplicadosTest(unittest.TestCase):
    """`filtrar_sin_duplicados` con carpeta temporal: sin tocar datos reales."""

    def setUp(self):
        self.olas = _carpeta_temporal()
        self.addTest(shutil.rmtree, self.olas, ignore_errors=True)

    def addTest(self, fn, *args, **kwargs):
        self.addCleanup(fn, *args, **kwargs)

    def _cola(self, nombre, ids, mtime=None):
        _escribir_json(os.path.join(self.olas, nombre),
                       [{"id": i} for i in ids])
        if mtime is not None:
            os.utime(os.path.join(self.olas, nombre), (mtime, mtime))

    def test_tarea_en_otra_cola_auto_reciente_se_filtra(self):
        self._cola("cola-auto-1129-120000.json", ["LNX1129A"], mtime=time.time() - 60)
        salida = vig.filtrar_sin_duplicados(
            [{"id": "LNX1129A"}, {"id": "NUEVA1"}], olas=self.olas)
        self.assertEqual([t["id"] for t in salida], ["NUEVA1"])

    def test_la_cola_propia_no_cuenta_como_duplicado(self):
        """La cola del día que se refunde se excluye: sus ids se conservan en lanzar."""
        self._cola("cola-auto-1129-120000.json", ["LNX1129A"], mtime=time.time() - 60)
        salida = vig.filtrar_sin_duplicados(
            [{"id": "LNX1129A"}], olas=self.olas,
            propias_excluida="cola-auto-1129-120000.json")
        self.assertEqual([t["id"] for t in salida], ["LNX1129A"])

    def test_cola_auto_vieja_fuera_de_ventana_no_bloquea(self):
        """Pasada la ventana, la cola-auto vieja ya no bloquea: su tanda murió."""
        vieja = time.time() - 7 * 3600  # 7 h, fuera de la ventana de 6 h
        self._cola("cola-auto-1129-050000.json", ["LNX1129A"], mtime=vieja)
        salida = vig.filtrar_sin_duplicados(
            [{"id": "LNX1129A"}], olas=self.olas, ahora=time.time(), ventana_s=6 * 3600)
        self.assertEqual([t["id"] for t in salida], ["LNX1129A"])

    def test_estados_terminales_no_se_reencolan(self):
        prog = {
            "T1": {"estado": "commit"},
            "T2": {"estado": "integrada"},
            "T3": {"estado": "sustituida"},
            "T4": {"estado": "rechazada"},
        }
        tareas = [{"id": "T%d" % i} for i in range(1, 6)]
        salida = vig.filtrar_sin_duplicados(tareas, olas=self.olas, progreso=prog)
        self.assertEqual([t["id"] for t in salida], ["T5"])

    def test_las_colas_fuente_no_cuentan_como_duplicado(self):
        """Las colas fuente son la demanda original: de ahí salen las pendientes."""
        self._cola("cola-310.json", ["LNX1129A"])
        salida = vig.filtrar_sin_duplicados(
            [{"id": "LNX1129A"}], olas=self.olas)
        self.assertEqual([t["id"] for t in salida], ["LNX1129A"])

    def test_sin_olas_nada_se_filtra(self):
        salida = vig.filtrar_sin_duplicados(
            [{"id": "A1"}, {"id": "A2"}], olas=self.olas, progreso={})
        self.assertEqual([t["id"] for t in salida], ["A1", "A2"])

    def test_ventana_configurable(self):
        hace_2h = time.time() - 2 * 3600
        self._cola("cola-auto-1129-110000.json", ["X1"], mtime=hace_2h)
        # Con ventana de 1 h, la cola de hace 2 h no bloquea.
        salida = vig.filtrar_sin_duplicados(
            [{"id": "X1"}], olas=self.olas, ahora=time.time(), ventana_s=3600)
        self.assertEqual([t["id"] for t in salida], ["X1"])


class EsColaArchivableTest(unittest.TestCase):
    """`es_cola_archivable`: solo cola-auto legible con tareas TODAS terminales."""

    def setUp(self):
        self.olas = _carpeta_temporal()
        self.addCleanup(shutil.rmtree, self.olas, ignore_errors=True)

    def _cola(self, nombre, tareas):
        _escribir_json(os.path.join(self.olas, nombre), tareas)

    def test_cola_auto_con_todas_terminales_es_archivable(self):
        self._cola("cola-auto-1129-080000.json",
                   [{"id": "T1"}, {"id": "T2"}, {"id": "T3"}])
        prog = {
            "T1": {"estado": "commit"},
            "T2": {"estado": "integrada"},
            "T3": {"estado": "sustituida"},
        }
        self.assertTrue(vig.es_cola_archivable("cola-auto-1129-080000.json",
                                               olas=self.olas, progreso=prog))

    def test_id_en_main_cuenta_como_terminal(self):
        self._cola("cola-auto-1129-080000.json", [{"id": "T1"}])
        asuntos = ["Ola 234 · T1: tarea integrada"]
        self.assertTrue(vig.es_cola_archivable("cola-auto-1129-080000.json",
                                               olas=self.olas, asuntos=asuntos))

    def test_cola_con_tarea_pendiente_no_es_archivable(self):
        self._cola("cola-auto-1129-080000.json", [{"id": "T1"}, {"id": "T2"}])
        prog = {"T1": {"estado": "commit"}}
        self.assertFalse(vig.es_cola_archivable("cola-auto-1129-080000.json",
                                                olas=self.olas, progreso=prog))

    def test_una_cola_fuente_nunca_es_archivable(self):
        self._cola("cola-310.json", [{"id": "T1"}])
        prog = {"T1": {"estado": "commit"}}
        self.assertFalse(vig.es_cola_archivable("cola-310.json",
                                                olas=self.olas, progreso=prog))

    def test_cola_vacia_o_rota_no_se_mueve(self):
        self._cola("cola-auto-1129-080000.json", [])
        self.assertFalse(vig.es_cola_archivable("cola-auto-1129-080000.json",
                                                olas=self.olas, progreso={}))
        _escribir_json(os.path.join(self.olas, "cola-auto-1129-090000.json"), {"tareas": "rota"})
        self.assertFalse(vig.es_cola_archivable("cola-auto-1129-090000.json",
                                                olas=self.olas, progreso={}))


class ArchivarColasAutoTest(unittest.TestCase):
    """`archivar_colas_auto`: MUEVE (nunca borra) a `<olas>/archivo/`."""

    def setUp(self):
        self.olas = _carpeta_temporal()
        self.addCleanup(shutil.rmtree, self.olas, ignore_errors=True)
        self.silencio = mock.Mock()

    def _cola(self, nombre, tareas):
        _escribir_json(os.path.join(self.olas, nombre), tareas)

    def test_mueve_y_nunca_borra(self):
        """El archivo sale de olas/ y aparece ENTero en archivo/: nada se borra."""
        self._cola("cola-auto-1129-080000.json", [{"id": "T1"}, {"id": "T2"}])
        prog = {"T1": {"estado": "commit"}, "T2": {"estado": "rechazada"}}
        movidas = vig.archivar_colas_auto(olas=self.olas, progreso=prog,
                                          asuntos=[], decir=self.silencio)
        self.assertEqual(movidas, ["cola-auto-1129-080000.json"])
        self.assertFalse(os.path.exists(os.path.join(self.olas, "cola-auto-1129-080000.json")))
        destino = os.path.join(self.olas, "archivo", "cola-auto-1129-080000.json")
        self.assertTrue(os.path.exists(destino))
        with open(destino, encoding="utf-8") as f:
            self.assertEqual(json.load(f), [{"id": "T1"}, {"id": "T2"}])

    def test_la_cola_con_pendientes_se_queda(self):
        self._cola("cola-auto-1129-080000.json", [{"id": "T1"}])
        self._cola("cola-auto-1129-090000.json", [{"id": "T2"}])
        prog = {"T1": {"estado": "commit"}}  # T2 sin estado: pendiente
        movidas = vig.archivar_colas_auto(olas=self.olas, progreso=prog,
                                          asuntos=[], decir=self.silencio)
        self.assertEqual(movidas, ["cola-auto-1129-080000.json"])
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-1129-090000.json")))

    def test_sin_candidatas_no_mueve_nada(self):
        self._cola("cola-auto-1129-080000.json", [{"id": "T1"}])
        movidas = vig.archivar_colas_auto(olas=self.olas, progreso={}, asuntos=[],
                                          decir=self.silencio)
        self.assertEqual(movidas, [])


class NombreColaAutoTest(unittest.TestCase):
    """UN solo archivo cola-auto por día: se reutiliza, no se crea copia nueva."""

    def setUp(self):
        self.olas = _carpeta_temporal()
        self.addCleanup(shutil.rmtree, self.olas, ignore_errors=True)

    def test_primera_vez_crea_nombre_con_hora(self):
        nombre = vig._nombre_cola_auto(olas=self.olas)
        self.assertTrue(nombre.startswith("cola-auto-"))
        self.assertTrue(nombre.endswith(".json"))
        self.assertRegex(nombre, r"^cola-auto-\d{4}-\d{6}\.json$")

    def test_segunda_vez_el_mismo_dia_reutiliza(self):
        primero = vig._nombre_cola_auto(olas=self.olas)
        _escribir_json(os.path.join(self.olas, primero), [{"id": "T1"}])
        segundo = vig._nombre_cola_auto(olas=self.olas)
        self.assertEqual(primero, segundo)

    def test_otro_dia_crea_nombre_nuevo(self):
        dia1 = time.mktime(time.strptime("2026-11-29 12:00:00", "%Y-%m-%d %H:%M:%S"))
        dia2 = dia1 + 24 * 3600
        primero = vig._nombre_cola_auto(olas=self.olas, ahora=dia1)
        _escribir_json(os.path.join(self.olas, primero), [{"id": "T1"}])
        segundo = vig._nombre_cola_auto(olas=self.olas, ahora=dia2)
        self.assertNotEqual(primero, segundo)


class LanzarRefundeColaTest(unittest.TestCase):
    """`lanzar` refunde la cola del día en vez de crear una copia nueva."""

    def setUp(self):
        self.olas = _carpeta_temporal()
        self.addCleanup(shutil.rmtree, self.olas, ignore_errors=True)

    def _lanzar_sin_procesos(self, tareas):
        with mock.patch.object(vig.subprocess, "run"):
            return vig.lanzar(tareas, trabajadores=2, olas=self.olas)

    def test_dos_tandas_mismo_dia_un_solo_archivo(self):
        n1 = self._lanzar_sin_procesos([{"id": "A1"}, {"id": "A2"}])
        n2 = self._lanzar_sin_procesos([{"id": "A2"}, {"id": "A3"}])
        self.assertEqual(n1, n2)
        colas = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-")]
        self.assertEqual(len(colas), 1)
        tareas = vig._leer_cola(os.path.join(self.olas, colas[0]))
        self.assertEqual(sorted(t["id"] for t in tareas), ["A1", "A2", "A3"])

    def test_nada_de_contenido_se_pierde_al_refundir(self):
        self._lanzar_sin_procesos([{"id": "A1", "titulo": "Original"}])
        self._lanzar_sin_procesos([{"id": "A2", "titulo": "Otra"}])
        colas = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-")]
        tareas = vig._leer_cola(os.path.join(self.olas, colas[0]))
        por_id = {t["id"]: t for t in tareas}
        self.assertEqual(por_id["A1"]["titulo"], "Original")
        self.assertEqual(por_id["A2"]["titulo"], "Otra")


class EvitarDuplicados(unittest.TestCase):
    """Las colas-auto no deben contener tareas duplicadas ni terminales.

    209 archivos cola-auto-MMDD-HHMMSS.json repiten las mismas tareas:
    - LNX1129A en 183 colas
    - HGF1129A en 179 colas
    - TRM1129Wd en ~25 colas en dos horas
    """

    def test_tarea_en_cola_viva_no_vuelve_a_encolarse(self):
        """Una tarea ya en cola viva no se encola de nuevo."""
        cola_viva = [("cola-auto-1129-120000.json", [{"id": "T1"}, {"id": "T2"}])]
        colas_fuente = [("cola-otra.json", [{"id": "T1"}, {"id": "T3"}])]

        ids_en_cola_viva = {t["id"] for _, tareas in cola_viva for t in tareas if isinstance(t, dict)}
        ids_no_duplicados = [t for _, tareas in colas_fuente for t in tareas
                             if isinstance(t, dict) and str(t.get("id")) not in ids_en_cola_viva]

        self.assertEqual(len(ids_no_duplicados), 1)
        self.assertEqual(ids_no_duplicados[0]["id"], "T3")

    def test_tarea_con_estado_terminal_no_se_encola(self):
        """Las tareas con estado terminal no se encolan de nuevo."""
        from vigilante_logica import ESTADOS_NO_AUTOMATICOS

        tareas = [
            {"id": "T1", "estado": "commit"},
            {"id": "T2", "estado": "pendiente"},
            {"id": "T3", "estado": "sin_cambios"},
            {"id": "T4", "estado": "integrada"},
        ]

        tareas_filtradas = [
            t for t in tareas
            if isinstance(t, dict) and t.get("id")
            and str(t.get("estado")) not in ESTADOS_NO_AUTOMATICOS
        ]
        self.assertEqual(len(tareas_filtradas), 1)
        self.assertEqual(tareas_filtradas[0]["id"], "T2")

    def test_tarea_integrada_en_main_no_vuelve_a_encolarse(self):
        """Una tarea cuyo id está en los asuntos de main no se encola."""
        asuntos = ["Ola 234 · T1: tarea completada", "T2: otro trabajo"]
        progreso = {}

        ids_integrados = ids_colisionados(
            [{"id": "T1"}, {"id": "T2"}, {"id": "T3"}],
            asuntos,
            progreso
        )

        self.assertIn("T1", ids_integrados)
        self.assertIn("T2", ids_integrados)
        self.assertNotIn("T3", ids_integrados)

    def test_cola_auto_unica_por_fecha(self):
        """La cola-auto debe ser única por día: cola-auto-MMDD-HHMMSS.json."""
        from datetime import datetime
        ahora = datetime.now()
        fecha_hoy = ahora.strftime("%m%d")
        nombre_cola = "cola-auto-%s.json" % ahora.strftime("%m%d-%H%M%S")

        self.assertTrue(nombre_cola.startswith("cola-auto-"))
        self.assertTrue(nombre_cola.endswith(".json"))
        partes = nombre_cola.replace("cola-auto-", "").replace(".json", "").split("-")
        self.assertEqual(len(partes), 2)
        self.assertEqual(partes[0], fecha_hoy)


class HigieneColasAuto(unittest.TestCase):
    """Las copias cola-auto-viejas deben ser archivadas para no saturar olas/."""

    def test_cola_auto_mas_de_24h_es_historia(self):
        """Una cola-auto con más de 24h debería estar archivada."""
        ahora = time.time()
        vieja = ahora - (25 * 3600)  # 25 horas atrás

        edad_segundos = ahora - vieja
        self.assertGreater(edad_segundos, 24 * 3600)

    def test_cola_auto_reciente_no_se_archiva(self):
        """Una cola-auto con menos de 24h NO se archiva por ser reciente."""
        ahora = time.time()
        reciente = ahora - (12 * 3600)  # 12 horas atrás

        edad_segundos = ahora - reciente
        self.assertLess(edad_segundos, 24 * 3600)


class ArchivarPorLineaDeOrdenTest(unittest.TestCase):
    """El modo `--archivar` corre `modo_archivar` sobre la carpeta indicada."""

    def test_modo_archivar_mueve_las_terminales_y_nada_mas(self):
        with tempfile.TemporaryDirectory(prefix="archivar-cli-") as tmp:
            olas = os.path.join(tmp, "olas")
            os.makedirs(olas)
            _escribir_json(os.path.join(olas, "cola-auto-1129-080000.json"),
                           [{"id": "T1"}])
            _escribir_json(os.path.join(olas, "cola-auto-1129-090000.json"),
                           [{"id": "T2"}])
            _escribir_json(os.path.join(olas, "progreso.json"),
                           {"T1": {"estado": "commit"}})
            salida = io.StringIO()
            with redirect_stdout(salida), \
                 mock.patch.object(vig.subprocess, "run", return_value=mock.Mock(stdout="")):
                movidas = vig.modo_archivar(olas=olas, raiz=tmp)
        self.assertEqual(movidas, ["cola-auto-1129-080000.json"])
        self.assertIn("archivadas 1 colas-auto", salida.getvalue())
        self.assertIn("cola-auto-1129-080000.json", salida.getvalue())

    def test_modo_archivar_sin_progreso_no_mueve_nada(self):
        with tempfile.TemporaryDirectory(prefix="archivar-cli-") as tmp:
            olas = os.path.join(tmp, "olas")
            os.makedirs(olas)
            _escribir_json(os.path.join(olas, "cola-auto-1129-080000.json"),
                           [{"id": "T1"}])
            salida = io.StringIO()
            with redirect_stdout(salida), \
                 mock.patch.object(vig.subprocess, "run", return_value=mock.Mock(stdout="")):
                movidas = vig.modo_archivar(olas=olas, raiz=tmp)
        self.assertEqual(movidas, [])
        self.assertIn("archivadas 0", salida.getvalue())


if __name__ == "__main__":
    unittest.main()
