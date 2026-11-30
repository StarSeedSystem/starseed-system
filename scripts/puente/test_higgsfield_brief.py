"""
Tests para higgsfield_brief.py - briefs desde el sistema de diseño que aprenden de cada aprobación.
"""

import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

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
    comando_create,
    comando_es_create,
    sha256_orden,
    clave_orden,
    ya_propuesta,
    cotizacion_comando,
    credito_de_salida,
    etapas_aprobadas_1_5,
    siguiente_paso_flujo,
)

import agente_sintesis as A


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


class TestOrdenesReales:
    """HGF1129C: la orden de Higgsfield tiene la sintaxis real y se deduplica por sha256."""

    def test_comando_create_tiene_sintaxis_real(self):
        comando = comando_create(
            "magi_2", "un plano áureo de cristal líquido", 5, "1080p",
            "03 Bocetos Blender/fotograma-inicio.png",
        )
        assert comando[:3] == ["higgsfield", "generate", "create"]
        assert comando[3] == "magi_2"
        assert comando[comando.index("--prompt") + 1] == "un plano áureo de cristal líquido"
        assert comando[comando.index("--duration") + 1] == "5"
        assert comando[comando.index("--resolution") + 1] == "1080p"
        assert comando[comando.index("--image") + 1].endswith(".png")

    def test_comando_sin_resolucion_ni_imagen_es_valido(self):
        comando = comando_create("seedance_2_0_mini", "borrador", 5)
        assert "--resolution" not in comando
        assert "--image" not in comando
        assert comando_es_create(comando)

    def test_sintaxis_vieja_no_es_create(self):
        vieja = ["higgsfield", "generate", "seedance_2_0", "--duration", "5", "--prompt", "marca"]
        assert not comando_es_create(vieja)
        assert not comando_es_create([])

    def test_sha256_cambia_con_la_orden(self):
        uno = comando_create("magi_2", "uno", 5, "1080p")
        otro = comando_create("magi_2", "otro", 5, "1080p")
        assert sha256_orden(uno) == sha256_orden(list(uno))
        assert sha256_orden(uno) != sha256_orden(otro)

    def test_clave_orden_ignora_id_y_fecha(self):
        orden = comando_create("magi_2", "marca", 5, "1080p")
        a = {"id": "HGF1", "fecha": "2026-11-17", "proyecto": "sistema-diseno",
             "pieza": "marca", "comando": orden}
        b = {"id": "HGF2", "fecha": "2026-11-21", "proyecto": "sistema-diseno",
             "pieza": "marca", "comando": list(orden)}
        assert clave_orden(a) == clave_orden(b)
        assert ya_propuesta(b, [a])

    def test_cotizacion_quita_la_imagen_y_pide_json(self):
        comando = comando_create("magi_2", "plano", 5, "1080p", "fotograma.png")
        coste = cotizacion_comando(comando)
        assert coste[:3] == ["higgsfield", "generate", "cost"]
        assert "--image" not in coste
        assert coste[-1] == "--json"

    def test_cotizacion_de_una_orden_invalida_es_vacia(self):
        assert cotizacion_comando(["higgsfield", "generate", "seedance_2_0"]) == []

    def test_credito_de_salida_parsea_json(self):
        assert credito_de_salida('{"credits": 12.5}') == 12.5
        assert credito_de_salida('{"creditos": 5}') == 5.0
        assert credito_de_salida("no es json") is None
        assert credito_de_salida("") is None


class TestPuertaDelPaquete:
    """HGF1129C: solo se propone gasto con las etapas 1 a 5 aprobadas."""

    def _paquete(self, aprobadas):
        etapas = {str(n): {"estado": "aprobado" if n in aprobadas else "borrador"}
                  for n in range(0, 9)}
        return {"clave": "sistema-diseno", "etapas": etapas}

    def test_las_cinco_etapas_abren_el_gasto(self):
        assert etapas_aprobadas_1_5(self._paquete({1, 2, 3, 4, 5}))
        assert not etapas_aprobadas_1_5(self._paquete({1, 2, 3, 4}))
        assert not etapas_aprobadas_1_5(self._paquete({0, 1, 2, 3, 4}))
        assert not etapas_aprobadas_1_5({})

    def test_siguiente_paso_sin_paquete_es_la_idea(self):
        paso = siguiente_paso_flujo({})
        assert paso["etapa"] == 0
        assert paso["gasta"] is False

    def test_siguiente_paso_salta_lo_ya_aprobado(self):
        paso = siguiente_paso_flujo(self._paquete({0, 1}))
        assert paso["etapa"] == 2
        assert paso["gasta"] is False


