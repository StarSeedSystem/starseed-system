"""(DIR1129F, 29-11) «No se debe abrir lo que no se usa»: Cloudroom solo se abre con trabajo que darle
y se cierra cuando ya no hace falta. Nunca ejecuta room-cli ni toca la app de verdad."""
import json, os, sys, tempfile, types
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(__file__))
import medio_cloudroom as M
import buscar_capacidad as B

AHORA = 1_800_000_000.0


class Cr:
    """Un `cloudroom_lanzar` de mentira: solo lo que mira `decidir_uso` y `tras_la_pasada`."""

    def __init__(self, abiertos=0, pausa="", hoy=2, motivo="caben 2", potenciado=False):
        self._abiertos, self._pausa, self._hoy, self._motivo, self._pot = abiertos, pausa, hoy, motivo, potenciado
        self.seguidas, self.lanzadas = 0, []

    def leer_registro(self):
        return [{"tarea": "T%d" % i, "hilo": "h%d" % i} for i in range(self._abiertos)]

    def abiertos(self, registro):
        return list(registro)

    def pausa_por_medio(self, registro, ahora):
        return self._pausa

    def ritmo(self, registro, ahora, potenciado=False):
        return {"hoy": self._hoy, "quedan": 50, "motivo": self._motivo}

    def _potenciado(self):
        return self._pot

    def seguir(self, aplicar=True, ahora=None):
        self.seguidas += 1
        return {"acciones": {}, "errores": []}

    def lanzar(self, ids, seco=False, priorizar=False, medio=None, ahora=None):
        self.lanzadas.append(list(ids))
        return {"lanzadas": [], "quedan": 50, "motivo": "sin modelos en la nube que quepan ahora (x)", "errores": []}


def no_ejecutar(*a, **k):
    raise AssertionError("no debía ejecutar nada: %r" % (a[:1],))


# ---- decidir_uso ----

def test_sin_tareas_no_abre():
    d = M.decidir_uso(True, [], AHORA, Cr(), uso={})
    assert d == {"abrir": False, "motivo": "no hay tareas que darle"}


def test_solo_comprobando_no_abre():
    assert M.decidir_uso(False, ["A"], AHORA, Cr(), uso={})["abrir"] is False


def test_con_tareas_y_cupo_abre():
    d = M.decidir_uso(True, ["A", "B"], AHORA, Cr(), uso={})
    assert d["abrir"] is True and "2 tarea" in d["motivo"]


def test_sin_cupo_no_abre_y_dice_por_que():
    d = M.decidir_uso(True, ["A"], AHORA, Cr(hoy=0, motivo="sin cupo hoy: ya van 6 hoy"), uso={})
    assert d["abrir"] is False and "sin cupo hoy" in d["motivo"]


def test_en_pausa_del_medio_no_abre():
    d = M.decidir_uso(True, ["A"], AHORA, Cr(pausa="pausa: los 2 últimos hilos acabaron sin el repo"), uso={})
    assert d["abrir"] is False and d["motivo"].startswith("pausa")


def test_si_la_ultima_vez_no_cupo_nada_espera():
    uso = {"enfriar_hasta": AHORA + 600, "enfriar_motivo": "sin modelos en la nube que quepan ahora"}
    d = M.decidir_uso(True, ["A"], AHORA, Cr(), uso=uso)
    assert d["abrir"] is False and "sin modelos" in d["motivo"] and "se vuelve a mirar" in d["motivo"]
    assert M.decidir_uso(True, ["A"], AHORA + 601, Cr(), uso=uso)["abrir"] is True


def test_con_hilos_abiertos_si_abre_aunque_no_haya_tareas():
    assert M.decidir_uso(True, [], AHORA, Cr(abiertos=1), uso={})["abrir"] is True
    assert M.decidir_uso(False, [], AHORA, Cr(abiertos=1), uso={})["abrir"] is False


def test_si_no_puede_decidir_no_abre():
    roto = types.SimpleNamespace(leer_registro=lambda: (_ for _ in ()).throw(OSError()))
    assert M.decidir_uso(True, ["A"], AHORA, roto, uso={})["abrir"] is False


# ---- la sonda ----

def test_sonda_sin_trabajo_y_app_cerrada_no_ejecuta_nada():
    r = M.sondear(run=no_ejecutar, env={"CLOUDROOM_CLI": __file__}, abierta=lambda: False)
    assert r.get("reposo") is True and "app cerrada" in r["detalle"]


def test_sonda_sin_trabajo_con_la_app_abierta_que_no_contesta_no_la_abre():
    ordenes = []

    def run(args, **kw):
        ordenes.append(args[0])
        if args[1:2] == ["status"]:
            return types.SimpleNamespace(returncode=0, stdout="{}", stderr="")
        return types.SimpleNamespace(returncode=1, stdout="", stderr="no server")

    r = M.sondear(run=run, env={"CLOUDROOM_CLI": __file__}, abierta=lambda: True, esperar=no_ejecutar)
    assert "open" not in ordenes and r["estado"] == "requiere_alex" and not r.get("reposo")
    assert "dirección ya la abrió" not in r["siguiente_paso"]


def test_reposo_sigue_usable_si_la_cuenta_contesto_hace_poco():
    assert M.reposo(ahora=AHORA, uso={"ultimo_ok": AHORA - 7200})["estado"] == "usable"
    assert "hace 2 h" in M.reposo(ahora=AHORA, uso={"ultimo_ok": AHORA - 7200})["detalle"]
    assert M.reposo(ahora=AHORA, uso={"ultimo_ok": AHORA - 30 * 86400})["estado"] == "no_disponible"
    assert M.reposo(ahora=AHORA, uso={})["estado"] == "no_disponible"


