import os
import tempfile
import hashlib


def calcular_checksum(ruta: str) -> str:
    hasher = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(8192), b""):
            hasher.update(bloque)
    return hasher.hexdigest()


def verificar_checksum(ruta: str, hash_esperado: str) -> bool:
    return calcular_checksum(ruta) == hash_esperado


def reporte_diferencias(lista_de_resultados: list[dict]) -> str:
    if not lista_de_resultados:
        return "Sin diferencias."
    lineas = []
    for item in lista_de_resultados:
        archivo = item.get("archivo", "desconocido")
        coincide = item.get("coincide", False)
        if coincide:
            lineas.append(f"  ✓ {archivo}: coincide")
        else:
            esperado = item.get("esperado", "?")
            obtenido = item.get("obtenido", "?")
            lineas.append(f"  ✗ {archivo}: difiere (esperado: {esperado}, obtenido: {obtenido})")
    return "\n".join(lineas)


def test_calcular_checksum_archivo_existente():
    with tempfile.NamedTemporaryFile(mode="w", delete=False) as f:
        f.write("contenido de prueba")
        ruta = f.name
    try:
        resultado = calcular_checksum(ruta)
        esperado = hashlib.sha256(b"contenido de prueba").hexdigest()
        assert resultado == esperado
    finally:
        os.unlink(ruta)


def test_calcular_checksum_archivo_vacio():
    with tempfile.NamedTemporaryFile(mode="w", delete=False) as f:
        ruta = f.name
    try:
        resultado = calcular_checksum(ruta)
        esperado = hashlib.sha256(b"").hexdigest()
        assert resultado == esperado
    finally:
        os.unlink(ruta)


def test_verificar_checksum_coincide():
    with tempfile.NamedTemporaryFile(mode="w", delete=False) as f:
        f.write("datos para verificar")
        ruta = f.name
    try:
        hash_esperado = hashlib.sha256(b"datos para verificar").hexdigest()
        assert verificar_checksum(ruta, hash_esperado) is True
    finally:
        os.unlink(ruta)


def test_verificar_checksum_no_coincide():
    with tempfile.NamedTemporaryFile(mode="w", delete=False) as f:
        f.write("datos originales")
        ruta = f.name
    try:
        hash_incorrecto = hashlib.sha256(b"datos modificados").hexdigest()
        assert verificar_checksum(ruta, hash_incorrecto) is False
    finally:
        os.unlink(ruta)


def test_reporte_diferencias_vacio():
    resultado = reporte_diferencias([])
    assert resultado == "Sin diferencias."


def test_reporte_diferencias_con_resultados():
    lista = [
        {"archivo": "a.txt", "esperado": "abc123", "obtenido": "abc123", "coincide": True},
        {"archivo": "b.txt", "esperado": "def456", "obtenido": "xyz789", "coincide": False},
    ]
    resultado = reporte_diferencias(lista)
    assert "a.txt" in resultado
    assert "b.txt" in resultado
    assert "✓" in resultado or "coincide" in resultado.lower()
    assert "✗" in resultado or "difiere" in resultado.lower() or "no coincide" in resultado.lower()


if __name__ == "__main__":
    test_calcular_checksum_archivo_existente()
    test_calcular_checksum_archivo_vacio()
    test_verificar_checksum_coincide()
    test_verificar_checksum_no_coincide()
    test_reporte_diferencias_vacio()
    test_reporte_diferencias_con_resultados()
    print("Todas las pruebas pasaron.")