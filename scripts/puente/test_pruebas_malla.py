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
from datetime import datetime, timedelta, timezone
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
            # El remoto solo devuelve el log si la orden lleva `~` literal (lo expande su shell).
            if "~/.local/share/app.starseed.os" in comando and str(Path.home()) not in comando:
                return ["2026-11-18T10:00:00.000Z hola remoto"]
            return []

        monkeypatch.setattr(PM, "_ejecutar_ssh", ssh_simulado)
        logs = PM._recoger_logs_maggabox(dt(9), dt(11))
        assert logs, "el SSH no encontró el registro remoto (ruta expandida en la Mac)"
        assert any("hola remoto" in ln for v in logs.values() for ln in v)
        assert all(str(Path.home()) not in c for c in vistos)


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
        # Sin registros en la ventana no se puede medir: el global es «sin dato» (rc 2), no un fallo.
        assert PM.main(["correr", "B1-MT-A1", "--espera", "0"]) == 2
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


# ──────────────────────────────────────────────────────────────────────────────
# PRU1129B · una carpeta por ejecución, criterio de enlace vivo, motivos con
# dueño, ventanas sin líneas de otras pruebas y tabla corta del informe
# ──────────────────────────────────────────────────────────────────────────────

class TestEvidenciasPorEjecucion:
    """Cada vuelta escribe en su carpeta; la anterior no se pisa."""

    def test_el_nombre_lleva_la_hora_de_su_ejecucion(self):
        cuando = datetime(2026, 11, 30, 0, 56, 28, tzinfo=UTC)
        assert PM.nombre_evidencia("B4-MB-MX", cuando) == "B4-MB-MX-20261130-005628"

    def test_dos_ejecuciones_en_el_mismo_segundo_no_comparten_carpeta(self):
        cuando = datetime(2026, 11, 30, 0, 56, 28, tzinfo=UTC)
        existentes = {"B4-MB-MX-20261130-005628"}
        assert PM.nombre_evidencia("B4-MB-MX", cuando, existentes) == "B4-MB-MX-20261130-005628-2"

    def test_guardar_no_pisa_las_evidencias_de_la_vuelta_anterior(self, tmp_path, monkeypatch):
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
        primera = PM._guardar_evidencias(
            "B4-MB-MX", datetime(2026, 11, 30, 0, 56, 28, tzinfo=UTC),
            {"mac": {"enlaces.log": ["primera vuelta"]}},
        )
        segunda = PM._guardar_evidencias(
            "B4-MB-MX", datetime(2026, 11, 30, 1, 2, 3, tzinfo=UTC),
            {"mac": {"enlaces.log": ["segunda vuelta"]}},
        )
        assert primera != segunda
        assert (primera / "mac_enlaces.log").read_text(encoding="utf-8") == "primera vuelta\n"
        assert (segunda / "mac_enlaces.log").read_text(encoding="utf-8") == "segunda vuelta\n"

    def test_dir_de_evidencias_apunta_a_la_ultima(self, tmp_path, monkeypatch):
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
        PM._guardar_evidencias("B4-MB-MX", datetime(2026, 11, 30, 0, 56, 28, tzinfo=UTC), {"mac": {"a.log": []}})
        ultima = PM._guardar_evidencias("B4-MB-MX", datetime(2026, 11, 30, 1, 2, 3, tzinfo=UTC), {"mac": {"a.log": []}})
        assert PM._dir_evidencias("B4-MB-MX") == ultima


class TestEnlaceVivo:
    """Los criterios B1 aceptan el enlace ya abierto y estable, no solo el momento de abrirlo."""

    LINEAS_VIVAS = [
        "2026-11-29T03:45:53.202Z web · ligado · b1 · neurona 62d50afc-6354-414c-9835-028f525b9d4a",
        "2026-11-29T03:45:53.202Z web (Maggaboard) 2026-11-29T03:45:51.170Z · nativa · ble-enlace · b1 · neurona 62d50afc-6354-414c-9835-028f525b9d4a · escrituras/s=0.2 bytes/escritura=5",
        "2026-11-29T03:46:20.000Z web · control-medio cambio uso=ordenes de=9a543488 a=directo:red-local causa=mejor-latencia",
        "2026-11-29T03:45:53.202Z web (Maggaboard) 2026-11-29T03:45:51.168Z · web · hola · b3 · neurona 9a543488-7ba5-4a78-aba4-932b0c2aab5f · saludo firmado",
    ]

    def test_la_bateria_b1_acepta_cada_prueba_de_enlace_vivo(self):
        bateria = PM.cargar_bateria()
        prueba = next(p for p in bateria["pruebas"] if p["id"] == "B1-MBTB-BLE")
        for linea in self.LINEAS_VIVAS:
            res = PM.evaluar_patrones([linea], prueba["criterios"]["mac"])
            assert res["ok"] is True, f"no aceptó: {linea}"

    def test_la_linea_de_apertura_sigue_valiendo(self):
        bateria = PM.cargar_bateria()
        prueba = next(p for p in bateria["pruebas"] if p["id"] == "B1-MBMX-WIFI")
        linea = "2026-11-29T03:45:53.202Z web · abierto · b1 · neurona 62d50afc-6354-414c-9835-028f525b9d4a"
        assert PM.evaluar_patrones([linea], prueba["criterios"]["mac"])["ok"] is True


