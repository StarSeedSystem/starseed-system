"""Tests for governor_generico.py — PURE FUNCTIONS."""
import os
import subprocess
import sys
import unittest
import importlib.util
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from gobernador_generico import (
    de_meminfo, de_sysctl, de_bateria_linux, de_pmset,
    herramientas, medir, _version_a_numero,
    _detectar_so, _es_wsl, _es_android,
    _obtener_ram_total_mb, _obtener_nucleos, _obtener_disco_libre_gb,
    _obtener_bateria, _obtener_bateria_linux, _obtener_bateria_macos,
    _obtener_red, _obtener_herramientas_con_versiones,
    _obtener_version_git, _obtener_version_node, _obtener_version_python, _obtener_version_opencode
)

# Import for semver tests (needs path set)
from gobernador_generico import comparar_versiones, clave_version


class TestDeMeminfo(unittest.TestCase):
    """Tests for de_meminfo function."""
    
    def test_meminfo_valido(self):
        texto = """MemTotal:       8065216 kB
MemFree:        1234567 kB
MemAvailable:   4238912 kB
Buffers:          12345 kB
Cached:          234567 kB"""
        resultado = de_meminfo(texto)
        self.assertAlmostEqual(resultado["total_mb"], 7876.2, places=1)
        self.assertAlmostEqual(resultado["disponible_mb"], 4139.6, places=1)
    
    def test_meminfo_sin_memavailable(self):
        texto = """MemTotal:       4026928 kB
MemFree:        123456 kB"""
        resultado = de_meminfo(texto)
        self.assertAlmostEqual(resultado["total_mb"], 3932.5, places=1)
        self.assertIsNone(resultado["disponible_mb"])
    
    def test_meminfo_vacio(self):
        texto = ""
        resultado = de_meminfo(texto)
        self.assertIsNone(resultado["total_mb"])
        self.assertIsNone(resultado["disponible_mb"])
    
    def test_meminfo_formato_diferente(self):
        texto = """MemTotal:   1024000 kB
MemAvailable: 512000 kB"""
        resultado = de_meminfo(texto)
        self.assertAlmostEqual(resultado["total_mb"], 1000.0, places=1)
        self.assertAlmostEqual(resultado["disponible_mb"], 500.0, places=1)


class TestDeSysctl(unittest.TestCase):
    """Tests for de_sysctl function."""
    
    def test_sysctl_valido(self):
        texto = "hw.memsize: 17179869184"
        resultado = de_sysctl(texto)
        self.assertAlmostEqual(resultado, 16384.0, places=1)
    
    def test_sysctl_valor_pequeno(self):
        texto = "hw.memsize: 1073741824"
        resultado = de_sysctl(texto)
        self.assertAlmostEqual(resultado, 1024.0, places=1)
    
    def test_sysctl_sin_valor(self):
        texto = "hw.memsize: "
        resultado = de_sysctl(texto)
        self.assertIsNone(resultado)
    
    def test_sysctl_linea_vacia(self):
        texto = ""
        resultado = de_sysctl(texto)
        self.assertIsNone(resultado)
    
    def test_sysctl_otras_lineas(self):
        texto = """hw.ncpu: 8
hw.memsize: 34359738368
hw.cachelinesize: 64"""
        resultado = de_sysctl(texto)
        self.assertAlmostEqual(resultado, 32768.0, places=1)


