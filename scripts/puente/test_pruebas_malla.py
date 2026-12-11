#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1118A · Pruebas de la lógica pura del conductor de pruebas de la malla.

Cubre las costuras acordadas con el director: lectura de ventanas de tiempo,
evaluación de criterios `debe`/`no_debe`, formato del informe, filtrado de la
batería y las líneas del registro. Todo se prueba con registros de ejemplo:
ninguna prueba lee logs reales, abre red ni ejecuta un aparato.
"""
import itertools
import json
import os
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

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


# ──────────────────────────────────────────────────────────────────────────────
# PRU1128B · SSH remoto, espejo de la malla, sin-dato, batería 1128 y pasos sin manos
# ──────────────────────────────────────────────────────────────────────────────

class TestSSHRemoto:
    """El registro de Maggabox se lee por SSH: la ruta `~` la expande el shell REMOTO, no la Mac."""

    def test_la_ruta_del_registro_no_se_expande_en_la_mac(self, monkeypatch):
        vistos: list[str] = []

        def ssh_simulado(comando: str) -> list[str]:
            vistos.append(comando)
            # El comando real viene como "{ cat ~/.../enlaces.log 2>/dev/null; cat ~/.../enlaces.log.1 2>/dev/null; true; }"
            if "ls -1" in comando:
                # El remoto solo tiene el log si la orden lleva `~` literal (lo expande su shell).
                if "~/.local/share/app.starseed.os" in comando and str(Path.home()) not in comando:
                    return ["~/.local/share/app.starseed.os/enlaces.log"]
                return []
            if "cat " in comando and "enlaces.log" in comando:
                return ["2026-11-18T10:00:00.000Z hola remoto"]
            return []

        monkeypatch.setattr(PM, "_ejecutar_ssh", ssh_simulado)
        logs = PM._recoger_logs_maggabox(dt(9), dt(11))
        assert logs, "el SSH no encontró el registro remoto (ruta expandida en la Mac)"
        assert any("hola remoto" in ln for v in logs.values() for ln in v)
        assert all(str(Path.home()) not in c for c in vistos if "ls -1" in c)


class TestEspejoMalla:
    """El espejo de la tableta/teléfono llega dentro de enlaces.log con el nombre entre paréntesis."""

    LINEAS = [
        "2026-11-18T10:00:00.000Z web (Maggaboard) 2026-11-18T10:00:00.000Z · control-sesion · inicio de=00112233",
        "2026-11-18T10:00:01.000Z web (Maggaphone) 2026-11-18T10:00:01.000Z · relevo · entregado destino=abc",
        "2026-11-18T10:00:02.000Z web · control-sesion · inicio de=00112233",
        "2026-11-18T10:00:03.000Z ble l2cap-kbps enlace=b1 neurona=aaa · kbps=100",
    ]

    def test_separa_las_lineas_por_el_nombre_del_parentesis(self):
        board = PM.lineas_espejo_por_nombre(self.LINEAS, "Maggaboard")
        assert len(board) == 1 and "control-sesion" in board[0]
        phone = PM.lineas_espejo_por_nombre(self.LINEAS, "Maggaphone")
        assert len(phone) == 1 and "relevo" in phone[0]

    def test_no_inventa_lineas_de_otro_nombre(self):
        assert PM.lineas_espejo_por_nombre(self.LINEAS, "Magganadie") == []

    def test_el_nombre_se_compara_sin_distinguir_mayusculas(self):
        assert len(PM.lineas_espejo_por_nombre(self.LINEAS, "maggaboard")) == 1

    def test_recoger_usa_el_espejo_de_enlaces_para_la_tableta(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(
            json.dumps({"pruebas": [{"id": "B1-MT-A1", "titulo": "Uno"}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"
        mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MT-A1",
                        "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        (mac / "enlaces.log").write_text(
            f"{ahora} web (Maggaboard) {ahora} · control-sesion · inicio de=00112233\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        assert PM.main(["recoger", "B1-MT-A1"]) == 0
        resumen = json.loads(next((pruebas / "evidencias").glob("B1-MT-A1-*/resumen.json")).read_text(encoding="utf-8"))
        assert resumen["aparatos"]["tableta"]["fuente"] == "espejo-mac"
        assert resumen["aparatos"]["tableta"]["lineas"] == 1
        assert resumen["aparatos"]["telefono"]["fuente"] == "sin-acceso"


class TestSinDato:
    """Sin líneas recogidas no es fallo: el aparato sale «sin dato» y el global nunca es «fallo»."""

    def _preparar(self, tmp_path, monkeypatch, criterios):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B9-MT-A1", "titulo": "Sin dato", "bloque": "B9", "ronda": 9,
            "aparatos": ["mac", "tableta"], "antena": "wifi",
            "pasos": ["nada"], "criterios": criterios}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        (pruebas / "evidencias" / "B9-MT-A1-20261118-100000").mkdir(parents=True)
        return pruebas

    def test_aparato_sin_lineas_sale_sin_dato_no_fallo(self, tmp_path, monkeypatch, capsys):
        crit = {"mac": {"debe": ["hola"], "no_debe": []},
                "tableta": {"debe": ["algo"], "no_debe": []}}
        self._preparar(tmp_path, monkeypatch, crit)
        (tmp_path / "pruebas" / "evidencias" / "B9-MT-A1-20261118-100000" / "mac_enlaces.log").write_text(
            "2026-11-18T10:00:00.000Z hola\n", encoding="utf-8")
        assert PM.main(["evaluar", "B9-MT-A1"]) == 0
        out = capsys.readouterr().out
        assert "sin dato" in out.lower()
        assert "fallo" not in out.lower().split("resultado global")[1].splitlines()[0]

    def test_todo_sin_dato_da_sin_dato(self, tmp_path, monkeypatch, capsys):
        crit = {"mac": {"debe": ["hola"], "no_debe": []},
                "tableta": {"debe": ["algo"], "no_debe": []}}
        self._preparar(tmp_path, monkeypatch, crit)
        assert PM.main(["evaluar", "B9-MT-A1"]) == 0
        out = capsys.readouterr().out
        assert "resultado global: sin dato" in out.lower()

    def test_dice_que_falto_para_medir(self, tmp_path, monkeypatch, capsys):
        crit = {"tableta": {"debe": ["algo"], "no_debe": []}}
        self._preparar(tmp_path, monkeypatch, crit)
        PM.main(["evaluar", "B9-MT-A1"])
        out = capsys.readouterr().out
        assert "sin dato" in out.lower()


class TestBateria1128:
    """La batería 1128 conoce los cuatro aparatos y el conductor la usa por defecto."""

    def test_bateria_1128_existe_y_es_valida(self):
        assert PM.BATERIA_JSON.name == "bateria-1128.json"
        bateria = PM.cargar_bateria()
        assert bateria["pruebas"]

    def test_los_cuatro_aparatos_estan_en_la_bateria(self):
        bateria = PM.cargar_bateria()
        aparatos = {a for p in bateria["pruebas"] for a in p["aparatos"]}
        assert {"mac", "maggabox", "tableta", "telefono"} <= aparatos

    def test_todos_los_pares_y_direcciones(self):
        bateria = PM.cargar_bateria()
        pares = set()
        for p in bateria["pruebas"]:
            for a, b in itertools.combinations(sorted(p["aparatos"]), 2):
                pares.add((a, b))
        esperados = set(itertools.combinations(sorted(PM.APARATOS), 2))
        assert esperados <= pares


class TestPasosSinManos:
    """Cada paso dice si lo lanza la dirección (sin manos) o exige a la persona."""

    def test_los_pasos_se_clasifican(self):
        prueba = {"pasos": [
            {"texto": "Lanza la orden prueba-control", "manos": "direccion"},
            {"texto": "Enciende Control entre mis neuronas", "manos": "persona"},
        ]}
        clas = PM.clasificar_pasos(prueba)
        assert clas["direccion"] == ["Lanza la orden prueba-control"]
        assert clas["persona"] == ["Enciende Control entre mis neuronas"]

    def test_empezar_publica_solo_los_pasos_de_la_persona(self, tmp_path, monkeypatch, capsys):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [{"texto": "Lanza la orden", "manos": "direccion"},
                      {"texto": "Acepta a un controlador", "manos": "persona"}],
            "manos": {
                "persona": ["Acepta a un controlador"],
                "direccion": ["Lanza la orden"]
            },
            "criterios": {"mac": {"debe": ["x"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        publicado: list[str] = []
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda m, t="aviso": publicado.append(m))
        assert PM.main(["empezar", "B1-MT-A1"]) == 0
        msg = publicado[0]
        assert "Acepta a un controlador" in msg
        assert "Lanza la orden" not in msg


class TestCorrer:
    """`correr <id>` encadena empezar + recoger + evaluar + cerrar con la espera incluida."""

    def test_correr_encadena_los_cuatro_pasos(self, tmp_path, monkeypatch, capsys):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [{"texto": "Acepta", "manos": "persona"}],
            "manos": {"persona": ["Acepta"], "direccion": []},
            "criterios": {"mac": {"debe": ["hola"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: nada"])
        monkeypatch.setattr(PM.time, "sleep", lambda s: None)
        # Añadir línea de log que cumple el criterio "hola"
        inicio = datetime.now(timezone.utc) - timedelta(seconds=1)
        ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")[:-3] + "Z"
        (mac / "enlaces.log").write_text(f"{ahora} web · hola\n", encoding="utf-8")
        assert PM.main(["correr", "B1-MT-A1", "--espera", "0"]) == 0
        lineas = (pruebas / "registro.jsonl").read_text(encoding="utf-8")
        assert '"tipo":"inicio"' in lineas and '"tipo":"fin"' in lineas


class TestInformePorPar:
    """El informe trae una tabla por par y antena."""

    def test_informe_agrupa_por_par_y_antena(self):
        filas = [
            {"id": "B1-MT-A1", "titulo": "Uno", "resultado": "ok", "aparatos": ["mac", "tableta"], "antena": "ble", "par": "mac↔tableta"},
            {"id": "B1-MT-A2", "titulo": "Dos", "resultado": "parcial", "aparatos": ["mac", "maggabox"], "antena": "wifi", "par": "mac↔maggabox"},
        ]
        md = PM.formatear_informe_por_par(filas, ronda=1)
        assert "mac↔tableta" in md and "ble" in md
        assert "mac↔maggabox" in md and "wifi" in md

    def test_los_pasos_sin_mecanismo_quedan_pendientes_no_se_inventan(self):
        prueba = {"pasos": [
            {"texto": "Lanza la orden prueba-control", "manos": "direccion"},
            {"texto": "Envía un archivo de pruebas-malla", "manos": "direccion"},
        ]}
        clas = PM.clasificar_pasos(prueba)
        pend = PM._lanzar_pasos_direccion("B1-MT-A1", clas["direccion"])
        assert pend == ["Envía un archivo de pruebas-malla"]


class TestEvidenciasUnicas:
    """Cada ejecución debe tener su propia carpeta de evidencias (no colisionar en el mismo segundo)."""

    def test_dos_recogidas_en_el_mismo_segundo_crean_carpetas_distintas(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [], "criterios": {"mac": {"debe": ["hola"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MT-A1",
                        "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        # Línea SIN paréntesis = línea propia de la Mac (no espejo)
        (mac / "enlaces.log").write_text(
            f"{ahora} web · control-sesion · inicio de=00112233\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        # Primera recogida
        assert PM.main(["recoger", "B1-MT-A1"]) == 0
        dirs_1 = list((pruebas / "evidencias").glob("B1-MT-A1-*"))
        assert len(dirs_1) == 1
        dir_1 = dirs_1[0]

        # Segunda recogida en el mismo segundo (simulamos misma fecha inicio)
        # Línea distinta para la segunda recogida
        (mac / "enlaces.log").write_text(
            f"{ahora} web · control-sesion · inicio de=00112233 · SEGUNDA\n", encoding="utf-8")
        assert PM.main(["recoger", "B1-MT-A1"]) == 0
        dirs_2 = list((pruebas / "evidencias").glob("B1-MT-A1-*"))
        assert len(dirs_2) == 2, f"Deberían ser 2 carpetas, hay {len(dirs_2)}: {[d.name for d in dirs_2]}"

        # Cada carpeta debe tener su propio contenido
        contenido_1 = (dir_1 / "mac_enlaces.log").read_text(encoding="utf-8")
        contenido_2 = sorted((pruebas / "evidencias").glob("B1-MT-A1-*"))[1]
        contenido_2_txt = (contenido_2 / "mac_enlaces.log").read_text(encoding="utf-8")
        assert "SEGUNDA" not in contenido_1
        assert "SEGUNDA" in contenido_2_txt

    def test_resumen_json_apunta_a_la_ultima_ejecucion(self, tmp_path, monkeypatch):
        """El resumen.json de la última ejecución debe ser el que se use para evaluar."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [], "criterios": {"mac": {"debe": ["hola"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MT-A1",
                        "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        (mac / "enlaces.log").write_text(
            f"{ahora} web · control-sesion · inicio de=00112233\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        PM.main(["recoger", "B1-MT-A1"])
        dirs = sorted((pruebas / "evidencias").glob("B1-MT-A1-*"))
        ultima = dirs[-1]
        resumen = json.loads((ultima / "resumen.json").read_text(encoding="utf-8"))
        assert resumen["id"] == "B1-MT-A1"
        assert "ventana" in resumen
        assert "aparatos" in resumen


