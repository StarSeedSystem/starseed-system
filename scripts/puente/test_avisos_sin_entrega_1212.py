#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""DIR1212K · Pruebas: avisos automáticos (sistema/director/agente) no llevan canales de entrega.

Solo los mensajes de persona (rol «alex») gastan llamadas a Hermes/Claude.
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_chat as dc  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"STARSEED_CHAT_EN_PRUEBAS": "1"})
        self._env.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name
        self.dir = Path(self.raiz) / "starseed_memory_root" / "mando" / "director"
        self.dir.mkdir(parents=True)
        self.chat = self.dir / "chat.jsonl"
        dc._CACHE_PERSONA.clear()
        dc._ULTIMO_DIRECTOR.clear()

    def tearDown(self):
        self.tmp.cleanup()
        self._env.stop()

    def lineas(self, ruta=None):
        import json
        return [json.loads(l) for l in (ruta or self.chat).read_text(encoding="utf-8").splitlines() if l.strip()]


class TestAvisosAutomaticosSinEntrega(Base):
    """Los avisos de rol sistema/director/agente no llevan canales salvo canales_explicitos=True."""

    def test_revisor_bloqueadas_director_informe_pierde_canales(self):
        """revisor-bloqueadas publica con rol=director, tipo=informe (por defecto)."""
        m = dc.publicar(
            "Bloqueadas: 3 tareas",
            de="revisor-bloqueadas",
            rol="director",
            tipo="informe",
            canales=["hermes", "claude-cowork"],
            raiz=self.raiz,
        )
        self.assertNotIn("canales", m)
        self.assertFalse((self.dir / "bandeja").exists())
        self.assertFalse(any(r.get("canales") or r.get("tipo") == "entrega" for r in self.lineas()))

    def test_desatascador_sistema_hecho_pierde_canales(self):
        """desatascador publica con rol=sistema, tipo=hecho."""
        m = dc.publicar(
            "Copias retiradas",
            de="desatascador",
            rol="sistema",
            tipo="hecho",
            canales=["claude-cowork"],
            raiz=self.raiz,
        )
        self.assertNotIn("canales", m)
        self.assertFalse((self.dir / "bandeja").exists())
        self.assertFalse(any(r.get("canales") or r.get("tipo") == "entrega" for r in self.lineas()))

    def test_director_aviso_pierde_canales(self):
        """director con tipo=aviso pierde canales (ya cubierto por AG3, pero verifica)."""
        m = dc.publicar(
            "Aviso automático",
            de="director-nube",
            rol="director",
            tipo="aviso",
            canales=["hermes"],
            raiz=self.raiz,
        )
        self.assertNotIn("canales", m)

    def test_agente_aviso_pierde_canales(self):
        """agente con tipo=aviso pierde canales."""
        m = dc.publicar(
            "Aviso de agente",
            de="agente-x",
            rol="agente",
            tipo="aviso",
            canales=["claude-cowork"],
            raiz=self.raiz,
        )
        self.assertNotIn("canales", m)

    def test_persona_alex_conserva_canales(self):
        """Solo rol=alex conserva canales por defecto."""
        m = dc.publicar(
            "Hola equipo",
            de="alex",
            rol="alex",
            tipo="mensaje",
            canales=["hermes", "claude-cowork"],
            raiz=self.raiz,
        )
        self.assertEqual(["hermes", "claude-cowork"], m["canales"])
        # Solo canales en CANALES_BANDEJA crean bandeja: claude-cowork sí, hermes no
        self.assertEqual(0, len(dc.bandeja("hermes", raiz=self.raiz)))
        self.assertEqual(1, len(dc.bandeja("claude-cowork", raiz=self.raiz)))

    def test_canales_explicitos_true_fuerza_entrega_incluso_en_automaticos(self):
        """Con canales_explicitos=True, cualquier rol puede tener canales."""
        m = dc.publicar(
            "Pedido explícito",
            de="revisor-bloqueadas",
            rol="director",
            tipo="informe",
            canales=["antigravity"],
            canales_explicitos=True,
            raiz=self.raiz,
        )
        self.assertEqual(["antigravity"], m["canales"])
        self.assertEqual(1, len(dc.bandeja("antigravity", raiz=self.raiz)))

    def test_orden_publicar_con_a_es_explicita(self):
        """La orden CLI `publicar --a ide` fuerza canales_explicitos=True."""
        with mock.patch.dict(os.environ, {"STARSEED_ROOT": self.raiz}):
            dc._principal(["publicar", "informe", "--de", "claude-cowork", "--a", "ide"])
        self.assertEqual(["ide"], [r for r in self.lineas() if r.get("canales")][0]["canales"])


if __name__ == "__main__":
    unittest.main()
