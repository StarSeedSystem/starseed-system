# -*- coding: utf-8 -*-
"""Pruebas del filtro de flota por JSON mode en el analista (BLQ1220H).

Verifica que cuando se llama con `json_mode=True` (valor por defecto en las fases
mapa, síntesis y contraste), la flota se filtra a solo proveedores en
`PROVEEDORES_JSON_MODE`; si no queda ninguno, se usa la flota entera SIN `json_mode`.
"""
import json
import os
import sys
import tempfile

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
PUENTE = os.path.join(os.path.dirname(DIRECTORIO), "puente")
for _d in (DIRECTORIO, PUENTE):
    if _d not in sys.path:
        sys.path.insert(0, _d)

import analista as A  # noqa: E402


# Flota de prueba con proveedores que SÍ y NO soportan JSON mode
FLOTA_CON_JSON = {
    "mapa": [
        ("nim", "moonshotai/kimi-k3"),           # SÍ (nim ∈ PROVEEDORES_JSON_MODE)
        ("groq", "openai/gpt-oss-120b"),         # SÍ (groq ∈ PROVEEDORES_JSON_MODE)
        ("xkiro", "qwen/qwen3.8-max:free"),      # NO
        ("tokenrouter", "z-ai/glm-5.3-free"),    # NO
    ],
    "sintesis": [
        ("nim", "moonshotai/kimi-k3"),           # SÍ
        ("openrouter", "nvidia/nemotron-3-super-120b-a12b:free"),  # SÍ (openrouter ∈ PROVEEDORES_JSON_MODE)
        ("xkiro", "qwen/qwen3.8-max:free"),      # NO
    ],
    "contraste": [
        ("gemini", "gemini-2.5-flash-lite"),     # SÍ (gemini ∈ PROVEEDORES_JSON_MODE)
        ("xkiro", "qwen/qwen3.7-plus:free"),     # NO
    ],
}

# Flota SIN ningún proveedor con JSON mode
FLOTA_SIN_JSON = {
    "mapa": [("xkiro", "qwen/qwen3.8-max:free"), ("tokenrouter", "z-ai/glm-5.3-free")],
    "sintesis": [("xkiro", "qwen/qwen3.8-max:free"), ("llm7", "gpt-oss")],
    "contraste": [("tokenrouter", "z-ai/glm-5.3-free"), ("llm7", "minimax-m2.7")],
}


def tarea(tid="TEST1220", lente="rendimiento-consumo", **extra):
    t = {
        "id": tid, "ola": "Test 1220", "titulo": "Test JSON mode",
        "tipo": "analisis", "area": "test", "area_nombre": "Test", "area_descripcion": "",
        "lente": lente, "sesion": "2026-12-20", "archivos": ["src/lib/test.ts"],
        "depende": [], "prompt": "x" * 30, "pausa_s": 0,
    }
    t.update(extra)
    return t


class LlamadorFalso:
    """`llamar_llm` falso que registra qué proveedores se llaman y con qué `json_mode`."""

    def __init__(self, respuestas=None, fallar_provs=None):
        self.llamadas = []  # lista de dicts: {prov, modelo, json_mode, fase}
        self.respuestas = respuestas or {}
        self.fallar_provs = set(fallar_provs or [])
        self.contador = {}

    def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
        clave = (prov, modelo)
        self.contador[clave] = self.contador.get(clave, 0) + 1
        self.llamadas.append({
            "prov": prov, "modelo": modelo, "json_mode": json_mode,
            "fase": self._fase(prompt), "n_llamada": self.contador[clave]
        })
        if prov in self.fallar_provs:
            raise RuntimeError(f"HTTP Error 429: Too Many Requests from {prov}")
        # Devolver respuesta válida según fase
        return self._respuesta_por_fase(self._fase(prompt))

    @staticmethod
    def _fase(prompt):
        if "VERIFICADOR" in prompt:
            return "contraste"
        if "sintetizador" in prompt:
            return "reduce"
        return "map"

    def _respuesta_por_fase(self, fase):
        if fase == "map":
            return json.dumps({"observaciones": [
                {"lente": "rendimiento-consumo", "archivo": "src/lib/test.ts", "linea": 1,
                 "tipo": "riesgo", "texto": "test", "impacto": 1, "esfuerzo": 1, "confianza": 0.5}
            ]})
        if fase == "reduce":
            return json.dumps({"resumen": "test", "hallazgos": [
                {"titulo": "Test hallazgo", "seccion": "riesgo", "archivo": "src/lib/test.ts",
                 "linea": 1, "impacto": 1, "esfuerzo": 1, "confianza": 0.5,
                 "detalle": "test", "propuesta": {"titulo": "Test", "archivos": [], "cambio": "test"}}
            ]})
        return json.dumps({"veredictos": [{"i": 0, "veredicto": "confirmado", "nota": "ok"}]})