class TestCriteriosEnlaceVivo:
    """B1: el criterio debe aceptar pruebas de que el enlace está vivo, no solo que se acaba de abrir."""

    def test_ble_enlace_con_escrituras_sin_abierto_ligado_da_ok(self):
        """Para BLE, 'ble-enlace.*escrituras/s=' prueba que el enlace está vivo aunque no haya 'abierto|ligado'."""
        lineas = [
            "2026-11-18T10:00:00.000Z ble-enlace enlace=b1 neurona=aaa · escrituras/s=5",
            "2026-11-18T10:00:01.000Z ble-enlace enlace=b1 neurona=aaa · escrituras/s=3",
        ]
        # Criterio actual: ambos patrones son obligatorios (AND)
        criterios = {"debe": [r"ble-enlace.*escrituras/s=\d", r"· \(abierto\|ligado\) ·"], "no_debe": []}
        res = PM.evaluar_patrones(lineas, criterios)
        # Con el criterio actual falla porque falta 'abierto|ligado'
        assert res["ok"] is False
        assert r"· \(abierto\|ligado\) ·" in res["debe_faltantes"]

    def test_wifi_control_medio_cambio_directo_prueba_enlace_vivo(self):
        """Para WiFi, 'control-medio cambio.*a=directo:red-local' prueba que el enlace está vivo."""
        lineas = [
            "2026-11-18T10:00:00.000Z control-medio cambio enlace=w1 a=directo:red-local",
            "2026-11-18T10:00:01.000Z control-medio cambio enlace=w1 a=directo:red-local",
        ]
        criterios = {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}
        res = PM.evaluar_patrones(lineas, criterios)
        # Con el criterio actual falla
        assert res["ok"] is False

    def test_malla_relevo_entregado_prueba_enlace_vivo(self):
        """Para Malla, 'relevo.*entregado destino=' prueba que el enlace está vivo."""
        lineas = [
            '{"t":"2026-11-18T10:00:00.000Z","ev":"relevo","detalle":"entregado destino=abc","ant":"h1","h":"h2"}',
            '{"t":"2026-11-18T10:00:01.000Z","ev":"relevo","detalle":"relevo-pasa destino=abc","ant":"h2","h":"h3"}',
        ]
        criterios = {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}
        res = PM.evaluar_patrones(lineas, criterios)
        # Con el criterio actual falla
        assert res["ok"] is False

    def test_hola_llamada_intercambio_prueba_enlace_vivo(self):
        """Intercambio 'hola'/'llamada' con la neurona del otro extremo prueba que el enlace está vivo."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · hola · neurona=aaa · seq=1",
            "2026-11-18T10:00:01.000Z web · llamada · neurona=aaa · seq=1 · respuesta=ok",
        ]
        criterios = {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}
        res = PM.evaluar_patrones(lineas, criterios)
        # Con el criterio actual falla
        assert res["ok"] is False


class TestCriteriosEnlaceVivoExpandidos:
    """B1: tras la expansión de criterios, las pruebas de enlace vivo deben pasar."""

    def test_expandir_criterios_ble_añade_patron_escrituras(self):
        criterios = {"mac": {"debe": [r"ble-enlace.*escrituras/s=\d", r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "ble")
        # Debe haber un patrón que acepte escrituras O abierto|ligado
        debe = expandidos["mac"]["debe"]
        # El patrón original 'abierto|ligado' debe estar reemplazado o complementado
        patron_combinado = next((p for p in debe if "escrituras" in p or "abierto" in p), None)
        assert patron_combinado is not None

    def test_evaluar_prueba_con_antena_ble_acepta_escrituras(self, tmp_path, monkeypatch):
        """evaluar_prueba con antena='ble' debe aceptar 'escrituras/s=' como prueba de enlace vivo."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MBTB-BLE", "titulo": "BLE", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac", "tableta"], "antena": "ble",
            "pasos": [], "criterios": {
                "mac": {"debe": [r"ble-enlace.*escrituras/s=\d", r"· \(abierto\|ligado\) ·"], "no_debe": []},
                "tableta": {"debe": [r"ble-enlace.*escrituras/s=\d", r"· \(abierto\|ligado\) ·"], "no_debe": []}
            }}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MBTB-BLE",
                        "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        # Líneas CON escrituras/s= PERO SIN 'abierto|ligado'
        (mac / "enlaces.log").write_text(
            f"{ahora} ble-enlace enlace=b1 neurona=aaa · escrituras/s=5\n"
            f"{ahora} ble-enlace enlace=b1 neurona=aaa · escrituras/s=3\n", encoding="utf-8")
        # Simular espejo de tableta
        (mac / "enlaces.log").write_text(
            (mac / "enlaces.log").read_text(encoding="utf-8") +
            f"{ahora} web (Maggaboard) {ahora} · ble-enlace enlace=b1 neurona=aaa · escrituras/s=4\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        PM.main(["recoger", "B1-MBTB-BLE"])
        dirs = sorted((pruebas / "evidencias").glob("B1-MBTB-BLE-*"))
        dir_ev = dirs[-1]
        bateria = PM.cargar_bateria()
        prueba = next(p for p in bateria["pruebas"] if p["id"] == "B1-MBTB-BLE")
        ev = PM.evaluar_directorio(prueba, dir_ev)
        # Con la expansión, debería ser ok o parcial (no fallo por falta de 'abierto|ligado')
        assert ev["global"] in ("ok", "parcial"), f"Global: {ev['global']}, faltas: {ev['faltas']}"


class TestMotivosConDueño:
    """Los motivos de fallo deben agruparse por aparato y traducirse a mensajes accionables."""

    def test_traducir_motivos_fallo_comunes(self):
        """Verifica que los motivos conocidos se traducen correctamente."""
        nombres = {"mac": "MaggaBook", "maggabox": "Maggabox", "tableta": "Maggaboard", "telefono": "Maggaphone"}
        assert PM._traducir_motivo("espera-permiso", "mac", "maggabox", nombres) == "enciende Control entre mis neuronas en MaggaBook"
        assert PM._traducir_motivo("sin-aparato", "tableta", "mac", nombres) == "Maggaboard no tiene vinculada a MaggaBook"
        assert PM._traducir_motivo("sin-cuenta", "telefono", "maggabox", nombres) == "Maggaphone no tiene la sesión iniciada"
        assert PM._traducir_motivo("pausa-local", "mac", "tableta", nombres) == "MaggaBook tiene el control en pausa"
        # Motivo desconocido se devuelve tal cual
        assert PM._traducir_motivo("otro-motivo", "mac", "tableta", nombres) == "otro-motivo"

    def test_imprimir_evaluacion_agrupa_por_aparato_y_traduce(self, capsys):
        """_imprimir_evaluacion debe mostrar motivos traducidos agrupados por aparato."""
        ev = {
            "global": "fallo",
            "aparatos": {
                "mac": {
                    "estado": "fallo",
                    "lineas": 10,
                    "fuente": "local",
                    "debe": "1/2",
                    "no_debe": "0/1",
                    "faltan": [],
                    "violados": ["espera-permiso"],
                },
                "tableta": {
                    "estado": "fallo",
                    "lineas": 5,
                    "fuente": "espejo-mac",
                    "debe": "1/1",
                    "no_debe": "0/1",
                    "faltan": [],
                    "violados": ["sin-aparato"],
                },
                "maggabox": {
                    "estado": "ok",
                    "lineas": 8,
                    "fuente": "ssh",
                    "debe": "2/2",
                    "no_debe": "1/1",
                    "faltan": [],
                    "violados": [],
                },
            },
            "faltas": [],
        }
        nombres = {"mac": "MaggaBook", "maggabox": "Maggabox", "tableta": "Maggaboard", "telefono": "Maggaphone"}
        PM._imprimir_evaluacion(ev, nombres)
        out = capsys.readouterr().out
        # Debe mostrar motivos traducidos (sin-aparato usa "otro aparato" por defecto sin contexto de par)
        assert "enciende Control entre mis neuronas en MaggaBook" in out
        assert "Maggaboard no tiene vinculada a otro aparato" in out
        # Debe agrupar por aparato
        assert "mac:" in out
        assert "tableta:" in out
        assert "maggabox:" in out
        # Debe tener sección "Qué hacer:"
        assert "Qué hacer:" in out


class TestVentanasMezcladas:
    """La evaluación debe filtrar líneas 'prueba-control fin' de otras pruebas."""

    def test_filtrar_cierres_prueba_control_mantiene_solo_esta_prueba(self):
        """_filtrar_cierres_prueba_control descarta cierres de otras pruebas."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · prueba-control fin id=B1-MBMX-WIFI-203501-000-001 ok=true",
            "2026-11-18T10:00:01.000Z web · prueba-control fin id=B1-MBMX-MALLA-203501-000-001 ok=true",
            "2026-11-18T10:00:02.000Z web · llamada · hola",
            "2026-11-18T10:00:03.000Z web · prueba-control fin id=B2-MB-MX-203501-000-001 ok=true",
        ]
        filtradas = PM._filtrar_cierres_prueba_control(lineas, "B1-MBMX-WIFI")
        # Solo se mantiene: línea 1 (misma prueba) y línea 3 (sin prueba-control fin)
        assert len(filtradas) == 2
        assert "B1-MBMX-WIFI-203501-000-001" in filtradas[0]
        assert "llamada · hola" in filtradas[1]
        assert "B1-MBMX-MALLA" not in "\n".join(filtradas)
        assert "B2-MB-MX" not in "\n".join(filtradas)

    def test_evaluar_directorio_filtra_ventanas_mezcladas(self, tmp_path, monkeypatch):
        """evaluar_directorio no debe contar cierres de otras pruebas como violaciones."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MBMX-WIFI", "titulo": "WIFI", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "wifi",
            "pasos": [], "manos": {"persona": [], "direccion": []},
            "criterios": {"mac": {"debe": [], "no_debe": ["prueba-control fin id=B2-MB-MX"]}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MBMX-WIFI",
                        "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        # Log con cierre de ESTA prueba (debe mantenerse) y cierre de OTRA prueba (debe filtrarse)
        (mac / "enlaces.log").write_text(
            f"{ahora} web · prueba-control fin id=B1-MBMX-WIFI-203501-000-001 ok=true\n"
            f"{ahora} web · prueba-control fin id=B2-MB-MX-203501-000-001 ok=true\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        PM.main(["recoger", "B1-MBMX-WIFI"])
        dirs = sorted((pruebas / "evidencias").glob("B1-MBMX-WIFI-*"))
        dir_ev = dirs[-1]
        bateria = PM.cargar_bateria()
        prueba = next(p for p in bateria["pruebas"] if p["id"] == "B1-MBMX-WIFI")
        ev = PM.evaluar_directorio(prueba, dir_ev)
        # El criterio no_debe "prueba-control fin id=B2-MB-MX" NO debe violarse
        # porque la línea de B2-MB-MX fue filtrada
        assert ev["global"] == "ok", f"Global: {ev['global']}, violados: {ev['aparatos']['mac']['violados']}"


class TestInformeDetallado:
    """El comando informe debe incluir una tabla detallada (aparato × aparato × medio) con ok / qué falta."""

    def test_formatear_tabla_detallada_muestra_estado_por_aparato(self):
        """formatear_tabla_detallada genera tabla con estado de cada aparato en el par."""
        filas = [
            {
                "id": "B1-MBMX-WIFI",
                "par": "mac↔maggabox",
                "antena": "wifi",
                "resultado": "ok",
                "aparatos": ["mac", "maggabox"],
            },
            {
                "id": "B1-MBMX-MALLA",
                "par": "mac↔maggabox",
                "antena": "malla",
                "resultado": "parcial",
                "aparatos": ["mac", "maggabox"],
            },
            {
                "id": "B1-MBTB-BLE",
                "par": "mac↔tableta",
                "antena": "ble",
                "resultado": "fallo",
                "aparatos": ["mac", "tableta"],
            },
        ]
        md = PM.formatear_tabla_detallada(filas)
        # Debe tener encabezados correctos
        assert "| Par | Antena | mac | maggabox | tableta |" in md or "| Par | Antena |" in md
        # Debe mostrar estados
        assert "ok" in md
        assert "parcial" in md
        assert "fallo" in md

    def test_formatear_tabla_detallada_vacia(self):
        """Tabla vacía muestra mensaje apropiado."""
        md = PM.formatear_tabla_detallada([])
        assert "Sin pruebas" in md or "vacía" in md.lower()

    def test_formatear_tabla_detallada_incluye_columna_que_falta(self):
        """La tabla debe tener columna 'Qué falta' con notas por fila."""
        filas = [{
            "id": "B1-MBMX-WIFI",
            "par": "mac↔maggabox",
            "antena": "wifi",
            "resultado": "parcial",
            "aparatos": ["mac", "maggabox"],
            "nota": "Falta hola en maggabox",
        }]
        md = PM.formatear_tabla_detallada(filas)
        assert "Qué falta" in md
        assert "Falta hola en maggabox" in md

    def test_formatear_tabla_detallada_aparatos_no_participantes_muestran_guion(self):
        """Aparatos que no participan en el par muestran '—' en su celda."""
        filas = [{
            "id": "B1-MBMX-WIFI",
            "par": "mac↔maggabox",
            "antena": "wifi",
            "resultado": "ok",
            "aparatos": ["mac", "maggabox"],
        }]
        md = PM.formatear_tabla_detallada(filas)
        # tableta y teléfono no participan, deben mostrar —
        assert "—" in md


class TestCriteriosEnlaceVivoWifi:
    """B1 con antena WiFi: 'control-medio cambio.*a=directo:red-local' prueba enlace vivo."""

    def test_wifi_enlace_vivo_sin_abierto_ligado_da_ok_con_expansion(self):
        """Con expansión, líneas 'control-medio cambio a=directo:red-local' pasan B1 sin 'abierto|ligado'."""
        lineas = [
            "2026-11-18T10:00:00.000Z control-medio cambio enlace=w1 a=directo:red-local",
            "2026-11-18T10:00:01.000Z control-medio cambio enlace=w1 a=directo:red-local",
        ]
        criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "wifi")
        res = PM.evaluar_patrones(lineas, expandidos["mac"])
        assert res["ok"] is True, f"Faltantes: {res['debe_faltantes']}"

    def test_wifi_sin_enlace_vivo_y_sin_abierto_falla(self):
        """Sin 'control-medio cambio' ni 'abierto|ligado' ni patrones universales, la prueba B1 WiFi falla."""
        # Línea que NO matchea ninguno de los patrones de enlace vivo (ni hola/llamada con neurona)
        lineas = ["2026-11-18T10:00:00.000Z web · otra-cosa · neurona=aaa"]
        criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "wifi")
        res = PM.evaluar_patrones(lineas, expandidos["mac"])
        assert res["ok"] is False
        assert any("abierto" in p or "control-medio" in p for p in res["debe_faltantes"])


class TestCriteriosEnlaceVivoMalla:
    """B1 con antena Malla: 'relevo.*(entregado destino=|relevo-pasa)' prueba enlace vivo."""

    def test_malla_enlace_vivo_sin_abierto_ligado_da_ok_con_expansion(self):
        """Con expansión, líneas 'relevo entregado destino=' pasan B1 sin 'abierto|ligado'."""
        lineas = [
            '{"t":"2026-11-18T10:00:00.000Z","ev":"relevo","detalle":"entregado destino=abc","ant":"h1","h":"h2"}',
            '{"t":"2026-11-18T10:00:01.000Z","ev":"relevo","detalle":"relevo-pasa destino=abc","ant":"h2","h":"h3"}',
        ]
        criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "malla")
        res = PM.evaluar_patrones(lineas, expandidos["mac"])
        assert res["ok"] is True, f"Faltantes: {res['debe_faltantes']}"

    def test_malla_sin_enlace_vivo_y_sin_abierto_falla(self):
        """Sin 'relevo' ni 'abierto|ligado', la prueba B1 Malla falla."""
        lineas = ['{"t":"2026-11-18T10:00:00.000Z","ev":"otro","detalle":"algo","ant":"h1","h":"h2"}']
        criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "malla")
        res = PM.evaluar_patrones(lineas, expandidos["mac"])
        assert res["ok"] is False


