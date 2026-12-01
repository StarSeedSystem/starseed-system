#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para agenda_directores.py con reloj simulado.

Prueba: disparos por ritmo, enfriamientos, uno a la vez, aprendizaje de causas repetidas.
No toca GitHub, Telegram, credenciales ni lanza servicios reales.
"""
import os
import tempfile
import unittest
from unittest.mock import patch, MagicMock

import agenda_directores as AD


class RelojSimulado:
    """Reloj simulado para tests deterministas."""
    def __init__(self, inicio: float = 1000000.0):
        self.ahora = inicio

    def time(self) -> float:
        return self.ahora

    def avanzar(self, segundos: float) -> None:
        self.ahora += segundos


class TestRitmosBasicos(unittest.TestCase):
    """Tests de ritmos base y enfriamientos."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())

    def test_primera_ejecucion_siempre_toca(self):
        toca, porque = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        self.assertTrue(toca)
        self.assertEqual(porque, "primera ejecución")

    def test_ritmo_base_despues_de_intervalo(self):
        # Ejecutar presidente
        AD.registrar_inicio(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        AD.registrar_fin(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        # Avanzar menos del intervalo (1h = 3600s)
        self.reloj.avanzar(1800)  # 30 min
        toca, _ = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        self.assertFalse(toca)
        # Avanzar más del intervalo
        self.reloj.avanzar(2000)  # total 3800s > 3600s
        toca, porque = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        self.assertTrue(toca)
        self.assertIn("ritmo base", porque)

    def test_enfriamiento_impide_ejecucion_inmediata(self):
        AD.registrar_inicio(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        AD.registrar_fin(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        # Enfriamiento de presidente = 1800s (30 min)
        self.reloj.avanzar(1000)  # 16 min < 30 min
        toca, porque = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        self.assertFalse(toca)
        self.assertIn("enfriamiento", porque)

    def test_en_ejecucion_impide_nueva(self):
        AD.registrar_inicio(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        toca, porque = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        self.assertFalse(toca)
        self.assertEqual(porque, "ya está en ejecución")


class TestUnoALaVez(unittest.TestCase):
    """Tests de que solo se ejecuta un director a la vez."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())
        # Asegurar que CAPACIDAD no sea "primera ejecución" en tests que no la usan
        self.agenda.estados[AD.TipoDirector.CAPACIDAD].ultima_ejecucion = self.reloj.time()
        self.agenda.estados[AD.TipoDirector.VERIFICACION].ultima_ejecucion = self.reloj.time()
        self.agenda.estados[AD.TipoDirector.SUPERVISORES].ultima_ejecucion = self.reloj.time()

    def test_solo_uno_se_elige_a_la_vez(self):
        # Varios directores listos para ejecutar
        for tipo in (AD.TipoDirector.PRESIDENTE, AD.TipoDirector.PRODUCCION, AD.TipoDirector.PRUEBAS):
            AD.registrar_fin(self.agenda, tipo, self.reloj.time() - 10000)  # hace mucho
    
        # Elegir siguiente
        elegido = AD.elegir_siguiente(self.agenda, self.reloj.time())
        self.assertIsNotNone(elegido)
        # Debe ser el de mayor prioridad (PRODUCCION=8 entre los 3 puestos)
        self.assertEqual(elegido, AD.TipoDirector.PRODUCCION)

    def test_reactivador_bloquea_otros(self):
        self.agenda.reactivador_en_marcha = True
        AD.registrar_fin(self.agenda, AD.TipoDirector.PRODUCCION, self.reloj.time() - 10000)

        elegido = AD.elegir_siguiente(self.agenda, self.reloj.time())
        # Solo el reactivador puede ejecutarse si está en marcha
        self.assertIsNone(elegido)

    def test_prioridad_capacidad_sobre_produccion(self):
        self.agenda.estados[AD.TipoDirector.CAPACIDAD].ultima_ejecucion = self.reloj.time() - 10000
        self.agenda.estados[AD.TipoDirector.PRODUCCION].ultima_ejecucion = self.reloj.time() - 10000

        elegido = AD.elegir_siguiente(self.agenda, self.reloj.time())
        self.assertEqual(elegido, AD.TipoDirector.CAPACIDAD)


class TestDisparadores(unittest.TestCase):
    """Tests de disparadores por hechos."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())

    def test_disparador_adelanta_ejecucion(self):
        # Añadir disparador a producción
        disparador_activo = MagicMock(return_value=True)
        self.agenda.disparadores[AD.TipoDirector.PRODUCCION] = [
            AD.Disparador("cola_con_pendientes", "Cola con pendientes y 0 en curso", disparador_activo)
        ]

        AD.registrar_fin(self.agenda, AD.TipoDirector.PRODUCCION, self.reloj.time())
        self.reloj.avanzar(100)  # muy poco tiempo, enfriamiento activo

        toca, porque = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRODUCCION, self.reloj.time())
        self.assertTrue(toca)
        self.assertIn("disparador: cola_con_pendientes", porque)
        disparador_activo.assert_called_once()

    def test_disparador_inactivo_no_adelanta(self):
        disparador_inactivo = MagicMock(return_value=False)
        self.agenda.disparadores[AD.TipoDirector.PRODUCCION] = [
            AD.Disparador("cola_con_pendientes", "Cola con pendientes y 0 en curso", disparador_inactivo)
        ]

        AD.registrar_fin(self.agenda, AD.TipoDirector.PRODUCCION, self.reloj.time())
        self.reloj.avanzar(100)

        toca, _ = AD.toca_ejecutar(self.agenda, AD.TipoDirector.PRODUCCION, self.reloj.time())
        self.assertFalse(toca)


class TestAutorreparacionAprendida(unittest.TestCase):
    """Tests de aprendizaje de causas repetidas."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.tempdir = tempfile.mkdtemp()
        self.historial = os.path.join(self.tempdir, "reparaciones.jsonl")
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def test_aprender_y_detectar_causa_repetida(self):
        causa = "disco_lleno"
        arreglo = "limpiar_caches"

        # Primera vez
        AD.aprender_reparacion(causa, arreglo, self.historial)
        # Segunda vez
        AD.aprender_reparacion(causa, arreglo, self.historial)
        # Tercera vez (mismo arreglo)
        AD.aprender_reparacion(causa, arreglo, self.historial)

        repetidas = AD.causas_repetidas(self.historial, min_repeticiones=3)
        self.assertIn(causa, repetidas)

    def test_causa_no_repetida_suficiente_no_aparece(self):
        AD.aprender_reparacion("error_red", "reintentar", self.historial)
        AD.aprender_reparacion("error_red", "reintentar", self.historial)
        # Solo 2 veces, min_repeticiones=3
        repetidas = AD.causas_repetidas(self.historial, min_repeticiones=3)
        self.assertNotIn("error_red", repetidas)

    def test_proponer_arreglo_mas_frecuente(self):
        AD.aprender_reparacion("disco_lleno", "limpiar_caches", self.historial)
        AD.aprender_reparacion("disco_lleno", "limpiar_caches", self.historial)
        AD.aprender_reparacion("disco_lleno", "borrar_logs", self.historial)

        propuesto = AD.proponer_arreglo_fondo("disco_lleno", self.historial)
        self.assertEqual(propuesto, "limpiar_caches")

    def test_proponer_arreglo_fondo(self):
        AD.aprender_reparacion("disco_lleno", "limpiar_caches", self.historial)
        AD.aprender_reparacion("disco_lleno", "limpiar_caches", self.historial)
        AD.aprender_reparacion("disco_lleno", "borrar_logs", self.historial)

        propuesto = AD.proponer_arreglo_fondo("disco_lleno", self.historial)
        self.assertEqual(propuesto, "limpiar_caches")

    def test_adelantar_comprobacion_si_causa_repetida(self):
        causa = "servicio_caido"
        arreglo = "relanzar_servicio"

        # Simular causa repetida en historial
        for _ in range(3):
            AD.aprender_reparacion(causa, arreglo, self.historial)

        # Estado del director con esa causa
        self.agenda.estados[AD.TipoDirector.SUPERVISORES].ultima_causa = causa
        self.agenda.estados[AD.TipoDirector.SUPERVISORES].proxima_programada = self.reloj.time() + 3600

        adelantado = AD.adelantar_comprobacion(self.agenda, AD.TipoDirector.SUPERVISORES, causa, self.reloj.time())
        self.assertTrue(adelantado)
        self.assertAlmostEqual(
            self.agenda.estados[AD.TipoDirector.SUPERVISORES].proxima_programada,
            self.reloj.time() + 60,
            delta=1
        )


class TestMedidorHonesto(unittest.TestCase):
    """Tests del medidor honesto (última actividad real y próxima programada)."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())

    def test_medidor_incluye_todos_los_directores(self):
        medidor = AD.medidor_honesto(self.agenda, self.reloj.time())
        self.assertEqual(len(medidor), len(AD.TipoDirector))
        for tipo in AD.TipoDirector:
            self.assertIn(tipo.value, medidor)

    def test_medidor_muestra_nunca_si_sin_actividad(self):
        medidor = AD.medidor_honesto(self.agenda, self.reloj.time())
        for datos in medidor.values():
            self.assertEqual(datos["ultima_actividad_real_h"], "nunca")
            self.assertEqual(datos["proxima_programada_h"], "—")

    def test_medidor_actualiza_tras_ejecucion(self):
        AD.registrar_inicio(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time())
        AD.registrar_fin(self.agenda, AD.TipoDirector.PRESIDENTE, self.reloj.time(),
                         causa="test", arreglo="ok", actividad_real=True)

        medidor = AD.medidor_honesto(self.agenda, self.reloj.time())
        datos = medidor[AD.TipoDirector.PRESIDENTE.value]
        self.assertNotEqual(datos["ultima_actividad_real_h"], "nunca")
        self.assertEqual(datos["ultima_causa"], "test")
        self.assertEqual(datos["ultimo_arreglo"], "ok")
        self.assertNotEqual(datos["proxima_programada_h"], "—")


class TestPersistencia(unittest.TestCase):
    """Tests de guardado y carga de estado."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.tempdir = tempfile.mkdtemp()
        self.estado_path = os.path.join(self.tempdir, "agenda-directores.json")
        # Parchear la constante
        self.original_estado = AD.AGENDA_ESTADO
        AD.AGENDA_ESTADO = self.estado_path

    def tearDown(self):
        AD.AGENDA_ESTADO = self.original_estado
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def test_guardar_y_cargar_estado(self):
        agenda = AD.crear_agenda_defecto()
        reloj = RelojSimulado()

        AD.registrar_fin(agenda, AD.TipoDirector.PRESIDENTE, reloj.time(),
                         causa="prueba", arreglo="hecho")
        AD.guardar_estado(agenda)

        # Nueva agenda, cargar
        agenda2 = AD.crear_agenda_defecto()
        agenda2 = AD.cargar_estado(agenda2)

        estado = agenda2.estados[AD.TipoDirector.PRESIDENTE]
        self.assertEqual(estado.ultima_causa, "prueba")
        self.assertEqual(estado.ultimo_arreglo, "hecho")
        self.assertGreater(estado.ultima_ejecucion, 0)


class TestPasoGobernador(unittest.TestCase):
    """Test de integración con el gobernador (simulado)."""

    def setUp(self):
        self.reloj = RelojSimulado()
        self.tempdir = tempfile.mkdtemp()
        self.estado_path = os.path.join(self.tempdir, "agenda-directores.json")
        self.original_estado = AD.AGENDA_ESTADO
        AD.AGENDA_ESTADO = self.estado_path
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())
        self.lanzados = []

    def tearDown(self):
        AD.AGENDA_ESTADO = self.original_estado
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def lanzar_simulado(self, tipo: AD.TipoDirector):
        self.lanzados.append(tipo)
        # Simular que termina bien
        AD.registrar_fin(self.agenda, tipo, self.reloj.time(), actividad_real=True)
        AD.guardar_estado(self.agenda)

    def test_gobernador_lanza_uno_por_paso(self):
        # Varios listos
        for tipo in (AD.TipoDirector.PRESIDENTE, AD.TipoDirector.PRODUCCION, AD.TipoDirector.CAPACIDAD):
            self.agenda.estados[tipo].ultima_ejecucion = self.reloj.time() - 10000

        lanzados = AD.paso_gobernador(self.agenda, self.reloj.time(), self.lanzar_simulado)
        self.assertEqual(len(lanzados), 1)
        self.assertEqual(lanzados[0], AD.TipoDirector.CAPACIDAD.value)  # mayor prioridad

    def test_gobernador_no_lanza_si_reactivador_en_marcha(self):
        self.agenda.reactivador_en_marcha = True
        self.agenda.estados[AD.TipoDirector.PRODUCCION].ultima_ejecucion = self.reloj.time() - 10000

        lanzados = AD.paso_gobernador(self.agenda, self.reloj.time(), self.lanzar_simulado)
        self.assertEqual(len(lanzados), 0)


class TestDiagnosticoReactivador(unittest.TestCase):
    """Test del diagnóstico de por qué no corrió el reactivador."""

    def setUp(self):
        self.reloj = RelojSimulado(1000000.0)
        self.agenda = AD.crear_agenda_defecto(self.reloj.time())

    def test_nunca_ejecutado(self):
        diag = AD.diagnosticar_reactivador(self.agenda, self.reloj.time(), 0.0)
        self.assertIn("nunca se ha ejecutado", diag)

    def test_aun_no_toca_por_ritmo(self):
        self.agenda.estados[AD.TipoDirector.REACTIVADOR].ultima_ejecucion = self.reloj.time() - 1000
        diag = AD.diagnosticar_reactivador(self.agenda, self.reloj.time(), self.reloj.time() - 1000)
        self.assertIn("Aún no toca", diag)

    def test_en_ejecucion_colgada(self):
        self.agenda.estados[AD.TipoDirector.REACTIVADOR].en_ejecucion = True
        self.agenda.estados[AD.TipoDirector.REACTIVADOR].ultima_ejecucion = self.reloj.time() - 10000
        diag = AD.diagnosticar_reactivador(self.agenda, self.reloj.time(), self.reloj.time() - 10000)
        self.assertIn("en ejecución", diag)

    def test_reactivador_en_marcha_bloquea(self):
        self.agenda.reactivador_en_marcha = True
        self.agenda.estados[AD.TipoDirector.REACTIVADOR].ultima_ejecucion = self.reloj.time() - 10000
        diag = AD.diagnosticar_reactivador(self.agenda, self.reloj.time(), self.reloj.time() - 10000)
        self.assertIn("reactivador en marcha", diag)


class TestIntegracionHistorialEventos(unittest.TestCase):
    """Tests de integración con historial_eventos.py."""

    def setUp(self):
        self.tempdir = tempfile.mkdtemp()
        self.historial_dir = os.path.join(self.tempdir, "historial-eventos")
        os.makedirs(os.path.join(self.historial_dir, "partes"), exist_ok=True)

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def test_normalizar_causa_sin_historial_eventos(self):
        """Test que normalizar_causa funciona aunque historial_eventos no esté disponible."""
        # Sin importar historial_eventos, usa el fallback interno
        causa = AD.normalizar_causa("Error en rama ola/TG1-123 commit abcdef123456")
        self.assertIn("ola/…", causa)
        self.assertIn("#", causa)
        self.assertIn("n", causa.lower())

    def test_detectar_causas_repetidas_historial_vacio(self):
        """Test con carpeta de historial vacía."""
        causas = AD.detectar_causas_repetidas_historial(self.historial_dir)
        self.assertEqual(causas, [])

    def test_registrar_reparacion_en_ambos_sin_director_chat(self):
        """Test que registrar_reparacion_en_ambos no falla sin director_chat."""
        # Solo verifica que no lanza excepción
        AD.registrar_reparacion_en_ambos("test_causa", "test_arreglo",
                                         historial_local=os.path.join(self.tempdir, "reparaciones.jsonl"))
        # Verificar que se escribió en el archivo local
        with open(os.path.join(self.tempdir, "reparaciones.jsonl"), encoding="utf-8") as f:
            lineas = f.readlines()
        self.assertEqual(len(lineas), 1)
        import json
        entrada = json.loads(lineas[0])
        self.assertEqual(entrada["causa"], "test_causa")
        self.assertEqual(entrada["arreglo"], "test_arreglo")


if __name__ == "__main__":
    unittest.main()