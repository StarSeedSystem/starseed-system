import unittest
import colmena_logica as C

def aparato(**k):
    base = {"so": "macos", "medio_app": "terminal", "herramientas": {h: True for h in C.HERRAMIENTAS}, 
            "ram_total_mb": 8192, "nucleos": 8, "disco_libre_gb": 40}
    base.update(k)
    return base

class CapacidadLigeros(unittest.TestCase):
    def test_aparato_con_poca_ram_no_es_apto(self):
        # 3.9 GB < 6 GB, no apto
        r = C.capacidad_contenedor(aparato(ram_total_mb=3900))
        self.assertFalse(r["apto"])
        self.assertIn("6 GB", r["motivo"])

    def test_muy_poca_ram_no_es_apto(self):
        r = C.capacidad_contenedor(aparato(ram_total_mb=1000))
        self.assertFalse(r["apto"])

if __name__ == "__main__":
    unittest.main()