class TestMotivosConDueno:
    """Un motivo del conductor dice qué aparato lo provocó y qué hay que hacer."""

    def test_traduce_los_cuatro_motivos(self):
        assert "enciende «Control entre mis neuronas» en MaggaBook" == PM.traducir_motivo("espera-permiso", "MaggaBook")
        assert "MaggaBook no tiene vinculada a Maggabox" == PM.traducir_motivo("sin-aparato", "MaggaBook", "Maggabox")
        assert "Maggabox no tiene la sesión iniciada" == PM.traducir_motivo("sin-cuenta", "Maggabox")
        assert "Maggabox tiene el control en pausa" == PM.traducir_motivo("pausa-local", "Maggabox")
        assert PM.traducir_motivo("otro-motivo", "MaggaBook") is None

    def test_agrupa_por_el_aparato_que_lo_dijo(self):
        lineas = {
            "mac": [
                "2026-11-29T03:46:20.929Z web 2026-11-29T03:46:20.865Z prueba-control fin id=B4-MB-MX-005628 destino=9a543488 dur=15 resultado=espera-permiso",
            ],
            "maggabox": [
                '{"t":"2026-11-29T03:46:21.000Z","ev":"sesion-rechazada","detalle":"motivo=pausa-local de=62d50afc"}',
            ],
        }
        nombres = {"mac": "MaggaBook", "maggabox": "Maggabox"}
        ayuda = PM.ayuda_por_aparato(lineas, nombres, origen="mac", destino="maggabox")
        assert any("enciende" in a and "MaggaBook" in a for a in ayuda["mac"])
        assert any("control en pausa" in a and "Maggabox" in a for a in ayuda["maggabox"])

    def test_el_resumen_impreso_agrupa_por_aparato(self):
        ayuda = {"mac": ["enciende «Control entre mis neuronas» en MaggaBook"]}
        texto = PM.formatear_ayuda(ayuda, {"mac": "MaggaBook"})
        assert "MaggaBook (mac)" in texto and "enciende" in texto

    def test_traduce_tambien_el_motivo_que_devuelve_la_app(self):
        ordenes = [
            {"motivo": "espera-permiso", "origen": "mac", "destino": "maggabox"},
            {"motivo": "pausa-local", "origen": "mac", "destino": "maggabox"},
            {"motivo": "fallo:sin-cuenta", "origen": "mac", "destino": "maggabox"},
            {"motivo": "ok", "origen": "mac", "destino": "maggabox"},
        ]
        ayuda = PM.ayuda_de_ordenes(ordenes, {"mac": "MaggaBook", "maggabox": "Maggabox"})
        assert any("enciende" in a and "MaggaBook" in a for a in ayuda["mac"])
        assert any("sesión iniciada" in a and "MaggaBook" in a for a in ayuda["mac"])
        assert any("control en pausa" in a and "Maggabox" in a for a in ayuda["maggabox"])
        assert "maggabox" not in ayuda or all("ok" not in a for a in ayuda["maggabox"])


class TestVentanaFiltrada:
    """La evaluación ignora las líneas `prueba-control fin` de otras pruebas."""

    PROPIAS = "2026-11-29T03:46:20.929Z web prueba-control fin id=B4-MB-MX-005628 destino=9a543488 dur=15 resultado=ok"
    AJENAS = "2026-11-29T03:46:21.000Z web prueba-control fin id=B4-TB-MX-010101 destino=9a543488 dur=15 resultado=espera-permiso"
    SUELTA = "2026-11-29T03:46:22.000Z web · ligado · b1"

    def test_encuentra_la_orden_de_esta_prueba_y_no_la_de_otra(self):
        assert PM.orden_de_evidencia({"mac": [self.PROPIAS, self.AJENAS]}, "B4-MB-MX") == "B4-MB-MX-005628"

    def test_filtra_las_lineas_de_otras_ordenes(self):
        assert PM.filtrar_por_orden([self.PROPIAS, self.AJENAS, self.SUELTA], {"B4-MB-MX-005628"}) == [self.PROPIAS, self.SUELTA]

    def test_sin_orden_propia_descarta_las_de_otros(self):
        assert PM.filtrar_por_orden([self.AJENAS], set(), exigir=True) == []

    def test_evaluar_directorio_no_se_contamina_de_otra_prueba(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
        d = pruebas / "evidencias" / "B4-MB-MX-20261129-034620"
        d.mkdir(parents=True)
        (d / "mac_enlaces.log").write_text(self.PROPIAS + "\n" + self.AJENAS + "\n", encoding="utf-8")
        (d / "resumen.json").write_text(json.dumps({"aparatos": {"mac": {"lineas": 2, "fuente": "local"}}}), encoding="utf-8")
        prueba = {
            "id": "B4-MB-MX", "aparatos": ["mac", "maggabox"],
            "manos": {"direccion": [{"tipo": "prueba-control", "origen": "mac", "destino": "maggabox"}]},
            "criterios": {"mac": {"debe": [r"prueba-control fin id=\S+ .*resultado=ok"], "no_debe": [r"resultado=espera-permiso"]}},
        }
        ev = PM.evaluar_directorio(prueba, d)
        assert ev["aparatos"]["mac"]["estado"] == "ok"


class TestTablaCorta:
    """`informe` saca una tabla aparato × aparato × medio con el estado y qué falta."""

    def test_tabla_con_estado_y_lo_que_falta(self):
        filas = [{
            "id": "B1-MBTB-BLE", "par": "mac↔tableta", "antena": "ble", "resultado": "parcial",
            "aparatos": ["mac", "tableta"], "nota": "tableta: sin dato (Maggaboard no enlazada)",
        }]
        md = PM.formatear_tabla_aparatos(filas)
        assert "| mac | tableta | ble |" in md
        assert "⚠️ parcial" in md
        assert "Maggaboard no enlazada" in md
