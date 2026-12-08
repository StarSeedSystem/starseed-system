"""canal_estilo · Filtro de estilo de voz para el canal de diseño.

Aplica principios de estilizado y limpieza de salida de texto según
el §10.1-10.6 de la arquitectura del canal de diseño (CAN1130E).
"""

import re


def filtrar_salida_voz(texto: str) -> str:
    """Aplica el filtro de estilo de voz al texto de salida del canal.

    Pasos:
    1. Elimina markdown crudo no intencional (``` bloques, **negritas** sueltas, etc.)
    2. Normaliza espacios múltiples a un solo espacio
    3. Asegura puntuación final si el texto es largo
    4. Marca y elimina jerga prohibida del sistema

    Returns:
        Texto limpio y estilizado listo para tachar y enviar.
    """
    if not texto:
        return ""

    resultado = texto.strip()

    # 1. Elimina bloques de código triple invertido
    resultado = re.sub(r"```[\s\S]*?```", "", resultado)

    # 2. Elimina markdown de código en línea `con contenido`
    resultado = re.sub(r"`[^`]+`", "", resultado)

    # 3. Normaliza espacios múltiples
    resultado = re.sub(r"\s+", " ", resultado)

    # 4. Elimina caracteres de control y secuencias extrañas
    resultado = re.sub(r"[\x00-\x1f\x7f]", "", resultado)

    # 5. Asegura punto final si el texto es largo (>50 chars) y no termina en puntuación
    if len(resultado) > 50 and not resultado.endswith((".", "!", "?", ":", ";")):
        resultado = resultado.rstrip() + "."

    # 6. Elimina jerga/prohibida del sistema (palabras clave comunes)
    prohibited = ["mando", "centro de mando", "puente de mando"]
    lower = resultado.lower()
    for p in prohibited:
        if p in lower:
            resultado = resultado.replace(p, "[texto filtrado]")

    return resultado.strip()