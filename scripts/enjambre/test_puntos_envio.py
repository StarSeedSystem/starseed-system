"""Pruebas para puntos_envio.py — sin red, sin credenciales, sh falso que registra llamadas."""
import importlib.util
import sys
from pathlib import Path
import pytest


def _importar():
    ruta = Path(__file__).with_name("puntos_envio.py")
    spec = importlib.util.spec_from_file_location("puntos_envio", ruta)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


pe = _importar()


class TestPlanEnvio:
    def test_sin_puntos_devuelve_vacio(self):
        assert pe.plan_envio({}, tids=None, ahora=1000.0) == []

    def test_filtra_por_tids(self):
        puntos = {
            "A1": {"rama": "ola/A1", "sha": "abc123", "t": 100.0},
            "A2": {"rama": "ola/A2", "sha": "def456", "t": 200.0},
        }
        plan = pe.plan_envio(puntos, tids=["A1"], ahora=1000.0)
        assert plan == [{"tid": "A1", "rama": "ola/A1", "sha": "abc123"}]

    def test_descarta_por_edad(self):
        puntos = {
            "A1": {"rama": "ola/A1", "sha": "abc123", "t": 100.0},   # viejo (900s)
            "A2": {"rama": "ola/A2", "sha": "def456", "t": 900.0},   # reciente (100s)
        }
        # max_edad_s = 500, ahora = 1000 -> A1 tiene edad 900 > 500 (descarta), A2 edad 100 <= 500 (mantiene)
        plan = pe.plan_envio(puntos, tids=None, ahora=1000.0, max_edad_s=500)
        assert plan == [{"tid": "A2", "rama": "ola/A2", "sha": "def456"}]

    def test_ignora_entradas_mal_formadas_sin_lanzar(self):
        ahora = 1000.0
        puntos = {
            "A1": {"rama": "ola/A1", "sha": "abc123", "t": 900.0},      # válida, edad 100 < 500
            "A2": "no-es-dict",                                         # inválida
            "A3": {"rama": "", "sha": "def456", "t": 200.0},            # rama vacía
            "A4": {"rama": "ola/A4", "sha": "", "t": 300.0},            # sha vacío
            "A5": {"rama": "ola/A5", "sha": "ghi789", "t": "no-num"},   # t no numérico (no se filtra por edad)
        }
        plan = pe.plan_envio(puntos, tids=None, ahora=ahora, max_edad_s=500)
        # A1 y A5 pasan (A5 no tiene t numérico, no se filtra por edad)
        assert len(plan) == 2
        tids = [p["tid"] for p in plan]
        assert "A1" in tids
        assert "A5" in tids

    def test_ordena_por_tid(self):
        puntos = {
            "Z1": {"rama": "ola/Z1", "sha": "zzz", "t": 100.0},
            "A1": {"rama": "ola/A1", "sha": "aaa", "t": 200.0},
        }
        plan = pe.plan_envio(puntos, ahora=1000.0)
        assert [p["tid"] for p in plan] == ["A1", "Z1"]

    def test_ahora_none_usa_time_time(self, monkeypatch):
        import time
        monkeypatch.setattr(time, "time", lambda: 12345.0)
        puntos = {"A1": {"rama": "ola/A1", "sha": "abc123", "t": 12000.0}}
        plan = pe.plan_envio(puntos, ahora=None)
        assert plan == [{"tid": "A1", "rama": "ola/A1", "sha": "abc123"}]


