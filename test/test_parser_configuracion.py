# -*- coding: utf-8 -*-
"""Pruebas del parser de configuraciones YAML con validación esquemática."""
import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path

RUTA_PARSER = Path(__file__).resolve().parent.parent / "scripts" / "puente" / "parser_configuracion.py"
_especie = importlib.util.spec_from_file_location("parser_configuracion", RUTA_PARSER)
assert _especie is not None and _especie.loader is not None
parser_mod = importlib.util.module_from_spec(_especie)
sys.modules["parser_configuracion"] = parser_mod
_especie.loader.exec_module(parser_mod)


class TestParserConfiguracion(unittest.TestCase):
    """Pruebas para el parser de configuraciones YAML."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.esquema_ruta = Path(self.temp_dir) / "esquema.yaml"
        self.config_ruta = Path(self.temp_dir) / "config.yaml"

    def _escribir_esquema(self, contenido: str):
        self.esquema_ruta.write_text(contenido, encoding="utf-8")

    def _escribir_config(self, contenido: str):
        self.config_ruta.write_text(contenido, encoding="utf-8")

    def test_parsing_exitoso_configuracion_valida(self):
        """Debe parsear correctamente una configuración YAML válida."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  nombre:
    tipo: cadena
    requerido: true
  puerto:
    tipo: entero
    requerido: true
    minimo: 1
    maximo: 65535
  debug:
    tipo: booleano
    requerido: false
    defecto: false
""")
        self._escribir_config("""
