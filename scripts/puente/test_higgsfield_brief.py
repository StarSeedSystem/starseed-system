"""
Tests para higgsfield_brief.py - briefs desde el sistema de diseño que aprenden de cada aprobación.
"""

import json
import tempfile
from pathlib import Path
from unittest.mock import Mock, patch

import pytest

from scripts.puente.higgsfield_brief import (
    FaseMatriz,
    ProyectoHiggsfield,
    PiezaVideo,
    BriefHiggsfield,
    HiggsfieldBriefBuilder,
    BibliotecaAprendizaje,
    TokensDiseno,
    estimar_creditos,
    cargar_tokens_desde_archivo,
    clave_propuesta,
    comando_generar,
    costear_orden,
    elegir_modelo,
    marcar_sustituidas,
    orden_valida,
    puerta_paquete,
)


class TestTokensDiseno:
    """Tests para la carga y uso de tokens de diseño."""

    def test_tokens_tienen_paleta_trinity(self):
        tokens = TokensDiseno.por_defecto()
        assert tokens.zenith == "#007FFF"
        assert tokens.horizonte == "#10B981"
        assert tokens.logica == "#FFBF00"
        assert tokens.anchor == "#DC143C"

    def test_tokens_tienen_colores_base(self):
        tokens = TokensDiseno.por_defecto()
        assert tokens.noche == "#0A0F1D"
        assert tokens.nieve == "#F8F9FA"

    def test_tokens_tienen_tipografias(self):
        tokens = TokensDiseno.por_defecto()
        assert "Satoshi" in tokens.font_display
        assert "Rajdhani" in tokens.font_titular
        assert "Inter" in tokens.font_cuerpo
        assert "JetBrains Mono" in tokens.font_codigo

    def test_tokens_tienen_geometria_sagrada(self):
        tokens = TokensDiseno.por_defecto()
        assert tokens.aureo == 1.618
        assert tokens.radio_sm == "4px"
        assert tokens.radio_md == "12px"
        assert tokens.radio_lg == "24px"
        assert tokens.radio_xl == "42px"

    def test_cargar_tokens_desde_archivo(self, tmp_path):
        tokens_json = {
            "tokens": {
                "--ss-zenith": "#007FFF",
                "--ss-horizonte": "#10B981",
                "--ss-logica": "#FFBF00",
                "--ss-anchor": "#DC143C",
                "--ss-nieve": "#F8F9FA",
                "--ss-noche": "#0A0F1D",
                "--ss-font-display": "'Satoshi', 'Rajdhani', 'Inter', system-ui, sans-serif",
                "--ss-font-titular": "'Rajdhani', 'Inter', system-ui, sans-serif",
                "--ss-font-organica": "'Quicksand', 'Inter', system-ui, sans-serif",
                "--ss-font-cuerpo": "'Inter', system-ui, sans-serif",
                "--ss-font-codigo": "'JetBrains Mono', ui-monospace, monospace",
                "--ss-radio-sm": "4px",
                "--ss-radio-md": "12px",
                "--ss-radio-lg": "24px",
                "--ss-radio-xl": "42px",
                "--ss-aureo": "1.618",
            }
        }
        tokens_file = tmp_path / "tokens.json"
        tokens_file.write_text(json.dumps(tokens_json))

        tokens = cargar_tokens_desde_archivo(tokens_file)
        assert tokens.zenith == "#007FFF"
        assert tokens.aureo == 1.618


class TestFaseMatriz:
    """Tests para las fases de la Matriz."""

    def test_fases_existen(self):
        assert FaseMatriz.SEMILLA.value == "semilla"
        assert FaseMatriz.FRUTO_COSECHA.value == "fruto_y_cosecha"
        assert FaseMatriz.MENTE_DIGITAL.value == "mente_digital"

    def test_fase_semilla_tiene_configuracion(self):
        config = FaseMatriz.SEMILLA.configuracion()
        assert "luz" in config
        assert "camara" in config
        assert "movimiento" in config
        assert "referentes" in config
        # Semilla: punto de luz, inversión, mitosis
        assert "punto de luz" in config["referentes"].lower()
        assert "mitosis" in config["referentes"].lower()

    def test_fase_fruto_cosecha_tiene_configuracion(self):
        config = FaseMatriz.FRUTO_COSECHA.configuracion()
        assert "luz" in config
        assert "camara" in config
        assert "movimiento" in config
        assert "referentes" in config
        # Fruto y Cosecha: vesica piscis, flor de la vida, crecimiento φ
        assert "vesica" in config["referentes"].lower()
        assert "flor de la vida" in config["referentes"].lower()

    def test_fase_mente_digital_tiene_configuracion(self):
        config = FaseMatriz.MENTE_DIGITAL.configuracion()
        assert "luz" in config
        assert "camara" in config
        assert "movimiento" in config
        assert "referentes" in config
        # Mente Digital: metatrón, sólidos platónicos, red
        assert "metatrón" in config["referentes"].lower() or "metatron" in config["referentes"].lower()
        assert "platónicos" in config["referentes"].lower() or "platonicos" in config["referentes"].lower()


