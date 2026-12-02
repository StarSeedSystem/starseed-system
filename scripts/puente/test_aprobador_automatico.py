"""Pruebas de la parte que APLICA del aprobador automático (DSB1010), sin red ni git reales."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import aprobador_automatico as A  # noqa: E402
import aprobador_logica as L  # noqa: E402


def decision(tid, accion, estado="esperando_aprobacion", **extra):
    c = {"tid": tid, "sucesora": extra.pop("sucesora", None), "objecion": extra.pop("objecion", ""),
         "_rama": {"rama": "ola/%s" % tid, "sha": "a" * 40}, "_tarea": {"id": tid, "titulo": "T"}}
    d = {"tid": tid, "accion": accion, "estado": estado, "motivo": extra.pop("motivo", "m"), "contexto": c}
    d.update(extra)
    return d


class Aplicar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        A._configurar(self.tmp.name)
        os.makedirs(A.OLAS)
        self.addCleanup(self.tmp.cleanup)
        self.parche = mock.patch.object(A, "_cola_de", return_value="cola-prueba")
        self.parche.start()
        self.addCleanup(self.parche.stop)

    def _control(self):
        with open(os.path.join(A.OLAS, "control-cola-prueba.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_rama_viva_aprobada_va_por_el_archivo_de_control_una_sola_vez(self):
        frases = A.aplicar([decision("X1", "aprobar")])
        self.assertEqual(self._control()["X1"]["accion"], "aprobar")
        self.assertEqual(self._control()["X1"]["quien"], "aprobador")
        self.assertEqual(len(frases), 1)
        # La pasada siguiente (3 min después) no repite la orden ni el aviso.
        self.assertEqual(A.aplicar([decision("X1", "aprobar")]), [])

    def test_liberar_suelta_el_trabajador_y_deja_la_copia_sustituida(self):
        A.aplicar([decision("X2b", "liberar", sucesora="X2c")])
        self.assertEqual(self._control()["X2b"]["accion"], "rechazar")
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["X2b"]["estado"], "sustituida")
        self.assertEqual(corr["X2b"]["por"], "X2c")

    def test_reservada_se_avisa_una_vez_con_el_nombre_de_maggasukha(self):
        d = decision("M1", "reservar_alex", motivo="la decide Maggasukha: trae una migración")
        self.assertEqual(A.aplicar([d]), ["M1 espera a Maggasukha — la decide Maggasukha: trae una migración"])
        self.assertEqual(A.aplicar([d]), [])
        self.assertFalse(os.path.exists(os.path.join(A.OLAS, "control-cola-prueba.json")))

    def test_reserva_guardada_con_el_nombre_viejo_no_se_vuelve_a_avisar(self):
        A._escribir_json(A.ESTADO, {"reservadas_avisadas": {"M1": "la decide Alex: trae una migración"}})
        d = decision("M1", "reservar_alex", motivo="la decide Maggasukha: trae una migración")
        self.assertEqual(A.aplicar([d]), [])

    def test_el_motivo_de_reserva_sale_a_nombre_de_maggasukha(self):
        d = L.decidir({"tid": "M2", "estado": "esperando_aprobacion", "minutos": 20,
                       "reserva": "trae una migración"})
        self.assertEqual(d["accion"], "reservar_alex")
        self.assertEqual(d["motivo"], "la decide Maggasukha: trae una migración")

    def test_suelta_con_seguimiento_integra_y_encola_la_objecion(self):
        d = decision("L1c", "aprobar_con_seguimiento", estado="pendiente_aprobacion", objecion="falta X")
        with mock.patch.object(A, "_integrar_suelta", return_value=(True, "en verde")), \
                mock.patch.object(A, "_git", return_value=(0, "abcd1234\n")):
            frases = A.aplicar([d])
        self.assertIn("L1cobj", frases[0])
        with open(os.path.join(A.OLAS, "cola-seguimientos.json"), encoding="utf-8") as f:
            seg = json.load(f)
        self.assertEqual([t["id"] for t in seg], ["L1cobj"])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["L1c"]["estado"], "commit")

    def test_main_ocupado_se_reintenta_callado(self):
        d = decision("L2c", "aprobar", estado="pendiente_aprobacion")
        with mock.patch.object(A, "_integrar_suelta", return_value=(False, "main ocupado (otra integración)")):
            self.assertEqual(A.aplicar([d]), [])
        self.assertFalse(os.path.exists(os.path.join(A.OLAS, "progreso-correcciones.json")))

    def test_rechazo_de_rama_suelta_queda_como_correccion(self):
        A.aplicar([decision("R1c", "rechazar", estado="pendiente_aprobacion", motivo="Jev veta")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["R1c"]["estado"], "revisar")
        with open(os.path.join(A.OLAS, "cola-seguimientos.json"), encoding="utf-8") as f:
            seg = json.load(f)
        self.assertTrue(any("R1cobj" in s.get("id", "") for s in seg))

    def test_avanzar_main_usa_ff_seguro_cuando_esta_disponible(self):
        import ff_seguro
        with mock.patch.object(ff_seguro, "avanzar_ff", return_value=(0, "ok")) as m:
            rc, out = A._avanzar_main("abc123")
        self.assertEqual((rc, out), (0, "ok"))
        m.assert_called_once_with(A.RAIZ, "abc123", extra=("-q",))

    def test_merge_ff_only_solo_aparece_en_la_vuelta_atras(self):
        with open(os.path.join(os.path.dirname(__file__), "aprobador_automatico.py"), encoding="utf-8") as f:
            texto = f.read()
        # Solo debe aparecer una vez: dentro de _avanzar_main como vuelta atrás
        self.assertEqual(texto.count('["merge", "--ff-only", "-q", nuevo]'), 1)


class NuevoFlujoRechazo(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        A._configurar(self.tmp.name)
        os.makedirs(A.OLAS, exist_ok=True)
        self.addCleanup(self.tmp.cleanup)
        self.parche = mock.patch.object(A, "_cola_de", return_value="cola-prueba")
        self.parche.start()
        self.addCleanup(self.parche.stop)

    def _progreso(self):
        ruta = os.path.join(A.OLAS, "progreso-correcciones.json")
        if os.path.exists(ruta):
            with open(ruta, encoding="utf-8") as f:
                return json.load(f)
        return {}

    def test_primera_vez_a_revisar_no_rechazada_automaticamente(self):
        """Primera vez que se rechaza: pasa a 'revisar', rama conservada, se encola seguimiento Antigravity."""
        d = decision("N1", "rechazar", estado="pendiente_aprobacion")
        with mock.patch.object(A, "_orden", return_value=True):
            frases = A.aplicar([d])
        progreso = self._progreso()
        self.assertIn("N1", progreso)
        self.assertEqual(progreso["N1"]["estado"], "revisar")
        ruta_seg = os.path.join(A.OLAS, "cola-seguimientos.json")
        if os.path.exists(ruta_seg):
            with open(ruta_seg, encoding="utf-8") as f:
                seg = json.load(f)
            self.assertTrue(any("N1obj" in s.get("id", "") for s in seg))

    def test_dos_revisiones_fallidas_luego_rechazada(self):
        """Después de 2 revisiones fallidas, la tarea se rechaza con nota en lenguaje llano."""
        d1 = decision("N2", "rechazar", estado="pendiente_aprobacion")
        with mock.patch.object(A, "_orden", return_value=True):
            frases1 = A.aplicar([d1])
        progreso1 = self._progreso()
        self.assertEqual(progreso1.get("N2", {}).get("estado"), "revisar")

        estado_ruta = os.path.join(A.OLAS, "aprobador-automatico.json")
        if os.path.exists(estado_ruta):
            with open(estado_ruta, encoding="utf-8") as f:
                estado = json.load(f)
            rechazos = estado.get("rechazos", {}).get("N2", [])
            if rechazos:
                rechazos.append("segunda objeción")

        d2 = decision("N2", "rechazar", estado="pendiente_aprobacion")
        with mock.patch.object(A, "_orden", return_value=True):
            frases2 = A.aplicar([d2])
        progreso2 = self._progreso()
        self.assertEqual(progreso2.get("N2", {}).get("estado"), "rechazada")
        nota = progreso2.get("N2", {}).get("nota", "")
        self.assertTrue(
            any(palabra in nota.lower() for palabra in ["revision", "fallo", "antigravity", "director"]),
            "La nota debe explicar por qué en lenguaje llano"
        )

    def test_director_antigravity_confirma_rechazo(self):
        """Si el director Antigravity confirma el rechazo tras segunda revisión fallida, la tarea se marca como rechazada."""
        estado_ruta = os.path.join(A.OLAS, "aprobador-automatico.json")
        estado_test = {"rechazos": {"N3": ["primera objeción"]}}
        A._escribir_json(estado_ruta, estado_test)

        d = decision("N3", "rechazar", estado="pendiente_aprobacion")
        llamadas_corregir = []

        def capturar_corregir(tid, campos):
            llamadas_corregir.append((tid, campos))

        with mock.patch.object(A, "_orden", return_value=True):
            with mock.patch.object(A, "_corregir", side_effect=capturar_corregir):
                frases = A.aplicar([d])

        self.assertEqual(frases[0], "rechazo N3 — m (encolado revisión Antigravity)")

        estado_leido = A._leer_json(estado_ruta, {})
        rechazos = estado_leido.get("rechazos", {}).get("N3", [])
        self.assertEqual(len(rechazos), 1)

        estado_test2 = {"rechazos": rechazos}
        A._escribir_json(estado_ruta, estado_test2)

        llamadas_corregir2 = []

        def capturar_corregir2(tid, campos):
            llamadas_corregir2.append((tid, campos))

        with mock.patch.object(A, "_orden", return_value=True):
            with mock.patch.object(A, "_corregir", side_effect=capturar_corregir2):
                frases2 = A.aplicar([d])

        for tid, campos in llamadas_corregir2:
            if campos.get("estado") == "rechazada":
                nota = campos.get("nota", "")
                self.assertTrue(
                    "Antigravity" in nota or "2 revisiones" in nota.lower(),
                    "La nota debe mencionar Antigravity o explicar 2 revisiones fallidas"
                )
                return
        self.fail("No se encontró rechazada en las llamadas a _corregir")

    def test_nota_explica_llano_por_que_se_rechazo(self):
        """La nota de rechazo debe explicar por qué en lenguaje llano, no jargo técnico."""
        d = decision("N4", "rechazar", estado="pendiente_aprobacion", motivo="revision bloqueante sin resolver")
        llamadas_corregir = []

        def capturar_corregir(tid, campos):
            llamadas_corregir.append((tid, campos))

        with mock.patch.object(A, "_orden", return_value=True):
            with mock.patch.object(A, "_corregir", side_effect=capturar_corregir):
                frases = A.aplicar([d])

        for tid, campos in llamadas_corregir:
            nota = campos.get("nota", "")
            if nota:
                self.assertTrue(
                    len(nota) > 10 and len(nota) < 500,
                    "La nota debe tener un largo razonable (no técnico puro)"
                )
                self.assertTrue(
                    any(palabra in nota.lower() for palabra in ["por", "porque", "revisión", "bloqueante", "decidió"]),
                    "La nota debe explicar por qué en lenguaje natural"
                )
                return
        self.fail("No se encontró nota en las llamadas a _corregir")


if __name__ == "__main__":
    unittest.main()
