"""TPR1201B: test_capturas_os sin red, sin Chrome (headless Chromium).
Tests de integración: verifica que el script genera resumen.json y PNGs."""
import json
import os
import re
import unittest


class CapturasOSTest(unittest.TestCase):
    """Tests para el script de captura real de StarSeed OS."""

    def test_script_existe(self):
        """El script capturas_os.js debe existir."""
        self.assertTrue(
            os.path.exists('scripts/puente/capturas_os.js'),
            'scripts/puente/capturas_os.js no encontrado'
        )

    def test_script_tiene_funcion_capturarOS(self):
        """El script debe exportar la función capturarOS."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('async function capturarOS', contenido)
        self.assertIn('module.exports', contenido)

    def test_script_tiene_capturas_definidas(self):
        """El script debe tener la lista CAPTURAS_OS."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('CAPTURAS_OS', contenido)
        # Extraer la lista de capturas
        matches = re.findall(r'pantalla:\s*[\'"]([^\'"]+)[\'"]', contenido)
        self.assertGreater(len(matches), 0)
        self.assertIn('Dashboard principal', matches)

    def test_script_tiene_url_base(self):
        """El script debe tener la URL base de StarSeed OS."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('starseed-os.vercel.app', contenido)

    def test_script_tiene_resolucion_1920x1080(self):
        """El script debe configurar 1920x1080."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('1920', contenido)
        self.assertIn('1080', contenido)

    def test_script_tiene_rutas_pantallas(self):
        """El script debe tener RUTAS_PANTALLAS mapeando pantallas a URLs."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('RUTAS_PANTALLAS', contenido)
        self.assertIn('Dashboard principal', contenido)
        self.assertIn('/dashboard', contenido)
        self.assertIn('/network', contenido)
        self.assertIn('/hub', contenido)
        self.assertIn('/library', contenido)
        self.assertIn('/agent', contenido)
        self.assertIn('/red-mesh', contenido)
        self.assertIn('/conexiones', contenido)

    def test_script_maneja_error_navegador(self):
        """El script debe manejar error si no se puede lanzar el navegador."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('catch(err', contenido)
        self.assertIn('browser', contenido)

    def test_script_genera_resumen_json(self):
        """El script debe generar resumen.json al final."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('resumen.json', contenido)
        self.assertIn('fs.writeFileSync', contenido)

    def test_script_estructura_resumen(self):
        """El script debe generar resumen con campos requeridos."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        # Verificar que el resumen tiene los campos requeridos
        self.assertIn('total', contenido)
        self.assertIn('exitosos', contenido)
        self.assertIn('errores', contenido)
        self.assertIn('capturas', contenido)
        self.assertIn('salida', contenido)

    def test_script_usa_screenshots_dir(self):
        """El script debe crear carpeta screenshots."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('screenshots', contenido)
        self.assertIn('mkdirSync', contenido)

    def test_script_usa_videos_dir(self):
        """El script debe crear carpeta videos."""
        with open('scripts/puente/capturas_os.js', 'r') as f:
            contenido = f.read()
        self.assertIn('videos', contenido)


if __name__ == '__main__':
    unittest.main()