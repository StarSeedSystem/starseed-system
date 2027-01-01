# -*- coding: utf-8 -*-
"""USV0101A · la revisión mensual de la USB: qué se propone, qué no se propone nunca y qué se borra."""
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import usb_sobras as S  # noqa: E402
import usb_viva as U  # noqa: E402

AHORA = 1_800_000_000.0


class Revision(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.viva, self.kit, self.local, self.mac = (os.path.join(self.tmp, x) for x in ("viva", "kit", "local", "mac"))
        for r in (self.viva + "/.starseed", self.kit, self.local, self.mac):
            os.makedirs(r)
        p = mock.patch("os.path.ismount", return_value=True)
        self.montada = p.start()
        self.addCleanup(p.stop)
        self.cfg = {"carpetas": [{"id": "notas", "origen": self.mac, "destino": "4-Otros/notas"}], "modelos": [{"archivo": "a.gguf"}], "drive": [{}]}
        self.huellas = []
        self.drive(["7-Google-Drive/P/vivo.txt"])
        self.poner(self.mac, "sigue.md")
        for rel in ("7-Google-Drive/P/vivo.txt", "4-Otros/notas/sigue.md"):
            self.poner(self.viva, rel)

    def poner(self, raiz, rel, texto="x", sha=False):
        ruta = os.path.join(raiz, rel)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w") as f:
            f.write(texto)
        os.utime(ruta, (AHORA - 9 * 86400,) * 2)
        if sha:
            self.huellas.append(("viva", rel, len(texto), 0, hashlib.sha256(texto.encode()).hexdigest(), 0))
        return ruta

    def drive(self, rutas, hace=0):
        U.escribir_json(os.path.join(self.viva, S.VISTOS_DRIVE), {"t": AHORA - hace, "rutas": rutas})

    def revisar(self, guardar=True):
        db = sqlite3.connect(os.path.join(self.viva, ".starseed", "huellas.sqlite3"))
        db.execute("drop table if exists h")
        db.execute("create table h (v text, r text, tam integer, m integer, sha text, visto real, primary key (v, r))")
        db.executemany("insert into h values (?,?,?,?,?,?)", self.huellas)
        db.commit()
        db.close()
        lista = S.revisar(self.cfg, self.viva, self.kit, AHORA)
        if guardar:
            U.escribir_json(os.path.join(self.local, S.LISTA), lista)
        return lista

    def rutas(self, lista):
        return sorted(a["rel"] for g in lista["grupos"] for a in g["archivos"])

    def aplicar(self):
        return S.aplicar(self.cfg, self.viva, self.kit, self.local, AHORA)

    def test_lista_lo_que_ya_no_esta_en_su_origen_y_no_borra_nada(self):
        sobran = [self.poner(self.viva, "7-Google-Drive/P/viejo.txt"), self.poner(self.viva, "4-Otros/notas/ida.md"), self.poner(self.kit, "Modelos-de-IA/b.gguf")]
        self.poner(self.kit, "Modelos-de-IA/a.gguf")
        lista = self.revisar()
        self.assertEqual(self.rutas(lista), ["4-Otros/notas/ida.md", "7-Google-Drive/P/viejo.txt", "Modelos-de-IA/b.gguf"])
        self.assertIsNone(self.aplicar())
        self.assertTrue(all(os.path.exists(r) for r in sobran))

    def test_lo_que_no_se_puede_comprobar_no_se_propone(self):
        self.poner(self.viva, "7-Google-Drive/P/viejo.txt")
        self.poner(self.viva, "4-Otros/notas/ida.md")
        self.drive(["7-Google-Drive/P/vivo.txt"], hace=4 * 86400)
        shutil.rmtree(self.mac)
        lista = self.revisar()
        self.assertEqual((lista["grupos"], lista["sin_mirar"]), ([], ["4-Otros/notas", "Google Drive"]))
        os.makedirs(self.mac)  # existe pero vacía: puede ser un disco sin conectar
        self.assertEqual(self.revisar()["grupos"], [])

    def test_nunca_propone_claves_guias_ni_lo_que_la_mac_usa_desde_la_usb(self):
        self.cfg["carpetas"].append({"id": "x", "origen": self.mac, "destino": "8-Archivo-de-la-Mac"})
        for rel in ("4-Otros/notas/.env", "4-Otros/notas/LEEME.txt", "8-Archivo-de-la-Mac/herramientas-en-uso/a", "8-Archivo-de-la-Mac/desde-mac/b", "4-Otros/notas/node_modules/c"):
            self.poner(self.viva, rel)
        self.poner(self.viva, "1-StarSeed-OS/repositorio.git/x")
        self.assertEqual(self.revisar()["grupos"], [])

    def test_el_mismo_nombre_con_otras_mayusculas_o_acentos_es_el_mismo_archivo(self):
        self.drive(["7-Google-Drive/P/vivo.txt", "7-Google-Drive/P/Canción.TXT"])
        self.poner(self.viva, "7-Google-Drive/P/cancio\u0301n.txt")
        self.assertEqual(self.revisar()["grupos"], [])

    def test_distingue_lo_movido_de_la_unica_copia(self):
        self.drive(["7-Google-Drive/P/vivo.txt", "7-Google-Drive/Q/movido.txt"])
        self.poner(self.viva, "7-Google-Drive/Q/movido.txt", "igual", sha=True)
        self.poner(self.viva, "7-Google-Drive/P/movido.txt", "igual", sha=True)
        self.poner(self.viva, "7-Google-Drive/P/unico.txt", "solo", sha=True)
        por = {g["otra_copia"]: [a["rel"] for a in g["archivos"]] for g in self.revisar()["grupos"]}
        self.assertEqual(por, {True: ["7-Google-Drive/P/movido.txt"], False: ["7-Google-Drive/P/unico.txt"]})

    def test_dos_sobrantes_iguales_no_se_cuentan_uno_al_otro_como_copia(self):
        for n in ("a", "b"):
            self.poner(self.viva, "4-Otros/notas/%s.md" % n, "igual", sha=True)
        self.assertEqual([g["otra_copia"] for g in self.revisar()["grupos"]], [False])

    def test_borra_solo_lo_aprobado_y_limpia_la_carpeta_vacia(self):
        va = self.poner(self.viva, "4-Otros/notas/sub/ida.md", "12345")
        se_queda = self.poner(self.viva, "7-Google-Drive/P/viejo.txt")
        g = next(g for g in self.revisar()["grupos"] if g["fuente"] == "carpeta:notas")
        self.assertFalse(S.decidir(self.local, "inventado", "borrar", AHORA))
        self.assertTrue(S.decidir(self.local, g["id"], "borrar", AHORA))
        b = self.aplicar()
        self.assertEqual((b["n"], b["bytes"], b["quedan"]), (1, 5, 0))
        self.assertFalse(os.path.exists(os.path.dirname(va)))
        self.assertTrue(os.path.exists(se_queda))
        with open(os.path.join(self.local, S.BORRADOS)) as f:
            self.assertEqual(json.loads(f.read())["ruta"], "viva/4-Otros/notas/sub/ida.md")
        self.assertEqual([x["fuente"] for x in S.pendientes(self.local)], ["drive"])

    def test_lo_que_cambio_o_volvio_despues_de_aprobar_se_queda(self):
        cambia, vuelve = self.poner(self.viva, "4-Otros/notas/cambia.md"), self.poner(self.viva, "4-Otros/notas/vuelve.md")
        S.decidir(self.local, self.revisar()["grupos"][0]["id"], "borrar", AHORA)
        self.poner(self.viva, "4-Otros/notas/cambia.md", "texto nuevo")
        self.poner(self.mac, "vuelve.md")
        self.assertEqual((self.aplicar()["n"], os.path.exists(cambia), os.path.exists(vuelve)), (0, True, True))

    def test_si_la_otra_copia_ya_no_es_igual_no_se_borra_esta(self):
        self.drive(["7-Google-Drive/P/vivo.txt", "7-Google-Drive/Q/m.txt"])
        otra = self.poner(self.viva, "7-Google-Drive/Q/m.txt", "igual", sha=True)
        esta = self.poner(self.viva, "7-Google-Drive/P/m.txt", "igual", sha=True)
        S.decidir(self.local, self.revisar()["grupos"][0]["id"], "borrar", AHORA)
        with open(otra, "w") as f:
            f.write("rota!")
        self.aplicar()
        self.assertTrue(os.path.exists(esta))

    def test_aprobado_sin_poder_comprobar_espera_y_desenchufada_no_pierde_la_decision(self):
        va = self.poner(self.viva, "7-Google-Drive/P/viejo.txt")
        S.decidir(self.local, self.revisar()["grupos"][0]["id"], "borrar", AHORA)
        self.drive(["7-Google-Drive/P/vivo.txt"], hace=9 * 86400)
        self.assertIsNone(self.aplicar())
        self.montada.return_value = False
        with self.assertRaises(OSError):
            self.aplicar()
        self.montada.return_value = True
        self.drive(["7-Google-Drive/P/vivo.txt"])
        self.assertEqual(self.aplicar()["n"], 1)
        self.assertFalse(os.path.exists(va))

    def test_conservar_no_vuelve_a_preguntar_y_arrepentirse_si(self):
        self.poner(self.viva, "4-Otros/notas/ida.md")
        g = self.revisar()["grupos"][0]["id"]
        S.decidir(self.local, g, "conservar", AHORA)
        self.revisar()
        self.assertEqual(S.pendientes(self.local), [])
        self.assertIsNone(self.aplicar())
        S.decidir(self.local, g, "nada", AHORA)
        self.assertEqual(len(S.pendientes(self.local)), 1)

    def test_una_carpeta_de_otro_equipo_se_lista_por_ssh_y_un_fallo_no_es_vacio(self):
        def orden(salida, codigo):
            return lambda argv, tope: subprocess.CompletedProcess(argv, codigo, salida, "")
        self.assertEqual(S.archivos_del_origen("nodo:x y", orden("a\0b/c\0", 0)), ["a", "b/c"])
        self.assertIsNone(S.archivos_del_origen("nodo:x", orden("a\0", 1)))

    def test_el_trabajo_espera_la_lista_de_drive_y_funciona_sin_espacio(self):
        ctx = U.Contexto(dict(self.cfg, volumenes={}), {"viva": self.viva, "kit": self.kit})
        self.poner(self.viva, "4-Otros/notas/ida.md")
        with mock.patch.object(U, "DIR_LOCAL", self.local), mock.patch("time.time", return_value=AHORA):
            self.assertIn("1 archivos", U.trabajo_revision(ctx))
            self.assertEqual(U.resumen_sobras()["n"], 1)
            self.drive([], hace=0)
            with self.assertRaisesRegex(RuntimeError, "próxima pasada"):
                U.trabajo_revision(ctx)


if __name__ == "__main__":
    unittest.main()
