#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de los casos con número del canal de diseño (CAN1130B §5 y §10.3)."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_casos as CC  # noqa: E402


def _casos(ruta, casos):
    CC.guardar(casos, str(ruta))


def _caso(numero=2, **extra):
    caso = {"id": numero, "nombre": "Vídeo %d" % numero, "tipo": "video", "fase": 1,
            "estado": "decides", "hay": "Guion", "falta": "Aprobar el guion",
            "mensaje_raiz": 500, "historial": []}
    caso.update(extra)
    return caso


def test_migrar_conserva_ids_y_deja_enlace(tmp_path):
    origen = tmp_path / "canal" / "expedientes.json"
    destino = tmp_path / "peticiones" / "expedientes.json"
    origen.parent.mkdir(parents=True)
    origen.write_text(json.dumps({"casos": [{"id": n, "nombre": "Caso %d" % n} for n in range(1, 13)]}),
                      encoding="utf-8")

    res = CC.migrar(str(origen), str(destino))

    assert res["estado"] == "migrado" and res["migrados"] == 12
    assert [c["id"] for c in CC.cargar(str(destino))] == list(range(1, 13))
    assert os.path.islink(origen)
    assert os.path.realpath(origen) == os.path.realpath(destino)


def test_migrar_no_pisa_lo_que_ya_existe(tmp_path):
    origen = tmp_path / "viejo.json"
    destino = tmp_path / "nuevo.json"
    origen.write_text(json.dumps({"casos": [{"id": 1}]}), encoding="utf-8")
    _casos(destino, [{"id": 9}])

    res = CC.migrar(str(origen), str(destino))

    assert res["estado"] == "ya_existe"
    assert CC.cargar(str(destino))[0]["id"] == 9


