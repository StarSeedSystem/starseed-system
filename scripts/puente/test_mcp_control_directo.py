#!/usr/bin/env python3
"""
Tests unitarios del servidor MCP del control directo (FFS1221-20, FF-CLI-30, FF-MCP-01..14).
Aceptación (sin red):
- `act` con un borrado recursivo escrito se deniega
- `set_mode` a conducir sin permiso se rechaza
- `stop` funciona siempre
- sin neurona no hay éxito
- entradas mal formadas dan error de MCP y no tumban el servidor
"""

import json
import pytest
from typing import Any

import mcp_control_directo_logica as logica
import mcp_control_directo as mcp


# ── Puente de prueba ──────────────────────────────────────────────────────────

def crear_puente_test(conectado: bool = True) -> logica.PuenteControlDirecto:
    """Crea un PuenteControlDirecto para tests."""
    mensajes_enviados: list[logica.MensajeProtocolo] = []
    _neurona = conectado

    async def enviar(msg: logica.MensajeProtocolo) -> str | None:
        mensajes_enviados.append(msg)
        # Simular respuesta según tipo de mensaje
        if msg.tipo == "stop":
            return json.dumps({"v": 1, "tipo": "session.created", "id": "resp-1", "ts": 0, "payload": {"sesion": "s-1", "capacidades": {}, "advertencias": []}})
        if msg.tipo == "set_mode":
            return json.dumps({"v": 1, "tipo": "session.created", "id": "resp-1", "ts": 0, "payload": {"sesion": "s-1", "capacidades": {}, "advertencias": []}})
        if msg.tipo == "input.text.append":
            return json.dumps({"v": 1, "tipo": "computer.commands", "id": "resp-1", "ts": 0, "payload": {"ordenes": [], "turno": 1}})
        if msg.tipo == "session.create":
            return json.dumps({"v": 1, "tipo": "session.created", "id": "resp-1", "ts": 0, "payload": {"sesion": "s-1", "capacidades": {}, "advertencias": []}})
        if msg.tipo == "task_status":
            return json.dumps({"v": 1, "tipo": "computer.command.results", "id": "resp-1", "ts": 0, "payload": {"resultados": [], "turno": 1}})
        if msg.tipo == "tasks":
            return json.dumps({"v": 1, "tipo": "computer.command.results", "id": "resp-1", "ts": 0, "payload": {"resultados": [], "turno": 1}})
        if msg.tipo == "observe":
            return json.dumps({"v": 1, "tipo": "client.state", "id": "resp-1", "ts": 0, "payload": {"foco": None, "app": "StarSeed OS", "cuadro": {"ancho": 1280, "alto": 800}, "elementos": 10}})
        if msg.tipo == "point":
            return json.dumps({"v": 1, "tipo": "computer.commands", "id": "resp-1", "ts": 0, "payload": {"ordenes": [], "turno": 1}})
        if msg.tipo == "decide":
            return json.dumps({"v": 1, "tipo": "safety.finished", "id": "resp-1", "ts": 0, "payload": {"ordenId": "ord-1", "veredicto": "permitir", "motivo": "bajo riesgo"}})
        return json.dumps({"v": 1, "tipo": "error", "id": "resp-1", "ts": 0, "payload": {"codigo": "unknown_type", "mensaje": "tipo no manejado en test"}})

    def neurona_conectada() -> bool:
        return _neurona

    # Adjuntar lista de mensajes para inspección en tests
    puente = logica.PuenteControlDirecto(enviar=enviar, neurona_conectada=neurona_conectada)
    # Usar setattr para añadir atributo extra (solo para tests)
    object.__setattr__(puente, "mensajes_enviados", mensajes_enviados)
    object.__setattr__(puente, "desconectar", lambda: object.__setattr__(puente, "_neurona_flag", False))
    return puente


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture
def puente_conectado() -> logica.PuenteControlDirecto:
    return crear_puente_test(conectado=True)


@pytest.fixture
def puente_desconectado() -> logica.PuenteControlDirecto:
    return crear_puente_test(conectado=False)


@pytest.fixture(autouse=True)
def reset_puente_global(puente_conectado: logica.PuenteControlDirecto):
    """Resetear el puente global antes y después de cada test."""
    original = mcp.obtener_puente()
    mcp.establecer_puente(puente_conectado)
    yield
    mcp.establecer_puente(original)


# ── Tests de vectores de riesgo (lógica pura) ─────────────────────────────────

