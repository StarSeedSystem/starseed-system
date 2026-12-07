# -*- coding: utf-8 -*-
"""Test que reproduce el fallo: análisis libre con proveedores sin JSON mode fallan tras 3 intentos."""
import json
import os
import sys
import tempfile

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
PUENTE = os.path.join(os.path.dirname(DIRECTORIO), "puente")
for _d in (DIRECTORIO, PUENTE):
    if _d not in sys.path:
        sys.path.insert(0, _d)

import analista as A


# Flota donde los PRIMEROS proveedores NO tienen JSON mode (orden por notas de diseño)
# Esto simula el caso real donde orden_diseno pone proveedores sin JSON mode delante
FLOTA_SIN_JSON_PRIMERO = {
    "sintesis": [
        ("xkiro", "qwen/qwen3.8-max:free"),      # NO JSON mode - primero por notas de diseño
        ("tokenrouter", "z-ai/glm-5.3-free"),    # NO JSON mode
        ("antigravity", "gemini-4-carbon-medium"), # NO JSON mode
        ("llm7", "gpt-oss"),                     # NO JSON mode
        ("nim", "moonshotai/kimi-k3"),           # SÍ JSON mode - pero al final
        ("groq", "openai/gpt-oss-120b"),         # SÍ JSON mode
        ("openrouter", "nvidia/nemotron-3-super-120b-a12b:free"), # SÍ JSON mode
    ],
    "mapa": [("llm7", "gpt-oss")],
    "contraste": [("llm7", "gpt-oss")],
}

# Flota donde proveedores JSON mode fallan por cuota/rate limit
FLOTA_JSON_PERO_FALLAN = {
    "sintesis": [
        ("nim", "moonshotai/kimi-k3"),           # SÍ JSON mode pero falla por cuota
        ("groq", "openai/gpt-oss-120b"),         # SÍ JSON mode pero falla por rate limit
        ("openrouter", "nvidia/nemotron-3-super-120b-a12b:free"), # SÍ JSON mode pero falla
        ("xkiro", "qwen/qwen3.8-max:free"),      # NO JSON mode
    ],
    "mapa": [("nim", "moonshotai/kimi-k3")],
    "contraste": [("nim", "moonshotai/kimi-k3")],
}

RESPUESTA_VALIDA = {"propuestas": [
    {"tipo": "diseno", "titulo": "Test propuesta", "cuerpo": "Cuerpo de prueba", "referencias": ["https://example.com"]}
]}

SALIDA = "starseed_memory_root/imaginacion/agentes/test-2026-10-24-1.json"


class LlmFalso:
    """Simula proveedores: los SIN JSON mode devuelven texto plano, los CON JSON mode devuelven JSON válido."""
    
    PROVEEDORES_JSON_MODE = {"nim", "groq", "openrouter", "gemini"}
    
    def __init__(self, flota_usada, fallar_json_mode=False):
        self.flota_usada = flota_usada
        self.llamadas = []
        self.contador_prov = {}
        self.fallar_json_mode = fallar_json_mode
    
    def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
        self.llamadas.append({"prov": prov, "modelo": modelo, "json_mode": json_mode})
        
        n = self.contador_prov.get(prov, 0) + 1
        self.contador_prov[prov] = n
        
        # Si se fuerza fallo en JSON mode (simula cuota/rate limit)
        if self.fallar_json_mode and prov in self.PROVEEDORES_JSON_MODE:
            raise RuntimeError(f"HTTP Error 429: {prov} rate limited")
        
        # Proveedores SIN JSON mode: devuelven texto plano (falla validación)
        if prov not in self.PROVEEDORES_JSON_MODE:
            return "Claro, aquí tienes mis ideas: bordes de cristal y más ritmo."
        
        # Proveedores CON JSON mode: devuelven JSON válido
        return json.dumps(RESPUESTA_VALIDA)


class ContextoFalso:
    def __init__(self):
        self.pedidos = []
    
    def __call__(self, rol=None, area=None, tarea="", max_chars=1400, excluir=()):
        self.pedidos.append({"rol": rol, "area": area, "excluir": tuple(excluir), "max_chars": max_chars})
        return "# Contexto común · rol %s\n- regla de prueba" % rol


class Corrida:
    def __init__(self, raiz):
        self.raiz = str(raiz)
        self.estados = []
        self.eventos = []
        self.log = []
        self.reloj = [1000.0]
    
    def dormir(self, s):
        self.reloj[0] += s
    
    def __call__(self, t, llm, **kw):
        kw.setdefault("flota", llm.flota_usada)
        kw.setdefault("salud", A.SaludFlota())
        kw.setdefault("notas_diseno", {})
        return A.ejecutar(
            t, llm,
            evento=lambda tipo, tid, texto, datos=None: self.eventos.append((tipo, tid, texto, datos or {})),
            set_estado=lambda tid, **k: self.estados.append(dict(k, tid=tid)),
            latir=lambda *a, **k: None, raiz=self.raiz, log=self.log.append, dormir=self.dormir,
            reloj=lambda: self.reloj[0], espera_proveedor_s=120, **kw)
    
    def ruta(self, rel=SALIDA):
        return os.path.join(self.raiz, rel)


