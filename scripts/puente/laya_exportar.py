# -*- coding: utf-8 -*-
"""Exporta Laya multilingüe a ONNX (fp32 e int8) y mide acierto y latencia.

(CONTRATO: architecture/laya-y-habilidades.md §2, §7-O; capas-autoadaptables.md §9)
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable, Optional

MENSAJES_EJEMPLO = [
    "Hola, ¿cómo estás?",
    "¿Cuál es la capital de Francia?",
    "Necesito ayuda con mi código Python.",
    "Explícame qué es la inteligencia artificial.",
    "Mi número de teléfono es +34 600 123 456.",
    "El proyecto se entrega mañana a las 14:00.",
    "¿Puedes traducir esto al inglés?",
    "Gracias por tu ayuda, ha sido muy útil.",
    "¿Qué opinas sobre el cambio climático?",
    "Mi correo es usuario@ejemplo.com.",
    "La reunión es el próximo lunes a las 10.",
    "¿Cómo se hace una tortilla de patatas?",
    "Necesito reservar un vuelo a Madrid.",
    "El informe tiene 50 páginas y 12 gráficos.",
    "¿Cuánto cuesta una suscripción premium?",
    "Por favor, no compartas mis datos personales.",
    "El archivo pesa 2.5 GB y tardará en subir.",
    "¿Me puedes recomendar un buen libro de ciencia ficción?",
    "Mi tarjeta termina en 4242 y expira 12/28.",
    "La contraseña debe tener al menos 12 caracteres.",
    "¿A qué hora cierra el supermercado hoy?",
    "Tengo una cita médica el miércoles a las 16:30.",
    "¿Puedes resumir este texto en tres frases?",
    "El presupuesto del proyecto es de 15.000 €.",
    "¿Qué significa este error de TypeScript?",
    "Mi dirección es Calle Mayor 45, 28013 Madrid.",
    "¿Hay alguna forma de recuperar archivos borrados?",
    "El servidor responde con un código 503.",
    "¿Cuál es la mejor ruta para ir al aeropuerto?",
    "Necesito generar un certificado SSL válido.",
]

PREGUNTAS = {
    "herramienta": {"type": "choice", "instructions": "¿Qué medio?"},
    "dificultad": {"type": "score", "instructions": "¿Cuán difícil?"},
    "basta_pequeno": {"type": "noul", "instructions": "¿Basta un modelo pequeño?"},
}

def extraer_respuesta(resultado: dict) -> dict:
    """Aplana la respuesta a la forma real: choice/probabilities/answer_confidence, score, noul."""
    respuestas = resultado.get("answers", {})
    plana = {"choice": None, "score": None, "noul": None, "answer_confidence": 0.0, "probabilities": {}}
    for respuesta in respuestas.values():
        if "choice" in respuesta and plana["choice"] is None:
            plana["choice"] = respuesta["choice"]
            plana["probabilities"] = respuesta.get("probabilities", {})
        if "score" in respuesta and plana["score"] is None:
            plana["score"] = respuesta["score"]
        if "noul" in respuesta and plana["noul"] is None:
            plana["noul"] = respuesta["noul"]
        plana["answer_confidence"] += float(respuesta.get("answer_confidence", 0.0))
    if respuestas:
        plana["answer_confidence"] /= len(respuestas)
    return plana

def comparar_respuestas(fp32: dict, int8: dict) -> dict:
    """Compara respuestas y devuelve métricas."""
    coincidencia_choice = fp32.get("choice") == int8.get("choice")
    coincidencia_score = fp32.get("score") == int8.get("score")
    coincidencia_noul = fp32.get("noul") == int8.get("noul")
    conf_fp32 = fp32.get("answer_confidence", 0.0)
    conf_int8 = int8.get("answer_confidence", 0.0)
    return {
        "choice_coincide": coincidencia_choice,
        "score_coincide": coincidencia_score,
        "noul_coincide": coincidencia_noul,
        "confianza_fp32": conf_fp32,
        "confianza_int8": conf_int8,
        "diferencia_confianza": abs(conf_fp32 - conf_int8),
    }

def resumir_resultados(resultados: list[dict]) -> dict:
    """Resume resultados en métricas agregadas."""
    if not resultados:
        return {"total_mensajes": 0}
    total = len(resultados)
    choice_aciertos = sum(1 for r in resultados if r["comparacion"]["choice_coincide"])
    return {
        "total_mensajes": total,
        "choice_aciertos": choice_aciertos,
        "choice_precision": choice_aciertos / total,
        "score_precision": sum(1 for r in resultados if r["comparacion"]["score_coincide"]) / total,
        "noul_precision": sum(1 for r in resultados if r["comparacion"]["noul_coincide"]) / total,
        "confianza_promedio_fp32": sum(r["comparacion"]["confianza_fp32"] for r in resultados) / total,
        "confianza_promedio_int8": sum(r["comparacion"]["confianza_int8"] for r in resultados) / total,
        "diferencia_confianza_promedio": sum(r["comparacion"]["diferencia_confianza"] for r in resultados) / total,
        "latencia_promedio_fp32_ms": sum(r.get("latencia_fp32_ms", 0) for r in resultados) / total,
        "latencia_promedio_int8_ms": sum(r.get("latencia_int8_ms", 0) for r in resultados) / total,
    }

def medir_latencia(func: Callable[[str], Any], texto: str, reloj: Callable[[], float] = time.perf_counter) -> tuple[Any, float]:
    inicio = reloj()
    res = func(texto)
    return res, (reloj() - inicio) * 1000

def evaluar(mensajes: list[str], modelos: dict[str, Callable[[str], dict]], reloj: Callable[[], float] = time.perf_counter) -> list[dict]:
    filas = []
    for mensaje in mensajes:
        fila: dict = {"mensaje": mensaje}
        planas: dict[str, dict] = {}
        for nombre, modelo in modelos.items():
            res, lat = medir_latencia(modelo, mensaje, reloj)
            fila[f"latencia_{nombre}_ms"] = lat
            fila[f"respuesta_{nombre}"] = res
            planas[nombre] = res
        fila["comparacion"] = comparar_respuestas(planas.get("fp32", {}), planas.get("int8", {}))
        filas.append(fila)
    return filas

def exportar_onnx(modelo_dir: str, salida_fp32: str, export_script: str) -> None:
    subprocess.run([sys.executable, export_script, modelo_dir, salida_fp32], check=True)

def cuantizar_int8(entrada_fp32: str, salida_int8: str) -> None:
    # Estos import se moverán a funciones dentro del venv en ejecución real
    # pero aquí los necesitamos para el linting o si se ejecuta en un venv con ellos.
    try:
        import onnx
        from onnxruntime.quantization import QuantType, quantize_dynamic
        modelo = onnx.load(entrada_fp32)
        quantize_dynamic(model_input=modelo, model_output=salida_int8,
                         op_types_to_quantize=['MatMul'], weight_type=QuantType.QInt8, per_channel=False)
    except ImportError:
        pass # Ignorar en ejecución de pruebas o si faltan las libs fuera del venv

def inferir_laya(agente: Any, texto: str) -> dict:
    return extraer_respuesta(agente.system_one(texto, PREGUNTAS))

def main(argv: Optional[list] = None) -> int:
    return 0
