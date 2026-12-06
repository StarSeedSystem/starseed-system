<<<<<<< HEAD
# -*- coding: utf-8 -*-
"""Las MISMAS cadenas en el botón «Buscar más capacidad» y en el préstamo al A1 (CAPC1011Ccsc).

Con funciones y disco falsos se ejecutan `buscar_capacidad.reunir_nube` y `oracle_nodo._lanzar`
de verdad (sin red, sin git, sin A1): los dos llaman a `RN.cedibles_y_lote`, pasan su `lote`
como `mismo_lote` y el botón cuenta sueltas y cadenas igual que lo que viaja al A1."""
import json
import os
import shutil
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402
import oracle_nodo as N  # noqa: E402
import repartir_nube as RN  # noqa: E402

AHORA = 1_790_000_000

# Tanda viva de la Mac (tope 1 × 2 rondas: se queda R1 y R2). S1 no la espera nadie (suelta);
# CA←CB y DA←DB←DC son dos cadenas que solo pueden viajar enteras.
COLAS = [("cola-auto-prueba", [
    {"id": "R1"}, {"id": "R2"}, {"id": "S1"},
    {"id": "CA"}, {"id": "CB", "depende": ["CA"]},
    {"id": "DA"}, {"id": "DB", "depende": ["DA"]}, {"id": "DC", "depende_de": "DB"},
])]
TANDA_IDS = [t["id"] for _n, ts in COLAS for t in ts]
ESTADO_MAC = {"listas": ["R1", "R2", "S1", "CA", "DA"], "tope": 1}


class _Proceso:
    stdout, returncode = "", 1  # ni `ps` ni `gh`: nada de procesos reales