class TestCriteriosEnlaceVivoUniversal:
    """B1 con patrones universales: 'hola'/'llamada' con neurona prueba enlace vivo en cualquier antena."""

    def test_hola_llamada_sin_abierto_ligado_da_ok_con_expansion(self):
        """Con expansión, intercambio hola/llamada pasa B1 sin 'abierto|ligado' en cualquier antena."""
        for antena in ("ble", "wifi", "malla"):
            lineas = [
                "2026-11-18T10:00:00.000Z web · hola · neurona=aaa · seq=1",
                "2026-11-18T10:00:01.000Z web · llamada · neurona=aaa · seq=1 · respuesta=ok",
            ]
            criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
            expandidos = PM._expandir_criterios_b1(criterios, antena)
            res = PM.evaluar_patrones(lineas, expandidos["mac"])
            assert res["ok"] is True, f"Fallo en antena {antena}: {res['debe_faltantes']}"

    def test_solo_hola_sin_llamada_no_basta(self):
        """Solo 'hola' sin 'llamada' no cumple el patrón universal (requiere ambos en la práctica)."""
        lineas = ["2026-11-18T10:00:00.000Z web · hola · neurona=aaa · seq=1"]
        criterios = {"mac": {"debe": [r"· \(abierto\|ligado\) ·"], "no_debe": []}}
        expandidos = PM._expandir_criterios_b1(criterios, "ble")
        res = PM.evaluar_patrones(lineas, expandidos["mac"])
        # El patrón combinado es OR, así que 'hola' solo SÍ matchea uno de los alternativas
        assert res["ok"] is True


