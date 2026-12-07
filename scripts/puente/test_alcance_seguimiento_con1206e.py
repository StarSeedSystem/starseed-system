# -*- coding: utf-8 -*-
"""Pruebas de alcance_seguimiento.py (CON1206E).
Almacén PRIVADO de vínculos: listas, estados, historial, notas activas, recuerdo y resumen sin datos personales.
Tests sin red, sin disco real, sin claves: carpetas temporales e inyección de dependencias.
"""
import importlib.util
import json
import os
import shutil
import stat
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

CARPETA = os.path.dirname(os.path.abspath(__file__))
_espec = importlib.util.spec_from_file_location(
    "alcance_seguimiento", os.path.join(CARPETA, "alcance_seguimiento.py"))
_espec_cargador = getattr(_espec, "loader", None)
assert _espec is not None and _espec_cargador is not None
AS = importlib.util.module_from_spec(_espec)
_espec_cargador.exec_module(AS)

AHORA = datetime(2026, 12, 6, 22, 0, tzinfo=timezone.utc)

# Estados del contrato §3
ESTADOS_CADENA = [
    "descubierto", "investigado", "prospecto", "borrador", "aprobado",
    "enviado", "respondio", "en conversacion", "colabora"
]
ESTADOS_LATERALES = ["en pausa", "no interesa", "baja"]
TODOS_ESTADOS = ESTADOS_CADENA + ESTADOS_LATERALES


def _vinculo_base(**extra):
    base = {
        "id": "vin-test-1",
        "lista": "activistas",
        "nombre": "Proyecto Ejemplo",
        "enlace": "https://ejemplo.org",
        "estado": "descubierto",
        "fecha_creacion": AHORA.isoformat(),
        "historial": [],
        "notas_activas": [],
        "recuerdo": {
            "mensajes_enviados": [],
            "mensajes_recibidos": [],
            "resono": [],
            "temas_evitar": [],
        },
    }
    base.update(extra)
    return base


class PruebaAlmacen(unittest.TestCase):
    def setUp(self):
        self.casa = tempfile.mkdtemp(prefix="alcance-seguimiento-")

    def tearDown(self):
        shutil.rmtree(self.casa, ignore_errors=True)


class TestPermisos(PruebaAlmacen):
    def test_carpeta_700_y_archivos_600(self):
        """Carpeta 700 y archivos 600; nada bajo starseed_memory_root."""
        carpeta = AS.preparar_almacen(home=self.casa)
        self.assertEqual(stat.S_IMODE(os.stat(carpeta).st_mode), 0o700)
        for archivo in AS.ARCHIVOS.values():
            ruta = os.path.join(carpeta, archivo)
            self.assertTrue(os.path.exists(ruta))
            self.assertEqual(stat.S_IMODE(os.stat(ruta).st_mode), 0o600)

    def test_fuera_de_starseed_memory_root(self):
        """El almacén no puede vivir bajo starseed_memory_root."""
        bajo_espejo = os.path.join(self.casa, "starseed_memory_root", "x")
        with self.assertRaises(ValueError):
            AS.ruta_almacen(home=bajo_espejo)


