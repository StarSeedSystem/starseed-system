# -*- coding: utf-8 -*-
"""VGR-121222-42b384 · «ningún modelo tocó archivos» 7 veces en 2 h.

Causa reproducida: REAPLICAR-20261202-031603-d2 y REAPLICAR-20261206-001153-d2-d1b
ordenan ejecutar `reaplicar_cuarentena.py /Users/alex/.starseed/cuarentena/<ts>`.
Esa carpeta es local de la Mac y no viaja en git: en la nube/A1 no existe, y en
cualquier medio `contexto_tarea` prohíbe al agente salir de la raíz del worktree.
El desenlace honesto es 0 archivos tocados, así que antes de la guarda la tarea
quemaba 5 intentos en los mismos modelos y acababa «sin_cambios» (que el revisor
parte en -d1/-d1b/-d2 y vuelve a lanzar: 7 veces en 2 h).

Contrato que se prueba (sin red, sin credenciales, sin disco real):
· `veredicto_cuarentena_fuera(t, existe)`: pura; devuelve la carpeta que falta
  si la tarea depende de una cuarentena local ausente en este medio, o None.
· `ejecutar` con una REAPLICAR así: NO llama a escribir, deja el estado en
  «pendiente» (sigue viva, no «sin_cambios») con la nota de la carpeta que
  falta y conserva el worktree para retomarla donde la cuarentena exista.
"""
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from test_progreso_irreversible import enjambre

PROMPT_REAPLICAR = (
    "Los siguientes archivos estaban en main con cambios sin commit >15 min y fueron "
    "apartados a cuarentena en /Users/alex/.starseed/cuarentena/20261202-031549. "
    "Antes de tocar nada, usa el reaplicador seguro: "
    "python3 scripts/puente/reaplicar_cuarentena.py "
    "/Users/alex/.starseed/cuarentena/20261202-031549."
)


class VeredictoCuarentenaTest(unittest.TestCase):
    def test_reaplicar_sin_su_cuarentena_en_este_medio(self):
        t = {"id": "REAPLICAR-20261202-031603-d2", "prompt": PROMPT_REAPLICAR}
        self.assertEqual(
            enjambre.veredicto_cuarentena_fuera(t, lambda p: False),
            "/Users/alex/.starseed/cuarentena/20261202-031549")

    def test_con_la_cuarentena_presente_se_sigue(self):
        t = {"id": "REAPLICAR-20261202-031603-d2", "prompt": PROMPT_REAPLICAR}
        self.assertIsNone(enjambre.veredicto_cuarentena_fuera(t, lambda p: True))

    def test_una_tarea_normal_no_se_frena(self):
        t = {"id": "NORMAL1", "prompt": "Crea src/lib/x.ts con su prueba."}
        self.assertIsNone(enjambre.veredicto_cuarentena_fuera(t, lambda p: False))

    def test_sin_intentos_no_es_sin_cambios(self):
        # 0 intentos reales (todos apartados o ninguno llegó) → al medio, no al modelo.
        self.assertEqual(enjambre.veredicto_sin_cambios(0, "", []), "fallo")
        self.assertEqual(enjambre.veredicto_sin_cambios(0, "x", []), "fallo")
        self.assertEqual(enjambre.veredicto_sin_cambios(0, "", ["nvidia/m"]), "fallo")
        self.assertEqual(enjambre.veredicto_sin_cambios(2, "", []), "sin_cambios")
        self.assertEqual(enjambre.veredicto_sin_cambios(1, "x", ["nvidia/m"]), "sin_cambios")