class TestProyectoHiggsfield:
    """Tests para proyectos de Higgsfield."""

    def test_proyectos_conocidos(self):
        proyectos = list(ProyectoHiggsfield)
        assert len(proyectos) >= 8
        ids = [p.value for p in proyectos]
        assert "sistema-diseno" in ids
        assert "recorrido-os" in ids
        assert "paz" in ids
        assert "manifiesto" in ids
        assert "fase-semilla" in ids
        assert "videos-4-5" in ids
        assert "personajes" in ids
        assert "redes" in ids

    def test_proyecto_tiene_project_id(self):
        proyecto = ProyectoHiggsfield.SISTEMA_DISENO
        assert proyecto.project_id == "b229e2b5-9ec1-4a73-9ba2-917a0968d11b"

    def test_proyecto_tiene_nombre_legible(self):
        proyecto = ProyectoHiggsfield.RECORRIDO_OS
        assert "StarSeed OS" in proyecto.nombre


class TestPiezaVideo:
    """Tests para tipos de pieza de video."""

    def test_piezas_existen(self):
        piezas = list(PiezaVideo)
        assert len(piezas) >= 5
        valores = [p.value for p in piezas]
        assert "imagen_referencia" in valores
        assert "plano_5s" in valores
        assert "plano_10s" in valores
        assert "voz" in valores
        assert "reencuadre" in valores


