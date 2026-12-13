"""Pruebas puras de la sonda Cloudroom; nunca ejecuta room-cli."""
import os, shutil, sys, tempfile, unittest
from unittest.mock import patch
sys.path.insert(0, os.path.dirname(__file__))
from medio_cloudroom import cli_path, interpretar, sondear

class SondaCloudroom(unittest.TestCase):
    def test_sesion_con_cupo_y_hilos(self):
        r = interpretar({"running": True}, {"authenticated": True}, {"count": 2})
        self.assertEqual(r["estado"], "usable")
        self.assertIn("100 agentes", r["capacidad"])
        self.assertIn("2 hilo", r["detalle"])

    def test_sin_sesion_no_es_usable(self):
        r = interpretar({}, {"authenticated": False})
        self.assertEqual(r["estado"], "requiere_alex")
        self.assertIn("sin iniciar sesión", r["detalle"])

    def test_app_ausente_es_honesto(self):
        r = interpretar(None, None, errores=("app sin instalar",))
        self.assertEqual(r["estado"], "no_disponible")
        self.assertEqual(r["detalle"], "app sin instalar")

    def test_respuesta_invalida_no_se_infiere_como_conectada(self):
        r = interpretar({}, "no-json")
        self.assertEqual(r["estado"], "no_disponible")
        self.assertEqual(r["detalle"], "respuesta inválida de room-cli cloud status")

    def test_variable_de_entorno_manda(self):
        with patch("os.path.isfile", return_value=True):
            self.assertEqual(cli_path({"CLOUDROOM_CLI": "/opt/room-cli"}, which=lambda _: "/fallback"), "/opt/room-cli")

    def test_busca_en_local_bin_y_respeta_la_ausencia(self):
        with tempfile.TemporaryDirectory() as casa:
            bin_dir = os.path.join(casa, ".local", "bin")
            os.makedirs(bin_dir)
            ruta = os.path.join(bin_dir, "room-cli")
            with open(ruta, "w") as f:
                f.write("")
            def expanduser_mock(path):
                if path == "~/.local/bin/room-cli":
                    return ruta
                return os.path.expanduser(path)
            with patch("os.path.expanduser", side_effect=expanduser_mock):
                with patch("os.path.isfile", lambda p: p == ruta):
                    self.assertEqual(cli_path({}, which=lambda _: None), ruta)
        # Sin archivo en ~/.local/bin -> cadena vacía
        with patch("os.path.expanduser", return_value="/nonexistent/.local/bin/room-cli"):
            with patch("os.path.isfile", return_value=False):
                self.assertEqual(cli_path({}, which=lambda _: None), "")

    def test_sin_room_cli_no_ejecuta_nada(self):
        d = sondear(env={}, run=lambda *a, **k: (_ for _ in ()).throw(FileNotFoundError()))
        self.assertEqual(d["estado"], "no_disponible")
        self.assertIn("app sin instalar", d["detalle"])

    def test_sondea_los_tres_comandos_con_json(self):
        ordenes = []
        def falso(orden, timeout=15, capture_output=True, text=True):
            ordenes.append((orden, timeout))
            if orden[1:] == ["status", "--json"]:
                return type("P", (), {"returncode": 0, "stdout": '{"port":5123}', "stderr": ""})()
            if orden[1:] == ["cloud", "status", "--json"]:
                return type("P", (), {"returncode": 0, "stdout": '{"account":"alex"}', "stderr": ""})()
            return type("P", (), {"returncode": 0, "stdout": '{"count":2}', "stderr": ""})()
        with patch("os.path.isfile", return_value=True):
            d = sondear(run=falso, env={"CLOUDROOM_CLI": "room-cli"})
        self.assertEqual([o for o, _ in ordenes], [
            ["room-cli", "status", "--json"],
            ["room-cli", "cloud", "status", "--json"],
            ["room-cli", "thread", "count", "--json"],
        ])
        self.assertTrue(all(t == __import__("medio_cloudroom").TOPE_CLI_S for _, t in ordenes))  # (1103) tope de 45 s, no 15
        self.assertEqual(d["estado"], "usable")

    def test_si_falla_cloud_status_no_dice_usable(self):
        def falso(orden, timeout=15, capture_output=True, text=True):
            if orden[1:] == ["status", "--json"]:
                return type("P", (), {"returncode": 0, "stdout": '{"port":5123}', "stderr": ""})()
            return type("P", (), {"returncode": 1, "stdout": "", "stderr": "comando fallido"})()
        with patch("os.path.isfile", return_value=True):
            d = sondear(run=falso, env={"CLOUDROOM_CLI": "room-cli"})
        self.assertEqual(d["estado"], "requiere_alex")
        self.assertIn("comando fallido", d["detalle"])

