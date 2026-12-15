import json
import re
from pathlib import Path
from typing import Any


def _sanitize_ruta(ruta: str) -> str:
    ruta = ruta.strip("/").replace("/", "-")
    return re.sub(r"[^a-zA-Z0-9_.-]", "-", ruta)


def _calcular_prioridad(puntos: int, min_puntos: int = 8, max_puntos: int = 20) -> int:
    if puntos <= min_puntos:
        return 60
    if puntos >= max_puntos:
        return 95
    ratio = (puntos - min_puntos) / (max_puntos - min_puntos)
    return int(60 + ratio * 35)


def _construir_texto(fila: dict) -> str:
    partes = []
    if fila.get("hex", 0) > 0:
        partes.append(f"Sustituir {fila['hex']} colores sueltos por tokens del tema")
    if fila.get("sin_carga", False):
        partes.append("Añadir estado de carga con Skeleton")
    if fila.get("sin_error", False):
        partes.append("Añadir estado de error con ErrorBoundary")
    if fila.get("px_grandes", 0) > 0:
        partes.append(f"Reducir {fila['px_grandes']} valores px grandes a rem/tokens")
    if fila.get("importantes", 0) > 0:
        partes.append(f"Revisar {fila['importantes']} elementos importantes sin token")
    partes.append("No quites funciones ni cambies el diseño aprobado")
    return ". ".join(partes)


def encargos_desde_auditoria(
    filas: list[dict[str, Any]],
    maximo: int = 10,
    minimo_puntos: int = 8,
    existentes: list[str] | None = None,
) -> list[dict[str, Any]]:
    existentes_set = set(existentes or [])
    filtradas = [f for f in filas if f.get("puntos", 0) >= minimo_puntos]
    filtradas.sort(key=lambda f: f["puntos"], reverse=True)
    encargos = []
    for fila in filtradas:
        if len(encargos) >= maximo:
            break
        ruta = fila["ruta"]
        id_encargo = f"pasada-{_sanitize_ruta(ruta)}"
        if id_encargo in existentes_set:
            continue
        encargos.append(
            {
                "id": id_encargo,
                "ruta": ruta,
                "prioridad": _calcular_prioridad(fila["puntos"]),
                "titulo": f"Diseño: {ruta}",
                "texto": _construir_texto(fila),
                "puntos": fila["puntos"],
            }
        )
    return encargos


def escribir(encargos: list[dict[str, Any]], ruta: Path | str) -> None:
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(encargos, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Uso: python pasada_encargos.py <archivo_entrada_json> [archivo_salida_json]")
        sys.exit(1)

    entrada = Path(sys.argv[1])
    salida = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("encargos.json")

    with open(entrada, "r", encoding="utf-8") as f:
        filas = json.load(f)

    encargos = encargos_desde_auditoria(filas)
    escribir(encargos, salida)
    print(f"Generados {len(encargos)} encargos en {salida}")