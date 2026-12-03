"""MGD1202: MetaGenesis como canal principal de diseño, enlaces Biblioteca (Maggabox) + Drive, adjuntos y sincronía multimedio."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import director_audiovisual as D
import director_chat
import sincronizador_direccion as SD


class PruebasMGD1202(unittest.TestCase):
    def test_enlace_biblioteca_y_adjunto_desarrollo_libre(self):
        rel = "1 · Películas y ensayos/#03 · Paz/05 Referencias"
        url_dir = D.enlace_biblioteca_capa(rel)
        url_file = D.enlace_biblioteca_capa(rel, "paz1202-05.md")
        self.assertTrue(url_dir.startswith("/library?tab=personal&capa=produccion-starseed&ruta="))
        self.assertIn("&archivo=", url_file)
        adj = D.adjunto_desarrollo_libre(
            "PAZ1202", 3, "05 Referencias", rel, "paz1202-05.md",
            "# Título\n\nPropuesta visual verificada para la escena 01.\nSegunda línea.",
            "https://docs.google.com/document/d/abc/edit",
        )
        self.assertEqual(adj["nombre"], "paz1202-05.md")
        self.assertEqual(adj["formato"], "markdown")
        self.assertEqual(adj["url_drive"], "https://docs.google.com/document/d/abc/edit")
        self.assertTrue(adj["url_visor"].startswith("/biblioteca/visor?ruta="))
        self.assertIn("Propuesta visual verificada", adj["extracto"])

    def test_publicar_en_audiovisual_guarda_adjuntos_y_enruta_pedido_al_buzon(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            adj = {
                "nombre": "ida1201-02.md",
                "formato": "markdown",
                "mime": "text/markdown",
                "tamano": 420,
                "url_biblioteca": "/library?tab=personal&capa=produccion-starseed&ruta=x",
                "url_drive": "https://docs.google.com/document/d/xyz/edit",
                "extracto": "Manual de identidad audiovisual.",
            }
            res_ent = SD.publicar_en_canal_especializado(
                "audiovisual",
                "Entrega de #14 · 02 Manual",
                de="director-audiovisual",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
                espejar_hermes=False,
                archivos=[adj],
                enrutar_direccion=False,
            )
            self.assertTrue(res_ent["ok"])

            res_rico = SD.publicar_en_canal_especializado(
                "audiovisual",
                "Entrega rica v2 con nodos y permisos",
                de="director-audiovisual",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
                espejar_hermes=False,
                archivos=[{
                    "nombre": "P01_16x9_key.png",
                    "formato": "imagen",
                    "categoria_media": "imagen",
                    "url_biblioteca": "/library?tab=personal&capa=produccion-starseed&ruta=x&archivo=P01.png",
                    "url_preview": "/api/mando/canal-preview?archivo=x/P01.png",
                    "herramientas_abiertas": ["krita", "inkscape"],
                    "version": "v2.1",
                }],
                enrutar_direccion=False,
                contexto={"proyecto": "#03", "paso": "04 Bocetos Blender", "parte": "Pilotos v2.1"},
                nodos_sync=[{"nodo": "Maggabox", "estado": "sincronizado"}],
                capa_permisos={"capa": "produccion-starseed", "visibilidad": "privada"},
            )
            self.assertTrue(res_rico["ok"])

            buzon_tmp = raiz / "starseed_memory_root" / "produccion" / "buzon-director.jsonl"
            with mock.patch.object(SD, "_enrutar_pedido_audiovisual", wraps=lambda t, o, m, raiz=None: SD._enrutar_pedido_audiovisual.__wrapped__(t, o, m, raiz=raiz) if hasattr(SD._enrutar_pedido_audiovisual, "__wrapped__") else None):
                pass
            # Llamada real con buzon dentro de raiz:
            res_ped = SD.publicar_en_canal_especializado(
                "audiovisual",
                "Desarrolla el guion y storyboard de #4 con MetaGenesis paso por paso",
                de="alex",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
                espejar_hermes=False,
                enrutar_direccion=True,
                responder_entendi=True,
            )
            self.assertTrue(res_ped["ok"])
            self.assertTrue(buzon_tmp.exists())
            buzon_lineas = [json.loads(l) for l in buzon_tmp.read_text(encoding="utf-8").splitlines() if l.strip()]
            self.assertEqual(len(buzon_lineas), 1)
            self.assertEqual(buzon_lineas[0]["origen"], "metagenesis")
            self.assertEqual(buzon_lineas[0]["analisis"]["casos"], [4])

            av_path = director_chat._directorio(raiz) / "audiovisual.jsonl"
            regs = [json.loads(l) for l in av_path.read_text(encoding="utf-8").splitlines() if l.strip()]
            self.assertEqual(len(regs), 4)
            self.assertEqual(regs[0]["archivos"][0]["nombre"], "ida1201-02.md")
            self.assertEqual(regs[1]["contexto"]["paso"], "04 Bocetos Blender")
            self.assertEqual(regs[1]["nodos_sync"][0]["nodo"], "Maggabox")
            self.assertEqual(regs[1]["capa_permisos"]["capa"], "produccion-starseed")
            self.assertEqual(regs[1]["archivos"][0]["categoria_media"], "imagen")
            self.assertEqual(regs[3]["de"], "metagenesis-diseno")
            self.assertIn("Entendí", regs[3]["texto"])

    def test_sincronizar_a1_conserva_timestamp_real_y_filtra_ruido_tecnico(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            log_a1 = Path(tmp) / "a1.jsonl"
            log_a1.write_text(
                '{"id": "t1", "t": 1796105216.5, "direccion": "entrante", "de": "alex", "texto": "Pedido real de diseño"}\n'
                '{"id": "t2", "t": 1796105217.5, "direccion": "saliente", "de": "bot", "texto": "La Mac no responde (puerta 401)"}\n',
                encoding="utf-8",
            )
            estado = {}
            n = SD.sincronizar_desde_a1_audiovisual(estado, str(log_a1), raiz=raiz)
            self.assertEqual(n, 1)
            av_path = director_chat._directorio(raiz) / "audiovisual.jsonl"
            regs = [json.loads(l) for l in av_path.read_text(encoding="utf-8").splitlines() if l.strip()]
            self.assertEqual(len(regs), 1)
            self.assertEqual(regs[0]["t"], 1796105216.5)
            self.assertEqual(regs[0]["texto"], "Pedido real de diseño")


if __name__ == "__main__":
    unittest.main()