if __name__ == "__main__":
    unittest.main()


def test_dir1126k_abre_la_app_y_vuelve_a_preguntar():
    """Si room-cli no contesta (app cerrada), la sonda abre Cloudroom y repregunta: no pide sesión."""
    import types
    import medio_cloudroom as M
    llamadas = {"abierta": False}

    def run(args, **kw):
        if args[:1] == ["open"]:
            llamadas["abierta"] = True
            return types.SimpleNamespace(returncode=0, stdout="", stderr="")
        if not llamadas["abierta"]:
            return types.SimpleNamespace(returncode=1, stdout="", stderr="no server")
        if args[1:3] == ["cloud", "status"]:
            return types.SimpleNamespace(returncode=0, stdout='{"ready": true, "account": {"id": "x"}}', stderr="")
        if args[1:3] == ["thread", "count"]:
            return types.SimpleNamespace(returncode=0, stdout='{"count": 0}', stderr="")
        return types.SimpleNamespace(returncode=0, stdout="{}", stderr="")

    r = M.sondear(run=run, env={"CLOUDROOM_CLI": __file__},
                  abrir=lambda run: run(["open", "-g", "-a", "Cloudroom"]) is not None, esperar=lambda s: None)
    assert llamadas["abierta"]
    assert r["estado"] == "usable", r


# ---- ENT1129B: no se abre lo que no se usa; se cierra lo que se abrió al quedar ocioso ----
import tempfile as _tf, types as _types
import medio_cloudroom as _M

_AHORA = 1_800_000_000.0


class _Cr:
    def __init__(self, hoy=2):
        self.hoy = hoy
    def leer_registro(self): return []
    def abiertos(self, r): return list(r)
    def pausa_por_medio(self, r, a): return ""
    def ritmo(self, r, a, potenciado=False): return {"hoy": self.hoy, "motivo": "sin cupo hoy"}
    def _potenciado(self): return False


def _sin_ejecutar(*a, **k):
    raise AssertionError("no debía ejecutar nada")


def test_ent1129b_sonda_sin_app_abierta_no_la_abre():
    r = _M.sondear(run=_sin_ejecutar, env={"CLOUDROOM_CLI": __file__}, abierta=lambda: False)
    assert r.get("reposo") is True and "app cerrada" in r["detalle"]


def test_ent1129b_despacho_con_cupo_abre_y_deja_marca():
    with _tf.TemporaryDirectory() as d:
        ruta = d + "/uso.json"
        ordenes = []
        def run(args, **kw):
            ordenes.append(args[0])
            return _types.SimpleNamespace(returncode=0, stdout="false", stderr="")
        with patch.object(_M, "ESTADO_USO", ruta), patch.object(_M.sys, "platform", "darwin"), \
             patch("os.path.isdir", return_value=True):
            assert _M.decidir_uso(True, ["A"], _AHORA, _Cr(), uso={})["abrir"] is True
            assert _M.abrir_app(run=run, ahora=_AHORA) is True
        uso = _M.leer_uso(ruta)
        assert "open" in ordenes and uso["abierta_por_direccion"] == _AHORA and uso["ultima_actividad"] == _AHORA


def test_ent1129b_sin_cupo_no_abre_y_dice_el_motivo():
    d = _M.decidir_uso(True, ["A"], _AHORA, _Cr(hoy=0), uso={})
    assert d["abrir"] is False and "sin cupo" in d["motivo"]


