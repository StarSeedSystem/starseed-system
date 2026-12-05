# -*- coding: utf-8 -*-
import pytest
import os
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

# Mock del archivo colmena_logica que colmena_emparejar importa
import sys
sys.modules["colmena_logica"] = MagicMock(TOPE_AGENTES=4)

from scripts.puente import colmena_emparejar

def test_emparejar_ssh_maggabox():
    """
    Simula el proceso de emparejar un nodo SSH (como Maggabox)
    sin requerir una URL HTTPS, usando la confianza del SSH establecido.
    """
    # Setup entorno mock
    nodo_dir = Path("./test_nodo")
    nodo_dir.mkdir(exist_ok=True)
    os.environ["STARSEED_NODO_DIR"] = str(nodo_dir)
    
    archivo_codigos = nodo_dir / "codigos_emparejar.json"
    archivo_nodos = nodo_dir / "nodos_contenedor.json"
    
    # 1. Simular la generación de un código en el servidor (Mac)
    codigo = colmena_emparejar.generar_codigo()
    ahora = time.time()
    colmena_emparejar.guardar_codigo(codigo, archivo_codigos, ahora)
    
    # 2. Simular el registro exitoso del nodo (la acción que haría el trabajador SSH)
    # En lugar de usar la URL HTTPS, llamaremos directamente a la lógica de registro
    nodo_nombre = "maggabox"
    huella_llave = "a1b2c3d4"
    
    # Crear request mock que no dispare el handle completo
    mock_request = MagicMock()
    # Necesitamos mockear los atributos que BaseHTTPRequestHandler requiere
    mock_request.makefile = MagicMock(return_value=io.BytesIO(b""))
    
    # Directamente instanciar sin pasar por el __init__ de socketserver que llama a handle()
    manejador = colmena_emparejar.ManejadorEmparejar.__new__(colmena_emparejar.ManejadorEmparejar)
    ManejadorEmparejar_init = colmena_emparejar.ManejadorEmparejar.__init__
    
    # Parchear el __init__ original temporalmente
    with patch.object(colmena_emparejar.ManejadorEmparejar, '__init__', return_value=None):
        manejador = colmena_emparejar.ManejadorEmparejar.__new__(colmena_emparejar.ManejadorEmparejar)
        manejador._archivo_codigos = archivo_codigos
        manejador._archivo_nodos = archivo_nodos
        manejador._reloj = lambda: ahora
        
    # Llamar al método interno de registro directamente para testear el emparejado lógico
    manejador._registrar_nodo(nodo_nombre, huella_llave, ahora)
    
    # 3. Verificar que el nodo quedó registrado
    assert archivo_nodos.exists()
    nodos = json.loads(archivo_nodos.read_text())
    assert nodo_nombre in nodos
    assert nodos[nodo_nombre]["huella"] == huella_llave
    assert nodos[nodo_nombre]["contenedor"]["activo"] is True

import json
