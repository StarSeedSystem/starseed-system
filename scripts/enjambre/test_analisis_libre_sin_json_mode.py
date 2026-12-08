# -*- coding: utf-8 -*-
"""Test que reproduce el fallo: análisis libre sin proveedores JSON mode falla con mensaje claro."""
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


# Flota donde NINGÚN proveedor tiene JSON mode
FLOTA_SIN_JSON_MODE = {
    "sintesis": [
        ("xkiro", "qwen/qwen3.8-max:free"),      # NO JSON mode
        ("tokenrouter", "z-ai/glm-5.3-free"),    # NO JSON mode
        ("antigravity", "gemini-4-carbon-medium"), # NO JSON mode
        ("llm7", "gpt-oss"),                     # NO JSON mode
    ],
    "mapa": [("llm7", "gpt-oss")],
    "contraste": [("llm7", "gpt-oss")],
}

RESPUESTA_VALIDA = {"propuestas": [
    {"tipo": "diseno", "titulo": "Test propuesta", "cuerpo": "Cuerpo de prueba", "referencias": ["https://example.com"]}
]}

SALIDA = "starseed_memory_root/imaginacion/agentes/test-2026-10-24-1.json"


class LlmFalso:
    """Simula proveedores SIN JSON mode: devuelven texto plano (falla validación)."""
    
    def __init__(self, flota_usada):
        self.flota_usada = flota_usada
        self.llamadas = []
        self.contador_prov = {}
    
    def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
        self.llamadas.append({"prov": prov, "modelo": modelo, "json_mode": json_mode})
        
        n = self.contador_prov.get(prov, 0) + 1
        self.contador_prov[prov] = n
        
        # Proveedores SIN JSON mode: devuelven texto plano (falla validación)
        return "Claro, aquí tienes mis ideas: bordes de cristal y más ritmo."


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


def test_flota_sin_nadie_json_mode_falla_con_mensaje_claro(tmp_path):
    """Con flota SIN proveedores JSON mode, la tarea falla INMEDIATAMENTE con mensaje claro,
    NO tras 3 intentos con 'sin el JSON pedido'."""
    corrida = Corrida(tmp_path)
    llm = LlmFalso(FLOTA_SIN_JSON_MODE)
    
    resultado = corrida(tarea_libre(), llm, contexto=ContextoFalso())
    
    # Con el fix, debe fallar INMEDIATAMENTE (0 llamadas) con mensaje claro
    assert resultado is None, "Debería fallar sin llamar a ningún proveedor"
    assert len(llm.llamadas) == 0, f"NO se debe llamar a ningún proveedor sin JSON mode, se llamaron: {llm.llamadas}"
    assert corrida.estados[-1]["estado"] == "fallo"
    assert "JSON mode" in corrida.estados[-1]["nota"] or "json mode" in corrida.estados[-1]["nota"].lower(), \
        f"El mensaje debe mencionar 'JSON mode', nota: {corrida.estados[-1]['nota']}"
    print("✓ Test confirma el fix: flota sin JSON mode falla inmediatamente con mensaje claro")


def test_flota_con_algun_json_mode_funciona(tmp_path):
    """Con flota que tiene ALGUN proveedor JSON mode, la tarea tiene éxito usando solo esos."""
    flota_con_algun_json = {
        "sintesis": [
            ("xkiro", "qwen/qwen3.8-max:free"),      # NO JSON mode
            ("nim", "moonshotai/kimi-k3"),           # SÍ JSON mode
            ("tokenrouter", "z-ai/glm-5.3-free"),    # NO JSON mode
        ],
        "mapa": [("llm7", "gpt-oss")],
        "contraste": [("llm7", "gpt-oss")],
    }
    
    class LlmMixto:
        PROVEEDORES_JSON_MODE = {"nim", "groq", "openrouter", "gemini"}
        
        def __init__(self, flota_usada):
            self.flota_usada = flota_usada
            self.llamadas = []
            self.contador_prov = {}
        
        def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
            self.llamadas.append({"prov": prov, "modelo": modelo, "json_mode": json_mode})
            
            n = self.contador_prov.get(prov, 0) + 1
            self.contador_prov[prov] = n
            
            if prov not in self.PROVEEDORES_JSON_MODE:
                return "Claro, aquí tienes mis ideas: bordes de cristal y más ritmo."
            
            return json.dumps(RESPUESTA_VALIDA)
    
    corrida = Corrida(tmp_path)
    llm = LlmMixto(flota_con_algun_json)
    
    resultado = corrida(tarea_libre(), llm, contexto=ContextoFalso())
    
    # Debe tener éxito llamando SOLO a proveedores con JSON mode
    assert resultado is not None, f"Debería funcionar con al menos un proveedor JSON mode: {corrida.estados[-1] if corrida.estados else 'sin estados'}"
    assert corrida.estados[-1]["estado"] == "informe"
    proveedores_llamados = [c["prov"] for c in llm.llamadas]
    assert all(p in {"nim", "groq", "openrouter", "gemini"} for p in proveedores_llamados), \
        f"Solo se deben llamar proveedores con JSON mode, se llamaron: {proveedores_llamados}"
    assert len(llm.llamadas) == 1, f"Se esperaba 1 llamada, hubo {len(llm.llamadas)}: {llm.llamadas}"
    print("✓ Test confirma: flota con algún JSON mode funciona llamando solo a esos")


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
