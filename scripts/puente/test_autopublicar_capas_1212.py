#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El gancho de capas de la autopublicación (contrato-capas §2): al publicarse un lote se anota una fila por capa,
se avisa UNA vez al canal Principal diciendo el medio y, si hay capa nativa, la compilación queda en la lista
(sin compilar). Sin red, sin git real, sin canal: todo por el Medios falso."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autopublicar as A  # noqa: E402
from test_autopublicar import SHA, T0, Falso  # noqa: E402

PREVIO = "9" * 40
LISTO = [{"state": "success", "environment_url": "https://starseed-os.vercel.app"}]


class ConLote(Falso):
    def __init__(self, rutas, asuntos, **o):
        Falso.__init__(self, deploys=[{"id": 7}], estados=LISTO, **o)
        self.rutas, self.asuntos = rutas, asuntos
        self.rangos = []

    def git(self, args, timeout=None):
        if args[0] == "diff" and "--name-only" in args:
            self.rangos.append(args[-1])
            return 0, "\n".join(self.rutas), ""
        if args[0] == "log" and args[1] == "--format=%s":
            return 0, "\n".join(self.asuntos), ""
        return Falso.git(self, args, timeout)


def verificando(**extra):
    est = {"fase": "verificando", "sha": SHA, "desde": T0, "pendientes": 3,
           "historial": [{"sha": PREVIO, "resultado": "publicado", "dia": "2026-12-12"}]}
    est.update(extra)
    return est


class GanchoCapas(unittest.TestCase):
    def test_lote_web_deja_fila_y_aviso_sin_compilar(self):
        m = ConLote(["src/app/x.tsx", "scripts/puente/y.py"], ["OLA · DIR1212A: uno", "fix: dos (DIR1212B)"])
        e = A.pasada(m, verificando(), T0 + 100)
        self.assertEqual(e["fase"], "publicado")
        self.assertEqual(m.rangos, ["%s..%s" % (PREVIO, SHA)])
        self.assertEqual([f["capa"] for f in m.filas_capas], ["interfaz", "servicios"])
        self.assertTrue(all(f["estado"] == "aplicada" and f["sha"] == SHA for f in m.filas_capas))
        self.assertEqual(m.filas_capas[0]["tareas"], ["DIR1212A", "DIR1212B"])
        self.assertEqual(m.filas_capas[0]["canal"], "general")
        self.assertEqual(m.peticiones_compilar, [])
        self.assertEqual(len(m.avisos_capas), 1)
        self.assertIn("la web (GitHub → Vercel)", m.avisos_capas[0])
        self.assertEqual(e["capas_avisado"], SHA)

    def test_lote_con_nativa_queda_en_lista_y_pregunta(self):
        m = ConLote(["src/app/x.tsx", "native/src-tauri/x.rs"], ["OLA · DIR1212A: cambio nativo", "salvavidas · DIR1212A: x"])
        e = A.pasada(m, verificando(), T0 + 100)
        por = {f["capa"]: f for f in m.filas_capas}
        self.assertEqual(por["nativa"]["estado"], "en-lista")
        self.assertEqual(por["interfaz"]["estado"], "aplicada")
        self.assertEqual(m.peticiones_compilar, [{"sha": SHA, "cambios": ["OLA · DIR1212A: cambio nativo"]}])
        self.assertEqual(len(m.avisos_capas), 1)  # un solo aviso por lote: la pregunta la hace el director de pruebas
        self.assertIn("lista de compilaciones hasta que la apruebes", m.avisos_capas[0])
        self.assertNotIn("¿Apruebas", m.avisos_capas[0])
        self.assertEqual(e["capas_avisado"], SHA)

    def test_segunda_pasada_del_mismo_sha_no_repite(self):
        m = ConLote(["native/src-tauri/x.rs"], ["OLA · DIR1212A: uno"])
        e = A.pasada(m, verificando(capas_avisado=SHA), T0 + 100)
        self.assertEqual((m.filas_capas, m.peticiones_compilar, m.avisos_capas), ([], [], []))
        self.assertEqual(e["capas_avisado"], SHA)

    def test_si_el_aviso_falla_la_publicacion_sigue(self):
        m = ConLote(["native/src-tauri/x.rs"], ["OLA · DIR1212A: uno"])

        def roto(_t):
            raise RuntimeError("canal caído")
        m.avisar_capas = roto
        e = A.pasada(m, verificando(), T0 + 100)
        self.assertEqual(e["fase"], "publicado")
        self.assertEqual(e["historial"][-1]["resultado"], "publicado")
        self.assertEqual(len(m.peticiones_compilar), 1)  # los demás pasos siguen
        self.assertEqual(len(m.filas_capas), 1)

    def test_si_git_o_todo_falla_la_publicacion_sigue(self):
        m = ConLote([], [])
        m.git = lambda args, timeout=None: (_ for _ in ()).throw(RuntimeError("git colgado")) \
            if args[0] in ("diff", "log") else Falso.git(m, args, timeout)
        e = A.pasada(m, verificando(), T0 + 100)
        self.assertEqual(e["fase"], "publicado")

    def test_sin_publicado_previo_usa_los_pendientes(self):
        m = ConLote(["scripts/puente/y.py"], ["OLA · X1: a"])
        A.pasada(m, verificando(historial=[]), T0 + 100)
        self.assertEqual(m.rangos, ["%s~3..%s" % (SHA, SHA)])


class MediosSinRed(A.Medios):
    """Los Medios de verdad con la red cortada: aquí solo se prueban sus métodos de disco y de configuración."""

    def sh(self, *a, **k):
        raise AssertionError("una prueba no toca la red")

    def gh_json(self, *a, **k):
        raise AssertionError("una prueba no toca la red")

    def lanzar(self, *a, **k):
        raise AssertionError("una prueba no lanza compilaciones")


class MediosReales(unittest.TestCase):
    def test_registrar_y_pedir_con_medios_reales_en_tmp(self):
        import versiones_capas as V
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "v.jsonl")
        with mock.patch.object(V, "ruta_por_defecto", lambda raiz=None: ruta), \
                mock.patch.object(V, "asegurar_ignorado", lambda *a, **k: True):
            MediosSinRed(raiz=d).registrar_capas(SHA, [dict(capa="datos", medio="m", estado="aplicada", canal="general")])
        self.assertEqual(V.leer(ruta=ruta)[0]["sha"], SHA)
        pid = V.pedir_compilacion(d, SHA, ["a"])
        self.assertTrue(os.path.exists(os.path.join(d, "pruebas-peticiones", pid + ".json")))


if __name__ == "__main__":
    unittest.main()
