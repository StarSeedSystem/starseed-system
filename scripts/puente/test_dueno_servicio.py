#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de dueno_servicio.py: dueño vivo, dueño callado → respaldo, servicio no declarado → solo mac,
config inactiva → solo mac, nunca dos nodos 'corro' a la vez. Sin red, sin SSH, sin credenciales,
E/S simulada con HOME temporal."""
import json
import os
import shutil
import sys
import tempfile
import time
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import dueno_servicio as DS  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="dueno_servicio-")
        self.viejos = {}
        self.viejo_home = os.environ.get("HOME")
        self.viejo_starseed_nodo = os.environ.get("STARSEED_NODO")
        os.environ["HOME"] = self.dir
        os.environ["STARSEED_NODO"] = "mac"

    def tearDown(self):
        for (obj, attr), valor in self.viejos.items():
            setattr(obj, attr, valor)
        if self.viejo_home is not None:
            os.environ["HOME"] = self.viejo_home
        else:
            os.environ.pop("HOME", None)
        if self.viejo_starseed_nodo is not None:
            os.environ["STARSEED_NODO"] = self.viejo_starseed_nodo
        else:
            os.environ.pop("STARSEED_NODO", None)
        shutil.rmtree(self.dir, ignore_errors=True)

    def parchear(self, obj, attr, valor):
        self.viejos.setdefault((obj, attr), getattr(obj, attr))
        setattr(obj, attr, valor)

    def _escribir_config(self, contenido):
        cfg_path = os.path.join(self.dir, "servicios-duenos.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(contenido, f, ensure_ascii=False, indent=1)
        return cfg_path

    def _escribir_latido(self, servicio, nodo, timestamp=None):
        latidos_dir = os.path.join(self.dir, "latidos")
        os.makedirs(latidos_dir, exist_ok=True)
        archivo = os.path.join(latidos_dir, f"{servicio}__{nodo}.json")
        ts = timestamp or time.time()
        with open(archivo, "w", encoding="utf-8") as f:
            json.dump({"servicio": servicio, "nodo": nodo, "ts": ts}, f)
        return archivo


class LeerConfig(Base):
    def test_leer_config_existente(self):
        cfg = {"director-nube": {"dueno": "maggabox", "respaldo": ["mac"], "silencio_min": 10, "activo": True}}
        ruta = self._escribir_config(cfg)
        leido = DS.leer_config(ruta)
        self.assertEqual(leido, cfg)

    def test_leer_config_no_existe_devuelve_vacio(self):
        ruta = os.path.join(self.dir, "no-existe.json")
        leido = DS.leer_config(ruta)
        self.assertEqual(leido, {})

    def test_leer_config_json_invalido_devuelve_vacio(self):
        ruta = os.path.join(self.dir, "invalido.json")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("{ no es json }")
        leido = DS.leer_config(ruta)
        self.assertEqual(leido, {})


class Decidir(Base):
    def test_dueno_vivo_solo_el_corre(self):
        """Dueño vivo (latido reciente) → solo él corre."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        ahora = time.time()
        # Latido del dueño hace 2 minutos (vivo)
        self._escribir_latido("director-nube", "maggabox", ahora - 120)
        # Latido de la Mac hace 5 minutos
        self._escribir_latido("director-nube", "mac", ahora - 300)

        cfg_leida = DS.leer_config(ruta_cfg)
        res = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res["corro"])
        self.assertIn("vivo", res["motivo"].lower())

        # La Mac NO debe correr
        res_mac = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(res_mac["corro"])

    def test_dueno_callado_respaldo_corre(self):
        """Dueño callado (latido > silencio_min) → primer respaldo vivo corre."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        ahora = time.time()
        # Latido del dueño hace 20 minutos (callado, > 10 min)
        self._escribir_latido("director-nube", "maggabox", ahora - 1200)
        # Latido de la Mac hace 2 minutos (viva)
        self._escribir_latido("director-nube", "mac", ahora - 120)

        cfg_leida = DS.leer_config(ruta_cfg)
        # En la Mac: debe correr porque el dueño calló y la Mac es respaldo vivo
        res = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res["corro"])
        self.assertIn("respaldo", res["motivo"].lower())

        # En maggabox (dueño callado): NO debe correr
        res_mag = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(res_mag["corro"])

    def test_servicio_no_declarado_solo_mac(self):
        """Servicio no declarado en config → solo corre en mac."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()

        # En mac: debe correr
        res_mac = DS.decidir("servicio-desconocido", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res_mac["corro"])
        self.assertIn("no declarado", res_mac["motivo"].lower())

        # En maggabox: NO debe correr
        res_mag = DS.decidir("servicio-desconocido", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(res_mag["corro"])

    def test_config_inactiva_solo_mac(self):
        """Config con activo: false → solo corre en mac."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": False
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()

        # En mac: debe correr
        res_mac = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res_mac["corro"])

        # En maggabox: NO debe correr
        res_mag = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(res_mag["corro"])

    def test_nunca_dos_nodos_corro_mismo_latido(self):
        """Nunca dos nodos 'corro' = True para el mismo servicio y momento."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()

        # Caso 1: dueño vivo
        self._escribir_latido("director-nube", "maggabox", ahora - 60)
        self._escribir_latido("director-nube", "mac", ahora - 60)
        r1 = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        r2 = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(r1["corro"] and r2["corro"], "Ambos corren cuando dueño vivo")

        # Caso 2: dueño callado, respaldo vivo
        self._escribir_latido("director-nube", "maggabox", ahora - 1200)
        self._escribir_latido("director-nube", "mac", ahora - 60)
        r1 = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        r2 = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(r1["corro"] and r2["corro"], "Ambos corren cuando dueño callado")

        # Caso 3: servicio no declarado
        r1 = DS.decidir("otro-servicio", "maggabox", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        r2 = DS.decidir("otro-servicio", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(r1["corro"] and r2["corro"], "Ambos corren en servicio no declarado")

        # Caso 4: config inactiva
        cfg_inactiva = {"serv-inactivo": {"dueno": "a1", "respaldo": ["mac"], "silencio_min": 5, "activo": False}}
        cfg_leida_inactiva = DS.leer_config(self._escribir_config(cfg_inactiva))
        r1 = DS.decidir("serv-inactivo", "a1", ahora, cfg_leida_inactiva, latidos_dir=os.path.join(self.dir, "latidos"))
        r2 = DS.decidir("serv-inactivo", "mac", ahora, cfg_leida_inactiva, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(r1["corro"] and r2["corro"], "Ambos corren en config inactiva")

    def test_respaldo_string_lanza_error(self):
        """respaldo como string debe lanzar ValueError (no iterar carácter a carácter)."""
        cfg = {
            "servicio-riesgo": {
                "dueno": "maggabox",
                "respaldo": "mac",
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()
        self._escribir_latido("servicio-riesgo", "mac", ahora - 60)
        
        # Con respaldo inválido, debe lanzar ValueError, no iterar como string
        with self.assertRaises(ValueError) as ctx:
            DS.decidir("servicio-riesgo", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertIn("respaldo", str(ctx.exception).lower())

    def test_silencio_min_invalido_lanza_error(self):
        """silencio_min no numérico → debe lanzar ValueError claro."""
        cfg = {
            "servicio-error": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": "no-es-numero",
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()
        
        # El código debe lanzar ValueError claro, no int() directo
        with self.assertRaises(ValueError) as ctx:
            DS.decidir("servicio-error", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertIn("silencio_min", str(ctx.exception).lower())

    def test_silencio_min_negativo_lanza_error(self):
        """silencio_min negativo → debe lanzar ValueError."""
        cfg = {
            "servicio-error": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": -5,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        cfg_leida = DS.leer_config(ruta_cfg)
        ahora = time.time()
        
        with self.assertRaises(ValueError):
            DS.decidir("servicio-error", "mac", ahora, cfg_leida, latidos_dir=os.path.join(self.dir, "latidos"))


class Latido(Base):
    def test_latido_escribe_archivo_json(self):
        """latido() escribe un JSON por servicio y nodo con escritura atómica."""
        ruta_dir = os.path.join(self.dir, "latidos")
        DS.latido("mi-servicio", "mac", ruta_dir)
        archivo = os.path.join(ruta_dir, "mi-servicio__mac.json")
        self.assertTrue(os.path.exists(archivo))

    def test_latido_path_traversal_servicio_bloqueado(self):
        """latido() bloquea path-traversal en nombre de servicio."""
        ruta_dir = os.path.join(self.dir, "latidos")
        with self.assertRaises(ValueError):
            DS.latido("../../../etc/passwd", "mac", ruta_dir)

    def test_latido_path_traversal_nodo_bloqueado(self):
        """latido() bloquea path-traversal en nombre de nodo."""
        ruta_dir = os.path.join(self.dir, "latidos")
        with self.assertRaises(ValueError):
            DS.latido("mi-servicio", "../../../etc/passwd", ruta_dir)

    def test_latido_caracteres_separador_bloqueados(self):
        """latido() bloquea caracteres de separación de ruta en servicio o nodo."""
        ruta_dir = os.path.join(self.dir, "latidos")
        with self.assertRaises(ValueError):
            DS.latido("servicio/sub", "mac", ruta_dir)
        with self.assertRaises(ValueError):
            DS.latido("servicio", "mac/sub", ruta_dir)

    def test_latido_escritura_atomica(self):
        """Escritura atómica: tmp + replace."""
        ruta_dir = os.path.join(self.dir, "latidos")
        # Escribir varias veces rápido no debe corromper
        for _ in range(5):
            DS.latido("servicio-rapido", "mac", ruta_dir)
        archivo = os.path.join(ruta_dir, "servicio-rapido__mac.json")
        with open(archivo, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["servicio"], "servicio-rapido")

    def test_leer_latidos_devuelve_dict(self):
        """leer_latidos() devuelve dict {servicio: {nodo: ts}}."""
        ruta_dir = os.path.join(self.dir, "latidos")
        ahora = time.time()
        self._escribir_latido("s1", "mac", ahora - 100)
        self._escribir_latido("s1", "maggabox", ahora - 200)
        self._escribir_latido("s2", "mac", ahora - 50)

        latidos = DS.leer_latidos(ruta_dir)
        self.assertIn("s1", latidos)
        self.assertIn("mac", latidos["s1"])
        self.assertIn("maggabox", latidos["s1"])
        self.assertIn("s2", latidos)
        self.assertAlmostEqual(latidos["s1"]["mac"], ahora - 100, delta=5)
        self.assertAlmostEqual(latidos["s1"]["maggabox"], ahora - 200, delta=5)


class CLI(Base):
    def test_cli_decidir_imprime_json(self):
        """CLI: python3 dueno_servicio.py decidir <servicio> imprime JSON."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ruta_cfg = self._escribir_config(cfg)
        ahora = time.time()
        self._escribir_latido("director-nube", "mac", ahora - 60)

        # Simular CLI
        import io
        salida = io.StringIO()
        codigo = DS.main(["decidir", "director-nube", "--config", ruta_cfg, "--latidos-dir", os.path.join(self.dir, "latidos"), "--ahora", str(int(ahora)), "--nodo", "mac"], salida=salida)
        self.assertEqual(codigo, 0)
        resultado = json.loads(salida.getvalue().strip())
        self.assertIn("corro", resultado)
        self.assertIn("motivo", resultado)


if __name__ == "__main__":
    unittest.main()
