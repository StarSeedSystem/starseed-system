#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Parser de configuraciones YAML con validación esquemática para StarSeed OS.

Módulo puro sin dependencias externas excepto stdlib y PyYAML.
Provee: carga, validación de tipos, valores por defecto, referencias entre secciones,
y reporte de errores claro.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml


@dataclass
class ErrorValidacion:
    """Representa un error de validación con información de ubicación."""
    campo: str
    mensaje: str
    valor_recibido: Any = None
    valor_esperado: Any = None
    ruta: str = ""

    def __str__(self) -> str:
        if self.ruta:
            return f"[{self.ruta}] {self.campo}: {self.mensaje}"
        return f"{self.campo}: {self.mensaje}"


@dataclass
class ResultadoValidacion:
    """Resultado de la validación de una configuración."""
    valido: bool
    configuracion: dict[str, Any] = field(default_factory=dict)
    errores: list[ErrorValidacion] = field(default_factory=list)
    advertencias: list[str] = field(default_factory=list)

    def agregar_error(self, campo: str, mensaje: str, valor_recibido: Any = None,
                      valor_esperado: Any = None, ruta: str = "") -> None:
        """Agrega un error al resultado."""
        self.errores.append(ErrorValidacion(
            campo=campo,
            mensaje=mensaje,
            valor_recibido=valor_recibido,
            valor_esperado=valor_esperado,
            ruta=ruta
        ))
        self.valido = False

    def agregar_advertencia(self, mensaje: str) -> None:
        """Agrega una advertencia al resultado."""
        self.advertencias.append(mensaje)


