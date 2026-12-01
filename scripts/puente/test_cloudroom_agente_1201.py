"""(CLR1201P, 01-12) Al cerrar Cloudroom se apaga también su agente en segundo plano.

Maggasukha (29-11 y 01-12): «no se deja encendido nada que no se usa». Cada vez que la app
arranca vuelve a instalar `~/Library/LaunchAgents/dev.cloudroom.preview.<hash>.plist`, y el
agente sigue vivo con la app cerrada. Aquí se comprueba que al cerrarla se descarga de
launchd y su plist se GUARDA (nunca se borra) con la fecha, y que al abrirla para trabajar no
se toca nada. Nunca ejecuta launchctl, ni abre o cierra apps, ni toca red o credenciales.
"""
import os
import sys
import tempfile
import types

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import medio_cloudroom as M  # noqa: E402

AHORA = 1_800_000_000.0


class Cr:
    """Un `cloudroom_lanzar` de mentira: solo lo que mira `tras_la_pasada`."""

    def __init__(self, abiertos=0):
        self._abiertos = abiertos

    def leer_registro(self):
        return [{"tarea": "T%d" % i} for i in range(self._abiertos)]

    def abiertos(self, registro):
        return list(registro)


def no_ejecutar(*a, **k):
    raise AssertionError("no debía ejecutar nada: %r" % (a[:1],))


def _montar(d):
    agentes = os.path.join(d, "LaunchAgents")
    os.makedirs(agentes)
    abierto = os.path.join(agentes, "dev.cloudroom.preview.abc123.plist")
    otro = os.path.join(agentes, "com.otra.cosa.plist")
    for ruta in (abierto, otro):
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("x")
    return agentes, abierto, otro


def test_apagar_agente_descarga_su_label_y_guarda_el_plist_con_fecha():
    with tempfile.TemporaryDirectory() as d:
        agentes, abierto, otro = _montar(d)
        ordenes = []

        def run(args, **kw):
            ordenes.append(args)
            return types.SimpleNamespace(returncode=0, stdout="", stderr="")

        hecho = M.apagar_agente(run=run, agentes=agentes, guardados=os.path.join(d, "guardados"), ahora=AHORA)
        assert hecho.startswith("apagado"), hecho
        assert ordenes == [["launchctl", "bootout", "gui/%d/dev.cloudroom.preview.abc123" % os.getuid()]], ordenes
        assert not os.path.exists(abierto)  # el plist ya no está en LaunchAgents
        assert os.path.exists(otro)  # lo de otros no se toca
        guardados = os.listdir(os.path.join(d, "guardados"))
        assert len(guardados) == 1 and guardados[0].endswith("dev.cloudroom.preview.abc123.plist"), guardados


def test_apagar_agente_no_borra_nada_si_no_se_pudo_descargar():
    with tempfile.TemporaryDirectory() as d:
        agentes, abierto, _ = _montar(d)

        def run(args, **kw):
            return types.SimpleNamespace(returncode=1, stdout="", stderr="Bootstrap failed")

        hecho = M.apagar_agente(run=run, agentes=agentes, guardados=os.path.join(d, "guardados"), ahora=AHORA)
        assert hecho.startswith("no pude"), hecho
        assert os.path.exists(abierto)  # sin descargar, su plist se queda donde estaba


def test_apagar_agente_sin_agentes_no_hace_nada():
    with tempfile.TemporaryDirectory() as d:
        vacio = os.path.join(d, "LaunchAgents")
        os.makedirs(vacio)
        assert M.apagar_agente(run=no_ejecutar, agentes=vacio, guardados=os.path.join(d, "g"), ahora=AHORA) == "no hay"


def test_al_cerrar_la_app_se_apaga_su_agente_y_se_informa_en_una_linea():
    with tempfile.TemporaryDirectory() as d:
        agentes, abierto, _ = _montar(d)
        guardados = os.path.join(d, "guardados")
        ruta = os.path.join(d, "uso.json")
        M.guardar_uso({"abierta_por_direccion": AHORA - 700}, ruta)
        ordenes = []

        def run(args, **kw):
            ordenes.append(args)
            return types.SimpleNamespace(returncode=0, stdout="", stderr="")

        hecho = M.tras_la_pasada({"lanzadas": [], "motivo": "x"}, Cr(), AHORA, cerrar=lambda: True, ruta=ruta,
                                 apagar=lambda: "parado",
                                 apagar_agente_fn=lambda: M.apagar_agente(
                                     run=run, agentes=agentes, guardados=guardados, ahora=AHORA))
        uso = M.leer_uso(ruta)
        assert hecho == "cerrada" and uso["agente"].startswith("apagado"), uso
        assert ordenes and ordenes[0][:2] == ["launchctl", "bootout"], ordenes
        assert not os.path.exists(abierto) and os.listdir(guardados)


def test_el_estado_del_medio_informa_de_una_linea_del_agente_apagado():
    m = M.reposo(ahora=AHORA, uso={"ultimo_ok": AHORA - 60, "agente": "apagado"})
    assert "agente en segundo plano apagado" in m["detalle"]
    assert "agente" not in M.reposo(ahora=AHORA, uso={"ultimo_ok": AHORA - 60})["detalle"]


def test_al_abrir_la_app_para_trabajar_no_se_toca_su_agente():
    with tempfile.TemporaryDirectory() as d:
        agentes, abierto, _ = _montar(d)
        assert M.abrir_app(run=no_ejecutar, agentes=agentes) is False  # no es macOS: no abre
        assert os.path.exists(abierto)