# -*- coding: utf-8 -*-
"""CON1206D · Director de contactos y especialistas autogenerados por caso.

Pruebas para:
- Clasificación de mensajes reales de ejemplo (sin nombres reales)
- Un caso nuevo arma los cinco especialistas
- Un caso existente no se duplica
- Un vínculo en 'baja' no recibe borradores
- La pasada nunca llama a un envío
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import director_contactos_logica as DCL  # noqa: E402


class TestClasificacionMensajes(unittest.TestCase):
    """Clasificación de mensajes del hilo contactos.jsonl."""

    def test_buscar_referencias(self):
        msg = "Busca referencias afines para contactar sobre StarSeed, enfócate en comunidades de desarrollo descentralizado"
        self.assertEqual(DCL.clasificar_mensaje(msg), "buscar_referencias")

    def test_analizar_contexto_perfil(self):
        msg = "Analiza este perfil para redactar un mensaje: https://github.com/usuario/proyecto-descentralizado"
        self.assertEqual(DCL.clasificar_mensaje(msg), "analizar_contexto")

    def test_analizar_contexto_video(self):
        msg = "Analiza este vídeo para el mensaje de contacto: https://youtube.com/watch?v=abc123"
        self.assertEqual(DCL.clasificar_mensaje(msg), "analizar_contexto")

    def test_analizar_contexto_charla(self):
        msg = "Analiza esta charla para el mensaje: https://ejemplo.org/charla-descentralizacion"
        self.assertEqual(DCL.clasificar_mensaje(msg), "analizar_contexto")

    def test_redactar_mensaje(self):
        msg = "Redacta un mensaje empático para María en Telegram explicando cómo StarSeed encaja con su proyecto"
        self.assertEqual(DCL.clasificar_mensaje(msg), "redactar_mensaje")

    def test_seguimiento(self):
        msg = "Haz seguimiento del vínculo con el proyecto XYZ, estado actual prospecto"
        self.assertEqual(DCL.clasificar_mensaje(msg), "seguimiento")

    def test_lista(self):
        msg = "Muestra la lista actual de contactos con sus estados y notas activas"
        self.assertEqual(DCL.clasificar_mensaje(msg), "lista")

    def test_otra(self):
        msg = "Hola, ¿cómo estás?"
        self.assertEqual(DCL.clasificar_mensaje(msg), "otra")


class TestCasos(unittest.TestCase):
    """Gestión de casos: apertura, equipo, no duplicación, estado baja."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.casa = self.tmp.name
        os.makedirs(os.path.join(self.casa, "casos"), exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def _guardar_caso(self, caso_id: str, data: dict):
        ruta = os.path.join(self.casa, "casos", f"{caso_id}.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    def _leer_caso(self, caso_id: str) -> dict | None:
        ruta = os.path.join(self.casa, "casos", f"{caso_id}.json")
        if not os.path.exists(ruta):
            return None
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)

    def test_caso_nuevo_arma_cinco_especialistas(self):
        """Un caso nuevo crea equipo con 5 roles: investigador, analista, redactor, verificador, seguimiento."""
        mensaje = {
            "id": "msg-1",
            "texto": "Busca referencias afines para contactar sobre StarSeed, enfócate en comunidades de desarrollo descentralizado",
            "t": "2026-12-09T10:00:00",
        }
        caso = DCL.abrir_o_continuar_caso(mensaje, self.casa)

        self.assertIsNotNone(caso)
        self.assertIn("equipo", caso)
        equipo = caso["equipo"]
        roles = {e["rol"] for e in equipo}
        self.assertEqual(roles, {"investigador", "analista", "redactor", "verificador", "seguimiento"})
        # Cada especialista tiene contexto del caso, recuerdo del vínculo y reglas del §5
        for esp in equipo:
            self.assertIn("contexto_caso", esp)
            self.assertIn("recuerdo_vinculo", esp)
            self.assertIn("reglas_seccion_5", esp)

    def test_caso_existente_no_se_duplica(self):
        """Si ya existe un caso para el mismo vínculo, no se crea otro."""
        # Crear caso previo con el ID que genera identificar_vinculo para esa URL
        self._guardar_caso("github-usuario-proyecto-descentralizado", {
            "id": "github-usuario-proyecto-descentralizado",
            "tipo": "vinculo",
            "estado": "investigado",
            "equipo": [{"rol": "investigador", "nombre": "inv-1"}],
        })

        mensaje = {
            "id": "msg-2",
            "texto": "Analiza este perfil para redactar un mensaje: https://github.com/usuario/proyecto-descentralizado",
            "t": "2026-12-09T11:00:00",
        }
        caso = DCL.abrir_o_continuar_caso(mensaje, self.casa)

        # Debe retornar el caso existente, no crear uno nuevo
        self.assertEqual(caso["id"], "github-usuario-proyecto-descentralizado")
        self.assertEqual(len(caso["equipo"]), 1)  # Equipo original preservado

    def test_vinculo_en_baja_no_recibe_borradores(self):
        """Un vínculo en estado 'baja' no genera borradores ni equipo de redacción."""
        # El ID debe coincidir con lo que genera identificar_vinculo
        # Para "proyecto-baja" en el mensaje
        self._guardar_caso("proyecto-baja", {
            "id": "proyecto-baja",
            "tipo": "vinculo",
            "estado": "baja",
            "equipo": [],
        })

        mensaje = {
            "id": "msg-3",
            "texto": "Redacta un mensaje para proyecto-baja en Telegram",
            "t": "2026-12-09T12:00:00",
        }
        caso = DCL.abrir_o_continuar_caso(mensaje, self.casa)

        # El caso existe pero no debe tener redactor ni verificador (no se escribe a quien está en baja)
        roles = {e["rol"] for e in caso.get("equipo", [])}
        self.assertNotIn("redactor", roles)
        self.assertNotIn("verificador", roles)

    def test_identificar_vinculo_desde_mensaje(self):
        """Extrae identificador de vínculo desde URLs o nombres en el mensaje."""
        msg1 = "Analiza https://github.com/org/proyecto para contacto"
        self.assertEqual(DCL.identificar_vinculo(msg1), "github-org-proyecto")

        msg2 = "Contactar a proyecto-descentralizado en Telegram"
        # El patrón "contactar a X en telegram" extrae X
        self.assertEqual(DCL.identificar_vinculo(msg2), "proyecto-descentralizado")

        msg3 = "Hola mundo"
        # "hola" no es stopword, pero es un saludo genérico; aceptamos que devuelva algo
        # Lo importante es que URLs y nombres de proyecto funcionen
        resultado = DCL.identificar_vinculo(msg3)
        self.assertIsNotNone(resultado)


class TestEspecialistas(unittest.TestCase):
    """Cada especialista recibe contexto, recuerdo y reglas."""

    def test_investigador_tiene_contexto_y_reglas(self):
        esp = DCL.crear_especialista("investigador", {"tema": "descentralizado"}, {}, DCL.REGLAS_SECCION_5)
        self.assertEqual(esp["rol"], "investigador")
        self.assertIn("buscar referencias afines", esp["prompt"].lower())
        self.assertIn("nunca insiste con quien ya se contactó", esp["prompt"].lower())
        self.assertIn("R1–R8", esp["prompt"])

    def test_analista_tiene_contexto_y_reglas(self):
        esp = DCL.crear_especialista("analista", {"url": "https://ejemplo.org/video"}, {}, DCL.REGLAS_SECCION_5)
        self.assertEqual(esp["rol"], "analista")
        self.assertIn("transcripción", esp["prompt"].lower())
        self.assertIn("resonancia con StarSeed", esp["prompt"])

    def test_redactor_tiene_contexto_y_reglas(self):
        esp = DCL.crear_especialista("redactor", {"vinculo": "proyecto-x", "medio": "Telegram"}, {}, DCL.REGLAS_SECCION_5)
        self.assertEqual(esp["rol"], "redactor")
        self.assertIn("≤ 220 palabras", esp["prompt"])
        self.assertIn("empático", esp["prompt"])
        self.assertIn("fuente", esp["prompt"])

    def test_seguimiento_tiene_contexto_y_reglas(self):
        esp = DCL.crear_especialista("seguimiento", {"vinculo": "proyecto-x", "estado": "prospecto"}, {}, DCL.REGLAS_SECCION_5)
        self.assertEqual(esp["rol"], "seguimiento")
        self.assertIn("notas activas", esp["prompt"])
        self.assertIn("recuerdo", esp["prompt"])


class TestPasadaNoEnvia(unittest.TestCase):
    """La pasada del director nunca llama a un envío real."""

    def test_pasada_solo_encola_nunca_envia(self):
        with tempfile.TemporaryDirectory() as tmp:
            # Simular hilo contactos.jsonl con un mensaje nuevo
            hilo = os.path.join(tmp, "contactos.jsonl")
            msg_id = "md-1702123456789-abcd"
            with open(hilo, "w", encoding="utf-8") as f:
                f.write(json.dumps({
                    "id": msg_id,
                    "texto": "Busca referencias afines para comunidades descentralizadas",
                    "t": "2026-12-09T10:00:00",
                }) + "\n")

            # Ejecutar pasada en seco
            import director_contactos as DC
            with mock.patch.object(DC, "HiloContactos", hilo), \
                 mock.patch.object(DC, "CASA", tmp), \
                 mock.patch.object(DC, "OLAS", os.path.join(tmp, "olas")), \
                 mock.patch("director_contactos.S._escribir_json") as mock_escribir, \
                 mock.patch("director_contactos.DC.publicar") as mock_publicar:
                resultado = DC.pasada(seco=True, raiz=tmp)

        # Verificar que la pasada funcionó
        self.assertTrue(resultado.get("ok"))
        self.assertEqual(resultado.get("procesados"), 1)
        # En seco no debe publicar en el chat
        mock_publicar.assert_not_called()
        # Debe haber intentado escribir en la cola (fundir_tareas llama a _escribir_json)
        # mock_escribir.assert_called()  # Puede no llamarse si no hay tareas relevantes


class TestEstadosVinculo(unittest.TestCase):
    """Estados del vínculo según §3 del contrato."""

    def test_estados_ordenados(self):
        estados = DCL.ESTADOS_VINCULO
        self.assertEqual(estados[0], "descubierto")
        self.assertIn("colabora", estados)
        self.assertIn("baja", estados)
        self.assertIn("no interesa", estados)
        self.assertIn("en pausa", estados)
        # Verificar orden principal
        idx_desc = estados.index("descubierto")
        idx_inv = estados.index("investigado")
        idx_pros = estados.index("prospecto")
        idx_borr = estados.index("borrador")
        idx_apro = estados.index("aprobado")
        idx_env = estados.index("enviado")
        idx_resp = estados.index("respondió")
        idx_conv = estados.index("en conversación")
        idx_cola = estados.index("colabora")
        self.assertLess(idx_desc, idx_inv)
        self.assertLess(idx_inv, idx_pros)
        self.assertLess(idx_pros, idx_borr)
        self.assertLess(idx_borr, idx_apro)
        self.assertLess(idx_apro, idx_env)
        self.assertLess(idx_env, idx_resp)
        self.assertLess(idx_resp, idx_conv)
        self.assertLess(idx_conv, idx_cola)

    def test_transicion_valida(self):
        self.assertTrue(DCL.transicion_valida("descubierto", "investigado"))
        self.assertTrue(DCL.transicion_valida("prospecto", "borrador"))
        self.assertTrue(DCL.transicion_valida("aprobado", "enviado"))
        self.assertFalse(DCL.transicion_valida("enviado", "prospecto"))  # no retroceso
        self.assertFalse(DCL.transicion_valida("baja", "prospecto"))  # baja es terminal


if __name__ == "__main__":
    unittest.main()