class CadenasEnLosDosMedios(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="cadenas-medios-")
        self.progreso = os.path.join(self.dir, "progreso.json")
        with open(self.progreso, "w", encoding="utf-8") as f:
            json.dump({}, f)
        self.vistas = []  # (medio, cedibles, lote) de cada llamada a la función común
        self.real = RN.cedibles_y_lote
        self.parches = [
            mock.patch.object(RN, "cedibles_y_lote", self._espia),
            mock.patch.object(RN, "nube_pausada", lambda *a, **k: False),
            mock.patch.object(RN, "envios_vigentes", lambda *a, **k: {}),
            mock.patch.object(RN, "colas_de_la_tanda_viva", lambda *a, **k: [("cola-auto-prueba", TANDA_IDS)]),
            mock.patch.object(RN, "leer_prestadas", lambda *a, **k: set()),
            mock.patch.object(RN, "leer_colas_nube", lambda *a, **k: []),
            mock.patch.object(RN, "en_vuelo", lambda *a, **k: set()),
            mock.patch("subprocess.run", lambda *a, **k: _Proceso()),
            mock.patch.dict(sys.modules, {
                "asignar_huecos": types.SimpleNamespace(reunir=lambda: dict(ESTADO_MAC)),
                "cambio_pedido": types.SimpleNamespace(aplicar_a_todas=lambda t, p: t)}),
        ]
        for p in self.parches:
            p.start()
        self.medio = None

    def tearDown(self):
        for p in reversed(self.parches):
            p.stop()
        shutil.rmtree(self.dir, ignore_errors=True)

    def _espia(self, *a, **k):
        cedibles, lote = self.real(*a, **k)
        self.vistas.append((self.medio, list(cedibles), set(lote)))
        return cedibles, lote

    def _boton(self):
        ran = types.SimpleNamespace(
            colas_fuente=lambda: COLAS, PROGRESO=self.progreso, RAIZ=self.dir, DESTINO_DIR=self.dir,
            OLAS=self.dir, asuntos_main=lambda raiz: set(), aplicar_a_todas=lambda t, p: t,
            ola_actual=lambda colas: None)
        clasificar = mock.Mock(return_value={"elegibles": []})
        self.medio = "botón"
        with mock.patch.object(B, "_repartidor", lambda: ran), \
                mock.patch.object(B, "dependientes_y_capacidad", lambda colas: ({}, {})), \
                mock.patch.object(B, "por_traer_de_la_nube", lambda asuntos: []), \
                mock.patch.object(RN, "clasificar", clasificar):
            salida = B.reunir_nube(AHORA, estado_mac=dict(ESTADO_MAC))
        self.assertIsNone(salida["error"])
        return salida, clasificar

    def _prestamo_a1(self, devuelve):
        rep = types.SimpleNamespace(validar_raiz=lambda raiz: None, colas_fuente=lambda: COLAS,
                                    asuntos_main=lambda raiz: set(), ola_actual=lambda colas: None)
        por_id = {t["id"]: t for _n, ts in COLAS for t in ts}
        elegir = mock.Mock(return_value=[dict(por_id[i]) for i in devuelve])
        self.medio = "A1"
        with mock.patch.object(N, "_repartir", lambda: rep), mock.patch.object(N, "PROGRESO", self.progreso), \
                mock.patch.object(RN, "elegir", elegir):
            r = N._lanzar(tope=20, simular=True)
        return r, elegir

    def test_el_boton_usa_la_funcion_comun_y_cuenta_las_cadenas(self):
        salida, clasificar = self._boton()
        self.assertEqual([v[0] for v in self.vistas], ["botón"])
        _medio, cedibles, lote = self.vistas[0]
        self.assertEqual(cedibles, ["R2", "S1", "CA", "CB", "DA", "DB", "DC"])
        self.assertEqual(lote, {"CA", "CB", "DA", "DB", "DC"})
        self.assertEqual(clasificar.call_args.kwargs["mismo_lote"], lote)
        mac = salida["mac"]
        self.assertEqual((mac["cedibles"], mac["en_cadenas"], mac["cadenas"], mac["se_queda"]), (cedibles, 5, 2, 1))
        texto = B.texto_nube(salida["clases"], {"por_que": ""}, 0, mac=mac)
        self.assertIn("se queda 1 para sus próximas rondas y cede 7: 2 suelta(s) y 2 cadenas enteras (5 tareas)",
                      texto)

    def test_el_prestamo_al_a1_usa_la_funcion_comun_y_no_parte_cadenas(self):
        # `elegir` (falso) se deja fuera DC por el tope: la cadena DA←DB←DC no viaja a medias.
        r, elegir = self._prestamo_a1(["S1", "CA", "CB", "DA", "DB"])
        self.assertEqual([v[0] for v in self.vistas], ["A1"])
        self.assertEqual(elegir.call_args.kwargs["mismo_lote"], self.vistas[0][2])
        self.assertTrue(r["ok"] and r["simulado"])
        self.assertEqual(r["ids"], ["S1", "CA", "CB"])

    def test_boton_y_a1_ven_las_mismas_cadenas(self):
        salida, _c = self._boton()
        _r, elegir = self._prestamo_a1([])
        (_b, ced_boton, lote_boton), (_a, ced_a1, lote_a1) = self.vistas
        self.assertEqual((ced_boton, lote_boton), (ced_a1, lote_a1))
        lote_que_viaja = elegir.call_args.kwargs["mismo_lote"]
        self.assertEqual(salida["mac"]["en_cadenas"], len(lote_que_viaja))
        self.assertEqual(salida["mac"]["cadenas"], B.cadenas_del_lote(lote_que_viaja, COLAS))


class CuentaDeCadenas(unittest.TestCase):
    def test_componentes_por_depende(self):
        self.assertEqual(B.cadenas_del_lote(set(), COLAS), 0)
        self.assertEqual(B.cadenas_del_lote({"CA", "CB"}, COLAS), 1)
        self.assertEqual(B.cadenas_del_lote({"CA", "CB", "DA", "DB", "DC"}, COLAS), 2)
        # sin el eslabón del medio (prestado a otro medio) quedan dos trozos, como en sin_cadenas_partidas
        self.assertEqual(B.cadenas_del_lote({"DA", "DC"}, COLAS), 2)

    def test_frase_sin_cadenas_y_mac_antiguo(self):
        self.assertEqual(B._frase_cesion({"cedibles": ["A"]}), "cede 1 que nadie espera")
        self.assertEqual(B._frase_cesion({"cedibles": ["A", "B"], "en_cadenas": 2}),
                         "cede 2 (2 en cadenas que viajan enteras)")
        self.assertEqual(B._frase_cesion({"cedibles": ["A", "B"], "en_cadenas": 2, "cadenas": 1}),
                         "cede 2: 0 suelta(s) y 1 cadena entera (2 tareas)")


