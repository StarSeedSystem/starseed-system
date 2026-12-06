#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de puertas_publicacion: orden según estado de medios, verde previo, rojo frena, sin veredicto no publica."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import puertas_publicacion as PP


SHA = "a" * 40
SHA_B = "b" * 40
AHORA = 1_800_000_000.0


def _medios_base(
    github_disp=True,
    github_razon="",
    a1_disp=True,
    a1_razon="",
    mac_disp=True,
    mac_razon="",
    veredicto_previo=None,
):
    return [
        PP.EstadoMedio("github", github_disp, github_razon, veredicto_previo.get("github") if veredicto_previo else None),
        PP.EstadoMedio("a1", a1_disp, a1_razon, veredicto_previo.get("a1") if veredicto_previo else None),
        PP.EstadoMedio("mac", mac_disp, mac_razon, veredicto_previo.get("mac") if veredicto_previo else None),
    ]


def _cambios_ts():
    return PP.Cambios(
        archivos=("src/lib/utils.ts", "src/components/x.tsx"),
        tiene_typescript=True,
        tiene_python=False,
        tiene_rust_nativo=False,
        patch_id="patch123",
    )


def _cambios_py():
    return PP.Cambios(
        archivos=("scripts/puente/modulo.py",),
        tiene_typescript=False,
        tiene_python=True,
        tiene_rust_nativo=False,
        patch_id="patch456",
    )


def _cambios_rust():
    return PP.Cambios(
        archivos=("native/src-tauri/src/lib.rs",),
        tiene_typescript=False,
        tiene_python=False,
        tiene_rust_nativo=True,
        patch_id="patch789",
    )


def _cambios_varios():
    return PP.Cambios(
        archivos=("src/lib/a.ts", "scripts/puente/b.py"),
        tiene_typescript=True,
        tiene_python=True,
        tiene_rust_nativo=False,
        patch_id="patch999",
    )


class SeleccionarPuertas(unittest.TestCase):
    """Pruebas de la función principal `seleccionar_puertas`."""

    def test_orden_base_por_typescript_github_primero(self):
        """Con cambios TS, el orden base es github > a1 > mac."""
        cambios = _cambios_ts()
        medios = _medios_base()
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("github", "a1", "mac"))
        self.assertIn("orden por cambios", orden.razon_orden)

    def test_orden_base_por_python_a1_primero(self):
        """Con solo cambios Python, el orden base es a1 > github > mac."""
        cambios = _cambios_py()
        medios = _medios_base()
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("a1", "github", "mac"))

    def test_orden_base_por_rust_github_primero(self):
        """Con cambios Rust nativo, el orden base es github > a1 > mac."""
        cambios = _cambios_rust()
        medios = _medios_base()
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("github", "a1", "mac"))

    def test_medio_no_disponible_se_salta_no_es_rojo(self):
        """(b) Un medio que no contesta NO es rojo: se pasa al siguiente."""
        cambios = _cambios_ts()
        # GitHub no disponible
        medios = _medios_base(github_disp=False, github_razon="GitHub no contesta")
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("a1", "mac"))
        self.assertIn("GitHub no contesta", orden.razon_orden)

    def test_todos_no_disponibles_sin_veredicto_no_publica(self):
        """(c) Sin ningún veredicto no se publica y se dice qué puertas se probaron."""
        cambios = _cambios_ts()
        medios = _medios_base(github_disp=False, a1_disp=False, mac_disp=False)
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ())
        self.assertIn("sin veredicto", orden.razon_orden)
        self.assertIn("github", orden.razon_orden)
        self.assertIn("a1", orden.razon_orden)
        self.assertIn("mac", orden.razon_orden)

    def test_verde_previo_en_github_se_reutiliza(self):
        """(e) Si hay verde previo en GitHub para ese sha, se reutiliza y solo se intenta esa puerta."""
        veredicto_previo = {"github": {"sha": SHA, "verde": True, "t": AHORA}}
        cambios = _cambios_ts()
        medios = _medios_base(veredicto_previo=veredicto_previo)
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("github",))
        self.assertIsNotNone(orden.veredicto_reutilizado)
        if orden.veredicto_reutilizado is not None:
            self.assertEqual(orden.veredicto_reutilizado["medio"], "github")
        self.assertIn("verde previo en github", orden.razon_orden)

    def test_verde_previo_en_a1_se_reutiliza_antes_que_mac(self):
        """El verde previo se busca en orden github > a1 > mac."""
        veredicto_previo = {"a1": {"sha": SHA, "verde": True, "t": AHORA}}
        cambios = _cambios_ts()
        medios = _medios_base(veredicto_previo=veredicto_previo)
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("a1",))
        if orden.veredicto_reutilizado is not None:
            self.assertEqual(orden.veredicto_reutilizado["medio"], "a1")

    def test_verde_previo_distinto_sha_no_se_reutiliza(self):
        """Un verde previo para OTRO sha no cuenta."""
        veredicto_previo = {"github": {"sha": SHA_B, "verde": True, "t": AHORA}}
        cambios = _cambios_ts()
        medios = _medios_base(veredicto_previo=veredicto_previo)
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        # No se reutiliza, se usa el orden normal
        self.assertEqual(orden.orden, ("github", "a1", "mac"))
        self.assertIsNone(orden.veredicto_reutilizado)

    def test_verde_previo_con_verde_false_no_se_reutiliza(self):
        """Un veredicto previo con verde=False no se reutiliza."""
        veredicto_previo = {"github": {"sha": SHA, "verde": False, "t": AHORA}}
        cambios = _cambios_ts()
        medios = _medios_base(veredicto_previo=veredicto_previo)
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("github", "a1", "mac"))
        self.assertIsNone(orden.veredicto_reutilizado)


