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
            if comando.startswith("ls -1"):
                # El remoto solo tiene el log si la orden lleva `~` literal (lo expande su shell).
                if "~/.local/share/app.starseed.os" in comando and str(Path.home()) not in comando:
                    return ["~/.local/share/app.starseed.os/enlaces.log"]
                return []
            if comando.startswith("cat "):
                return ["2026-11-18T10:00:00.000Z hola remoto"]
            return []

        monkeypatch.setattr(PM, "_ejecutar_ssh", ssh_simulado)
        logs = PM._recoger_logs_maggabox(dt(9), dt(11))
        assert logs, "el SSH no encontró el registro remoto (ruta expandida en la Mac)"
        assert any("hola remoto" in ln for v in logs.values() for ln in v)
        assert all(str(Path.home()) not in c for c in vistos if c.startswith("ls -1"))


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
        assert resumen["aparatos"]["tableta"]["fuente"] == "enlaces"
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
    """PRU1129B: cada ejecución crea su propio directorio de evidencias con su hora."""

    def test_guardar_evidencias_usa_hora_actual_no_inicio_prueba(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": []}), encoding="utf-8")

        inicio_prueba = datetime(2026, 11, 18, 10, 0, 0, tzinfo=UTC)
        ahora = datetime(2026, 11, 18, 10, 5, 30, tzinfo=UTC)

        monkeypatch.setattr(PM, "_ahora_utc", lambda: ahora)

        logs = {"mac": {"enlaces.log": ["2026-11-18T10:00:00.000Z hola"]}}
        dir_ev = PM._guardar_evidencias("B1-MT-A1", inicio_prueba, logs)

        assert dir_ev.name.startswith("B1-MT-A1-20261118-1005")
        assert (dir_ev / "mac_enlaces.log").exists()

    def test_dos_ejecuciones_crean_dos_directorios_distintos(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": []}), encoding="utf-8")

        inicio_prueba = datetime(2026, 11, 18, 10, 0, 0, tzinfo=UTC)
        ahora1 = datetime(2026, 11, 18, 10, 5, 30, tzinfo=UTC)
        logs1 = {"mac": {"enlaces.log": ["2026-11-18T10:00:00.000Z hola"]}}

        with monkeypatch.context() as m:
            m.setattr(PM, "_ahora_utc", lambda: ahora1)
            dir1 = PM._guardar_evidencias("B1-MT-A1", inicio_prueba, logs1)

        ahora2 = datetime(2026, 11, 18, 10, 6, 0, tzinfo=UTC)
        logs2 = {"mac": {"enlaces.log": ["2026-11-18T10:00:00.000Z hola", "2026-11-18T10:06:00.000Z mundo"]}}

        with monkeypatch.context() as m:
            m.setattr(PM, "_ahora_utc", lambda: ahora2)
            dir2 = PM._guardar_evidencias("B1-MT-A1", inicio_prueba, logs2)

        assert dir1 != dir2
        assert dir1.name == "B1-MT-A1-20261118-100530"
        assert dir2.name == "B1-MT-A1-20261118-100600"
        assert (dir1 / "mac_enlaces.log").read_text() == "2026-11-18T10:00:00.000Z hola\n"
        assert (dir2 / "mac_enlaces.log").read_text() == "2026-11-18T10:00:00.000Z hola\n2026-11-18T10:06:00.000Z mundo\n"

    def test_dir_evidencias_encuentra_el_mas_reciente(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": []}), encoding="utf-8")

        inicio = datetime(2026, 11, 18, 10, 0, 0, tzinfo=UTC)
        for hora in ["100530", "100600", "100545"]:
            dir_ev = pruebas / "evidencias" / f"B1-MT-A1-20261118-{hora}"
            dir_ev.mkdir(parents=True)
            (dir_ev / "mac_enlaces.log").write_text(f"log {hora}\n", encoding="utf-8")
            (dir_ev / "resumen.json").write_text(json.dumps({"id": "B1-MT-A1", "hora": hora}), encoding="utf-8")

        dir_encontrado = PM._dir_evidencias("B1-MT-A1")
        assert dir_encontrado is not None
        assert dir_encontrado.name == "B1-MT-A1-20261118-100600"


class TestCriterioEstable:
    """PRU1129B: criterios B1 aceptan evidencia de enlace vivo, no solo apertura."""

    ENLACES_ESTABLES = [
        "2026-11-18T10:00:00.000Z ble l2cap-kbps enlace=b1 neurona=aaa · kbps=100",
        "2026-11-18T10:00:01.000Z ble-enlace escrituras/s=12 kbps=50",
        "2026-11-18T10:00:02.000Z control-medio cambio a=directo:red-local enlace=b1",
        "2026-11-18T10:00:03.000Z hola destino=bbb tipo=ping",
        "2026-11-18T10:00:04.000Z llamada inicio origen=aaa destino=bbb",
    ]

    def test_ble_escrituras_cumple_criterio_enlace_vivo(self):
        criterios = {"debe": [r"ble-enlace.*escrituras/s=\d+"], "no_debe": []}
        res = PM.evaluar_patrones(self.ENLACES_ESTABLES, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 1

    def test_control_medio_cambio_cumple_criterio_enlace_vivo(self):
        criterios = {"debe": [r"control-medio.*cambio.*a=directo:red-local"], "no_debe": []}
        res = PM.evaluar_patrones(self.ENLACES_ESTABLES, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 1

    def test_hola_llamada_cumple_criterio_intercambio(self):
        criterios = {"debe": [r"hola destino=\w+"], "no_debe": []}
        res = PM.evaluar_patrones(self.ENLACES_ESTABLES, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 1

    def test_llamada_inicio_cumple_criterio_intercambio(self):
        criterios = {"debe": [r"llamada.*inicio.*origen=\w+.*destino=\w+"], "no_debe": []}
        res = PM.evaluar_patrones(self.ENLACES_ESTABLES, criterios)
        assert res["ok"] is True
        assert res["debe_cumplidos"] == 1

    def test_sin_abierto_ligado_pero_con_ble_escrituras_da_ok(self):
        criterios = {
            "debe": [
                r"ble-enlace.*escrituras/s=\d+",
            ],
            "no_debe": [],
        }
        res = PM.evaluar_patrones(self.ENLACES_ESTABLES, criterios)
        assert res["ok"] is True
