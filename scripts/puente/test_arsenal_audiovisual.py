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
            self.assertLessEqual(len(t), 900)
            self.assertNotIn("/Users/", t)
            self.assertNotIn("Maggasukha", t)
        self.assertIn("Blender", A.texto_para_etapa("04"))
        self.assertIn("librosa", A.texto_para_etapa("08"))
        self.assertEqual(A.texto_para_etapa("00"), "")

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