class TestRamasValidas:
    def test_rama_valida_sha_valido_pasa(self):
        plan = [
            {"tid": "A1", "rama": "ola/A1", "sha": "a" * 7},
            {"tid": "A2", "rama": "feature/test", "sha": "b" * 40},
        ]
        validos = pe.ramas_validas(plan)
        assert len(validos) == 2

    def test_rama_con_espacios_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/ con espacio", "sha": "a" * 7}]
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_rama_con_puntos_suspensivos_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/..", "sha": "a" * 7}]
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_rama_que_empieza_por_guion_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "-rama", "sha": "a" * 7}]
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_rama_con_caracteres_invalidos_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/rama;mal", "sha": "a" * 7}]
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_sha_no_hexadecimal_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/A1", "sha": "zzzzzzz"}]  # z no es hex
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_sha_muy_corto_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/A1", "sha": "abc123"}]  # 6 chars
        validos = pe.ramas_validas(plan)
        assert validos == []

    def test_sha_muy_largo_va_a_omitidos(self):
        plan = [{"tid": "A1", "rama": "ola/A1", "sha": "a" * 65}]  # 65 chars
        validos = pe.ramas_validas(plan)
        assert validos == []


class TestEnviar:
    def test_sin_puntos_devuelve_todo_vacio(self):
        llamadas = []
        def sh_falso(args, cwd=None, timeout=30):
            llamadas.append(args)
            return 0, ""
        res = pe.enviar({}, sh_falso)
        assert res == {"enviados": [], "fallidos": [], "omitidos": 0}
        assert llamadas == []

    def test_envio_ok_registra_enviado(self):
        llamadas = []
        def sh_ok(args, cwd=None, timeout=30):
            llamadas.append(args)
            return 0, "todo bien"
        puntos = {"A1": {"rama": "ola/A1", "sha": "abc1234", "t": 100.0}}
        res = pe.enviar(puntos, sh_ok, remoto="origin", tids=None, ahora=1000.0)
        assert res["enviados"] == ["A1"]
        assert res["fallidos"] == []
        assert res["omitidos"] == 0
        assert llamadas == [["git", "push", "origin", "abc1234:refs/heads/ola/A1"]]

    def test_envio_fallo_registra_fallido_con_motivo_recortado(self):
        llamadas = []
        def sh_fallo(args, cwd=None, timeout=30):
            llamadas.append(args)
            return 1, "x" * 200  # motivo largo
        ahora = 1000.0
        puntos = {"A1": {"rama": "ola/A1", "sha": "abc1234", "t": 900.0}}
        res = pe.enviar(puntos, sh_fallo, ahora=ahora)
        assert res["enviados"] == []
        assert len(res["fallidos"]) == 1
        assert res["fallidos"][0]["tid"] == "A1"
        assert len(res["fallidos"][0]["motivo"]) <= 120
        assert res["omitidos"] == 0

    def test_rama_invalida_va_a_omitidos_y_no_llama_sh(self):
        llamadas = []
        def sh_falso(args, cwd=None, timeout=30):
            llamadas.append(args)
            return 0, ""
        ahora = 1000.0
        # rama con ";" es inválida
        puntos = {"A1": {"rama": "ola/rama;mal", "sha": "abc1234", "t": 900.0}}
        res = pe.enviar(puntos, sh_falso, ahora=ahora)
        assert res["enviados"] == []
        assert res["fallidos"] == []
        assert res["omitidos"] == 1
        assert llamadas == []

    def test_mezcla_ok_fallo_omitidos_todos_procesados(self):
        llamadas = []
        def sh_mixto(args, cwd=None, timeout=30):
            llamadas.append(args)
            # primer push ok, segundo falla
            return (0, "") if "A1" in args[-1] else (1, "error de red")
        ahora = 1000.0
        puntos = {
            "A1": {"rama": "ola/A1", "sha": "abc1234", "t": 900.0},
            "A2": {"rama": "ola/A2", "sha": "def5678", "t": 900.0},
            "A3": {"rama": "ola/..", "sha": "ghi9012", "t": 900.0},  # inválida -> omitido
        }
        res = pe.enviar(puntos, sh_mixto, ahora=ahora)
        assert res["enviados"] == ["A1"]
        assert len(res["fallidos"]) == 1
        assert res["fallidos"][0]["tid"] == "A2"
        assert res["omitidos"] == 1
        assert len(llamadas) == 2  # solo A1 y A2 llaman a sh


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