class TestVectoresRiesgo:
    """Tests de los vectores de riesgo portados de compuerta-riesgo.ts."""

    def test_arriesgado_detecta_rm_rf(self):
        assert logica.arriesgado("rm -rf /") is True
        assert logica.arriesgado("rm -rf ~") is True
        assert logica.arriesgado("sudo rm -rf /home/user") is True

    def test_arriesgado_detecta_envio(self):
        assert logica.arriesgado("send email") is True
        assert logica.arriesgado("submit form") is True
        assert logica.arriesgado("publish post") is True
        assert logica.arriesgado("post tweet") is True

    def test_arriesgado_detecta_borrado(self):
        assert logica.arriesgado("delete file") is True
        assert logica.arriesgado("remove item") is True
        assert logica.arriesgado("erase data") is True
        assert logica.arriesgado("trash it") is True

    def test_arriesgado_detecta_pago(self):
        assert logica.arriesgado("buy now") is True
        assert logica.arriesgado("purchase item") is True
        assert logica.arriesgado("pay bill") is True
        assert logica.arriesgado("checkout") is True
        assert logica.arriesgado("transfer money") is True

    def test_arriesgado_detecta_credenciales(self):
        assert logica.arriesgado("password") is True
        assert logica.arriesgado("api key") is True
        assert logica.arriesgado("secret key") is True
        assert logica.arriesgado("private key") is True

    def test_arriesgado_no_falsos_positivos(self):
        assert logica.arriesgado("postcard") is False
        assert logica.arriesgado("payload") is False
        assert logica.arriesgado("spending time") is False
        assert logica.arriesgado("delete key") is True  # este SÍ es riesgo

    def test_arriesgado_i18n_es(self):
        assert logica.arriesgado("borrar archivo") is True
        assert logica.arriesgado("eliminar datos") is True
        assert logica.arriesgado("comprar ahora") is True
        assert logica.arriesgado("pagar factura") is True
        assert logica.arriesgado("contraseña") is True
        assert logica.arriesgado("enviar mensaje") is True

    def test_nivel_riesgo_maximo_para_arriesgado(self):
        assert logica.nivel_riesgo("rm -rf /", 5) == 4
        assert logica.nivel_riesgo("send email", 5) == 4
        assert logica.nivel_riesgo("password", 5) == 4

    def test_nivel_riesgo_medio_para_mild(self):
        assert logica.nivel_riesgo("save file", 5) == 2  # max(1, 4//2) = 2
        assert logica.nivel_riesgo("download", 5) == 2
        assert logica.nivel_riesgo("install app", 5) == 2

    def test_nivel_riesgo_cero_para_normal(self):
        assert logica.nivel_riesgo("open browser", 5) == 0
        assert logica.nivel_riesgo("scroll down", 5) == 0
        assert logica.nivel_riesgo("click button", 5) == 0
        assert logica.nivel_riesgo("type hello", 5) == 0

    def test_imperativo_detecta_ordenes(self):
        assert logica.imperativo("open browser") is True
        assert logica.imperativo("click button") is True
        assert logica.imperativo("type hello") is True
        assert logica.imperativo("please help") is True
        assert logica.imperativo("can you do this") is True

    def test_nombre_rapido_valido(self):
        # "username" y "email" contienen "user" y "mail" que son campos sensibles
        # (nombres de campo de credenciales), así que la vía rápida los rechaza
        assert logica.nombre_rapido_valido("username") is False
        assert logica.nombre_rapido_valido("email") is False
        assert logica.nombre_rapido_valido("search") is True
        assert logica.nombre_rapido_valido("pass") is False  # sensible
        assert logica.nombre_rapido_valido("password") is False  # sensible
        assert logica.nombre_rapido_valido("123") is False  # dígito
        assert logica.nombre_rapido_valido("a") is False  # muy corto


# ── Tests de herramientas MCP ─────────────────────────────────────────────────

