# -*- coding: utf-8 -*-
"""DIR1212 AG3 · mensajes de persona siempre a la vista, avisos sin entrega ni repetidos, rotación."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import cartero_director as C  # noqa: E402
import director_chat as dc  # noqa: E402

PRES = C.director_presidente.CANAL


def _iso(seg_antes):
    return (datetime.now(timezone.utc) - timedelta(seconds=seg_antes)).astimezone().isoformat()


class Base(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"STARSEED_CHAT_EN_PRUEBAS": "1"})
        self._env.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name
        self.dir = Path(self.raiz) / "starseed_memory_root" / "mando" / "director"
        self.dir.mkdir(parents=True)
        self.chat = self.dir / "chat.jsonl"
        dc._CACHE_PERSONA.clear()
        dc._ULTIMO_DIRECTOR.clear()

    def tearDown(self):
        self.tmp.cleanup()
        self._env.stop()

    def escribir(self, registros, ruta=None):
        with open(ruta or self.chat, "a", encoding="utf-8") as f:
            for r in registros:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")

    def lineas(self, ruta=None):
        return [json.loads(l) for l in (ruta or self.chat).read_text(encoding="utf-8").splitlines() if l.strip()]


def _aviso(i, seg_antes):
    return {"id": "md-%d-a%03d" % (int(time.time() * 1000) - int(seg_antes * 1000), i % 1000),
            "t": _iso(seg_antes), "de": "revisor", "rol": "director", "tipo": "aviso",
            "texto": "aviso %d" % i, "canal": "mando"}


def _persona(id_, seg_antes, canales=("hermes",), texto="hola"):
    return {"id": id_, "t": _iso(seg_antes), "de": "alex", "rol": "alex", "tipo": "mensaje",
            "texto": texto, "canal": "mando", "canales": list(canales)}


class TestPersonaSiempreALaVista(Base):
    def llenar(self, n_avisos=3000):
        self.escribir([_persona("md-1-aaaa", 3 * 3600)])
        self.escribir([{"tipo": "entrega", "de_id": "md-1-aaaa", "canal": "hermes", "estado": "fallo",
                        "t": _iso(3 * 3600 - 5)}])
        self.escribir([_aviso(i, 2 * 3600 - i) for i in range(n_avisos)])

    def test_leer_200_pierde_el_mensaje_y_la_funcion_nueva_no(self):
        self.llenar()
        self.assertNotIn("md-1-aaaa", [r.get("id") for r in dc.leer(limite=200, raiz=self.raiz)])
        sel = dc.mensajes_persona_recientes(raiz=self.raiz)
        self.assertEqual(["md-1-aaaa"], [r["id"] for r in sel if r.get("id")])
        self.assertTrue(any(r.get("tipo") == "entrega" and r["de_id"] == "md-1-aaaa" for r in sel))

    def test_incluye_respuestas_y_descarta_lo_de_mas_de_24h(self):
        self.escribir([_persona("md-viejo-aaaa", 30 * 3600), _persona("md-2-bbbb", 4 * 3600)])
        self.escribir([{"id": "md-3-cccc", "t": _iso(3 * 3600), "de": "hermes", "rol": "director",
                        "tipo": "respuesta", "texto": "ok", "canal": "hermes", "respondeA": "md-2-bbbb"},
                       {"id": "md-4-dddd", "t": _iso(3 * 3600), "de": "hermes", "rol": "director",
                        "tipo": "respuesta", "texto": "otra", "canal": "hermes", "responde_a": "md-2-bbbb"},
                       _aviso(1, 3600)])
        ids = [r.get("id") for r in dc.mensajes_persona_recientes(raiz=self.raiz) if r.get("id")]
        self.assertEqual(["md-2-bbbb", "md-3-cccc", "md-4-dddd"], ids)

    def test_el_cartero_rescata_un_mensaje_enterrado_por_avisos(self):
        self.llenar()
        registros = C.registros_de_la_pasada(raiz=self.raiz)
        self.assertEqual([("md-1-aaaa", PRES)], C.rescates_presidente(registros, {"atendidos": []}))
        # Sin lo nuevo (solo los 200 últimos) el mensaje no se veía.
        self.assertEqual([], C.rescates_presidente(dc.leer(limite=200, raiz=self.raiz), {"atendidos": []}))

    def test_la_respuesta_con_respondeA_corta_el_rescate(self):
        self.llenar(50)
        self.escribir([{"id": "md-9-zzzz", "t": _iso(60), "de": "hermes", "rol": "director", "tipo": "respuesta",
                        "texto": "listo", "canal": "hermes", "respondeA": "md-1-aaaa"}])
        registros = C.registros_de_la_pasada(raiz=self.raiz)
        self.assertEqual([], C.rescates_presidente(registros, {"atendidos": []}))

    def test_cache_sin_cambios_no_relee_y_si_crece_solo_lee_lo_nuevo(self):
        self.llenar(200)
        with mock.patch.object(dc, "_escanear_atras", wraps=dc._escanear_atras) as esc:
            a = dc.mensajes_persona_recientes(raiz=self.raiz)
            b = dc.mensajes_persona_recientes(raiz=self.raiz)
            self.assertEqual(a, b)
            self.assertEqual(1, esc.call_count)
            self.escribir([_persona("md-5-eeee", 10), _aviso(999, 5)])
            c = dc.mensajes_persona_recientes(raiz=self.raiz)
            self.assertEqual(1, esc.call_count)  # incremental: sin nuevo recorrido
        self.assertEqual(["md-1-aaaa", "md-5-eeee"], [r["id"] for r in c if r.get("id")])

    def test_rotacion_invalida_la_cache(self):
        self.llenar(200)
        dc.mensajes_persona_recientes(raiz=self.raiz)
        dc.rotar(raiz=self.raiz, conservar=10)
        ids = [r.get("id") for r in dc.mensajes_persona_recientes(raiz=self.raiz) if r.get("id")]
        self.assertEqual(["md-1-aaaa"], ids)

    def test_tope_de_bytes_acota_la_lectura(self):
        self.llenar(2000)
        t0 = time.time()
        sel = dc.mensajes_persona_recientes(raiz=self.raiz, tope_bytes=1024)
        self.assertLess(time.time() - t0, 2)
        self.assertIsInstance(sel, list)  # con tope diminuto no ve el mensaje viejo: no falla

    def test_sin_archivo_o_con_lineas_rotas(self):
        self.assertEqual([], dc.mensajes_persona_recientes(raiz=self.raiz))
        self.chat.write_text("no es json\n" + json.dumps(_persona("md-1-aaaa", 60)) + "\n{roto", encoding="utf-8")
        self.assertEqual(["md-1-aaaa"], [r["id"] for r in dc.mensajes_persona_recientes(raiz=self.raiz)])


class TestAvisosSinEntrega(Base):
    def test_aviso_y_sistema_pierden_los_canales(self):
        a = dc.publicar("aviso", de="revisor", rol="director", tipo="aviso", canales=["hermes"], raiz=self.raiz)
        s = dc.publicar("hecho", de="desatascador", rol="sistema", tipo="hecho", canales=["claude-cowork"],
                        raiz=self.raiz)
        for m in (a, s):
            self.assertNotIn("canales", m)
        self.assertFalse((self.dir / "bandeja").exists())
        self.assertFalse(any(r.get("canales") or r.get("tipo") == "entrega" for r in self.lineas()))

    def test_persona_y_peticion_explicita_conservan_canales(self):
        p = dc.publicar("hola", de="alex", rol="alex", tipo="mensaje", canales=["hermes"], raiz=self.raiz)
        e = dc.publicar("pedido", de="x", rol="director", tipo="aviso", canales=["antigravity"],
                        canales_explicitos=True, raiz=self.raiz)
        self.assertEqual(["hermes"], p["canales"])
        self.assertEqual(["antigravity"], e["canales"])
        self.assertEqual(1, len(dc.bandeja("antigravity", raiz=self.raiz)))

    def test_orden_publicar_con_a_es_explicita(self):
        with mock.patch.dict(os.environ, {"STARSEED_ROOT": self.raiz}):
            dc._principal(["publicar", "informe", "--de", "claude-cowork", "--a", "ide"])
        self.assertEqual(["ide"], [r for r in self.lineas() if r.get("canales")][0]["canales"])


class TestAvisosRepetidos(Base):
    def aviso(self, texto, de="revisor", **kw):
        return dc.publicar(texto, de=de, rol=kw.pop("rol", "director"), tipo=kw.pop("tipo", "aviso"),
                           raiz=self.raiz, **kw)

    def contador(self):
        return json.loads((self.dir / "avisos-repetidos.json").read_text(encoding="utf-8"))

    def test_el_repetido_no_anade_linea_y_se_cuenta(self):
        a = self.aviso("Bloqueadas: 3 " + "x" * 200)
        b = self.aviso("Bloqueadas: 3 " + "x" * 200)
        c = self.aviso("Bloqueadas: 3 " + "x" * 66 + " otro final")  # mismo comienzo de 80 caracteres
        self.assertEqual(1, len(self.lineas()))
        self.assertEqual(a["id"], b["id"])
        self.assertEqual(a["id"], c["id"])
        self.assertEqual(3, c["agrupado"])
        self.assertTrue(c["texto"].startswith("×3"))
        (entrada,) = self.contador().values()
        self.assertEqual((a["id"], 3), (entrada["id"], entrada["n"]))

    def test_distinto_de_o_distinto_comienzo_si_publica(self):
        self.aviso("uno")
        self.aviso("uno", de="otro")
        self.aviso("dos")
        self.assertEqual(3, len(self.lineas()))

    def test_no_aplica_a_personas_ni_respuestas_ni_informes(self):
        for _ in range(2):
            dc.publicar("igual", de="alex", rol="alex", tipo="mensaje", raiz=self.raiz)
            dc.publicar("igual", de="hermes", rol="director", tipo="respuesta", canal="hermes", raiz=self.raiz)
        self.assertEqual(4, len(self.lineas()))
        self.assertFalse((self.dir / "avisos-repetidos.json").exists())

    def test_pasados_30_minutos_vuelve_a_publicar(self):
        self.aviso("mismo")
        real = time.time
        with mock.patch.object(time, "time", lambda: real() + dc.AVISO_REPETIDO_S + 5):
            n = self.aviso("mismo")
        self.assertNotIn("agrupado", n)
        self.assertEqual(2, len(self.lineas()))
        (entrada,) = self.contador().values()
        self.assertEqual((n["id"], 1), (entrada["id"], entrada["n"]))

    def test_archivo_ilegible_no_impide_publicar(self):
        (self.dir / "avisos-repetidos.json").write_text("{roto", encoding="utf-8")
        self.aviso("a")
        self.assertEqual(1, len(self.lineas()))


class TestRotar(Base):
    def lleno(self, n=500, archivo=None):
        regs = [_persona("md-1-aaaa", 5 * 3600)]
        regs.append({"tipo": "entrega", "de_id": "md-1-aaaa", "canal": "hermes", "estado": "fallo", "t": _iso(5 * 3600)})
        regs += [_aviso(i, 4 * 3600 - i) for i in range(n)]
        regs.append(_persona("md-viejo-bbbb", 40 * 3600))
        regs.insert(0, regs.pop())  # el viejo, el primero
        self.escribir(regs, archivo)
        return regs

    def test_mueve_todo_menos_las_ultimas_y_conserva_la_persona_de_24h(self):
        regs = self.lleno()
        antes = self.chat.read_text(encoding="utf-8").splitlines()
        r = dc.rotar(raiz=self.raiz, conservar=100)
        vivas = self.chat.read_text(encoding="utf-8").splitlines()
        arch = Path(r["archivo"])
        self.assertEqual(self.dir / "archivo", arch.parent)
        self.assertRegex(arch.name, r"^chat-\d{8}-\d{6}\.jsonl$")
        archivadas = arch.read_text(encoding="utf-8").splitlines()
        # Sin perder ni duplicar: vivas + archivadas son exactamente las de antes.
        self.assertEqual(sorted(antes), sorted(vivas + archivadas))
        self.assertEqual(len(antes), len(set(vivas)) + len(set(archivadas)))
        self.assertEqual(antes[-100:], vivas[-100:])
        ids_vivos = {json.loads(l).get("id") for l in vivas}
        self.assertIn("md-1-aaaa", ids_vivos)          # persona de 5 h: se queda
        self.assertNotIn("md-viejo-bbbb", ids_vivos)   # persona de 40 h: se archiva
        self.assertEqual(len(vivas), 102)              # 100 + el mensaje y su entrega
        self.assertEqual(len(archivadas), r["archivadas"])

    def test_nada_que_mover_si_caben(self):
        self.lleno(10)
        self.assertIsNone(dc.rotar(raiz=self.raiz, conservar=3000))
        self.assertFalse((self.dir / "archivo").exists())

    def test_sirve_para_general_audiovisual_y_contactos(self):
        for nombre in ("general", "audiovisual", "contactos"):
            self.lleno(50, self.dir / (nombre + ".jsonl"))
            r = dc.rotar(raiz=self.raiz, conservar=10, archivo=nombre)
            self.assertRegex(Path(r["archivo"]).name, r"^%s-\d{8}-\d{6}\.jsonl$" % nombre)
            self.assertEqual(12, len(self.lineas(self.dir / (nombre + ".jsonl"))))
        with self.assertRaises(ValueError):
            dc.rotar(raiz=self.raiz, archivo="../x")

    def test_dos_rotaciones_el_mismo_segundo_no_se_pisan(self):
        self.lleno(50)
        a = dc.rotar(raiz=self.raiz, conservar=20, ahora=1797100000.0)
        self.escribir([_aviso(i, 10) for i in range(30)])
        b = dc.rotar(raiz=self.raiz, conservar=20, ahora=1797100000.0)
        self.assertNotEqual(a["archivo"], b["archivo"])

    def test_publicar_a_la_vez_no_pierde_lineas(self):
        self.lleno(300)
        hechos = []

        def escribir():
            for i in range(40):
                m = dc.publicar("p%d" % i, de="alex", rol="alex", tipo="mensaje", raiz=self.raiz)
                hechos.append(m["id"])

        hilos = [threading.Thread(target=escribir) for _ in range(3)]
        for h in hilos:
            h.start()
        for _ in range(5):
            dc.rotar(raiz=self.raiz, conservar=50)
        for h in hilos:
            h.join()
        todas = list(self.lineas())
        for f in (self.dir / "archivo").glob("*.jsonl"):
            todas += self.lineas(f)
        ids = [r.get("id") for r in todas if r.get("id")]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(set(hechos) <= set(ids))

    def test_dos_mensajes_del_mismo_milisegundo_nunca_comparten_id(self):
        # El sufijo tiene 4 cifras: si el azar lo repite en el mismo instante, se saca otro.
        azar = [mock.Mock(hex=h * 8) for h in ("aaaa", "aaaa", "bbbb")]
        with mock.patch.object(dc.time, "time", return_value=1797100000.0), \
                mock.patch.object(dc.uuid, "uuid4", side_effect=azar):
            ids = [dc._nuevo_id(), dc._nuevo_id()]
        self.assertEqual(["md-1797100000000-aaaa", "md-1797100000000-bbbb"], ids)

    def test_orden_de_linea_rotar(self):
        self.lleno(60)
        with mock.patch.dict(os.environ, {"STARSEED_ROOT": self.raiz}):
            dc._principal(["rotar", "--conservar", "10"])
        self.assertTrue(list((self.dir / "archivo").glob("chat-*.jsonl")))


if __name__ == "__main__":
    unittest.main()