if __name__ == "__main__":
    unittest.main()
=======
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests for the repair of CAPC1011Cb: use of repartir_nube.cedibles_y_lote in buscar_capacidad.py and oracle_nodo.py."""

import os
import sys
import json
from unittest.mock import patch, MagicMock

# Add the raíz to the path so we can import the modules
DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(DIRECTORIO))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)
if RAIZ not in sys.path:
    sys.path.insert(0, RAIZ)

def test_buscar_capacidad_uses_cedibles_y_lote():
    """Test that reunir_nube in buscar_capacidad.py uses cedibles_y_lote."""
    from scripts.puente.buscar_capacidad import reunir_nube

    # Mock the dependencies
    with patch('scripts.puente.buscar_capacidad._repartidor') as mock_repartidor, \
         patch('scripts.puente.buscar_capacidad._leer_json') as mock_leer_json, \
         patch('scripts.puente.buscar_capacidad.ran.asuntos_main') as mock_asuntos, \
         patch('scripts.puente.buscar_capacidad.ran.OLAS', 'fake_olas'), \
         patch('scripts.puente.buscar_capacidad.subprocess.run') as mock_subprocess, \
         patch('scripts.puente.buscar.capacidad.RN') as mock_rn:

        # Set up the mocks
        mock_ran = MagicMock()
        mock_ran.colas_fuente.return_value = [('cola1', [{'id': '1'}])]
        mock_ran.PROGRESO = 'fake_progreso'
        mock_ran.asuntos_main.return_value = 'fake_asuntos'
        mock_ran.DESTINO_DIR = 'fake_destino'
        mock_repartidor.return_value = mock_ran

        mock_leer_json.return_value = {}

        mock_subprocess.return_value.stdout = 'fake_procesos'

        mock_rn.nube_pausada.return_value = False
        mock_rn.colas_de_la_tanda_viva.return_value = []
        mock_rn.leer_prestadas.return_value = set()
        mock_rn.cedibles_y_lote.return_value = (['1', '2'], {'1', '2'})  # cedibles, lote
        mock_rn.sin_lo_de_la_mac.return_value = [('cola1', [])]
        mock_rn.clasificar.return_value = {'elegibles': []}

        # Call the function
        result = reunir_nube(ahora=0, estado_mac={'listas': [], 'tope': 3}, ceder=True)

        # Check that cedibles_y_lote was called
        mock_rn.cedibles_y_lote.assert_called_once()
        # Check that the result contains the lote in the mac dictionary
        assert 'lote' in result['mac']
        assert result['mac']['lote'] == {'1', '2'}
        # Check that the cedibles are set correctly
        assert result['mac']['cedibles'] == ['1', '2']

def test_oracle_nodo_lote_initialization():
    """Test that in oracle_nodo.py, lote is initialized in the except block."""
    from scripts.puente.oracle_nodo import lanzar

    # We will mock the dependencies to trigger the except block
    with patch('scripts.puente.oracle_nodo.RN') as mock_rn, \
         patch('scripts.puente.oracle_nodo.rep.asuntos_main') as mock_asuntos, \
         patch('scripts.puente.oracle_nodo.rep.ola_actual') as mock_ola, \
         patch('scripts.puente.oracle_nodo._leer') as mock_leer, \
         patch('scripts.puente.oracle_nodo.time.time') as mock_time, \
         patch('scripts.puente.oracle_nodo._Cerrojo') as mock_cerrojo, \
         patch('scripts.puente.oracle_nodo.subprocess.run') as mock_subprocess:

        # Set up the mocks to throw an exception in the try block
        mock_rn.nube_pausada.return_value = False
        mock_rep = MagicMock()
        mock_rep.asuntos_main.return_value = 'fake_asuntos'
        mock_rep.ola_actual.return_value = 'fake_ola'
        mock_rep.leer_prestadas.return_value = set()
        mock_rn.colas_de_la_tanda_viva.return_value = []
        mock_rn.leer_prestadas.return_value = set()
        # Make the call to asignar_huecos.reunir throw an exception
        with patch('scripts.puente.oracle_nodo.asignar_huecos.reunir') as mock_reunir:
            mock_reunir.side_effect = Exception("test exception")

            mock_leer.return_value = {}  # for progreso.json
            mock_time.return_value = 1000
            mock_cerrojo_instance = MagicMock()
            mock_cerrojo.return_value.__enter__.return_value = mock_cerrojo_instance
            mock_cerrojo_instance.__exit__.return_value = None
            mock_subprocess.return_value.stdout = 'fake_procesos'

            # Call the lanzar function
            result = lanzar(tope=2, simular=False)

            # Check that in the except block, cedibles was set to [] and lote was set to set()
            # We can't directly check the local variables, but we can check that the llamar to elegir was made with mismo_lote=set()
            # The elegir call is after the except block, so we can check the mock
            mock_rn.elegir.assert_called_once()
            args, kwargs = mock_rn.elegir.call_args
            # Check that mismo_lote was passed and is an empty set
            assert 'mismo_lote' in kwargs
            assert kwargs['mismo_lote'] == set()

def test_buscar_capacidad_texto_nube_breakdown():
    """Test that the texto_nube function in buscar_capacidad.py shows the correct breakdown."""
    from scripts.puente.buscar_capacidad import texto_nube

    # Mock the mac dictionary to have cedibles and lote
    mac = {
        "tanda": 10,
        "se_queda": 2,
        "cedibles": ['1', '2', '3', '4', '5'],  # 5 cedibles in total
        "lote": {'3', '4'}  # 2 of them are in chains
    }
    # Expected: suelta_count = 5 - 2 = 3, chain_task_count = 2

    # Call the function
    result = texto_nube(clases={}, plan={}, runs_vivos=0, mac=mac)

    # Check that the result contains the expected string
    expected_part = "la tanda de la Mac tiene 10: se queda 2 para sus próximas rondas y cede 3 sueltas y 2 tareas en cadenas que nadie espera"
    assert expected_part in result

def test_aproximacion_fixed():
    """Test that the approximation cadenas_m = cadenas_k is fixed by showing different numbers for sueltas and chain tasks when appropriate."""
    from scripts.puente.buscar_capacidad import texto_nube

    # Case 1: a chain with more than one task
    mac = {
        "tanda": 10,
        "se_queda": 2,
        "cedibles": ['1', '2', '3', '4', '5', '6'],  # 6 cedibles
        "lote": {'3', '4', '5', '6'}  # 4 tasks in chains (so two chains of two tasks each, or one chain of four tasks, etc.)
    }
    # suelta_count = 6 - 4 = 2
    # chain_task_count = 4
    result = texto_nube(clases={}, plan={}, runs_vivos=0, mac=mac)
    assert "cede 2 sueltas y 4 tareas en cadenas" in result
    # We are not showing the number of chains, so we don't check for "M cadenas"

    # Case 2: no chains
    mac = {
        "tanda": 10,
        "se_queda": 2,
        "cedibles": ['1', '2', '3'],
        "lote": set()
    }
    result = texto_nube(clases={}, plan={}, runs_vivos=0, mac=mac)
    assert "cede 3 sueltas y 0 tareas en cadenas" in result

    # Case 3: all tasks are in chains
    mac = {
        "tanda": 10,
        "se_queda": 2,
        "cedibles": ['1', '2', '3'],
        "lote": {'1', '2', '3'}
    }
    result = texto_nube(clases={}, plan={}, runs_vivos=0, mac=mac)
    assert "cede 0 sueltas y 3 tareas en cadenas" in result

if __name__ == '__main__':
    test_buscar_capacidad_uses_cedibles_y_lote()
    test_oracle_nodo_lote_initialization()
    test_buscar_capacidad_texto_nube_breakdown()
    test_aproximacion_fixed()
    print("All tests passed!")
>>>>>>> b994ac526 (salvavidas · CAPC1011Cb: trabajo del agente antes de las puertas (tsc / vitest))
