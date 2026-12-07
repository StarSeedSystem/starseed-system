# -*- coding: utf-8 -*-
"""SUP1207A · progreso.json no se vuelve a vaciar: quien escribe lo lee entero, hay copias y se repone solo."""
import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import guardia_progreso as GP  # noqa: E402
import traer_nube as T  # noqa: E402

MEDIO_JSON = '{\n "A1": {\n  "estado": "commit"\n },\n "B2": {\n  "est'


class ConCarpeta(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.ruta = os.path.join(tmp.name, "progreso.json")
        self.carpeta = os.path.join(tmp.name, "copias")
        for p in (mock.patch.multiple(GP, PROGRESO=self.ruta, CARPETA=self.carpeta,
                                      CERROJO=os.path.join(tmp.name, "progreso.lock")),
                  mock.patch.object(GP.time, "sleep", lambda s: None)):
            p.start()
            self.addCleanup(p.stop)

    def poner(self, texto):
        with open(self.ruta, "w", encoding="utf-8") as f:
            f.write(texto if isinstance(texto, str) else json.dumps(texto))

    def leido(self):
        with open(self.ruta, encoding="utf-8") as f:
            return f.read()


class LeerParaEscribir(ConCarpeta):
    def test_entero_o_nada(self):
        self.poner({"A1": {"estado": "commit"}})
        self.assertEqual(GP.leer_para_escribir(self.ruta), {"A1": {"estado": "commit"}})
        for roto in (MEDIO_JSON, "", "[]"):
            self.poner(roto)
            with self.assertRaises(GP.ProgresoIlegible):
                GP.leer_para_escribir(self.ruta, intentos=2)

    def test_sin_archivo_solo_vale_si_nunca_lo_hubo(self):
        self.assertEqual(GP.leer_para_escribir(self.ruta, intentos=2), {})  # un nodo recién instalado
        GP.copiar({"A1": {"estado": "commit"}}, ahora=1_796_600_000)
        with self.assertRaises(GP.ProgresoIlegible):
            GP.leer_para_escribir(self.ruta, intentos=2)
        self.assertEqual(GP.leer_para_escribir(os.path.join(self.dir, "otro.json"), intentos=2), {})

    def test_quien_ya_capturaba_el_cerrojo_ocupado_captura_esto(self):
        self.assertTrue(issubclass(GP.ProgresoIlegible, TimeoutError))


class Fusionar(unittest.TestCase):
    def test_lo_que_falta_vuelve_y_lo_de_ahora_manda(self):
        copia = {"HECHA": {"estado": "commit", "sha": "abc"}, "VIEJA": {"estado": "sustituida"},
                 "ANALISIS": {"estado": "informe"}, "ABIERTA": {"estado": "pendiente", "nota": "ayer"}}
        ahora = {"ABIERTA": {"estado": "pendiente", "nota": "hoy"}, "NUEVA": {"estado": "pendiente"}}
        f, c = GP.fusionar(copia, ahora)
        self.assertEqual(f["HECHA"], {"estado": "commit", "sha": "abc"})
        self.assertEqual((f["VIEJA"]["estado"], f["ANALISIS"]["estado"]), ("sustituida", "informe"))
        self.assertEqual((f["ABIERTA"]["nota"], f["NUEVA"]["estado"]), ("hoy", "pendiente"))
        self.assertEqual(c, {"repuestas": 3, "recerradas": 0, "commits": 0})

    def test_una_cerrada_no_se_queda_abierta_por_haberse_perdido(self):
        copia = {"S": {"estado": "sustituida", "nota": "sigue en S-d1"}, "I": {"estado": "informe"},
                 "C": {"estado": "commit"}}
        ahora = {"S": {"estado": "pendiente", "nota": "devuelta de la nube"}, "I": {"estado": "en_curso"},
                 "C": {"estado": "descartada"}}
        f, c = GP.fusionar(copia, ahora)
        self.assertEqual([f[k]["estado"] for k in "SIC"], ["sustituida", "informe", "commit"])
        self.assertEqual(c, {"repuestas": 0, "recerradas": 2, "commits": 1})
        f, _ = GP.fusionar(copia, ahora, respetar={"S"})
        self.assertEqual(f["S"]["estado"], "pendiente")

    def test_lo_cerrado_despues_de_la_copia_sigue_cerrado(self):
        f, _ = GP.fusionar({"X": {"estado": "pendiente"}, "Y": {"estado": "sustituida"}},
                           {"X": {"estado": "commit"}, "Y": {"estado": "descartada", "nota": "la archivó la dirección"}})
        self.assertEqual((f["X"]["estado"], f["Y"]["estado"]), ("commit", "descartada"))

    def test_lo_que_estaba_en_curso_vuelve_a_la_cola(self):
        f, _ = GP.fusionar({"X": {"estado": "en_curso"}}, {})
        self.assertEqual(f["X"]["estado"], "pendiente")


class Vigilar(ConCarpeta):
    MUCHAS = {"T%d" % i: {"estado": "commit"} for i in range(1000)}

    def test_copia_cada_media_hora(self):
        self.poner(self.MUCHAS)
        t = 1_796_600_000
        self.assertEqual(GP.vigilar(ahora=t), [])
        self.assertEqual(len(GP.copias()), 1)
        GP.vigilar(ahora=t + 600)
        self.assertEqual(len(GP.copias()), 1)
        GP.vigilar(ahora=t + 1900)
        self.assertEqual(len(GP.copias()), 2)

    def test_una_perdida_se_repone_y_se_dice(self):
        self.poner(self.MUCHAS)
        GP.vigilar(ahora=1_796_600_000)
        self.poner({"T5": {"estado": "pendiente"}, "NUEVA": {"estado": "pendiente"}})
        dicho = GP.vigilar(ahora=1_796_600_100)
        self.assertEqual(len(dicho), 1)
        self.assertIn("de 1000 a 2 tareas", dicho[0])
        p = json.loads(self.leido())
        self.assertEqual((len(p), p["T5"]["estado"], p["NUEVA"]["estado"]), (1001, "commit", "pendiente"))
        danado = [n for n in os.listdir(self.carpeta) if n.startswith("danado-")]
        self.assertEqual(len(GP.leer_copia(os.path.join(self.carpeta, danado[0]))), 2)  # lo que había, guardado
        self.assertEqual(GP.vigilar(ahora=1_796_600_200), [])  # ya está: no se repite

    def test_roto_o_desaparecido_tambien(self):
        for estropear in (lambda: self.poner(MEDIO_JSON), lambda: os.remove(self.ruta)):
            self.poner(self.MUCHAS)
            GP.vigilar(ahora=1_796_600_000)
            estropear()
            self.assertEqual(len(GP.vigilar(ahora=1_796_600_100)), 1)
            self.assertEqual(len(json.loads(self.leido())), 1000)

    def test_una_bajada_pequena_o_aceptada_no_se_toca(self):
        self.poner(self.MUCHAS)
        GP.vigilar(ahora=1_796_600_000)
        menos = {k: v for k, v in self.MUCHAS.items() if k < "T9"}
        self.poner(menos)
        self.assertEqual(GP.vigilar(ahora=1_796_600_100), [])
        pocas = {"T1": {"estado": "commit"}}
        self.poner(pocas)
        GP.copiar(pocas, ahora=1_796_600_200)  # lo que hace «aceptar»
        self.assertEqual(GP.vigilar(ahora=1_796_600_300), [])
        self.assertEqual(json.loads(self.leido()), pocas)

    def test_una_copia_rota_no_tapa_a_las_demas(self):
        self.poner(self.MUCHAS)
        GP.vigilar(ahora=1_796_600_000)
        with open(os.path.join(self.carpeta, "progreso-20270101-000000.json.gz"), "wb") as f:
            f.write(b"no es gzip")
        self.poner({})
        self.assertEqual(len(GP.vigilar(ahora=1_796_600_100)), 1)

    def test_las_copias_que_sobran(self):
        t = time.mktime((2026, 12, 7, 12, 0, 0, 0, 0, -1))
        n = lambda dias, h, m=0: time.strftime("progreso-%Y%m%d-%H%M%S.json.gz", time.localtime(  # noqa: E731
            time.mktime((2026, 12, 7 - dias, h, m, 0, 0, 0, -1))))
        nombres = [n(0, 11), n(0, 11, 30), n(1, 13), n(1, 10), n(3, 8), n(3, 22), n(20, 9), "otra-cosa.json.gz"]
        self.assertEqual(GP.copias_a_quitar(nombres, t), sorted([n(1, 10), n(3, 8), n(20, 9)]))
        self.assertEqual(GP.copias_a_quitar([n(20, 9)], t), [])  # la única que hay no se tira


class QuienEscribeNoVacia(ConCarpeta):
    """El mismo fallo en cada escritor: con progreso.json a medias, lo dejaban solo con lo suyo."""

    def setUp(self):
        super().setUp()
        self.poner(MEDIO_JSON)

    def test_traer_nube(self):
        with mock.patch.multiple(T, PROGRESO=self.ruta, CERROJOS=self.dir):
            with self.assertRaises(TimeoutError):
                T._actualizar_progreso({"X": {"estado": "pendiente"}})
        self.assertEqual(self.leido(), MEDIO_JSON)

    def test_cloudroom(self):
        import cloudroom_lanzar as C

        with mock.patch.multiple(T, PROGRESO=self.ruta, CERROJOS=self.dir):
            with self.assertRaises(TimeoutError):
                C._devolver({"X": {"estado": "pendiente"}})
        self.assertEqual(self.leido(), MEDIO_JSON)

    def test_el_a1(self):
        import oracle_nodo as N

        with mock.patch.object(N, "PROGRESO", self.ruta):
            with self.assertRaises(TimeoutError):
                N._progreso_para_escribir()

    def test_reparaciones_del_nodo(self):
        import nodo_metagenesis as N

        olas = os.path.join(self.dir, "starseed_memory_root", "olas")
        os.makedirs(olas)
        ruta = os.path.join(olas, "progreso.json")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(MEDIO_JSON)
        n = N.Nodo(seco=False, env={}, medir=lambda m, t: {}, ejecutar=lambda *a, **k: ("hecha", ""),
                   http=lambda *a, **k: (0, ""), reloj=lambda: 1_796_600_000.0,
                   memoria={"hecho": {}, "nonces": {}, "decisiones": [], "autonomia": True},
                   persistir=False, huella="huella-prueba", chat=lambda *a, **k: None)
        n._tareas_de_reparacion = lambda raiz: [{"id": "MGP1", "titulo": "Puerta de publicación en rojo: pruebas",
                                                 "origen": "metagenesis", "sha_rojo": "5fe1a51da1234", "prompt": ""}]
        informe = {}
        with mock.patch.object(T, "CERROJOS", self.dir):
            n._cerrar_reparaciones(self.dir, {"fase": "publicado", "sha": "f5cc8f4ff5678"}, informe, 1_796_600_000.0)
        with open(ruta, encoding="utf-8") as f:
            self.assertEqual(f.read(), MEDIO_JSON)
        self.assertEqual(informe.get("avisos"), ["cerrar reparaciones: ProgresoIlegible"])

    def test_correcciones_del_vigilante(self):
        spec = importlib.util.spec_from_file_location("vigilante_gp", os.path.join(DIR, "vigilante-enjambre.py"))
        vig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(vig)
        corr = os.path.join(self.dir, "progreso-correcciones.json")
        with open(corr, "w", encoding="utf-8") as f:
            json.dump({"X": {"estado": "pendiente", "nota": "director: reintento gratuito 1/8", "t": "2026-12-06 23:20:44"}}, f)
        with mock.patch.multiple(vig, OLAS=self.dir, CORRECCIONES=corr, orquestador_vivo=lambda: False):
            self.assertEqual(vig.aplicar_correcciones_pendientes(), [])
            self.assertEqual(self.leido(), MEDIO_JSON)
            self.assertTrue(os.path.exists(corr))  # y se aplican en cuanto se lea bien
            self.poner({"X": {"estado": "bloqueada", "t": "2026-12-06 20:00:00"}, "Y": {"estado": "commit"}})
            self.assertEqual(vig.aplicar_correcciones_pendientes(), ["X"])
        p = json.loads(self.leido())
        self.assertEqual((p["X"]["estado"], p["Y"]["estado"]), ("pendiente", "commit"))

    def test_si_nada_sigue_prestado_cloudroom_no_reescribe(self):
        import cloudroom_lanzar as C

        self.poner({"X": {"estado": "commit"}})
        antes = os.stat(self.ruta).st_mtime_ns, os.stat(self.ruta).st_ino
        with mock.patch.multiple(T, PROGRESO=self.ruta, CERROJOS=self.dir):
            C._devolver({"X": {"estado": "pendiente"}})
        self.assertEqual((os.stat(self.ruta).st_mtime_ns, os.stat(self.ruta).st_ino), antes)


class EnLaAutocuracion(unittest.TestCase):
    def revisar(self, **mas):
        import autocuracion_mando as A
        from test_limpieza_caches import SIN_EFECTOS_REALES

        avisos = []
        sim = lambda ids: {"ok": True, "limpiados": list(ids)}  # noqa: E731
        with mock.patch.multiple(A, _leer_json=lambda r, d: d, _guardar=lambda d: 0, **SIN_EFECTOS_REALES):
            e = A.revisar(ahora=100_000, sondear_fn=lambda: True, reiniciar_fn=lambda: None, limpiar_fn=sim,
                          libre_fn=lambda: 40.0, traer_fn=int, avisar_fn=avisos.append,
                          asignar_fn=lambda: ({"puede": False}, lambda: []), buscar_fn=dict,
                          curar_fn=lambda *a: "", servicios_fn=lambda: {"estado": "ok"}, medidores_fn=lambda a: [], **mas)
        return e["hechos"], avisos

    def test_lo_que_repone_se_dice(self):
        hechos, avisos = self.revisar(progreso_fn=lambda: ["progreso.json bajó de 8486 a 3 tareas de golpe"])
        self.assertIn("progreso.json bajó de 8486 a 3 tareas de golpe", hechos)
        self.assertIn("Autocuración: progreso.json bajó de 8486 a 3 tareas de golpe.", avisos)

    def test_un_fallo_suyo_no_tumba_la_pasada(self):
        def cae():
            raise OSError("sin disco")

        hechos, _ = self.revisar(progreso_fn=cae)
        self.assertIn("no pude vigilar progreso.json: OSError: sin disco", hechos)


if __name__ == "__main__":
    unittest.main()