def test_callback_si_cambia_estado_historial_responde_y_edita(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    respondidos, editados = [], []

    upd = {"callback_query": {"id": "cb1", "data": "caso:2:si",
                              "message": {"message_id": 77, "chat": {"id": 123}}}}
    assert CC.atender_callback(upd, ruta=str(ruta),
                               responder_fn=lambda i, t="": respondidos.append((i, t)),
                               editar_fn=lambda mid, tarjeta: editados.append((mid, tarjeta)))

    caso = CC.buscar(2, CC.cargar(str(ruta)))
    assert caso["estado"] == "trabajo"
    assert caso["historial"][-1]["que"].startswith("Aprobó")
    assert respondidos and respondidos[0][0] == "cb1"
    assert editados and editados[0][0] == 77 and "#2" in editados[0][1].texto


def test_callback_cambios_pide_texto_en_el_hilo(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    pedidos = []

    upd = {"callback_query": {"id": "cb2", "data": "caso:2:cambios",
                              "message": {"message_id": 77, "chat": {"id": 123}}}}
    CC.atender_callback(upd, ruta=str(ruta), responder_fn=lambda *a: None,
                        editar_fn=lambda *a: None, pedir_fn=lambda caso, cb: pedidos.append(caso["id"]))

    assert pedidos == [2]
    assert CC.buscar(2, CC.cargar(str(ruta)))["pregunta_abierta"] == "cambios"


def test_callback_desconocido_no_se_atiente(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    assert CC.atender_callback({"callback_query": {"id": "x", "data": "otra:cosa"}}, ruta=str(ruta)) is False
    assert CC.atender_callback({"callback_query": {"id": "x", "data": "caso:99:si"}}, ruta=str(ruta),
                               responder_fn=lambda *a: None) is True


def test_texto_cambios_guarda_el_texto_en_el_caso(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso(4)])

    assert CC.atender_texto_caso("#4 cambios: hazlo más corto y con voz propia", ruta=str(ruta),
                                 decir=lambda t: None) is True

    caso = CC.buscar(4, CC.cargar(str(ruta)))
    assert caso["cambios"] == "hazlo más corto y con voz propia"
    assert caso["estado"] == "decides"
    assert "cambios" in caso["historial"][-1]["que"].lower()


def test_texto_tema_y_pausa(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])

    CC.atender_texto_caso("#2 tema: la matriz y el agua", ruta=str(ruta), decir=lambda t: None)
    CC.atender_texto_caso("#2 pausa", ruta=str(ruta), decir=lambda t: None)

    caso = CC.buscar(2, CC.cargar(str(ruta)))
    assert caso["temas"] == ["la matriz y el agua"]
    assert caso["estado"] == "pausa"


def test_texto_ver_envia_la_tarjeta_sin_tocar_el_caso(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    enviados = []

    assert CC.atender_texto_caso("#2", ruta=str(ruta), enviar_fn=enviados.append) is True

    assert len(enviados) == 1 and "#2" in enviados[0].texto
    assert CC.buscar(2, CC.cargar(str(ruta)))["historial"] == []


def test_texto_de_un_caso_inexistente_avisa(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    dichos = []

    assert CC.atender_texto_caso("#99 sí", ruta=str(ruta), decir=dichos.append) is True
    assert "99" in dichos[0] and "no existe" in dichos[0]


def test_respuesta_en_el_hilo_del_caso_se_aplica(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso(mensaje_raiz=500)])

    upd = {"message": {"message_id": 900, "reply_to_message": {"message_id": 500}, "text": "sí"}}
    assert CC.atender_hilo(upd, ruta=str(ruta), decir=lambda t: None) is True

    caso = CC.buscar(2, CC.cargar(str(ruta)))
    assert caso["estado"] == "trabajo"
    assert 900 in caso["mensajes"]


def test_respuesta_en_el_hilo_de_un_avance_se_aplica(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso(historial=[{"fecha": "hoy", "que": "Avance", "de": "bot",
                                    "prueba": "guion.pdf", "mensaje_id": 501}])])

    upd = {"message": {"message_id": 901, "reply_to_message": {"message_id": 501},
                       "text": "mejor con otra voz"}}
    assert CC.atender_hilo(upd, ruta=str(ruta), decir=lambda t: None) is True

    caso = CC.buscar(2, CC.cargar(str(ruta)))
    assert caso["ultima_respuesta"] == "mejor con otra voz"
    assert "Respondió" in caso["historial"][-1]["que"]


def test_respuesta_fuera_de_un_hilo_no_se_aplica(tmp_path):
    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])

    upd = {"message": {"message_id": 902, "reply_to_message": {"message_id": 1234}, "text": "sí"}}
    assert CC.atender_hilo(upd, ruta=str(ruta)) is False


def test_sembrar_banco_desde_el_inventario(tmp_path):
    inventario = tmp_path / "inventario"
    inventario.mkdir()
    (inventario / "ideas.json").write_text(json.dumps({
        "proyectos": [{"titulo": "La matriz como origen"}, {"nombre": "El agua que recuerda"}]}),
        encoding="utf-8")
    destino = tmp_path / "banco_ideas.json"
    ordenes = tmp_path / "ordenes.json"

    res = CC.sembrar_banco(origen=str(inventario), destino=str(destino), ordenes=str(ordenes))

    assert res["estado"] == "sembrado" and res["ideas"] == 2
    textos = [i["texto"] for i in CC.leer_banco(str(destino))]
    assert "La matriz como origen" in textos and "El agua que recuerda" in textos
    assert res["estado"] != "importacion_ordenada"
    assert not os.path.exists(ordenes)


def test_sembrar_banco_sin_inventario_deja_la_orden(tmp_path):
    destino = tmp_path / "banco_ideas.json"
    ordenes = tmp_path / "ordenes.json"

    res = CC.sembrar_banco(origen=str(tmp_path / "no-existe"), destino=str(destino), ordenes=str(ordenes))

    assert res["estado"] == "importacion_ordenada"
    assert CC.leer_banco(str(destino)) == []
    with open(ordenes, encoding="utf-8") as f:
        assert "inventario" in json.load(f)[0]["orden"]


