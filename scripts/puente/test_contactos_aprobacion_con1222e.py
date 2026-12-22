#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CON1222E · Puerta única de aprobación con huella. Sin red ni carpetas reales."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(__file__))

import alcance_aprobacion
import contactos_aprobacion as puerta
import peticiones_alcance

DUENA = puerta.Autor("100")
AYUDA = puerta.Autor("200")
MENSAJE = ("Hola, te escribo por StarSeed.", "Persona Inventada", "correo")


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.registro = self.tmp / "aprobaciones.jsonl"
        parche = patch.object(alcance_aprobacion, "_ruta_registro", lambda: self.registro)
        parche.start()
        self.addCleanup(parche.stop)

    def decidir(self, accion, autor=DUENA, mensaje=MENSAJE, aprobadores=(), medio="telegram"):
        canales = {"contactos": {"aprobadores": list(aprobadores)}}
        return puerta.decidir(accion, *mensaje, autor, medio,
                              canales=canales, duenas={"telegram:100"})


class QuienAprueba(Base):
    def test_lista_vacia_solo_la_persona_duena(self):
        self.assertFalse(self.decidir("aprobar", AYUDA)["ok"])
        self.assertFalse(puerta.aprobada(*MENSAJE))
        self.assertTrue(self.decidir("aprobar")["ok"])
        self.assertTrue(puerta.aprobada(*MENSAJE))

    def test_quien_esta_en_aprobadores_aprueba_solo_por_su_medio(self):
        lista = ["telegram:200"]
        self.assertFalse(self.decidir("aprobar", AYUDA, aprobadores=lista, medio="hermes")["ok"])
        self.assertTrue(self.decidir("aprobar", AYUDA, aprobadores=lista)["ok"])

    def test_agente_reenvio_cita_o_nombre_no_aprueban(self):
        for autor in (puerta.Autor("100", agente=True), puerta.Autor("100", reenviado=True),
                      puerta.Autor("100", citado=True), puerta.Autor(""), "100"):
            for accion in ("aprobar", "editar", "rechazar"):
                self.assertFalse(self.decidir(accion, autor)["ok"], (accion, autor))
        self.assertFalse(self.registro.exists())


class Huella(Base):
    def test_cambiar_texto_destinatario_o_canal_pide_otra_aprobacion(self):
        self.decidir("aprobar")
        texto, destinatario, canal = MENSAJE
        self.assertFalse(puerta.aprobada(texto + ".", destinatario, canal))
        self.assertFalse(puerta.aprobada(texto, "Otra", canal))
        self.assertFalse(puerta.aprobada(texto, destinatario, "formulario"))

    def test_editar_anula_la_huella_anterior_y_no_aprueba_la_nueva(self):
        self.decidir("aprobar")
        nuevo = ("Texto nuevo.",) + MENSAJE[1:]
        self.assertTrue(self.decidir("editar", mensaje=nuevo)["ok"])
        self.assertFalse(puerta.aprobada(*MENSAJE))
        self.assertFalse(puerta.aprobada(*nuevo))

    def test_rechazar_anula_y_una_accion_desconocida_no_hace_nada(self):
        self.decidir("aprobar")
        self.assertFalse(self.decidir("enviar")["ok"])
        self.assertTrue(puerta.aprobada(*MENSAJE))
        self.decidir("rechazar")
        self.assertFalse(puerta.aprobada(*MENSAJE))

    def test_el_registro_no_guarda_datos_de_la_persona(self):
        self.decidir("aprobar")
        contenido = self.registro.read_text(encoding="utf-8")
        for dato in MENSAJE:
            self.assertNotIn(dato, contenido)


class Adaptador(Base):
    def test_alcance_solo_se_aprueba_por_la_puerta_y_con_la_huella_vista(self):
        with patch.object(peticiones_alcance, "PENDIENTES_FILE", self.tmp / "p.json"), \
             patch.object(peticiones_alcance, "METODOS_DIR", self.tmp / "m"):
            pid = peticiones_alcance.registrar_alcance("t", "Persona", "https://ejemplo.org")
            peticiones_alcance.actualizar_alcance(pid, mensaje_borrador="Borrador.")
            vista = puerta.huella("Borrador.", "Persona", "https://ejemplo.org")
            args = {"canales": {}, "duenas": {"telegram:100"}}
            self.assertFalse(puerta.aprobar_alcance(pid, vista, AYUDA, "telegram", **args)["ok"])
            self.assertFalse(puerta.aprobar_alcance(pid, "vieja", DUENA, "telegram", **args)["ok"])
            self.assertFalse(peticiones_alcance.obtener_por_id(pid)["aprobado"])
            self.assertTrue(puerta.aprobar_alcance(pid, vista, DUENA, "telegram", **args)["ok"])
            self.assertTrue(peticiones_alcance.obtener_por_id(pid)["aprobado"])


if __name__ == "__main__":
    unittest.main()
