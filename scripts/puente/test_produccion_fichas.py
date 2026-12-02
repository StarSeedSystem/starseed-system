"""Pruebas de scripts/puente/produccion_fichas.py (PRO1130B).

Sin red: Drive, Maggabox y Telegram falsos.
Prueba el conversor: tablas con negrita y enlaces en celdas, emojis fuera del BMP como entidad, listas con casillas.
"""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import produccion_fichas as PF


class FakeDrive:
    """Drive falso para pruebas sin red."""

    def __init__(self):
        self.archivos = {}
        self.cambios = []

    def archivos_get(self, file_id, fields=None):
        return self.archivos.get(file_id, {})

    def archivos_update(self, file_id, media_body=None, body=None, fields=None):
        if file_id not in self.archivos:
            self.archivos[file_id] = {}
        if media_body:
            self.archivos[file_id]["contenido"] = media_body.getvalue() if hasattr(media_body, "getvalue") else media_body
        if body:
            self.archivos[file_id].update(body)
        self.cambios.append({"id": file_id, "body": body, "media": media_body is not None})
        return self.archivos[file_id]

    def archivos_patch(self, file_id, body=None, fields=None):
        return self.archivos_update(file_id, body=body)


class FakeMaggabox:
    """Maggabox falsa para pruebas sin red."""

    def __init__(self):
        self.archivos = {}

    def escribir(self, ruta, contenido):
        self.archivos[ruta] = contenido
        return True

    def leer(self, ruta):
        return self.archivos.get(ruta)

    def existe(self, ruta):
        return ruta in self.archivos


class FakeTelegram:
    """Telegram falso para pruebas sin red."""

    def __init__(self):
        self.mensajes = []

    def enviar(self, chat_id, texto, parse_mode=None, reply_markup=None):
        self.mensajes.append({"chat_id": chat_id, "texto": texto, "parse_mode": parse_mode})
        return {"ok": True, "message_id": len(self.mensajes)}

    def editar(self, chat_id, message_id, texto, parse_mode=None, reply_markup=None):
        for m in self.mensajes:
            if m.get("message_id") == message_id:
                m["texto"] = texto
                return {"ok": True}
        return {"ok": False}


class TestMdHtml(unittest.TestCase):
    """Pruebas del conversor Markdown → HTML para Google Docs."""

    def test_tabla_con_negrita_y_enlaces_en_celdas(self):
        md = """| Proyecto | Estado | Enlace |
|---|---|---|
| **#1 · Película** | ✅ Listo | [Ver ficha](https://drive.google.com/1) |
| **#2 · Explicativo** | 🟡 En producción | [Ver ficha](https://drive.google.com/2) |"""
        html = PF.md_html(md)
        self.assertIn("<table>", html)
        self.assertIn("<strong>#1 · Película</strong>", html)
        self.assertIn("<a href=\"https://drive.google.com/1\">Ver ficha</a>", html)
        self.assertIn("<strong>#2 · Explicativo</strong>", html)
        self.assertIn("<a href=\"https://drive.google.com/2\">Ver ficha</a>", html)

    def test_emoji_fuera_del_bmp_como_entidad(self):
        # 🎬 = U+1F3AC (fuera del BMP), 🌱 = U+1F331
        md = "Proyecto 🎬 y semilla 🌱"
        html = PF.md_html(md)
        self.assertIn("&#x1F3AC;", html)  # entidad numérica para 🎬
        self.assertIn("&#x1F331;", html)  # entidad numérica para 🌱
        self.assertNotIn("🎬", html)  # no debe quedar el carácter literal
        self.assertNotIn("🌱", html)

    def test_lista_con_casillas(self):
        md = """- [x] Tarea completada
- [ ] Tarea pendiente
- [X] Otra completada (mayúscula)"""
        html = PF.md_html(md)
        self.assertIn('<input type="checkbox" checked disabled>', html)
        self.assertIn('<input type="checkbox" disabled>', html)
        self.assertEqual(html.count('type="checkbox"'), 3)

    def test_encabezados_y_texto_simple(self):
        md = """# Título principal
## Subtítulo
Texto normal con **negrita** y *cursiva*."""
        html = PF.md_html(md)
        self.assertIn("<h1>Título principal</h1>", html)
        self.assertIn("<h2>Subtítulo</h2>", html)
        self.assertIn("<strong>negrita</strong>", html)
        self.assertIn("<em>cursiva</em>", html)

    def test_codigo_y_bloques(self):
        md = """Código `inline` y bloque:
```python
def hola():
    return "mundo"
```"""
        html = PF.md_html(md)
        self.assertIn("<code>inline</code>", html)
        self.assertIn("<pre><code", html)
        self.assertIn("def hola", html)


