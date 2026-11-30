"""Historial resumido de la bitácora (HIS1129): reglas puras y la pasada con una nube y una Maggabox de mentira."""
import gzip, json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(__file__))
import historial_eventos as H


def fila(i, t, tipo, quien="enjambre", texto="x", datos=None, tarea=None):
    return {"id": i, "t": t, "tipo": tipo, "quien": quien, "texto": texto, "datos": datos, "tarea": tarea}


class Reglas(unittest.TestCase):
    def test_lo_que_no_es_telemetria_se_conserva_entero(self):
        filas = [fila(1, "2026-11-20 10:00:00+00", "fallo", texto="tsc sigue con 26 errores; rama ola/zW8 conservada", datos={"categoria": "integracion"}, tarea="zW8"),
                 fila(2, "2026-11-20 10:01:00+00", "commit", texto="abc1234 listo"),
                 fila(3, "2026-11-20 10:02:00+00", "mg_decision", quien="nodo:mac", datos={"accion": "lanzar_cola"})]
        cons, cifras, cuenta = H.condensar(filas)
        self.assertEqual([e["id"] for e in cons], [1, 2, 3])
        self.assertEqual(cons[0]["datos"], {"categoria": "integracion"})
        self.assertEqual(cuenta, {"leidas": 3, "telemetria": 0, "conservadas": 3})
        self.assertFalse(any(e.get("_muestra") for e in cons))

    def test_de_la_telemetria_queda_una_por_hora_y_emisor_la_ultima(self):
        filas = [fila(i, "2026-11-20 10:%02d:00+00" % m, "latido", texto="t%d" % i) for i, m in enumerate((0, 10, 20, 50), 1)]
        filas += [fila(5, "2026-11-20 11:05:00+00", "latido", texto="t5"), fila(6, "2026-11-20 10:30:00+00", "mg_latido", quien="nodo:a1", texto="a1")]
        cons, cifras, cuenta = H.condensar(filas)
        self.assertEqual(sorted(e["id"] for e in cons), [4, 5, 6])  # la última de las 10 h, la de las 11 h y la del otro emisor
        self.assertTrue(all(e["_muestra"] for e in cons))
        self.assertEqual(cuenta["telemetria"], 6)
        latidos = next(c for c in cifras if c["tipo"] == "latido")
        self.assertEqual((latidos["n"], latidos["primero"][:16], latidos["ultimo"][:16]), (5, "2026-11-20 10:00", "2026-11-20 11:05"))

    def test_el_mayor_hueco_del_dia_queda_anotado(self):
        filas = [fila(1, "2026-11-20 10:00:00+00", "mg_latido", quien="nodo:a1"), fila(2, "2026-11-20 10:05:00+00", "mg_latido", quien="nodo:a1"),
                 fila(3, "2026-11-20 11:35:00+00", "mg_latido", quien="nodo:a1")]
        _, cifras, _ = H.condensar(filas)
        self.assertEqual(cifras[0]["hueco_max_s"], 90 * 60)

    def test_la_foto_gigante_del_latido_se_recorta_y_dice_lo_que_quito(self):
        gordo = {"medios": [{"id": "m%d" % i, "relleno": "x" * 300} for i in range(200)], "resumen": "C3 escribiendo", "integradas": 188}
        cons, cifras, _ = H.condensar([fila(1, "2026-11-20 10:00:00+00", "latido", datos=gordo)])
        d = cons[0]["datos"]
        self.assertEqual((d["resumen"], d["integradas"]), ("C3 escribiendo", 188))
        self.assertIn("omitido: lista de 200", d["medios"])
        self.assertGreater(cifras[0]["bytes"], 60000)  # el peso real que tenía en la nube sí queda anotado
        self.assertLess(len(json.dumps(cons[0])), 600)

    def test_un_texto_larguisimo_se_corta_con_su_huella(self):
        largo = "e" * 5000
        cons, _, _ = H.condensar([fila(1, "2026-11-20 10:00:00+00", "fallo", texto=largo)])
        self.assertTrue(cons[0]["texto"].startswith("e" * H.TOPE_CAMPO))
        self.assertIn("cortado: 5000 caracteres, huella " + H.huella(largo), cons[0]["texto"])

    def test_el_mismo_fallo_con_otro_numero_u_otra_rama_es_la_misma_causa(self):
        self.assertEqual(H.causa("tsc sigue con 26 errores; rama ola/zW8 conservada"), H.causa("tsc sigue con 3 errores; rama ola/CX1 conservada"))
        self.assertNotEqual(H.causa("tsc sigue con 26 errores"), H.causa("vitest sigue fallando"))

    def test_lecciones_agrupa_fallos_cuenta_caidas_y_volumen(self):
        filas = [fila(i, "2026-11-%02d 10:00:00+00" % d, "fallo", texto="tsc sigue con %d errores; rama ola/T%d conservada" % (i, i), tarea="T%d" % i) for i, d in ((1, 3), (2, 4), (3, 9))]
        filas += [fila(4, "2026-11-05 09:00:00+00", "fallo", texto="vitest sigue fallando"), fila(5, "2026-10-30 09:00:00+00", "fallo", texto="de otro mes")]
        filas += [fila(6, "2026-11-06 01:00:00+00", "mg_latido", quien="nodo:a1"), fila(7, "2026-11-06 03:00:00+00", "mg_latido", quien="nodo:a1")]
        filas.sort(key=lambda f: f["t"])
        cons, cifras, _ = H.condensar(filas)
        md = H.lecciones(cons, cifras, "2026-11")
        self.assertIn("**3×** `fallo` · 2026-11-03 → 2026-11-09", md)
        self.assertIn("tareas: T1, T2, T3", md)
        self.assertIn("**1×** `fallo`", md)
        self.assertNotIn("de otro mes", md)
        self.assertIn("2026-11-06 · nodo:a1 · hueco de 120 min", md)
        self.assertIn("| fallo | 4 |", md)

    def test_nunca_se_borra_sin_copia_verificada(self):
        self.assertEqual(H.puede_borrar(True, True, 119)[0], True)
        self.assertEqual(H.puede_borrar(True, False, 480)[0], False)   # sin copia local, jamás
        self.assertEqual(H.puede_borrar(False, True, 119)[0], False)   # la Maggabox no contestó y la base no aprieta: se espera
        si, motivo = H.puede_borrar(False, True, 430)
        self.assertTrue(si)
        self.assertIn("pendiente de subir", motivo)
        self.assertEqual(H.puede_borrar(False, True, None)[0], False)

    def test_el_borrado_nombra_exactamente_las_filas_copiadas(self):
        q = H.sql_borrar([3, 7, 9])
        self.assertIn("where id in (3,7,9)", q)
        self.assertNotIn("now()", q)          # ni por reloj
        self.assertNotIn("<=", q)             # ni por rango
        self.assertIn("t < '2026-11-23 04:02:33.4+00' and id > 50", H.sql_leer(50, "2026-11-23 04:02:33.4+00"))
        with self.assertRaises(ValueError):
            H.sql_leer(0, "2026'; drop table x; --")