class TestEstadosYTransiciones(PruebaAlmacen):
    """Transiciones válidas e inválidas según §3 del contrato."""

    def test_transiciones_validas_cadena_principal(self):
        """Avanza por la cadena principal en orden."""
        for i in range(len(ESTADOS_CADENA) - 1):
            actual = ESTADOS_CADENA[i]
            siguiente = ESTADOS_CADENA[i + 1]
            self.assertTrue(AS.es_transicion_valida(actual, siguiente),
                           f"{actual} -> {siguiente} debe ser válida")

    def test_transiciones_validas_a_laterales(self):
        """Desde varios estados se puede ir a laterales."""
        # Desde casi cualquier estado se puede ir a "en pausa"
        for estado in ESTADOS_CADENA:
            self.assertTrue(AS.es_transicion_valida(estado, "en pausa"),
                           f"{estado} -> en pausa debe ser válida")
        # "no interesa" y "baja" desde estados tempranos
        for estado in ["descubierto", "investigado", "prospecto", "borrador"]:
            self.assertTrue(AS.es_transicion_valida(estado, "no interesa"),
                           f"{estado} -> no interesa debe ser válida")
            self.assertTrue(AS.es_transicion_valida(estado, "baja"),
                           f"{estado} -> baja debe ser válida")
        # Desde estados avanzados también
        for estado in ["aprobado", "enviado", "respondio"]:
            self.assertTrue(AS.es_transicion_valida(estado, "no interesa"),
                           f"{estado} -> no interesa debe ser válida")
            self.assertTrue(AS.es_transicion_valida(estado, "baja"),
                           f"{estado} -> baja debe ser válida")

    def test_transiciones_desde_en_pausa(self):
        """Desde 'en pausa' se puede volver al estado anterior o avanzar."""
        # Volver al estado anterior (simulado pasando el estado anterior)
        self.assertTrue(AS.es_transicion_valida("en pausa", "investigado",
                                                estado_anterior="investigado"))
        self.assertTrue(AS.es_transicion_valida("en pausa", "prospecto",
                                                estado_anterior="prospecto"))
        # Avanzar también
        self.assertTrue(AS.es_transicion_valida("en pausa", "prospecto",
                                                estado_anterior="investigado"))

    def test_baja_es_para_siempre_sin_salida(self):
        """'baja' no tiene transiciones de salida (es terminal)."""
        for destino in TODOS_ESTADOS:
            if destino != "baja":
                self.assertFalse(AS.es_transicion_valida("baja", destino),
                                f"baja -> {destino} NO debe ser válida")

    def test_no_interesa_es_terminal(self):
        """'no interesa' no tiene transiciones de salida."""
        for destino in TODOS_ESTADOS:
            if destino != "no interesa":
                self.assertFalse(AS.es_transicion_valida("no interesa", destino),
                                f"no interesa -> {destino} NO debe ser válida")

    def test_no_saltar_estados_en_cadena(self):
        """No se pueden saltar estados en la cadena principal."""
        self.assertFalse(AS.es_transicion_valida("descubierto", "prospecto"))
        self.assertFalse(AS.es_transicion_valida("investigado", "borrador"))
        self.assertFalse(AS.es_transicion_valida("prospecto", "aprobado"))
        self.assertFalse(AS.es_transicion_valida("borrador", "enviado"))

    def test_no_retroceder_en_cadena(self):
        """No se puede retroceder en la cadena principal (solo vía 'en pausa')."""
        self.assertFalse(AS.es_transicion_valida("investigado", "descubierto"))
        self.assertFalse(AS.es_transicion_valida("prospecto", "investigado"))
        self.assertFalse(AS.es_transicion_valida("aprobado", "borrador"))
        self.assertFalse(AS.es_transicion_valida("enviado", "aprobado"))


