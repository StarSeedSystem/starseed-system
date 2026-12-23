# -*- coding: utf-8 -*-
"""LAB1220G · matriz de pruebas desde la topología que la Mac conoce (catálogo, enlaces.log, tabla de relevo).

Sin red: el buzón del banco es una carpeta temporal y la app se simula escribiendo el .resultado.json.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import matriz_pruebas as MP  # noqa: E402
import pruebas_malla as PM  # noqa: E402

MAC = "62d50afc-0000-4000-8000-000000000001"
BOX = "9a543488-0000-4000-8000-000000000002"
BOARD = "e0b9faf2-0000-4000-8000-000000000003"
PHONE = "2f497ab2-0000-4000-8000-000000000004"
CFG = {
    "mac": {"nombre": "MaggaBook", "neurona": MAC},
    "maggabox": {"nombre": "Maggabox", "neurona": BOX},
    "tableta": {"nombre": "Maggaboard", "neurona": BOARD},
    "telefono": {"nombre": "Maggaphone", "neurona": PHONE},
}
T0 = 1_766_286_000.0  # 2025-12-21T03:00Z, cualquier instante fijo

# Lo que la Mac tiene en enlaces.log: su tabla de relevo (lo que anuncian sus vecinas) y pruebas que salieron bien.
LOG = [
    "2026-12-21T02:00:00Z web relevo tabla Maggaboard releva alcanza=Maggaphone(local),Maggabox(local)",
    "2026-12-21T02:00:01Z web relevo tabla Maggaphone releva alcanza=Maggaboard(ble)",
    "2026-12-21T02:00:02Z web relevo tabla 9a543488 no-releva alcanza=-",
    "2026-12-21T02:10:00Z web banco prueba-fin id=x1 resultado=ok motivo=ok destino=e0b9faf2 dur=1 via=lan-tcp ms=30",
    "2026-12-21T02:11:00Z web banco prueba-fin id=x2 resultado=ok motivo=ok destino=2f497ab2 dur=1 via=ble-gatt ms=90",
    "2026-12-21T02:12:00Z web banco prueba-fin id=x3 resultado=fallo motivo=carril-no-disponible destino=9a543488 dur=0 via=lan-tcp",
]


class TopologiaDeLaMac(unittest.TestCase):
    def test_tabla_de_relevo_y_enlaces_probados(self):
        ids = MP.ids_de_aparatos(CFG)
        tabla = MP.parsear_tabla_relevo(LOG, ids)
        self.assertIn((BOARD, PHONE, "lan-tcp"), tabla)
        self.assertIn((BOARD, BOX, "lan-tcp"), tabla)
        self.assertIn((PHONE, BOARD, "ble-gatt"), tabla)
        # «no-releva» no cuenta como relevo.
        self.assertFalse(any(r == BOX for r, _, _ in tabla))
        directos = MP.parsear_enlaces_probados(LOG, ids)
        self.assertEqual(directos, {(BOARD, "lan-tcp"), (PHONE, "ble-gatt")})  # el fallo no prueba un enlace


class Generar(unittest.TestCase):
    def _matriz(self, **kw):
        ids = MP.ids_de_aparatos(CFG)
        return MP.generar(
            origen=MAC, ids=ids, directos=MP.parsear_enlaces_probados(LOG, ids), tabla=MP.parsear_tabla_relevo(LOG, ids),
            puertas=kw.pop("puertas", {BOX}), historial=kw.pop("historial", []), ahora=T0, **kw,
        )

    def test_parejas_carriles_relevos_y_cargas(self):
        m = self._matriz(max_ordenes=1000, max_bytes=10**10)
        claves = [e["clave"] for e in m["entradas"]]
        self.assertEqual(len(claves), len(set(claves)))
        self.assertIn(f"{MAC}>{BOARD}|lan-tcp|-|mensaje", claves)
        self.assertIn(f"{MAC}>{PHONE}|ble-gatt|-|archivo", claves)
        # Mac → Maggabox: sin enlace directo probado, pero Maggaboard (vecina directa) la alcanza: relevo con el directo vetado.
        r = next(e for e in m["entradas"] if e["destino"] == BOX and e["relevo"] == BOARD and e["carga"] == "mensaje")
        self.assertTrue(r["vetar_directo"])
        # Maggaphone no anuncia a la Maggabox: no es relevo hacia ella.
        self.assertFalse(any(e["destino"] == BOX and e["relevo"] == PHONE for e in m["entradas"]))
        # Llamada por ruta libre, una por pareja; internet solo hacia la puerta.
        self.assertEqual(len([e for e in m["entradas"] if e["carga"] == "llamada" and e["destino"] == PHONE]), 1)
        self.assertTrue(all(e["destino"] == BOX for e in m["entradas"] if e["carga"] == "internet"))
        sin_puerta = self._matriz(puertas=set(), max_ordenes=1000, max_bytes=10**10)
        self.assertFalse(any(e["carga"] == "internet" for e in sin_puerta["entradas"]))

    def test_solo_sale_de_la_mac_y_de_la_cuenta(self):
        m = self._matriz(max_ordenes=1000, max_bytes=10**10)
        self.assertTrue(all(e["origen"] == MAC for e in m["entradas"]))
        self.assertTrue(any("salen de la Mac" in a for a in m["avisos"]))

    def test_prioridad_frecuencia_y_topes(self):
        base = self._matriz(max_ordenes=1000, max_bytes=10**10)["entradas"]
        a, b = base[0]["clave"], base[1]["clave"]
        m = self._matriz(historial=[{"clave": a, "estado": "ok", "t": T0 - 60}, {"clave": b, "estado": "fallo", "t": T0 - 7200}],
                         max_ordenes=1000, max_bytes=10**10)
        claves = [e["clave"] for e in m["entradas"]]
        self.assertNotIn(a, claves)
        self.assertEqual(claves[0], b)
        t = self._matriz(max_ordenes=3, max_bytes=1_048_576)
        self.assertLessEqual(len(t["entradas"]), 3)
        self.assertLessEqual(sum(e["bytes"] for e in t["entradas"] if e["carga"] == "archivo"), 1_048_576)
        self.assertTrue(any(o["motivo"] == "tope-ordenes" for o in t["omitidas"]))

    def test_ordenes_del_banco_con_la_forma_de_siempre(self):
        m = self._matriz(max_ordenes=1000, max_bytes=10**10)
        for e in m["entradas"]:
            o = MP.orden_banco(e, "LAB-G-1", ahora_ms=int(T0 * 1000), vida_s=60)
            self.assertEqual(o["v"], 1)
            self.assertEqual(o["origen"], MAC)
            if e["carga"] == "internet":
                self.assertEqual(o["tipo"], "prueba-internet")
                self.assertEqual(o["puerta"], BOX)
                self.assertNotIn("url", o)  # la URL la pone la app de su lista cerrada
            elif e["relevo"]:
                self.assertEqual((o["via"], o["relevo"], o["vetar"]), ("rele", e["relevo"], ["directo"]))
            elif e["carril"] != "auto":
                self.assertEqual(o["via"], e["carril"])
            if e["carga"] == "archivo":
                # BAN1222A: pequeño por Bluetooth o por relevo; 1 MB por las demás rutas.
                lento = bool(e["relevo"]) or e["carril"].startswith("ble")
                self.assertEqual(o["bytes"], 131_072 if lento else 1_048_576)
            if e["carga"] == "llamada":
                self.assertNotIn("via", o)
                self.assertEqual(o["duracion_ms"], 10_000)


class Lanzar(unittest.TestCase):
    def test_lanza_una_a_una_por_el_buzon_y_guarda_el_historial(self):
        with tempfile.TemporaryDirectory() as tmp:
            banco = Path(tmp) / "banco-llamadas"
            banco.mkdir()
            hist = Path(tmp) / "matriz-historial.jsonl"
            viejo = (PM.BANCO_DIR,)
            PM.BANCO_DIR = banco
            vistas: list[dict] = []
            parar = threading.Event()

            def app():  # la app de la Mac: recoge la orden y contesta
                while not parar.is_set():
                    ruta = banco / "orden.json"
                    try:
                        o = json.loads(ruta.read_text())
                    except (OSError, ValueError):
                        time.sleep(0.01)
                        continue
                    if (banco / f"{o['id']}.resultado.json").exists():
                        time.sleep(0.01)
                        continue
                    vistas.append(o)
                    ok = o["tipo"] != "prueba-archivo"
                    (banco / f"{o['id']}.resultado.json").write_text(json.dumps({"v": 1, "ok": ok, "motivo": "ok" if ok else "sin-huella-destino"}))

            h = threading.Thread(target=app, daemon=True)
            h.start()
            try:
                entradas = [
                    {"clave": "k1", "origen": MAC, "destino": BOARD, "carril": "lan-tcp", "relevo": None, "vetar_directo": False, "carga": "mensaje", "bytes": 0, "duracion_s": 0},
                    {"clave": "k2", "origen": MAC, "destino": BOARD, "carril": "lan-tcp", "relevo": None, "vetar_directo": False, "carga": "archivo", "bytes": 1_048_576, "duracion_s": 0},
                ]
                regs = MP.lanzar(entradas, PM, historial=hist, espera_s=5, version="2026.12.13")
            finally:
                parar.set()
                h.join(1)
                PM.BANCO_DIR = viejo[0]
            self.assertEqual([o["tipo"] for o in vistas], ["prueba-mensaje", "prueba-archivo"])
            self.assertEqual([r["estado"] for r in regs], ["ok", "fallo"])
            lineas = [json.loads(x) for x in hist.read_text().splitlines()]
            self.assertEqual([x["clave"] for x in lineas], ["k1", "k2"])
            self.assertEqual(lineas[1]["motivo"], "sin-huella-destino")
            self.assertTrue(all(x["version"] == "2026.12.13" for x in lineas))

    def test_buzon_ocupado_no_lanza(self):
        with tempfile.TemporaryDirectory() as tmp:
            banco = Path(tmp) / "banco-llamadas"
            banco.mkdir()
            (banco / "orden.json").write_text(json.dumps({"id": "otra"}))
            viejo = PM.BANCO_DIR
            PM.BANCO_DIR = banco
            try:
                e = {"clave": "k1", "origen": MAC, "destino": BOARD, "carril": "lan-tcp", "relevo": None, "vetar_directo": False, "carga": "mensaje", "bytes": 0, "duracion_s": 0}
                regs = MP.lanzar([e], PM, historial=Path(tmp) / "h.jsonl", espera_s=1, espera_buzon_s=0.05, version="v")
            finally:
                PM.BANCO_DIR = viejo
            self.assertEqual(regs, [])
            self.assertEqual(json.loads((banco / "orden.json").read_text())["id"], "otra")


class Fallos(unittest.TestCase):
    def test_lee_el_resumen_que_deja_la_app(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = Path(tmp) / "fallos-matriz.json"
            r.write_text(json.dumps({"v": 1, "version": "v", "t": 1, "total": 3, "fallos": [
                {"origen": "62d50afc", "destino": "2f497ab2", "carril": "ble-gatt", "relevo": None, "carga": "mensaje", "estado": "fallo", "motivo": "sin-acuse"}]}))
            texto = MP.texto_fallos(MP.leer_fallos(r), {MAC[:8]: "MaggaBook", PHONE[:8]: "Maggaphone"})
            self.assertIn("MaggaBook → Maggaphone", texto)
            self.assertIn("sin-acuse", texto)
            self.assertIsNone(MP.leer_fallos(Path(tmp) / "no-existe.json"))


class Subcomando(unittest.TestCase):
    def test_el_subcomando_existe_y_lo_de_antes_sigue(self):
        for args in (["matriz", "generar", "--json"], ["matriz", "lanzar", "--seco"], ["matriz", "fallos"]):
            ns = PM.construir_parser().parse_args(args)
            self.assertTrue(callable(ns.func))
        self.assertTrue(callable(PM.construir_parser().parse_args(["catalogo", "resumen"]).func))


class ModoBleBan1222e(unittest.TestCase):
    PH = "2f497ab2-7abc-4e2e-9b94-ff3337e6984b"
    TB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"

    def test_el_ultimo_modo_de_cada_enlace_y_los_numeros_reusados(self):
        lineas = [
            f"2026-12-22T21:00:00Z web 2026-12-22T21:00:00Z · llamada · b1 · neurona {self.PH} · inicio paso=identidad ok",
            f"2026-12-22T21:00:01Z ble ble-enlace-llamada enlace=b3 neurona={self.TB} · n=1",
            "2026-12-22T21:00:02Z ble l2cap-kbps enlace=b1 · kbps=27",
            "2026-12-22T21:00:03Z ble l2cap-kbps enlace=b3 neurona=x · kbps=200",
            f"2026-12-22T21:00:04Z web (Maggaphone) 2026-12-22T21:00:04Z · nativa · l2cap-cerrado · b1 · neurona {self.TB} · cerrado",
            f"2026-12-22T21:00:05Z web 2026-12-22T21:00:05Z · canal-rapido · b3 · neurona {self.TB} · canal rápido cerrado: sigue por GATT",
        ]
        self.assertEqual(MP.parsear_modos_ble(lineas, {}), {self.PH: "ble-l2cap", self.TB: "ble-gatt"})

    def test_la_matriz_pide_bluetooth_en_su_modo_actual(self):
        ids = {"mac": MAC, "phone": self.PH}
        m = MP.generar(origen=MAC, ids=ids, directos={(self.PH, "ble-gatt"), (self.PH, "lan-tcp")}, tabla=set(), puertas=set(),
                       historial=[], ahora=T0, max_ordenes=1000, max_bytes=10**10, modos_ble={self.PH: "ble-l2cap"})
        carriles = {e["carril"] for e in m["entradas"] if e["destino"] == self.PH and e["carga"] == "mensaje"}
        self.assertEqual(carriles, {"ble-l2cap", "lan-tcp"})


if __name__ == "__main__":
    unittest.main()


class ArchivosLentosBan1222a(unittest.TestCase):
    """BAN1222A · por Bluetooth o por relevo el archivo es pequeño y la espera crece con su tamaño."""

    def test_tamano_segun_la_ruta(self):
        self.assertEqual(MP.bytes_archivo("lan-tcp", None), MP.BYTES_ARCHIVO)
        self.assertEqual(MP.bytes_archivo("ble-gatt", None), MP.BYTES_ARCHIVO_LENTO)
        self.assertEqual(MP.bytes_archivo("auto", BOX), MP.BYTES_ARCHIVO_LENTO)

    def test_la_espera_no_corta_antes_que_la_app(self):
        archivo = {"carga": "archivo", "bytes": MP.BYTES_ARCHIVO_LENTO, "duracion_s": 0}
        # La app espera el acuse 90 s + bytes / 2 kB/s: Python espera más que eso.
        self.assertGreater(MP.espera_de(archivo, 90), 90 + MP.BYTES_ARCHIVO_LENTO / 2000)
        grande = {"carga": "archivo", "bytes": MP.BYTES_ARCHIVO, "duracion_s": 0}
        self.assertGreater(MP.espera_de(grande, 90), 90 + MP.BYTES_ARCHIVO / 2000)
        self.assertEqual(MP.espera_de({"carga": "mensaje", "bytes": 0, "duracion_s": 0}, 90), 90)
        self.assertEqual(MP.espera_de({"carga": "llamada", "bytes": 0, "duracion_s": 10}, 90), 100)
