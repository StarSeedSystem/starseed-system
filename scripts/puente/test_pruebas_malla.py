#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1118A · Pruebas de la lógica pura del conductor de pruebas de la malla.

Cubre las costuras acordadas con el director: lectura de ventanas de tiempo,
evaluación de criterios `debe`/`no_debe`, formato del informe, filtrado de la
batería y las líneas del registro. Todo se prueba con registros de ejemplo:
ninguna prueba lee logs reales, abre red ni ejecuta un aparato.
"""
import json
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pruebas_malla as PM  # noqa: E402

UTC = timezone.utc

# Registro del enlace: una línea por hito, con la fecha ISO al principio.
ENLACES = [
    "2026-11-18T10:00:00.000Z ble l2cap-kbps enlace=b1 neurona=aaa · kbps=100",
    "2026-11-18T10:00:01.000Z web 2026-11-18T10:00:00.500Z · llamada · b1 · neurona aaa · senal-recibida app",
    "2026-11-18T10:00:02.000Z web · control-sesion · inicio de=00112233 nivel=controlar alcance=total",
    "2026-11-18T10:00:03.000Z web · control-sesion · orden leer-estado de=00112233 resultado=autorizada",
    "2026-11-18T10:00:04.000Z web · control-sesion · fin de=00112233 motivo=la-persona-desde-el-indicador",
    "2026-11-18T10:00:05.000Z ble l2cap-kbps enlace=b1 neurona=aaa · kbps=50",
]

# Control entre neuronas: una línea JSON por evento, con la fecha en el campo «t».
CONTROL = [
    '{"t":"2026-11-18T10:00:00.000Z","ev":"sesion-abierta","detalle":"de=00112233 nivel=controlar alcance=total","ant":"inicio","h":"h1"}',
    '{"t":"2026-11-18T10:00:01.000Z","ev":"orden","detalle":"leer-estado de=00112233 resultado=autorizada","ant":"h1","h":"h2"}',
    '{"t":"2026-11-18T10:00:02.000Z","ev":"sesion-parada","detalle":"de=00112233 motivo=la-persona-desde-el-indicador","ant":"h2","h":"h3"}',
]


def dt(hora, minuto=0, segundo=0, micro=0):
    """Fecha UTC cómoda para escribir las ventanas de las pruebas."""
    return datetime(2026, 11, 18, hora, minuto, segundo, micro, tzinfo=UTC)


class TestVentana:
    """Recorte de líneas a la ventana en que transcurrió la prueba."""

    def test_inicio_y_fin_son_incluyentes(self):
        lineas = PM.recortar_ventana(ENLACES, dt(10, 0, 1), dt(10, 0, 3))
        assert len(lineas) == 3
        assert "10:00:01" in lineas[0]
        assert "10:00:03" in lineas[-1]

    def test_solo_inicio_deja_el_presente_abierto(self):
        lineas = PM.recortar_ventana(ENLACES, dt(10, 0, 3), None)
        assert len(lineas) == 3
        assert "10:00:03" in lineas[0]
        assert "10:00:05" in lineas[-1]

    def test_solo_fin_conserva_lo_anterior(self):
        lineas = PM.recortar_ventana(ENLACES, None, dt(10, 0, 2))
        assert len(lineas) == 3
        assert "10:00:00" in lineas[0]
        assert "10:00:02" in lineas[-1]

    def test_ventana_fuera_de_rango_no_queda_nada(self):
        assert PM.recortar_ventana(ENLACES, dt(11), None) == []

    def test_sin_limites_devuelve_todas_las_lineas(self):
        assert PM.recortar_ventana(ENLACES, None, None) == ENLACES

    def test_lineas_sin_fecha_se_descartan(self):
        lineas = ENLACES[:1] + ["línea suelta sin fecha"] + ENLACES[1:2]
        recortadas = PM.recortar_ventana(lineas, dt(9), dt(11))
        assert len(recortadas) == 2
        assert all("sin fecha" not in linea for linea in recortadas)

    def test_lee_la_fecha_del_campo_t_del_control(self):
        lineas = PM.recortar_ventana(CONTROL, dt(10, 0, 0), dt(10, 0, 1))
        assert len(lineas) == 2
        assert all(linea.startswith("{") for linea in lineas)
        assert json.loads(lineas[0])["ev"] == "sesion-abierta"

    def test_lista_vacia_no_falla(self):
        assert PM.recortar_ventana([], dt(10), dt(11)) == []


class TestPatrones:
    """Criterios por aparato: lo que la prueba exige (`debe`) y lo que prohíbe (`no_debe`)."""

    def test_todos_los_debe_presentes_da_ok(self):
        criterios = {
            "debe": [
                r"control-sesion.*inicio de=\S+ nivel=controlar",
                r"control-sesion.*orden.*resultado=autorizada",
                r"control-sesion.*fin de=\S+ motivo=la-persona-desde-el-indicador",
            ],
            "no_debe": [r"motivo=sin-indicador-nativo"],
        }
        res = PM.evaluar_patrones(ENLACES, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 3
        assert res["debe_faltantes"] == []
        assert res["no_debe_violados"] == []

    def test_un_debe_que_falta_no_da_ok(self):
        criterios = {
            "debe": [
                r"control-sesion.*inicio de=",
                r"resultado=rechazo:pausa-local",
            ],
            "no_debe": [],
        }
        res = PM.evaluar_patrones(ENLACES, criterios)
        assert res["ok"] is False
        assert res["debe_cumplidos"] == 1
        assert res["debe_faltantes"] == [r"resultado=rechazo:pausa-local"]

    def test_un_no_debe_presente_no_da_ok(self):
        lineas = ENLACES + [
            "2026-11-18T10:00:06.000Z web · control-sesion · orden gesto de=00112233 resultado=rechazo:sin-indicador-nativo",
        ]
        criterios = {
            "debe": [r"control-sesion.*inicio de="],
            "no_debe": [r"sin-indicador-nativo"],
        }
        res = PM.evaluar_patrones(lineas, criterios)
        assert res["ok"] is False
        assert res["no_debe_cumplidos"] == 0
        assert res["no_debe_violados"] == [r"sin-indicador-nativo"]

    def test_los_patrones_no_distinguen_mayusculas(self):
        criterios = {"debe": [r"CONTROL-SESION.*INICIO DE="], "no_debe": []}
        assert PM.evaluar_patrones(ENLACES, criterios)["ok"] is True

    def test_evidencias_guardan_las_lineas_que_cumplen(self):
        criterios = {"debe": [r"l2cap-kbps"], "no_debe": []}
        res = PM.evaluar_patrones(ENLACES, criterios)
        assert len(res["evidencias"][r"l2cap-kbps"]) == 2
        assert all("l2cap-kbps" in linea for linea in res["evidencias"][r"l2cap-kbps"])

    def test_las_evidencias_no_crecen_sin_limite(self):
        lineas = [f"2026-11-18T10:00:0{i}.000Z repetido" for i in range(9)]
        res = PM.evaluar_patrones(lineas, {"debe": ["repetido"], "no_debe": []})
        assert len(res["evidencias"]["repetido"]) <= 5

    def test_lee_criterios_de_la_tableta_en_json(self):
        criterios = {
            "debe": [
                r'"ev":"sesion-abierta".*nivel=controlar alcance=total',
                r'"ev":"orden".*resultado=autorizada',
            ],
            "no_debe": [r'"ev":"sesion-rechazada"'],
        }
        res = PM.evaluar_patrones(CONTROL, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 2

    def test_sin_criterios_da_ok(self):
        res = PM.evaluar_patrones(ENLACES, {})
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 0
        assert res["no_debe_cumplidos"] == 0


class TestInforme:
    """Tabla breve que se publica en el Chat Director."""

    def _filas(self):
        return [
            {"id": "B1-MT-A1", "titulo": "Apertura de sesión", "resultado": "ok", "aparatos": ["mac", "tableta"]},
            {"id": "B2-MT-A1", "titulo": "Pausa local", "resultado": "parcial", "aparatos": ["mac", "tableta"]},
            {"id": "B3-MT-A1", "titulo": "Caducidad", "resultado": "fallo", "aparatos": ["mac", "tableta"]},
        ]

    def test_cabecera_y_ronda(self):
        md = PM.formatear_informe(self._filas(), ronda=1)
        assert "Ronda 1" in md
        assert "| ID | Título | Resultado | Aparatos |" in md

    def test_cada_fila_lleva_su_resultado(self):
        md = PM.formatear_informe(self._filas(), ronda=1)
        assert "B1-MT-A1" in md and "✅ ok" in md
        assert "B2-MT-A1" in md and "⚠️ parcial" in md
        assert "B3-MT-A1" in md and "❌ fallo" in md

    def test_informe_sin_ronda(self):
        md = PM.formatear_informe(self._filas())
        assert "Informe de pruebas" in md
        assert "Ronda" not in md

    def test_informe_vacio_lo_dice(self):
        md = PM.formatear_informe([], ronda=2)
        assert "Ronda 2" in md
        assert "Sin pruebas" in md

    def test_las_notas_acompanan_a_la_fila(self):
        filas = [{
            "id": "B1-MT-A1",
            "titulo": "Apertura",
            "resultado": "parcial",
            "aparatos": ["mac"],
            "nota": "Falta la línea de fin en la tableta",
        }]
        md = PM.formatear_informe(filas, ronda=1)
        assert "Falta la línea de fin en la tableta" in md


class TestBateria:
    """Filtrado de la batería por bloque y por ronda, sin tocar disco."""

    def _bateria(self):
        return {
            "bateria": "1118",
            "pruebas": [
                {"id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1, "aparatos": ["mac"], "antena": "ble"},
                {"id": "B1-MT-A2", "titulo": "Dos", "bloque": "B1", "ronda": 2, "aparatos": ["tableta"], "antena": "wifi"},
                {"id": "B4-MT-A1", "titulo": "Cuatro", "bloque": "B4", "ronda": 1, "aparatos": ["mac"], "antena": "malla"},
            ],
        }

    def test_sin_filtros_estan_todas(self):
        assert len(PM.filtrar_bateria(self._bateria())) == 3

    def test_filtra_por_bloque(self):
        res = PM.filtrar_bateria(self._bateria(), bloque="B1")
        assert [p["id"] for p in res] == ["B1-MT-A1", "B1-MT-A2"]

    def test_un_bloque_no_arrastra_a_sus_vecinos(self):
        bateria = {"pruebas": [{"id": "B40-MT-A1"}, {"id": "B4-MT-A1"}]}
        assert [p["id"] for p in PM.filtrar_bateria(bateria, bloque="B4")] == ["B4-MT-A1"]

    def test_filtra_por_ronda(self):
        res = PM.filtrar_bateria(self._bateria(), ronda=1)
        assert [p["id"] for p in res] == ["B1-MT-A1", "B4-MT-A1"]

    def test_filtra_por_bloque_y_ronda(self):
        res = PM.filtrar_bateria(self._bateria(), bloque="B1", ronda=1)
        assert [p["id"] for p in res] == ["B1-MT-A1"]

    def test_bateria_sin_pruebas(self):
        assert PM.filtrar_bateria({}) == []


class TestRegistro:
    """Líneas de pruebas/registro.jsonl: una por inicio y una por cierre."""

    def test_linea_de_inicio_es_json_de_una_sola_linea(self):
        linea = PM.linea_registro_inicio("B4-MT-A1", "2026-11-18T10:00:00Z")
        assert "\n" not in linea
        datos = json.loads(linea)
        assert datos["tipo"] == "inicio"
        assert datos["id"] == "B4-MT-A1"
        assert datos["inicio"] == "2026-11-18T10:00:00Z"

    def test_linea_de_fin_lleva_resultado_y_nota(self):
        datos = json.loads(PM.linea_registro_fin("B4-MT-A1", "ok", "todo correcto"))
        assert datos == {"tipo": "fin", "id": "B4-MT-A1", "resultado": "ok", "nota": "todo correcto"}

    def test_linea_de_fin_sin_nota_no_la_inventa(self):
        datos = json.loads(PM.linea_registro_fin("B4-MT-A1", "fallo"))
        assert datos == {"tipo": "fin", "id": "B4-MT-A1", "resultado": "fallo"}


# Registro real recortado del espejo de la Mac (evidencias B4-MT-A1, sin datos personales).
REGISTRO_ESPEJO = [
    "2026-11-12T03:44:53.759Z web 2026-11-12T03:44:51.760Z · hola · b1 · neurona 00000000-0000-4000-8000-0000000000a1 · saludo firmado (respuesta); prueba de cuenta incluida",
    "2026-11-12T03:44:53.759Z web (Maggaboard) 2026-11-12T01:14:41.495Z · nativa · contador-enlaces · en 60 s: 4 conexiones, 3 desconexiones reales, 3 avisos repetidos ignorados",
    "2026-11-13T19:15:15.911Z web 2026-11-13T19:15:13.904Z · llamada · b3 · neurona aaaa0000-0000-4000-8000-000000000001 · camara lista n=5 con-nombre=5 ocultas=0",
    "2026-11-13T19:15:18.090Z web (Maggaphone) 2026-11-13T19:15:16.079Z · llamada · b3 · neurona aaaa0000-0000-4000-8000-000000000002 · medio=enlace-datos voz-datos iniciada codec=adpcm",
    "2026-11-13T19:15:20.769Z web (Maggaboard) 2026-11-13T19:15:19.727Z · medio=enlace-datos reloj temporizadores-pagina lentos hueco=768ms",
]


class TestEspejo:
    """El espejo de la Mac: `web (Maggaboard) …` se separa por el nombre entre paréntesis."""

    def test_nombres_conocidos(self):
        assert PM.nombre_aparato("Maggaboard") == "tableta"
        assert PM.nombre_aparato("Maggaphone") == "telefono"
        assert PM.nombre_aparato("Maggabox") == "maggabox"
        assert PM.nombre_aparato("MaggaBook") == "mac"
        assert PM.nombre_aparato("desconocido") is None

    def test_separa_tableta_telefono_y_mac(self):
        por_aparato = PM.separar_espejo(REGISTRO_ESPEJO)
        assert len(por_aparato["mac"]) == 2
        assert len(por_aparato["tableta"]) == 2
        assert len(por_aparato["telefono"]) == 1
        assert por_aparato["maggabox"] == []
        assert all("(Maggaboard)" in linea for linea in por_aparato["tableta"])
        assert all("(Maggaphone)" in linea for linea in por_aparato["telefono"])

    def test_una_linea_sin_parentesis_es_de_la_mac(self):
        por_aparato = PM.separar_espejo(REGISTRO_ESPEJO[:1])
        assert por_aparato["mac"] == REGISTRO_ESPEJO[:1]

    def test_nombre_desconocido_no_se_atribuye(self):
        por_aparato = PM.separar_espejo(["2026-11-12T03:44:53Z web (Otro) algo"])
        assert all(not lineas for lineas in por_aparato.values())


class TestSSH:
    """La orden SSH documentada y la ruta remota (el fallo `maggabox: sin-acceso`)."""

    def test_construir_ssh_usa_la_orden_documentada(self):
        cmd = PM.construir_ssh("ls -1")
        assert cmd[0] == "ssh"
        assert "-i" in cmd and str(PM.MAGGABOX_KEY) in cmd
        assert "IdentitiesOnly=yes" in cmd and "BatchMode=yes" in cmd
        assert "ConnectTimeout=8" in cmd
        assert "AddressFamily=inet" not in cmd
        assert PM.MAGGABOX_HOST in cmd
        assert cmd[-1] == "ls -1"

    def test_maggabox_usa_home_remoto_y_no_el_de_la_mac(self, monkeypatch):
        comandos = []

        class Resultado:
            def __init__(self, stdout, returncode=0, stderr=""):
                self.stdout, self.returncode, self.stderr = stdout, returncode, stderr

        def ejecutor(cmd, timeout=15):
            comandos.append(cmd)
            if cmd[-1].startswith("ls "):
                return Resultado("/home/maggasukha/.local/share/app.starseed.os/enlaces.log\n")
            return Resultado(
                "2026-11-18T10:00:01.000Z web · control-sesion · inicio de=00112233 nivel=controlar alcance=total\n"
            )

        monkeypatch.setattr(PM, "_ssh_ejecutor", ejecutor)
        logs = PM._recoger_logs_maggabox(dt(9), dt(11))
        assert "$HOME/.local/share/app.starseed.os" in comandos[0][-1]
        assert "enlaces.log" in logs and len(logs["enlaces.log"]) == 1

    def test_ssh_con_error_no_se_convierte_en_datos(self, monkeypatch):
        class Resultado:
            stdout, returncode, stderr = "", 255, "Host key verification failed"

        monkeypatch.setattr(PM, "_ssh_ejecutor", lambda cmd, timeout=15: Resultado())
        assert PM._recoger_logs_maggabox(dt(9), dt(11))["_error"][0].startswith("SSH_ERROR")


class TestSinDato:
    """Sin una sola línea no se puede medir: «sin dato» no es «fallo»."""

    def test_patrones_sin_lineas_lo_marcan(self):
        res = PM.evaluar_patrones([], {"debe": ["algo"], "no_debe": []})
        assert res["sin_dato"] is True
        assert res["lineas"] == 0

    def test_aparato_sin_lineas_es_sin_dato(self):
        assert PM.estado_aparato([], {"debe": ["algo"]}) == "sin-dato"

    def test_global_nunca_fallo_si_falta_un_aparato(self):
        assert PM.estado_global(["sin-dato", "sin-dato"]) == "sin-dato"
        assert PM.estado_global(["sin-dato", "fallo"]) == "parcial"
        assert PM.estado_global(["sin-dato", "ok"]) == "parcial"
        assert PM.estado_global(["ok", "fallo"]) == "parcial"
        assert PM.estado_global(["ok", "ok"]) == "ok"
        assert PM.estado_global(["fallo", "fallo"]) == "fallo"

    def test_evaluar_sin_evidencias_dice_sin_dato(self, tmp_path, monkeypatch, capsys):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(
            json.dumps({"pruebas": [{
                "id": "B1-MT-A1", "titulo": "Uno",
                "criterios": {"tableta": {"debe": ["sesion-abierta"], "no_debe": []}},
            }]}),
            encoding="utf-8",
        )
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        assert PM.main(["evaluar", "B1-MT-A1"]) == 0
        salida = capsys.readouterr().out
        assert "sin-dato" in salida or "sin dato" in salida
        assert "❌" not in salida
        assert "FALTÓ MEDIR" in salida
        assert "no hay nada que medir" in salida


class TestBateria1128:
    """La batería por defecto conoce las cuatro neuronas y las doce direcciones."""

    def test_por_defecto_es_la_1128(self):
        assert PM.BATERIA_JSON.name == "bateria-1128.json"
        assert PM.BATERIA_JSON.exists()

    def test_cuatro_aparatos(self):
        assert set(PM.APARATOS) == {"mac", "maggabox", "tableta", "telefono"}
        with PM.BATERIA_JSON.open(encoding="utf-8") as f:
            bateria = json.load(f)
        assert set(bateria["aparatos"]) == set(PM.APARATOS)

    def test_todos_los_pares_y_direcciones(self):
        with PM.BATERIA_JSON.open(encoding="utf-8") as f:
            bateria = json.load(f)
        direcciones = set(bateria["cobertura"]["direcciones"])
        assert len(direcciones) == 12
        declaradas = {p.get("direccion") for p in bateria["pruebas"]}
        assert direcciones <= declaradas
        assert len(bateria["pruebas"]) >= 12


class TestInformePorPar:
    """El informe añade una tabla por par y antena cuando la batería los declara."""

    def test_agrupa_por_par_y_antena(self):
        filas = [{
            "id": "B1-MAC-TAB", "titulo": "Control", "resultado": "ok",
            "aparatos": ["mac", "tableta"], "par": "mac↔tableta", "antena": "ble",
        }]
        md = PM.formatear_informe(filas)
        assert "### mac↔tableta · ble" in md
        assert "| B1-MAC-TAB | Control | ✅ ok |" in md

    def test_sin_par_no_inventa_tablas(self):
        md = PM.formatear_informe([{"id": "X", "titulo": "T", "resultado": "ok", "aparatos": ["mac"]}])
        assert "###" not in md


class TestPasosSinManos:
    """`empezar` publica solo lo que exige a la persona y lanza lo demás."""

    def test_clasificar_usa_las_listas_explicitas(self):
        prueba = {
            "pasos": ["texto viejo"],
            "pasos_persona": ["Enciende Control"],
            "pasos_automaticos": [{"tipo": "prueba-control"}],
        }
        persona, automaticos = PM.clasificar_pasos(prueba)
        assert persona == ["Enciende Control"]
        assert automaticos == [{"tipo": "prueba-control"}]

    def test_clasificar_por_texto_cuando_no_hay_listas(self):
        persona, automaticos = PM.clasificar_pasos(
            {"pasos": ["Mantén la sesión abierta", "El conductor lanza la orden"]}
        )
        assert persona == ["Mantén la sesión abierta"]
        assert automaticos[0]["tipo"] == "nota"

    def _bateria(self, tmp_path, monkeypatch, automatico):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        bateria = {"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "aparatos": ["mac", "tableta"], "antena": "ble",
            "pasos": ["Enciende Control", "Mantén la sesión"],
            "pasos_persona": ["Enciende «Control entre mis neuronas» en la tableta"],
            "pasos_automaticos": [automatico],
        }]}
        (pruebas / "bateria.json").write_text(json.dumps(bateria), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mensajes: list[str] = []
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda m, t="aviso": mensajes.append(m))
        return mensajes

    def test_empezar_publica_la_persona_y_lanza_la_orden(self, tmp_path, monkeypatch):
        huella = "a" * 64
        automatico = {
            "tipo": "prueba-control", "origen": "mac", "destino": huella,
            "duracion_ms": 30000, "fuente": "auto", "descripcion": "NO-PUBLICAR-ESTO",
        }
        mensajes = self._bateria(tmp_path, monkeypatch, automatico)
        assert PM.main(["empezar", "B1-MT-A1"]) == 0
        assert "Enciende «Control entre mis neuronas»" in mensajes[-1]
        assert "NO-PUBLICAR-ESTO" not in mensajes[-1]
        orden = json.loads((tmp_path / "banco" / "orden.json").read_text(encoding="utf-8"))
        assert orden["tipo"] == "prueba-control" and orden["destino"] == huella

    def test_empezar_sin_huella_lo_dice_y_no_inventa(self, tmp_path, monkeypatch, capsys):
        automatico = {
            "tipo": "prueba-control", "origen": "mac", "destino_alias": "tableta",
            "duracion_ms": 30000, "fuente": "auto",
        }
        self._bateria(tmp_path, monkeypatch, automatico)
        assert PM.main(["empezar", "B1-MT-A1"]) == 0
        assert "falta la huella" in capsys.readouterr().out
        assert not (tmp_path / "banco" / "orden.json").exists()


class TestCorrer:
    """Un solo comando: empezar, esperar, recoger, evaluar y cerrar."""

    def _preparar(self, tmp_path, monkeypatch, con_datos: bool):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        bateria = {"pruebas": [{
            "id": "B4-MT-A1", "titulo": "Malla", "aparatos": ["mac", "tableta"], "antena": "malla",
            "espera_s": 0,
            "criterios": {
                "mac": {"debe": ["control-sesion.*inicio de="], "no_debe": []},
                "tableta": {"debe": ["sesion-abierta"], "no_debe": []},
            },
        }]}
        (pruebas / "bateria.json").write_text(json.dumps(bateria), encoding="utf-8")
        (tmp_path / "maclogs").mkdir()
        (tmp_path / "datos").mkdir()
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: sin adb"])
        if con_datos:
            ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            (tmp_path / "maclogs" / "enlaces.log").write_text(
                f"{ahora} web · control-sesion · inicio de=abc nivel=controlar alcance=total\n"
                f"{ahora} web (Maggaboard) {ahora} · \"ev\":\"sesion-abierta\" · alcance=total\n",
                encoding="utf-8",
            )
        return pruebas

    def _fines(self, pruebas):
        return [
            json.loads(linea)
            for linea in (pruebas / "registro.jsonl").read_text(encoding="utf-8").splitlines()
            if json.loads(linea).get("tipo") == "fin"
        ]

    def test_correr_con_datos_cierra_ok(self, tmp_path, monkeypatch, capsys):
        pruebas = self._preparar(tmp_path, monkeypatch, con_datos=True)
        assert PM.main(["correr", "B4-MT-A1", "--espera", "0"]) == 0
        assert "Resultado global: ok" in capsys.readouterr().out
        assert self._fines(pruebas)[-1]["resultado"] == "ok"

    def test_correr_sin_datos_cierra_sin_dato(self, tmp_path, monkeypatch, capsys):
        pruebas = self._preparar(tmp_path, monkeypatch, con_datos=False)
        assert PM.main(["correr", "B4-MT-A1", "--espera", "0"]) == 0
        assert "Resultado global: sin-dato" in capsys.readouterr().out
        assert self._fines(pruebas)[-1]["resultado"] == "sin-dato"