class TestVinculos(PruebaAlmacen):
    """Crear, mover, anotar y recordar vínculos."""

    def test_crear_vinculo_minimo(self):
        """Crear vínculo con campos mínimos."""
        v = AS.crear_vinculo(
            id="vin-nuevo-1",
            lista="activistas",
            nombre="Nuevo Contacto",
            enlace="https://nuevo.org",
            home=self.casa,
        )
        self.assertEqual(v["id"], "vin-nuevo-1")
        self.assertEqual(v["lista"], "activistas")
        self.assertEqual(v["estado"], "descubierto")
        self.assertEqual(len(v["historial"]), 1)
        self.assertEqual(v["historial"][0]["estado"], "descubierto")

    def test_crear_vinculo_rechaza_id_duplicado(self):
        """No permite IDs duplicados en la misma lista."""
        AS.crear_vinculo(id="vin-dup", lista="activistas", nombre="A", enlace="https://a.org", home=self.casa)
        with self.assertRaises(ValueError):
            AS.crear_vinculo(id="vin-dup", lista="activistas", nombre="B", enlace="https://b.org", home=self.casa)

    def test_mover_estado_valido(self):
        """Mover estado con transición válida registra en historial."""
        AS.crear_vinculo(id="vin-move", lista="activistas", nombre="M", enlace="https://m.org", home=self.casa)
        v = AS.mover_estado(id="vin-move", lista="activistas", nuevo_estado="investigado",
                            quien="test", motivo="investigación inicial", home=self.casa, ahora=AHORA)
        self.assertEqual(v["estado"], "investigado")
        self.assertEqual(len(v["historial"]), 2)
        self.assertEqual(v["historial"][1]["estado"], "investigado")
        self.assertEqual(v["historial"][1]["quien"], "test")
        self.assertEqual(v["historial"][1]["motivo"], "investigación inicial")

    def test_mover_estado_invalido_lanza_error(self):
        """Transición inválida lanza ValueError y no cambia el estado."""
        AS.crear_vinculo(id="vin-err", lista="activistas", nombre="E", enlace="https://e.org", home=self.casa)
        with self.assertRaises(ValueError):
            AS.mover_estado(id="vin-err", lista="activistas", nuevo_estado="aprobado",
                            quien="test", motivo="salto", home=self.casa, ahora=AHORA)
        # Estado no cambió
        v = AS.obtener_vinculo("vin-err", "activistas", home=self.casa)
        self.assertEqual(v["estado"], "descubierto")

    def test_anotar_nota_activa(self):
        """Añade nota activa con texto, autor, próximo paso y fecha."""
        AS.crear_vinculo(id="vin-nota", lista="activistas", nombre="N", enlace="https://n.org", home=self.casa)
        v = AS.anotar(id="vin-nota", lista="activistas", texto="Revisar su último vídeo",
                      autor="test", proximo_paso="ver vídeo", fecha=AHORA, home=self.casa)
        self.assertEqual(len(v["notas_activas"]), 1)
        nota = v["notas_activas"][0]
        self.assertEqual(nota["texto"], "Revisar su último vídeo")
        self.assertEqual(nota["autor"], "test")
        self.assertEqual(nota["proximo_paso"], "ver vídeo")
        self.assertEqual(nota["fecha"], AHORA.isoformat())

    def test_agregar_recuerdo_mensaje_enviado(self):
        """Registra mensaje enviado en el recuerdo."""
        AS.crear_vinculo(id="vin-msg", lista="activistas", nombre="M", enlace="https://m.org", home=self.casa)
        v = AS.agregar_mensaje_enviado(id="vin-msg", lista="activistas",
                                       texto="Hola, vi tu vídeo...", canal="email",
                                       fecha=AHORA, home=self.casa)
        self.assertEqual(len(v["recuerdo"]["mensajes_enviados"]), 1)
        msg = v["recuerdo"]["mensajes_enviados"][0]
        self.assertEqual(msg["texto"], "Hola, vi tu vídeo...")
        self.assertEqual(msg["canal"], "email")
        self.assertEqual(msg["fecha"], AHORA.isoformat())

    def test_agregar_recuerdo_mensaje_recibido(self):
        """Registra mensaje recibido en el recuerdo."""
        AS.crear_vinculo(id="vin-msg-r", lista="activistas", nombre="M", enlace="https://m.org", home=self.casa)
        v = AS.agregar_mensaje_recibido(id="vin-msg-r", lista="activistas",
                                        texto="Gracias por escribir", canal="email",
                                        fecha=AHORA, home=self.casa)
        self.assertEqual(len(v["recuerdo"]["mensajes_recibidos"]), 1)
        msg = v["recuerdo"]["mensajes_recibidos"][0]
        self.assertEqual(msg["texto"], "Gracias por escribir")

    def test_agregar_resono(self):
        """Registra qué resonó en el recuerdo."""
        AS.crear_vinculo(id="vin-res", lista="activistas", nombre="R", enlace="https://r.org", home=self.casa)
        v = AS.agregar_resono(id="vin-res", lista="activistas",
                              tema="soberanía digital", cita="minuto 12:30",
                              fecha=AHORA, home=self.casa)
        self.assertEqual(len(v["recuerdo"]["resono"]), 1)
        r = v["recuerdo"]["resono"][0]
        self.assertEqual(r["tema"], "soberanía digital")
        self.assertEqual(r["cita"], "minuto 12:30")

    def test_agregar_tema_evitar(self):
        """Registra tema a evitar en el recuerdo."""
        AS.crear_vinculo(id="vin-evt", lista="activistas", nombre="E", enlace="https://e.org", home=self.casa)
        v = AS.agregar_tema_evitar(id="vin-evt", lista="activistas",
                                   tema="promoción comercial", motivo="no acepta ofertas",
                                   fecha=AHORA, home=self.casa)
        self.assertEqual(len(v["recuerdo"]["temas_evitar"]), 1)
        t = v["recuerdo"]["temas_evitar"][0]
        self.assertEqual(t["tema"], "promoción comercial")
        self.assertEqual(t["motivo"], "no acepta ofertas")


