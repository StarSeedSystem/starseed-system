"""ENC1222A · el guion que hace que un nodo Linux vuelva solo tras un corte de luz.

Corre el guion de verdad sobre una carpeta que hace de «/» (STARSEED_RAIZ), con un setpci falso que
guarda el registro 0xA4: se comprueba que SOLO cambia el bit 0 y que --desactivar lo deja como estaba.
"""
import os
import pwd
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

GUION = Path(__file__).resolve().parents[2] / "native/src-tauri/recursos/encendido-linux.sh"

SETPCI = """#!/bin/sh
# setpci -s 00:1f.0 a4.b[=valor:mascara]
f="$REGISTRO"
echo "$*" >>"$f.llamadas"
case "$3" in
  *=*) v=${3#*=}; m=${v#*:}; v=${v%:*}; a=$(cat "$f")
       [ -n "$TERCO" ] || printf '%02x' $(( (0x$a & ~0x$m & 0xff) | (0x$v & 0x$m) )) >"$f" ;;
  *) cat "$f"; echo ;;
esac
"""


@unittest.skipUnless(sys.platform.startswith("linux"), "guion solo de Linux")
class Encendido(unittest.TestCase):
    def setUp(self):
        self.raiz = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.raiz, True)
        os.chmod(self.raiz, 0o755)
        persona = pwd.getpwuid(os.getuid()) if os.getuid() else pwd.getpwnam("nobody")
        self.persona = persona
        self.casa = self.raiz / persona.pw_dir.lstrip("/")
        self.auto = self.casa / ".config/autostart/StarSeed OS.desktop"
        self.escribir(self.auto, "[Desktop Entry]\nName=StarSeed OS\nExec=/x/App.AppImage --segundo-plano\n")
        if not os.getuid():
            for d in [self.casa, *self.casa.rglob("*")]:
                os.chown(d, persona.pw_uid, persona.pw_gid)
        self.bin = self.raiz / "bin"
        self.escribir(self.bin / "setpci", SETPCI)
        os.chmod(self.bin / "setpci", 0o755)
        self.registro = self.raiz / "a4"
        self.registro.write_text("09")
        self.escribir(self.raiz / "etc/default/grub", 'GRUB_CMDLINE_LINUX=""\n')

    def escribir(self, ruta, texto):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(texto)

    def placa(self, fabricante, aparato="0x1c49"):
        self.escribir(self.raiz / "sys/class/dmi/id/sys_vendor", fabricante + "\n")
        self.escribir(self.raiz / "sys/bus/pci/devices/0000:00:1f.0/vendor", "0x8086\n")
        self.escribir(self.raiz / "sys/bus/pci/devices/0000:00:1f.0/device", aparato + "\n")

    def lightdm(self, conf=""):
        self.escribir(self.raiz / "etc/X11/default-display-manager", "/usr/sbin/lightdm\n")
        self.escribir(self.raiz / "etc/lightdm/lightdm.conf", conf)

    def correr(self, *args, **extra):
        entorno = {"PATH": f"{self.bin}:{os.environ['PATH']}", "STARSEED_RAIZ": str(self.raiz),
                   "REGISTRO": str(self.registro), "PKEXEC_UID": str(self.persona.pw_uid), **extra}
        return subprocess.run(["sh", str(GUION), *args], env=entorno, capture_output=True, text=True)

    def estado(self):
        return dict(l.split("=", 1) for l in self.correr("--estado").stdout.split())

    def test_mac_mini_2011_solo_cambia_el_bit_0_y_vuelve_atras(self):
        self.placa("Apple Inc.")
        self.lightdm("[Seat:*]\nautologin-user=otra\n")
        for _ in range(2):  # idempotente
            r = self.correr("--activar")
            self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.registro.read_text(), "08")
        self.assertEqual(self.estado(), {"activo": "si", "placa": "encendera", "sesion": "si", "app": "si"})
        self.assertIn("Exec=/x/App.AppImage\n", self.auto.read_text())
        self.assertFalse((self.raiz / "etc/lightdm/lightdm.conf.d/60-starseed-encendido.conf").exists(), "ya entraba sola")
        unidad = (self.raiz / "etc/systemd/system/starseed-encendido.service").read_text()
        self.assertIn("ExecStart=/usr/local/lib/starseed/encendido-placa.sh encendido", unidad)
        self.assertIn("fsck.repair=yes", (self.raiz / "etc/default/grub.d/99-starseed-encendido.cfg").read_text())

        self.assertEqual(self.correr("--desactivar").returncode, 0)
        self.assertEqual(self.registro.read_text(), "09")
        self.assertEqual(self.estado(), {"activo": "no"})
        self.assertIn("Exec=/x/App.AppImage --segundo-plano\n", self.auto.read_text())
        self.assertFalse((self.raiz / "etc/default/grub.d/99-starseed-encendido.cfg").exists())

    def test_un_pc_no_se_toca_y_manda_a_la_bios(self):
        self.placa("LENOVO")
        self.lightdm()
        r = self.correr("--activar")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.estado()["placa"], "firmware")
        self.assertFalse(Path(f"{self.registro}.llamadas").exists(), "nunca setpci en un PC")
        self.assertIn(f"autologin-user={self.persona.pw_name}", (self.raiz / "etc/lightdm/lightdm.conf.d/60-starseed-encendido.conf").read_text())

    def test_un_mac_desconocido_no_se_toca(self):
        self.placa("Apple Inc.", "0x9999")
        self.correr("--activar")
        self.assertEqual(self.estado()["placa"], "sin-comprobar")
        self.assertFalse(Path(f"{self.registro}.llamadas").exists())

    def test_si_la_placa_no_obedece_se_dice(self):
        self.placa("Apple Inc.")
        r = self.correr("--activar", TERCO="1")
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(self.estado()["placa"], "fallo")

    def test_gdm_pone_y_quita_solo_su_bloque(self):
        self.placa("LENOVO")
        self.escribir(self.raiz / "etc/X11/default-display-manager", "/usr/sbin/gdm3\n")
        original = "[daemon]\nWaylandEnable=true\n\n[security]\n"
        conf = self.raiz / "etc/gdm3/daemon.conf"
        self.escribir(conf, original)
        for _ in range(2):
            self.correr("--activar")
        self.assertEqual(conf.read_text().count("AutomaticLoginEnable=true"), 1)
        self.correr("--desactivar")
        self.assertEqual(conf.read_text(), original)

    def test_sin_orden_conocida_no_hace_nada(self):
        self.assertEqual(self.correr().returncode, 2)
        self.assertEqual(self.correr("--estado").stdout, "activo=no\n")


if __name__ == "__main__":
    unittest.main()