class TestFichaDatos(unittest.TestCase):
    """Pruebas de la estructura de datos de las fichas."""

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp(prefix="fichas-test-")
        self.fichas_dir = Path(self.tmpdir) / "produccion" / "fichas"
        self.fichas_dir.mkdir(parents=True)
        # Parchear la ruta base
        self._original_home = os.environ.get("HOME")
        os.environ["HOME"] = self.tmpdir

    def tearDown(self):
        if self._original_home:
            os.environ["HOME"] = self._original_home
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_sembrar_fichas_desde_datos_crea_json_por_caso(self):
        """Siembra ~/.starseed/produccion/fichas/NN.json desde fichas_datos.py."""
        casos = PF.CASOS_EJEMPLO
        PF.sembrar_fichas(casos, str(self.fichas_dir))

        for caso in casos:
            nn = f"{caso['id']:02d}"
            ruta = self.fichas_dir / f"{nn}.json"
            self.assertTrue(ruta.exists(), f"Falta {ruta}")
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(data["id"], caso["id"])
            self.assertEqual(data["nombre"], caso["nombre"])
            self.assertIn("categoria", data)
            self.assertIn("fase", data)
            self.assertIn("estado", data)
            self.assertIn("hay", data)
            self.assertIn("falta", data)
            self.assertIn("historial", data)

    def test_campos_requeridos_en_ficha(self):
        ficha = PF.crear_ficha_vacia(1, "Test", "1 · Películas y ensayos")
        self.assertEqual(ficha["id"], 1)
        self.assertEqual(ficha["nombre"], "Test")
        self.assertEqual(ficha["categoria"], "1 · Películas y ensayos")
        self.assertEqual(ficha["fase"], 0)
        self.assertEqual(ficha["estado"], "🟡")
        self.assertEqual(ficha["hay"], [])
        self.assertEqual(ficha["falta"], [])
        self.assertEqual(ficha["historial"], [])

    def test_actualizar_ficha_agrega_historial(self):
        ficha = PF.crear_ficha_vacia(1, "Test", "1 · Películas y ensayos")
        ficha = PF.actualizar_ficha(ficha, fase=1, estado="✅", hay=["Guion aprobado"], falta=["Storyboard"])
        self.assertEqual(ficha["fase"], 1)
        self.assertEqual(ficha["estado"], "✅")
        self.assertEqual(ficha["hay"], ["Guion aprobado"])
        self.assertEqual(ficha["falta"], ["Storyboard"])
        self.assertEqual(len(ficha["historial"]), 1)
        self.assertIn("fase 0 → 1", ficha["historial"][0]["que"])
        self.assertEqual(ficha["historial"][0]["de"], "sistema")

    def test_guardar_y_cargar_ficha_json(self):
        ficha = PF.crear_ficha_vacia(3, "Mi proyecto", "2 · Explicativos")
        ficha = PF.actualizar_ficha(ficha, fase=2, estado="🔄", hay=["Storyboard"], falta=["Bocetos"])
        ruta = PF.guardar_ficha(ficha, str(self.fichas_dir))
        self.assertTrue(Path(ruta).exists())

        cargada = PF.cargar_ficha(3, str(self.fichas_dir))
        self.assertEqual(cargada["id"], 3)
        self.assertEqual(cargada["nombre"], "Mi proyecto")
        self.assertEqual(cargada["fase"], 2)
        self.assertEqual(cargada["estado"], "🔄")
        self.assertEqual(len(cargada["historial"]), 1)