def test_ent1129b_ocio_cierra_solo_si_la_marca_es_nuestra():
    with _tf.TemporaryDirectory() as d:
        ruta = d + "/uso.json"
        cerradas = []
        cerrar = lambda: cerradas.append(1) or True
        _M.guardar_uso({"abierta_por_direccion": _AHORA - 5000, "ultima_actividad": _AHORA - 300}, ruta)
        assert _M.tras_la_pasada({"lanzadas": [], "motivo": "x"}, _Cr(), _AHORA, cerrar=cerrar, ruta=ruta) == "abierta"
        assert cerradas == []
        _M.guardar_uso({"abierta_por_direccion": _AHORA - 5000, "ultima_actividad": _AHORA - 601}, ruta)
        assert _M.tras_la_pasada({"lanzadas": [], "motivo": "x"}, _Cr(), _AHORA, cerrar=cerrar, ruta=ruta) == "cerrada"
        assert cerradas == [1] and "abierta_por_direccion" not in _M.leer_uso(ruta)
        _M.guardar_uso({"ultima_actividad": _AHORA - 99999}, ruta)  # la abrió la persona: no se toca
        assert _M.tras_la_pasada({"lanzadas": [], "motivo": "x"}, _Cr(), _AHORA, cerrar=_sin_ejecutar, ruta=ruta) == ""


def test_ent1129p_ayuda_apaga_agente_y_mueve_plist():
    """La función apagar_ayudante debe apagar el agente y mover el plist a la carpeta de apagados."""
    import types as _types
    import shutil as _shutil
    with tempfile.TemporaryDirectory() as d:
        carpeta, agentes, python, acceso = _montar(d, "off")
        # Eliminar client.py para que no se ejecute la orden de pausa de la app
        os.remove(os.path.join(carpeta, "client.py"))
        apagados_dir = os.path.join(d, "agentes-apagados")
        os.makedirs(apagados_dir)
        ordenes = []
        
        def run(args, **kw):
            ordenes.append(args)
            if args[0] == "launchctl":
                return _types.SimpleNamespace(returncode=0, stdout="", stderr="")
            return _types.SimpleNamespace(returncode=0, stdout="", stderr="")
        
        plists_movidos = []
        def mover_plist(origen, destino):
            plists_movidos.append((origen, destino))
        
        with patch.object(_M, "AGENTES_SISTEMA", agentes), \
             patch.object(_M, "CARPETA_AYUDANTE", carpeta), \
             patch.object(_M, "APAGADOS_DIR", apagados_dir), \
             patch.object(_shutil, "move", side_effect=mover_plist):
            result = _M.apagar_ayudante(run=run, nivel="off", carpeta=carpeta, python=python, agentes=agentes, apagados_dir=apagados_dir)
        
        assert result == "parado"
        # Verifica que se ejecutó launchctl bootout y movió el plist
        assert len(plists_movidos) == 1
        assert plists_movidos[0][1].endswith("dev.cloudroom.preview.abc123.plist")


# ---- ayudante para tests ----
import json as _json

def _montar(d, nivel):
    carpeta, agentes = os.path.join(d, "preview"), os.path.join(d, "LaunchAgents")
    os.makedirs(carpeta); os.makedirs(agentes)
    open(os.path.join(carpeta, "client.py"), "w").close()
    python = os.path.join(d, "python3"); open(python, "w").close()
    open(os.path.join(agentes, "dev.cloudroom.preview.abc123.plist"), "w").close()
    open(os.path.join(agentes, "com.otra.cosa.plist"), "w").close()
    acceso = os.path.join(d, "acceso.json")
    with open(acceso, "w") as f:
        _json.dump({"level": nivel}, f)
    return carpeta, agentes, python, acceso


# ---- CLR1212As: hilos reutilizables y máquinas propias cuentan como capacidad ----

def _maq(nombre, plataforma="linux", proveedor="ssh", estado="connected"):
    return {"name": nombre, "status": estado, "machineProviderId": proveedor, "platform": plataforma}


_429_MENSUAL = "HTTP 429: You started 10 new cloud threads this month (resets 2026-12-24)"


def test_clr1212_tope_mensual_con_maquinas_propias_sigue_usable():
    """Sin hilos ociosos, con el tope mensual agotado, las máquinas propias (A1, Maggabox) mantienen el
    medio usable; la Mac local no cuenta como propia ni se usa."""
    r = _M.interpretar({"running": True}, None, {"count": 0, "threads": []},
                       errores=(_429_MENSUAL,),
                       maquinas=[_maq("starseed-a1"), _maq("starseed-maggabox"), _maq("maggasukha", "darwin", "local")])
    assert r["estado"] == "usable", r
    assert "2 máquina(s) propia(s)" in r["detalle"], r
    assert "2026-12-24" in r["detalle"], r