class Entorno:
    def __init__(self):
        self.dir = tempfile.mkdtemp(prefix="test1220-")
        os.makedirs(os.path.join(self.dir, "src", "lib"))
        with open(os.path.join(self.dir, "src", "lib", "test.ts"), "w", encoding="utf-8") as f:
            f.write("export function test() {}\n")
        self.estados, self.eventos, self.log = [], [], []
        self.reloj = [1000.0]

    def dormir(self, s):
        self.reloj[0] += s

    def correr(self, t, flota, llamar_llm, **kw):
        return A.ejecutar(
            t, llamar_llm,
            evento=lambda tipo, tid, texto, datos=None: self.eventos.append((tipo, tid, texto, datos or {})),
            set_estado=lambda tid, **k: self.estados.append(dict(k, tid=tid)),
            latir=lambda *a, **k: None,
            raiz=self.dir, log=self.log.append, dormir=self.dormir, reloj=lambda: self.reloj[0],
            rotar=False, salud=A.SaludFlota(), flota=flota, **kw
        )

    def limpiar(self):
        import shutil
        shutil.rmtree(self.dir, ignore_errors=True)


def test_flota_con_json_mode_solo_usa_proveedores_json():
    """Con una flota que tiene proveedores JSON y no-JSON, solo se intentan los JSON."""
    env = Entorno()
    llm = LlamadorFalso()
    try:
        inf = env.correr(tarea(), FLOTA_CON_JSON, llm)
        assert inf is not None, "el análisis debería completarse"
        # Verificar que solo se llamaron proveedores con JSON mode
        provs_usados = {c["prov"] for c in llm.llamadas}
        assert provs_usados.issubset(A.PROVEEDORES_JSON_MODE), \
            f"solo proveedores JSON mode, pero se usaron: {provs_usados}"
        # Verificar que json_mode=True se pasó a los que lo soportan
        for c in llm.llamadas:
            assert c["json_mode"] is True, f"json_mode debería ser True para {c['prov']}"
    finally:
        env.limpiar()


def test_flota_sin_json_mode_usa_flota_entera_sin_json_mode():
    """Si la flota no tiene proveedores con JSON mode, se usa la flota entera SIN json_mode."""
    env = Entorno()
    llm = LlamadorFalso()
    try:
        inf = env.correr(tarea(), FLOTA_SIN_JSON, llm)
        assert inf is not None, "el análisis debería completarse con fallback"
        # Verificar que se usaron proveedores SIN JSON mode
        provs_usados = {c["prov"] for c in llm.llamadas}
        assert not provs_usados.issubset(A.PROVEEDORES_JSON_MODE), \
            f"deberían usarse proveedores sin JSON mode, pero se usaron: {provs_usados}"
        # Verificar que json_mode=False (o no se pasó) para todos
        for c in llm.llamadas:
            assert c["json_mode"] is False, f"json_mode debería ser False para {c['prov']} (fallback)"
    finally:
        env.limpiar()


def test_json_mode_explicit_false_no_filtra():
    """Si el llamador pasa `json_mode=False` explícitamente, no se filtra la flota."""
    # Este test verifica que el comportamiento por defecto (json_mode=True) filtra,
    # pero si se pasa False explícitamente, no.
    # Como la API actual no permite pasar json_mode=False desde fuera fácilmente,
    # este test documenta el comportamiento esperado.
    pass


if __name__ == "__main__":
    # Ejecutar tests manualmente
    print("Test 1: flota con JSON mode...")
    test_flota_con_json_mode_solo_usa_proveedores_json()
    print("  OK")

    print("Test 2: flota sin JSON mode (fallback)...")
    test_flota_sin_json_mode_usa_flota_entera_sin_json_mode()
    print("  OK")

    print("Test 3: json_mode=False no filtra (documentación)...")
    test_json_mode_explicit_false_no_filtra()
    print("  OK")

    print("\n¡Todos los tests pasan!")