class NubeFalsa:
    """`llegan_tarde`: filas viejas que aparecen DESPUÉS de leer (un aparato que vuelca su cola con fechas antiguas)."""

    def __init__(self, filas, base_mb=120, llegan_tarde=()):
        self.filas, self.base, self.consultas, self.tarde = list(filas), base_mb, [], list(llegan_tarde)

    def __call__(self, q, tope=120):
        self.consultas.append(q)
        if q == H.SQL_CORTE:
            return [{"corte": "2026-11-23 04:02:33.4+00"}]
        if q.startswith("select id, t, tipo"):
            desde = int(q.split("and id > ")[1].split(" ")[0])
            r = [dict(f, bytes_datos=len(json.dumps(f["datos"])) if f["datos"] is not None else 0) for f in self.filas if f["id"] > desde][:H.TANDA_LEER]
            if len(r) < H.TANDA_LEER:
                self.filas += self.tarde
                self.tarde = []
            return r
        if q.startswith("with b as (delete"):
            ids = {int(x) for x in q.split("id in (")[1].split(")")[0].split(",")}
            antes = len(self.filas)
            self.filas = [f for f in self.filas if f["id"] not in ids]
            return [{"n": antes - len(self.filas)}]
        if "pg_database_size" in q:
            return [{"b": self.base * 1048576}]
        return []


