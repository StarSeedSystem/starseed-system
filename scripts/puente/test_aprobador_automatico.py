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

    def test_rechazo_de_rama_suelta_pasa_a_revisar(self):
        d = decision("R1c", "rechazar", estado="pendiente_aprobacion", motivo="Jev veta")
        A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R1c"]["estado"], "revisar")
        self.assertEqual(corr["R1c"]["por"], "antigravity")

    def test_rechazo_definitivo_despues_de_dos_intentos(self):
        A.aplicar([decision("R2c", "rechazar", estado="pendiente_aprobacion", motivo="objeción sin resolver")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R2c"]["estado"], "revisar")
        A.aplicar([decision("R2c", "rechazar", estado="pendiente_aprobacion", motivo="objeción sin resolver")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R2c"]["estado"], "rechazada")
        self.assertIn("dos revisiones fallidas", corr["R2c"]["nota"].lower())

    def test_rechazar_rama_viva_pasa_a_revisar_y_encola_seguimiento_para_antigravity(self):
        d = decision("NOM1125D", "rechazar", estado="esperando_aprobacion", motivo="intento 3 con la objeción sin resolver e impacto alto: no se integra; objeción: revisión bloqueante")
        frases = A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["NOM1125D"]["estado"], "revisar")
        self.assertEqual(corr["NOM1125D"]["por"], "antigravity")
        self.assertIn("director de antigravity", corr["NOM1125D"]["nota"].lower())
        with open(os.path.join(A.OLAS, "cola-seguimientos.json"), encoding="utf-8") as f:
            seg = json.load(f)
        seg_ids = [t["id"] for t in seg]
        self.assertIn("NOM1125D-revisar-ag", seg_ids)

    def test_nota_rechazar_rama_viva_es_lenguaje_llano(self):
        d = decision("NOM1125D", "rechazar", estado="esperando_aprobacion",
                     motivo="intento con la objeción sin resolver e impacto alto: no se integra; objeción: revisión bloqueante")
        A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        nota = corr["NOM1125D"]["nota"]
        self.assertNotIn("NOM1125D", nota, "La nota no debe mencionar el ID de la tarea")
        self.assertIn("Pasa a revisión", nota)
        self.assertIn("director de Antigravity", nota)
        self.assertIn("intent", nota)

    def test_nota_rechazar_rama_suelta_es_lenguaje_llano(self):
        d = decision("R1c", "rechazar", estado="pendiente_aprobacion", motivo="objeción sin resolver e impacto alto")
        A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        nota = corr["R1c"]["nota"]
        self.assertNotIn("R1c", nota, "La nota no debe mencionar el ID de la tarea")
        self.assertIn("Pasa a revisión", nota)
        self.assertIn("director de Antigravity", nota)
        self.assertIn("intent", nota)

    def test_rechazar_segunda_vez_para_rama_viva_pasa_a_rechazar_definitivo(self):
        A.aplicar([decision("X3r", "rechazar", estado="pendiente_aprobacion", motivo="intento 1 con la objeción")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["X3r"]["estado"], "revisar")
        self.assertEqual(corr["X3r"]["intentos_rechazo"], 1)
        A.aplicar([decision("X3r", "rechazar", estado="pendiente_aprobacion", motivo="intento 2 con la objeción")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["X3r"]["estado"], "rechazada")
        self.assertIn("dos revisiones fallidas", corr["X3r"]["nota"].lower())

    def test_rechazar_segunda_vez_aumenta_contador(self):
        A.aplicar([decision("NOM1126D", "rechazar", estado="pendiente_aprobacion", motivo="intento 1 con la objeción")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["NOM1126D"]["estado"], "revisar")
        self.assertEqual(corr["NOM1126D"]["intentos_rechazo"], 1)
        A.aplicar([decision("NOM1126D", "rechazar", estado="pendiente_aprobacion", motivo="intento 2 con la objeción")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["NOM1126D"]["estado"], "rechazada")
        self.assertIn("dos revisiones fallidas", corr["NOM1126D"]["nota"].lower())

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


if __name__ == "__main__":
    unittest.main()
