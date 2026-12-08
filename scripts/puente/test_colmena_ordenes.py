# -*- coding: utf-8 -*-
"""Pruebas de las órdenes de COL1012A: desconectar y contenedor.

Se prueban las órdenes firmadas y la validación de argumentos.
"""
import os
import sys
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import nodo_metagenesis_logica as L  # noqa: E402
import nodo_metagenesis_bus as B  # noqa: E402

SECRETO = "s" * 48  # secreto de PRUEBA
T0 = 1_791_640_000.0  # 2026-10-10 ~11:46 UTC


def orden_firmada(accion, para="lider", t=T0, args=None, nonce="nonce-prueba-0001", secreto=SECRETO):
    """Crea una orden firmada para pruebas."""
    o = {"v": "1", "accion": accion, "para": para, "t": B.iso(t), "nonce": nonce, "por": "prueba", "args": args or {}}
    o["firma"] = L.firmar(o, secreto)
    return o


class TestColmenaOrders(unittest.TestCase):
    def test_desconectar_valida(self):
        """Orden válida de desconectar a un nodo concreto."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("desconectar", para=nodo_id, args={})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertTrue(válido, motivo)

    def test_contenedor_valida_activo_true(self):
        """Orden válida de contenedor con activo=True y trabajadores=2."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("contenedor", para=nodo_id, args={"activo": True, "trabajadores": 2})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertTrue(válido, motivo)

    def test_contenedor_valida_activo_false(self):
        """Orden válida de contenedor con activo=False (sin trabajadores)."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("contenedor", para=nodo_id, args={"activo": False})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertTrue(válido, motivo)

    def test_contenedor_sin_activo(self):
        """contenedor sin el argumento activo debe fallar."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("contenedor", para=nodo_id, args={"trabajadores": 2})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("falta argumento: activo", motivo)

    def test_contenedor_trabajadores_con_activo_false(self):
        """contenedor con activos=False y trabajadores debe fallar."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("contenedor", para=nodo_id, args={"activo": False, "trabajadores": 2})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("trabajadores solo se permite si activo es True", motivo)

    def test_contenedor_trabajadores_5(self):
        """contenedor con trabajadores=5 debe fallar."""
        nodo_id = "mac-aaaaaa"
        o = orden_firmada("contenedor", para=nodo_id, args={"activo": True, "trabajadores": 5})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("trabajadores fuera de 1–4", motivo)

    def test_desconectar_a_todos(self):
        """desconectar a «todos» debe fallar."""
        o = orden_firmada("desconectar", para="todos", args={})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_desconectar_a_lider(self):
        """desconectar a «lider» debe fallar."""
        o = orden_firmada("desconectar", para="lider", args={})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_desconectar_a_medio_generico(self):
        """desconectar a un medio genérico (ej. mac) debe fallar."""
        o = orden_firmada("desconectar", para="mac", args={})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_contenedor_a_lider(self):
        """contenedor a «lider» debe fallar: solo va a un nodo concreto."""
        o = orden_firmada("contenedor", para="lider", args={"activo": True, "trabajadores": 2})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_contenedor_a_todos(self):
        """contenedor a «todos» debe fallar: no se puede apagar el contenedor de medio mundo."""
        o = orden_firmada("contenedor", para="todos", args={"activo": False})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_contenedor_a_medio_generico(self):
        """contenedor a un medio genérico (ej. mac) debe fallar."""
        o = orden_firmada("contenedor", para="mac", args={"activo": True, "trabajadores": 1})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("destino no válido: no se puede mandar a lider, todos o un medio genérico", motivo)

    def test_lista_blanca_de_las_dos_ordenes(self):
        """Las dos órdenes están en la lista blanca con su texto y sus argumentos exactos."""
        self.assertEqual(
            L.ACCIONES_ORDEN["desconectar"],
            {"texto": "Guardar el trabajo a medias de este aparato y pasarlo a otro contenedor", "args": ()})
        self.assertEqual(
            L.ACCIONES_ORDEN["contenedor"],
            {"texto": "Usar o dejar de usar este aparato como contenedor de agentes",
             "args": ("activo", "trabajadores")})

    def test_contenedor_activo_booleano(self):
        """`activo` debe ser booleano: un texto no enciende ni apaga el contenedor."""
        o = orden_firmada("contenedor", para="mac-aaaaaa", args={"activo": "sí"})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("activo debe ser booleano", motivo)

    def test_contenedor_trabajadores_booleano(self):
        """`trabajadores` es un número de agentes: un booleano no vale (mismo criterio que la web)."""
        o = orden_firmada("contenedor", para="mac-aaaaaa", args={"activo": True, "trabajadores": True})
        válido, motivo = L.validar_orden(o, SECRETO, T0, {})
        self.assertFalse(válido)
        self.assertIn("trabajadores fuera de 1–4", motivo)

    def test_es_entero_no_acepta_booleano(self):
        """`es_entero` separa el booleano del número: en Python `True` es un `int`."""
        self.assertTrue(L.es_entero(2))
        self.assertFalse(L.es_entero(True))
        self.assertFalse(L.es_entero(2.5))
        self.assertFalse(L.es_entero("2"))


if __name__ == "__main__":
    unittest.main()