#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Script de configuración y prueba de Cloudroom (CAP1119).
Este script verifica la configuración de Cloudroom y el estado del servidor.
"""

import os
import json
import subprocess
import sys

def check_cloudroom_status():
    """Verifica el estado de Cloudroom usando room-cli."""
    try:
        result = subprocess.run(["room-cli", "status", "--json"], capture_output=True, text=True, check=True)
        status = json.loads(result.stdout)
        print("Cloudroom status:", status)
        return status
    except FileNotFoundError:
        print("Error: room-cli no encontrado.")
        return None
    except subprocess.CalledProcessError as e:
        print(f"Error ejecutando room-cli: {e}")
        return None
    except json.JSONDecodeError:
        print("Error: Salida de room-cli no es JSON válido.")
        return None

def test_config():
    """Prueba simple de configuración."""
    pi_config_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../config/cloudroom-pi-modelos.json")
    if os.path.exists(pi_config_path):
        print(f"Archivo de configuración encontrado en: {pi_config_path}")
        with open(pi_config_path, 'r') as f:
            data = json.load(f)
            print("Configuración cargada:", data)
    else:
        print(f"Archivo de configuración no encontrado en: {pi_config_path}")

if __name__ == "__main__":
    print("Iniciando verificación de Cloudroom...")
    check_cloudroom_status()
    test_config()
