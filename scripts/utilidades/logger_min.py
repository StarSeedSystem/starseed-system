import sys

def log(mensaje: str, nivel: str = 'INFO') -> None:
    print(f'[{nivel.upper()}] {mensaje}')
