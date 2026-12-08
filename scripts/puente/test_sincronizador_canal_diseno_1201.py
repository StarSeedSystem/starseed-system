# -*- coding: utf-8 -*-
"""CAN1201Dc · canal de diseño: escribir con adjuntos y respuesta, y un solo nombre.

Pruebas del camino real de escritura (`sincronizador_direccion.py publicar-canal`) con la raíz
aislada y Telegram apagado: nunca se toca la red, ni la carpeta real del Chat Director.
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import sincronizador_direccion as SD


def _argumentos_de_publicacion(raiz: Path, **extra: str) -> list:
    argv = [
        "publicar-canal",
        "--canal",
        "audiovisual",
        "--texto",
        "Revisión del storyboard con los cambios pedidos",
        "--de",
        "metagenesis",
        "--sin-telegram",
        "--raiz",
        str(raiz),
    ]
    for clave, valor in extra.items():
        argv.extend(["--" + clave.replace("_", "-"), valor])
    return argv


def _jsonl_del_canal(raiz: Path):
    ruta = raiz / "starseed_memory_root" / "mando" / "director" / "audiovisual.jsonl"
    if not ruta.exists():
        return []
    return [json.loads(x) for x in ruta.read_text(encoding="utf-8").splitlines() if x.strip()]


class TestEscribirEnCanalDeDiseno(unittest.TestCase):
    def test_publicar_canal_guarda_respuesta_a_y_metadatos_ricos(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            respuesta = {"mensaje_id": "msg-original", "archivo": "guion.md", "version": "v3", "accion": "cambios"}
            contexto = {"proyecto": "Caso 07", "paso": "02", "parte": "guion", "plan": "PRD1201", "estado": "en curso", "version": "v3"}
            nodos = [{"nodo": "Mac taller", "estado": "vivo"}, {"nodo": "Maggabox", "estado": "sincronizado"}]
            capa = {"capa": "produccion-starseed", "visibilidad": "privada", "acceso": "lectura_escritura", "propietario": "cuenta", "ruta_raiz": "produccion-starseed"}
            archivos = [{"nombre": "guion.md", "formato": "markdown", "categoria_media": "documento", "version": "v3"}]
            argv = _argumentos_de_publicacion(
                raiz,
                respuesta_a=json.dumps(respuesta, ensure_ascii=False),
                contexto=json.dumps(contexto, ensure_ascii=False),
                nodos_sync=json.dumps(nodos, ensure_ascii=False),
                capa_permisos=json.dumps(capa, ensure_ascii=False),
                archivos=json.dumps(archivos, ensure_ascii=False),
            )
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida):
                codigo = SD.main(argv)
            self.assertEqual(codigo, 0)
            resultado = json.loads(salida.getvalue().strip())
            self.assertTrue(resultado["ok"])

            registros = _jsonl_del_canal(raiz)
            self.assertEqual(len(registros), 1)
            reg = registros[0]
            self.assertEqual(reg["de"], "metagenesis")
            self.assertEqual(reg["respuesta_a"]["mensaje_id"], "msg-original")
            self.assertEqual(reg["respuesta_a"]["archivo"], "guion.md")
            self.assertEqual(reg["contexto"]["proyecto"], "Caso 07")
            self.assertEqual(reg["nodos_sync"][0]["nodo"], "Mac taller")
            self.assertEqual(reg["capa_permisos"]["capa"], "produccion-starseed")
            self.assertEqual(reg["archivos"][0]["nombre"], "guion.md")

    def test_respuesta_a_ilegible_avisa_en_palabras_llanas_y_no_escribe(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida):
                codigo = SD.main(_argumentos_de_publicacion(raiz, respuesta_a="esto no es json"))
            self.assertEqual(codigo, 1)
            resultado = json.loads(salida.getvalue().strip())
            self.assertFalse(resultado["ok"])
            self.assertIn("respuesta-a", resultado["detalle"])
            self.assertIn("JSON", resultado["detalle"])
            self.assertEqual(_jsonl_del_canal(raiz), [])

    def test_respuesta_a_con_forma_equivocada_tampoco_pasa(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida):
                codigo = SD.main(_argumentos_de_publicacion(raiz, respuesta_a='["no", "es", "objeto"]'))
            self.assertEqual(codigo, 1)
            self.assertIn("forma", json.loads(salida.getvalue().strip())["detalle"])


class TestNombreUnicoEnTodosLosMedios(unittest.TestCase):
    def test_la_mac_toma_el_nombre_del_registro_no_el_de_respaldo(self):
        cfg = {
            "principal": {"nombre": "Canal Maestro"},
            "general": {"nombre": "General"},
            "audiovisual": {"nombre": "Estudio de diseño"},
        }
        medios = SD._nombres_por_medio(cfg, {}, [])
        filas = SD.evaluar_nombres(cfg, medios)
        por = {(f["canal"], f["medio"]): f for f in filas}
        for canal in SD.CANALES_ESPECIALIZADOS:
            self.assertEqual(por[(canal, "mac")]["nombre"], cfg[canal]["nombre"])
            self.assertEqual(por[(canal, "mac")]["estado"], "igual")
        self.assertFalse(any(f["estado"] == "distinto" for f in filas))


if __name__ == "__main__":
    unittest.main()