class VeredictoDesdeResultado(unittest.TestCase):
    """Pruebas de `veredicto_desde_resultado`."""

    def test_verde_devuelve_ok_true(self):
        v = PP.veredicto_desde_resultado("github", True, "tsc y vitest en verde", SHA, AHORA)
        self.assertEqual(v["medio"], "github")
        self.assertEqual(v["sha"], SHA)
        self.assertTrue(v["ok"])
        self.assertEqual(v["t"], AHORA)

    def test_rojo_devuelve_ok_false(self):
        v = PP.veredicto_desde_resultado("a1", False, "tsc falló", SHA, AHORA)
        self.assertFalse(v["ok"])

    def test_none_devuelve_ok_none(self):
        """None (timeout/sin respuesta) → ok=None, no es un rojo que frena (lo decide evaluar_resultados)."""
        v = PP.veredicto_desde_resultado("mac", None, "timeout", SHA, AHORA)
        self.assertIsNone(v["ok"])


class EvaluarResultados(unittest.TestCase):
    """Pruebas de `evaluar_resultados` aplicando reglas (a)-(d)."""

    def test_primer_verde_vale_y_frena(self):
        """(a) El primer veredicto claro verde frena y se publica."""
        resultados = [
            PP.veredicto_desde_resultado("github", True, "verde", SHA, AHORA),
            PP.veredicto_desde_resultado("a1", True, "también verde", SHA, AHORA),
        ]
        veredicto, explicacion = PP.evaluar_resultados(resultados)
        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertTrue(veredicto["ok"])
        self.assertEqual(veredicto["medio"], "github")
        self.assertIn("verde en github", explicacion)

    def test_primer_rojo_frena_siempre(self):
        """(d) Un rojo siempre frena, venga de donde venga."""
        resultados = [
            PP.veredicto_desde_resultado("github", False, "tsc falló", SHA, AHORA),
            PP.veredicto_desde_resultado("a1", True, "verde", SHA, AHORA),
        ]
        veredicto, explicacion = PP.evaluar_resultados(resultados)
        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertFalse(veredicto["ok"])
        self.assertEqual(veredicto["medio"], "github")
        self.assertIn("rojo en github", explicacion)
        self.assertIn("frena la publicación", explicacion)

    def test_medio_que_no_contesta_no_es_rojo_se_pasa_al_siguiente(self):
        """(b) None (timeout/sin respuesta) no cuenta como rojo; se evalúa el siguiente."""
        resultados = [
            PP.veredicto_desde_resultado("github", None, "timeout", SHA, AHORA),
            PP.veredicto_desde_resultado("a1", True, "verde", SHA, AHORA),
        ]
        veredicto, explicacion = PP.evaluar_resultados(resultados)
        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertTrue(veredicto["ok"])
        self.assertEqual(veredicto["medio"], "a1")

    def test_sin_veredicto_claro_no_publica_y_dice_que_se_probo(self):
        """(c) Sin ningún veredicto (todos None) → no publica, informa qué se probó."""
        resultados = [
            PP.veredicto_desde_resultado("github", None, "timeout", SHA, AHORA),
            PP.veredicto_desde_resultado("a1", None, "sin respuesta", SHA, AHORA),
        ]
        veredicto, explicacion = PP.evaluar_resultados(resultados)
        self.assertIsNone(veredicto)
        self.assertIn("sin veredicto claro", explicacion)
        self.assertIn("github", explicacion)
        self.assertIn("a1", explicacion)

    def test_lista_vacia_sin_veredicto(self):
        veredicto, explicacion = PP.evaluar_resultados([])
        self.assertIsNone(veredicto)
        self.assertIn("sin veredicto claro", explicacion)


