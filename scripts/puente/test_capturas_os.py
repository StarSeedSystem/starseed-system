# -*- coding: utf-8 -*-
"""Pruebas puras para capturas_os (Python) — sin red ni Playwright.

Espejo de las pruebas de capturas_os.test.js para las funciones puras
que usa el envoltorio Python en taller_produccion.py.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))


class TestSeguro(unittest.TestCase):
    """Pruebas para la función seguro (sanitización de nombres de archivo)."""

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

    def test_normaliza_unicode_nfkD(self):
        from capturas_os import seguro
        self.assertEqual(seguro("café"), "cafe")
        self.assertEqual(seguro("niño"), "nin_o")


class TestRutasPantallas(unittest.TestCase):
    """Pruebas para la función rutas_pantallas (mapa de rutas conocidas)."""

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
    """Pruebas para la función resolver_destino (resolución de URLs)."""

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


if __name__ == "__main__":
    unittest.main()
