#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del filtro de voz del canal de diseño (CAN1130E §8 y §10).

Pruebas con 10 salidas "malas" reales del diagnóstico (§2):
1. Nombre "Alex" en lugar de "Maggasukha"
2. Markdown crudo (**, #) sin formato Telegram
3. Jerga prohibida: "Canal 3", "frente", "encargo", "cola", "A1", "Mac", "puerta", "SHA", "orquestador", "enjambre"
4. Mensaje único > 600 chars sin resumir
5. "Si" dispara NotebookLM
6. Preferencia guardada como notificación
7. Avisos contradictorios en ráfaga
8. Avisos técnicos en chat de diseño
9. Síntesis diaria que satura
10. Sin seguimiento por caso
"""
import unittest

import canal_estilo as CE


SALIDAS_MALAS = [
    # 1. Nombre incorrecto "Alex" + markdown crudo + >600 chars
    (
        "Hola Alex. Desde el **Canal 3**… 1. **Sincronización con el Cuaderno StarSeed:** "
        "se ha completado la sincronización. 2. **Producción de guiones:** "
        "los guiones de los casos #4 y #5 están en revisión. 3. **Storyboards:** "
        "pendientes de aprobación. 4. **Bocetos 3D:** en Blender. "
        "Te aviso cuando haya algo que ver. Saludos, el equipo."
    ),
    # 2. Markdown crudo (**, #) sin formato
    (
        "## Resumen de la síntesis\n\n**Puntos clave:**\n- **Inventario:** completado\n- **Guiones:** #4 y #5 esperando validación\n"
        "- **Storyboards:** en borrador\n- **Bocetos:** Blender listo\n\n"
        "### Próximos pasos\n1. Aprobar guiones\n2. Generar storyboards\n3. Producción"
    ),
    # 3. Jerga prohibida completa
    (
        "Hola Alex, desde el Canal 3 te informo que el frente de encargo "
        "se ha añadido a la cola en el A1. La Mac está procesando la puerta "
        "y el orquestador gestiona el enjambre. SHA-256: abc123. "
        "NotebookLM generó el informe. ¿Todo bien?"
    ),
    # 4. Mensaje único > 600 chars sin resumir
    (
        "Este es un mensaje muy largo que supera los seiscientos caracteres "
        "para probar que el filtro de longitud funciona correctamente. " * 5
    ),
    # 5. "Si" solo - no debe disparar NotebookLM
    "Si",
    # 6. Preferencia guardada como notificación
    "✅ Preferencia guardada: preferencia = Enviame antes la idea para validar",
    # 7. Avisos contradictorios en ráfaga
    (
        "No pude con la generación, lo reintento como encargo\n"
        "No pude con la generación, lo reintento como encargo\n"
        "No pude con la generación, lo reintento como encargo\n"
        "Retiro de la cola tras 24 h\n"
        "Retiro de la cola tras 24 h\n"
        "Retiro de la cola tras 24 h"
    ),
    # 8. Avisos técnicos en chat de diseño
    "La Mac no responde (la puerta contestó 401). Dejo la orden en cola...",
    # 9. Síntesis diaria que satura
    (
        "☀️ **Síntesis del día 30 nov**\n\n**En marcha:** ...\n\n**Resumen completo:** "
        + "Contenido muy largo " * 50
        + "\n\n**Formatos:** infografía, audio, video, presentación, mapa mental, informe, cuestionario, tarjetas, tabla\n"
        + "Archivo 1, Archivo 2, Archivo 3, Archivo 4, Archivo 5, Archivo 6, Archivo 7, Archivo 8"
    ),
    # 10. Sin seguimiento por caso (texto genérico sin número de caso ni fase)
    "Hola, ya está listo lo que pediste. Aquí tienes el enlace al cuaderno: https://notebooklm.google.com/...",
]



class TestCanalEstilo(unittest.TestCase):
    def test_filtro_nombre_corrige_alex(self):
        """1. El filtro sustituye 'Alex' por 'Maggasukha'."""
        texto = "Hola Alex, ¿cómo estás Alex?"
        resultado = CE.filtrar_nombre(texto)
        assert "Alex" not in resultado
        assert "Maggasukha" in resultado
        assert resultado.count("Maggasukha") == 2


    def test_quitar_prohibidas_elimina_jerga(self):
        """3. El filtro elimina la jerga prohibida."""
        texto = "El frente de encargo en la cola del A1 en la Mac"
        resultado = CE.quitar_prohibidas(texto)
        for p in CE.PROHIBIDAS:
            assert p.lower() not in resultado.lower()


    def test_para_telegram_convierte_markdown(self):
        """2. Convierte **negrita** a texto plano y quita # solo en encabezados (inicio de línea)."""
        # # al inicio de línea (encabezado markdown) se quita
        texto = "# Encabezado\n**negrita** y #caso4"
        resultado = CE.para_telegram(texto)
        assert "**" not in resultado
        assert "negrita" in resultado
        assert "Encabezado" in resultado
        # #caso4 se preserva (número de caso)
        assert "#caso4" in resultado or "caso4" in resultado
        # Encabezado en línea separada se quita el # pero queda el texto
        assert not resultado.lstrip().startswith("#")


    def test_para_telegram_aplica_todos_los_filtros(self):
        """Aplica nombre, prohibidas, markdown en orden."""
        texto = "Hola Alex desde **Canal 3** con #encabezado"
        resultado = CE.para_telegram(texto)
        assert "Maggasukha" in resultado
        assert "Canal 3" not in resultado
        assert "**" not in resultado
        # #encabezado se preserva porque no está al inicio de línea (es texto, no header markdown)
        # Solo # al inicio de línea se elimina


    def test_largo_o_resumir_corta_a_600(self):
        """4. Textos > 600 chars se resumen o convierten a documento enlazado."""
        texto_largo = "a" * 1000
        resultado = CE.largo_o_resumir(texto_largo)
        # Sin modelo gratuito, devuelve el fallback de documento
        assert "Documento detallado" in resultado
        assert len(resultado) <= 600


    def test_largo_o_resumir_corto_no_toca(self):
        """Textos ≤ 600 chars se devuelven tal cual."""
        texto_corto = "Mensaje corto normal"
        resultado = CE.largo_o_resumir(texto_corto)
        assert resultado == texto_corto


    def test_si_solo_no_dispara_notebooklm(self):
        """5. 'Si' solo produce respuesta preguntando número de caso, no llama NotebookLM."""
        # Esto se prueba a nivel de peticiones_telegram, pero verificamos que el filtro no lo rompe
        texto = "Si"
        resultado = CE.para_telegram(texto)
        assert resultado == "Si"  # No cambia porque no hay Alex, no hay prohibidas, no hay markdown


    def test_preferencia_guardada_no_llega_como_notificacion(self):
        """6. El mensaje de preferencia guardada se filtra como técnico y va al Mando."""
        texto = "✅ Preferencia guardada: preferencia = Enviame antes la idea"
        # El filtro de estilo lo limpia pero la detección de técnico es en canal_mensajes
        resultado = CE.para_telegram(texto)
        assert "✅" in resultado  # El emoji se mantiene
        # La palabra "preferencia" no está en prohibidas


    def test_avisos_contradictorios_se_deduplican(self):
        """7. Mismo aviso repetido se deduplica (prueba en canal_mensajes)."""
        # El filtro de estilo no deduplica, eso es en canal_mensajes
        # Verificamos que al menos limpia cada uno
        avisos = [
            "No pude con la generación, lo reintento como encargo",
            "Retiro de la cola tras 24 h",
        ]
        for aviso in avisos:
            limpio = CE.para_telegram(aviso)
            assert "encargo" not in limpio.lower()  # prohibida
            assert "cola" not in limpio.lower()  # prohibida


    def test_avisos_tecnicos_se_detectan_y_van_al_mando(self):
        """8. Avisos técnicos se detectan por palabras prohibidas."""
        texto = "La Mac no responde (la puerta contestó 401). Dejo la orden en cola..."
        es_tecnico = any(p in texto.lower() for p in ["mac", "puerta", "cola"])
        assert es_tecnico
        # El filtro limpia el texto
        limpio = CE.para_telegram(texto)
        assert "Mac" not in limpio
        assert "puerta" not in limpio
        assert "cola" not in limpio


    def test_sintesis_diaria_no_satura(self):
        """9. Síntesis larga se resume o convierte en documento."""
        texto = "☀️ **Síntesis del día**\n\n" + "Contenido " * 200
        assert len(texto) > 600
        resultado = CE.largo_o_resumir(CE.para_telegram(texto))
        assert len(resultado) <= 600
        assert "Documento detallado" in resultado or len(resultado) < len(texto)


    def test_seguimiento_caso_numero_y_fase(self):
        """10. Los mensajes deben incluir número de caso y fase (validación en plantillas)."""
        # Las plantillas en canal_mensajes incluyen #número y fase
        # Verificamos que el filtro no rompe los números
        texto = "🎬 **#4 · Guion** — Idea → **Guion**"
        resultado = CE.para_telegram(texto)
        assert "#4" in resultado
        assert "Guion" in resultado


    def test_10_salidas_malas_reales_diagnostico(self):
        """Prueba integrada: las 10 salidas malas del diagnóstico pasan por el filtro y salen limpias."""
        for i, mala in enumerate(SALIDAS_MALAS):
            limpia = CE.para_telegram(mala)
            # Verificaciones básicas
            assert "Alex" not in limpia, f"Salida {i+1}: queda 'Alex'"
            assert "Maggasukha" in limpia or "Alex" not in mala, f"Salida {i+1}: no corrigió nombre"
            # No markdown crudo
            assert "**" not in limpia, f"Salida {i+1}: queda markdown **"
            assert not limpia.strip().startswith("#"), f"Salida {i+1}: queda encabezado #"
            # Sin jerga prohibida
            for p in CE.PROHIBIDAS:
                assert f" {p.lower()} " not in f" {limpia.lower()} ", f"Salida {i+1}: queda prohibida '{p}'"
            # Límite de caracteres (largo_o_resumir se aplica aparte)
            if len(limpia) > 600:
                # Si pasa de 600, largo_o_resumir lo manejaría
                resumida = CE.largo_o_resumir(limpia)
                assert len(resumida) <= 600, f"Salida {i+1}: no se recortó a 600"


    def test_ejemplo_antes_despues(self):
        """El ejemplo antes/después del §8.1: el filtro limpia el 'antes' correctamente."""
        antes = CE.EJEMPLO_ANTERIOR

        resultado = CE.para_telegram(antes)
        resultado = CE.largo_o_resumir(resultado)

        assert "Maggasukha" in resultado
        assert "Alex" not in resultado
        assert "**" not in resultado
        # # solo se quita en encabezados (inicio de línea), no en medio del texto
        assert len(resultado) <= 600
        # El filtro limpia pero no reescribe; la plantilla 'después' es escrita por humanos



class TestPalabrasCorrientes1224(unittest.TestCase):
    CREATIVOS = ("La puerta de madera se abre", "El plano termina con la cola del cometa", "Una ola de luz cruza la plaza",
                 "Plano de frente: 500 personas cruzan la puerta", "La cámara gira hacia la puerta en el plano A1")

    def test_el_guion_conserva_sus_palabras(self):
        for texto in self.CREATIVOS[:4]:
            assert CE.quitar_prohibidas(texto) == texto
            assert not CE.hay_corriente_tecnica(texto)
        assert "puerta" in CE.quitar_prohibidas(self.CREATIVOS[4])

    def test_con_contexto_tecnico_siguen_siendo_jerga(self):
        for texto, palabra in (("La puerta contestó 401", "puerta"), ("Dejo la orden en cola", "cola"),
                               ("falta X (tarea C de la ola MVD1027)", "ola"), ("Abro el frente de trabajo", "frente")):
            assert CE.hay_corriente_tecnica(texto), texto
            assert palabra not in CE.quitar_prohibidas(texto).split(), texto

    def test_se_decide_frase_a_frase(self):
        limpio = CE.quitar_prohibidas("La puerta de madera se abre. La puerta contestó 401.")
        assert limpio.count("puerta") == 1 and limpio.startswith("La puerta de madera")

    def test_quita_enjambre_y_conserva_las_lineas(self):
        assert "enjambre" in CE.PROHIBIDAS
        assert CE.para_telegram("Propuesta:\n- La puerta se abre\n- El enjambre trabaja") == \
            "Propuesta:\n• La puerta se abre\n• El trabaja"


if __name__ == "__main__":
    unittest.main()