class TestDriveDocumento(unittest.TestCase):
    """Pruebas de actualización de documento en Drive (mismo id, sección Historial)."""

    def setUp(self):
        self.drive = FakeDrive()
        # Documento inicial
        self.doc_id = "doc-ficha-01"
        self.drive.archivos[self.doc_id] = {
            "id": self.doc_id,
            "contenido": "<html><body><h1>#01 · Proyecto Test</h1><p>Estado: 🟡</p></body></html>".encode("utf-8"),
            "name": "Ficha #01"
        }

    def test_reescribe_documento_mismo_id(self):
        ficha = {
            "id": 1,
            "nombre": "Proyecto Test",
            "categoria": "1 · Películas y ensayos",
            "fase": 2,
            "estado": "✅",
            "hay": ["Guion", "Storyboard"],
            "falta": ["Bocetos"],
            "historial": [
                {"fecha": "2026-11-30", "que": "fase 0 → 1", "de": "sistema"},
                {"fecha": "2026-12-01", "que": "fase 1 → 2, Guion y Storyboard aprobados", "de": "Maggasukha"}
            ]
        }
        html = PF.ficha_a_html(ficha)
        PF.actualizar_doc_drive(self.drive, self.doc_id, html)

        # Verificar que se actualizó el mismo documento
        self.assertEqual(len(self.drive.cambios), 1)
        self.assertEqual(self.drive.cambios[0]["id"], self.doc_id)
        self.assertTrue(self.drive.cambios[0]["media"])

    def test_historial_al_final_del_documento(self):
        ficha = {
            "id": 1,
            "nombre": "Proyecto Test",
            "categoria": "1 · Películas y ensayos",
            "fase": 2,
            "estado": "✅",
            "hay": ["Guion", "Storyboard"],
            "falta": ["Bocetos"],
            "historial": [
                {"fecha": "2026-11-30", "que": "fase 0 → 1", "de": "sistema"},
                {"fecha": "2026-12-01", "que": "fase 1 → 2", "de": "Maggasukha"}
            ]
        }
        html = PF.ficha_a_html(ficha)
        self.assertIn("<h2>Historial</h2>", html)
        self.assertIn("2026-11-30", html)
        self.assertIn("fase 0 → 1", html)
        self.assertIn("2026-12-01", html)
        self.assertIn("fase 1 → 2", html)
        # El historial debe ir al final
        historial_pos = html.find("<h2>Historial</h2>")
        body_end = html.find("</body>")
        self.assertGreater(historial_pos, 0)
        self.assertLess(historial_pos, body_end)

    def test_contenido_principal_antes_del_historial(self):
        ficha = {
            "id": 1,
            "nombre": "Proyecto Test",
            "categoria": "1 · Películas y ensayos",
            "fase": 1,
            "estado": "🟡",
            "hay": ["Guion aprobado"],
            "falta": ["Storyboard", "Bocetos"],
            "historial": [{"fecha": "2026-11-30", "que": "Creación", "de": "sistema"}]
        }
        html = PF.ficha_a_html(ficha)
        # Verificar orden: cabecera, qué es, lo hecho, en producción, decide, plan, opciones, higgsfield, criterios, archivos, HISTORIAL
        self.assertIn("Proyecto Test", html)
        self.assertIn("Guion aprobado", html)
        self.assertIn("Storyboard", html)
        hist_pos = html.find("<h2>Historial</h2>")
        archivos_pos = html.find("Archivos y enlaces")
        self.assertLess(archivos_pos, hist_pos)  # Archivos antes que Historial


