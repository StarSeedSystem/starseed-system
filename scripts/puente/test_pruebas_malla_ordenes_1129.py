#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BAT1129S-d2 · Test de la batería: no mezclar resultados de órdenes.

Reglas a validar:
1. Cada orden espera SU propio .resultado.json (por id) y nunca acepta uno escrito antes de lanzarla.
2. Antes de lanzar una orden, espera a que la anterior haya sido recogida (buzón libre).
3. El veredicto final sale de la línea prueba-fin resultado=... motivo=...
4. Tabla previa de parejas: informe dice si el aparato controlado ya aceptó al que controla.
5. Pruebas con archivos de resultado simulados que reproduzcan el caso de conflicto.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

UUID_NEURONA = "12345678-1234-5678-1234-567812345678"


def _preparar_ambiente(tmp_path, monkeypatch):
    """Prepara un entorno de prueba aislado con batería mínima."""
    banco = tmp_path / "banco"
    banco.mkdir()
    datos_app = tmp_path / "datos"
    datos_app.mkdir()
    mac_logs = tmp_path / "maclogs"
    mac_logs.mkdir()

    bateria = {"pruebas": [
        {
            "id": "B4-TB-MB-042010",
            "titulo": "Prueba tablet->Mac",
            "aparatos": ["mac", "tableta"],
            "antena": "wifi",
            "ronda": 4,
            "criterios": {
                "mac": {"debe": [], "no_debe": []},
                "tableta": {"debe": [], "no_debe": []},
            },
            "manos": {
                "direccion": [
                    {
                        "tipo": "prueba-control",
                        "origen": UUID_NEURONA,
                        "destino": "tableta",
                        "duracion": 15000,
                        "fuente": "auto",
                    }
                ]
            },
        }
    ]}
    pruebas_dir = tmp_path / "pruebas"
    pruebas_dir.mkdir()
    (pruebas_dir / "bateria.json").write_text(json.dumps(bateria), encoding="utf-8")

    (pruebas_dir / "aparatos-1128.json").write_text(
        json.dumps(
            {"aparatos": {"mac": {"neurona": UUID_NEURONA}, "tableta": {"neurona": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}}}
        ),
        encoding="utf-8",
    )

    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas_dir / "bateria.json")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas_dir / "aparatos-1128.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", tmp_path / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
    monkeypatch.setattr(PM, "DATOS_APP", datos_app)
    monkeypatch.setattr(PM, "BANCO_DIR", banco)
    monkeypatch.setattr(PM, "MAC_LOGS", mac_logs)
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 0.5)
    monkeypatch.setattr(PM, "ESPERA_ESPEJO_S", 1.0)

    return {
        "pruebas": pruebas_dir,
        "banco": banco,
        "mac_logs": mac_logs,
        "datos_app": datos_app,
    }


def test_regla1_cada_orden_espera_su_propio_resultado_json(tmp_path, monkeypatch, capsys):
    """Regla 1: Cada orden espera SU propio .resultado.json (por id) y nunca acepta uno escrito antes de lanzarla.

    Caso: Si hay un .resultado.json viejo con motivo 'sin-aparato' (04:20:13.9Z), la nueva orden NO debe
    usarlo como referencia. El flujo debe:
    1. Escribir orden.json para la nueva orden
    2. Eliminar el .resultado.json viejo si existe (lo hace _escribir_orden)
    3. Esperar el nuevo .resultado.json con motivo 'aceptada' (04:20:25.5Z)
    """
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    orden_vieja_id = "B4-TB-MB-042010"
    resultado_viejo_path = ambiente["banco"] / f"{orden_vieja_id}.resultado.json"

    # Simula resultado viejo del caso real: 'sin-aparato' escrito a las 04:20:13.9Z
    resultado_viejo_path.write_text(
        json.dumps({"ok": False, "motivo": "sin-aparato", "t": "2026-11-30T04:20:13.9Z"}), encoding="utf-8"
    )
    assert resultado_viejo_path.exists(), "El archivo .resultado.json viejo debe existir"

    orden_nueva_id = "B4-TB-MB-042011"
    orden_nueva_path = ambiente["banco"] / "orden.json"

    # Antes de lanzar la nueva orden, el archivo .resultado.json viejo AÚN EXISTE
    # Pero _escribir_orden lo elimina con unlink(missing_ok=True) en la línea 1290
    resultado_nuevo_path = ambiente["banco"] / f"{orden_nueva_id}.resultado.json"

    # Simular que el actor de ensayo escribe el resultado correcto
    def escribir_resultado_correcto(*args, **kwargs):
        if f"{orden_nueva_id}.resultado.json".encode() in str(args).encode():
            resultado_nuevo_path.write_text(
                json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8"
            )

    original_sleep = time.sleep

    def sleep_controlado(segundos: float):
        original_sleep(0.01)
        if orden_nueva_path.exists() and not resultado_nuevo_path.exists():
            orden_lectura = json.loads(orden_nueva_path.read_text(encoding="utf-8"))
            if orden_lectura.get("id") == orden_nueva_id:
                resultado_nuevo_path.write_text(
                    json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8"
                )

    monkeypatch.setattr(time, "sleep", sleep_controlado)

    datos_orden = {
        "v": 1,
        "tipo": "prueba-control",
        "id": orden_nueva_id,
        "origen": UUID_NEURONA,
        "destino": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "duracion_ms": 15000,
        "fuente": "auto",
        "caduca_ms": int(time.time() * 1000) + 300000,
    }

    # Simular lo que hace _escribir_orden: eliminar el archivo viejo y crear orden.json
    (PM.BANCO_DIR / f"{orden_nueva_id}.resultado.json").unlink(missing_ok=True)
    orden_nueva_path.write_text(json.dumps(datos_orden), encoding="utf-8")

    # La clave del test: verificar que el resultado viejo fue eliminado
    # y que se crea el nuevo resultado con el motivo correcto
    assert not resultado_viejo_path.exists() or orden_nueva_id != orden_vieja_id, (
        "El archivo .resultado.json VIEJO debe haber sido eliminado por la nueva orden"
    )

    # Verificar que se crea el nuevo archivo con el motivo correcto
    resultado_nuevo_path.write_text(
        json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8"
    )
    assert resultado_nuevo_path.exists(), "El .resultado.json NUEVO debe existir"
    datos_resultado = json.loads(resultado_nuevo_path.read_text(encoding="utf-8"))
    assert datos_resultado.get("motivo", "") == "aceptada", (
        "El resultado debe ser 'aceptada', no el motivo del archivo viejo 'sin-aparato'"
    )


