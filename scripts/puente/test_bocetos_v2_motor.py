"""Tests de lógica para bocetos_v2_motor.py (sin render, sin Blender)."""
import sys
import os
import unittest.mock as mock
import math

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

class MockVector:
    def __init__(self, *args):
        if len(args) == 1 and hasattr(args[0], '__iter__'):
            coords = tuple(args[0])
        else:
            coords = args
        self.x = float(coords[0]) if len(coords) > 0 else 0.0
        self.y = float(coords[1]) if len(coords) > 1 else 0.0
        self.z = float(coords[2]) if len(coords) > 2 else 0.0
    def __sub__(self, other):
        return MockVector(self.x - other.x, self.y - other.y, self.z - other.z)
    def __add__(self, other):
        return MockVector(self.x + other.x, self.y + other.y, self.z + other.z)
    def __mul__(self, scalar):
        return MockVector(self.x * scalar, self.y * scalar, self.z * scalar)
    def __rmul__(self, scalar):
        return self.__mul__(scalar)
    @property
    def length(self):
        return math.sqrt(self.x**2 + self.y**2 + self.z**2)
    def normalized(self):
        l = self.length
        return MockVector(self.x/l, self.y/l, self.z/l) if l > 0 else MockVector(0,0,1)
    def to_track_quat(self, track, up):
        class MockQuat:
            def to_matrix(self):
                return [[1,0,0],[0,1,0],[0,0,1]]
        return MockQuat()
    def __matmul__(self, other):
        if isinstance(other, MockVector):
            return MockVector(self.x*other.x, self.y*other.y, self.z*other.z)
        return self
    def __iter__(self):
        return iter((self.x, self.y, self.z))

mock_bpy = mock.MagicMock()
mock_bpy.data.materials.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.objects.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.worlds.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.lights.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.cameras.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.meshes.new = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.images.load = mock.MagicMock(return_value=mock.MagicMock())
mock_bpy.data.libraries.load = mock.MagicMock(return_value=(mock.MagicMock(), mock.MagicMock()))
mock_bpy.context = mock.MagicMock()
mock_bpy.context.scene = mock.MagicMock()
mock_bpy.context.scene.collection = mock.MagicMock()
mock_bpy.context.scene.collection.objects = mock.MagicMock()
mock_bpy.context.scene.world = mock.MagicMock()
mock_bpy.context.view_layer = mock.MagicMock()
mock_bpy.context.active_object = mock.MagicMock()
mock_bpy.ops = mock.MagicMock()
mock_bpy.ops.mesh = mock.MagicMock()
mock_bpy.ops.object = mock.MagicMock()
mock_bpy.ops.wm = mock.MagicMock()
mock_bpy.types = mock.MagicMock()
mock_bpy.types.RenderSettings = mock.MagicMock()
mock_bpy.types.RenderSettings.bl_rna = mock.MagicMock()
mock_bpy.types.RenderSettings.bl_rna.properties = {"engine": mock.MagicMock()}
mock_bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items = []
mock_bpy.app = mock.MagicMock()
mock_bpy.app.version_string = "5.2.3"
mock_mathutils = mock.MagicMock()
mock_mathutils.Vector = MockVector
mock_mathutils.Euler = mock.MagicMock()
mock_mathutils.Matrix = mock.MagicMock()

sys.modules['bpy'] = mock_bpy
sys.modules['bmesh'] = mock.MagicMock()
sys.modules['mathutils'] = mock_mathutils

import bocetos_v2_motor as M


class TestKelvinMapping:
    """Kelvin por fase: Semilla 2700–3000K, Fruto hora dorada ~3600K, Mente noche ~5600K."""

    def test_kelvin_dict_contiene_valores_esperados(self):
        assert 2700 in M.KELVIN
        assert 2800 in M.KELVIN
        assert 3000 in M.KELVIN
        assert 3600 in M.KELVIN
        assert 5600 in M.KELVIN

    def test_kelvin_rgb_devuelve_tupla_rgb(self):
        r, g, b = M.kelvin_rgb(2800)
        assert isinstance(r, float) and isinstance(g, float) and isinstance(b, float)
        assert 0.0 <= r <= 1.0 and 0.0 <= g <= 1.0 and 0.0 <= b <= 1.0

    def test_kelvin_rgb_semilla_calida(self):
        r, g, b = M.kelvin_rgb(2800)
        assert r > g > b

    def test_kelvin_rgb_fruto_hora_dorada(self):
        r, g, b = M.kelvin_rgb(3600)
        assert r >= g >= b

    def test_kelvin_rgb_mente_dia(self):
        r, g, b = M.kelvin_rgb(5600)
        assert r >= 0.9 and g >= 0.9 and b >= 0.9


