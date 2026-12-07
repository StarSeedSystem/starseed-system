# -*- coding: utf-8 -*-
"""SUP1207C / DIR1206G · con las subidas a GitHub desviadas nadie reparte a la nube y se dice en llano, con su arreglo.
Nunca se mira ni se toca el ~/.gitconfig de verdad: casa y repo de mentira en un temporal."""
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import repartir_nube as RN  # noqa: E402

BIEN = "https://github.com/StarSeedSystem/starseed-system.git"
MAL = "nopushStarSeedSystem/starseed-system.git"
COMANDO = "git config --global --remove-section url.nopush"
NUBE_PAUSADA = RN.nube_pausada  # la de verdad: alguna prueba vecina deja otra puesta en el módulo


def git_falso(leer=BIEN, subir=BIEN, reglas=""):
    def correr(args):
        if args[:2] == ["remote", "get-url"]:
            return subir if "--push" in args else leer
        return reglas

    return correr


class SubidaDesviada(unittest.TestCase):
    def test_normal_o_sin_saber_no_dice_nada(self):
        for leer, subir in ((BIEN, BIEN), (BIEN, "git@github.com:StarSeedSystem/starseed-system.git"),
                            ("/srv/espejo.git", "/srv/espejo.git"), ("", ""), (BIEN, "")):
            self.assertIsNone(RN.subida_desviada(git_falso(leer, subir)), (leer, subir))

    def test_desviada_dice_el_arreglo_exacto(self):
        motivo = RN.subida_desviada(git_falso(BIEN, MAL, "url.nopush.pushinsteadof https://github.com/"))
        self.assertIn("desviadas las subidas a GitHub", motivo)
        self.assertTrue(motivo.endswith(COMANDO), motivo)

    def test_otra_regla_que_no_es_de_github_no_se_propone_quitar(self):
        motivo = RN.subida_desviada(git_falso(BIEN, MAL, "url.x.pushinsteadof https://gitlab.com/"))
        self.assertNotIn("remove-section", motivo)

    def test_con_git_de_verdad(self):
        with tempfile.TemporaryDirectory() as casa:
            repo = os.path.join(casa, "repo")
            entorno = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
            entorno.update(HOME=casa, XDG_CONFIG_HOME=os.path.join(casa, ".config"), STARSEED_ROOT=repo)
            with mock.patch.dict(os.environ, entorno, clear=True):
                subprocess.run(["git", "init", "-q", repo], check=True, capture_output=True)
                subprocess.run(["git", "-C", repo, "remote", "add", "origin", BIEN], check=True)
                self.assertIsNone(RN.subida_desviada())
                # El bloqueo de los agentes viaja en su entorno y no cuenta como avería de la máquina.
                with mock.patch.dict(os.environ, {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_VALUE_0": "https://github.com/",
                                                  "GIT_CONFIG_KEY_0": "url.nopush://x/.pushInsteadOf"}):
                    self.assertIsNone(RN.subida_desviada())
                with open(os.path.join(casa, ".gitconfig"), "w", encoding="utf-8") as f:
                    f.write('[url "nopush"]\n\tpushInsteadOf = https://github.com/\n')
                self.assertTrue(RN.subida_desviada().endswith(COMANDO))


class LaNubeEspera(unittest.TestCase):
    def test_sin_archivo_de_pausa_manda_la_subida(self):
        with tempfile.TemporaryDirectory() as d, \
                mock.patch.multiple(RN, PAUSA_NUBE=os.path.join(d, "no-hay.json"), subida_desviada=lambda: "desviada"):
            self.assertEqual(NUBE_PAUSADA(), "desviada")
            self.assertIsNone(NUBE_PAUSADA(os.path.join(d, "otro.json")))
            with open(RN.PAUSA_NUBE, "w", encoding="utf-8") as f:
                f.write('{"motivo": "la pausó Maggasukha"}')
            self.assertEqual(NUBE_PAUSADA(), "la pausó Maggasukha")

    def test_el_a1_dice_por_que(self):
        import oracle_nodo as N

        with mock.patch.object(RN, "nube_pausada", lambda: "desviada"):
            self.assertEqual(N._lanzar(), {"ok": False, "motivo": "la nube está en pausa (desviada)"})