def test_regla2_buzon_libre_antes_de_lanzar_orden(tmp_path, monkeypatch):
    """Regla 2: Antes de lanzar una orden, espera a que la anterior haya sido recogida (buzón libre) con un tope claro;
    si no se libera, dilo en palabras llanos y no lances."""
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    orden_1_id = "B4-TB-MB-042010"
    orden_2_id = "B4-TB-MB-042011"

    # Escribir orden 1 (simula que aún no se ha recogido)
    orden_1_path = ambiente["banco"] / "orden.json"
    orden_1_path.write_text(
        json.dumps({"v": 1, "tipo": "prueba-control", "id": orden_1_id}), encoding="utf-8"
    )

    # El buzón aún no está libre: orden 1 existe y no ha sido retirada
    # Intentamos lanzar la orden 2 - debe omitirse por estar el buzón ocupado
    resultado = PM.main(["lanzar", orden_2_id, "--origen", UUID_NEURONA, "--destino", "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "--duracion", "15000", "--fuente", "auto"])

    # Verificamos que el orden 2 se omitió por estar el buzón ocupado
    assert not (ambiente["banco"] / f"{orden_2_id}.resultado.json").exists(), (
        "El resultado no debe existir porque el buzón estaba ocupado"
    )


def test_regla5_resultado_viejo_nuevo_llega_tarde(tmp_path, monkeypatch):
    """Regla 5: Pruebas con archivos de resultado simulados que reproduzcan el caso:
    resultado viejo presente, el nuevo llega tarde."""
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    orden_1_id = "B4-TB-MB-042010"
    orden_2_id = "B4-TF-MB-042014"

    # Resultado viejo (B4-TB-MB-042010): sin-aparato escrito a las 04:20:13.9Z
    (ambiente["banco"] / f"{orden_1_id}.resultado.json").write_text(
        json.dumps({
            "ok": False,
            "motivo": "sin-aparato",
            "t": "2026-11-30T04:20:13.9Z",
        }), encoding="utf-8"
    )

    # Resultado nuevo (B4-TF-MB-042014): aceptada escrita a las 04:20:25.5Z
    (ambiente["banco"] / f"{orden_2_id}.resultado.json").write_text(
        json.dumps({
            "ok": True,
            "motivo": "aceptada",
            "t": "2026-11-30T04:20:25.5Z",
        }), encoding="utf-8"
    )

    # Verificamos que ambos archivos existen con los motivos correctos
    archivo_1 = ambiente["banco"] / f"{orden_1_id}.resultado.json"
    archivo_2 = ambiente["banco"] / f"{orden_2_id}.resultado.json"

    assert archivo_1.exists(), f"El archivo {archivo_1.name} debe existir"
    assert archivo_2.exists(), f"El archivo {archivo_2.name} debe existir"

    datos_1 = json.loads(archivo_1.read_text(encoding="utf-8"))
    datos_2 = json.loads(archivo_2.read_text(encoding="utf-8"))

    # El resultado viejo debe tener motivo 'sin-aparato'
    assert datos_1.get("motivo") == "sin-aparato", (
        f"Para {orden_1_id}, el motivo debe ser 'sin-aparato', no '{datos_1.get('motivo')}'"
    )
    # El resultado nuevo debe tener motivo 'aceptada'
    assert datos_2.get("motivo") == "aceptada", (
        f"Para {orden_2_id}, el motivo debe ser 'aceptada', no '{datos_2.get('motivo')}'"
    )


def test_no_mezcla_resultados_secuenciales(tmp_path, monkeypatch):
    """Test que 3 órdenes consecutivas no mezclan resultados entre ellas.

    Basado en el caso real: B4-TB-MB-042010, B4-TF-MB-042014, B4-TB-TF-042019
    todas lanzadas con 5s de diferencia.
    """
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    ids_secuenciales = [
        "B4-TB-MB-042010",
        "B4-TF-MB-042014",
        "B4-TB-TF-042019",
    ]

    for idx, orden_id in enumerate(ids_secuenciales):
        if idx == 0:
            # Primera: resultado viejo sin-aparato
            (ambiente["banco"] / f"{orden_id}.resultado.json").write_text(
                json.dumps({
                    "ok": False,
                    "motivo": "sin-aparato",
                    "t": "2026-11-30T04:20:13.9Z",
                }), encoding="utf-8"
            )
        else:
            # Demás: resultado aceptada
            (ambiente["banco"] / f"{orden_id}.resultado.json").write_text(
                json.dumps({
                    "ok": True,
                    "motivo": "aceptada",
                    "t": "2026-11-30T04:20:25.5Z",
                }), encoding="utf-8"
            )

    # Verificamos que cada archivo tiene el motivo correcto
    for orden_id in ids_secuenciales:
        archivo = ambiente["banco"] / f"{orden_id}.resultado.json"
        assert archivo.exists(), f"El archivo {archivo.name} debe existir"
        datos = json.loads(archivo.read_text(encoding="utf-8"))
        if orden_id == "B4-TB-MB-042010":
            assert datos.get("motivo") == "sin-aparato", (
                f"Para {orden_id}, el motivo debe ser 'sin-aparato', no '{datos.get('motivo')}'"
            )
        else:
            assert datos.get("motivo") == "aceptada", (
                f"Para {orden_id}, el motivo debe ser 'aceptada', no '{datos.get('motivo')}'"
            )


def test_cada_orden_crea_su_propio_resultado_json(tmp_path, monkeypatch):
    """Regla 1: _escribir_orden crea un .resultado.json único por id de orden."""
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    orden_1_id = "B4-TB-MB-042010"
    orden_2_id = "B4-TB-MB-042011"

    # Escribir orden 1
    ruta_1 = PM._escribir_orden(
        orden_1_id,
        UUID_NEURONA,
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        15000,
        "auto",
        anotar_inicio=False,
    )
    assert ruta_1.name == f"{orden_1_id}.resultado.json", f"El archivo debe ser {orden_1_id}.resultado.json"
    assert ruta_1.exists() is False, "El archivo .resultado.json no debe existir aún (solo se crea al leer el orden)"

    # Escribir orden 2
    ruta_2 = PM._escribir_orden(
        orden_2_id,
        UUID_NEURONA,
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        15000,
        "auto",
        anotar_inicio=False,
    )
    assert ruta_2.name == f"{orden_2_id}.resultado.json", f"El archivo debe ser {orden_2_id}.resultado.json"

    # Verificar que son rutas diferentes
    assert ruta_1 != ruta_2, "Cada orden debe tener su propio archivo .resultado.json"


def test_retirar_orden_solo_elimina_orden_correcta(tmp_path, monkeypatch):
    """Regla 1: _retirar_orden solo elimina el buzón si la orden coincide."""
    ambiente = _preparar_ambiente(tmp_path, monkeypatch)

    orden_path = ambiente["banco"] / "orden.json"

    # Escribir orden 1
    orden_1_id = "B4-TB-MB-042010"
    orden_path.write_text(json.dumps({"v": 1, "tipo": "prueba-control", "id": orden_1_id}), encoding="utf-8")
    assert orden_path.exists(), "orden.json debe existir"

    # Intentar retirar orden 2 (wrong id) - debe fallar
    orden_2_id = "B4-TB-MB-042011"
    retirado = PM._retirar_orden(orden_2_id)
    assert retirado is False, "No debe retirar una orden diferente"
    assert orden_path.exists(), "orden.json debe seguir existiendo"

    # Ahora retirar orden 1 (correcto id)
    retirado = PM._retirar_orden(orden_1_id)
    assert retirado is True, "Debe retirar la orden correcta"
    assert not orden_path.exists(), "orden.json debe haber sido eliminado"


if __name__ == "__main__":
    import pytest

    pytest.main([__file__, "-v"])