class TestDeBateriaLinux(unittest.TestCase):
    """Tests for de_bateria_linux function."""
    
    def test_bateria_cargando(self):
        lineas = [
            "/sys/class/power_supply/BAT0/capacity: 76",
            "/sys/class/power_supply/BAT0/status: Charging"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado["nivel"], 0.76)
        self.assertTrue(resultado["cargando"])
    
    def test_bateria_descargando(self):
        lineas = [
            "/sys/class/power_supply/BAT0/capacity: 45",
            "/sys/class/power_supply/BAT0/status: Discharging"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado["nivel"], 0.45)
        self.assertFalse(resultado["cargando"])
    
    def test_bateria_completa(self):
        lineas = [
            "/sys/class/power_supply/BAT0/capacity: 100",
            "/sys/class/power_supply/BAT0/status: Full"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado["nivel"], 1.0)
        self.assertTrue(resultado["cargando"])
    
    def test_bateria_solo_capacity(self):
        lineas = [
            "/sys/class/power_supply/BAT0/capacity: 30"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado["nivel"], 0.3)
        self.assertNotIn("cargando", resultado)
    
    def test_bateria_solo_status(self):
        lineas = [
            "/sys/class/power_supply/BAT0/status: Charging"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertNotIn("nivel", resultado)
        self.assertTrue(resultado["cargando"])
    
    def test_bateria_vacia(self):
        lineas = []
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado, {})
    
    def test_bateria_valores_invalidos(self):
        lineas = [
            "/sys/class/power_supply/BAT0/capacity: no_es_un_numero",
            "/sys/class/power_supply/BAT0/status: EstadoDesconocido"
        ]
        resultado = de_bateria_linux(lineas)
        self.assertEqual(resultado, {})


class TestDePmset(unittest.TestCase):
    """Tests for de_pmset function."""
    
    def test_pmset_cargando(self):
        texto = """Now drawing from 'Battery Power'
 -InternalBattery-     73%; charging; 0:00 remaining"""
        resultado = de_pmset(texto)
        self.assertEqual(resultado["nivel"], 0.73)
        self.assertTrue(resultado["cargando"])
    
    def test_pmset_descargando(self):
        texto = """Now drawing from 'Battery Power'
 -InternalBattery-     45%; discharging; 1:30 remaining"""
        resultado = de_pmset(texto)
        self.assertEqual(resultado["nivel"], 0.45)
        self.assertFalse(resultado["cargando"])
    
    def test_pmset_cargado(self):
        texto = """Now drawing from 'AC Power'
 -InternalBattery-     100%; charged; 0:00 remaining"""
        resultado = de_pmset(texto)
        self.assertEqual(resultado["nivel"], 1.0)
        self.assertTrue(resultado["cargando"])
    
    def test_pmset_sin_porcentaje(self):
        texto = """Now drawing from 'Battery Power'
 -InternalBattery-     ; charging; 0:00 remaining"""
        resultado = de_pmset(texto)
        self.assertNotIn("nivel", resultado)
        self.assertTrue(resultado["cargando"])
    
    def test_pmset_vacio(self):
        texto = ""
        resultado = de_pmset(texto)
        self.assertEqual(resultado, {})


class TestVersionConversion(unittest.TestCase):
    """Tests for _version_a_numero function."""
    
    def test_version_estandar(self):
        self.assertEqual(_version_a_numero("20.19.0"), (20, 19, 0))
        self.assertEqual(_version_a_numero("18.5.3"), (18, 5, 3))
        self.assertEqual(_version_a_numero("1.0.0"), (1, 0, 0))
    
    def test_version_con_menos_partes(self):
        self.assertEqual(_version_a_numero("20.19"), (20, 19, 0))
        self.assertEqual(_version_a_numero("18"), (18, 0, 0))
    
    def test_version_con_mas_partes(self):
        self.assertEqual(_version_a_numero("20.19.0.1"), (20, 19, 0))
        self.assertEqual(_version_a_numero("1.2.3.4.5"), (1, 2, 3))
    
    def test_version_con_caracteres_no_numericos(self):
        self.assertEqual(_version_a_numero("v20.19.0-beta"), (20, 19, 0))
        self.assertEqual(_version_a_numero("20.19.0-alpha"), (20, 19, 0))
    
    def test_version_vacia(self):
        self.assertEqual(_version_a_numero(""), (0, 0, 0))


