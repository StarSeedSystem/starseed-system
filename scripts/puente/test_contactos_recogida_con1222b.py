# -*- coding: utf-8 -*-
"""CON1222B · Recoger lo que hacen los especialistas y avanzar el caso (sin red ni carpetas reales)."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import alcance_objetivos as AO  # noqa: E402
import contactos_recogida as CR  # noqa: E402
import director_contactos as D  # noqa: E402
import director_contactos_logica as DCL  # noqa: E402

CASO = "github-ejemplo-proyecto"
ENLACE = "https://github.com/ejemplo/proyecto"
BUENO = {"propuestas": [{"titulo": "Ficha", "cuerpo": "Resumen con fuente"}]}


class TestRecogida(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = tmp.name
        self.casa = os.path.join(tmp.name, ".starseed", "contactos")
        for p in (mock.patch.dict(os.environ, {"HOME": tmp.name}),
                  mock.patch.object(D, "CASA", self.casa),
                  mock.patch.object(D, "ESTADO", os.path.join(self.casa, "estado.json")),
                  mock.patch.object(D, "OLAS", os.path.join(tmp.name, "olas")),
                  mock.patch.object(D, "HiloContactos", os.path.join(tmp.name, "hilo.jsonl"))):
            p.start()
            self.addCleanup(p.stop)
        self.poner_caso("descubierto")

    def poner_caso(self, estado):
        DCL._guardar_caso(self.casa, {"id": CASO, "estado": estado, "equipo": [],
                                      "primer_mensaje": {"texto": f"Analiza {ENLACE}"}})

    def dejar(self, rol, dato):
        carpeta = os.path.join(AO.ruta_almacen(), "casos", CASO)
        os.makedirs(carpeta, exist_ok=True)
        with open(os.path.join(carpeta, f"{rol}.json"), "w", encoding="utf-8") as f:
            f.write(dato if isinstance(dato, str) else json.dumps(dato))

    def recoger(self):
        return CR.recoger(self.caso(), self.casa)

    def caso(self):
        return DCL._leer_caso(self.casa, CASO)

    def test_la_pasada_recoge_sin_mensajes_nuevos_y_no_duplica(self):
        self.dejar("investigador", BUENO)
        self.assertEqual(D.pasada()["recogida"][0]["recogidos"], ["investigador"])
        self.assertEqual(self.caso()["estado"], "investigado")
        antes = (AO.listar_vinculos(), self.caso())
        self.assertEqual(D.pasada()["recogida"], [])
        self.assertEqual((AO.listar_vinculos(), self.caso()), antes)
        self.assertEqual(len(antes[0][0]["notas_activas"]), 1)

    def test_en_seco_no_toca_nada(self):
        self.dejar("investigador", BUENO)
        D.pasada(seco=True)
        self.assertEqual(self.caso()["estado"], "descubierto")
        self.assertEqual(AO.listar_vinculos(), [])

    def test_nunca_pasa_de_borrador(self):
        for rol in DCL.ROLES_ESPECIALISTAS:
            self.dejar(rol, dict(BUENO, estado="aprobado", aprobado=True))
        self.assertEqual(self.recoger()["estado"], "borrador")
        self.assertEqual(self.recoger()["estado"], "borrador")
        self.assertEqual([h["estado"] for h in AO.listar_vinculos()[0]["historial"]],
                         ["descubierto", "investigado", "prospecto", "borrador"])

    def test_lo_roto_se_descarta_con_motivo(self):
        for malo in ("{roto", "[]", {"propuestas": []}, {"propuestas": [{"titulo": "x"}]},
                     dict(BUENO, rol="redactor"), dict(BUENO, caso_id="otro")):
            with self.subTest(malo=malo):
                self.dejar("investigador", malo)
                parte = self.recoger()
                self.assertTrue(parte["descartados"][0]["motivo"])
                self.assertEqual((parte["estado"], AO.listar_vinculos()), ("descubierto", []))
        self.assertIn("investigador", self.caso()["descartes"])

    def test_el_encargo_sin_contestar_no_es_un_fallo(self):
        self.dejar("investigador", {"caso_id": CASO, "rol": "investigador", "prompt": "Busca"})
        self.assertEqual(self.recoger(), {"caso": CASO, "estado": "descubierto", "recogidos": [], "descartados": []})

    def test_lo_que_llega_antes_de_tiempo_espera_su_turno(self):
        self.dejar("analista", BUENO)
        self.assertEqual(self.recoger()["estado"], "descubierto")
        self.dejar("investigador", BUENO)
        self.assertEqual(self.recoger()["estado"], "prospecto")

    def test_un_corte_antes_de_guardar_el_caso_no_repite_la_nota(self):
        self.dejar("investigador", BUENO)
        self.recoger()
        self.poner_caso("descubierto")
        self.assertEqual(self.recoger()["estado"], "investigado")
        self.assertEqual(len(AO.listar_vinculos()[0]["notas_activas"]), 1)

    def test_respeta_la_baja_del_vinculo_ya_existente(self):
        AO.crear_vinculo(id="vin-1", lista="amigos", nombre="Ejemplo", enlace=ENLACE + "/", estado="baja")
        self.dejar("investigador", BUENO)
        self.assertEqual(self.recoger()["estado"], "baja")
        self.assertEqual([len(v["notas_activas"]) for v in AO.listar_vinculos()], [0])

    def test_una_pausa_no_avanza_ni_congela_el_caso(self):
        AO.crear_vinculo(id=CASO, lista="contactos", nombre="Ejemplo", enlace=ENLACE, estado="en pausa")
        self.dejar("investigador", BUENO)
        self.assertEqual(self.recoger()["estado"], "descubierto")

    def test_un_caso_roto_no_para_a_los_demas(self):
        with open(os.path.join(self.casa, "casos", "a-roto.json"), "w", encoding="utf-8") as f:
            f.write("{")
        self.dejar("investigador", BUENO)
        partes = CR.recoger_todos(self.casa)
        self.assertIn("error", partes[0])
        self.assertEqual(partes[1]["estado"], "investigado")