class TestProximosPasos(PruebaAlmacen):
    """Función proximos_pasos(ahora): devuelve notas activas cuyo próximo paso vence."""

    def test_proximos_pasos_vencidos(self):
        """Devuelve notas cuyo próximo paso es <= ahora."""
        AS.crear_vinculo(id="vin-pp1", lista="activistas", nombre="P1", enlace="https://p1.org", home=self.casa)
        AS.anotar(id="vin-pp1", lista="activistas", texto="Tarea 1", autor="test",
                  proximo_paso="llamar", fecha=AHORA - timedelta(days=1), home=self.casa)
        AS.anotar(id="vin-pp1", lista="activistas", texto="Tarea 2", autor="test",
                  proximo_paso="escribir", fecha=AHORA + timedelta(days=1), home=self.casa)

        pasos = AS.proximos_pasos(ahora=AHORA, home=self.casa)
        # Solo la primera vence
        self.assertEqual(len(pasos), 1)
        self.assertEqual(pasos[0]["proximo_paso"], "llamar")

    def test_proximos_pasos_sin_fecha_no_entran(self):
        """Notas sin fecha de próximo paso no aparecen."""
        AS.crear_vinculo(id="vin-pp2", lista="activistas", nombre="P2", enlace="https://p2.org", home=self.casa)
        AS.anotar(id="vin-pp2", lista="activistas", texto="Sin fecha", autor="test",
                  proximo_paso="algo", home=self.casa)  # sin fecha
        pasos = AS.proximos_pasos(ahora=AHORA, home=self.casa)
        self.assertEqual(len(pasos), 0)


