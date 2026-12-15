#!/usr/bin/env python3
"""Pruebas de la lógica pura para decidir qué apps/servicios cerrar (TAREA RUS1214A)."""
import unittest
import ociosos_logica as O


class DecidirCierres(unittest.TestCase):
    def setUp(self):
        self.ahora = 1700000000.0
        self.tareas_pendientes = {}
        self.minutos_gracia = 20

    def test_personal_mantiene(self):
        """Un servicio abierto por 'persona' nunca se cierra."""
        servicios = [{
            "id": "app1",
            "nombre": "App Test",
            "abierto_por": "persona",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699990000.0,
            "sin_creditos": True,
            "protegido": False,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Lo abriste tú; no se cierra solo.")

    def test_protegido_mantiene(self):
        """Un servicio protegido nunca se cierra."""
        servicios = [{
            "id": "app2",
            "nombre": "App Protegido",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699900000.0,
            "sin_creditos": True,
            "protegido": True,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Servicio protegido.")

    def test_tareas_pendientes_mantiene(self):
        """Un servicio con tareas pendientes se mantiene."""
        servicios = [{
            "id": "app3",
            "nombre": "App con tareas",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699900000.0,
            "sin_creditos": False,
            "protegido": False,
        }]
        tareas_pendientes = {"app3": 3}
        resultado = O.decidir_cierres(servicios, self.ahora, tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Tiene tareas pendientes.")

    def test_sin_creditos_cierra(self):
        """Un servicio sin créditos se cierra (si no hay persona ni protección)."""
        servicios = [{
            "id": "app4",
            "nombre": "App sin créditos",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699999000.0,
            "ultimo_uso": 1699999000.0,
            "sin_creditos": True,
            "protegido": False,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "cerrar")
        self.assertEqual(resultado[0]["motivo"], "Sin créditos: no sirve mantenerlo abierto.")

    def test_metagenesis_nunca_se_cierra(self):
        """El servicio con id 'metagenesis' nunca se cierra."""
        servicios = [{
            "id": "metagenesis",
            "nombre": "MetaGenesis",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699900000.0,
            "sin_creditos": True,
            "protegido": False,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")

    def test_genesis_nunca_se_cierra(self):
        """El servicio con id 'genesis' nunca se cierra."""
        servicios = [{
            "id": "genesis",
            "nombre": "Genesis",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699900000.0,
            "sin_creditos": True,
            "protegido": False,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")

    def test_datos_incompletos_mantiene(self):
        """Un servicio con datos mal formados se mantiene."""
        servicios = [{"id": "app5"}]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Datos incompletos; no se toca.")

    def test_cierra_por_minutos_gracia(self):
        """Se cierra si pasaron más de minutos_gracia desde el último uso (o apertura si no hay uso)."""
        servicios = [{
            "id": "app6",
            "nombre": "App inactivo",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1699900000.0,
            "sin_creditos": False,
            "protegido": False,
        }]
        ahora = 1699920000.0  # 20000 segundos después (más de 20 minutos)
        resultado = O.decidir_cierres(servicios, ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "cerrar")
        self.assertEqual(resultado[0]["motivo"], "Sin uso en 20000 segundos (> 1200s gracia).")

    def test_no_cierra_por_minutos_gracia(self):
        """No se cierra si no pasaron minutos_gracia desde el último uso."""
        servicios = [{
            "id": "app7",
            "nombre": "App reciente",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699999000.0,
            "ultimo_uso": 1699999900.0,
            "sin_creditos": False,
            "protegido": False,
        }]
        # 100 segundos desde último uso, 10 minutos desde apertura
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Último uso reciente; no se cierra.")

    def test_ultimo_uso_none_usa_abierto_desde(self):
        """Si último_uso es None, se usa abierto_desde para calcular inactividad."""
        servicios = [{
            "id": "app8",
            "nombre": "App sin uso",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": None,
            "sin_creditos": False,
            "protegido": False,
        }]
        ahora = 1699920000.0  # 20000 segundos desde apertura
        resultado = O.decidir_cierres(servicios, ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "cerrar")

    def test_persona_gana_a_sin_creditos(self):
        """La regla de 'persona' tiene prioridad sobre 'sin_creditos'."""
        servicios = [{
            "id": "app9",
            "nombre": "App con persona",
            "abierto_por": "persona",
            "abierto_desde": 1699000000.0,
            "ultimo_uso": None,
            "sin_creditos": True,
            "protegido": True,
        }]
        resultado = O.decidir_cierres(servicios, self.ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Lo abriste tú; no se cierra solo.")

    def test_pendiente_gana_a_sin_uso(self):
        """La regla de tareas pendientes tiene prioridad sobre inactividad."""
        servicios = [{
            "id": "app10",
            "nombre": "App con tareas",
            "abierto_por": "metagenesis",
            "abierto_desde": 1699900000.0,
            "ultimo_uso": 1690000000.0,  # Hace mucho tiempo
            "sin_creditos": False,
            "protegido": False,
        }]
        tareas_pendientes = {"app10": 5}
        resultado = O.decidir_cierres(servicios, self.ahora, tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["accion"], "mantener")
        self.assertEqual(resultado[0]["motivo"], "Tiene tareas pendientes.")

    def test_orden_de_entrada_se_preserva(self):
        """El resultado viene en el mismo orden que la entrada."""
        servicios = [
            {"id": "z", "nombre": "Z", "abierto_por": "metagenesis", "abierto_desde": 1699900000.0,
             "ultimo_uso": 1699999000.0, "sin_creditos": False, "protegido": False},
            {"id": "a", "nombre": "A", "abierto_por": "metagenesis", "abierto_desde": 1699900000.0,
             "ultimo_uso": 1699999000.0, "sin_creditos": False, "protegido": False},
        ]
        ahora = 1699000000.0  # Hace mucho tiempo
        resultado = O.decidir_cierres(servicios, ahora, self.tareas_pendientes, self.minutos_gracia)
        self.assertEqual(resultado[0]["id"], "z")
        self.assertEqual(resultado[1]["id"], "a")


if __name__ == "__main__":
    unittest.main()