class LaAutopublicacionLoDice(unittest.TestCase):
    ERROR = "fatal: '%s' does not appear to be a git repository\nfatal: Could not read from remote repository." % MAL

    def pasada(self, est, error, desviada, ahora):
        import autopublicar as A
        from test_autopublicar import Falso

        m = Falso()
        real = m.git
        m.git = lambda args, timeout=None: (1, "", error) if args[0] == "push" else real(args, timeout)
        with mock.patch.object(A, "_subida_desviada", lambda: desviada):
            return A.pasada(m, est, ahora), m.avisos

    def test_una_vez_cada_seis_horas_y_en_llano(self):
        motivo = "el git de esta máquina tiene desviadas las subidas a GitHub; se arregla en la Terminal con: " + COMANDO
        est, avisos = self.pasada({}, self.ERROR, motivo, 1_800_000_000.0)
        self.assertEqual((est["fase"], est["detalle"]), ("esperando", "No puedo subir nada: %s." % motivo))
        self.assertEqual(len(avisos), 1)
        self.assertTrue(avisos[0].startswith("URGENTE · No se puede publicar (3 commits esperando)"))
        est, avisos = self.pasada(est, self.ERROR, motivo, 1_800_000_000.0 + 1200)
        self.assertEqual(avisos, [])
        _, avisos = self.pasada(est, self.ERROR, motivo, 1_800_000_000.0 + 6 * 3600)
        self.assertEqual(len(avisos), 1)

    def test_un_tropiezo_cualquiera_sigue_como_siempre(self):
        for error, desviada in (("could not read Username", "desviada"), (self.ERROR, None)):
            est, avisos = self.pasada({}, error, desviada, 1_800_000_000.0)
            self.assertEqual(est["detalle"], "No pude subir el candidato; reintento en la próxima pasada.")
            self.assertEqual(len(avisos), 1)


class LaAutocuracionLoDice(unittest.TestCase):
    def revisar(self, estado, **mas):
        import autocuracion_mando as A
        from test_limpieza_caches import SIN_EFECTOS_REALES

        avisos = []
        sim = lambda ids: {"ok": True, "limpiados": list(ids)}  # noqa: E731
        with mock.patch.multiple(A, _leer_json=lambda r, d: estado, _guardar=lambda d: 0, **SIN_EFECTOS_REALES):
            e = A.revisar(ahora=100_000, sondear_fn=lambda: True, reiniciar_fn=lambda: None, limpiar_fn=sim,
                          libre_fn=lambda: 40.0, traer_fn=int, avisar_fn=avisos.append,
                          asignar_fn=lambda: ({"puede": False}, lambda: []), buscar_fn=dict,
                          curar_fn=lambda *a: "", servicios_fn=lambda: {"estado": "ok"}, medidores_fn=lambda a: [], **mas)
        return e["hechos"], [a for a in avisos if "GitHub" in a]

    def test_avisa_una_vez_cada_seis_horas(self):
        estado = {}
        hechos, avisos = self.revisar(estado, subida_fn=lambda: "desviada")
        self.assertIn("nada sube a GitHub: desviada", hechos)
        self.assertEqual(len(avisos), 1)
        hechos, avisos = self.revisar({"ultimo_aviso_subida": 99_000}, subida_fn=lambda: "desviada")
        self.assertIn("nada sube a GitHub: desviada", hechos)
        self.assertEqual(avisos, [])

    def test_si_todo_sube_no_dice_nada(self):
        hechos, avisos = self.revisar({}, subida_fn=lambda: None)
        self.assertEqual(([h for h in hechos if "GitHub" in h], avisos), ([], []))


if __name__ == "__main__":
    unittest.main()