def test_clr1212_hilos_ociosos_ya_son_capacidad_aunque_falle_la_nube():
    """Un fallo de `cloud status` (timeout) no tumba el medio si hay hilos ociosos que reutilizar."""
    r = _M.interpretar({"running": True}, None,
                       {"count": 2, "threads": [{"id": "h1", "status": "idle"}, {"id": "h2", "status": "completed"}]},
                       errores=("TimeoutExpired",))
    assert r["estado"] == "usable", r
    assert "2 reutilizable(s)" in r["detalle"], r


def test_clr1212_sin_alternativa_sigue_pidiendo_sesion():
    """Sin hilos ociosos, sin máquinas propias y sin respuesta de la nube, no se inventa capacidad."""
    r = _M.interpretar({"running": True}, None, {"count": 0, "threads": []},
                       errores=("TimeoutExpired",), maquinas=[_maq("maggasukha", "darwin", "local")])
    assert r["estado"] == "requiere_alex", r


def test_clr1212_sonda_pregunta_maquinas_si_el_tope_no_deja_hilos():
    """Con el tope mensual agotado y sin hilos ociosos, la sonda pregunta por las máquinas propias."""
    ordenes = []

    def falso(orden, timeout=45, capture_output=True, text=True):
        ordenes.append(orden[1:])
        if orden[1:] == ["status", "--json"]:
            return _types.SimpleNamespace(returncode=0, stdout='{"running": true}', stderr="")
        if orden[1:] == ["cloud", "status", "--json"]:
            return _types.SimpleNamespace(returncode=1, stdout="", stderr=_429_MENSUAL)
        if orden[1:] == ["thread", "count", "--json"]:
            return _types.SimpleNamespace(returncode=0, stdout='{"count": 0, "threads": []}', stderr="")
        if orden[1:] == ["machine", "list", "--json"]:
            return _types.SimpleNamespace(returncode=0, stdout=_json.dumps({"machines": [_maq("starseed-a1")]}), stderr="")
        return _types.SimpleNamespace(returncode=1, stdout="", stderr="x")

    d = _M.sondear(run=falso, env={"CLOUDROOM_CLI": __file__}, esperar=lambda s: None)
    assert d["estado"] == "usable", d
    assert "1 máquina(s) propia(s)" in d["detalle"], d
    assert ["machine", "list", "--json"] in ordenes, ordenes


def test_clr1212_decidir_uso_abre_sin_cupo_si_hay_reutilizables_o_propias():
    """Con el ritmo diario a 0, el medio se abre igual si la última sonda dejó hilos ociosos o máquinas
    propias: hay dónde dar trabajo aunque haya pocas tareas listas."""
    assert _M.decidir_uso(True, ["A"], _AHORA, _Cr(hoy=0), uso={"reutilizables": 3})["abrir"] is True
    assert _M.decidir_uso(True, ["A"], _AHORA, _Cr(hoy=0), uso={"maquinas_propias": 2})["abrir"] is True
    assert _M.decidir_uso(True, ["A"], _AHORA, _Cr(hoy=0), uso={})["abrir"] is False


def test_clr1212_cero_por_tareas_no_enfria_el_medio():
    """«0 lanzadas» porque las tareas no caben (privadas, dependencias, ya lanzadas) no es un fallo del
    medio: no se enfría. Un motivo real (sin sesión) sí enfría."""
    with _tf.TemporaryDirectory() as d:
        ruta = d + "/uso.json"
        _M.guardar_uso({}, ruta)
        _M.tras_la_pasada(
            {"lanzadas": [], "motivo": "0 lanzadas: ninguna de las 2 cedible(s) cabe (X privada; Y ya lanzada)"},
            _Cr(), _AHORA, ruta=ruta)
        assert "enfriar_hasta" not in _M.leer_uso(ruta)
        _M.tras_la_pasada({"lanzadas": [], "motivo": "sin sesión en Cloudroom"}, _Cr(), _AHORA, ruta=ruta)
        assert "enfriar_hasta" in _M.leer_uso(ruta)
