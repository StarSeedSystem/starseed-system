"""
Tests para bocetos_storyboard.py.
Verificación de la lógica de generación de bocetos sin conexión a red o Blender real (DAV1201C).
"""
import unittest
from scripts.puente.bocetos_storyboard import (
    crear_generador, BocetoConfig, EscenaStoryboard, 
    GeneradorBocetos, verificar_aprobacion_mensaje,
    generar_bocetos_desde_storyboard, ESTADO_APROBADO, ESTADO_PENDIENTE
)


class TestBocetosStoryboard(unittest.TestCase):
    def test_verificacion_aprobacion(self):
        generador = crear_generador()
        self.assertTrue(generador.verificar_aprobacion("#1 sí"))
        self.assertTrue(generador.verificar_aprobacion("Aprobado, #2 sí"))
        self.assertTrue(generador.verificar_aprobacion("#4 sí"))
        self.assertFalse(generador.verificar_aprobacion("No aprobado"))
        self.assertFalse(generador.verificar_aprobacion(""))
        self.assertFalse(generador.verificar_aprobacion("sí sin numero"))

    def test_verificacion_aprobacion_mensaje_funcion(self):
        self.assertTrue(verificar_aprobacion_mensaje("#1 sí"))
        self.assertTrue(verificar_aprobacion_mensaje("#2 sí, vamos con esa versión"))
        self.assertFalse(verificar_aprobacion_mensaje("Necesito cambios"))

    def test_boceto_config_num_fotogramas_restringido(self):
        config = BocetoConfig("PRD1201", "escena01", num_fotogramas=10)
        self.assertEqual(config.num_fotogramas, 8)
        config2 = BocetoConfig("PRD1201", "escena01", num_fotogramas=2)
        self.assertEqual(config2.num_fotogramas, 4)
        config3 = BocetoConfig("PRD1201", "escena01", num_fotogramas=6)
        self.assertEqual(config3.num_fotogramas, 6)

    def test_escena_storyboard_creacion(self):
        escena = EscenaStoryboard(
            numero=1,
            dibujo="Plano medio del protagonista",
            duracion=4.5,
            descripcion="El personaje camina hacia la cámara",
            prompt_boceto="Blender: caminata hacia cámara, iluminación dorada"
        )
        self.assertEqual(escena.numero, 1)
        self.assertEqual(escena.prompt_boceto, "Blender: caminata hacia cámara, iluminación dorada")

    def test_generador_bocetos_escena(self):
        generador = crear_generador()
        config = BocetoConfig("PRD1201", "escena01", num_fotogramas=5)
        escena = EscenaStoryboard(1, "Plano test", 3.0, "Descripcion test", "Prompt test")
        resultado = generador.generar_bocetos_escena(config, escena)
        
        self.assertEqual(resultado["estado"], ESTADO_PENDIENTE)
        self.assertEqual(resultado["proyecto"], "PRD1201")
        self.assertEqual(resultado["escena"], "escena01")
        self.assertEqual(resultado["numero_escena"], 1)
        self.assertEqual(resultado["metadatos"]["num_fotogramas"], 5)
        self.assertIn("timestamp", resultado["metadatos"])

    def test_generar_proyecto_completo(self):
        generador = crear_generador()
        config = BocetoConfig("PRD1201", "storyboard-01", num_fotogramas=6)
        escenas = [
            EscenaStoryboard(1, "Plano A", 3.0, "Desc 1", "Prompt 1"),
            EscenaStoryboard(2, "Plano B", 4.5, "Desc 2", "Prompt 2")
        ]
        resultado = generador.generar_proyecto(config, escenas)
        
        self.assertEqual(resultado["estado"], ESTADO_APROBADO)
        self.assertEqual(resultado["proyecto"], "PRD1201")
        self.assertEqual(resultado["total_escenas"], 2)
        self.assertEqual(len(resultado["escenas"]), 2)

    def test_a_leer_drive_con_datos(self):
        generador = crear_generador()
        storyboard_json = {
            "aprobado": True,
            "escenas": [
                {"numero": 1, "dibujo": "Plano 1", "duracion": 3.0, 
                 "descripcion": "Desc 1", "prompt_boceto": "Prompt 1"},
                {"numero": 2, "dibujo": "Plano 2", "duracion": 4.0, 
                 "descripcion": "Desc 2", "prompt_boceto": "Prompt 2"}
            ]
        }
        escenas = generador.a_leer_drive(storyboard_json)
        self.assertEqual(len(escenas), 2)
        self.assertIsInstance(escenas[0], EscenaStoryboard)
        self.assertEqual(escenas[0].numero, 1)

    def test_a_leer_drive_vacio(self):
        generador = crear_generador()
        escenas = generador.a_leer_drive({})
        self.assertEqual(len(escenas), 0)

    def test_generar_bocetos_desde_storyboard_aprobado(self):
        storyboard_json = {
            "aprobado": True,
            "id": "storyboard-01",
            "escenas": [
                {"numero": 1, "dibujo": "Plano test", "duracion": 3.0,
                 "descripcion": "Descripcion de prueba", "prompt_boceto": "Prompt de boceto"}
            ]
        }
        resultado = generar_bocetos_desde_storyboard(storyboard_json, "PRD1201", 4)
        self.assertEqual(resultado["estado"], ESTADO_APROBADO)
        self.assertEqual(resultado["proyecto"], "PRD1201")
        self.assertEqual(resultado["total_escenas"], 1)

    def test_generar_bocetos_storyboard_no_aprobado(self):
        storyboard_json = {
            "aprobado": False,
            "escenas": [{"numero": 1, "dibujo": "Plano test", "duracion": 3.0, "descripcion": "Desc"}]
        }
        resultado = generar_bocetos_desde_storyboard(storyboard_json, "PRD1201")
        self.assertEqual(resultado["estado"], ESTADO_PENDIENTE)
        self.assertIn("error", resultado)

    def test_preparar_para_drive(self):
        generador = crear_generador()
        config = BocetoConfig("PRD1201", "escena01")
        escena = EscenaStoryboard(1, "Plano test", 3.0, "Desc", "Prompt")
        resultado = generador.generar_bocetos_escena(config, escena)
        output_json = generador.preparar_para_drive(resultado)
        
        self.assertIn('"estado"', output_json)
        self.assertIn("PRD1201", output_json)

if __name__ == '__main__':
    unittest.main()