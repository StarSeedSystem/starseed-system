# -*- coding: utf-8 -*-
"""TPR1201B · Pruebas puras de capturas OS con Playwright (sin red)."""
import os
import sys
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


class TestSeguro(unittest.TestCase):
    """Pruebas para la función de sanitización de nombres de archivo."""

    def test_reemplaza_caracteres_especiales(self):
        from capturas_os import seguro
        self.assertEqual(seguro("archivo<con>caracteres:especiales"), "archivo_con_caracteres_especiales")

    def test_reemplaza_barras(self):
        from capturas_os import seguro
        self.assertEqual(seguro("nombre/con/barra"), "nombre_con_barra")

    def test_recorta_espacios(self):
        from capturas_os import seguro
        self.assertEqual(seguro("  espacios  "), "espacios")

    def test_limita_a_80_caracteres(self):
        from capturas_os import seguro
        largo = "a" * 100
        self.assertEqual(len(seguro(largo)), 80)

    def test_devuelve_captura_para_vacio(self):
        from capturas_os import seguro
        self.assertEqual(seguro(""), "captura")
        self.assertEqual(seguro(None), "captura")

    def test_normaliza_unicode(self):
        from capturas_os import seguro
        self.assertEqual(seguro("café"), "cafe")
        self.assertEqual(seguro("niño"), "nin_o")


class TestRutasPantallas(unittest.TestCase):
    """Pruebas para el mapa de rutas de pantallas conocidas."""

    def test_devuelve_mapa_con_rutas_conocidas(self):
        from capturas_os import rutas_pantallas
        mapa = rutas_pantallas()
        self.assertEqual(mapa["Dashboard principal"], "/dashboard")
        self.assertEqual(mapa["Network feed"], "/network")
        self.assertEqual(mapa["Hub de comunidades"], "/hub")
        self.assertEqual(mapa["Biblioteca"], "/library")
        self.assertEqual(mapa["Perfil de usuario"], "/profile/test-user")
        self.assertEqual(mapa["Agentes IA"], "/agent")
        self.assertEqual(mapa["Red Mesh 3D"], "/red-mesh")
        self.assertEqual(mapa["Trinity Dock"], "/dashboard")
        self.assertEqual(mapa["Conexiones"], "/conexiones")
        self.assertEqual(mapa["Configuracion"], "/agent?tab=settings")


class TestResolverDestino(unittest.TestCase):
    """Pruebas para la resolución de destinos de captura."""

    def setUp(self):
        from capturas_os import rutas_pantallas
        self.mapa = rutas_pantallas()

    def test_devuelve_raiz_para_pantalla_vacia(self):
        from capturas_os import resolver_destino
        self.assertEqual(resolver_destino({"pantalla": ""}, self.mapa), "/")
        self.assertEqual(resolver_destino({"pantalla": "   "}, self.mapa), "/")
        self.assertEqual(resolver_destino({}, self.mapa), "/")

    def test_devuelve_urls_absolutas_tal_cual(self):
        from capturas_os import resolver_destino
        self.assertEqual(resolver_destino({"pantalla": "https://example.com/page"}, self.mapa), "https://example.com/page")
        self.assertEqual(resolver_destino({"pantalla": "http://localhost:3000/dashboard"}, self.mapa), "http://localhost:3000/dashboard")

    def test_devuelve_rutas_absolutas_tal_cual(self):
        from capturas_os import resolver_destino
        self.assertEqual(resolver_destino({"pantalla": "/dashboard"}, self.mapa), "/dashboard")
        self.assertEqual(resolver_destino({"pantalla": "/custom/path"}, self.mapa), "/custom/path")

    def test_resuelve_nombres_conocidos(self):
        from capturas_os import resolver_destino
        self.assertEqual(resolver_destino({"pantalla": "Dashboard principal"}, self.mapa), "/dashboard")
        self.assertEqual(resolver_destino({"pantalla": "Network feed"}, self.mapa), "/network")
        self.assertEqual(resolver_destino({"pantalla": "Biblioteca"}, self.mapa), "/library")

    def test_convierte_desconocidos_a_kebab_case(self):
        from capturas_os import resolver_destino
        self.assertEqual(resolver_destino({"pantalla": "Pantalla Desconocida"}, self.mapa), "/pantalla-desconocida")
        self.assertEqual(resolver_destino({"pantalla": "Mi_Pantalla_Especial"}, self.mapa), "/mi-pantalla-especial")


