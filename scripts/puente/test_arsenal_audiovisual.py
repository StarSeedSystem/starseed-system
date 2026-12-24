"""Pruebas del arsenal audiovisual ARS1205 (sin red, sin ejecutar herramientas)."""
import json, os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arsenal_audiovisual as A

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class Arsenal1205(unittest.TestCase):
    def test_herramientas_con_campos(self):
        self.assertGreaterEqual(len(A.ARSENAL), 17)
        for h in A.ARSENAL:
            for k in ("id", "nombre", "repo", "tipo", "licencia", "nodos", "ruta", "como", "etapas"):
                self.assertIn(k, h, h["id"])
        self.assertEqual(len({h["id"] for h in A.ARSENAL}), len(A.ARSENAL))

    def test_no_activables_y_restricciones(self):
        por_id = {h["id"]: h for h in A.ARSENAL}
        self.assertEqual(por_id["gaze-correction"]["nodos"], [])
        self.assertEqual(por_id["gaze-correction"]["etapas"], [])
        self.assertIn("NC", por_id["mmaudio"]["licencia"])
        self.assertIn("aprobación", por_id["reverse-any-video"]["licencia"])

    def test_texto_por_etapa_sin_rutas_personales(self):
        for e in ("00", "02", "04", "05", "06", "07", "08", "09", "ps", "ida"):
            t = A.texto_para_etapa(e)
            self.assertLessEqual(len(t), 1800)
            for h in A.para_etapa(e):  # ninguna se pierde por el corte
                (self.assertIn if h["nodos"] else self.assertNotIn)(h["nombre"], t, e)
            self.assertNotIn("/Users/", t)
            self.assertNotIn("Maggasukha", t)
        self.assertIn("Blender", A.texto_para_etapa("04"))
        self.assertIn("librosa", A.texto_para_etapa("08"))
        self.assertEqual(A.texto_para_etapa("00"), "")

    def test_corte_por_herramienta_entera(self):
        t = A.texto_para_etapa("09", 700)
        self.assertLessEqual(len(t), 700)
        self.assertIn("También: ", t)
        self.assertEqual(t.count("("), t.count(")"))

    def test_lo_que_no_esta_listo_no_se_ofrece(self):
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory() as tmp:
            lista = {"id": "a", "nombre": "Lista", "ruta": tmp, "nodos": ["mac"], "como": "x", "etapas": ["08"], "licencia": ""}
            rota = dict(lista, id="b", nombre="Rota", exige=[os.path.join(tmp, "nada-*")])
            alterna = dict(lista, id="c", nombre="Alterna", exige=[(os.path.join(tmp, "no"), tmp)])
            with mock.patch.object(A, "ARSENAL", [lista, rota, alterna]), mock.patch.object(A, "_aqui_vive", lambda: True):
                t = A.texto_para_etapa("08")
                self.assertIn("NO disponibles ahora: Rota.", t)
                self.assertNotIn("Rota [", t)
                self.assertIn("Alterna [", t)
                self.assertTrue(A.estado()["b"]["falta"])
            with mock.patch.object(A, "ARSENAL", [rota]), mock.patch.object(A, "_aqui_vive", lambda: False):
                self.assertIn("Rota [", A.texto_para_etapa("08"))  # desde otro nodo no se puede saber

    def test_ficha_libreria_coherente(self):
        ruta = os.path.join(RAIZ, "config", "repos-libreria-1205.json")
        d = json.load(open(ruta))
        ids = {p["id"] for p in d["paquetes"]}
        # la librería 1205 cubre el conjunto base; el arsenal puede sumar herramientas
        self.assertTrue({"lib-" + h["id"] for h in A.ARSENAL}.issuperset(ids))
        gaze = [p for p in d["paquetes"] if p["id"] == "lib-gaze-correction"][0]
        self.assertEqual(gaze["preinstalar"], "nunca")
        self.assertNotIn("/Users/", json.dumps(d, ensure_ascii=False))

    def test_mcp_director_expone_arsenal(self):
        import mcp_director as M
        r = M.atender({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": "arsenal_audiovisual", "arguments": {"etapa": "08"}}})
        texto = r["result"]["content"][0]["text"]
        self.assertIn("librosa", texto)
        self.assertNotIn("/Users/", texto)

    def test_encolar_deja_definicion_en_cola_fuente(self):
        import tempfile
        import director_audiovisual as D
        with tempfile.TemporaryDirectory() as tmp:
            viejo = (D.OLAS, D.orquestadores)
            try:
                D.OLAS = tmp
                D.orquestadores = lambda: [{"cola": "cola-auto-prueba.json"}]
                json.dump([], open(os.path.join(tmp, "cola-auto-prueba.json"), "w"))
                D.encolar([{"id": "PRB1205A", "ola": "PRB1205", "prioridad": 50, "titulo": "t", "prompt": "p",
                            "archivos": [], "depende": []}])
                fuente = json.load(open(os.path.join(tmp, "cola-direccion-audiovisual.json")))
                viva = json.load(open(os.path.join(tmp, "cola-auto-prueba.json")))
            finally:
                D.OLAS, D.orquestadores = viejo
        self.assertIn("PRB1205A", [t["id"] for t in fuente])
        self.assertIn("PRB1205A", [t["id"] for t in viva])

    def test_director_inyecta_arsenal(self):
        import director_audiovisual as D
        self.assertIn("ARSENAL AUDIOVISUAL 1205", D.arsenal_para_etapa("04"))


if __name__ == "__main__":
    unittest.main()