class TestNoRepetir(PruebaAlmacen):
    """Función no_repetir(vinculo): True si ya se escribió y no respondió, o está en baja/no interesa."""

    def test_no_repetir_baja(self):
        """En 'baja' siempre True."""
        AS.crear_vinculo(id="vin-nr1", lista="activistas", nombre="B", enlace="https://b.org", home=self.casa)
        AS.mover_estado("vin-nr1", "activistas", "baja", "test", "no escribir", home=self.casa, ahora=AHORA)
        self.assertTrue(AS.no_repetir("vin-nr1", "activistas", home=self.casa))

    def test_no_repetir_no_interesa(self):
        """En 'no interesa' siempre True."""
        AS.crear_vinculo(id="vin-nr2", lista="activistas", nombre="NI", enlace="https://ni.org", home=self.casa)
        AS.mover_estado("vin-nr2", "activistas", "no interesa", "test", "no interesa", home=self.casa, ahora=AHORA)
        self.assertTrue(AS.no_repetir("vin-nr2", "activistas", home=self.casa))

    def test_no_repetir_enviado_sin_respuesta(self):
        """En 'enviado' sin mensajes recibidos -> True."""
        AS.crear_vinculo(id="vin-nr3", lista="activistas", nombre="SR", enlace="https://sr.org", home=self.casa)
        # Avanzar por la cadena válida: descubierto -> investigado -> prospecto -> borrador -> aprobado -> enviado
        for estado in ["investigado", "prospecto", "borrador", "aprobado", "enviado"]:
            AS.mover_estado(f"vin-nr3", "activistas", estado, "test", "avance", home=self.casa, ahora=AHORA)
        self.assertTrue(AS.no_repetir("vin-nr3", "activistas", home=self.casa))

    def test_no_repetir_enviado_con_respuesta_false(self):
        """En 'enviado' CON mensaje recibido -> False (sí repetir/continuar)."""
        AS.crear_vinculo(id="vin-nr4", lista="activistas", nombre="CR", enlace="https://cr.org", home=self.casa)
        for estado in ["investigado", "prospecto", "borrador", "aprobado", "enviado"]:
            AS.mover_estado("vin-nr4", "activistas", estado, "test", "avance", home=self.casa, ahora=AHORA)
        AS.agregar_mensaje_recibido("vin-nr4", "activistas", "Gracias", "email", AHORA, home=self.casa)
        self.assertFalse(AS.no_repetir("vin-nr4", "activistas", home=self.casa))

    def test_no_repetir_respondio_false(self):
        """En 'respondio' -> False (ya hay conversación)."""
        AS.crear_vinculo(id="vin-nr5", lista="activistas", nombre="R", enlace="https://r.org", home=self.casa)
        for estado in ["investigado", "prospecto", "borrador", "aprobado", "enviado", "respondio"]:
            AS.mover_estado("vin-nr5", "activistas", estado, "test", "avance", home=self.casa, ahora=AHORA)
        self.assertFalse(AS.no_repetir("vin-nr5", "activistas", home=self.casa))

    def test_no_repetir_estados_tempranos_false(self):
        """En estados tempranos (descubierto, investigado, prospecto, borrador) -> False."""
        # descubierto
        AS.crear_vinculo(id="vin-nr-descubierto", lista="activistas", nombre="descubierto", enlace="https://descubierto.org", home=self.casa)
        self.assertFalse(AS.no_repetir("vin-nr-descubierto", "activistas", home=self.casa))
        # investigado
        AS.crear_vinculo(id="vin-nr-investigado", lista="activistas", nombre="investigado", enlace="https://investigado.org", home=self.casa)
        AS.mover_estado("vin-nr-investigado", "activistas", "investigado", "test", "avance", home=self.casa, ahora=AHORA)
        self.assertFalse(AS.no_repetir("vin-nr-investigado", "activistas", home=self.casa))
        # prospecto
        AS.crear_vinculo(id="vin-nr-prospecto", lista="activistas", nombre="prospecto", enlace="https://prospecto.org", home=self.casa)
        for estado in ["investigado", "prospecto"]:
            AS.mover_estado("vin-nr-prospecto", "activistas", estado, "test", "avance", home=self.casa, ahora=AHORA)
        self.assertFalse(AS.no_repetir("vin-nr-prospecto", "activistas", home=self.casa))
        # borrador
        AS.crear_vinculo(id="vin-nr-borrador", lista="activistas", nombre="borrador", enlace="https://borrador.org", home=self.casa)
        for estado in ["investigado", "prospecto", "borrador"]:
            AS.mover_estado("vin-nr-borrador", "activistas", estado, "test", "avance", home=self.casa, ahora=AHORA)
        self.assertFalse(AS.no_repetir("vin-nr-borrador", "activistas", home=self.casa))


class TestResumen(PruebaAlmacen):
    """Resumen sin datos personales: cuenta por estado y por lista, sin nombres/correos/URLs de personas."""

    def test_resumen_conteo_por_estado_y_lista(self):
        """Resumen cuenta vínculos por estado y por lista."""
        # Lista activistas
        AS.crear_vinculo(id="vin-r1", lista="activistas", nombre="A1", enlace="https://a1.org", home=self.casa)
        AS.crear_vinculo(id="vin-r2", lista="activistas", nombre="A2", enlace="https://a2.org", home=self.casa)
        AS.mover_estado("vin-r2", "activistas", "investigado", "test", "ok", home=self.casa, ahora=AHORA)
        # Lista desarrolladores
        AS.crear_vinculo(id="vin-r3", lista="desarrolladores", nombre="D1", enlace="https://d1.org", home=self.casa)
        for estado in ["investigado", "prospecto"]:
            AS.mover_estado("vin-r3", "desarrolladores", estado, "test", "ok", home=self.casa, ahora=AHORA)

        resumen = AS.resumen(home=self.casa)
        self.assertEqual(resumen["total"], 3)
        self.assertEqual(resumen["por_lista"]["activistas"], 2)
        self.assertEqual(resumen["por_lista"]["desarrolladores"], 1)
        self.assertEqual(resumen["por_estado"]["descubierto"], 1)
        self.assertEqual(resumen["por_estado"]["investigado"], 1)
        self.assertEqual(resumen["por_estado"]["prospecto"], 1)

    def test_resumen_sin_datos_personales(self):
        """Resumen NO contiene nombres, correos ni URLs de personas."""
        AS.crear_vinculo(id="vin-priv", lista="activistas", nombre="Persona Real",
                         enlace="https://linkedin.com/in/personareal", home=self.casa)
        AS.anotar(id="vin-priv", lista="activistas", texto="Contactar a ana@empresa.com",
                  autor="test", proximo_paso="email", fecha=AHORA, home=self.casa)
        AS.agregar_mensaje_enviado("vin-priv", "activistas", "Hola ana@empresa.com", "email", AHORA, home=self.casa)

        resumen = AS.resumen(home=self.casa)
        resumen_json = json.dumps(resumen, ensure_ascii=False)
        # No debe filtrar datos personales
        self.assertNotIn("Persona Real", resumen_json)
        self.assertNotIn("ana@empresa.com", resumen_json)
        self.assertNotIn("linkedin.com/in/personareal", resumen_json)
        self.assertNotIn("personareal", resumen_json.lower())