class TestCapturarUna(unittest.IsolatedAsyncioTestCase):
    """Pruebas para la captura individual de una pantalla (mockeando Playwright)."""

    async def test_captura_exitosa_genera_archivo(self):
        from capturas_os import capturar_una
        page_mock = AsyncMock()
        page_mock.goto = AsyncMock()
        page_mock.wait_for_timeout = AsyncMock()
        page_mock.locator = MagicMock(return_value=AsyncMock(count=AsyncMock(return_value=0)))
        page_mock.screenshot = AsyncMock()

        with patch("capturas_os.Path") as path_mock, \
             patch("capturas_os.fs") as fs_mock:
            path_mock.join.return_value = "/tmp/capturas/screenshots/esc01_dashboard.png"
            path_mock.dirname.return_value = "/tmp/capturas/screenshots"
            path_mock.posix.join.return_value = "screenshots/esc01_dashboard.png"
            fs_mock.mkdirSync = MagicMock()

            resultado = await capturar_una(
                page_mock,
                {"pantalla": "Dashboard principal", "escena": "esc01", "espera_ms": 1000},
                0,
                "/tmp/capturas",
                "https://starseed-os.vercel.app",
                {"Dashboard principal": "/dashboard"}
            )

            self.assertEqual(resultado["estado"], "exitoso")
            self.assertEqual(resultado["archivo"], "screenshots/esc01_dashboard.png")
            page_mock.goto.assert_called_once()
            page_mock.screenshot.assert_called_once()

    async def test_captura_con_selector_hace_scroll(self):
        from capturas_os import capturar_una
        loc_mock = AsyncMock()
        loc_mock.count = AsyncMock(return_value=1)
        loc_mock.scroll_into_view_if_needed = AsyncMock()
        page_mock = AsyncMock()
        page_mock.goto = AsyncMock()
        page_mock.wait_for_timeout = AsyncMock()
        page_mock.locator = MagicMock(return_value=loc_mock)
        page_mock.screenshot = AsyncMock()

        with patch("capturas_os.Path") as path_mock, \
             patch("capturas_os.fs") as fs_mock:
            path_mock.join.return_value = "/tmp/capturas/screenshots/esc01_dashboard.png"
            path_mock.dirname.return_value = "/tmp/capturas/screenshots"
            path_mock.posix.join.return_value = "screenshots/esc01_dashboard.png"
            fs_mock.mkdirSync = MagicMock()

            await capturar_una(
                page_mock,
                {"pantalla": "Dashboard principal", "escena": "esc01", "selector": ".mi-elemento", "espera_ms": 500},
                0,
                "/tmp/capturas",
                "https://starseed-os.vercel.app",
                {"Dashboard principal": "/dashboard"}
            )

            page_mock.locator.assert_called_with(".mi-elemento")
            loc_mock.scroll_into_view_if_needed.assert_called_once()

    async def test_captura_fallida_devuelve_error(self):
        from capturas_os import capturar_una
        page_mock = AsyncMock()
        page_mock.goto = AsyncMock(side_effect=Exception("Network error"))

        with patch("capturas_os.Path") as path_mock, \
             patch("capturas_os.fs") as fs_mock:
            path_mock.join.return_value = "/tmp/capturas/screenshots/esc01_dashboard.png"
            path_mock.dirname.return_value = "/tmp/capturas/screenshots"
            fs_mock.mkdirSync = MagicMock()

            resultado = await capturar_una(
                page_mock,
                {"pantalla": "Dashboard principal", "escena": "esc01"},
                0,
                "/tmp/capturas",
                "https://starseed-os.vercel.app",
                {"Dashboard principal": "/dashboard"}
            )

            self.assertEqual(resultado["estado"], "error")
            self.assertIn("Network error", resultado["error"])