class TestPreVersionesSemver(unittest.TestCase):
    """PURA: una pre-versión queda por debajo de la final del mismo número (semver §11)."""
    
    def test_pre_version_por_debajo_de_la_final(self):
        for pre, final in [("1.2.3-rc1", "1.2.3"), ("0.24.0b1", "0.24.0"), ("2.0.0-beta.2", "2.0.0"),
                           ("v20.19.0-rc.1", "v20.19.0"), ("3.14.0rc1", "3.14.0")]:
            self.assertEqual(comparar_versiones(pre, final), -1, (pre, final))
            self.assertEqual(comparar_versiones(final, pre), 1, (final, pre))
    
    def test_pre_version_por_encima_del_numero_anterior(self):
        self.assertEqual(comparar_versiones("2.0.0-beta.2", "1.9.9"), 1)
        self.assertEqual(comparar_versiones("0.24.0b1", "0.23.9"), 1)
    
    def test_orden_de_semver(self):
        esperado = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta",
                    "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"]
        barajado = [esperado[i] for i in (5, 0, 7, 2, 6, 1, 4, 3)]
        self.assertEqual(sorted(barajado, key=clave_version), esperado)
    
    def test_iguales_y_metadatos(self):
        cmp = comparar_versiones
        self.assertEqual(cmp("v1.2.3", "1.2.3"), 0)
        self.assertEqual(cmp("1.2.3+compilacion.7", "1.2.3"), 0)
        self.assertEqual(cmp("1.2", "1.2.0"), 0)
        self.assertEqual(cmp("1.0.0-1", "1.0.0-alpha"), -1)


class TestHerramientas(unittest.TestCase):
    """Tests for herramientas function."""
    
    def test_herramientas_todas_validas(self):
        versiones = {
            "git": "2.40.1",
            "node": "v20.19.0",
            "python3": "3.11.2",
            "opencode": "0.1.0"
        }
        resultado = herramientas(versiones)
        self.assertTrue(resultado["git"])
        self.assertTrue(resultado["node"])
        self.assertTrue(resultado["python3"])
        self.assertTrue(resultado["opencode"])
    
    def test_herramientas_node_insuficiente(self):
        versiones = {
            "git": "2.40.1",
            "node": "v18.19.0",
            "python3": "3.11.2",
            "opencode": "0.1.0"
        }
        resultado = herramientas(versiones)
        self.assertTrue(resultado["git"])
        self.assertFalse(resultado["node"])
        self.assertTrue(resultado["python3"])
        self.assertTrue(resultado["opencode"])
    
    def test_herramientas_node_exacto_minimo(self):
        versiones = {
            "git": "2.40.1",
            "node": "v20.19.0",
            "python3": "3.11.2",
            "opencode": "0.1.0"
        }
        resultado = herramientas(versiones)
        self.assertTrue(resultado["node"])
    
    def test_herramientas_faltantes(self):
        versiones = {
            "git": "2.40.1",
            "python3": "3.11.2",
        }
        resultado = herramientas(versiones)
        self.assertTrue(resultado["git"])
        self.assertFalse(resultado["node"])
        self.assertTrue(resultado["python3"])
        self.assertFalse(resultado["opencode"])
    
    def test_herramientas_cadenas_vacias(self):
        versiones = {
            "git": "",
            "node": "v20.19.0",
            "python3": "",
            "opencode": "0.1.0"
        }
        resultado = herramientas(versiones)
        self.assertFalse(resultado["git"])
        self.assertTrue(resultado["node"])
        self.assertFalse(resultado["python3"])
        self.assertTrue(resultado["opencode"])


class TestDeteccionAparato(unittest.TestCase):
    """Tests for _es_android: la variable pública TERMUX_PREFIX que hace al aparato «Android»."""
    
    def test_prefix_con_com_termux_marca_android(self):
        with mock.patch.dict(os.environ, {"PREFIX": "/data/data/com.termux/files/usr"}):
            self.assertTrue(_es_android())
    
    def test_prefix_sin_com_termux_no_es_android(self):
        with mock.patch.dict(os.environ, {"PREFIX": "/usr/local"}):
            self.assertFalse(_es_android())