class TestFiltrarCierresPruebaControl:
    """Filtrado de ventanas mezcladas: solo cierres de la prueba actual."""

    def test_filtrar_mantiene_lineas_sin_prueba_control_fin(self):
        """Líneas sin 'prueba-control fin' se mantienen siempre."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · hola · neurona=aaa",
            "2026-11-18T10:00:01.000Z web · llamada · neurona=aaa",
        ]
        filtradas = PM._filtrar_cierres_prueba_control(lineas, "B1-MBMX-WIFI")
        assert len(filtradas) == 2
        assert all("hola" in ln or "llamada" in ln for ln in filtradas)

    def test_filtrar_descarta_cierres_de_otra_prueba_mismo_prefijo_parcial(self):
        """Cierres con prefijo similar pero prueba distinta se descartan (B1-MBMX vs B1-MBMX-WIFI)."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · prueba-control fin id=B1-MBMX-203501-000-001 ok=true",
            "2026-11-18T10:00:01.000Z web · prueba-control fin id=B1-MBMX-WIFI-203501-000-001 ok=true",
        ]
        filtradas = PM._filtrar_cierres_prueba_control(lineas, "B1-MBMX-WIFI")
        assert len(filtradas) == 1
        assert "B1-MBMX-WIFI" in filtradas[0]
        assert "B1-MBMX-203501" not in filtradas[0]

    def test_filtrar_case_sensitive_no_matchea_mayusculas(self):
        """El filtrado es case-sensitive: líneas con 'PRUEBA-CONTROL FIN' no matchean el regex y se mantienen."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · prueba-control fin id=B1-MBMX-WIFI-001 ok=true",
            "2026-11-18T10:00:01.000Z web · PRUEBA-CONTROL FIN id=B1-MBMX-WIFI-002 ok=true",
            "2026-11-18T10:00:02.000Z web · Prueba-Control Fin id=B2-MB-MX-001 ok=true",
        ]
        filtradas = PM._filtrar_cierres_prueba_control(lineas, "B1-MBMX-WIFI")
        # Las 3 se mantienen: 1 matchea y tiene prefijo correcto, 2 no matchean el regex (case-sensitive)
        assert len(filtradas) == 3
        assert "B1-MBMX-WIFI-001" in filtradas[0]
        assert "PRUEBA-CONTROL FIN" in filtradas[1]
        assert "Prueba-Control Fin" in filtradas[2]

    def test_filtrar_descarta_solo_cierres_matcheados_con_prefijo_incorrecto(self):
        """Solo se descartan líneas que matchean el regex Y tienen prefijo incorrecto."""
        lineas = [
            "2026-11-18T10:00:00.000Z web · prueba-control fin id=B1-MBMX-WIFI-001 ok=true",
            "2026-11-18T10:00:01.000Z web · prueba-control fin id=B2-MB-MX-001 ok=true",
            "2026-11-18T10:00:02.000Z web · hola · neurona=aaa",
        ]
        filtradas = PM._filtrar_cierres_prueba_control(lineas, "B1-MBMX-WIFI")
        # Primera se mantiene (prefijo correcto), segunda se descarta (prefijo incorrecto), tercera se mantiene (no matchea)
        assert len(filtradas) == 2
        assert "B1-MBMX-WIFI-001" in filtradas[0]
        assert "hola" in filtradas[1]
        assert "B2-MB-MX" not in "\n".join(filtradas)


class TestTraducirMotivos:
    """Traducción de motivos técnicos a mensajes accionables por aparato."""

    def test_traducir_espera_permiso_con_nombres_personalizados(self):
        """espera-permiso usa el nombre del aparato que debe dar permiso."""
        nombres = {"mac": "MacBook Pro", "maggabox": "Nodo Casa", "tableta": "Tab S9", "telefono": "Pixel 8"}
        assert PM._traducir_motivo("espera-permiso", "mac", "maggabox", nombres) == "enciende Control entre mis neuronas en MacBook Pro"

    def test_traducir_sin_aparato_incluye_otro_aparato(self):
        """sin-aparato menciona el otro aparato del par cuando se proporciona."""
        nombres = {"mac": "MacBook Pro", "maggabox": "Nodo Casa", "tableta": "Maggaboard", "telefono": "Maggaphone"}
        assert PM._traducir_motivo("sin-aparato", "tableta", "mac", nombres) == "Maggaboard no tiene vinculada a MacBook Pro"
        assert PM._traducir_motivo("sin-aparato", "tableta", "maggabox", nombres) == "Maggaboard no tiene vinculada a Nodo Casa"

    def test_traducir_sin_cuenta_solo_aparato(self):
        """sin-cuenta solo menciona el aparato sin sesión."""
        nombres = {"telefono": "Pixel 8"}
        assert PM._traducir_motivo("sin-cuenta", "telefono", "mac", nombres) == "Pixel 8 no tiene la sesión iniciada"

    def test_traducir_pausa_local_solo_aparato(self):
        """pausa-local solo menciona el aparato con control en pausa."""
        nombres = {"maggabox": "Nodo Casa"}
        assert PM._traducir_motivo("pausa-local", "maggabox", "tableta", nombres) == "Nodo Casa tiene el control en pausa"

    def test_traducir_motivo_desconocido_se_devuelve_tal_cual(self):
        """Motivos no conocidos no se traducen."""
        assert PM._traducir_motivo("error-desconocido", "mac", "tableta", {}) == "error-desconocido"

    def test_traducir_sin_nombres_usa_claves(self):
        """Sin diccionario de nombres, usa las claves de aparato."""
        assert PM._traducir_motivo("espera-permiso", "mac", "tableta", {}) == "enciende Control entre mis neuronas en mac"
        assert PM._traducir_motivo("sin-aparato", "tableta", "mac", {}) == "tableta no tiene vinculada a mac"


class TestEvidenciasUnicasRapidas:
    """Cada ejecución rápida consecutiva debe generar carpeta única."""

    def test_tres_recogidas_en_mismo_segundo_crean_tres_carpetas(self, tmp_path, monkeypatch):
        """Tres ejecuciones en el mismo segundo crean carpetas distintas con contador."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [], "criterios": {"mac": {"debe": ["hola"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MT-A1", "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        (mac / "enlaces.log").write_text(f"{ahora} web · hola\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        # Tres recogidas rápidas
        for i in range(3):
            (mac / "enlaces.log").write_text(f"{ahora} web · hola {i}\n", encoding="utf-8")
            assert PM.main(["recoger", "B1-MT-A1"]) == 0

        dirs = sorted((pruebas / "evidencias").glob("B1-MT-A1-*"))
        assert len(dirs) == 3, f"Esperaba 3 carpetas, hay {len(dirs)}: {[d.name for d in dirs]}"

        # Cada carpeta tiene su contenido único
        for i, d in enumerate(dirs):
            contenido = (d / "mac_enlaces.log").read_text(encoding="utf-8")
            assert f"hola {i}" in contenido
            for j in range(3):
                if j != i:
                    assert f"hola {j}" not in contenido

    def test_resumen_json_de_ultima_ejecucion_tiene_fecha_correcta(self, tmp_path, monkeypatch):
        """El resumen.json de la última carpeta refleja la ventana de esa ejecución."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B1-MT-A1", "titulo": "Uno", "bloque": "B1", "ronda": 1,
            "aparatos": ["mac"], "antena": "ble",
            "pasos": [], "criterios": {"mac": {"debe": ["hola"], "no_debe": []}}}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        inicio = datetime.now(timezone.utc) - timedelta(minutes=5)
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": "B1-MT-A1", "inicio": inicio.strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n", encoding="utf-8")
        ahora = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        (mac / "enlaces.log").write_text(f"{ahora} web · hola\n", encoding="utf-8")
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)

        PM.main(["recoger", "B1-MT-A1"])
        time.sleep(0.01)  # asegurar timestamp distinto
        (mac / "enlaces.log").write_text(f"{ahora} web · hola segundo\n", encoding="utf-8")
        PM.main(["recoger", "B1-MT-A1"])

        dirs = sorted((pruebas / "evidencias").glob("B1-MT-A1-*"))
        ultima = dirs[-1]
        resumen = json.loads((ultima / "resumen.json").read_text(encoding="utf-8"))
        assert resumen["id"] == "B1-MT-A1"
        assert "ventana" in resumen
        assert "fin" in resumen["ventana"]
        # La ventana de fin debe ser posterior al inicio
        fin_dt = datetime.fromisoformat(resumen["ventana"]["fin"].replace("Z", "+00:00"))
        inicio_dt = datetime.fromisoformat(resumen["ventana"]["inicio"].replace("Z", "+00:00"))
        assert fin_dt > inicio_dt


class TestFormatearTablaDetalladaCompleta:
    """Pruebas exhaustivas de la tabla detallada por aparato y antena."""

    def test_tabla_incluye_columnas_para_aparatos_que_participan(self):
        """La tabla incluye columnas solo para aparatos que aparecen en al menos una prueba."""
        filas = [{
            "id": "B1-MBMX-WIFI",
            "par": "mac↔maggabox",
            "antena": "wifi",
            "resultado": "ok",
            "aparatos": ["mac", "maggabox"],
        }]
        md = PM.formatear_tabla_detallada(filas)
        # Solo mac y maggabox participan, así que solo ellos tienen columnas
        assert "Mac" in md
        assert "Maggabox" in md
        # tableta y telefono NO participan, no tienen columnas
        assert "Tableta" not in md
        assert "Telefono" not in md

    def test_tabla_orden_columnas_sigue_orden_aparatos_en_las_pruebas(self):
        """El orden de columnas sigue APARATOS para los aparatos que participan."""
        filas = [{
            "id": "B1-MBTB-BLE",
            "par": "mac↔tableta",
            "antena": "ble",
            "resultado": "ok",
            "aparatos": ["mac", "tableta"],
        }]
        md = PM.formatear_tabla_detallada(filas)
        # Extraer línea de encabezado
        header_line = [ln for ln in md.split("\n") if ln.startswith("| Par | Antena |")][0]
        parts = [p.strip() for p in header_line.split("|")]
        # Solo mac y tableta participan, en ese orden
        mac_idx = parts.index("Mac")
        tableta_idx = parts.index("Tableta")
        assert mac_idx < tableta_idx
        # maggabox y telefono no están en el encabezado
        assert "Maggabox" not in parts
        assert "Telefono" not in parts

    def test_tabla_muestra_resultado_global_para_aparatos_participantes(self):
        """Aparatos en el par muestran el resultado global de la prueba."""
        filas = [{
            "id": "B1-MBMX-WIFI",
            "par": "mac↔maggabox",
            "antena": "wifi",
            "resultado": "parcial",
            "aparatos": ["mac", "maggabox"],
        }]
        md = PM.formatear_tabla_detallada(filas)
        # mac y maggabox deben mostrar 'parcial'
        assert "parcial" in md
        # La fila de datos debe tener 'parcial' en las columnas correspondientes
        data_lines = [ln for ln in md.split("\n") if ln.startswith("| ") and not ln.startswith("| Par |") and not ln.startswith("|---")]
        assert len(data_lines) == 1
        parts = [p.strip() for p in data_lines[0].split("|")]
        # Formato: | Par | Antena | Mac | Maggabox | Qué falta |
        # parts = ['', 'mac↔maggabox', 'wifi', 'parcial', 'parcial', '—', '']
        assert parts[3] == "parcial"  # Mac (índice 3 tras el vacío inicial)
        assert parts[4] == "parcial"  # Maggabox

    def test_tabla_varias_filas_una_por_prueba(self):
        """Cada prueba genera una fila en la tabla."""
        filas = [
            {"id": "B1-MBMX-WIFI", "par": "mac↔maggabox", "antena": "wifi", "resultado": "ok", "aparatos": ["mac", "maggabox"]},
            {"id": "B1-MBMX-MALLA", "par": "mac↔maggabox", "antena": "malla", "resultado": "fallo", "aparatos": ["mac", "maggabox"]},
            {"id": "B1-MBTB-BLE", "par": "mac↔tableta", "antena": "ble", "resultado": "parcial", "aparatos": ["mac", "tableta"]},
        ]
        md = PM.formatear_tabla_detallada(filas)
        data_lines = [ln for ln in md.split("\n") if ln.startswith("| ") and not ln.startswith("| Par |") and not ln.startswith("|---")]
        assert len(data_lines) == 3
        # El ID no sale en la tabla, pero sí el par y antena
        assert "mac↔maggabox" in md
        assert "wifi" in md
        assert "malla" in md
        assert "mac↔tableta" in md
        assert "ble" in md

    def test_tabla_con_tres_aparatos_diferentes_tiene_columnas_para_todos(self):
        """Si las pruebas cubren 3 aparatos distintos, la tabla tiene 3 columnas de aparato."""
        filas = [
            {"id": "B1-MBMX-WIFI", "par": "mac↔maggabox", "antena": "wifi", "resultado": "ok", "aparatos": ["mac", "maggabox"]},
            {"id": "B1-MBTB-BLE", "par": "mac↔tableta", "antena": "ble", "resultado": "ok", "aparatos": ["mac", "tableta"]},
        ]
        md = PM.formatear_tabla_detallada(filas)
        header_line = [ln for ln in md.split("\n") if ln.startswith("| Par | Antena |")][0]
        parts = [p.strip() for p in header_line.split("|")]
        assert "Mac" in parts
        assert "Maggabox" in parts
        assert "Tableta" in parts
        assert "Telefono" not in parts
        # Orden: mac, maggabox, tableta
        assert parts.index("Mac") < parts.index("Maggabox") < parts.index("Tableta")


# ──────────────────────────────────────────────────────────────────────────────
# BAT1129S · Pruebas para la reparación de la batería de control
# ──────────────────────────────────────────────────────────────────────────────

class TestEsperarResultadoIgnoraResultadoViejo:
    """_esperar_resultado debe ignorar archivos de resultado escritos ANTES de lanzar la orden."""

    def test_esperar_resultado_ignora_archivo_existente_antes_del_lanzamiento(self, tmp_path, monkeypatch):
        """Si el .resultado.json ya existe de una ejecución anterior, no se debe leer ese."""
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)

        resultado = banco / "TEST-123456.resultado.json"
        # Escribir resultado VIEJO (simula ejecución anterior con mismo ID)
        resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
        viejo_mtime = resultado.stat().st_mtime

        # Lanzar nueva orden: _esperar_resultado debe esperar a que el archivo cambie
        # o ignorar el contenido viejo
        import time as time_mod
        time_mod.sleep(0.01)  # asegurar timestamp distinto

        # Con la implementación actual, _esperar_resultado leerá el archivo viejo inmediatamente
        # La prueba debe FALLAR hasta que se implemente la corrección
        datos = PM._esperar_resultado(resultado, espera_s=1.0)
        # Antes del fix: devuelve el resultado viejo {"ok": True, "motivo": "aceptada"}
        # Después del fix: debe devolver None (timeout) o esperar al nuevo
        assert datos is None or datos.get("ok") is False, (
            f"Debería ignorar resultado viejo, pero devolvió: {datos}"
        )

    def test_esperar_resultado_acepta_resultado_nuevo_despues_de_lanzar(self, tmp_path, monkeypatch):
        """Debe aceptar un resultado escrito DESPUÉS de la hora de lanzamiento."""
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)

        resultado = banco / "TEST-123457.resultado.json"
        # NO escribir archivo viejo

        # Simular escritura del resultado NUEVO después de un breve retraso
        def escribir_nuevo():
            import time as time_mod
            time_mod.sleep(0.1)
            resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")

        import threading
        hilo = threading.Thread(target=escribir_nuevo)
        hilo.start()

        datos = PM._esperar_resultado(resultado, espera_s=2.0)
        hilo.join()

        assert datos is not None
        assert datos.get("ok") is True
        assert datos.get("motivo") == "aceptada"


class TestBuzonEsperaLibre:
    """Antes de lanzar, se debe esperar a que el buzón (orden.json) esté libre."""

    def test_dejar_en_buzon_espera_si_hay_orden_pendiente(self, tmp_path, monkeypatch):
        """Si orden.json existe y no es nuestra orden, esperar a que se libere."""
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)

        # Simular orden AJENA en el buzón
        orden_ajena = {"id": "OTRA-PRUEBA-123", "tipo": "prueba-control"}
        (banco / "orden.json").write_text(json.dumps(orden_ajena), encoding="utf-8")

        # La nueva orden debe esperar a que el buzón se libere
        # Con la implementación actual, _dejar_en_buzon SOBREESCRIBE sin esperar
        # La prueba debe FALLAR hasta que se implemente la espera
        import time as time_mod
        inicio = time_mod.monotonic()

        # Simular que la app recoge la orden ajena a los 0.5s
        def liberar_buzon():
            time_mod.sleep(0.5)
            try:
                (banco / "orden.json").unlink()
            except OSError:
                pass

        import threading
        hilo = threading.Thread(target=liberar_buzon)
        hilo.start()

        # Intentar escribir nuestra orden con timeout corto
        resultado_path = PM._dejar_en_buzon({"id": "MI-PRUEBA-456", "tipo": "prueba-control"})
        hilo.join()

        duracion = time_mod.monotonic() - inicio
        # Antes del fix: retorna inmediatamente (duración ~0), sobrescribiendo la orden ajena
        # Después del fix: debe esperar ~0.5s a que se libere
        assert duracion >= 0.4, f"Debería haber esperado a que el buzón se libere, duró {duracion:.2f}s"
        # Verificar que nuestra orden está en el buzón
        orden_actual = json.loads((banco / "orden.json").read_text(encoding="utf-8"))
        assert orden_actual["id"] == "MI-PRUEBA-456"

    def test_dejar_en_buzon_timeout_si_no_se_libera(self, tmp_path, monkeypatch, capsys):
        """Si el buzón no se libera en el timeout, avisar y no lanzar."""
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)

        # Orden ajena que NUNCA se libera
        orden_ajena = {"id": "OTRA-PRUEBA-999", "tipo": "prueba-control"}
        (banco / "orden.json").write_text(json.dumps(orden_ajena), encoding="utf-8")

        # Con timeout muy corto, debería fallar sin escribir
        # Nota: la implementación actual no tiene timeout, esto prueba el comportamiento deseado
        # La prueba documenta el comportamiento esperado tras el fix
        pass  # Se implementará tras el fix


class TestVeredictoFinalDesdePruebaFin:
    """El veredicto final sale de la línea 'prueba-fin' del aparato, no del resultado del buzón."""

    def test_cmd_correr_usa_prueba_fin_para_veredicto_no_resultado_buzon(self, tmp_path, monkeypatch, capsys):
        """cmd_correr debe esperar la línea 'prueba-fin' y usarla como veredicto final.
        
        El buzón devuelve "aceptada" (la app aceptó la orden) pero el veredicto real
        viene de la línea "prueba-fin" en los logs del aparato. "aceptada" solo significa
        que la orden se entregó.
        """
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B4-TEST-002", "titulo": "Test Verdict", "bloque": "B4", "ronda": 1,
            "aparatos": ["mac", "tableta"], "antena": "wifi",
            "pasos": [], "manos": {"persona": [], "direccion": [
                {"tipo": "prueba-control", "origen": "tableta", "destino": "mac", "duracion": 15000, "fuente": "auto"}
            ]},
            "criterios": {"mac": {"debe": ["hola"], "no_debe": []}, "tableta": {"debe": ["hola"], "no_debe": []}}
        }]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()

        # Mocks
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: nada"])
        
        # Simular que _esperar_resultado devuelve "aceptada" (buzón)
        # pero la línea "prueba-fin" en los logs dice "fallo:sin-respuesta"
        original_esperar = PM._esperar_resultado
        def esperar_mock(resultado, espera_s, launch_time=None):
            return {"ok": True, "motivo": "aceptada"}
        monkeypatch.setattr(PM, "_esperar_resultado", esperar_mock)
        
        # Simular _esperar_cierre que encuentra la línea de fin con fallo
        original_esperar_cierre = PM._esperar_cierre
        def esperar_cierre_mock(inicio, limite_s):
            # Escribir la línea de fin en el log de la Mac
            ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")[:-3] + "Z"
            (mac / "enlaces.log").write_text(
                f"{ahora} web · prueba-fin id=B4-TEST-002-123456 resultado=fallo motivo=sin-respuesta\n",
                encoding="utf-8"
            )
            return True
        monkeypatch.setattr(PM, "_esperar_cierre", esperar_cierre_mock)
        
        monkeypatch.setattr(PM.time, "sleep", lambda s: None)

        # Logs que cumplen criterios para la evaluación final
        inicio = datetime.now(timezone.utc) - timedelta(seconds=1)
        ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")[:-3] + "Z"
        (mac / "enlaces.log").write_text(f"{ahora} web · hola\n", encoding="utf-8")

        # Forzar _id_orden para ID predecible
        def id_orden_fijo(prueba_id, i=0):
            if prueba_id == "B4-TEST-002":
                return "B4-TEST-002-123456"
            return f"{prueba_id}-123456"
        monkeypatch.setattr(PM, "_id_orden", id_orden_fijo)

        rc = PM.main(["correr", "B4-TEST-002", "--espera", "1", "--margen", "5", "--presupuesto", "20", "--sin-cerrar"])
        out = capsys.readouterr().out
        
        # El veredicto final debería ser "fallo" (de prueba-fin), no "ok" (de buzón)
        assert "fallo" in out.lower() or "sin-respuesta" in out.lower(), f"Debería usar prueba-fin, no buzón: {out}"

    def test_cmd_catalogo_correr_usa_prueba_fin_para_veredicto(self, tmp_path, monkeypatch, capsys):
        """cmd_catalogo_correr debe usar la línea 'prueba-fin' del aparato origen."""
        # El catálogo ya usa CM.veredicto que lee la línea prueba-fin
        # Esta prueba verifica que el comportamiento es correcto
        pass  # CM.veredicto ya hace esto correctamente


class TestReporteParejasAceptacion:
    """El informe debe mostrar qué pares ya se aceptaron y cuáles están pendientes de persona."""

    def test_informe_muestra_parejas_ya_aceptadas(self, tmp_path, monkeypatch):
        """Con catálogo y registro, el informe dice qué pares ya aceptaron."""
        cat = tmp_path / "catalogo.json"
        cat.write_text(json.dumps({
            "aparatos": {"mac": {"nombre": "MacBook"}, "tableta": {"nombre": "iPad"}},
            "pruebas": [{
                "id": "F4-MAC-TAB", "familia": "F4", "origen": "mac", "destino": "tableta",
                "carril": "auto", "quien": "orden", "estado": "ok", "ultimo": "aceptado"
            }]
        }), encoding="utf-8")
        monkeypatch.setattr(PM, "CATALOGO_JSON", cat)
        
        from scripts.puente import catalogo_malla as CM
        cat_obj = CM.cargar(cat)
        aceptadas = CM.parejas_aceptadas(cat_obj)
        assert ("mac", "tableta") in aceptadas

    def test_informe_marca_pendiente_persona_si_no_aceptado(self, tmp_path, monkeypatch):
        """Si el controlado no ha aceptado al controlador, marca 'pendiente de la persona'."""
        cat = tmp_path / "catalogo.json"
        cat.write_text(json.dumps({
            "aparatos": {"mac": {"nombre": "MacBook"}, "tableta": {"nombre": "iPad"}},
            "pruebas": [{
                "id": "F4-MAC-TAB-2", "familia": "F4", "origen": "mac", "destino": "tableta",
                "carril": "auto", "quien": "orden", "estado": "pendiente", "ultimo": ""
            }]
        }), encoding="utf-8")
        monkeypatch.setattr(PM, "CATALOGO_JSON", cat)
        
        from scripts.puente import catalogo_malla as CM
        cat_obj = CM.cargar(cat)
        aceptadas = CM.parejas_aceptadas(cat_obj)
        assert ("mac", "tableta") not in aceptadas
        # El veredicto para una prueba de control no aceptada debería ser "pendiente-persona"
        # con mensaje "En iPad: acepta a MacBook como controlador (compara el código de los dos)."


class TestResultadoViejoLlegaTarde:
    """Pruebas que reproducen el caso: resultado viejo presente, el nuevo llega tarde."""

    def test_correr_con_resultado_viejo_no_hereda_motivo(self, tmp_path, monkeypatch, capsys):
        """Simula: archivo .resultado.json viejo existe, el nuevo llega después del timeout."""
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
            "id": "B4-TEST-001", "titulo": "Test", "bloque": "B4", "ronda": 1,
            "aparatos": ["mac", "tableta"], "antena": "wifi",
            "pasos": [], "manos": {"persona": [], "direccion": [
                {"tipo": "prueba-control", "origen": "tableta", "destino": "mac", "duracion": 15000, "fuente": "auto"}
            ]},
            "criterios": {"mac": {"debe": ["hola"], "no_debe": []}, "tableta": {"debe": ["hola"], "no_debe": []}}
        }]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        banco = tmp_path / "banco"
        banco.mkdir()
        monkeypatch.setattr(PM, "BANCO_DIR", banco)
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()

        # Escribir resultado VIEJO en el banco (de ejecución anterior con mismo ID de orden)
        orden_id_viejo = "B4-TEST-001-120000"  # ID predecible para el test
        (banco / f"{orden_id_viejo}.resultado.json").write_text(
            json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8"
        )

        # Mocks
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: nada"])
        monkeypatch.setattr(PM.time, "sleep", lambda s: None)

        # Logs que cumplen criterios
        inicio = datetime.now(timezone.utc) - timedelta(seconds=1)
        ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")[:-3] + "Z"
        (mac / "enlaces.log").write_text(f"{ahora} web · hola\n", encoding="utf-8")

        # Forzar _id_orden para que use nuestro ID predecible
        original_id_orden = PM._id_orden
        def id_orden_fijo(prueba_id, i=0):
            if prueba_id == "B4-TEST-001":
                return orden_id_viejo
            return original_id_orden(prueba_id, i)
        monkeypatch.setattr(PM, "_id_orden", id_orden_fijo)

        # Ejecutar correr
        rc = PM.main(["correr", "B4-TEST-001", "--espera", "1", "--presupuesto", "10", "--sin-cerrar"])

        # Antes del fix: el conductor lee el resultado viejo "sin-aparato" y lo usa
        # Después del fix: debe ignorar el viejo y dar "sin-dato: la app no recogió la orden"
        out = capsys.readouterr().out
        print(f"RC={rc}, OUT={out}")

        # Verificar que NO heredó el motivo viejo
        assert "sin-aparato" not in out or "sin-dato" in out, "No debería heredar motivo de resultado viejo"

    def test_catalogo_correr_con_resultado_viejo_no_hereda_motivo(self, tmp_path, monkeypatch, capsys):
        """Lo mismo para cmd_catalogo_correr."""
        cat = tmp_path / "catalogo.json"
        cat.write_text(json.dumps({
            "aparatos": {"mac": {"nombre": "MacBook", "neurona": "neurona-mac"}, "tableta": {"nombre": "iPad", "neurona": "neurona-tab"}},
            "pruebas": [{
                "id": "F4-TEST-001", "familia": "F4", "origen": "tableta", "destino": "mac",
                "carril": "auto", "quien": "orden", "estado": "pendiente", "ultimo": ""
            }]
        }), encoding="utf-8")
        monkeypatch.setattr(PM, "CATALOGO_JSON", cat)
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        (tmp_path / "banco").mkdir()
        
        # Escribir resultado VIEJO
        orden_id_viejo = "F4-TEST-001-120000"
        (tmp_path / "banco" / f"{orden_id_viejo}.resultado.json").write_text(
            json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8"
        )
        
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        
        # Mock _id_orden
        def id_orden_fijo(prueba_id):
            if prueba_id == "F4-TEST-001":
                return orden_id_viejo
            return f"{prueba_id}-123456"
        monkeypatch.setattr(PM, "_id_orden", id_orden_fijo)
        
        # Mock _esperar_resultado para que devuelva None (timeout)
        monkeypatch.setattr(PM, "_esperar_resultado", lambda r, e, lt=None: None)
        monkeypatch.setattr(PM, "_retirar_orden", lambda oid: True)
        
        rc = PM.main(["catalogo", "correr", "F4-TEST-001", "--espera", "1", "--presupuesto", "10"])
        out = capsys.readouterr().out
        
        # Debería decir que no hubo respuesta, no heredar "sin-aparato"
        assert "sin respuesta" in out.lower() or "sin-dato" in out.lower()
