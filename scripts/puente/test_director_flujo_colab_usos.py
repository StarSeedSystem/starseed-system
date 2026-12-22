#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AUD1217B-C1 · el director de flujo propone qué trabajos de GPU irían a Colab.

Nada sale a la red: el estado del medio y el canal se inyectan, y el disco es una carpeta temporal.
"""
import fcntl
import json
import os
import subprocess
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import colab_usos as CU
import director_flujo as DF

AHORA = 1_797_900_000.0
DIA = 86400


def tarea(tid, tipo="imagen", **mas):
    return dict({"id": tid, "tipo": tipo, "titulo": "Título de %s" % tid, "archivos": []}, **mas)


class PurasTest(unittest.TestCase):
    def test_solo_los_pendientes_de_gpu(self):
        colas = [("cola-a.json", [tarea("A"), tarea("B", "analisis"), tarea("C", "audio"), {"tipo": "video"}, "x"])]
        r = CU.trabajos_gpu_pendientes(colas, {"C": {"estado": "commit"}})
        self.assertEqual([t["id"] for t in r], ["A"])

    def test_repetida_en_dos_colas_es_privada_si_una_lo_dice(self):
        colas = [("cola-a.json", [tarea("A")]), ("cola-b.json", [tarea("A", privado=True)])]
        r = CU.trabajos_gpu_pendientes(colas, {})
        self.assertEqual([(t["id"], t["privado"]) for t in r], [("A", True)])

    def test_privado_por_cualquiera_de_sus_marcas(self):
        colas = [("c", [tarea("A", privada=True), tarea("B", prompt="🔒 PRIVADO · x"),
                        tarea("C", prompt="lee /Users/alex/.starseed/voz.wav")])]
        self.assertTrue(all(t["privado"] for t in CU.trabajos_gpu_pendientes(colas, {})))

    def test_prioridad_rara_no_rompe_el_orden(self):
        colas = [("c", [tarea("A", prioridad="alta"), tarea("B", prioridad=None), tarea("C", prioridad=5)])]
        r = CU.elegir_trabajos_colab(CU.trabajos_gpu_pendientes(colas, {}), {"estado": "usable"}, 0)
        self.assertEqual(r["mandar"], ["C", "A", "B"])

    def test_codigo_ejecutable(self):
        existe = {"deploy/colab/x.py", "scripts/test_x.py", "../fuera.py", "/tmp/y.py"}.__contains__
        self.assertEqual(CU.codigo_ejecutable(["a.md", "scripts/test_x.py", "deploy/colab/x.py"], existe),
                         "deploy/colab/x.py")
        self.assertEqual(CU.codigo_ejecutable(["../fuera.py", "/tmp/y.py", "no-esta.py", None], existe), "")


class ProponerTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = d.name
        os.makedirs(os.path.join(self.raiz, "starseed_memory_root", "olas"))
        os.makedirs(os.path.join(self.raiz, "deploy"))
        with open(os.path.join(self.raiz, "deploy", "x.py"), "w", encoding="utf-8") as f:
            f.write("print(1)\n")
        self.dichos, self.medidas, self.estado = [], [], "usable"

    def olas(self, nombre, contenido):
        with open(os.path.join(self.raiz, "starseed_memory_root", "olas", nombre), "w", encoding="utf-8") as f:
            f.write(contenido if isinstance(contenido, str) else json.dumps(contenido))

    def medir(self):
        self.medidas.append(1)
        return {"estado": self.estado}

    def pasada(self, ahora=AHORA):
        return DF.proponer_colab(ahora=ahora, raiz=self.raiz, medir=self.medir,
                                 decir=lambda t, quien="", tipo="": self.dichos.append(t))

    def test_propone_tres_al_dia_y_dice_por_que_no_los_demas(self):
        self.olas("cola-a.json", {"ola": "x", "tareas": [
            tarea("A", prioridad=9, archivos=["deploy/x.py"]), tarea("B", "audio", prioridad=8),
            tarea("C", "video", prioridad=7), tarea("D", "embeddings"), tarea("P", privado=True)]})
        r = self.pasada()
        self.assertEqual([p["id"] for p in r["propuestas"]], ["A", "B", "C"])
        self.assertIn("deploy/x.py", r["propuestas"][0]["comando"])
        self.assertEqual(r["propuestas"][1]["comando"], "")
        self.assertEqual({d["id"] for d in r["descartados"]}, {"D", "P"})
        self.assertEqual(len(self.dichos), 1)
        for trozo in ("A", "B", "C", "D (Cupo diario", "P (Contiene datos privados", "nada lanzado"):
            self.assertIn(trozo, self.dichos[0])
        self.assertNotIn("Título de P", self.dichos[0])
        # La segunda pasada del día ni repite el aviso ni vuelve a medir Colab; al día siguiente hay cupo nuevo.
        self.assertEqual(self.pasada(AHORA + 300)["propuestas"], [])
        self.assertEqual((len(self.dichos), len(self.medidas)), (1, 1))
        self.assertEqual(len(self.pasada(AHORA + DIA)["propuestas"]), 3)

    def test_el_cupo_suma_entre_pasadas(self):
        self.olas("cola-a.json", [tarea("A"), tarea("B")])
        self.pasada()
        self.olas("cola-b.json", [tarea("C"), tarea("D")])
        r = self.pasada(AHORA + 300)
        self.assertEqual([p["id"] for p in r["propuestas"]], ["C"])

    def test_sin_trabajos_de_gpu_no_mide_ni_habla(self):
        self.olas("cola-a.json", [tarea("A", "analisis")])
        self.assertEqual(self.pasada()["propuestas"], [])
        self.assertEqual((self.dichos, self.medidas), ([], []))

    def test_colab_no_disponible_no_gasta_cupo_y_espera_para_volver_a_medir(self):
        self.olas("cola-a.json", [tarea("A")])
        self.estado = "requiere_alex"
        self.assertIn("no está disponible", self.pasada()["motivo"])
        self.pasada(AHORA + 300)
        self.assertEqual((self.dichos, len(self.medidas)), ([], 1))
        self.estado = "usable"
        self.assertEqual(len(self.pasada(AHORA + 3600)["propuestas"]), 1)

    def test_fallos_del_medio_no_proponen_nada(self):
        self.olas("cola-a.json", [tarea("A")])
        self.olas("cola-rota.json", "{a medias")
        self.olas("progreso.json", "{a medias")
        r = self.pasada()
        self.assertEqual((r["propuestas"], self.dichos), ([], []))
        self.assertIn("ProgresoIlegible", r["motivo"])
        self.olas("progreso.json", {"tareas": {}})

        def sin_respuesta():
            self.medidas.append(1)
            raise subprocess.TimeoutExpired("x", 60)
        self.medir = sin_respuesta
        self.assertIn("no está disponible", self.pasada()["motivo"])
        self.pasada(AHORA + 300)  # un Colab colgado no se vuelve a medir en cada pasada
        self.assertEqual((len(self.medidas), self.dichos), (1, []))

    def test_estado_ilegible_de_hoy_no_reabre_el_cupo(self):
        self.olas("cola-a.json", [tarea("A")])
        ruta = DF.ruta_propuestas_colab(self.raiz)
        os.makedirs(os.path.dirname(ruta))
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("{a medias")
        os.utime(ruta, (AHORA, AHORA))
        self.assertEqual(self.pasada()["propuestas"], [])
        self.assertEqual(len(self.pasada(AHORA + DIA)["propuestas"]), 1)

    def test_otra_pasada_en_marcha_cede_y_el_candado_se_suelta(self):
        self.olas("cola-a.json", [tarea("A")])
        ruta = DF.ruta_propuestas_colab(self.raiz) + ".lock"
        os.makedirs(os.path.dirname(ruta))
        with open(ruta, "w", encoding="utf-8") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            self.assertEqual(self.pasada()["propuestas"], [])
        self.assertEqual(len(self.pasada()["propuestas"]), 1)


if __name__ == "__main__":
    unittest.main()
