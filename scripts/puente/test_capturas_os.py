# -*- coding: utf-8 -*-
import unittest
from capturas_os import seguro, rutas_pantallas, resolver_destino


class TestCapturasOS(unittest.TestCase):
    def test_seguro(self):
        self.assertEqual(
            seguro("archivo<con>caracteres:especiales"),
            "archivo_con_caracteres_especiales"
        )
        self.assertEqual(
            seguro("nombre/con/barra"),
            "nombre_con_barra"
        )
        self.assertEqual(
            seguro("  espacios  "),
            "espacios"
        )
        self.assertEqual(
            seguro(""),
            "captura"
        )
        self.assertEqual(
            seguro(None),
            "captura"
        )
        self.assertEqual(
            seguro("café"),
            "cafe"
        )
        self.assertEqual(
            seguro("niño"),
            "nin_o"
        )
        
        largo = "a" * 100
        self.assertEqual(len(seguro(largo)), 80)

    def test_rutas_pantallas(self):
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

    def test_resolver_destino(self):
        mapa = rutas_pantallas()
        
        # Test vacio
        self.assertEqual(resolver_destino({"pantalla": ""}, mapa), "/")
        self.assertEqual(resolver_destino({"pantalla": "   "}, mapa), "/")
        self.assertEqual(resolver_destino({}, mapa), "/")
        
        # Test URLs absolutas
        self.assertEqual(resolver_destino({"pantalla": "https://example.com/page"}, mapa), "https://example.com/page")
        self.assertEqual(resolver_destino({"pantalla": "http://localhost:3000/dashboard"}, mapa), "http://localhost:3000/dashboard")
        
        # Test rutas absolutas
        self.assertEqual(resolver_destino({"pantalla": "/dashboard"}, mapa), "/dashboard")
        self.assertEqual(resolver_destino({"pantalla": "/custom/path"}, mapa), "/custom/path")
        
        # Test nombres conocidos
        self.assertEqual(resolver_destino({"pantalla": "Dashboard principal"}, mapa), "/dashboard")
        self.assertEqual(resolver_destino({"pantalla": "Network feed"}, mapa), "/network")
        self.assertEqual(resolver_destino({"pantalla": "Biblioteca"}, mapa), "/library")
        
        # Test nombres desconocidos
        self.assertEqual(resolver_destino({"pantalla": "Pantalla Desconocida"}, mapa), "/pantalla-desconocida")
        self.assertEqual(resolver_destino({"pantalla": "Mi_Pantalla_Especial"}, mapa), "/mi-pantalla-especial")


if __name__ == "__main__":
    unittest.main()