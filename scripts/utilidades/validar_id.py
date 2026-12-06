import re


def validar_id(id: str) -> bool:
    patron = r"^[A-Z]{2,4}\d{4}$"
    return bool(re.match(patron, id))