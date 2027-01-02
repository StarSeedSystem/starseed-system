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
                      "Dónde está:", "(https://starseed-os.vercel.app/library?tab=personal&ruta=x)", "Opciones:", "\nA) uno", "Notas de dirección:", "responde aquí"):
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


class DetectarMensaje(unittest.TestCase):
    """Pruebas para detectar_tipo_mensaje y anotar_desde_mensaje (captura automática)."""

    def test_detecta_eleccion_con_numero_paso(self):
        tipo, detalle = PA.detectar_tipo_mensaje("#03 04: elijo la opción B")
        self.assertEqual(tipo, "eleccion")
        self.assertEqual(detalle, "la opción B")

    def test_detecta_eleccion_con_hash_paso(self):
        tipo, detalle = PA.detectar_tipo_mensaje("#03 #04: elijo la opción B")
        self.assertEqual(tipo, "eleccion")
        self.assertEqual(detalle, "la opción B")

    def test_detecta_nota_minuscula(self):
        tipo, detalle = PA.detectar_tipo_mensaje("nota: revisar los colores del fondo")
        self.assertEqual(tipo, "detalle")
        self.assertEqual(detalle, "revisar los colores del fondo")

    def test_detecta_nota_con_texto_antes(self):
        tipo, detalle = PA.detectar_tipo_mensaje("Algo previo nota: esto es una nota")
        self.assertEqual(tipo, "detalle")
        self.assertEqual(detalle, "esto es una nota")

    def test_detecta_observacion_con_tilde(self):
        tipo, detalle = PA.detectar_tipo_mensaje("observación: el timing está desfasado")
        self.assertEqual(tipo, "observacion")
        self.assertEqual(detalle, "el timing está desfasado")

    def test_detecta_observacion_sin_tilde(self):
        tipo, detalle = PA.detectar_tipo_mensaje("observacion: el timing está desfasado")
        self.assertEqual(tipo, "observacion")
        self.assertEqual(detalle, "el timing está desfasado")

    def test_no_detecta_mensaje_comun(self):
        tipo, detalle = PA.detectar_tipo_mensaje("Hola, ¿cómo va todo?")
        self.assertIsNone(tipo)
        self.assertIsNone(detalle)

    def test_charla_con_numero_no_es_eleccion(self):
        # Un saludo con «NN: elijo» no es una elección de proyecto.
        tipo, _ = PA.detectar_tipo_mensaje("hola 04: elijo saludar")
        self.assertIsNone(tipo)

    def test_eleccion_con_proyecto_numerico_sin_almohadilla(self):
        tipo, detalle = PA.detectar_tipo_mensaje("03 04: elijo B")
        self.assertEqual((tipo, detalle), ("eleccion", "B"))

    def test_anotar_desde_mensaje_eleccion(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            tipo, texto, eleccion = PA.anotar_desde_mensaje("#03 04: elijo B", proyecto_base="#03", autor="Maggasukha", libro=libro)
            self.assertEqual(tipo, "eleccion")
            self.assertEqual(texto, "B")
            self.assertEqual(eleccion, "B")
            notas = PA.notas("#03", libro=libro)
            self.assertEqual(len(notas), 1)
            self.assertEqual(notas[0]["tipo"], "eleccion")
            self.assertEqual(notas[0]["eleccion"], "B")

    def test_anotar_desde_mensaje_nota(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            tipo, texto, eleccion = PA.anotar_desde_mensaje("nota: cambiar fuente", proyecto_base="#03", autor="Maggasukha", libro=libro)
            self.assertEqual(tipo, "detalle")
            self.assertEqual(texto, "cambiar fuente")
            self.assertIsNone(eleccion)
            notas = PA.notas("#03", libro=libro)
            self.assertEqual(notas[0]["tipo"], "detalle")

    def test_anotar_desde_mensaje_observacion(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            tipo, texto, eleccion = PA.anotar_desde_mensaje("observación: falta contraste", proyecto_base="#03", autor="Maggasukha", libro=libro)
            self.assertEqual(tipo, "observacion")
            self.assertEqual(texto, "falta contraste")
            self.assertIsNone(eleccion)
            notas = PA.notas("#03", libro=libro)
            self.assertEqual(notas[0]["tipo"], "observacion")

    def test_anotar_desde_mensaje_ignora_otros(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            tipo, texto, eleccion = PA.anotar_desde_mensaje("mensaje normal", proyecto_base="#03", libro=libro)
            self.assertIsNone(tipo)
            self.assertIsNone(texto)
            self.assertIsNone(eleccion)
            notas = PA.notas("#03", libro=libro)
            self.assertEqual(len(notas), 0)


class MCPNotasProduccion(unittest.TestCase):
    """Pruebas para la herramienta MCP notas_produccion (vía parte_avance)."""

    def test_leer_notas_vacio(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            # Simular llamada MCP: accion=leer
            notas = PA.notas(proyecto="#03", libro=libro)
            self.assertEqual(notas, [])

    def test_leer_notas_con_filtro_proyecto_y_paso(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            PA.anotar("#03", "04", "decision", "primera", libro=libro)
            PA.anotar("#03", "05", "decision", "segunda", libro=libro)
            PA.anotar("#04", "01", "decision", "tercera", libro=libro)
            notas = PA.notas(proyecto="#03", paso="04", libro=libro)
            self.assertEqual(len(notas), 1)
            self.assertEqual(notas[0]["texto"], "primera")

    def test_agregar_nota_requiere_tipo_y_texto(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            PA.anotar("#03", "04", "eleccion", "opción A", libro=libro)
            notas = PA.notas(proyecto="#03", libro=libro)
            self.assertEqual(len(notas), 1)
            self.assertEqual(notas[0]["tipo"], "eleccion")

    def test_limite_notas_por_defecto_40(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            for i in range(50):
                PA.anotar("#03", "04", "detalle", f"nota {i}", libro=libro)
            notas = PA.notas(proyecto="#03", libro=libro)
            self.assertEqual(len(notas), 40)  # límite por defecto de parte_avance

    def test_limite_notas_personalizado(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            for i in range(20):
                PA.anotar("#03", "04", "detalle", f"nota {i}", libro=libro)
            notas = PA.notas(proyecto="#03", n=8, libro=libro)
            self.assertEqual(len(notas), 8)  # límite personalizado (MCP usa 8 por defecto)

    def test_limite_notas_respetado_en_lectura(self):
        with tempfile.TemporaryDirectory() as d:
            libro = os.path.join(d, "n.jsonl")
            for i in range(15):
                PA.anotar("#03", "04", "detalle", f"nota {i}", libro=libro)
            # Simular llamada MCP con limite=5
            notas = PA.notas(proyecto="#03", n=5, libro=libro)
            self.assertEqual(len(notas), 5)
            # Verificar que son las últimas 5
            self.assertEqual(notas[0]["texto"], "nota 10")
            self.assertEqual(notas[-1]["texto"], "nota 14")


if __name__ == "__main__":
    unittest.main()
