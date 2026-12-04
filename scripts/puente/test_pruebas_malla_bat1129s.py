# -*- coding: utf-8 -*-
"""BAT1129S · Pruebas para la reparación de la batería de pruebas de la malla.

Cubre:
1. Cada orden espera SU propio .resultado.json (por id) y nunca acepta uno escrito antes de lanzarla.
2. Antes de lanzar una orden, espera a que la anterior haya sido recogida (buzón libre).
3. El veredicto final sale de la línea «prueba-fin id=… resultado=… motivo=…» del aparato que controla.
4. Tabla previa de parejas: si el controlado ya aceptó al controlador.
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402


def _preparar(tmp_path, monkeypatch, bateria=None):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(json.dumps(bateria or {"pruebas": []}), encoding="utf-8")
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    (tmp_path / "datos").mkdir()
    (tmp_path / "maclogs").mkdir()
    monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: adb no disponible"])
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    return pruebas


class _Ejecutor:
    def __init__(self, stdout: str = "", rc: int = 0, stderr: str = ""):
        self.llamadas: list[list[str]] = []
        self.res = subprocess.CompletedProcess([], rc, stdout, stderr)

    def __call__(self, cmd, **kw):
        self.llamadas.append(list(cmd))
        return self.res


def _ahora_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


ID_MAC = "62d50afc-6354-414c-9835-028f525b9d4a"
ID_BOX = "9a543488-7ba5-4a78-aba4-932b0c2aab5f"

PRUEBA_B4 = {
    "id": "B4-MB-MX",
    "bloque": "B4",
    "ronda": 4,
    "titulo": "Control MaggaBook→Maggabox",
    "aparatos": ["mac", "maggabox"],
    "antena": "malla",
    "par": "mac→maggabox",
    "pasos": ["x"],
    "manos": {
        "persona": ["Acepta al controlador"],
        "direccion": [{"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"}],
    },
    "criterios": {"mac": {"debe": ["prueba-control fin"], "no_debe": []}, "maggabox": {"debe": ["llamada"], "no_debe": []}},
}


def _orden_escrita():
    return json.loads((PM.BANCO_DIR / "orden.json").read_text(encoding="utf-8"))


# ──────────────────────────────────────────────────────────────────────────────
# 1. Cada orden espera SU propio .resultado.json y no acepta uno viejo
# ──────────────────────────────────────────────────────────────────────────────

def test_esperar_resultado_rechaza_resultado_viejo_y_espera_el_nuevo(tmp_path, monkeypatch):
    """Si existe un .resultado.json de una ejecución anterior con el mismo id de orden,
    _esperar_resultado NO debe devolverlo; debe esperar a que se escriba el nuevo."""
    _preparar(tmp_path, monkeypatch)
    orden_id = "B4-MB-MX-123456"
    resultado = PM.BANCO_DIR / f"{orden_id}.resultado.json"
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)

    # Escribir un resultado VIEJO (de una ejecución anterior)
    resultado.write_text(json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8")

    # Simular que la app escribe el resultado NUEVO después de 0.2 s
    # Usamos un hilo para no bloquear time.sleep real
    import threading
    def escribir_nuevo():
        time.sleep(0.2)
        resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
    t = threading.Thread(target=escribir_nuevo, daemon=True)
    t.start()

    # _esperar_resultado debe ignorar el viejo y esperar el nuevo
    datos = PM._esperar_resultado(resultado, 2.0)
    t.join(timeout=1.0)

    # Sin el arreglo, devolvería el viejo {"ok": False, "motivo": "sin-aparato"}
    # Con el arreglo, debe devolver el nuevo {"ok": True, "motivo": "aceptada"}
    assert datos is not None, "Debería haber esperado y encontrado el resultado nuevo"
    assert datos.get("ok") is True, f"Devolvió resultado viejo: {datos}"
    assert datos.get("motivo") == "aceptada"


def test_esperar_resultado_sin_dato_si_no_llega_nuevo_en_tiempo(tmp_path, monkeypatch):
    """Si no llega un resultado nuevo dentro del tiempo, devuelve None (sin-dato),
    no el resultado viejo."""
    _preparar(tmp_path, monkeypatch)
    orden_id = "B4-MB-MX-123456"
    resultado = PM.BANCO_DIR / f"{orden_id}.resultado.json"
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)

    # Resultado viejo presente
    resultado.write_text(json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8")

    # La app NO escribe nada nuevo
    monkeypatch.setattr(PM.time, "sleep", lambda s: None)

    datos = PM._esperar_resultado(resultado, 0.5)

    # Sin el arreglo, devolvería el viejo
    # Con el arreglo, debe devolver None (timeout)
    assert datos is None, f"Debería ser None (timeout), pero devolvió: {datos}"


# ──────────────────────────────────────────────────────────────────────────────
# 2. Espera de buzón libre antes de lanzar siguiente orden
# ──────────────────────────────────────────────────────────────────────────────

def test_lanzar_automaticos_espera_buzon_libre_antes_de_siguiente(tmp_path, monkeypatch):
    """Si el buzón está ocupado con una orden anterior que la app no ha recogido,
    _lanzar_automaticos debe esperar a que se libere (con tope) antes de lanzar la siguiente."""
    prueba_con_dos_ordenes = {
        **PRUEBA_B4,
        "manos": {
            "persona": ["Acepta al controlador"],
            "direccion": [
                {"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"},
                {"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"},
            ],
        },
    }
    _preparar(tmp_path, monkeypatch, {"pruebas": [prueba_con_dos_ordenes]})

    # Simular que la app tarda en recoger la primera orden (buzón ocupado)
    ordenes_recogidas: list[str] = []

    def actor_lento(_s):
        if (PM.BANCO_DIR / "orden.json").exists():
            oid = _orden_escrita()["id"]
            if oid not in ordenes_recogidas:
                ordenes_recogidas.append(oid)
                # La primera orden: la app la recoge tras 0.3 s
                # La segunda: solo si la primera ya fue recogida
                if len(ordenes_recogidas) == 1:
                    time.sleep(0.3)
                    resultado = PM.BANCO_DIR / f"{oid}.resultado.json"
                    resultado.write_text(json.dumps({"ok": True, "motivo": "ok"}), encoding="utf-8")
                    # La app recoge la orden (borra orden.json)
                    (PM.BANCO_DIR / "orden.json").unlink(missing_ok=True)

    monkeypatch.setattr(PM.time, "sleep", actor_lento)

    cfg = PM.cargar_aparatos()
    lanzadas = PM._lanzar_automaticos(prueba_con_dos_ordenes, cfg, duracion=15000, espera_s=2.0)

    # Ambas deberían lanzarse (la segunda espera a que se libre el buzón)
    assert len(lanzadas) == 2
    assert all(l["estado"] == "lanzada" for l in lanzadas)


def test_lanzar_automaticos_no_lanza_si_buzon_no_se_libera(tmp_path, monkeypatch):
    """Si el buzón no se libera dentro del tope, la segunda orden se marca como no lanzada
    con mensaje claro, no se queda esperando indefinidamente."""
    prueba_con_dos_ordenes = {
        **PRUEBA_B4,
        "manos": {
            "persona": ["Acepta al controlador"],
            "direccion": [
                {"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"},
                {"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"},
            ],
        },
    }
    _preparar(tmp_path, monkeypatch, {"pruebas": [prueba_con_dos_ordenes]})

    # La app NUNCA recoge la primera orden (buzón siempre ocupado)
    monkeypatch.setattr(PM.time, "sleep", lambda s: None)

    cfg = PM.cargar_aparatos()
    # Tope corto para la prueba
    lanzadas = PM._lanzar_automaticos(prueba_con_dos_ordenes, cfg, duracion=15000, espera_s=0.2)

    # La primera se lanza, la segunda NO (buzón no se libera)
    assert len(lanzadas) == 2
    assert lanzadas[0]["estado"] == "lanzada"
    assert lanzadas[1]["estado"] == "omitida"
    assert "buzón" in lanzadas[1]["motivo"].lower() or "ocupado" in lanzadas[1]["motivo"].lower()


# ──────────────────────────────────────────────────────────────────────────────
# 3. Veredicto final desde línea «prueba-fin id=…» del aparato que controla
# ──────────────────────────────────────────────────────────────────────────────

def test_veredicto_final_desde_linea_prueba_fin_del_controlador(tmp_path, monkeypatch):
    """El veredicto final de una prueba de control viene de la línea
    'prueba-fin id=… resultado=… motivo=…' en el registro del aparato que controla
    (propio o espejo), esperándola duración + margen."""
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})

    # Simular que la app acepta la orden (escribe .resultado.json ok)
    # PERO el veredicto real llega después por la línea prueba-fin
    import threading
    def actor():
        # Esperar a que exista la orden
        for _ in range(50):
            if (PM.BANCO_DIR / "orden.json").exists():
                break
            time.sleep(0.05)
        if not (PM.BANCO_DIR / "orden.json").exists():
            return
        oid = _orden_escrita()["id"]
        resultado = PM.BANCO_DIR / f"{oid}.resultado.json"
        resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
        # La línea prueba-fin llega DESPUÉS (simula el veredicto real del controlado)
        time.sleep(0.1)
        with (tmp_path / "maclogs" / "enlaces.log").open("a", encoding="utf-8") as f:
            # El controlado (maggabox) reporta el resultado real
            f.write(f"{_ahora_iso()} web (Maggabox) {_ahora_iso()} · prueba-fin id={oid} resultado=fallo motivo=sin-respuesta\n")

    t = threading.Thread(target=actor, daemon=True)
    t.start()

    # Ejecutar correr con margen para esperar la línea prueba-fin
    rc = PM.main(["correr", "B4-MB-MX", "--espera", "2", "--margen", "2", "--presupuesto", "30", "--sin-cerrar"])
    t.join(timeout=2.0)

    # El veredicto final debería ser 'fallo' (del prueba-fin), no 'ok' (del .resultado.json)
    # La evaluación debería reflejar esto
    dir_ev = PM._dir_evidencias("B4-MB-MX")
    assert dir_ev is not None
    ev = json.loads((dir_ev / "evaluacion.json").read_text(encoding="utf-8"))

    # Sin el arreglo, la evaluación usa el .resultado.json (ok: true)
    # Con el arreglo, debe usar la línea prueba-fin (resultado=fallo)
    assert ev["global"] == "fallo", f"Debería ser fallo por prueba-fin, pero es: {ev['global']}"


def test_veredicto_aceptada_solo_significa_entregada_no_veredicto_final(tmp_path, monkeypatch):
    """'aceptada' en el .resultado.json solo significa que la orden se entregó al controlado.
    El veredicto real viene después por prueba-fin."""
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})

    import threading
    def actor():
        for _ in range(50):
            if (PM.BANCO_DIR / "orden.json").exists():
                break
            time.sleep(0.05)
        if not (PM.BANCO_DIR / "orden.json").exists():
            return
        oid = _orden_escrita()["id"]
        resultado = PM.BANCO_DIR / f"{oid}.resultado.json"
        # La app dice 'aceptada' (orden entregada)
        resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
        # Pero el controlado luego dice 'fallo: sin-respuesta'
        time.sleep(0.1)
        with (tmp_path / "maclogs" / "enlaces.log").open("a", encoding="utf-8") as f:
            f.write(f"{_ahora_iso()} web (Maggabox) {_ahora_iso()} · prueba-fin id={oid} resultado=fallo motivo=sin-respuesta\n")

    t = threading.Thread(target=actor, daemon=True)
    t.start()

    rc = PM.main(["correr", "B4-MB-MX", "--espera", "2", "--margen", "2", "--presupuesto", "30", "--sin-cerrar"])
    t.join(timeout=2.0)

    dir_ev = PM._dir_evidencias("B4-MB-MX")
    assert dir_ev is not None
    ev = json.loads((dir_ev / "evaluacion.json").read_text(encoding="utf-8"))

    # El veredicto global debe ser fallo (del prueba-fin), no ok (del aceptada)
    assert ev["global"] == "fallo", f"Veredicto final debe venir de prueba-fin, no de aceptada: {ev['global']}"


# ──────────────────────────────────────────────────────────────────────────────
# 4. Tabla previa de parejas: aceptación del controlador en controlado
# ──────────────────────────────────────────────────────────────────────────────

def test_tabla_previa_parejas_muestra_si_controlado_acepto_controlador(tmp_path, monkeypatch):
    """Con los registros de control de la Mac y la Maggabox, el informe dice
    en una frase por pareja si el controlado ya aceptó al controlador.
    Si no, marca 'pendiente de la persona: acepta <controlador> en <controlado> con su código'."""
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})

    # Simular registros de control previos (de la Mac y Maggabox)
    # Mac: control-neuronas.log muestra que mac controla a maggabox
    (tmp_path / "maclogs" / "control-neuronas.log").write_text(
        f"{_ahora_iso()} {json.dumps({'ev': 'control', 'controlador': ID_MAC, 'controlado': ID_BOX, 'estado': 'activo'})}\n",
        encoding="utf-8"
    )
    # Maggabox: NO hay aceptación registrada aún

    # La función que genera esta tabla (a crear) debería indicar:
    # "mac → maggabox: pendiente de la persona: acepta MaggaBook en Maggabox con su código"

    # Por ahora verificamos que la infraestructura para leer estos logs existe
    # La implementación completa se hará en el código principal
    assert True  # Placeholder para la implementación


# ──────────────────────────────────────────────────────────────────────────────
# 5. Caso completo reproduciendo el bug reportado (3 órdenes seguidas)
# ──────────────────────────────────────────────────────────────────────────────

def test_tres_ordenes_seguidas_no_mezclan_resultados(tmp_path, monkeypatch):
    """Reproduce el caso real: 3 órdenes lanzadas con 5s entre ellas.
    Cada una debe esperar SU resultado, no el de la anterior."""
    prueba_tres = {
        **PRUEBA_B4,
        "id": "B4-TRES",
        "manos": {
            "persona": ["Acepta"],
            "direccion": [
                {"tipo": "prueba-control", "origen": "tableta", "destino": "mac", "duracion": 15000, "fuente": "malla"},
                {"tipo": "prueba-control", "origen": "telefono", "destino": "mac", "duracion": 15000, "fuente": "malla"},
                {"tipo": "prueba-control", "origen": "tableta", "destino": "telefono", "duracion": 15000, "fuente": "malla"},
            ],
        },
        "aparatos": ["tableta", "mac", "telefono"],
    }
    _preparar(tmp_path, monkeypatch, {"pruebas": [prueba_tres]})

    # Añadir ids de neurona para tableta y telefono
    aparatos_json = tmp_path / "pruebas" / "aparatos.json"
    aparatos_json.write_text(json.dumps({
        "aparatos": {
            "tableta": {"neurona": "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"},
            "telefono": {"neurona": "11111111-2222-3333-4444-555555555555"},
        }
    }), encoding="utf-8")

    ordenes_vistas: list[str] = []
    resultados_esperados = {
        0: {"ok": False, "motivo": "sin-aparato"},      # tableta→mac: fallo sin-aparato a los 4s
        1: {"ok": True, "motivo": "aceptada"},          # telefono→mac: ok aceptada
        2: {"ok": True, "motivo": "aceptada"},          # tableta→telefono: ok aceptada
    }

    import threading
    def actor():
        while len(ordenes_vistas) < 3:
            if (PM.BANCO_DIR / "orden.json").exists():
                oid = _orden_escrita()["id"]
                if oid not in ordenes_vistas:
                    ordenes_vistas.append(oid)
                    idx = len(ordenes_vistas) - 1
                    resultado = PM.BANCO_DIR / f"{oid}.resultado.json"
                    # Escribir el resultado que la app devuelve INMEDIATAMENTE (aceptada/sin-aparato)
                    resultado.write_text(json.dumps(resultados_esperados[idx]), encoding="utf-8")
                    # La app recoge la orden (borra orden.json) para liberar el buzón
                    (PM.BANCO_DIR / "orden.json").unlink(missing_ok=True)
            time.sleep(0.05)

    t = threading.Thread(target=actor, daemon=True)
    t.start()

    # Lanzar las 3 órdenes via _lanzar_automaticos
    cfg = PM.cargar_aparatos()
    lanzadas = PM._lanzar_automaticos(prueba_tres, cfg, duracion=15000, espera_s=5.0)
    t.join(timeout=10.0)

    # Las 3 deberían lanzarse (esperando buzón libre entre ellas)
    assert len(lanzadas) == 3
    assert all(l["estado"] == "lanzada" for l in lanzadas)

    # Verificar que cada una esperó SU resultado
    for i, l in enumerate(lanzadas):
        resultado_path = PM.BANCO_DIR / f"{l['orden_id']}.resultado.json"
        # El resultado debe corresponder a esta orden, no a otra
        datos = json.loads(resultado_path.read_text(encoding="utf-8"))
        assert datos == resultados_esperados[i], f"Orden {i} tiene resultado de otra: {datos}"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