class TestMain(unittest.IsolatedAsyncioTestCase):
    """Pruebas para la función principal de captura en lote."""

    async def test_main_procesa_lista_de_capturas(self):
        from capturas_os import main
        capturas = [
            {"pantalla": "Dashboard principal", "escena": "esc01"},
            {"pantalla": "Network feed", "escena": "esc02"},
        ]

        with patch("capturas_os.chromium") as chromium_mock, \
             patch("capturas_os.fs") as fs_mock, \
             patch("capturas_os.Path") as path_mock:
            browser_mock = AsyncMock()
            context_mock = AsyncMock()
            page_mock = AsyncMock()
            page_mock.goto = AsyncMock()
            page_mock.wait_for_timeout = AsyncMock()
            page_mock.locator = MagicMock(return_value=AsyncMock(count=AsyncMock(return_value=0)))
            page_mock.screenshot = AsyncMock()
            context_mock.new_page = AsyncMock(return_value=page_mock)
            context_mock.close = AsyncMock()
            browser_mock.new_context = AsyncMock(return_value=context_mock)
            browser_mock.close = AsyncMock()
            chromium_mock.launch = AsyncMock(return_value=browser_mock)

            fs_mock.mkdirSync = MagicMock()
            path_mock.join.side_effect = lambda *args: "/".join(args)
            path_mock.resolve.return_value = "/tmp/capturas"
            path_mock.dirname.return_value = "/tmp/capturas/screenshots"
            path_mock.posix.join.return_value = "screenshots/archivo.png"

            import sys
            old_argv = sys.argv
            sys.argv = ["capturas_os.py", "--json", '{"capturas": ' + str(capturas).replace("'", '"') + '}']
            try:
                await main()
            finally:
                sys.argv = old_argv

            self.assertEqual(chromium_mock.launch.call_count, 1)
            self.assertEqual(browser_mock.new_context.call_count, 1)
            self.assertEqual(page_mock.goto.call_count, 2)
            self.assertEqual(page_mock.screenshot.call_count, 2)
            context_mock.close.assert_called_once()
            browser_mock.close.assert_called_once()

    async def test_main_maneja_error_de_navegador(self):
        from capturas_os import main
        capturas = [{"pantalla": "Dashboard principal"}]

        with patch("capturas_os.chromium") as chromium_mock, \
             patch("capturas_os.fs") as fs_mock, \
             patch("capturas_os.Path") as path_mock:
            chromium_mock.launch = AsyncMock(side_effect=Exception("Browser failed"))
            fs_mock.mkdirSync = MagicMock()
            path_mock.join.side_effect = lambda *args: "/".join(args)
            path_mock.resolve.return_value = "/tmp/capturas"

            import sys
            import io
            old_argv = sys.argv
            old_stdout = sys.stdout
            sys.argv = ["capturas_os.py", "--json", '{"capturas": [{"pantalla": "Dashboard principal"}]}']
            sys.stdout = io.StringIO()
            try:
                await main()
                output = sys.stdout.getvalue()
            finally:
                sys.argv = old_argv
                sys.stdout = old_stdout

            self.assertIn("error", output.lower())


class TestConstantes(unittest.TestCase):
    """Pruebas para las constantes de configuración."""

    def test_dimensiones_video(self):
        from capturas_os import WIDTH, HEIGHT
        self.assertEqual(WIDTH, 1920)
        self.assertEqual(HEIGHT, 1080)


if __name__ == "__main__":
    unittest.main()
