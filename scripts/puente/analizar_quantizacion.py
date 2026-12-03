#!/usr/bin/env python3
"""
Analiza la compatibilidad de cuantizaciones con modelos Ternary Bonsai 2.5.

Salida: JSON con estructura:
{
  "version": 1,
  "timestamp": "ISO8601",
  "modelos": {
    "ternary_bonsai_2_5": {
      "cuantizaciones_seguras": ["Q2_0", "Q3_0"],
      "cuantizaciones_optimas": ["ternaria_1_58bit"],
      "advertencias_precision": ["Q8_0"],
      "memoria_limitada": ["Q4_0", "Q5_0"]
    }
  }
}
"""

import json
from datetime import datetime, UTC


def compatibilidad_ternary_bonsai():
    """Reglas de compatibilidad para Ternary Bonsai 2.5."""
    return {
        "ternary_bonsai_2_5": {
            "cuantizaciones_seguras": ["Q2_0", "Q3_0", "ternaria_1_58bit"],
            "cuantizaciones_optimas": ["ternaria_1_58bit"],
            "advertencias_precision": ["Q4_0", "Q5_0"],
            "memoria_limitada": ["Q8_0"]
        }
    }


def generar_salida():
    """Genera la salida JSON con estructura completa."""
    return {
        "version": 1,
        "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "modelos": compatibilidad_ternary_bonsai()
    }


if __name__ == "__main__":
    salida = generar_salida()
    print(json.dumps(salida, indent=2))