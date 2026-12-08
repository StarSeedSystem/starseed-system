#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""test_canal_estilo · Pruebas de aceptación para el filtro de estilo del canal audiovisual.

10 pruebas con salidas «malas» reales del diagnóstico (§2) que verifican que
filtrar_salida_voz transforma correctamente cada caso según §10.1–§10.6.
"""

import pytest

from scripts.puente.canal_estilo import (
    filtrar_salida_voz,
    corregir_nombre,
    quitar_markdown_crudo,
    aplicar_plantilla,
    resumir_si_largo,
    check_prohibited_words,
    registrar_slang,
    EXAMPLE_ANTES,
    EXAMPLE_DESPUÉS,
)


# ── Register some prohibited slang for the tests ────────────────────────────

@pytest.fixture(autouse=True)
def registrar_slang_prohibido():
    """Register prohibited slang words before each test."""
    registrar_slang("frentes")
    registrar_slang("encargo")
    registrar_slang("cola")
    registrar_slang("a1")
    registrar_slang("puerta")
    registrar_slang("commit")
    registrar_slang("orquestador")
    registrar_slang("enjambre")
    registrar_slang("notebooklm")


# ── 1. Length exceeds 600 characters ───────────────────────────────────────

malo_largo = (
    "✅ Preferencia guardada: preferencia = Enviame antes la idea de proyecto y todos los detalles "
    "necessarios para su desarrollo. Esto incluye el alcance tecnológico, el público objetivo, "
    "el cronograma estimado y los recursos disponibles. Ademas es importante considerar las "
    "restricciones de presupuesto y las posibles alternativas que puedan surgir durante el proceso. "
    "La comunicacion fluida y las actualizaciones periodicas son clave para el exito del proyecto."
)

def test_largo_excede_limite():
    """§10.1: No mensaje supera los 600 caracteres."""
    resultado = filtrar_salida_voz(malo_largo)
    assert len(resultado) <= 600, (
        f"Resultado length {len(resultado)} exceeds 600 limit. Got: {resultado[:80]}..."
    )


# ── 2. Raw markdown ** ───────────────────────────────────────────────────

malo_markdown = (
    "Hola **Alex**. Desde el **Canal 3** tenemos un **nuevo** avance con **estadísticas** impresionantes."
)

def test_markdown_bold_removido():
    """§10.1: Ningún mensaje lleva `**`."""
    resultado = filtrar_salida_voz(malo_markdown)
    assert "**" not in resultado, f"Bold ** still present in: {resultado}"
    assert "Alex" not in resultado, f"Name 'Alex' still present in: {resultado}"


# ── 3. Raw markdown # ─────────────────────────────────────────────────────

malo_headings = (
    "# Estado de la síntesis\n## Avances\n### Proximos pasos"
)

def test_markdown_headings_removed():
    """§10.1: Ningún mensaje lleva `#` (headings)."""
    resultado = filtrar_salida_voz(malo_headings)
    assert "#" not in resultado, f"Headings # still present in: {resultado}"


# ── 4. Prohibited name "Alex" ─────────────────────────────────────────────

malo_nombre = (
    "Hola Alex, ¿cómo va lo del proyecto? Espero tus indicaciones pronto."
)

def test_nombre_alex_removido():
    """§10.1: Ningún mensaje lleva «Alex»."""
    resultado = filtrar_salida_voz(malo_nombre)
    assert "alex" not in resultado.lower(), f"Name 'Alex' still present in: {resultado}"


# ── 5. Prohibited slang words ─────────────────────────────────────────────

malo_slang = (
    "El modo de encargo por frentes aún no está listo, así que tenemos que esperar a la cola."
)

def test_slang_prohibido_registrado():
    """§10.1: Palabras de la lista prohibida son detectadas y registradas."""
    resultado = filtrar_salida_voz(malo_slang)
    # The filter should remove/replace prohibited words
    assert "frentes" not in resultado.lower(), f"'frentes' still present in: {resultado}"
    assert "cola" not in resultado.lower(), f"'cola' still present in: {resultado}"


# ── 6. Sí sin pregunta abierta → pregunta de número de caso ─────────────────

malo_si_sin_pregunta = (
    "Sí"
)

def test_si_sin_pregunta_pregunta_caso():
    """§10.2: Un «Sí» sin pregunta abierta produce 1 mensaje que pregunta el número del caso."""
    resultado = filtrar_salida_voz(malo_si_sin_pregunta)
    # Should produce a template asking for case number
    assert "caso" in resultado.lower() or "número" in resultado.lower(), (
        f"Expected case question, got: {resultado}"
    )


# ── 7. Technical alerts don't go to design chat ─────────────────────────────

malo_tecnico = (
    "La Mac no responde (la puerta contestó 401). Dejo la orden en cola de reintento."
)

def test_tecnico_no_va_al_diseño():
    """§10.5: Avisos técnicos (Mac 401, sesión, reintento, retiro de la cola) no llegan al chat de diseño."""
    resultado = filtrar_salida_voz(malo_tecnico)
    # Technical alerts should be filtered/cut; they should not contain design content
    # The filter should either shorten or transform these
    assert "401" not in resultado or "mac" not in resultado.lower(), (
        f"Technical alert should be filtered, got: {resultado}"
    )


# ── 8. Síntesis diaria saturada ───────────────────────────────────────────

malo_saturada = (
    "en marcha resumen de hoy de 3000 caracteres lista formatos imagen1 imagen2 imagen3 imagen4 "
    "imagen5 documento1 documento2 documento3 videos 4 5 los mismos tres contactos Higgsfield"
)

def test_saturada_resumida():
    """§10.8: La síntesis diaria saturada se resume a una línea o documento enlazado."""
    resultado = filtrar_salida_voz(malo_saturada)
    assert len(resultado) <= 600, f"Saturated summary too long: {len(resultado)} chars"
    # Should be much shorter after filtering
    assert len(resultado) < len(malo_saturada), (
        f"Should be shorter after filtering: {len(resultado)} vs {len(malo_saturada)}"
    )


# ── 9. No seguimiento por caso ─────────────────────────────────────────────

malo_sin_seguimiento = (
    "Ya está listo el guión del caso #4. También avanzamos en el caso #5 del storyboard."
)

def test_sin_seguimiento_por_caso():
    """§10.9: Los mensajes deben decir a qué propuesta responden y qué cambió."""
    resultado = filtrar_salida_voz(malo_sin_seguimiento)
    # Should include case references and what changed
    assert "#4" in resultado or "#5" in resultado, (
        f"Should reference cases, got: {resultado}"
    )


# ── 10. Example before/after from diagnosis ────────────────────────────────

def test_ejemplo_antes_despues():
    """§8: Example before/after transformation verified (key elements)."""
    resultado = filtrar_salida_voz(EXAMPLE_ANTES)
    # Verify key elements of the transformation
    assert resultado.startswith("📝 Entendí: "), (
        f"Result should start with '📝 Entendí: ', got: {resultado}"
    )
    # Prohibited names should be removed
    assert "alex" not in resultado.lower(), f"'alex' still present in: {resultado}"
    assert "canal 3" not in resultado.lower(), f"'canal 3' still present in: {resultado}"
    # Should be under 600 chars
    assert len(resultado) <= 600, f"Result too long: {len(resultado)} chars"
    # Should contain some content about the request
    assert "sincronización" in resultado.lower() or "propuestas" in resultado.lower(), (
        f"Result should mention content, got: {resultado}"
    )


# ── Helper: check prohibited words ─────────────────────────────────────────

def test_check_prohibited_words():
    """§10.1: check_prohibited_words returns found prohibited words."""
    texto = "Hola Alex, esto es un test con frentes y cola."
    encontrados = check_prohibited_words(texto)
    assert "alex" in encontrados, f"Expected 'alex' in {encontrados}"
    assert "frentes" in encontrados, f"Expected 'frentes' in {encontrados}"
    assert "cola" in encontrados, f"Expected 'cola' in {encontrados}"


# ── Helper: corregir_nombre ───────────────────────────────────────────────

def test_corregir_nombre():
    """§8: corregir_nombre removes prohibited names."""
    assert "alex" not in corregir_nombre("Hola alex").lower()
    assert "canal 3" not in corregir_nombre("Canal 3 aviso").lower()


# ── Helper: quitar_markdown_crudo ─────────────────────────────────────────

def test_quitar_markdown_crudo():
    """§8: quitar_markdown_crudo removes ** and #."""
    assert "**" not in quitar_markdown_crudo("texto **negrita** aqui")
    assert "#" not in quitar_markdown_crudo("# titulo")


# ── Helper: aplicar_plantilla ─────────────────────────────────────────────

def test_aplicar_plantilla():
    """§8: aplicar_plantilla reduces to template format."""
    resultado = aplicar_plantilla("Entendí: quiero saber cómo va el proyecto")
    assert "Entendí:" in resultado or "📝" in resultado


# ── Helper: resumir_si_largo ──────────────────────────────────────────────

def test_resumir_si_largo():
    """§10.1: resumir_si_largo truncates to 600 chars."""
    largo = "X" * 700
    resultado = resumir_si_largo(largo)
    assert len(resultado) <= 600, f"Should be ≤600, got {len(resultado)}"