nombre: "mi-servicio"
puerto: 8080
debug: true
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertTrue(resultado.valido)
        self.assertEqual(resultado.configuracion["nombre"], "mi-servicio")
        self.assertEqual(resultado.configuracion["puerto"], 8080)
        self.assertTrue(resultado.configuracion["debug"])

    def test_validacion_tipos_correcta(self):
        """Debe detectar errores de tipo en la configuración."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  puerto:
    tipo: entero
    requerido: true
  nombre:
    tipo: cadena
    requerido: true
""")
        self._escribir_config("""
puerto: "8080"
nombre: 123
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        self.assertGreater(len(resultado.errores), 0)
        # Debe haber errores de tipo para ambos campos
        tipos_error = [e for e in resultado.errores if "tipo" in e.mensaje.lower() or "type" in e.mensaje.lower()]
        self.assertGreaterEqual(len(tipos_error), 2)

    def test_valores_por_defecto_campos_faltantes(self):
        """Debe aplicar valores por defecto para campos opcionales faltantes."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  nombre:
    tipo: cadena
    requerido: true
  puerto:
    tipo: entero
    requerido: false
    defecto: 3000
  debug:
    tipo: booleano
    requerido: false
    defecto: false
  modo:
    tipo: cadena
    requerido: false
    defecto: "produccion"
""")
        self._escribir_config("""
nombre: "mi-servicio"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertTrue(resultado.valido)
        self.assertEqual(resultado.configuracion["nombre"], "mi-servicio")
        self.assertEqual(resultado.configuracion["puerto"], 3000)
        self.assertFalse(resultado.configuracion["debug"])
        self.assertEqual(resultado.configuracion["modo"], "produccion")

    def test_deteccion_errores_validacion_mensajes_claros(self):
        """Debe reportar errores de validación con mensajes claros y ubicaciones."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  puerto:
    tipo: entero
    requerido: true
    minimo: 1
    maximo: 65535
  nombre:
    tipo: cadena
    requerido: true
    min_longitud: 3
    max_longitud: 50
""")
        self._escribir_config("""
puerto: 70000
nombre: "ab"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        self.assertGreater(len(resultado.errores), 0)
        # Verificar que los errores tienen información de ubicación
        for error in resultado.errores:
            self.assertIn("campo", error.mensaje.lower())
            self.assertTrue(hasattr(error, "campo") or hasattr(error, "ruta"))

    def test_referencias_entre_secciones(self):
        """Debe resolver referencias a otras secciones del config."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  base:
    tipo: objeto
    propiedades:
      host:
        tipo: cadena
        requerido: true
      puerto:
        tipo: entero
        requerido: true
  servidor:
    tipo: objeto
    propiedades:
      url:
        tipo: cadena
        requerido: true
        referencia: "base"  # Debe resolver ${base.host}:${base.puerto}
""")
        self._escribir_config("""
base:
  host: "localhost"
  puerto: 8080
servidor:
  url: "${base.host}:${base.puerto}/api"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertTrue(resultado.valido)
        self.assertEqual(resultado.configuracion["servidor"]["url"], "localhost:8080/api")

    def test_esquema_con_arrays(self):
        """Debe validar arrays con elementos de tipo específico."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  etiquetas:
    tipo: array
    items:
      tipo: cadena
    requerido: true
  puertos:
    tipo: array
    items:
      tipo: entero
      minimo: 1
      maximo: 65535
    requerido: false
    defecto: []
""")
        self._escribir_config("""
etiquetas:
  - "web"
  - "api"
  - "backend"
puertos:
  - 8080
  - 8081
  - 8082
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertTrue(resultado.valido)
        self.assertEqual(resultado.configuracion["etiquetas"], ["web", "api", "backend"])
        self.assertEqual(resultado.configuracion["puertos"], [8080, 8081, 8082])

    def test_esquema_anidado_complejo(self):
        """Debe validar objetos anidados con sus propios esquemas."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  base_datos:
    tipo: objeto
    requerido: true
    propiedades:
      host:
        tipo: cadena
        requerido: true
      puerto:
        tipo: entero
        requerido: true
      credenciales:
        tipo: objeto
        requerido: true
        propiedades:
          usuario:
            tipo: cadena
            requerido: true
          contrasena:
            tipo: cadena
            requerido: true
""")
        self._escribir_config("""
base_datos:
  host: "db.local"
  puerto: 5432
  credenciales:
    usuario: "admin"
    contrasena: "secreto123"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertTrue(resultado.valido)
        self.assertEqual(resultado.configuracion["base_datos"]["host"], "db.local")
        self.assertEqual(resultado.configuracion["base_datos"]["credenciales"]["usuario"], "admin")

    def test_campo_requerido_faltante(self):
        """Debe detectar campos requeridos que faltan en la configuración."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  nombre:
    tipo: cadena
    requerido: true
  version:
    tipo: cadena
    requerido: true
""")
        self._escribir_config("""
nombre: "mi-servicio"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        errores_requeridos = [e for e in resultado.errores if "requerido" in e.mensaje.lower() or "required" in e.mensaje.lower()]
        self.assertGreater(len(errores_requeridos), 0)

    def test_validacion_min_max_enteros(self):
        """Debe validar rangos mínimos y máximos para enteros."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  puerto:
    tipo: entero
    requerido: true
    minimo: 1024
    maximo: 65535
  trabajadores:
    tipo: entero
    requerido: true
    minimo: 1
    maximo: 16
""")
        self._escribir_config("""
puerto: 80
trabajadores: 20
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        errores_rango = [e for e in resultado.errores if "minimo" in e.mensaje.lower() or "maximo" in e.mensaje.lower() or "rango" in e.mensaje.lower() or "range" in e.mensaje.lower()]
        self.assertGreaterEqual(len(errores_rango), 2)

    def test_validacion_longitud_cadenas(self):
        """Debe validar longitud mínima y máxima de cadenas."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  nombre:
    tipo: cadena
    requerido: true
    min_longitud: 3
    max_longitud: 20
  descripcion:
    tipo: cadena
    requerido: false
    max_longitud: 200
""")
        self._escribir_config("""
nombre: "ab"
descripcion: """ + "x" * 250 + """
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        errores_longitud = [e for e in resultado.errores if "longitud" in e.mensaje.lower() or "length" in e.mensaje.lower()]
        self.assertGreaterEqual(len(errores_longitud), 2)

    def test_archivo_yaml_inexistente(self):
        """Debe manejar graciosamente archivos que no existen."""
        resultado = parser_mod.cargar_y_validar("/ruta/inexistente/config.yaml", str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        self.assertGreater(len(resultado.errores), 0)

    def test_yaml_malformado(self):
        """Debe detectar YAML malformado y reportar error claro."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  nombre:
    tipo: cadena
    requerido: true
""")
        self.config_ruta.write_text("nombre: [malformado", encoding="utf-8")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        self.assertGreater(len(resultado.errores), 0)

    def test_referencia_circular(self):
        """Debe detectar y reportar referencias circulares."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  a:
    tipo: cadena
    referencia: "b"
  b:
    tipo: cadena
    referencia: "a"
""")
        self._escribir_config("""
a: "${b}"
b: "${a}"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        errores_circular = [e for e in resultado.errores if "circular" in e.mensaje.lower() or "cycle" in e.mensaje.lower()]
        self.assertGreater(len(errores_circular), 0)

    def test_referencia_a_campo_inexistente(self):
        """Debe detectar referencias a campos que no existen."""
        self._escribir_esquema("""
version: 1
tipo: objeto
propiedades:
  servidor:
    tipo: objeto
    propiedades:
      url:
        tipo: cadena
        referencia: "base_datos.host"
""")
        self._escribir_config("""
servidor:
  url: "${base_datos.host}:5432"
""")
        resultado = parser_mod.cargar_y_validar(str(self.config_ruta), str(self.esquema_ruta))
        self.assertFalse(resultado.valido)
        errores_ref = [e for e in resultado.errores if "referencia" in e.mensaje.lower() or "reference" in e.mensaje.lower() or "existe" in e.mensaje.lower() or "exist" in e.mensaje.lower()]
        self.assertGreater(len(errores_ref), 0)


if __name__ == "__main__":
    unittest.main()