def test_agregar_idea_deduplica_por_texto_normalizado(tmp_path):
    ruta = str(tmp_path / "banco.json")

    assert CC.agregar_idea("El Agua que Recuerda", "libro", ruta=ruta) is not None
    assert CC.agregar_idea("  el agua que recuerda ", "otro", ruta=ruta) is None
    assert len(CC.leer_banco(ruta)) == 1


def test_agregar_idea_ignora_textos_vacios(tmp_path):
    assert CC.agregar_idea("   ", ruta=str(tmp_path / "banco.json")) is None


def test_recibir_enruta_el_callback_y_edita_la_tarjeta(tmp_path, monkeypatch):
    import peticiones_telegram as PT

    ruta = tmp_path / "expedientes.json"
    _casos(ruta, [_caso()])
    monkeypatch.setattr(CC, "EXPEDIENTES", str(ruta))
    monkeypatch.setattr(PT, "CHAT", "123")
    llamadas, editados = [], []
    monkeypatch.setattr(PT, "tg", lambda m, d=None, t=70: llamadas.append(m) or {"ok": True})
    monkeypatch.setattr(PT, "editar", lambda mid, tarjeta: editados.append((mid, tarjeta)))

    upd = {"update_id": 1, "callback_query": {"id": "cb", "data": "caso:2:si",
                                               "message": {"message_id": 77, "chat": {"id": "123"}}}}
    PT.recibir(upd)

    assert "answerCallbackQuery" in llamadas
    assert editados and editados[0][0] == 77
    assert CC.buscar(2, CC.cargar(str(ruta)))["estado"] == "trabajo"


def test_recibir_aplica_un_texto_de_caso_sin_encolarlo(tmp_path, monkeypatch):
    import peticiones_telegram as PT

    ruta = tmp_path / "expedientes.json"
    cola = tmp_path / "cola.json"
    _casos(ruta, [_caso(4)])
    monkeypatch.setattr(CC, "EXPEDIENTES", str(ruta))
    monkeypatch.setattr(PT, "CHAT", "123")
    monkeypatch.setattr(PT, "COLA", str(cola))
    monkeypatch.setattr(PT, "decir", lambda t: None)
    monkeypatch.setattr(PT, "_registrar_mensaje_audiovisual", lambda *a, **k: None)
    monkeypatch.setattr(PT, "_reflejar_en_mac", lambda *a, **k: None)

    PT.recibir({"update_id": 2, "message": {"message_id": 88, "chat": {"id": "123"},
                                             "text": "#4 cambios: más breve"}})

    assert CC.buscar(4, CC.cargar(str(ruta)))["cambios"] == "más breve"
    assert PT.leer_json(str(cola), []) == []


def test_sembrar_banco_no_repite_la_orden(tmp_path):
    destino = tmp_path / "banco_ideas.json"
    ordenes = tmp_path / "ordenes.json"

    CC.sembrar_banco(origen=str(tmp_path / "no-existe"), destino=str(destino), ordenes=str(ordenes))
    CC.sembrar_banco(origen=str(tmp_path / "no-existe"), destino=str(destino), ordenes=str(ordenes))

    with open(ordenes, encoding="utf-8") as f:
        assert len(json.load(f)) == 1


# CAN1130G: Tests para verificación de casos bloqueados > 24h

