#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para libro_firmas.py (BAP1127T)."""
import hashlib
import json
import pytest

from libro_firmas import (
    ROLES,
    canonico,
    hash_entrada,
    agregar,
    verificar,
    firmas_de_version,
    firmador_ecdsa,
    verificador_ecdsa,
)


class TestCanonico:
    def test_canonico_orden_claves(self):
        entrada = {"z": 1, "a": 2, "m": 3}
        resultado = canonico(entrada)
        # Debe ser JSON con claves ordenadas
        assert resultado == b'{"a":2,"m":3,"z":1}'

    def test_canonico_sin_espacios(self):
        entrada = {"a": 1, "b": 2}
        resultado = canonico(entrada)
        assert b" " not in resultado
        assert resultado == b'{"a":1,"b":2}'

    def test_canonico_utf8(self):
        entrada = {"mensaje": "café"}
        resultado = canonico(entrada)
        assert resultado == '{"mensaje":"café"}'.encode("utf-8")

    def test_canonico_no_incluye_firma(self):
        entrada = {"a": 1, "firma": "xyz"}
        resultado = canonico(entrada)
        # La firma nunca entra en el canónico
        assert b"firma" not in resultado


class TestHashEntrada:
    def test_hash_entrada_consistente(self):
        entrada = {"v": 1, "version": "1.0.0", "sha": "abc123", "rol": "pruebas"}
        h1 = hash_entrada(entrada)
        h2 = hash_entrada(entrada)
        assert h1 == h2
        assert len(h1) == 64  # sha256 hex

    def test_hash_entrada_diferente_por_contenido(self):
        e1 = {"v": 1, "version": "1.0.0"}
        e2 = {"v": 1, "version": "1.0.1"}
        assert hash_entrada(e1) != hash_entrada(e2)