class ConstruirEstadoMedios(unittest.TestCase):
    """Pruebas de `construir_estado_medios`."""

    def test_todos_disponibles(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=4000,
            github_tiene_cupo=True, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=True,
        )
        self.assertTrue(all(m.disponible for m in medios))

    def test_mac_cargada_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=True, mac_memoria_mb=4000,
            github_tiene_cupo=True, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=True,
        )
        mac = next(m for m in medios if m.nombre == "mac")
        self.assertFalse(mac.disponible)
        self.assertIn("cargada", mac.razon_no_disponible)

    def test_mac_poca_memoria_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=1000,
            github_tiene_cupo=True, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=True,
        )
        mac = next(m for m in medios if m.nombre == "mac")
        self.assertFalse(mac.disponible)
        self.assertIn("memoria", mac.razon_no_disponible)

    def test_github_sin_cupo_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=4000,
            github_tiene_cupo=False, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=True,
        )
        gh = next(m for m in medios if m.nombre == "github")
        self.assertFalse(gh.disponible)
        self.assertIn("cupo", gh.razon_no_disponible)

    def test_github_no_contesta_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=4000,
            github_tiene_cupo=True, github_contesta=False,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=True,
        )
        gh = next(m for m in medios if m.nombre == "github")
        self.assertFalse(gh.disponible)
        self.assertIn("contesta", gh.razon_no_disponible)

    def test_a1_sin_memoria_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=4000,
            github_tiene_cupo=True, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=False, a1_tiene_main_mac=True,
        )
        a1 = next(m for m in medios if m.nombre == "a1")
        self.assertFalse(a1.disponible)
        self.assertIn("memoria", a1.razon_no_disponible)

    def test_a1_sin_main_mac_no_disponible(self):
        medios = PP.construir_estado_medios(
            mac_cargada=False, mac_memoria_mb=4000,
            github_tiene_cupo=True, github_contesta=True,
            a1_responde=True, a1_tiene_memoria=True, a1_tiene_main_mac=False,
        )
        a1 = next(m for m in medios if m.nombre == "a1")
        self.assertFalse(a1.disponible)
        self.assertIn("main de la Mac", a1.razon_no_disponible)


class ExtraerCambios(unittest.TestCase):
    """Pruebas de `extraer_cambios`."""

    def test_detecta_typescript(self):
        c = PP.extraer_cambios(["src/lib/a.ts", "src/components/b.tsx"], "pid")
        self.assertTrue(c.tiene_typescript)
        self.assertFalse(c.tiene_python)
        self.assertFalse(c.tiene_rust_nativo)

    def test_detecta_python(self):
        c = PP.extraer_cambios(["scripts/puente/x.py"], "pid")
        self.assertFalse(c.tiene_typescript)
        self.assertTrue(c.tiene_python)
        self.assertFalse(c.tiene_rust_nativo)

    def test_detecta_rust_nativo(self):
        c = PP.extraer_cambios(["native/src-tauri/src/lib.rs"], "pid")
        self.assertFalse(c.tiene_typescript)
        self.assertFalse(c.tiene_python)
        self.assertTrue(c.tiene_rust_nativo)

    def test_varios_tipos(self):
        c = PP.extraer_cambios(["src/lib/a.ts", "scripts/puente/b.py", "native/src-tauri/src/lib.rs"], "pid")
        self.assertTrue(c.tiene_typescript)
        self.assertTrue(c.tiene_python)
        self.assertTrue(c.tiene_rust_nativo)