def test_verificar_casos_bloqueados_notifica_una_vez(tmp_path, monkeypatch):
    """Verifica que un caso en pausa > 24h genera una notificación ⚠️ al chat de diseño."""
    import peticiones_telegram as PT
    
    ruta = tmp_path / "expedientes.json"
    notificados_path = tmp_path / "casos_bloqueados_notificados.json"
    # Caso en pausa hace 25 horas
    hace_25h = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 25 * 3600))
    caso_bloqueado = _caso(1, estado="pausa", actualizado=hace_25h)
    _casos(ruta, [caso_bloqueado])
    
    # Caso en trabajo (no debería notificar)
    caso_normal = _caso(2, estado="trabajo", actualizado=hace_25h)
    CC.guardar(CC.cargar(str(ruta)) + [caso_normal], str(ruta))
    
    monkeypatch.setattr(CC, "EXPEDIENTES", str(ruta))
    monkeypatch.setattr(PT, "DIR", str(tmp_path))
    monkeypatch.setattr(PT, "BLOQUEO_HORAS", 24)
    monkeypatch.setattr(PT, "BLOQUEO_ESTADOS", ("pausa", "espera"))
    monkeypatch.setattr(PT, "BLOQUEO_NOTIFICADOS", str(notificados_path))
    
    enviados = []
    monkeypatch.setattr(PT.CM, "enviar", lambda t, chat_id=None: enviados.append(t))
    
    PT._verificar_casos_bloqueados()
    
    # Debe haber enviado UNA notificación para el caso 1
    assert len(enviados) == 1
    assert "⚠️" in enviados[0].texto
    assert "caso #1" in enviados[0].texto
    assert "24h" in enviados[0].texto
    assert "pausa" in enviados[0].texto


def test_verificar_casos_bloqueados_no_repite_notificacion(tmp_path, monkeypatch):
    """Verifica que la notificación no se repite si ya se envió."""
    import peticiones_telegram as PT
    
    ruta = tmp_path / "expedientes.json"
    hace_25h = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 25 * 3600))
    caso_bloqueado = _caso(3, estado="pausa", actualizado=hace_25h)
    _casos(ruta, [caso_bloqueado])
    
    # Marcar como ya notificado
    notificados_path = tmp_path / "casos_bloqueados_notificados.json"
    notificados_path.write_text(json.dumps({"3": time.time() - 3600}), encoding="utf-8")
    monkeypatch.setattr(PT, "BLOQUEO_NOTIFICADOS", str(notificados_path))
    
    monkeypatch.setattr(CC, "EXPEDIENTES", str(ruta))
    monkeypatch.setattr(PT, "DIR", str(tmp_path))
    monkeypatch.setattr(PT, "BLOQUEO_HORAS", 24)
    monkeypatch.setattr(PT, "BLOQUEO_ESTADOS", ("pausa", "espera"))
    
    enviados = []
    monkeypatch.setattr(PT.CM, "enviar", lambda t, chat_id=None: enviados.append(t))
    
    PT._verificar_casos_bloqueados()
    
    # No debe enviar nada porque ya fue notificado
    assert len(enviados) == 0


def test_verificar_casos_bloqueados_limpia_si_ya_no_bloqueado(tmp_path, monkeypatch):
    """Verifica que si un caso sale de pausa, se limpia del registro de notificados."""
    import peticiones_telegram as PT
    
    ruta = tmp_path / "expedientes.json"
    hace_25h = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 25 * 3600))
    # Caso que YA NO está en pausa (está en trabajo)
    caso_activo = _caso(5, estado="trabajo", actualizado=hace_25h)
    _casos(ruta, [caso_activo])
    
    # Pero estaba en el registro de notificados
    notificados_path = tmp_path / "casos_bloqueados_notificados.json"
    notificados_path.write_text(json.dumps({"5": time.time() - 3600}), encoding="utf-8")
    monkeypatch.setattr(PT, "BLOQUEO_NOTIFICADOS", str(notificados_path))
    
    monkeypatch.setattr(CC, "EXPEDIENTES", str(ruta))
    monkeypatch.setattr(PT, "DIR", str(tmp_path))
    monkeypatch.setattr(PT, "BLOQUEO_HORAS", 24)
    monkeypatch.setattr(PT, "BLOQUEO_ESTADOS", ("pausa", "espera"))
    
    PT._verificar_casos_bloqueados()
    
    # El registro debe haberse limpiado
    with open(notificados_path, encoding="utf-8") as f:
        datos = json.load(f)
    assert "5" not in datos