class TestMedir(unittest.TestCase):
    """Tests for medir function."""
    
    @unittest.skipIf(not hasattr(os, 'geteuid'), "Requires os.geteuid")
    def test_medir_estructura_basica(self):
        resultado = medir()
        self.assertIsInstance(resultado, dict)
        
        claves_esperadas = {
            "so", "medio_app", "ram_total_mb", "nucleos",
            "disco_libre_gb", "bateria", "red", "herramientas"
        }
        self.assertEqual(set(resultado), claves_esperadas)
        
        self.assertIsInstance(resultado["so"], str)
        self.assertEqual(resultado["medio_app"], "terminal")
        self.assertIsInstance(resultado["nucleos"], int)
        self.assertGreaterEqual(resultado["nucleos"], 1)
        
        self.assertIsInstance(resultado["herramientas"], dict)
        herramientas_esperadas = {"git", "node", "python3", "opencode"}
        for herramienta in herramientas_esperadas:
            self.assertIn(herramienta, resultado["herramientas"])
            self.assertIsInstance(resultado["herramientas"][herramienta], bool)
    
    def test_medir_no_inventa_red_medida(self):
        resultado = medir()
        self.assertIsInstance(resultado["red"], dict)
        if not resultado["red"]:
            self.assertNotIn("medida", resultado["red"])
    
    def test_medir_alimenta_capacidad_contenedor(self):
        """El propósito entero: el diccionario de medir() entra en el núcleo puro y sale un veredicto."""
        from colmena_logica import capacidad_contenedor
        veredicto = capacidad_contenedor(medir())
        self.assertIsInstance(veredicto["apto"], bool)
        self.assertIsInstance(veredicto["agentes"], int)
        self.assertGreaterEqual(veredicto["agentes"], 0)
        self.assertIsInstance(veredicto["motivo"], str)
        self.assertGreater(len(veredicto["motivo"]), 0)
        self.assertIsInstance(veredicto["falta"], list)
    
    def test_obtener_nucleos_al_menos_uno(self):
        nucleos = _obtener_nucleos()
        self.assertIsInstance(nucleos, int)
        self.assertGreaterEqual(nucleos, 1)
    
    def test_es_wsl_consistente_con_proc_version(self):
        try:
            with open("/proc/version", "r") as f:
                contenido = f.read().lower()
            esperado = "microsoft" in contenido or "wsl" in contenido
        except OSError:
            esperado = False
        self.assertEqual(_es_wsl(), esperado)
    
    def test_obtener_red_sin_dato_no_se_inventa(self):
        self.assertEqual(_obtener_red(), {})
    
    def test_disco_libre_del_repo_positivo(self):
        disco = _obtener_disco_libre_gb()
        self.assertIsNotNone(disco)
        if disco is not None:
            self.assertGreater(disco, 0.0)
    
    def test_obtener_bateria_con_forma_valida_si_presente(self):
        bateria = _obtener_bateria()
        if bateria:
            self.assertIn("nivel", bateria)
            self.assertIsInstance(bateria["nivel"], float)
            self.assertGreaterEqual(bateria["nivel"], 0.0)
            self.assertLessEqual(bateria["nivel"], 1.0)
            if "cargando" in bateria:
                self.assertIsInstance(bateria["cargando"], bool)
    
    @unittest.skipUnless(importlib.util.find_spec("pytest") is not None, "pytest no está instalado")
    def test_pytest_recoge_test_gobernador_desde_la_raiz(self):
        import importlib.util
        repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        env = os.environ.copy()
        env["PYTHONPATH"] = repo_root + (os.pathsep + env["PYTHONPATH"] if "PYTHONPATH" in env else "")
        r = subprocess.run(
            [os.sys.executable, "-m", "pytest", "--collect-only", "-q", "-p", "no:cacheprovider",
             os.path.basename(__file__)],
            cwd=os.path.dirname(os.path.abspath(__file__)),
            capture_output=True, text=True, timeout=30,
            env=env,
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("ModuleNotFoundError", r.stdout + r.stderr)
        self.assertIn("test_gobernador_generico.py", r.stdout)


if __name__ == "__main__":
    unittest.main()