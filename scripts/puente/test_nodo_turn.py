"""PUE0101B · El puente de llamadas no puede servir para entrar en la red del nodo."""
import ipaddress
import os
import subprocess
import unittest

GUION = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "deploy", "oracle", "nodo-turn.sh")


def config(*args):
    return subprocess.run(["bash", GUION, "config", *args], capture_output=True, text=True, timeout=20)


class NodoTurn(unittest.TestCase):
    def setUp(self):
        self.lineas = config("203.0.113.7", "10.0.0.5").stdout.splitlines()
        self.negados = [tuple(ipaddress.ip_address(x) for x in l.split("=")[1].split("-"))
                        for l in self.lineas if l.startswith("denied-peer-ip=")]

    def test_niega_redes_internas_y_metadatos(self):
        for ip in ("0.0.0.0", "10.84.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.17.0.1", "172.31.255.255",
                   "192.168.1.1", "224.0.0.1", "255.255.255.255"):
            a = ipaddress.ip_address(ip)
            self.assertTrue(any(d <= a <= h for d, h in self.negados), ip)

    def test_deja_pasar_internet(self):
        for ip in ("8.8.8.8", "172.32.0.1", "192.169.0.1", "203.0.113.7"):
            a = ipaddress.ip_address(ip)
            self.assertFalse(any(d <= a <= h for d, h in self.negados), ip)

    def test_solo_los_puertos_aprobados_y_con_clave(self):
        for l in ("listening-port=3478", "min-port=49160", "max-port=49200", "use-auth-secret", "no-cli", "no-tcp-relay",
                  "external-ip=203.0.113.7/10.0.0.5", "allowed-peer-ip=10.0.0.5"):
            self.assertIn(l, self.lineas)
        self.assertEqual([l for l in self.lineas if l.startswith("allowed-peer-ip=")], ["allowed-peer-ip=10.0.0.5"])

    def test_rechaza_una_direccion_rara(self):
        self.assertNotEqual(config("x;id", "10.0.0.5").returncode, 0)


if __name__ == "__main__":
    unittest.main()