class TestAgregar:
    def firmar_falso(self, datos: bytes) -> str:
        """Firma falsa: 'F:' + sha256 del contenido."""
        return "F:" + hashlib.sha256(datos).hexdigest()

    def test_agregar_primera_entrada(self):
        libro = []
        nuevo_libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        assert len(nuevo_libro) == 1
        entrada = nuevo_libro[0]
        assert entrada["v"] == 1
        assert entrada["version"] == "1.0.0"
        assert entrada["sha"] == "abc123"
        assert entrada["rol"] == "pruebas"
        assert entrada["evidencia_sha256"] == "e" * 64
        assert entrada["t"] == 1000
        assert entrada["prev"] == ""
        assert "huella" in entrada
        assert len(entrada["huella"]) == 16
        assert "firma" in entrada
        # El libro original no se muta
        assert len(libro) == 0

    def test_agregar_segunda_entrada_prev_correcto(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        assert len(libro) == 2
        assert libro[1]["prev"] == hash_entrada(libro[0])

    def test_agregar_rol_invalido_lanza_valueerror(self):
        libro = []
        with pytest.raises(ValueError, match="rol.*no válido"):
            agregar(libro, "1.0.0", "abc123", "invalido", "e" * 64, 1000, self.firmar_falso)

    def test_agregar_evidencia_no_hex64_lanza_valueerror(self):
        libro = []
        with pytest.raises(ValueError, match="evidencia_sha256 debe ser hex de 64 caracteres"):
            agregar(libro, "1.0.0", "abc123", "pruebas", "no-es-hex", 1000, self.firmar_falso)
        with pytest.raises(ValueError, match="evidencia_sha256 debe ser hex de 64 caracteres"):
            agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 63, 1000, self.firmar_falso)
        with pytest.raises(ValueError, match="evidencia_sha256 debe ser hex de 64 caracteres"):
            agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 65, 1000, self.firmar_falso)

    def test_agregar_huella_calculada_sin_huella(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        entrada = libro[0]
        # huella = primeros 16 hex de sha256 del canónico SIN huella
        entrada_sin_huella = {k: v for k, v in entrada.items() if k != "huella" and k != "firma"}
        esperado = hashlib.sha256(canonico(entrada_sin_huella)).hexdigest()[:16]
        assert entrada["huella"] == esperado

    def test_agregar_todos_los_roles_validos(self):
        libro = []
        for i, rol in enumerate(ROLES):
            libro = agregar(libro, f"1.0.{i}", f"sha{i}", rol, "e" * 64, 1000 + i, self.firmar_falso)
        assert len(libro) == len(ROLES)


class TestVerificar:
    def firmar_falso(self, datos: bytes) -> str:
        return "F:" + hashlib.sha256(datos).hexdigest()

    def verificar_falso(self, datos: bytes, firma: str, rol: str) -> bool:
        esperado = "F:" + hashlib.sha256(datos).hexdigest()
        return firma == esperado

    def test_verificar_cadena_de_3_ok(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        libro = agregar(libro, "1.0.2", "ghi789", "produccion", "a" * 64, 3000, self.firmar_falso)
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is True
        assert resultado["rotura"] is None

    def test_verificar_alterar_entrada_intermedia_rompe_en_indice(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        libro = agregar(libro, "1.0.2", "ghi789", "produccion", "a" * 64, 3000, self.firmar_falso)
        # Alterar la entrada del medio
        libro[1]["version"] = "1.0.999"
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is False
        assert resultado["rotura"]["indice"] == 1

    def test_verificar_reordenar_rompe(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        libro = agregar(libro, "1.0.2", "ghi789", "produccion", "a" * 64, 3000, self.firmar_falso)
        # Reordenar
        libro_reordenado = [libro[1], libro[0], libro[2]]
        resultado = verificar(libro_reordenado, self.verificar_falso)
        assert resultado["ok"] is False
        # Debe romper en el primer índice donde prev no coincide
        assert resultado["rotura"]["indice"] == 0 or resultado["rotura"]["indice"] == 1

    def test_verificar_rol_invalido_en_entrada_rompe(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        # Cambiar rol a uno inválido (la huella se rompe primero porque incluye el rol)
        libro[1]["rol"] = "invalido"
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is False
        assert resultado["rotura"]["indice"] == 1
        # La huella falla primero porque incluye el rol en su cálculo
        assert "huella" in resultado["rotura"]["motivo"].lower()

    def test_verificar_t_que_retrocede_rompe(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 2000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 1000, self.firmar_falso)  # t retrocede
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is False
        assert resultado["rotura"]["indice"] == 1
        assert "t" in resultado["rotura"]["motivo"].lower() or "tiempo" in resultado["rotura"]["motivo"].lower()

    def test_verificar_huella_incorrecta_rompe(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        # Corromper huella
        libro[1]["huella"] = "0" * 16
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is False
        assert resultado["rotura"]["indice"] == 1

    def test_verificar_firma_invalida_rompe(self):
        libro = []
        libro = agregar(libro, "1.0.0", "abc123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "def456", "malla", "f" * 64, 2000, self.firmar_falso)
        # Corromper firma
        libro[1]["firma"] = "F:" + "0" * 64
        resultado = verificar(libro, self.verificar_falso)
        assert resultado["ok"] is False
        assert resultado["rotura"]["indice"] == 1

    def test_verificar_libro_vacio_ok(self):
        resultado = verificar([], self.verificar_falso)
        assert resultado["ok"] is True
        assert resultado["rotura"] is None


class TestFirmasDeVersion:
    def firmar_falso(self, datos: bytes) -> str:
        return "F:" + hashlib.sha256(datos).hexdigest()

    def verificar_falso(self, datos: bytes, firma: str, rol: str) -> bool:
        esperado = "F:" + hashlib.sha256(datos).hexdigest()
        return firma == esperado

    def test_firmas_de_version_cadena_valida(self):
        libro = []
        libro = agregar(libro, "1.0.0", "sha123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "sha123", "malla", "f" * 64, 2000, self.firmar_falso)
        libro = agregar(libro, "1.0.2", "sha456", "produccion", "a" * 64, 3000, self.firmar_falso)
        roles = firmas_de_version(libro, "sha123")
        assert roles == {"pruebas", "malla"}

    def test_firmas_de_version_cadena_invalida_devuelve_vacio(self):
        libro = []
        libro = agregar(libro, "1.0.0", "sha123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        libro = agregar(libro, "1.0.1", "sha123", "malla", "f" * 64, 2000, self.firmar_falso)
        # Corromper
        libro[1]["version"] = "1.0.999"
        roles = firmas_de_version(libro, "sha123")
        assert roles == set()

    def test_firmas_de_version_sha_inexistente_devuelve_vacio(self):
        libro = []
        libro = agregar(libro, "1.0.0", "sha123", "pruebas", "e" * 64, 1000, self.firmar_falso)
        roles = firmas_de_version(libro, "sha999")
        assert roles == set()


class TestECDSA:
    def test_firmador_ecdsa_sin_cryptography_lanza_runtimeerror(self):
        # Si cryptography no está disponible, debe lanzar RuntimeError
        try:
            import cryptography
            # Si está disponible, la función debe existir y funcionar
            # No probamos con claves reales aquí (regla: sin claves en el repo)
        except ImportError:
            with pytest.raises(RuntimeError, match="falta cryptography"):
                firmador_ecdsa(b"clave-falsa")

    def test_verificador_ecdsa_sin_cryptography_lanza_runtimeerror(self):
        try:
            import cryptography
        except ImportError:
            with pytest.raises(RuntimeError, match="falta cryptography"):
                verificador_ecdsa(b"clave-falsa")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])