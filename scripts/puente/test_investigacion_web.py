"""Pruebas para MAT1201C: investigación web con citas literales verificadas."""
import json
import os
import tempfile
import unittest
from unittest import mock

import investigacion_web as IW


class TestInvestigacionWeb(unittest.TestCase):
    """Pruebas puras sin red para el módulo de investigación web."""

    def test_formato_cita_valido(self):
        """Una cita válida tiene ≤ 25 palabras, medio, fecha, URL, fecha consulta."""
        cita = IW.CitaLiteral(
            texto="El nuevo plan incluye 46 actuaciones y más de 3,5 millones",
            medio="Ajuntament de Barcelona",
            fecha_publicacion="2026-01-15",
            url="https://ejemplo.org/plan",
            fecha_consulta="2026-12-01",
        )
        self.assertLessEqual(len(cita.texto.split()), 25)
        self.assertTrue(cita.url.startswith("https://"))
        self.assertEqual(cita.estado, "por_verificar")

    def test_cita_muy_larga_se_rechaza(self):
        """Cita con > 25 palabras lanza ValueError."""
        with self.assertRaises(ValueError):
            IW.CitaLiteral(
                texto="Esta cita tiene claramente muchas más de veinticinco palabras para que falle la validación sin duda alguna y más palabras extra aquí ahora mismo hoy sí",
                medio="Test",
                fecha_publicacion="2026-01-15",
                url="https://ejemplo.org/plan",
                fecha_consulta="2026-12-01",
            )

    def test_normalizar_texto_para_busqueda(self):
        """Normaliza comillas, espacios y HTML para comparar con página."""
        self.assertEqual(IW.normalizar("«Hola» mundo"), "hola mundo")
        self.assertEqual(IW.normalizar('"Hola"  mundo'), "hola mundo")
        self.assertEqual(IW.normalizar("<p>Hola&nbsp;mundo</p>"), "hola mundo")

    def test_verificar_cita_en_pagina(self):
        """Verifica si la cita normalizada aparece en el texto normalizado de la página."""
        pagina = "<p>El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros.</p>"
        cita = "El nuevo plan incluye 46 actuaciones y más de 3,5 millones"
        self.assertTrue(IW.cita_en_pagina(cita, pagina))

    def test_verificar_cita_no_en_pagina(self):
        """Cita que no aparece devuelve False."""
        pagina = "<p>Nada que ver aquí.</p>"
        cita = "El nuevo plan incluye 46 actuaciones"
        self.assertFalse(IW.cita_en_pagina(cita, pagina))

    def test_estado_verificacion_url_viva_cita_hallada(self):
        """URL 200 y cita en página → verificada."""
        self.assertEqual(IW.estado_verificacion(200, True), "verificada")

    def test_estado_verificacion_url_viva_cita_no_hallada(self):
        """URL 200 pero cita no en página → url_viva_cita_por_verificar."""
        self.assertEqual(IW.estado_verificacion(200, False), "url_viva_cita_por_verificar")

    def test_estado_verificacion_url_muerta(self):
        """URL no 200 → por_verificar con código."""
        self.assertEqual(IW.estado_verificacion(404, True), "por_verificar (404)")
        self.assertEqual(IW.estado_verificacion(500, False), "por_verificar (500)")

    def test_resultado_investigacion_formato_estandar(self):
        """La salida sigue el formato starseed-imaginacion-agentes/1."""
        resultado = IW.ResultadoInvestigacion(
            propuestas=[
                IW.Propuesta(titulo="Hallazgos", cuerpo="Contenido"),
                IW.Propuesta(titulo="Verificación", cuerpo="Tabla"),
            ],
            verificacion="1 de 2 fuentes verificadas",
        )
        doc = resultado.a_documento(
            tarea="PAZ1202-03-05-INV",
            contexto="paz1202:3:05:inv",
            agente="investigador-audiovisual",
            modelo="hermes/web",
        )
        self.assertEqual(doc["formato"], "starseed-imaginacion-agentes")
        self.assertEqual(doc["version"], 1)
        self.assertEqual(doc["motor"], "hermes")
        self.assertEqual(doc["modelo"], "hermes/web")
        self.assertIn("verificacion", doc)

    def test_extraer_citas_de_texto(self):
        """Extrae citas entre comillas de un texto con URLs cercanas."""
        texto = ('Hallazgo: «El plan tiene 46 actuaciones» https://ejemplo.org/plan\n'
                 'Otro: "Dato importante" https://otro.org/dato')
        citas = IW.extraer_citas_con_url(texto)
        self.assertEqual(len(citas), 2)
        self.assertEqual(citas[0][0], "El plan tiene 46 actuaciones")
        self.assertEqual(citas[0][1], "https://ejemplo.org/plan")

    def test_investigar_con_hermes_sin_red(self):
        """Prueba pura: simula hermes -z y verifica la salida sin llamada real."""
        with mock.patch.object(IW.subprocess, "run") as mock_run:
            mock_run.return_value = mock.Mock(
                returncode=0,
                stdout=json.dumps({
                    "propuestas": [
                        {"titulo": "Hallazgos", "cuerpo": "«Cita literal verificada» https://x.org/a"},
                        {"titulo": "Ideas", "cuerpo": "Ideas variadas"},
                    ]
                })
            )
            with mock.patch.object(IW, "verificar_citas", return_value=(
                [("https://x.org/a", "verificada", 1, 1)], "1 de 1 fuentes verificadas"
            )):
                res = IW.investigar_con_hermes("prompt de prueba", "tid-test")
        self.assertEqual(len(res.propuestas), 3)  # 2 originales + verificación
        self.assertEqual(res.propuestas[-1].titulo, "Verificación de fuentes y citas (MetaGenesis)")

    def test_guardar_resultado_crea_directorio(self):
        """Guarda el JSON en la ruta esperada creando directorios."""
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "starseed_memory_root", "imaginacion", "agentes", "test.json")
            resultado = IW.ResultadoInvestigacion(
                propuestas=[IW.Propuesta(titulo="T", cuerpo="C")],
                verificacion="ok",
            )
            IW.guardar_resultado(resultado, ruta, "test-tid", "contexto", "agente", "hermes/web")
            self.assertTrue(os.path.exists(ruta))
            doc = json.load(open(ruta))
            self.assertEqual(doc["tarea"], "test-tid")


if __name__ == "__main__":
    unittest.main()
