"""Pruebas de los partes de avance y del libro de notas del canal de diseño (PAV1205). Sin red."""
import os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parte_avance as PA

P = {"proyecto": "#03 «Una solución para la paz :)»", "paso": "04 Bocetos", "parte": "Previz", "estado": "elegir",
     "que_es": "q", "contexto": "c", "proposito": "p", "datos_tecnicos": ["Blender 5.2"],
     "ubicaciones": [{"medio": "Biblioteca (Maggabox)", "que": "carpeta", "enlace": "/library?tab=personal&ruta=x"},
                     {"medio": "Mac", "enlace": "~/taller"}],
     "opciones": [{"id": "A", "nombre": "uno", "que": "x"}], "notas": ["n"]}


class Partes1205(unittest.TestCase):
    def test_texto_lleva_todo_lo_pedido(self):
        t = PA.texto_parte(P)
        for trozo in ("#03", "04 Bocetos", "Qué es: q", "Contexto: c", "Para qué se usa: p", "Datos técnicos:", "• Blender 5.2",
                      "Dónde está:", "/library?tab=personal&ruta=x", "Opciones:", "• A) uno", "Notas de dirección:", "responde aquí"):
            self.assertIn(trozo, t)

    def test_publica_un_solo_mensaje_y_anota(self):
        with tempfile.TemporaryDirectory() as d:
            libro, vistos = os.path.join(d, "n.jsonl"), []

            def pub(texto, adjuntos, de="", contexto=None):
                vistos.append((texto, adjuntos, contexto)); return {"ok": True, "id": "aud-1"}
            r = PA.publicar(P, publicar_fn=pub, libro=libro)
            self.assertTrue(r["ok"]); self.assertEqual(len(vistos), 1)
            self.assertEqual(len(vistos[0][1]), 1)  # solo los enlaces reales van como adjunto (la ruta de la Mac no)
            n = PA.notas(libro=libro)
            self.assertEqual(n[-1]["tipo"], "parte"); self.assertEqual(n[-1]["opciones"][0]["id"], "A")

    def test_libro_de_notas_filtra_y_valida(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            PA.anotar("#03", "04", "decision", "sin tronos", "Maggasukha", libro=libro)
            PA.anotar("Avatar Aurora", "01", "eleccion", "B", "Maggasukha", eleccion="B", libro=libro)
            self.assertEqual(len(PA.notas("#03", libro=libro)), 1)
            self.assertEqual(PA.notas("Avatar Aurora", "01", libro=libro)[0]["eleccion"], "B")
            with self.assertRaises(ValueError):
                PA.anotar("#03", "04", "chisme", "x", libro=libro)


if __name__ == "__main__":
    unittest.main()
