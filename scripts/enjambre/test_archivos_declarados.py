# -*- coding: utf-8 -*-
"""«¿Hizo la tarea que se le pidio?» — la comprobacion mas barata que tenemos.

Nace de NE1b (2026-09-20): su encargo decia «NO reescribas el modulo, CABLEALO» y
nombraba tres archivos; entrego una reescritura del modulo que ya existia y se integro
con «revision ok». La revision lee el diff que le dan; no sabe que se habia pedido.
"""
import importlib.util
import os
import unittest

_ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
_spec = importlib.util.spec_from_file_location("starseed_enjambre", _ruta)
E = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(E)
f = E.archivos_declarados_sin_tocar


class ArchivosDeclarados(unittest.TestCase):
    def test_sin_declarados_no_se_exige_nada(self):
        self.assertEqual([], f([], ["lo/que/sea.ts"]))
        self.assertEqual([], f(None, []))

    def test_todos_tocados(self):
        self.assertEqual([], f(["a/b.ts", "c/d.ts"], ["a/b.ts", "c/d.ts", "extra.ts"]))

    def test_el_caso_NE1b_ninguno_tocado(self):
        declarados = [
            "src/app/api/mando/neuronas/route.ts",
            "src/components/mando/centro-mando.tsx",
            "src/lib/mando/__tests__/neuronas-ruta.test.ts",
        ]
        tocados = ["src/lib/mando/neuronas.ts", "src/lib/mando/__tests__/neuronas.test.ts"]
        self.assertEqual(declarados, f(declarados, tocados))

    def test_uno_de_tres_basta_para_no_bloquear(self):
        # La puerta solo tumba cuando no toco NINGUNO: un agente puede resolverlo en
        # menos archivos de los previstos y eso no es motivo para rechazarlo.
        declarados = ["a.ts", "b.ts", "c.ts"]
        self.assertEqual(["b.ts", "c.ts"], f(declarados, ["a.ts"]))

    def test_rutas_con_punto_barra_y_espacios(self):
        self.assertEqual([], f([" ./a/b.ts "], ["a/b.ts"]))

    def test_no_confunde_un_prefijo_con_el_archivo(self):
        self.assertEqual(["src/lib/mando/neuronas-ruta.ts"],
                         f(["src/lib/mando/neuronas-ruta.ts"], ["src/lib/mando/neuronas.ts"]))

    def test_carpeta_declarada_sin_barra_se_cumple_con_un_archivo_dentro(self):
        # SUP1129A (29-11): la cola de MNT1128A declaraba «scripts/puente» y la tarea toco siete
        # archivos dentro; la puerta comparaba la cadena exacta y la tumbo con «no toco NINGUNO».
        # NFC1126E-d2 («src/lib/malla») y NFC1126Ms («src/app/api/spotify») caian igual una y otra vez.
        self.assertEqual([], f(["scripts/puente"], ["scripts/puente/temporales_propios.py",
                                                    "scripts/enjambre/guardia_disco.py"]))
        self.assertEqual([], f(["src/lib/malla"], ["src/lib/malla/nfc-malla.ts"]))
        self.assertEqual([], f(["src/app/api/spotify"], ["src/app/api/spotify/connect/route.ts"]))

    def test_carpeta_declarada_con_barra_final(self):
        self.assertEqual([], f(["src/lib/malla/"], ["src/lib/malla/x.ts"]))
        self.assertEqual([], f(["./src/lib/malla/"], ["src/lib/malla/sub/y.ts"]))

    def test_una_carpeta_sin_nada_tocado_dentro_sigue_faltando(self):
        # El mismo prefijo FUERA de la carpeta no la cumple: «src/lib/mallas.ts» no es «src/lib/malla/…».
        self.assertEqual(["src/lib/malla"],
                         f(["src/lib/malla"], ["src/lib/mallas.ts", "src/lib/malla-vieja/x.ts"]))


class SoloSeDeclaroLaPrueba(unittest.TestCase):
    """22-12: A717E2E26b y AF3015D14b declaraban solo `test_senal_termino_1217.py`. El fallo estaba
    en `starseed-enjambre.py`, que esa prueba lanza. Arreglarlo ahí es hacer la tarea."""

    PRUEBA = "scripts/enjambre/test_senal_termino_1217.py"
    MOTOR = "scripts/enjambre/starseed-enjambre.py"

    def _leer(self, textos):
        return lambda ruta: textos.get(ruta, "")

    def test_arreglar_el_codigo_que_la_prueba_lanza_cumple(self):
        leer = self._leer({self.PRUEBA: 'orq = Path(__file__).parent / "starseed-enjambre.py"'})
        self.assertEqual([], f([self.PRUEBA], [self.MOTOR], leer))

    def test_prueba_ts_que_importa_el_modulo_tocado(self):
        prueba = "src/lib/mando/__tests__/neuronas.test.ts"
        leer = self._leer({prueba: 'import { x } from "../neuronas";'})
        self.assertEqual([], f([prueba], ["src/lib/mando/neuronas.ts"], leer))

    def test_prueba_py_que_importa_el_modulo_tocado(self):
        prueba = "scripts/puente/test_medios.py"
        leer = self._leer({prueba: "import os\nimport medios\n"})
        self.assertEqual([], f([prueba], ["scripts/puente/medios.py"], leer))

    def test_tocar_algo_que_la_prueba_no_usa_sigue_faltando(self):
        leer = self._leer({self.PRUEBA: 'orq = "starseed-enjambre.py"'})
        for otro in ("scripts/enjambre/enjambre.py", "scripts/enjambre/medios.py", "README.md"):
            self.assertEqual([self.PRUEBA], f([self.PRUEBA], [otro], leer), otro)

    def test_con_un_declarado_que_no_es_prueba_no_hay_excepcion(self):
        # Caso NE1b: se pide código concreto. Que la prueba lo nombre no basta.
        declarados = [self.PRUEBA, "scripts/enjambre/nuevo.py"]
        leer = self._leer({self.PRUEBA: '"starseed-enjambre.py"'})
        self.assertEqual(declarados, f(declarados, [self.MOTOR], leer))

    def test_prueba_que_no_se_puede_leer_sigue_faltando(self):
        self.assertEqual([self.PRUEBA], f([self.PRUEBA], [self.MOTOR], self._leer({})))


if __name__ == "__main__":
    unittest.main()
