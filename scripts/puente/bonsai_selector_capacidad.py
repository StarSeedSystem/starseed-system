"""Selector de modelo Bonsai por capacidad de neurona.

Recibe especificaciones de dispositivo y devuelve recomendacion de modelo
basada en la tabla del plan Bonsai.
"""

from typing import Dict, Any, Optional

TABLA_BONSAI = [
    {"umbral_inf": 0, "umbral_sup": 2.0, "modelo": "Bonsai 1.7B ONNX", "umbral_ram_gb": 2.0, "tipo": "semilla"},
    {"umbral_inf": 2.0, "umbral_sup": 3.0, "modelo": "Bonsai 2B Q2_0", "umbral_ram_gb": 3.0, "tipo": "semilla"},
    {"umbral_inf": 3.0, "umbral_sup": 5.0, "modelo": "Bonsai 4B Q2_0/MML", "umbral_ram_gb": 5.0, "tipo": "brote"},
    {"umbral_inf": 5.0, "umbral_sup": 10.0, "modelo": "Bonsai 9B Q2_0", "umbral_ram_gb": 10.0, "tipo": "brote"},
    {"umbral_inf": 10.0, "umbral_sup": 16.0, "modelo": "Bonsai 9B Q2_0", "umbral_ram_gb": 10.0, "tipo": "bosque"},
]

MAGGABOX_UMBRAL_GB = 16.0


def seleccionar_modelo_bonsai(tipo_dispositivo: str, ram_libre_gb: float) -> Dict[str, Any]:
    """Recomendar modelo Bonsai segun capacidad de la neurona.

    Args:
        tipo_dispositivo: 'servidor', 'computadora', 'movil', 'web'
        ram_libre_gb: RAM libre disponible en GB

    Returns:
        Dict con: modelo_recomendado, umbral_ram_gb, sugerir_27b, razon, factores
    """
    if ram_libre_gb < 1.0:
        return _resultado_vacio(ram_libre_gb)

    modelo = _encontrar_modelo(ram_libre_gb, tipo_dispositivo)
    sugerir_27b = ram_libre_gb >= MAGGABOX_UMBRAL_GB

    factores = _calcular_factores(tipo_dispositivo, ram_libre_gb, sugerir_27b)
    razon = _construir_razon(tipo_dispositivo, ram_libre_gb, sugerir_27b)

    return {
        "modelo_recomendado": modelo,
        "umbral_ram_gb": _calcular_umbral(ram_libre_gb),
        "sugerir_27b": sugerir_27b,
        "razon": razon,
        "factores": factores,
    }


def _encontrar_modelo(ram_libre: float, tipo: str) -> Optional[str]:
    for fila in reversed(TABLA_BONSAI):
        if ram_libre >= fila["umbral_inf"]:
            modelo = fila["modelo"]
            if tipo == "movil":
                return "Bonsai 1.7B ONNX"
            if tipo == "web":
                if "ONNX" not in modelo:
                    return "Bonsai 1.7B ONNX"
            return modelo
    return None


def _calcular_umbral(ram_libre: float) -> float:
    for fila in TABLA_BONSAI:
        if ram_libre <= fila["umbral_sup"]:
            return fila["umbral_ram_gb"]
    return 10.0


def _calcular_factores(tipo: str, ram: float, sugerir_27b: bool) -> Dict[str, Any]:
    return {
        "tipo_dispositivo": tipo,
        "ram_libre_gb": ram,
        "sugerir_27b": sugerir_27b,
    }


def _construir_razon(tipo: str, ram: float, sugerir_27b: bool) -> str:
    if sugerir_27b:
        return "RAM {} GB permite Sugerir 27B desde Maggabox".format(ram)
    if ram < 2.0:
        return "Modelo ligero para dispositivo con RAM limitada ({} GB)".format(ram)
    return "Modelo optimizado para {} con {} GB libres".format(tipo, ram)


def _resultado_vacio(ram_libre: float) -> Dict[str, Any]:
    return {
        "modelo_recomendado": None,
        "umbral_ram_gb": 0.0,
        "sugerir_27b": False,
        "razon": "RAM insuficiente ({} GB libres)".format(ram_libre),
        "factores": {
            "tipo_dispositivo": "desconocido",
            "ram_libre_gb": ram_libre,
            "sugerir_27b": False,
        },
    }