class TestMapaIndice(unittest.TestCase):
    """Pruebas de actualización de mapa e índice por PATCH en Drive."""

    def setUp(self):
        self.drive = FakeDrive()
        self.mapa_id = "drive-mapa-id"
        self.indice_id = "drive-indice-id"
        self.drive.archivos[self.mapa_id] = {"id": self.mapa_id, "contenido": b"PNG viejo"}
        self.drive.archivos[self.indice_id] = {"id": self.indice_id, "contenido": b"HTML viejo"}

    def test_actualizar_mapa_patch_media(self):
        nuevo_png = b"PNG nuevo del mapa"
        PF.actualizar_mapa_drive(self.drive, self.mapa_id, nuevo_png)

        self.assertEqual(len(self.drive.cambios), 1)
        self.assertEqual(self.drive.cambios[0]["id"], self.mapa_id)
        self.assertTrue(self.drive.cambios[0]["media"])
        self.assertEqual(self.drive.archivos[self.mapa_id]["contenido"], nuevo_png)

    def test_actualizar_indice_patch_media(self):
        nuevo_html = "<html><body>Índice actualizado</body></html>".encode("utf-8")
        PF.actualizar_indice_drive(self.drive, self.indice_id, nuevo_html)

        self.assertEqual(len(self.drive.cambios), 1)
        self.assertEqual(self.drive.cambios[0]["id"], self.indice_id)
        self.assertTrue(self.drive.cambios[0]["media"])
        self.assertEqual(self.drive.archivos[self.indice_id]["contenido"], nuevo_html)

    def test_generar_mapa_png_desde_casos(self):
        casos = [
            {"id": 1, "nombre": "Película", "categoria": "1", "fase": 3, "estado": "✅"},
            {"id": 2, "nombre": "Explicativo", "categoria": "2", "fase": 2, "estado": "🟡"},
            {"id": 3, "nombre": "Corto", "categoria": "3", "fase": 1, "estado": "🔄"},
        ]
        png = PF.generar_mapa_png(casos)
        self.assertIsInstance(png, bytes)
        self.assertGreater(len(png), 100)  # PNG mínimo

    def test_generar_indice_html_desde_casos(self):
        casos = [
            {"id": 1, "nombre": "Película", "categoria": "1 · Películas y ensayos", "fase": 3, "estado": "✅", "hay": ["Guion"], "falta": []},
            {"id": 2, "nombre": "Explicativo", "categoria": "2 · Explicativos", "fase": 2, "estado": "🟡", "hay": [], "falta": ["Guion"]},
        ]
        html = PF.generar_indice_html(casos)
        self.assertIn("Película", html)
        self.assertIn("Explicativo", html)
        self.assertIn("✅", html)
        self.assertIn("🟡", html)
        self.assertIn("Guion", html)


class TestIntegracionCompleta(unittest.TestCase):
    """Prueba de integración completa sin red."""

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp(prefix="integracion-test-")
        self.fichas_dir = Path(self.tmpdir) / "produccion" / "fichas"
        self.fichas_dir.mkdir(parents=True)
        self._original_home = os.environ.get("HOME")
        os.environ["HOME"] = self.tmpdir

        self.drive = FakeDrive()
        self.magga = FakeMaggabox()
        self.telegram = FakeTelegram()

        # Documentos de Drive preexistentes
        self.doc_ficha_1 = "doc-ficha-01"
        self.mapa_id = "drive-mapa-id"
        self.indice_id = "drive-indice-id"
        self.drive.archivos[self.doc_ficha_1] = {"id": self.doc_ficha_1, "contenido": b"<html><body>Ficha vieja</body></html>"}
        self.drive.archivos[self.mapa_id] = {"id": self.mapa_id, "contenido": b"PNG viejo"}
        self.drive.archivos[self.indice_id] = {"id": self.indice_id, "contenido": b"HTML viejo"}

    def tearDown(self):
        if self._original_home:
            os.environ["HOME"] = self._original_home
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_flujo_completo_actualizar_caso(self):
        """Flujocompleto: actualizar caso → reescribir doc → actualizar mapa/índice → sembrar JSON."""
        # 1. Caso inicial
        caso = PF.crear_ficha_vacia(1, "Película Test", "1 · Películas y ensayos")
        caso["drive_id"] = self.doc_ficha_1
        caso["mapa_id"] = self.mapa_id
        caso["indice_id"] = self.indice_id

        # 2. Actualizar caso (Maggasukha aprueba guion)
        caso = PF.actualizar_ficha(caso, fase=1, estado="✅", hay=["Guion aprobado por Maggasukha"], falta=["Storyboard", "Bocetos"])

        # 3. Generar HTML y actualizar Drive
        html = PF.ficha_a_html(caso)
        PF.actualizar_doc_drive(self.drive, self.doc_ficha_1, html)

        # 4. Actualizar mapa e índice
        todos_casos = [caso]
        png = PF.generar_mapa_png(todos_casos)
        PF.actualizar_mapa_drive(self.drive, self.mapa_id, png)

        idx_html = PF.generar_indice_html(todos_casos)
        PF.actualizar_indice_drive(self.drive, self.indice_id, idx_html.encode("utf-8"))

        # 5. Sembrar JSON en ~/.starseed/produccion/fichas/
        PF.sembrar_fichas([caso], str(self.fichas_dir))

        # Verificaciones
        # - Documento de Drive actualizado (mismo id)
        self.assertEqual(self.drive.archivos[self.doc_ficha_1]["contenido"], html.encode("utf-8"))
        # - Mapa e índice actualizados
        self.assertEqual(self.drive.archivos[self.mapa_id]["contenido"], png)
        self.assertEqual(self.drive.archivos[self.indice_id]["contenido"], idx_html.encode("utf-8"))
        # - JSON sembrado
        json_path = self.fichas_dir / "01.json"
        self.assertTrue(json_path.exists())
        with open(json_path, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["id"], 1)
        self.assertEqual(data["fase"], 1)
        self.assertEqual(data["estado"], "✅")
        self.assertEqual(data["hay"], ["Guion aprobado por Maggasukha"])
        self.assertEqual(len(data["historial"]), 1)
        self.assertIn("fase 0 → 1", data["historial"][0]["que"])

    def test_segunda_actualizacion_agrega_al_historial(self):
        """Segunda actualización del mismo caso agrega al historial, no lo reemplaza."""
        caso = PF.crear_ficha_vacia(1, "Película Test", "1 · Películas y ensayos")
        caso["drive_id"] = self.doc_ficha_1

        # Primera actualización
        caso = PF.actualizar_ficha(caso, fase=1, estado="✅", hay=["Guion"], falta=["Storyboard"])
        html1 = PF.ficha_a_html(caso)
        PF.actualizar_doc_drive(self.drive, self.doc_ficha_1, html1)

        # Segunda actualización
        caso = PF.actualizar_ficha(caso, fase=2, estado="🟡", hay=["Guion", "Storyboard"], falta=["Bocetos"])
        html2 = PF.ficha_a_html(caso)
        PF.actualizar_doc_drive(self.drive, self.doc_ficha_1, html2)

        # Verificar que el historial tiene 2 entradas
        self.assertEqual(len(caso["historial"]), 2)
        self.assertIn("fase 0 → 1", caso["historial"][0]["que"])
        self.assertIn("fase 1 → 2", caso["historial"][1]["que"])

        # Verificar que el HTML tiene ambas entradas en el historial
        self.assertIn("fase 0 → 1", html2)
        self.assertIn("fase 1 → 2", html2)


