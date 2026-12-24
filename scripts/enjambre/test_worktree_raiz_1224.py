# -*- coding: utf-8 -*-
"""(VGR-122408) «raíz Git no verificada: worktree conservado» en bucle (7 veces en 2 h, 24-12).

Una carpeta cuyo `.git` apunta a un registro que ya no existe (`git worktree remove` borra el registro
aunque no logre vaciar la carpeta) hacía fallar `rev-parse` en cada vuelta, para siempre. Se aparta
entera (nunca se borra) y se vuelve a crear desde su rama. Git corre de verdad en un repo temporal.
"""
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

import test_worktree_cortado_0411 as base
from test_progreso_irreversible import enjambre


class WorktreeRaizTest(unittest.TestCase):
    setUp = base.WorktreeCortadoTest.setUp
    git = base.WorktreeCortadoTest.git

    def huerfano(self):
        wt = Path(enjambre.worktree("T1"))
        (wt / "avance.txt").write_text("sin commit")
        shutil.rmtree(self.raiz / ".git" / "worktrees" / "T1")
        return wt

    def apartados(self):
        return sorted((self.base / "_apartado").glob("T1-*"))

    def test_registro_perdido_se_aparta_y_se_vuelve_a_crear(self):
        wt = self.huerfano()
        self.assertEqual(enjambre.worktree("T1"), str(wt))
        self.assertEqual(self.git("symbolic-ref", "--short", "HEAD", cwd=wt), "ola/T1")
        self.assertEqual((wt / "a.txt").read_text(), base.ARCHIVOS["a.txt"])
        [apartado] = self.apartados()
        self.assertEqual((apartado / "avance.txt").read_text(), "sin commit")
        avisos = [str(c.args[2]) for c in self.evento.call_args_list if len(c.args) > 2]
        self.assertTrue(any(str(apartado) in a for a in avisos), avisos)

    def test_git_de_otro_sitio_se_conserva_y_dice_la_causa(self):
        wt = self.base / "T1"
        wt.mkdir(parents=True)
        (wt / ".git").write_text("gitdir: %s\n" % (self.base / "otro" / "worktrees" / "T1"))
        with self.assertRaisesRegex(RuntimeError, r"raíz Git no verificada.*rc=128"):
            enjambre.worktree("T1")
        self.assertTrue((wt / ".git").exists())
        self.assertEqual(self.apartados(), [])

    def test_un_plazo_agotado_se_reintenta_con_mas_tiempo(self):
        wt = enjambre.worktree("T1")
        real, plazos = enjambre.sh, []

        def lento(cmd, **kw):
            if "--show-toplevel" in cmd:
                plazos.append(kw["timeout"])
                if len(plazos) == 1:
                    return 124, "TIMEOUT 30s\n"
            return real(cmd, **kw)

        with patch.object(enjambre, "sh", side_effect=lento):
            self.assertEqual(enjambre.worktree("T1"), wt)
        self.assertEqual(plazos, [30, 180])

    def test_un_aviso_de_git_en_stderr_no_invalida_la_raiz(self):
        wt = enjambre.worktree("T1")
        real = enjambre.sh

        def con_aviso(cmd, **kw):
            rc, out = real(cmd, **kw)
            return rc, out + "warning: aviso cualquiera\n" if "--show-toplevel" in cmd else out

        with patch.object(enjambre, "sh", side_effect=con_aviso):
            self.assertEqual(enjambre.worktree("T1"), wt)


if __name__ == "__main__":
    unittest.main()
