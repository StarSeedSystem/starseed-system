"""POT1223L · el A1 limpia solo lo que se rehace solo, propone el resto y avisa si está parado por disco."""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import a1_disco as D  # noqa: E402
NPM_A, NPM_B = D.LISTA_CERRADA
DOCKER = "/var/lib/docker"


def medida(libre, npm=False, **cambios):
    c = [{"ruta": NPM_A, "gb": 3.0, "enlace": False}, {"ruta": NPM_B, "gb": 1.0, "enlace": False},
         {"ruta": DOCKER, "gb": 9.0, "enlace": False}]
    c[0].update(cambios)
    return {"libre_gb": libre, "npm": npm, "candidatos": c}


class A1Falso:
    """Contesta a las órdenes como el A1: al borrar la caché, el disco sube `gana` GB."""
    def __init__(self, libre, gana=0.0, rc=0):
        self.libre, self.gana, self.rc, self.borrados, self.avisos = libre, gana, rc, [], []

    def ssh(self, orden, timeout=0):
        if "rm -rf" in orden:
            self.borrados.append(orden.split()[-1])
            self.libre += self.gana
            return 0, ""
        pesos = "" if self.borrados else "peso %s 3000000000 no\n" % NPM_A
        return self.rc, "libre %d\nprocesos 1\n%speso %s 9000000000 no\n" % (self.libre * 1e9, pesos, DOCKER)

    def pasada(self, **k):
        return D.pasada(self.ssh, self.avisos.append, **k)


class Decidir(unittest.TestCase):
    def test_limites(self):
        self.assertEqual(D.decidir(medida(8.0))["limpiar"], [])
        d = D.decidir(medida(7.9))
        self.assertEqual((d["limpiar"], d["parado"]), ([NPM_A, NPM_B], False))
        self.assertEqual([D.decidir(medida(g))["parado"] for g in (5.5, 5.4)], [False, True])

    def test_lo_demas_solo_se_propone(self):
        d = D.decidir(medida(1.0))
        self.assertEqual([c["ruta"] for c in d["proponer"]], [DOCKER])
        self.assertNotIn(DOCKER, d["limpiar"])
        for ruta in ("/", NPM_A + "/..", NPM_A + "/", "/home/starseed/.npm"):
            self.assertNotIn(ruta, D.decidir(medida(1.0, ruta=ruta))["limpiar"])

    def test_con_npm_o_sin_saberlo_no_limpia(self):
        for npm in (True, None):
            self.assertEqual(D.decidir(medida(1.0, npm=npm))["limpiar"], [])

    def test_un_enlace_no_se_limpia(self):
        for enlace in (True, None):
            self.assertEqual(D.decidir(medida(1.0, enlace=enlace))["limpiar"], [NPM_B])

    def test_sin_dato_de_disco_no_hace_nada(self):
        d = D.decidir({"libre_gb": None, "npm": False, "candidatos": medida(1)["candidatos"]})
        self.assertEqual((d["limpiar"], d["parado"]), ([], False))

    def test_lectura_ignora_rutas_ajenas_y_admite_sin_medir(self):
        m = D.leer_medida("ruido\nlibre 5100000000\nprocesos 2\npeso /etc 9 no\npeso %s x no\n" % DOCKER)
        self.assertEqual((m["libre_gb"], m["npm"]), (5.1, None))
        self.assertEqual(m["candidatos"], [{"ruta": DOCKER, "gb": None, "enlace": False}])
        self.assertIn("sin medir", D.texto_aviso(D.decidir(m)))


class Pasada(unittest.TestCase):
    def test_limpia_y_si_basta_no_avisa(self):
        a1 = A1Falso(5.0, gana=3.0)
        self.assertEqual(a1.pasada()["limpiado"], [NPM_A])
        self.assertEqual((a1.borrados, a1.avisos), ([NPM_A], []))

    def test_si_no_basta_avisa_una_vez_con_la_propuesta(self):
        a1, estado = A1Falso(1.0, gana=3.0), {}
        a1.pasada(estado=estado, ahora=1e9)
        a1.pasada(estado=estado, ahora=1e9 + 60)
        self.assertEqual(len(a1.avisos), 1)
        for parte in ("parado por disco", "4.0 GB", DOCKER, "9.0 GB"):
            self.assertIn(parte, a1.avisos[0])

    def test_simular_no_toca_ni_avisa(self):
        a1, estado = A1Falso(1.0), {}
        self.assertEqual(a1.pasada(simular=True, estado=estado)["limpiar"], [NPM_A])
        self.assertEqual((a1.borrados, a1.avisos, estado), ([], [], {}))

    def test_si_el_a1_no_contesta_no_hace_nada(self):
        a1 = A1Falso(1.0, rc=255)
        self.assertFalse(a1.pasada()["ok"])
        self.assertEqual((a1.borrados, a1.avisos), ([], []))


class Ordenes(unittest.TestCase):
    def test_solo_la_lista_cerrada(self):
        for ruta in (DOCKER, "/", NPM_A + "/..", ""):
            with self.assertRaises(ValueError):
                D.orden_limpiar(ruta)

    def test_la_orden_de_verdad_respeta_enlaces_y_npm(self):
        """Corre la orden en bash sobre una carpeta temporal, con `sudo` y `pgrep` falsos."""
        with tempfile.TemporaryDirectory() as tmp:
            real, cache = (os.path.join(os.path.realpath(tmp), n) for n in ("real", "cache"))
            os.mkdir(real)
            def correr(ruta, npm):
                falsos = ("sudo() { [ \"$1\" = -u ] && shift 2; \"$@\"; }; pgrep() { return %d; }; "  # y un rm sin opciones largas, como el de macOS
                          "rm() { case \" $*\" in *' --'[a-z]*) return 64; esac; command rm \"$@\"; }; " % npm)
                orden = D.orden_limpiar(NPM_A).replace(NPM_A, ruta)
                return subprocess.run(["bash", "-c", falsos + orden]).returncode
            os.symlink(real, cache)
            self.assertEqual((correr(cache, 1), os.path.isdir(real)), (76, True))
            self.assertEqual((correr(real, 0), correr(real, 2), os.path.isdir(real)), (75, 75, True))
            self.assertEqual((correr(real, 1), os.path.exists(real)), (0, False))


if __name__ == "__main__":
    unittest.main()