class TestCasosEspeciales(unittest.TestCase):
    """Casos especiales y边界条件."""

    def test_emoji_variados_como_entidades(self):
        emojis = {
            "🎬": "&#x1F3AC;",
            "🌱": "&#x1F331;",
            "✅": "&#x2705;",
            "🟡": "&#x1F7E1;",
            "🔄": "&#x1F504;",
            "⏸": "&#x23F8;",
            "📄": "&#x1F4C4;",
            "🎧": "&#x1F3A7;",
            "🖼": "&#x1F5BC;",
        }
        for emoji, entidad in emojis.items():
            html = PF.md_html(emoji)
            self.assertIn(entidad, html, f"Falta entidad para {emoji}")
            self.assertNotIn(emoji, html, f"Carácter literal {emoji} no debe aparecer")

    def test_tabla_compleja_con_varios_formatos(self):
        md = """| Col 1 | Col 2 | Col 3 |
|---|---|---|
| **Negrita** | *Cursiva* | `Código` |
| [Enlace](https://ejemplo.com) | 🎬 Emoji | Normal |"""
        html = PF.md_html(md)
        self.assertIn("<strong>Negrita</strong>", html)
        self.assertIn("<em>Cursiva</em>", html)
        self.assertIn("<code>Código</code>", html)
        self.assertIn('<a href="https://ejemplo.com">Enlace</a>', html)
        self.assertIn("&#x1F3AC;", html)

    def test_lista_anidada_con_casillas(self):
        md = """- [x] Principal
  - [ ] Subtarea 1
  - [x] Subtarea 2
- [ ] Otra principal"""
        html = PF.md_html(md)
        self.assertEqual(html.count('type="checkbox"'), 4)
        checked = html.count('checked')
        self.assertEqual(checked, 2)

    def test_ficha_sin_historial_inicial(self):
        ficha = PF.crear_ficha_vacia(5, "Nuevo", "6 · Banco de ideas")
        html = PF.ficha_a_html(ficha)
        # Debe tener sección Historial aunque esté vacía
        self.assertIn("<h2>Historial</h2>", html)
        self.assertIn("Sin historial aún", html)


if __name__ == "__main__":
    unittest.main()