class EjecutarCuarentenaAusenteTest(unittest.TestCase):
    """`ejecutar` con la cuarentena ausente: no gasta intentos y no cierra «sin_cambios»."""

    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporal.cleanup)
        raiz = Path(self.temporal.name) / "repo"
        raiz.mkdir()
        self.base = Path(self.temporal.name) / "arboles"
        subprocess.run(["git", "init", "-q", "-b", "main"], cwd=raiz, check=True)
        subprocess.run(["git", "config", "user.name", "Prueba local"], cwd=raiz, check=True)
        subprocess.run(["git", "config", "user.email", "prueba@example.invalid"], cwd=raiz, check=True)
        (raiz / "base.txt").write_text("base\n")
        subprocess.run(["git", "add", "."], cwd=raiz, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "inicio"], cwd=raiz, check=True)
        self.base.mkdir(parents=True, exist_ok=True)
        (self.base / ".gitkeep").write_text("\n")

    def correr(self, tarea, existe):
        """Corre `ejecutar` con dobles: devuelve (estados, eventos, escrituras).

        `existe` es lo que contesta isdir() sobre la carpeta de cuarentena en
        este medio: False reproduce la nube/A1 (la carpeta no está), True la Mac.
        """
        estados, eventos = [], []
        def anotar(tid, **kw):
            estados.append((tid, kw))
        with mock.patch.object(enjambre, "ROOT", str(Path(self.temporal.name) / "repo")), \
             mock.patch.object(enjambre, "WT_BASE", str(self.base)), \
             mock.patch.object(enjambre, "OLAS", str(Path(self.temporal.name) / "olas")), \
             mock.patch.object(enjambre, "LOGS", str(Path(self.temporal.name) / "logs")), \
             mock.patch.object(enjambre, "set_estado", anotar), \
             mock.patch.object(enjambre, "evento", lambda tipo, tid, texto, **kw: eventos.append((tipo, tid, texto))), \
             mock.patch.object(enjambre, "paso", lambda *a, **k: None), \
             mock.patch.object(enjambre, "latir", lambda *a, **k: None), \
             mock.patch.object(enjambre.os.path, "isdir", lambda p: existe), \
             mock.patch.object(enjambre, "heredar_rama", lambda tid, wt: None), \
             mock.patch.object(enjambre, "poner_al_dia", lambda tid, wt: None), \
             mock.patch.object(enjambre, "worktree", return_value=str(self.base)), \
             mock.patch.object(enjambre, "contexto_tarea", lambda t, *a: "prompt"), \
             mock.patch.object(enjambre, "modelos_para", lambda tid: ["nvidia/m"]), \
             mock.patch.object(enjambre, "apto_para_tarea", lambda m, t: True), \
             mock.patch.object(enjambre, "proveedor_vivo", lambda p: True), \
             mock.patch.object(enjambre, "escritor_listo", lambda m: (True, "")), \
             mock.patch.object(enjambre, "asegurar_modelo_opencode", lambda m: None), \
             mock.patch.object(enjambre, "escribir") as escribir:
            escribir.return_value = (0, "")
            enjambre.ejecutar(tarea)
        return estados, eventos, escribir

    def test_sin_cuarentena_no_escribe_ni_cierra_sin_cambios(self):
        tarea = {"id": "REAPLICAR-20261202-031603-d2", "ola": "DIR1121C",
                 "titulo": "Reaplicar cambios en cuarentena",
                 "archivos": ["scripts/puente/sincronizador_direccion.py"],
                 "prompt": PROMPT_REAPLICAR}
        estados, eventos, escribir = self.correr(tarea, existe=False)
        escribir.assert_not_called()
        self.assertEqual(estados[-1][1]["estado"], "pendiente")
        self.assertIn("cuarentena", estados[-1][1]["nota"])
        self.assertIn("/Users/alex/.starseed/cuarentena/20261202-031549",
                      estados[-1][1]["nota"])
        self.assertNotIn("sin_cambios", [e[0] for e in eventos])

    def test_con_cuarentena_si_intenta_escribir(self):
        tarea = {"id": "REAPLICAR-20261202-031603-d2", "ola": "DIR1121C",
                 "titulo": "Reaplicar cambios en cuarentena",
                 "archivos": ["scripts/puente/sincronizador_direccion.py"],
                 "prompt": PROMPT_REAPLICAR}
        _estados, _eventos, escribir = self.correr(tarea, existe=True)
        self.assertTrue(escribir.called)


if __name__ == "__main__":
    unittest.main()
