"""CAN1201G: los pedidos de trabajo del chat de diseño van a la dirección de MetaGenesis, no a NotebookLM ni a preferencias."""
import json
import os
import tempfile
import unittest

import canal_direccion as CD

PEDIDO_0006 = ("Se aprueba el desarrollo de investigaciones, prospectos, ideas, opciones, variantes, versiones y bocetos "
               "profesionales creativos usando toda metagenesis con los mejores modelos para cada caso multiagentico usando "
               "todas has herramientas y habilidades de metagenesis y la libreria de starseed os de diseño gráfico profesional "
               "para todos del #3 al #11,  de los pasos desde la 00 Ficha y plan hasta el 03 Plan de escenas . Después "
               "aprobaremos el desarrollo de versiones seleccionadas que perfeccionaremos a detalle profesional")
PEDIDO_0016 = ("Te pedí que lo hagas con metagenesis y lo haremos paso por paso con múltiples agentes, para que me entregues lo "
               "que te pedí debe tardar varias horas para cada paso de cada proyecto para hacerlo realmente profesional en cada "
               "folder de cada proyecto y de cada paso de cada uno")


class PedidosDeTrabajo(unittest.TestCase):
    def test_los_pedidos_reales_del_01_12_son_trabajo_y_no_reglas(self):
        for t in (PEDIDO_0006, PEDIDO_0016):
            self.assertTrue(CD.es_pedido_de_trabajo(t))
            self.assertFalse(CD.es_regla_permanente(t))  # «para cada caso» ya no es una preferencia

    def test_reglas_solo_al_principio(self):
        self.assertTrue(CD.es_regla_permanente("Recuerda que los folders deben sincronizarse"))
        self.assertTrue(CD.es_regla_permanente("A partir de ahora usa la Mac también"))
        self.assertTrue(CD.es_regla_permanente("siempre llámame Maggasukha"))
        self.assertFalse(CD.es_regla_permanente("desarrolla el guion para cada caso"))
        self.assertFalse(CD.es_pedido_de_trabajo("Recuerda que los folders deben sincronizarse con la Maggabox"))

    def test_notebooklm_y_decisiones_siguen_su_camino(self):
        self.assertFalse(CD.es_pedido_de_trabajo("hazme un audio resumen del cuaderno de producción"))
        self.assertFalse(CD.es_pedido_de_trabajo("#4 sí"))
        self.assertFalse(CD.es_pedido_de_trabajo("#4 cambios: más corto el acto II"))
        self.assertFalse(CD.es_pedido_de_trabajo("/estado"))
        self.assertFalse(CD.es_pedido_de_trabajo("hola"))
        self.assertTrue(CD.es_pedido_de_trabajo("con los agentes de MetaGenesis haz un podcast del guion del #4"))

    def test_analisis_de_casos_y_etapas(self):
        a = CD.analizar_pedido(PEDIDO_0006)
        self.assertEqual(a["casos"], list(range(3, 12)))
        self.assertEqual(a["etapas"], [0, 1, 2, 3])  # «bocetos» suelto no estira el rango numerado
        b = CD.analizar_pedido("desarrolla el guion y el storyboard del #4 y #5")
        self.assertEqual(b["casos"], [4, 5])
        self.assertEqual(b["etapas"], [1, 2])
        self.assertEqual(CD.analizar_pedido("prepara algo bonito")["etapas"], [0, 1, 2, 3])

    def test_tarjeta_unica_y_buzon(self):
        tarjeta = CD.tarjeta_entendi(PEDIDO_0006, CD.analizar_pedido(PEDIDO_0006))
        self.assertIn("del #3 al #11", tarjeta)
        self.assertIn("etapas 00 a 03", tarjeta)
        self.assertNotIn("NotebookLM informe", tarjeta)
        self.assertLess(len(tarjeta), 900)
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "buzon.jsonl")
            reg = CD.al_buzon(PEDIDO_0016, "telegram", 568779578, ruta=ruta)
            self.assertEqual(reg["estado"], "nuevo")
            self.assertEqual(len(CD.leer_buzon(ruta)), 1)
            self.assertEqual(json.loads(open(ruta).read())["pid"], 568779578)


if __name__ == "__main__":
    unittest.main()
