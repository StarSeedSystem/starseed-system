# -*- coding: utf-8 -*-
"""VGR-121222-42b384 · «ningún modelo tocó archivos» 7 veces en 2 h.

REAPLICAR-20261202-031603-d2 y REAPLICAR-20261206-001153-d2-d1b piden, en su prompt,
`python3 scripts/puente/reaplicar_cuarentena.py /Users/alex/.starseed/cuarentena/<ts>`.
Esa ruta absoluta vive en la Mac de Maggasukha: fuera de este repo no existe.
`contexto_tarea` lo dice: cualquier ruta fuera de la raíz se rechaza y el intento
muere sin tocar nada. Como la tarea se anunciaba como «sin_cambios» (culpa de la
tarea), el revisor la reenrutaba y volvía a lanzar el MISMO prompt imposible, en
bucle (22:06, 22:07, 22:08…). Antes de quemar intentos, el orquestador debe
apartarla con la causa del medio: bloqueada, no sin_cambios.
"""
import os
import sys
import unittest
from unittest import mock

from test_progreso_irreversible import enjambre

PROMPT_REAPLICAR = (
    "Los siguientes archivos estaban en main con cambios sin commit >15 min y "
    "fueron apartados a cuarentena en /Users/alex/.starseed/cuarentena/20261202-031549. "
    "Antes de tocar nada, usa el reaplicador seguro: "
    "python3 scripts/puente/reaplicar_cuarentena.py "
    "/Users/alex/.starseed/cuarentena/20261202-031549. Tu tarea: reaplicar estos cambios."
)


class RutaAbsolutaAjenaTest(unittest.TestCase):
    def test_detecta_la_ruta_ajena_en_el_prompt(self):
        ajenas = enjambre.rutas_absolutas_ajenas(
            {"prompt": PROMPT_REAPLICAR}, "/repo/wt/T1")
        self.assertEqual(
            ajenas,
            ["/Users/alex/.starseed/cuarentena/20261202-031549"],
        )

    def test_la_ruta_del_propio_worktree_es_legitima(self):
        self.assertEqual(
            enjambre.rutas_absolutas_ajenas(
                {"prompt": "toca /repo/wt/T1/src/a.ts"}, "/repo/wt/T1"),
            [],
        )

    def test_sin_rutas_absolutas_no_hay_motivo(self):
        self.assertEqual(
            enjambre.rutas_absolutas_ajenas(
                {"prompt": "toca src/a.ts y lee metagenesis.md"}, "/repo/wt/T1"),
            [],
        )

    def test_la_ruta_de_claves_no_es_una_orden(self):
        """`~/.starseed/env` es la ruta legítima de las claves (casi todo prompt la cita):
        no debe apartar una tarea perfectamente ejecutable."""
        self.assertEqual(
            enjambre.rutas_absolutas_ajenas(
                {"prompt": "la clave vive en ~/.starseed/env; toca src/a.ts"},
                "/repo/wt/T1"),
            [],
        )


class ApartarPorRutaAjenaTest(unittest.TestCase):
    def test_ejecutar_aparta_sin_gastar_intentos_de_escritura(self):
        """REAPLICAR-…-d2: con la cuarentena fuera de esta máquina, ejecutar()
        debe apartarla como bloqueada (medio: ruta ajena) SIN llamar a escribir(),
        en vez de dejar que 5 modelos mueran en «sin_cambios»."""
        t = {
            "id": "REAPLICAR-20261202-031603-d2",
            "titulo": "Reaplicar cambios de main en cuarentena (2 archivos)",
            "archivos": ["scripts/puente/sincronizador_direccion.py"],
            "prompt": PROMPT_REAPLICAR,
        }
        with mock.patch.multiple(
            enjambre,
            escribir=mock.DEFAULT,
            evento=mock.DEFAULT,
            set_estado=mock.DEFAULT,
            worktree=mock.DEFAULT,
            latir=mock.DEFAULT,
            limpiar_worktree=mock.DEFAULT,
        ) as d:
            d["worktree"].return_value = "/wt/T1"
            # La rama ya está también en la nota: el apartamiento lo decide _motivo_ruta_ajena.
            enjambre.ejecutar(t)
        d["escribir"].assert_not_called()
        nota = d["set_estado"].call_args.kwargs.get("nota") or ""
        self.assertEqual(d["set_estado"].call_args.kwargs.get("estado"), "bloqueada")
        self.assertIn("fuera de este medio", nota)
        self.assertIn("/Users/alex/.starseed/cuarentena/", nota)


if __name__ == "__main__":
    unittest.main()
