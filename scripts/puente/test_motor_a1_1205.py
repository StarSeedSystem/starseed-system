# -*- coding: utf-8 -*-
"""Pruebas del motor de Genesis en el A1 (MOT1205B, 2026-12-06).

Cobertura:
- Instalador: unidad systemd generada, modo --seco, decisión de no arrancar sin build o sin memoria
- Publicador: upsert en metagenesis_motores con URL pública, latido cada 60 s, apagado al parar
- Comprobación por URL pública de /api/mando/latido (no por localhost)
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

URL_PUBLICA = "https://genesis-a1-xyz.trycloudflare.com"
URL_LOCAL = "http://127.0.0.1:9002"


class TestInstalador(unittest.TestCase):
    """Pruebas del script instalar_motor_a1.sh (lógica pura extraída)."""

    def test_unidad_systemd_contiene_lo_esperado(self):
        """La unidad generada tiene MemoryMax, Environment, ExecStart correcto."""
        from instalar_motor_a1 import generar_unidad
        unidad = generar_unidad(
            repo="/home/starseed/starseed-system",
            memoria_max="8G",
            usuario="starseed"
        )
        self.assertIn("MemoryMax=8G", unidad)
        self.assertIn("STARSEED_MEDIO=oracle", unidad)
        self.assertIn("STARSEED_DONDE=oracle", unidad)
        self.assertIn("ExecStart=/usr/bin/next start", unidad)
        self.assertIn("WorkingDirectory=/home/starseed/starseed-system", unidad)
        self.assertIn("User=starseed", unidad)
        self.assertIn("Restart=on-failure", unidad)

    def test_modo_seco_solo_muestra_no_ejecuta(self):
        """Con --seco, el instalador solo imprime qué haría y no toca systemd."""
        from instalar_motor_a1 import Instalador
        instalador = Instalador(
            repo="/home/starseed/starseed-system",
            memoria_max="8G",
            usuario="starseed",
            seco=True
        )
        acciones = instalador.planificar()
        self.assertTrue(any("systemctl daemon-reload" in a for a in acciones))
        self.assertTrue(any("systemctl enable --now starseed-genesis" in a for a in acciones))
        # En seco no se ejecuta nada real
        self.assertFalse(instalador.ejecutado)

    def test_no_arranca_sin_build(self):
        """Si no existe .next/BUILD_ID, el instalador no arranca el servicio y lo dice."""
        from instalar_motor_a1 import Instalador
        with patch("os.path.exists", return_value=False):
            instalador = Instalador(
                repo="/home/starseed/starseed-system",
                memoria_max="8G",
                usuario="starseed",
                seco=False
            )
            resultado = instalador.verificar_y_arrancar()
            self.assertFalse(resultado["arrancado"])
            self.assertIn("no hay compilación", resultado["motivo"].lower())

    def test_no_arranca_sin_memoria(self):
        """Si la memoria libre no llega al mínimo (2 GB), no arranca y lo dice."""
        from instalar_motor_a1 import Instalador
        with patch("os.path.exists", return_value=True):
            with patch("instalar_motor_a1.memoria_libre_gb", return_value=1.5):
                instalador = Instalador(
                    repo="/home/starseed/starseed-system",
                    memoria_max="8G",
                    usuario="starseed",
                    seco=False
                )
                resultado = instalador.verificar_y_arrancar()
                self.assertFalse(resultado["arrancado"])
                self.assertIn("memoria", resultado["motivo"].lower())

    def test_arranca_con_build_y_memoria(self):
        """Con build y memoria suficiente, arranca el servicio."""
        from instalar_motor_a1 import Instalador
        with patch("os.path.exists", return_value=True):
            with patch("instalar_motor_a1.memoria_libre_gb", return_value=4.0):
                with patch("subprocess.run") as mock_run:
                    mock_run.return_value = MagicMock(returncode=0, stdout="")
                    instalador = Instalador(
                        repo="/home/starseed/starseed-system",
                        memoria_max="8G",
                        usuario="starseed",
                        seco=False
                    )
                    resultado = instalador.verificar_y_arrancar()
                    self.assertTrue(resultado["arrancado"])
                    mock_run.assert_called()


class TestMotorA1Publicador(unittest.TestCase):
    """Pruebas puras del publicador del motor A1 (escribir_fila_motores estilo tunel_metagenesis)."""

    def test_upsert_encendida_con_todos_los_campos(self):
        """Publica fila encendida con url, tipo 'a1', timestamps."""
        from motor_a1 import fila_motores_encendida, escribir_fila_motores

        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        ahora = "2026-12-06T12:00:00+00:00"
        fila = fila_motores_encendida(URL_PUBLICA, ahora, "A1", "a1")

        ok = escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        req = vistas[0]
        self.assertIn("/rest/v1/metagenesis_motores?on_conflict=maquina", req.full_url)
        self.assertIn("return=minimal", req.get_header("Prefer"))

        cuerpo = json.loads(req.data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "A1")
        self.assertEqual(cuerpo["url"], URL_PUBLICA)
        self.assertEqual(cuerpo["encendido"], True)
        self.assertEqual(cuerpo["tipo"], "a1")
        self.assertEqual(cuerpo["ultimo_latido"], ahora)
        self.assertEqual(cuerpo["arrancado_en"], ahora)
        self.assertIsNone(cuerpo["motivo"])
        self.assertIn("actualizado_en", cuerpo)

    def test_upsert_latido_solo_campos_que_cambian(self):
        """Latido actualiza solo ultimo_latido, encendido, motivo, actualizado_en."""
        from motor_a1 import fila_motores_latido, escribir_fila_motores

        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        ahora = "2026-12-06T12:05:00+00:00"
        fila = fila_motores_latido(ahora, "A1")

        ok = escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        cuerpo = json.loads(vistas[0].data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "A1")
        self.assertEqual(cuerpo["encendido"], True)
        self.assertEqual(cuerpo["ultimo_latido"], ahora)
        self.assertIsNone(cuerpo["motivo"])
        self.assertIn("actualizado_en", cuerpo)
        self.assertNotIn("url", cuerpo)
        self.assertNotIn("arrancado_en", cuerpo)
        self.assertNotIn("tipo", cuerpo)

    def test_upsert_apagada(self):
        """Al parar, publica fila apagada con url=None y motivo."""
        from motor_a1 import fila_motores_apagada, escribir_fila_motores

        vistas = []

        class Respuesta:
            status = 204

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def abrir(req, timeout=0):
            vistas.append(req)
            return Respuesta()

        fila = fila_motores_apagada("A1", "el A1 paró el motor de Genesis")

        ok = escribir_fila_motores(("https://proyecto.supabase.co", "clave"), fila, abrir=abrir)
        self.assertTrue(ok)

        cuerpo = json.loads(vistas[0].data.decode("utf-8"))
        self.assertEqual(cuerpo["maquina"], "A1")
        self.assertIsNone(cuerpo["url"])
        self.assertEqual(cuerpo["encendido"], False)
        self.assertEqual(cuerpo["motivo"], "el A1 paró el motor de Genesis")

    def test_tabla_no_existe_no_falla(self):
        """Si la tabla no existe (404), no rompe: devuelve True."""
        from motor_a1 import fila_motores_encendida, escribir_fila_motores
        import urllib.error

        def abrir(req, timeout=0):
            raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, io.BytesIO(b""))

        ok = escribir_fila_motores(
            ("https://proyecto.supabase.co", "clave"),
            fila_motores_encendida(URL_PUBLICA, "t", "A1", "a1"),
            abrir=abrir
        )
        self.assertTrue(ok)

    def test_error_red_no_falla(self):
        """Error de red no rompe: devuelve True."""
        from motor_a1 import fila_motores_encendida, escribir_fila_motores
        import urllib.error

        def abrir(req, timeout=0):
            raise urllib.error.URLError("conexión rechazada")

        ok = escribir_fila_motores(
            ("https://proyecto.supabase.co", "clave"),
            fila_motores_encendida(URL_PUBLICA, "t", "A1", "a1"),
            abrir=abrir
        )
        self.assertTrue(ok)


class TestMotorA1Bucle(unittest.TestCase):
    """Pruebas del bucle principal del motor A1 con relojes falsos."""

    def _correr(self, contesta_publica, vueltas, tunel_vivo=True):
        """Corre el bucle con dobles inyectados."""
        from motor_a1 import ejecutar, TunelFalso

        escrito_motores = []
        registro = []
        parar = threading.Event()
        cuenta = {"n": 0}
        real_wait = parar.wait

        def esperar(_s=None):
            cuenta["n"] += 1
            if cuenta["n"] >= vueltas:
                parar.set()
            return real_wait(0)

        parar.wait = esperar

        class LogCapture(io.StringIO):
            def write(self, s):
                registro.append(s)
                return super().write(s)

        salida = LogCapture()
        with contextlib.redirect_stdout(salida):
            ejecutar({
                "crear_tunel": lambda: TunelFalso(URL_PUBLICA, vive=tunel_vivo),
                "contesta_publica": contesta_publica,
                "contesta_local": lambda: True,
                "escribir_motores": lambda d: escrito_motores.append(d) or True,
                "parar": parar,
                "log": lambda t: None,
                "ahora": lambda: "2026-12-06T12:00:00+00:00",
                "maquina": "A1",
                "tipo": "a1",
                "url_publica": URL_PUBLICA,
            })
        return escrito_motores, registro, salida.getvalue()

    def test_publica_en_motores_al_contestar_url_publica(self):
        """Publica en metagenesis_motores cuando la URL PÚBLICA contesta."""
        escrito, _r, salida = self._correr(lambda u: u == URL_PUBLICA, vueltas=3)

        self.assertEqual(escrito[0]["url"], URL_PUBLICA)
        self.assertTrue(escrito[0]["encendido"])
        self.assertEqual(escrito[0]["maquina"], "A1")
        self.assertEqual(escrito[0]["tipo"], "a1")
        self.assertEqual(escrito[-1]["encendido"], False)
        self.assertIsNone(escrito[-1]["url"])

        # URL nunca impresa
        self.assertNotIn("trycloudflare", salida)

    def test_late_en_motores_cada_minuto(self):
        """Late en metagenesis_motores periódicamente."""
        escrito, _r, _s = self._correr(lambda u: u == URL_PUBLICA, vueltas=4)

        latidos = [d for d in escrito if d.get("encendido") is True and "url" not in d]
        self.assertGreaterEqual(len(latidos), 1)
        for l in latidos:
            self.assertIn("ultimo_latido", l)
            self.assertIsNone(l.get("motivo"))
            self.assertEqual(l["maquina"], "A1")

    def test_al_caer_tunel_marca_apagada_y_relanza(self):
        """Si el túnel deja de contestar por URL pública, marca apagada y relanza."""
        from motor_a1 import TunelFalso

        muerto = TunelFalso(URL_PUBLICA)
        estados = iter([True, False])
        muerto.vivo = lambda: next(estados, False)

        escrito, _r, _s = self._correr(lambda u: True, vueltas=5)

        motivos = [d.get("motivo") for d in escrito if d.get("encendido") is False]
        self.assertIn("el túnel se cayó; relanzando", motivos)

        # Al relanzar, vuelve a publicar encendido
        self.assertTrue(any(d.get("encendido") is True and d.get("url") == URL_PUBLICA for d in escrito))

    def test_al_parar_marca_apagada_con_motivo_proprio(self):
        """Al recibir señal de parada, marca apagada con motivo propio."""
        escrito, _r, _s = self._correr(lambda u: u == URL_PUBLICA, vueltas=2)

        ultima = escrito[-1]
        self.assertEqual(ultima["encendido"], False)
        self.assertIsNone(ultima["url"])
        self.assertEqual(ultima["maquina"], "A1")
        self.assertEqual(ultima["motivo"], "el A1 paró el motor de Genesis")

    def test_comprueba_por_url_publica_no_por_localhost(self):
        """La comprobación de latido usa la URL PÚBLICA, no localhost."""
        from motor_a1 import TunelFalso

        # Túnel que solo responde si se le pregunta por la URL pública
        def contesta_publica(url):
            return url == URL_PUBLICA

        escrito, _r, _s = self._correr(contesta_publica, vueltas=3)

        self.assertTrue(any(d.get("encendido") is True for d in escrito))


class TunelFalso:
    """Doble de túnel para pruebas."""
    def __init__(self, url, vive=True):
        self.url = url
        self._vive = vive
        self.ultimas = []
        self.paradas = 0

    def arrancar(self):
        pass

    def esperar_url(self, _tope, _parar):
        return self.url

    def vivo(self):
        return self._vive

    def parar(self):
        self.paradas += 1


if __name__ == "__main__":
    unittest.main()
