# -*- coding: utf-8 -*-
"""POT1223L · Pruebas de la comprobación de disco del A1 en la autocuración."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import a1_disco as D  # noqa: E402


class DiscoPuro(unittest.TestCase):
    """Pruebas de la lógica pura de comprobación de disco."""

    def test_disco_suficiente_no_bloquea(self):
        """Con disco >= 6 GB, no hay bloqueo ni espera."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 10.0}, 0)
        self.assertEqual(accion, "nada")
        self.assertIn("disco suficiente", motivo)

    def test_disco_bajo_bloquea_arranques(self):
        """Con disco < 6 GB, se bloquea el envío de trabajo nuevo."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 4.0}, 0)
        self.assertEqual(accion, "bloquear")
        self.assertIn("disco bajo", motivo.lower())

    def test_disco_critico_marca_esperar(self):
        """Con disco muy bajo (< 2 GB), se espera y no se intenta limpiar en bucle."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 1.0}, 0)
        self.assertEqual(accion, "esperar")
        self.assertIn("disco crítico", motivo.lower())

    def test_disco_vuelve_a_suficiente_quita_bloqueo(self):
        """Cuando el disco vuelve a >= 6 GB, se quita el bloqueo y se manda trabajo ya."""
        # Estado previo: disco bajo con bloqueo activo
        estado = {"disco_bloqueo_hasta": 9999999999.0, "ultimo_disco_gb": 4.0}
        accion, motivo = D.decidir_disco({"disco_libre_gb": 8.0}, estado)
        self.assertEqual(accion, "desbloquear")
        self.assertIn("disco recuperado", motivo.lower())

    def test_no_se_consulta_si_ssh_fallo(self):
        """Si no hay SSH, no se consulta el disco (evita colgar la pasada)."""
        accion, motivo = D.decidir_disco(None, 0)  # None = sin respuesta SSH
        self.assertEqual(accion, "nada")
        self.assertIn("sin ssh", motivo.lower())

    def test_intervalo_maximo_30_min(self):
        """La comprobación de disco se hace como mucho cada 30 minutos."""
        estado = {"ultima_comprobacion_disco": 1_800_000_000.0}
        # Han pasado 20 min -> no toca
        accion, _ = D.decidir_disco({"disco_libre_gb": 4.0}, estado, ahora=1_800_001_200.0)
        self.assertEqual(accion, "nada")
        # Han pasado 35 min -> sí toca
        accion, _ = D.decidir_disco({"disco_libre_gb": 4.0}, estado, ahora=1_800_002_100.0)
        self.assertIn(accion, ("bloquear", "esperar"))


class DiscoIntegracion(unittest.TestCase):
    """Pruebas de integración con la pasada de autocuración.

    (A1V0101) SIEMPRE con archivos de estado propios: estas pruebas escribían en `~/.starseed/` de la máquina donde
    corrían y dejaron el vigía del A1 dormido hasta el 15 de enero de 2027, con el disco del A1 lleno."""

    def setUp(self):
        import a1_autocuracion as A

        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.estado = os.path.join(self.dir, "a1.json")
        self.estado_disco = os.path.join(self.dir, "disco.json")
        for objeto, nombre, valor in ((A, "ESTADO", self.estado), (D, "ESTADO_DISCO", self.estado_disco),
                                      (D, "ESTADO", os.path.join(self.dir, "limpieza.json"))):
            p = patch.object(objeto, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def _pasada(self, ahora, libre_gb, forzar=False, limpieza=None):
        import a1_autocuracion as A

        with patch("a1_autocuracion.sondear", return_value={"ssh": True, "caidos": []}) as sonda, \
             patch("a1_autocuracion._avisar"), patch("oracle_nodo._ip", return_value="1.2.3.4"), \
             patch("a1_disco.sondear_disco", return_value={"disco_libre_gb": libre_gb}) as disco, \
             patch("a1_disco.pasada", return_value=limpieza or {"ok": True, "limpiado": []}) as limpiar:
            return A.pasada(forzar=forzar, ahora=ahora), sonda.call_count, disco.call_count, limpiar.call_count

    def test_una_fecha_del_futuro_no_duerme_al_vigia(self):
        for ruta, clave in ((self.estado, "ultima_sonda"), (self.estado_disco, "ultima_comprobacion_disco")):
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({clave: 1_800_000_000.0}, f)
        resultado, sondas, discos, _ = self._pasada(1_798_823_700.0, 20.0)
        self.assertEqual((sondas, discos), (1, 1))
        self.assertTrue(resultado["ssh"])

    def test_con_pasadas_cada_5_min_el_disco_se_vuelve_a_mirar_a_los_30(self):
        t0 = 1_798_823_700.0
        vistos = sum(self._pasada(t0 + 300 * i, 20.0)[2] for i in range(13))  # una hora
        self.assertEqual(vistos, 3)

    def test_con_poco_disco_llama_a_la_limpieza_de_la_lista_cerrada(self):
        resultado, _, _, limpiezas = self._pasada(1_798_823_700.0, 0.0,
                                                  limpieza={"ok": True, "limpiado": ["x"], "parado": True})
        self.assertEqual(limpiezas, 1)
        self.assertEqual(resultado["disco"]["limpieza"]["limpiado"], ["x"])
        self.assertEqual(self._pasada(1_798_900_000.0, 20.0)[3], 0)

    def test_pasada_incluye_disco_cuando_ssh_ok(self):
        """La pasada incluye resultado de disco cuando SSH responde."""
        with patch("a1_autocuracion.sondear") as mock_sondear, \
             patch("a1_autocuracion.instancia_oci") as mock_oci, \
             patch("a1_autocuracion._avisar"), \
             patch("oracle_nodo._ip", return_value="1.2.3.4"), \
             patch("a1_disco.sondear_disco") as mock_disco:
            
            mock_sondear.return_value = {"ssh": True, "caidos": []}
            mock_oci.return_value = (None, None)
            mock_disco.return_value = {"disco_libre_gb": 8.0}
            
            import a1_autocuracion as A
            resultado = A.pasada(forzar=True, ahora=1_800_000_000.0)
            
            # La pasada debería incluir info de disco
            self.assertIn("disco", resultado)
            self.assertEqual(resultado["disco"]["disco_libre_gb"], 8.0)

    def test_fallo_disco_no_rompe_reparacion(self):
        """Un fallo al consultar el disco no rompe la reparación normal."""
        with patch("a1_autocuracion.sondear") as mock_sondear, \
             patch("a1_autocuracion.instancia_oci") as mock_oci, \
             patch("a1_autocuracion._avisar"), \
             patch("a1_disco.sondear_disco", side_effect=Exception("timeout")):
            
            mock_sondear.return_value = {"ssh": True, "caidos": []}
            mock_oci.return_value = (None, None)
            
            import a1_autocuracion as A
            resultado = A.pasada(forzar=True, ahora=1_800_000_000.0)
            
            # La pasada debe completarse aunque falle el disco
            self.assertIn("hecho", resultado)
            self.assertNotEqual(resultado["hecho"], "fallo")


if __name__ == "__main__":
    unittest.main()
