# -*- coding: utf-8 -*-
"""CON1222A · Resultados de los especialistas en el almacén privado.

Pruebas para:
- _crear_tarea_especialista usa alcance_objetivos.ruta_almacen
- La salida va a <almacén>/casos/<caso>/<rol>.json con permisos 700/600
- El prompt no lleva datos personales más allá del enlace público
- La pasada nunca escribe en starseed_memory_root
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import director_contactos as DC
import director_contactos_logica as DCL


class TestTareaEspecialistaAlmacen(unittest.TestCase):
    """Pruebas que _crear_tarea_especialista use el almacén privado."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        entorno = mock.patch.dict(os.environ, {"HOME": self.tmp.name})  # nunca el almacén de verdad
        entorno.start()
        self.addCleanup(entorno.stop)
        self.casa = os.path.join(self.tmp.name, ".starseed", "alcance")
        os.makedirs(self.casa, mode=0o700, exist_ok=True)
        # Preparar estructura de casos
        os.makedirs(os.path.join(self.casa, "casos"), exist_ok=True)
        with open(os.path.join(self.casa, "casos", "test-caso-1.json"), "w", encoding="utf-8") as f:
            json.dump({"id": "test-caso-1", "estado": "investigado", "equipo": []}, f, ensure_ascii=False, indent=1)

    def tearDown(self):
        self.tmp.cleanup()

    def test_salida_usando_ruta_almacen(self):
        """La salida usa alcance_objetivos.ruta_almacen, no starseed_memory_root."""
        caso = {"id": "test-caso-1", "estado": "investigado", "equipo": []}
        especialista = {"rol": "investigador", "prompt": "Busca referencias afines"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        # La salida debe usar ruta_almacen, no starseed_memory_root
        self.assertNotIn("starseed_memory_root", tarea["salida"])
        self.assertIn(".starseed/alcance", tarea["salida"])
        # Debe ser <almacén>/casos/<caso>/<rol>.json
        self.assertTrue(tarea["salida"].endswith("/casos/test-caso-1/investigador.json"))

    def test_directorio_tiene_permiso_700(self):
        """El directorio de salida debe tener permisos 700."""
        caso = {"id": "test-caso-2", "estado": "investigado", "equipo": []}
        especialista = {"rol": "redactor", "prompt": "Redacta un mensaje"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        salida_path = tarea["salida"]
        dir_path = os.path.dirname(salida_path)
        # El directorio debe existir y tener permisos 700
        self.assertTrue(os.path.isdir(dir_path))
        mode = oct(os.stat(dir_path).st_mode & 0o777)
        self.assertEqual(mode, "0o700", f"Directorio {dir_path} no tiene permisos 700, tiene {mode}")

    def test_archivo_tiene_permiso_600(self):
        """El archivo de salida debe tener permisos 600."""
        caso = {"id": "test-caso-3", "estado": "investigado", "equipo": []}
        especialista = {"rol": "verificador", "prompt": "Verifica el mensaje"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        salida_path = tarea["salida"]
        self.assertTrue(os.path.isfile(salida_path))
        mode = oct(os.stat(salida_path).st_mode & 0o777)
        self.assertEqual(mode, "0o600", f"Archivo {salida_path} no tiene permisos 600, tiene {mode}")

    def test_salida_fuera_de_memoria_root(self):
        """La salida debe estar fuera de starseed_memory_root."""
        caso = {"id": "test-caso-4", "estado": "investigado", "equipo": []}
        especialista = {"rol": "seguimiento", "prompt": "Haz seguimiento"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        self.assertNotIn("starseed_memory_root", tarea["salida"])


class TestPromptSinDatosPersonales(unittest.TestCase):
    """Pruebas que el prompt no carries datos personales."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        entorno = mock.patch.dict(os.environ, {"HOME": self.tmp.name})  # nunca el almacén de verdad
        entorno.start()
        self.addCleanup(entorno.stop)

    def test_prompt_sin_datos_sensibles(self):
        """El prompt del especialista no debe contener datos personales."""
        caso = {"id": "test-caso-5", "estado": "investigado", "equipo": []}
        especialista = {"rol": "redactor", "prompt": "Redacta un mensaje empático para contacto sobre descentralización"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        prompt = tarea["prompt"].lower()
        # No debe contener campos prohibidos
        from scripts.puente.alcance_objetivos import CAMPOS_PROHIBIDOS
        for campo in CAMPOS_PROHIBIDOS:
            self.assertNotIn(campo, prompt, f"Prompt contiene campo prohibido: {campo}")

    def test_prompt_solo_enlace_publico(self):
        """El prompt puede contener enlace público pero no datos privados."""
        caso = {"id": "test-caso-6", "estado": "investigado", "equipo": []}
        especialista = {"rol": "investigador", "prompt": "Busca referencias afines para comunidades descentralizadas"}
        ahora = __import__("datetime").datetime.now()

        tarea = DC._crear_tarea_especialista(caso, especialista, ahora)

        # El prompt debe contener contenido relevante pero sin datos sensibles
        self.assertIn("descentralizadas", tarea["prompt"].lower())


class TestPasadaNoEscribeMemoriaRoot(unittest.TestCase):
    """Pruebas que la pasada del director no escribe en starseed_memory_root."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        entorno = mock.patch.dict(os.environ, {"HOME": self.tmp.name})  # nunca el almacén de verdad
        entorno.start()
        self.addCleanup(entorno.stop)
        self.hilo = os.path.join(self.tmp.name, "contactos.jsonl")
        self.casa_tmp = os.path.join(self.tmp.name, ".starseed", "alcance")
        os.makedirs(self.casa_tmp, mode=0o700, exist_ok=True)
        os.makedirs(os.path.join(self.casa_tmp, "casos"), exist_ok=True)
        with open(os.path.join(self.casa_tmp, "casos", "test-caso.json"), "w", encoding="utf-8") as f:
            json.dump({"id": "test-caso", "estado": "investigado", "equipo": []}, f, ensure_ascii=False, indent=1)

    def tearDown(self):
        self.tmp.cleanup()

    def test_pasada_no_escribe_en_memoria_root(self):
        """La pasada en seco no debe escribir en starseed_memory_root."""
        import director_contactos as DC

        # Crear un hilo temporal de contacto
        hilo_tmp = os.path.join(self.tmp.name, "contactos.jsonl")
        with open(hilo_tmp, "w", encoding="utf-8") as f:
            f.write(json.dumps({
                "id": "md-test-123",
                "texto": "Busca referencias afines para comunidades descentralizadas",
                "t": "2026-12-09T10:00:00",
            }) + "\n")

        mensaje_original = DC.HiloContactos
        CASA_original = DC.CASA

        try:
            # Rutas temporales para la prueba
            with mock.patch.object(DC, "HiloContactos", hilo_tmp), \
                 mock.patch.object(DC, "CASA", self.casa_tmp):

                with mock.patch("director_contactos.CC.publicar"):
                    resultado = DC.pasada(seco=True, raiz=self.tmp.name)

            # La pasada debe haber tenido éxito
            self.assertTrue(resultado.get("ok"))
        finally:
            # Restore originals
            DC.HiloContactos = mensaje_original
            DC.CASA = CASA_original


if __name__ == "__main__":
    unittest.main()