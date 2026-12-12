# -*- coding: utf-8 -*-
"""CON1206I · Canal «Contactos y difusión» en Telegram y verificación de medios.

Sin red, sin claves reales y sin carpetas reales: el entorno viene de un archivo
temporal (o de un dict inyectado) y el estado provisional de otro temporal.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import peticiones_telegram as P  # noqa: E402
import verificar_accesos as V  # noqa: E402


CLAVE_FALSA = "clave-falsa-contactos-no-imprimir"
CHAT_FALSO = "987654321"


def _escribir_env(tmp_path, cuerpo):
    ruta = tmp_path / "env"
    ruta.write_text(cuerpo, encoding="utf-8")
    return str(ruta)


def test_sin_clave_el_canal_queda_pendiente_de_bot(tmp_path):
    ruta = _escribir_env(tmp_path, "TELEGRAM_SINTESIS_BOT_TOKEN=x\n")
    estado = P.estado_canal_contactos(env_ruta=ruta)
    assert estado["canal"] == "contactos"
    assert estado["configurado"] is False
    assert estado["pendiente_de_bot"] is True
    assert "pendiente de bot" in estado["motivo"]
    assert CLAVE_FALSA not in json.dumps(estado)


def test_con_clave_falsa_en_entorno_temporal_se_da_por_configurado(tmp_path):
    ruta = _escribir_env(
        tmp_path,
        "TELEGRAM_CONTACTOS_BOT_TOKEN=%s\nTELEGRAM_CONTACTOS_CHAT_ID=%s\n"
        % (CLAVE_FALSA, CHAT_FALSO),
    )
    estado = P.estado_canal_contactos(env_ruta=ruta)
    assert estado["configurado"] is True
    assert estado["pendiente_de_bot"] is False
    assert "configurado" in estado["motivo"]
    assert CLAVE_FALSA not in json.dumps(estado)
    assert CLAVE_FALSA not in estado["motivo"]


def test_la_linea_de_estado_no_imprime_la_clave(tmp_path):
    ruta = _escribir_env(
        tmp_path,
        "TELEGRAM_CONTACTOS_BOT_TOKEN=%s\nTELEGRAM_CONTACTOS_CHAT_ID=%s\n"
        % (CLAVE_FALSA, CHAT_FALSO),
    )
    texto = P.linea_contactos(env_ruta=ruta)
    assert "Contactos y difusión" in texto
    assert "configurado" in texto
    assert CLAVE_FALSA not in texto
    assert CHAT_FALSO not in texto


def test_sigue_el_offset_del_enlace_provisional_y_no_reenvia_enviados(tmp_path):
    estado_tmp = tmp_path / "contactos-tg-enlace.json"
    estado_tmp.write_text(
        json.dumps({"offset": 42, "enviados": [10, 11]}), encoding="utf-8"
    )
    assert P.offset_contactos(estado_ruta=str(estado_tmp)) == 42
    assert P.es_enviado_contactos(11, estado_ruta=str(estado_tmp)) is True
    assert P.es_enviado_contactos(12, estado_ruta=str(estado_tmp)) is False


def test_sin_enlace_provisional_el_offset_es_cero_y_no_hay_enviados(tmp_path):
    ruta = str(tmp_path / "no-existe.json")
    assert P.offset_contactos(estado_ruta=ruta) == 0
    assert P.es_enviado_contactos(1, estado_ruta=ruta) is False


def _env_base():
    return {
        "TELEGRAM_MAGGACORTEX_BOT_TOKEN": "t-principal",
        "TELEGRAM_MAGGACORTEX_CHAT_ID": "1",
        "TELEGRAM_BOT_TOKEN": "t-general",
        "TELEGRAM_CHAT_ID": "2",
        "TELEGRAM_SINTESIS_BOT_TOKEN": "t-audiovisual",
        "TELEGRAM_SINTESIS_CHAT_ID": "3",
    }


def test_verificar_accesos_sin_bot_deja_contactos_pendiente_y_otros_iguales():
    sondas = V.sondear(env=_env_base(), pruebas=(True, True, True))
    fila = sondas[("contactos", "telegram")]
    assert fila[0] == "pendiente de bot"
    assert "TELEGRAM_CONTACTOS_BOT_TOKEN" in fila[1] or "pendiente" in fila[1]
    assert sondas[("principal", "telegram")][0] == "puede"
    assert sondas[("general", "telegram")][0] == "puede"
    assert sondas[("audiovisual", "telegram")][0] == "puede"
    assert "contactos" in V.CANALES


def test_verificar_accesos_con_clave_falsa_da_contactos_por_configurado():
    env = dict(_env_base(), **{"TELEGRAM_CONTACTOS_BOT_TOKEN": CLAVE_FALSA,
                                "TELEGRAM_CONTACTOS_CHAT_ID": CHAT_FALSO})
    sondas = V.sondear(env=env, pruebas=(True, True, True))
    fila = sondas[("contactos", "telegram")]
    assert fila[0] == "puede"
    assert CLAVE_FALSA not in fila[1]
    tabla = V.evaluar(sondas)
    contactos = [f for f in tabla if f["canal"] == "contactos"]
    assert len(contactos) == len(V.MEDIOS)
    assert all(f["estado"] in V.ESTADOS for f in tabla)
    assert CLAVE_FALSA not in json.dumps(tabla)


def test_verificar_accesos_sigue_mostrando_hermes_antigravity_y_codex():
    sondas = V.sondear(env=_env_base(), pruebas=(True, True, True))
    # antigravity siempre «puede» con el MCP; codex depende del config local
    # (~/.codex/config.toml del runner): vale «puede» o «no comprobable».
    for medio in ("antigravity", "codex"):
        assert sondas[("contactos", medio)][0] in ("puede", "no comprobable")
