# -*- coding: utf-8 -*-
"""Pruebas para la supervisión que se repara sola: fallos repetidos por pieza."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autocuracion_mando as A  # noqa: E402


class FallosRepetidos(unittest.TestCase):
    """Pruebas de la cuenta de fallos seguidos por pieza y alerta/reparación."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self._estado = A.ESTADO
        A.ESTADO = os.path.join(self.tmp, "autocuracion.json")
        self.avisos = []
        self.cola_autorreparacion = os.path.join(self.tmp, "cola-autorreparacion.json")
        # Parchear la ruta de la cola de autorreparación
        self._cola_orig = getattr(A, "COLA_AUTOREPARACION", None)
        A.COLA_AUTOREPARACION = self.cola_autorreparacion

    def tearDown(self):
        A.ESTADO = self._estado
        if self._cola_orig is not None:
            A.COLA_AUTOREPARACION = self._cola_orig
        elif hasattr(A, "COLA_AUTOREPARACION"):
            delattr(A, "COLA_AUTOREPARACION")

    def _revisar_con_fallo(self, pieza, error, ahora=100_000, sondas=None):
        """Ejecuta una pasada donde `pieza` falla con `error` (o None para éxito)."""
        if sondas is None:
            sondas = [True]

        def buscar_fn():
            if pieza == "buscar_capacidad" and error is not None:
                raise error
            return {"sumados": 0, "hechas": []}

        def traer_fn():
            if pieza == "traer_nube" and error is not None:
                raise error
            return True

        def asignar_fn():
            if pieza == "llenar_huecos" and error is not None:
                raise error
            return {"puede": False}, lambda: []

        def servicios_fn():
            if pieza == "servicios" and error is not None:
                raise error
            return {"estado": "ok", "detalle": ""}

        it = iter(sondas)
        return A.revisar(
            ahora=ahora,
            sondear_fn=lambda: next(it),
            reiniciar_fn=lambda: None,
            limpiar_fn=lambda ids: {"ok": True, "limpiados": list(ids)},
            libre_fn=lambda: 20.0,
            avisar_fn=self.avisos.append,
            dormir=lambda s: None,
            asignar_fn=asignar_fn,
            buscar_fn=buscar_fn,
            traer_fn=traer_fn,
            servicios_fn=servicios_fn,
            medidores_fn=lambda a: [],
            worktrees_fn=lambda: {},
            reparar_fn=lambda f: None,
            explabs_fn=lambda: None,
            relevo_fn=lambda: {},
            a1_fn=lambda: None,
            lider_fn=lambda: {"soy": True},
            forzar=False,
        )

    def test_primer_fallo_no_dispara_alerta(self):
        """El primer fallo de una pieza no dispara alerta ni cola de reparación."""
        e = self._revisar_con_fallo("buscar_capacidad", ValueError("fecha inválida"))
        # No debe haber aviso de "2 fallos seguidos"
        self.assertFalse(any("2 fallos seguidos" in a for a in self.avisos))
        # No debe crearse la cola de autorreparación
        self.assertFalse(os.path.exists(self.cola_autorreparacion))

    def test_segundo_fallo_mismo_tipo_dispara_alerta_y_cola(self):
        """El 2.º fallo seguido del mismo tipo en la misma pieza dispara alerta y cola."""
        # Primer fallo
        self._revisar_con_fallo("buscar_capacidad", ValueError("fecha inválida"), ahora=100_000)
        self.avisos.clear()
        # Segundo fallo (mismo tipo de error)
        e = self._revisar_con_fallo("buscar_capacidad", ValueError("otra fecha inválida"), ahora=200_000)
        # Debe haber aviso claro en el canal principal
        self.assertTrue(any("2 fallos seguidos" in a and "buscar_capacidad" in a for a in self.avisos))
        # Debe crearse la cola de autorreparación con el traceback, archivo y modelo
        self.assertTrue(os.path.exists(self.cola_autorreparacion))
        with open(self.cola_autorreparacion, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual(cola["ola"], "autorreparacion")
        self.assertEqual(len(cola["tareas"]), 1)
        tarea = cola["tareas"][0]
        self.assertIn("buscar_capacidad", tarea["titulo"])
        self.assertIn("ValueError", tarea["prompt"])
        self.assertEqual(tarea["modelo"], "agy/gemini-4-neon-medium")
        self.assertIn("autocuracion_mando.py", tarea["archivos"])

    def test_tercer_fallo_no_duplica_cola(self):
        """El 3.er fallo seguido no duplica la tarea en la cola."""
        self._revisar_con_fallo("buscar_capacidad", ValueError("fecha inválida"), ahora=100_000)
        self.avisos.clear()
        self._revisar_con_fallo("buscar_capacidad", ValueError("otra fecha inválida"), ahora=200_000)
        self.avisos.clear()
        # Tercer fallo
        e = self._revisar_con_fallo("buscar_capacidad", ValueError("tercera fecha inválida"), ahora=300_000)
        # La cola debe seguir teniendo una sola tarea
        with open(self.cola_autorreparacion, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual(len(cola["tareas"]), 1)

    def test_fallo_distinto_tipo_reinicia_cuenta(self):
        """Un fallo de tipo distinto reinicia la cuenta (no suma al anterior)."""
        self._revisar_con_fallo("buscar_capacidad", ValueError("fecha inválida"), ahora=100_000)
        self.avisos.clear()
        # Fallo distinto: NameError
        e = self._revisar_con_fallo("buscar_capacidad", NameError("CONSTANTE_INDEFINIDA"), ahora=200_000)
        # No debe disparar alerta de "2 fallos seguidos" porque el tipo cambió
        self.assertFalse(any("2 fallos seguidos" in a for a in self.avisos))

    def test_recuperacion_despues_de_fallos_avisa(self):
        """Cuando la pieza vuelve a funcionar tras fallos, avisa de recuperación."""
        self._revisar_con_fallo("buscar_capacidad", ValueError("fecha inválida"), ahora=100_000)
        self._revisar_con_fallo("buscar_capacidad", ValueError("otra fecha inválida"), ahora=200_000)
        self.avisos.clear()
        # Ahora funciona (sin error)
        e = self._revisar_con_fallo("buscar_capacidad", None, ahora=300_000)
        # Debe haber aviso de recuperación
        self.assertTrue(any("recuperada" in a and "buscar_capacidad" in a for a in self.avisos))

    def test_piezas_independientes(self):
        """Cada pieza lleva su propia cuenta de fallos (claves separadas en el estado)."""
        # Test directo de la función pura actualizar_fallos_seguidos
        estado = {}
        # Fallo en buscar_capacidad
        estado, cuenta, tipo, _ = A.actualizar_fallos_seguidos(estado, "buscar_capacidad", ValueError("fecha inválida"), 100_000)
        self.assertEqual(cuenta, 1)
        self.assertEqual(tipo, "ValueError")
        # Fallo en traer_nube
        estado, cuenta, tipo, _ = A.actualizar_fallos_seguidos(estado, "traer_nube", ValueError("fecha inválida"), 100_000)
        self.assertEqual(cuenta, 1)
        self.assertEqual(tipo, "ValueError")
        # Verificar claves separadas
        fallos = estado.get("fallos_seguidos", {})
        self.assertIn("buscar_capacidad|ValueError", fallos)
        self.assertIn("traer_nube|ValueError", fallos)
        self.assertEqual(fallos["buscar_capacidad|ValueError"]["cuenta"], 1)
        self.assertEqual(fallos["traer_nube|ValueError"]["cuenta"], 1)
        
        # Un fallo de tipo distinto en la misma pieza crea clave distinta
        estado, cuenta, tipo, _ = A.actualizar_fallos_seguidos(estado, "buscar_capacidad", NameError("CONSTANTE_INDEFINIDA"), 200_000)
        self.assertEqual(cuenta, 1)
        self.assertEqual(tipo, "NameError")
        fallos = estado.get("fallos_seguidos", {})
        self.assertIn("buscar_capacidad|NameError", fallos)
        self.assertEqual(fallos["buscar_capacidad|NameError"]["cuenta"], 1)
        # La clave original de ValueError debe seguir existiendo
        self.assertIn("buscar_capacidad|ValueError", fallos)
        
        # Éxito en buscar_capacidad limpia solo sus claves
        estado, cuenta, tipo, habia_fallos = A.actualizar_fallos_seguidos(estado, "buscar_capacidad", None, 300_000)
        self.assertTrue(habia_fallos)
        fallos = estado.get("fallos_seguidos", {})
        self.assertNotIn("buscar_capacidad|ValueError", fallos)
        self.assertNotIn("buscar_capacidad|NameError", fallos)
        # traer_nube no debe verse afectado
        self.assertIn("traer_nube|ValueError", fallos)


class ColaAutorreparacion(unittest.TestCase):
    """Pruebas de la estructura y persistencia de la cola de autorreparación."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self._estado = A.ESTADO
        A.ESTADO = os.path.join(self.tmp, "autocuracion.json")
        self.cola_autorreparacion = os.path.join(self.tmp, "cola-autorreparacion.json")
        self._cola_orig = getattr(A, "COLA_AUTOREPARACION", None)
        A.COLA_AUTOREPARACION = self.cola_autorreparacion

    def tearDown(self):
        A.ESTADO = self._estado
        if self._cola_orig is not None:
            A.COLA_AUTOREPARACION = self._cola_orig
        elif hasattr(A, "COLA_AUTOREPARACION"):
            delattr(A, "COLA_AUTOREPARACION")

    def test_cola_se_crea_con_estructura_correcta(self):
        """La cola se crea con ola 'autorreparacion' y tareas vacías si no hay fallos."""
        # Forzar creación de la cola vacía
        A._asegurar_cola_autorreparacion()
        self.assertTrue(os.path.exists(self.cola_autorreparacion))
        with open(self.cola_autorreparacion, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual(cola["ola"], "autorreparacion")
        self.assertEqual(cola["tareas"], [])

    def test_tarea_tiene_campos_requeridos(self):
        """Cada tarea de reparación tiene id, ola, titulo, archivos, depende, prompt, modelo."""
        A._asegurar_cola_autorreparacion()
        A._encolar_reparacion(
            pieza="buscar_capacidad",
            error=ValueError("test"),
            traceback_txt="Traceback...",
            archivo="autocuracion_mando.py",
        )
        with open(self.cola_autorreparacion, encoding="utf-8") as f:
            cola = json.load(f)
        tarea = cola["tareas"][0]
        self.assertIn("id", tarea)
        self.assertEqual(tarea["ola"], "autorreparacion")
        self.assertIn("titulo", tarea)
        self.assertIn("archivos", tarea)
        self.assertIn("depende", tarea)
        self.assertIn("prompt", tarea)
        self.assertEqual(tarea["modelo"], "agy/gemini-4-neon-medium")


if __name__ == "__main__":
    unittest.main()