class PruebasMacPorAlcance(unittest.TestCase):
    """Pruebas de `_pruebas_mac_por_alcance` (a través de seleccionar_puertas)."""

    def test_sin_listar_leer_devuelve_vacio(self):
        cambios = _cambios_ts()
        medios = _medios_base()
        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        # Sin listar/leer, no hay pruebas por alcance
        self.assertEqual(orden.pruebas_mac_por_alcance, ())

    def test_con_listar_leer_devuelve_extras_ts(self):
        # Mock de listar y leer que devuelven una prueba hermana
        # Nota: pruebas_a_sumar excluye las que ya están en BASE (src/lib/__tests__),
        # porque esas se corren por defecto. La prueba hermana al lado del source SÍ se suma.
        def listar():
            return ["src/lib/utils.test.ts", "src/lib/otro.test.ts"]

        def leer(ruta):
            if "utils.test.ts" in ruta:
                return 'import { algo } from "@/lib/utils"'
            return ""

        cambios = _cambios_ts()
        medios = _medios_base()
        orden = PP.seleccionar_puertas(cambios, medios, SHA, listar_pruebas=listar, leer_prueba=leer)
        # Debe incluir la prueba hermana de utils.ts (al lado del source, no en __tests__)
        self.assertIn("src/lib/utils.test.ts", orden.pruebas_mac_por_alcance)


class IntegracionAutopublicar(unittest.TestCase):
    """Pruebas de integración simulando el flujo en autopublicar."""

    def test_flujo_completo_github_verde(self):
        """GitHub disponible, da verde → se publica."""
        cambios = _cambios_ts()
        medios = _medios_base()

        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden[0], "github")

        # Simular resultado de GitHub: verde
        resultado = PP.veredicto_desde_resultado("github", True, "tsc, vitest, next build en verde", SHA, AHORA)
        veredicto, explicacion = PP.evaluar_resultados([resultado])

        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertTrue(veredicto["ok"])

    def test_flujo_github_timeout_a1_verde(self):
        """GitHub timeout (no contesta) → pasa a A1 → verde → se publica."""
        cambios = _cambios_ts()
        medios = _medios_base(github_disp=False, github_razon="GitHub no contesta")

        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("a1", "mac"))

        # GitHub no da veredicto (None), A1 da verde
        resultados = [
            PP.veredicto_desde_resultado("github", None, "timeout", SHA, AHORA),
            PP.veredicto_desde_resultado("a1", True, "tsc y pruebas en verde", SHA, AHORA),
        ]
        veredicto, explicacion = PP.evaluar_resultados(resultados)
        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertTrue(veredicto["ok"])
        self.assertEqual(veredicto["medio"], "a1")

    def test_flujo_github_rojo_frena_inmediatamente(self):
        """GitHub rojo → frena, no prueba A1 ni Mac."""
        cambios = _cambios_ts()
        medios = _medios_base()

        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        # GitHub es el primero en el orden
        resultado = PP.veredicto_desde_resultado("github", False, "tsc falló", SHA, AHORA)
        veredicto, explicacion = PP.evaluar_resultados([resultado])

        self.assertIsNotNone(veredicto)
        assert veredicto is not None
        self.assertFalse(veredicto["ok"])
        self.assertIn("frena la publicación", explicacion)

    def test_flujo_sin_nadie_disponible_no_publica(self):
        """Nadie disponible → no publica, estado lo dice."""
        cambios = _cambios_ts()
        medios = _medios_base(github_disp=False, a1_disp=False, mac_disp=False)

        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ())
        self.assertIn("sin veredicto", orden.razon_orden)

    def test_verde_previo_evita_correr_pruebas(self):
        """Si hay verde previo en GitHub para ese sha, el orden es solo github y se reutiliza."""
        veredicto_previo = {"github": {"sha": SHA, "verde": True, "t": AHORA - 3600}}
        cambios = _cambios_ts()
        medios = _medios_base(veredicto_previo=veredicto_previo)

        orden = PP.seleccionar_puertas(cambios, medios, SHA)
        self.assertEqual(orden.orden, ("github",))
        self.assertIsNotNone(orden.veredicto_reutilizado)
        # autopublicar debería leer el veredicto_reutilizado y saltar las pruebas


if __name__ == "__main__":
    unittest.main()