class TestHiggsfieldBriefBuilder:
    """Tests para el constructor de briefs."""

    def setup_method(self):
        self.builder = HiggsfieldBriefBuilder()
        self.tokens = TokensDiseno.por_defecto()

    def test_construir_brief_semilla_basico(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        assert isinstance(brief, BriefHiggsfield)
        assert brief.proyecto == ProyectoHiggsfield.SISTEMA_DISENO
        assert brief.pieza == PiezaVideo.PLANO_5S
        assert brief.fase == FaseMatriz.SEMILLA
        assert brief.prompt  # prompt no vacío
        assert brief.brief_tecnico  # brief técnico no vacío
        assert brief.creditos_estimados > 0
        assert brief.restricciones  # restricciones presentes

    def test_prompt_incluye_paleta_tokens(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        prompt = brief.prompt.lower()
        assert "#007fff" in prompt or "007fff" in prompt  # zenith
        assert "#10b981" in prompt or "10b981" in prompt  # horizonte
        assert "#ffbf00" in prompt or "ffbf00" in prompt  # logica
        assert "#dc143c" in prompt or "dc143c" in prompt  # anchor

    def test_prompt_incluye_configuracion_fase(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        prompt = brief.prompt.lower()
        # Configuración de luz de Semilla
        assert "punto de luz" in prompt or "point of light" in prompt
        # Configuración de cámara
        assert "cámara" in prompt or "camera" in prompt
        # Configuración de movimiento (sección MOVEMENT en inglés)
        assert "movement" in prompt

    def test_prompt_incluye_restricciones_marca(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        prompt = brief.prompt.lower()
        # Sin símbolo ni logotipos
        assert "símbolo" in prompt or "symbol" in prompt or "logo" in prompt
        assert "no" in prompt or "sin" in prompt or "without" in prompt
        # Posproducción
        assert "posproducción" in prompt or "postproducción" in prompt or "post-production" in prompt

    def test_brief_tecnico_tiene_estructura(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        tecnico = brief.brief_tecnico
        assert "paleta" in tecnico
        assert "luz" in tecnico
        assert "camara" in tecnico
        assert "movimiento" in tecnico
        assert "referentes_geometricos" in tecnico
        assert "restricciones" in tecnico
        assert "creditos_estimados" in tecnico

    def test_diferentes_fases_producen_diferentes_briefs(self):
        brief_semilla = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        brief_fruto = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.FRUTO_COSECHA,
            tokens=self.tokens,
        )

        brief_mente = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.MENTE_DIGITAL,
            tokens=self.tokens,
        )

        # Los prompts deben ser diferentes
        assert brief_semilla.prompt != brief_fruto.prompt
        assert brief_fruto.prompt != brief_mente.prompt
        assert brief_semilla.prompt != brief_mente.prompt

    def test_diferentes_proyectos_producen_diferentes_briefs(self):
        brief_sistema = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        brief_paz = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.PAZ,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        assert brief_sistema.prompt != brief_paz.prompt
        assert brief_sistema.brief_tecnico != brief_paz.brief_tecnico

    def test_diferentes_piezas_producen_diferentes_briefs(self):
        brief_5s = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        brief_10s = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_10S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )

        assert brief_5s.prompt != brief_10s.prompt
        assert brief_5s.creditos_estimados != brief_10s.creditos_estimados


class TestEstimarCreditos:
    """Tests para estimación de créditos."""

    def test_estimar_creditos_imagen_referencia(self):
        creditos = estimar_creditos(PiezaVideo.IMAGEN_REFERENCIA)
        assert creditos > 0
        assert creditos < 50  # Imagen debe ser barata

    def test_estimar_creditos_plano_5s(self):
        creditos = estimar_creditos(PiezaVideo.PLANO_5S)
        assert creditos > 0
        assert creditos < 200

    def test_estimar_creditos_plano_10s(self):
        creditos_5s = estimar_creditos(PiezaVideo.PLANO_5S)
        creditos_10s = estimar_creditos(PiezaVideo.PLANO_10S)
        assert creditos_10s > creditos_5s  # 10s cuesta más que 5s

    def test_estimar_creditos_voz(self):
        creditos = estimar_creditos(PiezaVideo.VOZ)
        assert creditos > 0
        assert creditos < 100

    def test_estimar_creditos_reencuadre(self):
        creditos = estimar_creditos(PiezaVideo.REENCUADRE)
        assert creditos > 0
        assert creditos < 100


class TestBibliotecaAprendizaje:
    """Tests para la biblioteca de aprendizaje."""

    def setup_method(self):
        self.temp_dir = tempfile.mkdtemp()
        self.biblioteca_path = Path(self.temp_dir) / "biblioteca.json"
        self.biblioteca = BibliotecaAprendizaje(ruta_archivo=self.biblioteca_path)
        self.builder = HiggsfieldBriefBuilder()
        self.tokens = TokensDiseno.por_defecto()

    def teardown_method(self):
        import shutil
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_guardar_y_cargar_entrada(self):
        brief = self.builder.construir_brief(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            pieza=PiezaVideo.PLANO_5S,
            fase=FaseMatriz.SEMILLA,
            tokens=self.tokens,
        )
        brief.id = "test-001"

        self.biblioteca.guardar_resultado(
            brief=brief,
            aprobado=True,
            nota="Buena composición, luz correcta",
            creditos_reales=48,
        )

        # Recargar biblioteca
        biblioteca2 = BibliotecaAprendizaje(ruta_archivo=self.biblioteca_path)
        entradas = biblioteca2.obtener_entradas(
            proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
            fase=FaseMatriz.SEMILLA,
        )

        assert len(entradas) == 1
        entrada = entradas[0]
        assert entrada["aprobado"] is True
        assert entrada["nota"] == "Buena composición, luz correcta"
        assert entrada["creditos_reales"] == 48
        assert entrada["creditos_estimados"] == brief.creditos_estimados

    def test_priorizar_patrones_aprobados(self):
        # Guardar varios resultados usando el builder para que incluyan patrones
        for i, aprobado in enumerate([True, False, True, True, False]):
            brief = self.builder.construir_brief(
                proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
                pieza=PiezaVideo.PLANO_5S,
                fase=FaseMatriz.SEMILLA,
                tokens=self.tokens,
            )
            # Sobrescribir ID para que sea predecible
            brief.id = f"test-{i:03d}"
            self.biblioteca.guardar_resultado(
                brief=brief,
                aprobado=aprobado,
                nota=f"Nota {i}",
                creditos_reales=50,
            )

        patrones = self.biblioteca.patrones_aprobados_por_proyecto_fase(
            ProyectoHiggsfield.SISTEMA_DISENO, FaseMatriz.SEMILLA
        )

        # Debe haber patrones de las 3 entradas aprobadas
        assert len(patrones) > 0
        # Cada patrón debe tener apariciones > 0
        assert all(p["apariciones"] > 0 for p in patrones)

    def test_estadisticas_proyecto_fase(self):
        for i in range(5):
            brief = self.builder.construir_brief(
                proyecto=ProyectoHiggsfield.RECORRIDO_OS,
                pieza=PiezaVideo.PLANO_10S,
                fase=FaseMatriz.FRUTO_COSECHA,
                tokens=self.tokens,
            )
            brief.id = f"stat-{i:03d}"
            self.biblioteca.guardar_resultado(
                brief=brief,
                aprobado=i % 2 == 0,
                nota=f"Nota {i}",
                creditos_reales=95 + i,
            )

        stats = self.biblioteca.estadisticas(ProyectoHiggsfield.RECORRIDO_OS, FaseMatriz.FRUTO_COSECHA)
        assert stats["total"] == 5
        assert stats["aprobados"] == 3
        assert stats["rechazados"] == 2
        assert stats["tasa_aprobacion"] == 0.6
        assert "creditos_promedio_estimados" in stats
        assert "creditos_promedio_reales" in stats


class TestIntegracionCatalogo:
    """Tests de integración con catálogo de costes (mock)."""

    def test_brief_usa_catalogo_para_estimar(self):
        tokens = TokensDiseno.por_defecto()

        with patch("scripts.puente.higgsfield_brief.obtener_coste_catalogo") as mock_catalogo:
            mock_catalogo.return_value = 75
            builder = HiggsfieldBriefBuilder()

            brief = builder.construir_brief(
                proyecto=ProyectoHiggsfield.SISTEMA_DISENO,
                pieza=PiezaVideo.PLANO_5S,
                fase=FaseMatriz.SEMILLA,
                tokens=tokens,
            )

            assert brief.creditos_estimados == 75
            assert mock_catalogo.called
            assert mock_catalogo.call_count == 1


class TestOrdenHiggsfield:
    """HGF1129C: la orden debe ser `higgsfield generate create <job_type> …`."""

    def test_comando_generar_usa_create_y_argumentos_reales(self):
        comando = comando_generar(
            "magi_2", "Plano de marca", duracion=5, resolucion="1080p",
            imagen="03 Bocetos Blender/inicio.png",
        )
        assert comando == [
            "higgsfield", "generate", "create", "magi_2",
            "--prompt", "Plano de marca", "--duration", "5",
            "--resolution", "1080p", "--image", "03 Bocetos Blender/inicio.png",
        ]
        assert orden_valida(comando)

    def test_la_sintaxis_vieja_sin_create_no_vale(self):
        vieja = ["higgsfield", "generate", "seedance_2_0", "--duration", "5",
                 "--prompt", "Brand reference animation"]
        assert not orden_valida(vieja)

    def test_una_orden_sin_prompt_o_duracion_no_vale(self):
        assert not orden_valida(["higgsfield", "generate", "create", "magi_2",
                                 "--duration", "5"])
        assert not orden_valida(["higgsfield", "generate", "create", "magi_2",
                                 "--prompt", "x"])

    def test_duracion_fuera_del_rango_no_vale(self):
        corta = comando_generar("magi_2", "x", duracion=2, resolucion="1080p")
        larga = comando_generar("magi_2", "x", duracion=60, resolucion="1080p")
        assert not orden_valida(corta)
        assert not orden_valida(larga)


class TestCotizarOrden:
    """El crédito sale de `generate cost`, nunca de un número inventado."""

    def test_cotiza_con_cost_y_los_mismos_argumentos(self):
        visto = []

        def cotizador(argv):
            visto.append(argv)
            return {"credits": 12.5}

        comando = comando_generar("magi_2", "Plano", duracion=5, resolucion="1080p")
        assert costear_orden(comando, cotizador=cotizador) == 12.5
        assert visto[0][:3] == ["higgsfield", "generate", "cost"]
        assert visto[0][3:] == comando[3:]

    def test_sin_cotizacion_no_hay_creditos(self):
        comando = comando_generar("magi_2", "Plano", duracion=5, resolucion="1080p")
        assert costear_orden(comando, cotizador=lambda _argv: None) is None
        assert costear_orden(comando, cotizador=lambda _argv: {"otra": 1}) is None

    def test_orden_invalida_no_se_cotiza(self):
        def cotizador(_argv):
            raise AssertionError("no debería cotizarse una orden inválida")

        vieja = ["higgsfield", "generate", "seedance_2_0", "--prompt", "x"]
        assert costear_orden(vieja, cotizador=cotizador) is None


class TestClavePropuesta:
    """Deduplicar por (proyecto, pieza, sha256 de la orden), no por fecha."""

    def _p(self, proyecto="sistema-diseno", pieza="referencia", prompt="Marca"):
        return {"proyecto": proyecto, "pieza": pieza,
                "comando": comando_generar("magi_2", prompt, duracion=5, resolucion="1080p")}

    def test_misma_orden_es_la_misma_clave(self):
        a, b = self._p(), self._p()
        b["id"] = "otro"
        assert clave_propuesta(a) == clave_propuesta(b)

    def test_cambiar_proyecto_pieza_o_orden_cambia_la_clave(self):
        base = clave_propuesta(self._p())
        assert base != clave_propuesta(self._p(proyecto="redes"))
        assert base != clave_propuesta(self._p(pieza="intro"))
        assert base != clave_propuesta(self._p(prompt="Otro plano"))


class TestPuertaPaquete:
    """Sin etapas 1 a 5 aprobadas no se propone gasto: se propone el paso siguiente."""

    def _paquete(self, aprobadas):
        etapas = {str(n): {"estado": "aprobado" if n in aprobadas else "borrador"}
                  for n in range(9)}
        return {"clave": "demo", "etapas": etapas}

    def test_con_las_etapas_uno_a_cinco_aprobadas_se_puede_gastar(self):
        puerta = puerta_paquete(self._paquete({1, 2, 3, 4, 5}))
        assert puerta["puede_gastar"] is True
        assert puerta["faltan"] == []

    def test_si_falta_una_etapa_no_se_gasta_y_se_dice_cual(self):
        puerta = puerta_paquete(self._paquete({0, 1, 2, 4, 5}))
        assert puerta["puede_gastar"] is False
        assert puerta["faltan"] == [3]
        assert puerta["siguiente_etapa"] == "3"
        assert puerta["siguiente_paso"]

    def test_sin_paquete_no_se_gasta_y_empieza_por_la_idea_o_el_guion(self):
        puerta = puerta_paquete(None)
        assert puerta["puede_gastar"] is False
        assert puerta["faltan"] == [1, 2, 3, 4, 5]
        assert puerta["siguiente_etapa"] in ("0", "1")


class TestModeloPorPlano:
    """§4: borrador 720p barato si hace falta, final MAGI-2 y premium con motivo."""

    def test_el_final_por_defecto_es_magi_2_1080p_con_fotograma(self):
        modelo = elegir_modelo()
        assert modelo["job_type"] == "magi_2"
        assert modelo["resolucion"] == "1080p"
        assert modelo["requiere_start_image"] is True

    def test_el_borrador_es_barato_y_720p(self):
        modelo = elegir_modelo(borrador=True)
        assert modelo["job_type"] == "seedance_2_0_mini"
        assert modelo["resolucion"] == "720p"

    def test_el_premium_solo_con_motivo(self):
        sin_motivo = elegir_modelo(motivo_premium="")
        con_motivo = elegir_modelo(motivo_premium="Plano clave de portada aprobado")
        assert sin_motivo["job_type"] == "magi_2"
        assert con_motivo["job_type"] == "cinema_studio_4_0"
        assert con_motivo["motivo"] == "Plano clave de portada aprobado"


class TestMarcarSustituidas:
    """Las viejas se conservan, pero dejan de contar como pendientes."""

    def test_marca_las_de_sintaxis_invalida_sin_borrarlas(self):
        viejas = [
            {"id": "HGF1", "estado": "pendiente", "proyecto": "sistema-diseno",
             "pieza": "referencia de marca animada",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--prompt", "Marca"]},
            {"id": "HGF2", "estado": "pendiente", "proyecto": "recorrido-os",
             "pieza": "walkthrough de Nexus",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--prompt", "Nexus"]},
        ]
        fuera, marcadas = marcar_sustituidas(viejas)
        assert marcadas == 2
        assert [p["id"] for p in fuera] == ["HGF1", "HGF2"]
        assert all(p["estado"] == "sustituida" for p in fuera)
        assert all(p["motivo_sustitucion"] for p in fuera)

    def test_una_orden_valida_y_ya_aprobada_no_se_toca(self):
        buena = {"id": "HGF3", "estado": "aprobada", "proyecto": "redes",
                 "pieza": "shorts", "comando": comando_generar(
                     "magi_2", "Plano", duracion=5, resolucion="1080p")}
        fuera, marcadas = marcar_sustituidas([buena])
        assert marcadas == 0
        assert fuera[0]["estado"] == "aprobada"


class TestPropuestasCalidad:
    """HGF1129C: el generador diario no gasta sin paquete aprobado ni sin cotización."""

    FECHA = "2026-11-19"

    def _generar(self, raiz, base_paquetes=None, cotizador=None):
        import sys
        from datetime import datetime, timezone
        directorio = str(Path(__file__).resolve().parent)
        if directorio not in sys.path:
            sys.path.insert(0, directorio)
        import agente_sintesis as A
        ahora = datetime(2026, 11, 19, 13, 54, tzinfo=timezone.utc)
        return A._generar_propuestas_higgsfield(
            str(raiz), self.FECHA, ahora=ahora,
            base_paquetes=str(base_paquetes) if base_paquetes else None,
            cotizador=cotizador,
        )

    def _paquete(self, base, clave, aprobadas):
        base.mkdir(parents=True, exist_ok=True)
        etapas = {str(n): {"estado": "aprobado" if n in aprobadas else "borrador"}
                  for n in range(9)}
        (base / ("%s.json" % clave)).write_text(
            json.dumps({"clave": clave, "etapas": etapas}), encoding="utf-8")

    def test_sin_paquete_no_propone_gasto(self, tmp_path):
        gastados = []

        def cotizador(argv):
            gastados.append(argv)
            return {"credits": 12.5}

        propuestas = self._generar(tmp_path, base_paquetes=tmp_path / "paquetes",
                                   cotizador=cotizador)
        assert propuestas
        for p in propuestas:
            assert p["creditos_estimados"] == 0
            assert not orden_valida(p["comando"])
        assert gastados == []

    def test_con_paquete_aprobado_propone_orden_real_y_cotizada(self, tmp_path):
        base = tmp_path / "paquetes"
        self._paquete(base, "sistema-diseno", {0, 1, 2, 3, 4, 5, 6})
        vistas = []

        def cotizador(argv):
            vistas.append(argv)
            return {"credits": 12.5}

        propuestas = self._generar(tmp_path, base_paquetes=base, cotizador=cotizador)
        gasto = [p for p in propuestas if p["proyecto"] == "sistema-diseno"]
        assert len(gasto) == 1
        propuesta = gasto[0]
        assert orden_valida(propuesta["comando"])
        assert propuesta["comando"][3] == "magi_2"
        assert "--image" in propuesta["comando"]
        assert propuesta["creditos_estimados"] == 12.5
        assert vistas and vistas[0][:3] == ["higgsfield", "generate", "cost"]

    def test_sin_cotizacion_no_propone_gasto(self, tmp_path):
        base = tmp_path / "paquetes"
        self._paquete(base, "sistema-diseno", {0, 1, 2, 3, 4, 5, 6})
        propuestas = self._generar(tmp_path, base_paquetes=base, cotizador=None)
        assert not any(orden_valida(p["comando"]) for p in propuestas)


class TestContextoHiggsfield:
    """El contexto de la síntesis no arrastra propuestas ya sustituidas."""

    def test_las_sustituidas_no_entran_en_el_contexto(self, tmp_path):
        import sys
        directorio = str(Path(__file__).resolve().parent)
        if directorio not in sys.path:
            sys.path.insert(0, directorio)
        import contexto_sintesis as CS
        carpeta = tmp_path / "starseed_memory_root" / "produccion" / "higgsfield"
        carpeta.mkdir(parents=True)
        (carpeta / "propuestas.json").write_text(json.dumps([
            {"id": "HGF1", "proyecto": "redes", "estado": "pendiente"},
            {"id": "HGF2", "proyecto": "redes", "estado": "sustituida"},
        ]), encoding="utf-8")
        vivas = CS._produccion_higgsfield(str(tmp_path))
        assert [p["id"] for p in vivas] == ["HGF1"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])