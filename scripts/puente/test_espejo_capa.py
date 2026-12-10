import os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import espejo_capa as E
import director_audiovisual as D
import parte_avance as PA


class EspejoDrive1206(unittest.TestCase):
    def test_lee_ruta_y_archivo_de_un_enlace_de_la_biblioteca(self):
        rel = "4 · Identidad y personajes/Avatares de Astraura/Aurora/03 Ronda 3 · look y vestuarios"
        self.assertEqual(E.ruta_de_enlace(D.enlace_biblioteca_capa(rel)), (rel, ""))
        self.assertEqual(E.ruta_de_enlace(D.enlace_biblioteca_capa(rel, "hoja.jpg")), (rel, "hoja.jpg"))
        self.assertEqual(E.ruta_de_enlace("https://drive.google.com/x"), (None, None))

    def test_cada_ubicacion_de_la_capa_recibe_su_gemela_en_drive_y_copia_una_vez(self):
        rel, llamadas = "1 · Películas y ensayos/#03 x/Piloto", []

        def esp(ruta, arch, copiar=True):
            llamadas.append((ruta, arch, copiar))
            return {"ok": True, "enlace": "https://drive.google.com/%s" % ("file" if arch else "folder")}
        p = {"ubicaciones": [{"medio": "Biblioteca (Maggabox)", "que": "carpeta", "enlace": D.enlace_biblioteca_capa(rel)},
                             {"medio": "Biblioteca (Maggabox)", "que": "hoja", "enlace": D.enlace_biblioteca_capa(rel, "a.jpg")},
                             {"medio": "Mac", "enlace": "~/taller"}]}
        q = E.espejar_ubicaciones(p, esp)
        self.assertEqual([u["medio"] for u in q["ubicaciones"]],
                         ["Biblioteca (Maggabox)", "Google Drive", "Biblioteca (Maggabox)", "Google Drive", "Mac"])
        self.assertEqual([c[2] for c in llamadas], [True, False])

    def test_sin_drive_montado_avisa_y_no_falla(self):
        rel = "4 · Identidad y personajes/Avatares de Astraura/Aurora"
        q = E.espejar_ubicaciones({"ubicaciones": [{"medio": "Biblioteca", "enlace": D.enlace_biblioteca_capa(rel)}]},
                                  lambda r, a, copiar=True: {"ok": False, "error": "Google Drive no está montado"})
        self.assertEqual(len(q["ubicaciones"]), 1)
        self.assertIn("no se pudo copiar", q["notas"][0])

    def test_espejar_copia_en_la_misma_ruta_y_toma_el_enlace(self):
        with tempfile.TemporaryDirectory() as raiz:
            vistos = []
            r = E.espejar("1 · Películas y ensayos/#03 x", "", raiz=raiz, traer_fn=lambda rel, dest: vistos.append(dest) or 10,
                          id_fn=lambda ruta: "ABC")
        self.assertTrue(vistos[0].endswith("1 · Películas y ensayos/#03 x"))
        self.assertEqual(r["enlace"], "https://drive.google.com/drive/folders/ABC")

    def test_las_pruebas_del_parte_no_copian_a_drive(self):
        with tempfile.TemporaryDirectory() as d:
            r = PA.publicar({"proyecto": "x", "ubicaciones": [{"medio": "Biblioteca", "enlace": D.enlace_biblioteca_capa("a/b")}]},
                            publicar_fn=lambda *a, **k: {"ok": True, "id": "1"}, libro=os.path.join(d, "l.jsonl"))
        self.assertNotIn("Google Drive", r["texto"])

    def test_manifiesto_unificado_fusiona_drive_y_maggabox_con_gdoc(self):
        import json as _json
        with tempfile.TemporaryDirectory() as tmp:
            drv = os.path.join(tmp, "drive")
            os.makedirs(os.path.join(drv, "1 · Películas/#03 Paz"))
            with open(os.path.join(drv, "1 · Películas/#03 Paz/indice.gdoc"), "w", encoding="utf-8") as f:
                _json.dump({"doc_id": "DOC123"}, f)
            dest = os.path.join(tmp, "manifiesto.json")
            capas = os.path.join(tmp, "capas.json")
            m = E.generar_manifiesto_unificado(sincronizar_maggabox=False, raiz_drv=drv, destino=dest, capas_ruta=capas, consultar_maggabox=False)
            self.assertEqual(m["total_carpetas"], 2)
            self.assertEqual(m["total_archivos"], 1)
            gdoc = next(x for x in m["items"] if x["nombre"] == "indice.gdoc")
            self.assertEqual(gdoc["driveLink"], "https://docs.google.com/document/d/DOC123/edit")
            self.assertTrue(os.path.exists(capas))


if __name__ == "__main__":
    unittest.main()
