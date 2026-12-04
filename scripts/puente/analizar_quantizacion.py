#!/usr/bin/env python3
"""Analiza compatibilidad de cuantizaciones Q2_0, Q3_0, Q4_0, Q5_0, Q8_0 con modelos Ternary Bonsai 2.5"""
import json

MODELOS = [
    {"id": "ternary-bonsai-1.7b", "nombre": "Ternary Bonsai 1.7B", "parametros_b": 1.7},
    {"id": "ternary-bonsai-4b", "nombre": "Ternary Bonsai 4B", "parametros_b": 4},
    {"id": "ternary-bonsai-8b", "nombre": "Ternary Bonsai 8B", "parametros_b": 8},
    {"id": "ternary-bonsai2-2b", "nombre": "Ternary Bonsai 2 2B", "parametros_b": 2},
    {"id": "ternary-bonsai2-4b", "nombre": "Ternary Bonsai 2 4B", "parametros_b": 4},
    {"id": "ternary-bonsai2-9b", "nombre": "Ternary Bonsai 2 9B", "parametros_b": 9},
    {"id": "ternary-bonsai2.5-27b", "nombre": "Ternary Bonsai 2.5 27B", "parametros_b": 27},
]

CUANTIZACIONES = {
    "Q2_0": {"bits": 2.0, "memoria_rel": 2.0, "calidad": 0.75},
    "Q3_0": {"bits": 3.0, "memoria_rel": 3.0, "calidad": 0.82},
    "Q4_0": {"bits": 4.0, "memoria_rel": 4.0, "calidad": 0.88},
    "Q5_0": {"bits": 5.0, "memoria_rel": 5.0, "calidad": 0.93},
    "Q8_0": {"bits": 8.0, "memoria_rel": 8.0, "calidad": 0.98},
}

def analizar():
    r = {"modelos": [], "cuantizaciones": [], "resumen": {}}
    for m in MODELOS:
        p = m["parametros_b"]
        s, a, o = [], [], []
        for qid, q in CUANTIZACIONES.items():
            mem = p * q["bits"] / 8
            if mem <= 6: s.append(qid)
            if q["calidad"] < 0.85: a.append(qid)
            if mem <= 4 and q["calidad"] >= 0.85: o.append(qid)
        r["modelos"].append({"id": m["id"], "nombre": m["nombre"], "parametros_b": p,
            "cuantizaciones_seguras": s, "advertencias_precision": a, "optimas_memoria_limitada": o})
    for qid, q in CUANTIZACIONES.items():
        r["cuantizaciones"].append({"id": qid, "bits_por_peso": q["bits"],
            "memoria_relativa": q["memoria_rel"], "calidad_relativa": q["calidad"]})
    r["resumen"] = {"total_modelos": len(MODELOS), "cuantizacion_recomendada_general": "Q4_0"}
    return r

if __name__ == "__main__":
    print(json.dumps(analizar(), indent=2, ensure_ascii=False))