class Pasada(unittest.TestCase):
    FILAS = [fila(1, "2026-11-20 10:00:00+00", "fallo", texto="tsc sigue con 2 errores"), fila(2, "2026-11-20 10:00:05+00", "latido"),
             fila(3, "2026-11-20 10:20:00+00", "latido"), fila(4, "2026-11-20 10:30:00+00", "commit", texto="abc1234")]

    def test_copia_sube_verifica_y_solo_entonces_borra(self):
        with tempfile.TemporaryDirectory() as d:
            nube, subidas = NubeFalsa(self.FILAS), []
            p = H.pasada(sql=nube, subir_fn=lambda c: (subidas.append(c), (True, "1 parte(s) subida(s) y verificada(s)"))[1], carpeta=d, registrar=lambda s: None)
            self.assertEqual((p["leidas"], p["conservadas"], p["borradas"]), (4, 3, 4))
            self.assertEqual(nube.filas, [])
            with open(os.path.join(d, "indice.json"), encoding="utf-8") as f:
                ind = json.load(f)
            with gzip.open(os.path.join(d, ind["partes"][0]["archivo"]), "rt", encoding="utf-8") as f:
                lineas = [json.loads(x) for x in f]
            self.assertEqual(lineas[0]["_cabecera"]["leidas"], 4)
            self.assertEqual([x["id"] for x in lineas if "id" in x], [1, 3, 4])
            self.assertTrue(os.path.isfile(os.path.join(d, "lecciones", "2026-11.md")))
            self.assertEqual([e["tipo"] for e in H.buscar(tipo="fallo", carpeta=d)], ["fallo"])
            self.assertEqual(len(H.buscar(texto="abc1234", carpeta=d)), 1)
            self.assertFalse(H.toca_hoy(d))

    def test_si_la_maggabox_no_contesta_guarda_aqui_y_no_borra(self):
        with tempfile.TemporaryDirectory() as d:
            nube = NubeFalsa(self.FILAS)
            p = H.pasada(sql=nube, subir_fn=lambda c: (False, "la Maggabox no contestó"), carpeta=d, registrar=lambda s: None)
            self.assertEqual(p["borradas"], 0)
            self.assertEqual(len(nube.filas), 4)
            self.assertIn("no se borra hasta subirla", p["decision"])
            with open(os.path.join(d, "indice.json"), encoding="utf-8") as f:
                self.assertEqual(len(json.load(f)["partes"]), 1)

    def test_en_seco_no_escribe_ni_borra(self):
        with tempfile.TemporaryDirectory() as d:
            nube = NubeFalsa(self.FILAS)
            p = H.pasada(seco=True, sql=nube, subir_fn=lambda c: self.fail("no debía subir"), carpeta=d, registrar=lambda s: None)
            self.assertIn("quitar esas 4 filas", p["haria"])
            self.assertEqual((len(nube.filas), os.listdir(d)), (4, []))

    def test_lo_que_llega_entre_leer_y_borrar_no_se_borra_sin_copia(self):
        # Regresión del 29-11: se fueron 2 filas sin copia porque el borrado era «lo viejo hasta el último id».
        with tempfile.TemporaryDirectory() as d:
            tardia = fila(2, "2026-11-20 09:00:00+00", "fallo", texto="llegó después de leer")
            filas = [f for f in self.FILAS if f["id"] != 2]
            nube = NubeFalsa(filas, llegan_tarde=[tardia])
            p = H.pasada(sql=nube, subir_fn=lambda c: (True, "ok"), carpeta=d, registrar=lambda s: None)
            self.assertEqual((p["leidas"], p["borradas"]), (3, 3))
            self.assertEqual([f["id"] for f in nube.filas], [2])   # sigue en la nube: irá en la pasada siguiente
            self.assertNotIn("aviso", p)

    def test_un_intento_cortado_no_se_relanza_enseguida(self):
        import datetime as dt
        with tempfile.TemporaryDirectory() as d:
            ahora = dt.datetime(2026, 11, 30, 4, 0, tzinfo=dt.timezone.utc)
            self.assertTrue(H.toca_hoy(d, ahora))
            H.anotar_intento(d, ahora)
            self.assertFalse(H.toca_hoy(d, ahora + dt.timedelta(hours=1)))
            self.assertTrue(H.toca_hoy(d, ahora + dt.timedelta(hours=7)))

    def test_sin_eventos_viejos_no_hace_nada(self):
        with tempfile.TemporaryDirectory() as d:
            p = H.pasada(sql=NubeFalsa([]), subir_fn=lambda c: (True, "0 parte(s)"), carpeta=d, registrar=lambda s: None)
            self.assertIn("no hay eventos", p["nada"])
            self.assertEqual(p["borradas"], 0)


if __name__ == "__main__":
    unittest.main()