class TestImportarExistente(PruebaAlmacen):
    """Importar de alcance_lista, alcance_fichas y peticiones_alcance."""

    def test_importar_desde_alcance_lista(self):
        """Contactos de alcance_lista -> vínculos con estado mapeado."""
        contactos_lista = [
            {"tipo": "organización", "enlace": "https://protocol.ai", "que_hace": "Protocolos",
             "relacion_con_starseed": "Base", "canal_oficial": "https://github.com/ipfs/discussions",
             "idioma": "en", "notas": "", "estado": "respondio", "fecha": "2026-10-15",
             "fuente": "maggasukha", "obj_id": "url-protocol-ai"},
            {"tipo": "proyecto", "enlace": "https://matrix.org", "que_hace": "Matrix",
             "relacion_con_starseed": "Chat", "canal_oficial": "https://matrix.to/#/#matrix:matrix.org",
             "idioma": "en", "notas": "", "estado": "enviado", "fecha": "2026-11-01",
             "fuente": "resonancia", "obj_id": "url-matrix-org"},
            {"tipo": "mantenedor", "enlace": "https://github.com/juanperez", "que_hace": "libp2p",
             "relacion_con_starseed": "Experto", "canal_oficial": "https://github.com/libp2p/discussions",
             "idioma": "es", "notas": "Solo login", "estado": "identidad por confirmar", "fecha": "2026-11-08",
             "fuente": "maggasukha", "obj_id": "github-juanperez"},
        ]
        AS.importar_desde_alcance_lista(contactos_lista, home=self.casa)

        v1 = AS.obtener_vinculo("url-protocol-ai", "contactos_importados", home=self.casa)
        self.assertEqual(v1["estado"], "respondio")
        self.assertEqual(v1["nombre"], "protocol.ai")

        v2 = AS.obtener_vinculo("url-matrix-org", "contactos_importados", home=self.casa)
        self.assertEqual(v2["estado"], "enviado")

        # "identidad por confirmar" -> "prospecto" (estado inicial para investigar)
        v3 = AS.obtener_vinculo("github-juanperez", "contactos_importados", home=self.casa)
        self.assertEqual(v3["estado"], "prospecto")

    def test_importar_desde_alcance_fichas(self):
        """Fichas de alcance_fichas -> vínculos en estado 'investigado'."""
        fichas = [
            {"obj_id": "obj-ficha-1", "nombre_publico": "Taller de Viento",
             "que_hacen": "Arte comunitario", "canal_oficial": {"medio": "web", "valor": "https://tallerviento.org/contacto"},
             "valores_declarados": [], "proyectos": [], "tonos": "creativo"},
        ]
        AS.importar_desde_alcance_fichas(fichas, home=self.casa)

        v = AS.obtener_vinculo("obj-ficha-1", "contactos_importados", home=self.casa)
        self.assertEqual(v["estado"], "investigado")
        self.assertEqual(v["nombre"], "Taller de Viento")

    def test_importar_desde_peticiones_alcance(self):
        """Peticiones de peticiones_alcance -> vínculos según su estado."""
        peticiones = [
            {"hash_id": "abc123", "destinatario": "Canal YouTube A", "canal_url": "https://youtube.com/@canala",
             "estado": "investigando", "aprobado": False, "enviado": False},
            {"hash_id": "def456", "destinatario": "Canal YouTube B", "canal_url": "https://youtube.com/@canalb",
             "estado": "aprobado", "aprobado": True, "enviado": False},
            {"hash_id": "ghi789", "destinatario": "Canal YouTube C", "canal_url": "https://youtube.com/@canalc",
             "estado": "enviado", "aprobado": True, "enviado": True},
        ]
        AS.importar_desde_peticiones_alcance(peticiones, home=self.casa)

        v1 = AS.obtener_vinculo("abc123", "contactos_importados", home=self.casa)
        self.assertEqual(v1["estado"], "investigado")  # investigando -> investigado
        self.assertEqual(v1["nombre"], "Canal YouTube A")

        v2 = AS.obtener_vinculo("def456", "contactos_importados", home=self.casa)
        self.assertEqual(v2["estado"], "aprobado")

        v3 = AS.obtener_vinculo("ghi789", "contactos_importados", home=self.casa)
        self.assertEqual(v3["estado"], "enviado")

    def test_importar_no_duplica_por_obj_id(self):
        """Importar dos veces el mismo obj_id no duplica, actualiza estado si avanzó."""
        contactos = [{"tipo": "proyecto", "enlace": "https://ejemplo.org", "que_hace": "Test",
                      "relacion_con_starseed": "Test", "canal_oficial": "https://ejemplo.org",
                      "idioma": "es", "notas": "", "estado": "propuesto", "fecha": "2026-11-13",
                      "fuente": "maggasukha", "obj_id": "url-ejemplo-org"}]
        AS.importar_desde_alcance_lista(contactos, home=self.casa)
        # Segunda importación con estado más avanzado
        contactos2 = [{"tipo": "proyecto", "enlace": "https://ejemplo.org", "que_hace": "Test",
                       "relacion_con_starseed": "Test", "canal_oficial": "https://ejemplo.org",
                       "idioma": "es", "notas": "", "estado": "aprobado", "fecha": "2026-11-14",
                       "fuente": "maggasukha", "obj_id": "url-ejemplo-org"}]
        AS.importar_desde_alcance_lista(contactos2, home=self.casa)

        v = AS.obtener_vinculo("url-ejemplo-org", "contactos_importados", home=self.casa)
        self.assertEqual(v["estado"], "aprobado")  # Estado más avanzado
        # Verificar que solo hay uno
        todos = AS.listar_vinculos(lista="contactos_importados", home=self.casa)
        self.assertEqual(len(todos), 1)


