#!/usr/bin/env python3
"""LIM0101A · la limpieza de cada nodo borra solo lo que se rehace y nunca un historial sin permiso."""
import gzip
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import limpieza_nodo as L  # noqa: E402


def base(casa, sesiones=2):
    carpeta = os.path.join(casa, ".local/share/opencode")
    os.makedirs(carpeta)
    db = os.path.join(carpeta, "opencode.db")
    c = sqlite3.connect(db)
    c.executescript("create table session(id,title,directory,tokens_input,time_created);"
                    "create table message(id,session_id,data);"
                    "create table part(id,session_id,message_id,time_created,data);")
    for i in range(sesiones):
        c.execute("insert into session values(?,?,?,?,?)", ("s%d" % i, "Tarea %d" % i, "/r", 10, i))
        c.execute("insert into message values(?,?,?)", ("m%d" % i, "s%d" % i, json.dumps(
            {"role": "user", "summary": {"diffs": ["x" * 5000]}})))
        c.execute("insert into part values(?,?,?,?,?)", ("p%d" % i, "s%d" % i, "m%d" % i, i,
                                                         json.dumps({"type": "text", "text": "hola %d" % i})))
        c.execute("insert into part values(?,?,?,?,?)", ("q%d" % i, "s%d" % i, "m%d" % i, i,
                                                         json.dumps({"type": "tool", "output": "y" * 5000})))
    c.commit()
    c.close()
    return db


class Puras(unittest.TestCase):
    def test_nivel(self):
        self.assertEqual([L.nivel(x, 100) for x in (50, 14, 9)], ["bien", "bajo", "aviso"])
        self.assertEqual(L.nivel(None, None), "bien")
        self.assertEqual(L.nivel(0, 100), "aviso")

    def test_snapshot_se_apaga_sin_perder_lo_demas_y_respeta_lo_elegido(self):
        texto, motivo = L.con_snapshot_apagado('{"provider": {"a": 1}}')
        self.assertEqual((json.loads(texto), motivo), ({"provider": {"a": 1}, "snapshot": False}, "apagado ahora"))
        self.assertEqual(L.con_snapshot_apagado('{"snapshot": true}'), (None, "encendido a mano"))
        self.assertEqual(L.con_snapshot_apagado('{"snapshot": false}'), (None, "ya apagado"))
        self.assertEqual(L.con_snapshot_apagado('{ // nota\n}'), (None, "ilegible"))

    def test_bibliotecas_solo_viejas_sin_usar_y_con_ese_nombre(self):
        b = "/tmp/.0123456789abcdef-00000000"
        entradas = [(b + ".so", 0), (b + ".node", 0), ("/tmp/.otra-cosa.so", 0),
                    ("/tmp/.fedcba9876543210-00000000.so", 99000)]
        self.assertEqual(L.bibliotecas_sueltas(entradas, {b + ".node"}, 100000), [b + ".so"])

    def test_historial_solo_con_permiso_explicito_y_cerrado(self):
        g = 4e9
        self.assertEqual(L.decidir_historial(1e9, True, False), "nada")
        for permiso in (None, False, "si", 1):
            self.assertEqual(L.decidir_historial(g, permiso, False), "proponer")
        self.assertEqual(L.decidir_historial(g, True, True), "esperar")
        self.assertEqual(L.decidir_historial(g, True, False), "resumir")

    def test_sin_saber_que_corre_se_da_por_en_marcha(self):
        self.assertTrue(L.en_marcha(L.OPENCODE, None))
        self.assertTrue(L.en_marcha(L.OPENCODE, ["node /opt/x/bin/opencode.exe run"]))
        self.assertTrue(L.en_marcha(L.OPENCODE, ["/usr/local/bin/opencode acp"]))
        self.assertFalse(L.en_marcha(L.OPENCODE, ["python3 limpiar.py", "vim opencode.db"]))


class ConDisco(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.casa = os.path.realpath(t.name)
        self.resumenes = os.path.join(self.casa, "resumenes")
        for nombre, valor in (("HISTORIAL_MAX_GB", 0.0), ("procesos", lambda: [])):
            p = mock.patch.object(L, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def historial(self, permitido=True, lineas=(), abiertos=(), **k):
        return L.historial(self.casa, permitido, list(lineas), resumenes=self.resumenes,
                           abiertos_fn=lambda: set(abiertos), **k)

    def test_resume_comprueba_y_borra(self):
        db = base(self.casa)
        r = self.historial()
        self.assertEqual((r["accion"], r["resumen"]["conversaciones"], r["resumen"]["textos"]), ("resumir", 2, 2))
        self.assertFalse(os.path.exists(db))
        with gzip.open(r["resumen"]["ruta"], "rt", encoding="utf-8") as f:
            primera = json.loads(f.readline())
        self.assertEqual((primera["title"], primera["textos"][0]["rol"], primera["textos"][0]["texto"]),
                         ("Tarea 0", "user", "hola 0"))
        self.assertEqual(os.stat(r["resumen"]["ruta"]).st_mode & 0o077, 0)

    def test_sin_permiso_simulando_o_en_uso_no_borra(self):
        db = base(self.casa)
        self.assertEqual(self.historial(permitido=None)["accion"], "proponer")
        self.assertEqual(self.historial(lineas=["/usr/bin/opencode run x"])["accion"], "esperar")
        self.assertEqual(self.historial(simular=True)["accion"], "resumir")
        self.assertEqual(self.historial(abiertos=[db])["accion"], "esperar")
        self.assertTrue(os.path.exists(db))
        self.assertEqual(os.listdir(self.resumenes), [])

    def test_si_el_resumen_falla_el_original_se_queda(self):
        db = base(self.casa)
        with mock.patch.object(L, "resumir", side_effect=RuntimeError("no cuadra")):
            self.assertEqual(self.historial()["accion"], "fallo")
        with open(db, "wb") as f:
            f.write(b"esto no es una base" * 100)
        self.assertEqual(self.historial()["accion"], "fallo")
        self.assertTrue(os.path.exists(db))

    def test_prevenir_crea_completa_y_no_toca_a_quien_no_usa_opencode(self):
        self.assertIsNone(L.prevenir(self.casa))
        os.makedirs(os.path.join(self.casa, ".local/share/opencode"))
        ruta = os.path.join(self.casa, ".config/opencode/opencode.json")
        L.prevenir(self.casa, simular=True)
        self.assertFalse(os.path.exists(ruta))
        self.assertEqual(L.prevenir(self.casa), "apagado ahora")
        with open(ruta, encoding="utf-8") as f:
            self.assertIs(json.load(f)["snapshot"], False)
        self.assertEqual(L.prevenir(self.casa), "ya apagado")

    def test_el_aviso_dice_lo_que_ocupa(self):
        t = L.texto_aviso("ss-a1", 5e9, 96e9, [("/srv", 6e9)], [{"ruta": "/x.db", "gb": 12.6, "accion": "proponer"}])
        self.assertIn("5.0 GB de 96", t)
        self.assertIn("/srv: 6.0 GB", t)
        self.assertIn("12.6 GB", t)


class Plantillas(unittest.TestCase):
    def test_las_configuraciones_de_los_nodos_llevan_las_copias_apagadas(self):
        raiz = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
        for rel in ("deploy/nube/opencode.json", "deploy/hf-space/opencode.json"):
            with open(os.path.join(raiz, rel), encoding="utf-8") as f:
                self.assertIs(json.load(f).get("snapshot"), False, rel)


if __name__ == "__main__":
    unittest.main()