class EsquemaConfiguracion:
    """Define y valida un esquema de configuración YAML."""

    TIPOS_VALIDOS = {
        "cadena": str,
        "entero": int,
        "flotante": float,
        "booleano": bool,
        "array": list,
        "objeto": dict,
    }

    def __init__(self, ruta_esquema: str | Path):
        self.ruta_esquema = Path(ruta_esquema)
        self.esquema = self._cargar_esquema()

    def _cargar_esquema(self) -> dict[str, Any]:
        """Carga el esquema desde archivo YAML."""
        try:
            with open(self.ruta_esquema, encoding="utf-8") as f:
                return yaml.safe_load(f) or {}
        except FileNotFoundError:
            raise FileNotFoundError(f"Esquema no encontrado: {self.ruta_esquema}")
        except yaml.YAMLError as e:
            raise ValueError(f"Esquema YAML malformado: {e}")

    def validar(self, config: dict[str, Any]) -> ResultadoValidacion:
        """Valida una configuración contra el esquema."""
        resultado = ResultadoValidacion(valido=True)
        # Trabajar con una copia para no modificar el original
        config_validada = self._copiar_config(config)
        self._validar_objeto(config_validada, self.esquema.get("propiedades", {}), "", resultado)
        if resultado.valido:
            self._aplicar_defectos(config_validada, self.esquema.get("propiedades", {}), "", resultado)
            self._resolver_referencias(config_validada, resultado)
        resultado.configuracion = config_validada
        return resultado

    def _copiar_config(self, config: dict[str, Any]) -> dict[str, Any]:
        """Crea una copia profunda de la configuración."""
        import copy
        return copy.deepcopy(config)

    def _validar_objeto(self, valor: Any, propiedades_esquema: dict[str, Any],
                        ruta_base: str, resultado: ResultadoValidacion) -> None:
        """Valida un objeto contra sus propiedades definidas en el esquema."""
        if not isinstance(valor, dict):
            return

        # Verificar campos requeridos
        for nombre_campo, def_campo in propiedades_esquema.items():
            ruta_campo = f"{ruta_base}.{nombre_campo}" if ruta_base else nombre_campo
            requerido = def_campo.get("requerido", False)

            if nombre_campo not in valor:
                if requerido:
                    resultado.agregar_error(
                        campo=nombre_campo,
                        mensaje=f"Campo requerido '{nombre_campo}' no presente",
                        ruta=ruta_base
                    )
                continue

            valor_campo = valor[nombre_campo]
            self._validar_campo(valor_campo, def_campo, nombre_campo, ruta_campo, resultado)

            # Validar objeto anidado recursivamente
            if def_campo.get("tipo") == "objeto" and "propiedades" in def_campo:
                self._validar_objeto(valor_campo, def_campo["propiedades"], ruta_campo, resultado)

            # Validar array
            if def_campo.get("tipo") == "array" and "items" in def_campo:
                self._validar_array(valor_campo, def_campo["items"], ruta_campo, resultado)

    def _validar_campo(self, valor: Any, definicion: dict[str, Any],
                       nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida un campo individual según su definición."""
        tipo_esperado = definicion.get("tipo")
        if not tipo_esperado:
            return

        tipo_python = self.TIPOS_VALIDOS.get(tipo_esperado)
        if not tipo_python:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Tipo desconocido en esquema: {tipo_esperado}",
                ruta=ruta
            )
            return

        # Validación de tipo
        if not isinstance(valor, tipo_python):
            # Permitir conversión de int a float
            if tipo_esperado == "flotante" and isinstance(valor, int):
                pass
            else:
                resultado.agregar_error(
                    campo=nombre_campo,
                    mensaje=f"Tipo incorrecto: se esperaba {tipo_esperado}, recibido {type(valor).__name__}",
                    valor_recibido=valor,
                    valor_esperado=tipo_esperado,
                    ruta=ruta
                )
                return

        # Validaciones específicas por tipo
        if tipo_esperado == "entero" and isinstance(valor, int):
            self._validar_entero(valor, definicion, nombre_campo, ruta, resultado)
        elif tipo_esperado == "flotante" and isinstance(valor, (int, float)):
            self._validar_flotante(float(valor), definicion, nombre_campo, ruta, resultado)
        elif tipo_esperado == "cadena" and isinstance(valor, str):
            self._validar_cadena(valor, definicion, nombre_campo, ruta, resultado)
        elif tipo_esperado == "array" and isinstance(valor, list):
            self._validar_array_items(valor, definicion, nombre_campo, ruta, resultado)

        # Validar enum
        if "enum" in definicion:
            self._validar_enum(valor, definicion, nombre_campo, ruta, resultado)

        # Validar patrón regex
        if "patron" in definicion and tipo_esperado == "cadena" and isinstance(valor, str):
            self._validar_patron(valor, definicion, nombre_campo, ruta, resultado)

    def _validar_entero(self, valor: int, definicion: dict[str, Any],
                        nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida rangos para enteros."""
        if "minimo" in definicion and valor < definicion["minimo"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': valor {valor} menor que minimo permitido {definicion['minimo']}",
                valor_recibido=valor,
                valor_esperado=f">= {definicion['minimo']}",
                ruta=ruta
            )
        if "maximo" in definicion and valor > definicion["maximo"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': valor {valor} mayor que maximo permitido {definicion['maximo']}",
                valor_recibido=valor,
                valor_esperado=f"<= {definicion['maximo']}",
                ruta=ruta
            )

    def _validar_flotante(self, valor: float, definicion: dict[str, Any],
                          nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida rangos para flotantes."""
        if "minimo" in definicion and valor < definicion["minimo"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': valor {valor} menor que minimo permitido {definicion['minimo']}",
                valor_recibido=valor,
                valor_esperado=f">= {definicion['minimo']}",
                ruta=ruta
            )
        if "maximo" in definicion and valor > definicion["maximo"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': valor {valor} mayor que maximo permitido {definicion['maximo']}",
                valor_recibido=valor,
                valor_esperado=f"<= {definicion['maximo']}",
                ruta=ruta
            )

    def _validar_cadena(self, valor: str, definicion: dict[str, Any],
                        nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida longitud para cadenas."""
        if "min_longitud" in definicion and len(valor) < definicion["min_longitud"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': longitud {len(valor)} menor que minimo {definicion['min_longitud']}",
                valor_recibido=valor,
                valor_esperado=f"longitud >= {definicion['min_longitud']}",
                ruta=ruta
            )
        if "max_longitud" in definicion and len(valor) > definicion["max_longitud"]:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Campo '{nombre_campo}': longitud {len(valor)} mayor que maximo {definicion['max_longitud']}",
                valor_recibido=valor,
                valor_esperado=f"longitud <= {definicion['max_longitud']}",
                ruta=ruta
            )

    def _validar_array_items(self, valor: list, definicion: dict[str, Any],
                             nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida items de un array si hay definición de items."""
        if "items" not in definicion:
            return
        # La validación detallada de items se hace en _validar_array

    def _validar_array(self, valor: list, items_def: dict[str, Any],
                       ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida cada elemento de un array."""
        if not isinstance(valor, list):
            return

        tipo_item = items_def.get("tipo")
        tipo_python = self.TIPOS_VALIDOS.get(tipo_item) if tipo_item else None

        for i, item in enumerate(valor):
            ruta_item = f"{ruta}[{i}]"
            if tipo_python and not isinstance(item, tipo_python):
                # Permitir int -> float
                if not (tipo_item == "flotante" and isinstance(item, int)):
                    resultado.agregar_error(
                        campo=f"{ruta}[{i}]",
                        mensaje=f"Tipo incorrecto en array: se esperaba {tipo_item}, recibido {type(item).__name__}",
                        valor_recibido=item,
                        valor_esperado=tipo_item,
                        ruta=ruta
                    )

            # Validar rangos para items numéricos
            if tipo_item == "entero" and isinstance(item, int):
                self._validar_entero(item, items_def, f"{ruta}[{i}]", ruta, resultado)
            elif tipo_item == "flotante" and isinstance(item, (int, float)):
                self._validar_flotante(float(item), items_def, f"{ruta}[{i}]", ruta, resultado)
            elif tipo_item == "cadena" and isinstance(item, str):
                self._validar_cadena(item, items_def, f"{ruta}[{i}]", ruta, resultado)

    def _validar_enum(self, valor: Any, definicion: dict[str, Any],
                      nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida que el valor esté en la lista de valores permitidos."""
        valores_permitidos = definicion["enum"]
        if valor not in valores_permitidos:
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Valor '{valor}' no está en valores permitidos: {valores_permitidos}",
                valor_recibido=valor,
                valor_esperado=valores_permitidos,
                ruta=ruta
            )

    def _validar_patron(self, valor: str, definicion: dict[str, Any],
                        nombre_campo: str, ruta: str, resultado: ResultadoValidacion) -> None:
        """Valida que la cadena cumpla con el patrón regex."""
        patron = definicion["patron"]
        if not re.match(patron, valor):
            resultado.agregar_error(
                campo=nombre_campo,
                mensaje=f"Valor no coincide con patrón requerido: {patron}",
                valor_recibido=valor,
                valor_esperado=f"patrón: {patron}",
                ruta=ruta
            )

    def _aplicar_defectos(self, config: dict[str, Any], propiedades_esquema: dict[str, Any],
                          ruta_base: str, resultado: ResultadoValidacion) -> None:
        """Aplica valores por defecto a campos faltantes."""
        for nombre_campo, def_campo in propiedades_esquema.items():
            if nombre_campo in config:
                # Aplicar defectos recursivamente en objetos anidados
                if def_campo.get("tipo") == "objeto" and "propiedades" in def_campo:
                    if isinstance(config[nombre_campo], dict):
                        self._aplicar_defectos(config[nombre_campo], def_campo["propiedades"],
                                               f"{ruta_base}.{nombre_campo}" if ruta_base else nombre_campo,
                                               resultado)
                continue

            if "defecto" in def_campo:
                config[nombre_campo] = def_campo["defecto"]
                resultado.agregar_advertencia(
                    f"Campo '{nombre_campo}' no presente, usando valor por defecto: {def_campo['defecto']}"
                )

    def _resolver_referencias(self, config: dict[str, Any], resultado: ResultadoValidacion) -> None:
        """Resuelve referencias ${seccion.campo} en valores de cadena."""
        # Primero, aplanar la configuración para acceso fácil
        plano = self._aplanar_config(config)

        # Resolver referencias en todas las cadenas (modifica config in-place)
        resuelto = self._resolver_referencias_recursivo(config, plano, "", [], resultado)
        # Actualizar el config original con los valores resueltos
        config.clear()
        config.update(resuelto)

    def _aplanar_config(self, config: dict[str, Any], prefijo: str = "") -> dict[str, Any]:
        """Aplana un diccionario anidado para acceso por ruta de puntos."""
        plano = {}
        for clave, valor in config.items():
            ruta = f"{prefijo}.{clave}" if prefijo else clave
            plano[ruta] = valor
            if isinstance(valor, dict):
                plano.update(self._aplanar_config(valor, ruta))
        return plano

    def _resolver_referencias_recursivo(self, obj: Any, plano: dict[str, Any],
                                        ruta_actual: str, visitados: list[str],
                                        resultado: ResultadoValidacion) -> Any:
        """Resuelve referencias recursivamente en el objeto."""
        if isinstance(obj, str):
            return self._resolver_referencias_en_string(obj, plano, ruta_actual, visitados, resultado)
        elif isinstance(obj, dict):
            nuevo = {}
            for clave, valor in obj.items():
                nueva_ruta = f"{ruta_actual}.{clave}" if ruta_actual else clave
                nuevo[clave] = self._resolver_referencias_recursivo(valor, plano, nueva_ruta, visitados, resultado)
            return nuevo
        elif isinstance(obj, list):
            return [self._resolver_referencias_recursivo(item, plano, f"{ruta_actual}[{i}]", visitados, resultado)
                    for i, item in enumerate(obj)]
        return obj

    def _resolver_referencias_en_string(self, valor: str, plano: dict[str, Any],
                                        ruta_actual: str, visitados: list[str],
                                        resultado: ResultadoValidacion) -> str:
        """Resuelve referencias ${ruta} en una cadena, recursivamente."""
        patron_ref = re.compile(r"\$\{([^}]+)\}")

        def reemplazar(match: re.Match) -> str:
            ref = match.group(1)

            # Detectar referencia circular: si ref ya está en la cadena de resolución
            if ref in visitados:
                ciclo = " -> ".join(visitados + [ref])
                resultado.agregar_error(
                    campo=ruta_actual,
                    mensaje=f"Referencia circular detectada: {ciclo}",
                    valor_recibido=valor,
                    ruta=ruta_actual
                )
                return match.group(0)

            if ref not in plano:
                resultado.agregar_error(
                    campo=ruta_actual,
                    mensaje=f"Referencia a campo inexistente: {ref}",
                    valor_recibido=valor,
                    ruta=ruta_actual
                )
                return match.group(0)

            # Agregar a la cadena de resolución y resolver recursivamente
            visitados.append(ref)
            ref_valor = plano[ref]

            if isinstance(ref_valor, (dict, list)):
                resultado.agregar_error(
                    campo=ruta_actual,
                    mensaje=f"Referencia a objeto/array no escalar: {ref}",
                    valor_recibido=ref_valor,
                    ruta=ruta_actual
                )
                visitados.pop()
                return match.group(0)

            # Resolver recursivamente el valor referenciado (puede contener más referencias)
            ref_str = str(ref_valor)
            if "${" in ref_str:
                ref_str = self._resolver_referencias_en_string(ref_str, plano, ruta_actual, visitados, resultado)

            visitados.pop()
            return ref_str

        # Resolver iterativamente hasta que no queden referencias
        resuelto = valor
        max_iteraciones = 100  # Prevenir bucles infinitos
        for _ in range(max_iteraciones):
            if "${" not in resuelto:
                break
            nuevo = patron_ref.sub(reemplazar, resuelto)
            if nuevo == resuelto:
                break
            resuelto = nuevo

        return resuelto


def cargar_y_validar(ruta_config: str | Path, ruta_esquema: str | Path) -> ResultadoValidacion:
    """Carga una configuración YAML y la valida contra un esquema.

    Args:
        ruta_config: Ruta al archivo de configuración YAML
        ruta_esquema: Ruta al archivo de esquema YAML

    Returns:
        ResultadoValidacion con la configuración validada y errores si los hay
    """
    resultado = ResultadoValidacion(valido=True)

    # Cargar configuración
    try:
        with open(ruta_config, encoding="utf-8") as f:
            config = yaml.safe_load(f) or {}
    except FileNotFoundError:
        resultado.agregar_error(
            campo="archivo",
            mensaje=f"Archivo de configuración no encontrado: {ruta_config}"
        )
        return resultado
    except yaml.YAMLError as e:
        resultado.agregar_error(
            campo="archivo",
            mensaje=f"YAML malformado en configuración: {e}"
        )
        return resultado

    # Cargar y validar esquema
    try:
        esquema = EsquemaConfiguracion(ruta_esquema)
    except (FileNotFoundError, ValueError) as e:
        resultado.agregar_error(
            campo="esquema",
            mensaje=str(e)
        )
        return resultado

    # Validar
    resultado_validacion = esquema.validar(config)
    return resultado_validacion


def cargar_configuracion(ruta_config: str | Path, ruta_esquema: str | Path) -> dict[str, Any]:
    """Carga y valida una configuración, lanzando excepción si hay errores.

    Args:
        ruta_config: Ruta al archivo de configuración YAML
        ruta_esquema: Ruta al archivo de esquema YAML

    Returns:
        Diccionario con la configuración validada y defectos aplicados

    Raises:
        ValueError: Si la configuración no es válida
    """
    resultado = cargar_y_validar(ruta_config, ruta_esquema)
    if not resultado.valido:
        errores_str = "; ".join(str(e) for e in resultado.errores)
        raise ValueError(f"Configuración inválida: {errores_str}")
    return resultado.configuracion


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 3:
        print("Uso: parser_configuracion.py <config.yaml> <esquema.yaml>")
        sys.exit(1)

    resultado = cargar_y_validar(sys.argv[1], sys.argv[2])
    if resultado.valido:
        print("✓ Configuración válida")
        print(yaml.dump(resultado.configuracion, allow_unicode=True, sort_keys=False))
    else:
        print("✗ Configuración inválida")
        for error in resultado.errores:
            print(f"  - {error}")
        sys.exit(1)