class TestGeneradorPropuestasCalidad:
    """HGF1129C: el generador diario cotiza, deduplica y respeta la puerta del paquete."""

    FECHA = "2026-11-19"
    AHORA = datetime(2026, 11, 19, 13, 54, tzinfo=timezone.utc)  # 07:54 CDMX

    def setup_method(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.raiz = os.path.join(self._tmp.name, "repo")
        os.makedirs(self.raiz)
        self.hgf = os.path.join(self.raiz, "starseed_memory_root", "produccion", "higgsfield")

    def teardown_method(self):
        self._tmp.cleanup()

    def _escribir(self, relativo, datos):
        ruta = os.path.join(self.raiz, relativo)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def _leer(self, relativo):
        with open(os.path.join(self.raiz, relativo), encoding="utf-8") as f:
            return json.load(f)

    def _paquete_aprobado(self, clave):
        etapas = {str(n): {"estado": "aprobado", "aprobador": "Maggasukha",
                           "fecha": "2026-11-19T00:00:00Z"} for n in range(1, 6)}
        self._escribir("starseed_memory_root/produccion/higgsfield/paquetes/%s.json" % clave,
                       {"clave": clave, "etapas": etapas})

    def _lanzar(self, credito=12.5, falla=False):
        llamadas = []

        def correr(argv):
            llamadas.append(list(argv))
            if falla:
                return {"codigo": 1, "stdout": "", "stderr": "sin sesión"}
            return {"codigo": 0, "stdout": json.dumps({"credits": credito})}

        correr.llamadas = llamadas
        return correr

    def test_sin_paquete_propone_el_siguiente_paso_y_no_gasta(self):
        lanzar = self._lanzar()
        propuestas = A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=lanzar)
        assert propuestas
        for p in propuestas:
            assert p["estado"] == "pendiente"
            assert p["gasta"] is False
            assert p["creditos_estimados"] == 0
            assert "siguiente_paso" in p
        assert lanzar.llamadas == []

    def test_paquete_aprobado_cotiza_y_usa_generate_create(self):
        self._paquete_aprobado("sistema-diseno")
        lanzar = self._lanzar(credito=12.5)
        propuestas = A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=lanzar)
        de_gasto = [p for p in propuestas if p.get("gasta") is True]
        assert de_gasto, "con el paquete aprobado debe proponer un gasto cotizado"
        p = de_gasto[0]
        assert p["proyecto"] == "sistema-diseno"
        assert p["creditos_estimados"] == 12.5
        assert p["comando"][1:3] == ["generate", "create"]
        assert p["modelo"] == "magi_2"
        assert lanzar.llamadas
        assert lanzar.llamadas[0][:3] == ["higgsfield", "generate", "cost"]
        assert "--image" not in lanzar.llamadas[0]
        seccion = A._seccion_higgsfield(propuestas)
        assert "12.5" in seccion
        assert "REQUIERE APROBACIÓN" in seccion

    def test_si_no_se_puede_cotizar_no_propone_gasto(self):
        self._paquete_aprobado("sistema-diseno")
        lanzar = self._lanzar(falla=True)
        propuestas = A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=lanzar)
        assert not [p for p in propuestas if p.get("gasta") is True]

    def test_no_repite_una_orden_ya_propuesta(self):
        self._paquete_aprobado("sistema-diseno")
        lanzar = self._lanzar(credito=12.5)
        primera = A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=lanzar)
        assert primera
        segunda = A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=lanzar)
        assert not [p for p in segunda if p.get("gasta") is True]
        guardadas = self._leer("starseed_memory_root/produccion/higgsfield/propuestas.json")
        gastos = [p for p in guardadas if p.get("gasta") is True]
        assert len(gastos) == len({clave_orden(p) for p in gastos})

    def test_marca_las_propuestas_viejas_como_sustituidas(self):
        viejas = [
            {"id": "HGF20261117001", "fecha": "2026-11-17", "proyecto": "sistema-diseno",
             "pieza": "referencia de marca animada", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "5",
                         "--prompt", "Brand reference animation"],
             "tomas": 1, "creditos_estimados": 12, "motivo": "vieja", "estado": "pendiente"},
            {"id": "HGF20261118001", "fecha": "2026-11-18", "proyecto": "recorrido-os",
             "pieza": "walkthrough de Nexus", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "10",
                         "--prompt", "Nexus walkthrough"],
             "tomas": 2, "creditos_estimados": 18, "motivo": "vieja", "estado": "pendiente"},
        ]
        self._escribir("starseed_memory_root/produccion/higgsfield/propuestas.json", viejas)
        A._generar_propuestas_higgsfield(
            self.raiz, self.FECHA, ahora=self.AHORA, lanzar=self._lanzar())
        guardadas = self._leer("starseed_memory_root/produccion/higgsfield/propuestas.json")
        por_id = {p["id"]: p for p in guardadas}
        for vieja in viejas:
            assert vieja["id"] in por_id
            assert por_id[vieja["id"]]["estado"] == "sustituida"
            assert por_id[vieja["id"]]["motivo_sustitucion"]


class TestContextoSinPropuestasSustituidas:
    """HGF1129C: el contexto de la síntesis no arrastra propuestas sustituidas."""

    def test_filtra_sustituidas_y_rechazadas_viejas(self):
        import contexto_sintesis as CS

        with tempfile.TemporaryDirectory() as tmp:
            carpeta = os.path.join(tmp, "starseed_memory_root", "produccion", "higgsfield")
            os.makedirs(carpeta)
            with open(os.path.join(carpeta, "propuestas.json"), "w", encoding="utf-8") as f:
                json.dump([
                    {"id": "h1", "estado": "pendiente"},
                    {"id": "h2", "estado": "sustituida"},
                    {"id": "h3", "estado": "aprobada"},
                ], f)
            vivas = CS._produccion_higgsfield(tmp)
        assert [p["id"] for p in vivas] == ["h1", "h3"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])