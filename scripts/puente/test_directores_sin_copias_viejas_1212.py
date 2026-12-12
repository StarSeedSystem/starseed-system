# -*- coding: utf-8 -*-
"""(DIR1212B) Ningún director de launchd corre desde el worktree de una tarea.

`com.starseed.flujo` apuntaba a `starseed-wt/AUT1121B`, la copia de la tarea que lo creó (21-11): ningún
arreglo de main le llegaba, leía un `starseed_memory_root/olas` que no es el del enjambre y, si se recogía ese
worktree, moría sin que nadie lo viera. Los servicios corren desde la copia principal y con STARSEED_ROOT."""

import glob
import os
import plistlib
import unittest

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PLISTS = sorted(glob.glob(os.path.join(RAIZ, "deploy", "launchd", "*.plist")))


class TestPlists(unittest.TestCase):
    def test_hay_plists(self):
        self.assertTrue(PLISTS)

    def test_ninguno_corre_desde_un_worktree(self):
        malos = []
        for ruta in PLISTS:
            with open(ruta, "rb") as f:
                d = plistlib.load(f)
            textos = list(d.get("ProgramArguments") or []) + [d.get("WorkingDirectory") or ""]
            textos += list((d.get("EnvironmentVariables") or {}).values())
            if any("starseed-wt/" in str(t) or "/.claude/worktrees/" in str(t) for t in textos):
                malos.append(os.path.basename(ruta))
        self.assertEqual(malos, [], "servicios que corren desde la copia de una tarea: %s" % malos)

    def test_los_directores_del_repo_saben_su_raiz(self):
        """Si el servicio lanza un guion de scripts/puente, debe llevar STARSEED_ROOT o WorkingDirectory en la raíz."""
        for ruta in PLISTS:
            with open(ruta, "rb") as f:
                d = plistlib.load(f)
            args = " ".join(map(str, d.get("ProgramArguments") or []))
            if "/scripts/puente/" not in args:
                continue
            raiz = (d.get("EnvironmentVariables") or {}).get("STARSEED_ROOT") or d.get("WorkingDirectory")
            self.assertTrue(raiz and args.find(raiz.rstrip("/") + "/scripts/puente/") >= 0,
                            "%s: el guion no está bajo su raíz declarada" % os.path.basename(ruta))


if __name__ == "__main__":
    unittest.main()