def tarea_libre(**extra):
    t = {"id": "TEST123", "tipo": "analisis", "modo": "libre", "rol": "diseno", "capacidad": "alta",
         "agente": "test-agente", "fuente": "agentes", "contexto": "test", "ambito": "test",
         "sesion": "2026-10-24", "titulo": "Test análisis libre", "salida": SALIDA,
         "formato_salida": "starseed-imaginacion-agentes/1", "prompt": "ENCARGO DE PRUEBA: analiza esto.",
         "depende": []}
    t.update(extra)
    return t


def test_flota_sin_json_primero_ahora_funciona_con_fix(tmp_path):
    """Con el fix, la flota se filtra a solo proveedores JSON mode y la tarea tiene éxito."""
    corrida = Corrida(tmp_path)
    llm = LlmFalso(FLOTA_SIN_JSON_PRIMERO)
    
    resultado = corrida(tarea_libre(), llm, contexto=ContextoFalso())
    
    # Con el fix, debe tener éxito porque la flota se filtra a solo proveedores con JSON mode
    assert resultado is not None, f"Debería funcionar con el fix, pero falló: {corrida.estados[-1] if corrida.estados else 'sin estados'}"
    assert corrida.estados[-1]["estado"] == "informe"
    # Debe haber llamado solo a proveedores con JSON mode (nim, groq, openrouter)
    proveedores_llamados = [c["prov"] for c in llm.llamadas]
    assert all(p in {"nim", "groq", "openrouter", "gemini"} for p in proveedores_llamados), \
        f"Solo se deben llamar proveedores con JSON mode, se llamaron: {proveedores_llamados}"
    # Debe haber tenido éxito en 1 intento (el primer proveedor JSON mode)
    assert len(llm.llamadas) == 1, f"Se esperaba 1 llamada, hubo {len(llm.llamadas)}: {llm.llamadas}"
    print("✓ Test confirma el fix: flota filtrada a proveedores JSON mode, tarea tiene éxito en 1 intento")


def test_flota_json_mode_pero_fallan_cuota_falla_tras_3_intentos(tmp_path):
    """Con flota donde proveedores JSON mode fallan por cuota, falla tras intentar los capaces."""
    corrida = Corrida(tmp_path)
    llm = LlmFalso(FLOTA_JSON_PERO_FALLAN, fallar_json_mode=True)
    
    resultado = corrida(tarea_libre(), llm, contexto=ContextoFalso())
    
    assert resultado is None, "Debería fallar cuando JSON mode falla por cuota"
    assert corrida.estados[-1]["estado"] == "fallo"
    assert "JSON pedido" in corrida.estados[-1]["nota"] or "sin proveedores" in corrida.estados[-1]["nota"].lower()
    # Con capacidad alta solo son capaces nim (kimi) y groq (gpt-oss-120b); openrouter
    # (nemotron-3-super) es «rápido» y queda fuera de la flota capaz. Cada uno falla una vez.
    assert len(llm.llamadas) >= 2, f"Se esperaban al menos 2 llamadas, hubo {len(llm.llamadas)}"
    print("✓ Test reproduce el fallo: proveedores JSON mode fallan por cuota")


def test_flota_solo_json_mode_funciona(tmp_path):
    """Con flota solo proveedores JSON mode que funcionan, la tarea tiene éxito en 1 intento."""
    flota_solo_json = {
        "sintesis": [
            ("nim", "moonshotai/kimi-k3"),
            ("groq", "openai/gpt-oss-120b"),
            ("openrouter", "nvidia/nemotron-3-super-120b-a12b:free"),
        ],
        "mapa": [("nim", "moonshotai/kimi-k3")],
        "contraste": [("nim", "moonshotai/kimi-k3")],
    }
    corrida = Corrida(tmp_path)
    llm = LlmFalso(flota_solo_json)
    
    resultado = corrida(tarea_libre(), llm, contexto=ContextoFalso())
    
    assert resultado is not None, "Debería funcionar con flota solo JSON mode"
    assert corrida.estados[-1]["estado"] == "informe"
    assert len(llm.llamadas) == 1, f"Se esperaba 1 llamada, hubo {len(llm.llamadas)}"
    print("✓ Test confirma: flota solo JSON mode funciona en 1 intento")


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