# ---- después de la pasada ----

def _ruta(d):
    return os.path.join(d, "uso.json")


def test_tras_la_pasada_cierra_lo_que_abrio_la_direccion_y_no_cupo_nada():
    with tempfile.TemporaryDirectory() as d:
        M.guardar_uso({"abierta_por_direccion": AHORA - 700}, _ruta(d))
        cerradas = []
        hecho = M.tras_la_pasada({"lanzadas": [], "motivo": "sin modelos en la nube que quepan ahora"}, Cr(), AHORA,
                                 cerrar=lambda: cerradas.append(1) or True, ruta=_ruta(d))
        uso = M.leer_uso(_ruta(d))
        assert hecho == "cerrada" and cerradas == [1]
        assert "abierta_por_direccion" not in uso and uso["enfriar_hasta"] == AHORA + M.ENFRIAR_S


def test_tras_la_pasada_no_cierra_con_hilos_abiertos():
    with tempfile.TemporaryDirectory() as d:
        M.guardar_uso({"abierta_por_direccion": AHORA - 60, "enfriar_hasta": AHORA + 99}, _ruta(d))
        hecho = M.tras_la_pasada({"lanzadas": ["A"], "motivo": ""}, Cr(abiertos=1), AHORA, cerrar=no_ejecutar, ruta=_ruta(d))
        uso = M.leer_uso(_ruta(d))
        assert hecho == "abierta" and uso.get("abierta_por_direccion") and "enfriar_hasta" not in uso


def test_tras_la_pasada_no_cierra_la_que_abrio_el():
    with tempfile.TemporaryDirectory() as d:
        hecho = M.tras_la_pasada({"lanzadas": [], "motivo": "sin sesión (inicia sesión)"}, Cr(), AHORA,
                                 cerrar=no_ejecutar, ruta=_ruta(d))
        assert hecho == "" and M.leer_uso(_ruta(d))["enfriar_hasta"] == AHORA + M.ENFRIAR_SESION_S


def test_cerrar_app_pide_y_si_no_termina_el_proceso_principal():
    estado = {"abierta": True, "ordenes": [], "senales": []}

    def run(args, **kw):
        estado["ordenes"].append(args[:3])
        if args[0] == "osascript" and "is running" in args[2]:
            return types.SimpleNamespace(returncode=0, stdout="true\n" if estado["abierta"] else "false\n", stderr="")
        if args[0] == "ps":
            return types.SimpleNamespace(returncode=0, stderr="", stdout=(
                "  11 %s -e const e=1 /x/python3 client.py\n  22 %s\n  33 %s /Applications/Cloudroom.app/x/app.asar\n"
                % (M.BIN_CLOUDROOM, M.BIN_CLOUDROOM, M.BIN_CLOUDROOM)))
        return types.SimpleNamespace(returncode=0, stdout="", stderr="")

    def matar(pid, senal):
        estado["senales"].append((pid, senal))
        estado["abierta"] = False

    with patch.object(M.sys, "platform", "darwin"), patch("os.path.isdir", return_value=True):
        assert M.cerrar_app(run=run, esperar=lambda s: None, matar=matar) is True
    assert estado["senales"] == [(22, 15)]  # solo el principal y con la señal normal, nunca a la fuerza


# ---- la pasada de buscar_capacidad ----

def test_la_pasada_en_reposo_no_lanza_ni_abre_y_lo_dice():
    cr = Cr()
    reposo = M.reposo(ahora=AHORA, uso={})
    with patch.object(M, "decidir_uso", return_value={"abrir": False, "motivo": "no hay tareas que darle"}), \
         patch.object(M, "sondear", return_value=reposo) as sonda, patch.object(M, "tras_la_pasada", side_effect=no_ejecutar):
        sumadas, linea, ids = B.cloudroom(True, [], AHORA, cr=cr)
    assert (sumadas, ids) == (0, []) and cr.lanzadas == [] and cr.seguidas == 1
    assert sonda.call_args.kwargs == {"hay_trabajo": False}
    assert "en reposo, app cerrada (no hay tareas que darle)" in linea


def test_la_pasada_con_trabajo_abre_y_al_acabar_avisa_para_cerrar():
    cr = Cr()
    usable = {"id": "cloudroom", "estado": "usable", "detalle": "cuenta conectada · 0 hilo(s) abierto(s)"}
    with patch.object(M, "decidir_uso", return_value={"abrir": True, "motivo": "hay 1 tarea(s) que darle"}), \
         patch.object(M, "sondear", return_value=usable) as sonda, patch.object(M, "tras_la_pasada", return_value="cerrada") as tras:
        B.cloudroom(True, ["A"], AHORA, cr=cr)
    assert sonda.call_args.kwargs == {"hay_trabajo": True} and cr.lanzadas == [["A"]] and tras.call_count == 1


def test_cerrar_app_si_el_proceso_ya_se_fue_al_mandar_la_senal_cuenta_como_cerrada():
    estado = {"consultas": 0}

    def run(args, **kw):
        if args[0] == "osascript" and "is running" in args[2]:
            estado["consultas"] += 1
            return types.SimpleNamespace(returncode=0, stdout="true\n" if estado["consultas"] <= 5 else "false\n", stderr="")
        if args[0] == "ps":
            return types.SimpleNamespace(returncode=0, stderr="", stdout="  22 %s\n" % M.BIN_CLOUDROOM)
        return types.SimpleNamespace(returncode=0, stdout="", stderr="")

    def matar(pid, senal):
        raise ProcessLookupError()

    with patch.object(M.sys, "platform", "darwin"), patch("os.path.isdir", return_value=True):
        assert M.cerrar_app(run=run, esperar=lambda s: None, matar=matar) is True
