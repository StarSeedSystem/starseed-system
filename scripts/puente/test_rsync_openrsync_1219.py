"""(ALM1219B) Las órdenes de rsync del traslado a la Maggabox funcionan con el rsync de macOS (openrsync).

Medido el 19-12: `aliviar` falló 15 traslados de carpetas con «rsync: unrecognized option `--info=progress2'»; el rsync de la Mac
es openrsync (protocolo 29) y no conoce `--info`. No se borró nada (la copia no se hizo), pero no se liberó espacio. Sin red."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import respaldo_maggabox as R  # noqa: E402

#: Opciones que openrsync de macOS no entiende.
NO_OPENRSYNC = ("--info", "--no-inc-recursive", "--outbuf", "--mkpath")


class Openrsync(unittest.TestCase):
    def test_directorio(self):
        args = R._rsync_args("/a/b", "~/x/y", ["*.env"])
        self.assertFalse([a for a in args if a.startswith(NO_OPENRSYNC)], args)
        self.assertIn("-az", args)

    def test_archivo(self):
        args = R._rsync_archivo_args("/a/b.log", "~/x/b.log")
        self.assertFalse([a for a in args if a.startswith(NO_OPENRSYNC)], args)


if __name__ == "__main__":
    unittest.main()