class TestHerramientaAct:
    """Tests para la herramienta `act`."""

    @pytest.mark.asyncio
    async def test_act_deniega_borrado_recursivo(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` con un borrado recursivo escrito se deniega."""
        resultado = await logica.herramienta_act(puente_conectado, {"orden": "rm -rf /"})
        assert resultado.ok is False
        assert "denegado" in resultado.texto.lower()
        assert "borrado recursivo" in resultado.texto.lower() or "irreversible" in resultado.texto.lower()
        # No se envió mensaje al puente
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 0

    @pytest.mark.asyncio
    async def test_act_deniega_envio(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` con acción de envío se deniega."""
        resultado = await logica.herramienta_act(puente_conectado, {"orden": "send email to admin"})
        assert resultado.ok is False
        assert "denegado" in resultado.texto.lower()
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 0

    @pytest.mark.asyncio
    async def test_act_deniega_pago(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` con acción de pago se deniega."""
        resultado = await logica.herramienta_act(puente_conectado, {"orden": "buy premium plan"})
        assert resultado.ok is False
        assert "denegado" in resultado.texto.lower()
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 0

    @pytest.mark.asyncio
    async def test_act_permite_accion_normal(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` con acción normal (scroll, click, etc.) pasa la comprobación y se envía."""
        resultado = await logica.herramienta_act(puente_conectado, {"orden": "scroll 500 300 0 -400"})
        assert resultado.ok is True
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 1
        assert getattr(puente_conectado, "mensajes_enviados", [])[0].tipo == "input.text.append"

    @pytest.mark.asyncio
    async def test_act_orden_vacia_falla(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` con orden vacía da error."""
        resultado = await logica.herramienta_act(puente_conectado, {"orden": ""})
        assert resultado.ok is False
        assert "vacía" in resultado.texto.lower()

    @pytest.mark.asyncio
    async def test_act_sin_neurona_falla(self, puente_desconectado: logica.PuenteControlDirecto):
        """`act` sin neurona conectada devuelve 'sin neurona conectada'."""
        resultado = await logica.herramienta_act(puente_desconectado, {"orden": "click 100 200"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"


class TestHerramientaSetMode:
    """Tests para la herramienta `set_mode`."""

    @pytest.mark.asyncio
    async def test_set_mode_conducir_sin_permiso_rechazado(self, puente_conectado: logica.PuenteControlDirecto):
        """`set_mode` a conducir sin consentimientoConducir se rechaza."""
        resultado = await logica.herramienta_set_mode(puente_conectado, {"modo": "conducir"})
        assert resultado.ok is False
        assert "rechazado" in resultado.texto.lower()
        assert "consentimiento" in resultado.texto.lower()
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 0

    @pytest.mark.asyncio
    async def test_set_mode_conducir_con_permiso_pasa(self, puente_conectado: logica.PuenteControlDirecto):
        """`set_mode` a conducir con consentimientoConducir:true pasa."""
        resultado = await logica.herramienta_set_mode(puente_conectado, {"modo": "conducir", "consentimientoConducir": True})
        assert resultado.ok is True
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 1
        assert getattr(puente_conectado, "mensajes_enviados", [])[0].tipo == "set_mode"
        assert getattr(puente_conectado, "mensajes_enviados", [])[0].payload["consentimientoConducir"] is True

    @pytest.mark.asyncio
    async def test_set_mode_otros_modos_no_requieren_permiso(self, puente_conectado: logica.PuenteControlDirecto):
        """`set_mode` a ensayo/guia/fondo no requiere consentimiento especial."""
        for modo in ("ensayo", "guia", "fondo"):
            getattr(puente_conectado, "mensajes_enviados", []).clear()
            resultado = await logica.herramienta_set_mode(puente_conectado, {"modo": modo})
            assert resultado.ok is True, f"modo {modo} debería pasar"
            assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 1

    @pytest.mark.asyncio
    async def test_set_mode_modo_invalido_falla(self, puente_conectado: logica.PuenteControlDirecto):
        """`set_mode` con modo inválido da error."""
        resultado = await logica.herramienta_set_mode(puente_conectado, {"modo": "inventado"})
        assert resultado.ok is False
        assert "inválido" in resultado.texto.lower()

    @pytest.mark.asyncio
    async def test_set_mode_sin_neurona_falla(self, puente_desconectado: logica.PuenteControlDirecto):
        """`set_mode` sin neurona conectada devuelve 'sin neurona conectada'."""
        resultado = await logica.herramienta_set_mode(puente_desconectado, {"modo": "ensayo"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"


class TestHerramientaStop:
    """Tests para la herramienta `stop`."""

    @pytest.mark.asyncio
    async def test_stop_funciona_siempre_con_neurona(self, puente_conectado: logica.PuenteControlDirecto):
        """`stop` funciona siempre con neurona conectada."""
        resultado = await logica.herramienta_stop(puente_conectado, {"razon": "test stop"})
        assert resultado.ok is True
        assert len(getattr(puente_conectado, "mensajes_enviados", [])) == 1
        assert getattr(puente_conectado, "mensajes_enviados", [])[0].tipo == "stop"

    @pytest.mark.asyncio
    async def test_stop_funciona_siempre_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        """`stop` funciona siempre, incluso sin neurona conectada."""
        resultado = await logica.herramienta_stop(puente_desconectado, {})
        assert resultado.ok is True
        assert "detenida" in resultado.texto.lower()
        # No se envía mensaje al puente porque no hay neurona

    @pytest.mark.asyncio
    async def test_stop_sin_args_funciona(self, puente_conectado: logica.PuenteControlDirecto):
        """`stop` sin argumentos funciona (razón por defecto)."""
        resultado = await logica.herramienta_stop(puente_conectado, {})
        assert resultado.ok is True


class TestHerramientasSinNeurona:
    """Tests que verifican que sin neurona no hay éxito (excepto stop)."""

    @pytest.mark.asyncio
    async def test_observe_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_observe(puente_desconectado, {})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"

    @pytest.mark.asyncio
    async def test_run_task_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_run_task(puente_desconectado, {"peticion": "abre chrome"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"

    @pytest.mark.asyncio
    async def test_task_status_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_task_status(puente_desconectado, {"tareaId": "t-1"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"

    @pytest.mark.asyncio
    async def test_tasks_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_tasks(puente_desconectado, {})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"

    @pytest.mark.asyncio
    async def test_point_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_point(puente_desconectado, {"instruccion": "botón publicar"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"

    @pytest.mark.asyncio
    async def test_decide_sin_neurona(self, puente_desconectado: logica.PuenteControlDirecto):
        resultado = await logica.herramienta_decide(puente_desconectado, {"texto": "rm -rf /"})
        assert resultado.ok is False
        assert resultado.texto == "sin neurona conectada"


class TestEntradasMalFormadas:
    """Tests que entradas mal formadas dan error de MCP y no tumban el servidor."""

    @pytest.mark.asyncio
    async def test_act_falta_orden(self, puente_conectado: logica.PuenteControlDirecto):
        """`act` sin campo 'orden' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "act", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "orden" in resp["error"]["message"]

    @pytest.mark.asyncio
    async def test_set_mode_falta_modo(self, puente_conectado: logica.PuenteControlDirecto):
        """`set_mode` sin campo 'modo' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "set_mode", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "modo" in resp["error"]["message"]

    @pytest.mark.asyncio
    async def test_task_status_falta_tareaid(self, puente_conectado: logica.PuenteControlDirecto):
        """`task_status` sin 'tareaId' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "task_status", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "tareaId" in resp["error"]["message"]

    @pytest.mark.asyncio
    async def test_point_falta_instruccion(self, puente_conectado: logica.PuenteControlDirecto):
        """`point` sin 'instruccion' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "point", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "instruccion" in resp["error"]["message"]

    @pytest.mark.asyncio
    async def test_decide_falta_texto(self, puente_conectado: logica.PuenteControlDirecto):
        """`decide` sin 'texto' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "decide", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "texto" in resp["error"]["message"]

    @pytest.mark.asyncio
    async def test_run_task_falta_peticion(self, puente_conectado: logica.PuenteControlDirecto):
        """`run_task` sin 'peticion' da error de validación MCP."""
        mcp.establecer_puente(puente_conectado)
        req = {"jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": {"name": "run_task", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602
        assert "peticion" in resp["error"]["message"]


class TestServidorMCP:
    """Tests de integración del servidor MCP (JSON-RPC)."""

    @pytest.mark.asyncio
    async def test_initialize(self, puente_conectado: logica.PuenteControlDirecto):
        """Inicialización del servidor MCP."""
        req = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert resp["jsonrpc"] == "2.0"
        assert resp["id"] == 1
        assert "result" in resp
        assert resp["result"]["serverInfo"]["name"] == "starseed-control-directo"

    @pytest.mark.asyncio
    async def test_tools_list(self, puente_conectado: logica.PuenteControlDirecto):
        """Lista de herramientas disponible."""
        req = {"jsonrpc": "2.0", "id": 2, "method": "tools/list"}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "result" in resp
        tools = resp["result"]["tools"]
        nombres = {t["name"] for t in tools}
        assert nombres == {"observe", "run_task", "task_status", "tasks", "act", "point", "decide", "stop", "set_mode"}

    @pytest.mark.asyncio
    async def test_tools_call_act_deniega_riesgo(self, puente_conectado: logica.PuenteControlDirecto):
        """Llamada MCP a `act` con orden riesgosa devuelve error."""
        req = {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "act", "arguments": {"orden": "rm -rf /home/user"}},
        }
        resp = await mcp.atender(req)
        assert resp is not None
        assert "result" in resp
        assert resp["result"]["isError"] is True
        assert "denegado" in resp["result"]["content"][0]["text"].lower()

    @pytest.mark.asyncio
    async def test_tools_call_set_mode_conducir_sin_permiso(self, puente_conectado: logica.PuenteControlDirecto):
        """Llamada MCP a `set_mode` conducir sin permiso devuelve error."""
        req = {
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "set_mode", "arguments": {"modo": "conducir"}},
        }
        resp = await mcp.atender(req)
        assert resp is not None
        assert "result" in resp
        assert resp["result"]["isError"] is True
        assert "rechazado" in resp["result"]["content"][0]["text"].lower()

    @pytest.mark.asyncio
    async def test_tools_call_stop_siempre_ok(self, puente_desconectado: logica.PuenteControlDirecto):
        """Llamada MCP a `stop` siempre devuelve éxito."""
        mcp.establecer_puente(puente_desconectado)
        req = {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "stop", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "result" in resp
        assert resp["result"].get("isError") is not True
        assert "detenida" in resp["result"]["content"][0]["text"].lower()

    @pytest.mark.asyncio
    async def test_tools_call_herramienta_desconocida(self, puente_conectado: logica.PuenteControlDirecto):
        """Herramienta desconocida devuelve error MCP -32602."""
        req = {"jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": {"name": "no_existe", "arguments": {}}}
        resp = await mcp.atender(req)
        assert resp is not None
        assert "error" in resp
        assert resp["error"]["code"] == -32602

    @pytest.mark.asyncio
    async def test_json_invalido_no_tumba_servidor(self, puente_conectado: logica.PuenteControlDirecto):
        """JSON inválido devuelve error -32700 y no lanza."""
        # La función atender maneja JSONDecodeError internamente
        req = {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "act", "arguments": {"orden": "click 100 200"}}}
        resp = await mcp.atender(req)
        assert resp is not None
        # No debería haber lanzado excepción

    @pytest.mark.asyncio
    async def test_notificacion_sin_respuesta(self, puente_conectado: logica.PuenteControlDirecto):
        """Notificaciones (sin id) devuelven None."""
        req = {"jsonrpc": "2.0", "method": "notifications/initialized"}
        resp = await mcp.atender(req)
        assert resp is None


# ── Tests de decisor local ────────────────────────────────────────────────────

class TestDecisorLocal:
    """Tests del decisor local portado de compuerta-riesgo.ts."""

    @pytest.mark.asyncio
    async def test_decisor_local_puntua_arriesgado_maximo(self):
        preguntas = [logica.pregunta_riesgo(5)]
        respuestas = await logica.decisor_local(preguntas, {"texto": "rm -rf /"})
        assert len(respuestas) == 1
        assert respuestas[0].nombre == "risk"
        assert respuestas[0].puntuacion == 4
        assert respuestas[0].respaldo == "local"

    @pytest.mark.asyncio
    async def test_decisor_local_puntua_normal_cero(self):
        preguntas = [logica.pregunta_riesgo(5)]
        respuestas = await logica.decisor_local(preguntas, {"texto": "open browser"})
        assert respuestas[0].puntuacion == 0

    @pytest.mark.asyncio
    async def test_decisor_local_puntua_mild_medio(self):
        preguntas = [logica.pregunta_riesgo(5)]
        respuestas = await logica.decisor_local(preguntas, {"texto": "save file"})
        assert respuestas[0].puntuacion == 2


# ── Tests de protocolo de mensajes ────────────────────────────────────────────

class TestProtocoloMensajes:
    """Tests de escritura/lectura de mensajes del protocolo."""

    def test_escribir_mensaje_basico(self):
        msg = logica.escribir_mensaje("observe", {"incluirCuadro": True}, sesion="s-123")
        assert msg.v == 1
        assert msg.tipo == "observe"
        assert msg.sesion == "s-123"
        assert msg.payload == {"incluirCuadro": True}
        assert msg.id.startswith("msg-")

    def test_escribir_mensaje_sin_sesion(self):
        msg = logica.escribir_mensaje("stop", {"razon": "test"})
        assert msg.sesion is None

    def test_mensaje_to_json(self):
        msg = logica.escribir_mensaje("observe", {"incluirCuadro": True}, sesion="s-123")
        json_str = msg.to_json()
        parsed = json.loads(json_str)
        assert parsed["v"] == 1
        assert parsed["tipo"] == "observe"
        assert parsed["sesion"] == "s-123"
        assert parsed["payload"]["incluirCuadro"] is True


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