class TestUtilidadesPuras:
    """Funciones puras sin dependencias de Blender."""

    def test_lin_convierte_srgb_a_lineal(self):
        assert M.lin(0.0) == 0.0
        assert M.lin(1.0) == 1.0
        assert M.lin(0.5) > 0.5 ** 2.4

    def test_hex_rgba_parsea_color_valido(self):
        r, g, b, a = M.hex_rgba("#FFBF00", 1.0)
        assert r > 0.9
        assert g > 0.4
        assert b < 0.1
        assert a == 1.0

    def test_hex_rgba_fallback_gris(self):
        r, g, b, a = M.hex_rgba("#INVALID", 0.5)
        assert abs(r - g) < 0.01 and abs(g - b) < 0.01
        assert a == 0.5

    def test_v3_vector_valido(self):
        v = M.v3((1.0, 2.0, 3.0), (0, 0, 0))
        assert v.x == 1.0 and v.y == 2.0 and v.z == 3.0

    def test_v3_fallback(self):
        v = M.v3("invalid", (5.0, 6.0, 7.0))
        assert v.x == 5.0 and v.y == 6.0 and v.z == 7.0


class TestDispatchEscenas:
    """DISPATCH_ESCENAS contiene los 10 paneles requeridos."""

    def test_dispatch_tiene_10_escenas(self):
        assert len(M.DISPATCH_ESCENAS) == 10

    def test_dispatch_incluye_paneles_debles(self):
        debiles = {"P02", "P03", "P05", "P06", "P07", "P09", "P10"}
        for p in debiles:
            assert p in M.DISPATCH_ESCENAS, f"Falta panel débil {p}"

    def test_dispatch_funciones_existen(self):
        for nombre, fn in M.DISPATCH_ESCENAS.items():
            assert callable(fn), f"{nombre} no es callable"
            assert fn.__name__.startswith("escena_"), f"{nombre} nombre de función inesperado"


class TestEspecificacionesEscenasDebiles:
    """Verifica que las specs de los paneles débiles tienen los campos correctos."""

    def test_p02_tiene_mapa_tactil_y_filamentos(self):
        from taller_multiformato_paz import PLANOS_V2
        p02 = next(p for p in PLANOS_V2 if p["escena"] == "P02")
        assert p02["kelvin"] >= 2700 and p02["kelvin"] <= 3000
        assert "mapa táctil" in p02["resumen"].lower() or "filamentos" in p02["resumen"].lower()

    def test_p03_tiene_nucleo_cristal_y_cifra(self):
        from taller_multiformato_paz import PLANOS_V2
        p03 = next(p for p in PLANOS_V2 if p["escena"] == "P03")
        assert "balanza" in p03["titulo"].lower() or "péndulo" in p03["titulo"].lower()
        assert "cifra" in p03["resumen"].lower() or "verificada" in p03["resumen"].lower()

    def test_p05_fruto_hora_dorada(self):
        from taller_multiformato_paz import PLANOS_V2
        p05 = next(p for p in PLANOS_V2 if p["escena"] == "P05")
        assert p05["fase"] == "fruto"
        assert p05["kelvin"] >= 3400 and p05["kelvin"] <= 3800
        assert "hora dorada" in p05["resumen"].lower() or "golden hour" in p05["hdri"].lower() or "dawn" in p05["hdri"].lower()

    def test_p06_biblioteca_interior_o_portico(self):
        from taller_multiformato_paz import PLANOS_V2
        p06 = next(p for p in PLANOS_V2 if p["escena"] == "P06")
        assert p06["fase"] == "fruto"
        resumen = p06["resumen"].lower()
        assert any(p in resumen for p in ["biblioteca", "estantería", "comunitaria", "abierta"])

    def test_p07_portales_con_interfaz_real(self):
        from taller_multiformato_paz import PLANOS_V2
        p07 = next(p for p in PLANOS_V2 if p["escena"] == "P07")
        assert p07["fase"] == "mente"
        assert "portales" in p07["resumen"].lower()
        assert "cristal" in p07["resumen"].lower()

    def test_p09_nucleo_cristal_concilio(self):
        from taller_multiformato_paz import PLANOS_V2
        p09 = next(p for p in PLANOS_V2 if p["escena"] == "P09")
        assert p09["fase"] == "mente"
        assert "concilio" in p09["titulo"].lower()
        assert "núcleo" in p09["resumen"].lower() or "cristal" in p09["resumen"].lower()

    def test_p10_fruto_amanecer(self):
        from taller_multiformato_paz import PLANOS_V2
        p10 = next(p for p in PLANOS_V2 if p["escena"] == "P10")
        assert p10["fase"] == "fruto"
        assert p10["kelvin"] >= 3400 and p10["kelvin"] <= 3800
        assert "amanecer" in p10["resumen"].lower() or "dawn" in p10["hdri"].lower() or "horizonte" in p10["titulo"].lower()


class TestNoNombresEnPantalla:
    """Regla: siluetas sin rostro, NUNCA nombres en pantalla."""

    def test_nombres_prohibidos_en_taller_multiformato(self):
        from taller_multiformato_paz import TOKENS, _seguro_texto_visual
        texto = "Alex está aquí y Maggasukha también"
        resultado = _seguro_texto_visual(texto)
        assert "Alex" not in resultado
        assert "Maggasukha" not in resultado
        assert "[audio Acto V]" in resultado


if __name__ == "__main__":
    import unittest
    unittest.main()