class TestListas(PruebaAlmacen):
    """Gestión de listas con nombre."""

    def test_crear_y_listar_listas(self):
        """Crear listas y listarlas."""
        AS.crear_lista("activistas", "Activistas por soberanía digital", home=self.casa)
        AS.crear_lista("desarrolladores", "Desarrolladores de protocolos", home=self.casa)
        listas = AS.listar_listas(home=self.casa)
        self.assertEqual(len(listas), 2)
        nombres = {l["id"]: l["nombre"] for l in listas}
        self.assertEqual(nombres["activistas"], "Activistas por soberanía digital")
        self.assertEqual(nombres["desarrolladores"], "Desarrolladores de protocolos")

    def test_listar_vinculos_por_lista(self):
        """Listar vínculos filtrados por lista."""
        AS.crear_vinculo(id="v1", lista="activistas", nombre="A1", enlace="https://a1.org", home=self.casa)
        AS.crear_vinculo(id="v2", lista="activistas", nombre="A2", enlace="https://a2.org", home=self.casa)
        AS.crear_vinculo(id="v3", lista="desarrolladores", nombre="D1", enlace="https://d1.org", home=self.casa)

        act = AS.listar_vinculos(lista="activistas", home=self.casa)
        self.assertEqual(len(act), 2)
        dev = AS.listar_vinculos(lista="desarrolladores", home=self.casa)
        self.assertEqual(len(dev), 1)

    def test_obtener_vinculo_inexistente_lanza(self):
        """Obtener vínculo que no existe lanza KeyError."""
        with self.assertRaises(KeyError):
            AS.obtener_vinculo("no-existe", "activistas", home=self.casa)


if __name__ == "__main__":
    unittest.main()
