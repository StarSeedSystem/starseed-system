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
            # El remoto solo tiene el log si la orden lleva `~` literal (lo expande su shell).
            if "~/.local/share/app.starseed.os" in comando and str(Path.home()) not in comando:
                if "enlaces.log" in comando:
                    return ["2026-11-18T10:00:00.000Z hola remoto"]
            return []

        monkeypatch.setattr(PM, "_ejecutar_ssh", ssh_simulado)
        logs = PM._recoger_logs_maggabox(dt(9), dt(11))
        assert logs, "el SSH no encontró el registro remoto (ruta expandida en la Mac)"
        assert any("hola remoto" in ln for v in logs.values() for ln in v)
        assert all(str(Path.home()) not in c for c in vistos)
        assert all("~/.local/share/app.starseed.os" in c for c in vistos)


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
            "pasos": ["[Dirección] Lanza la orden", "[Persona] Acepta a un controlador"],
            "manos": {"direccion": [], "persona": ["Acepta a un controlador"]},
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
        (mac / "enlaces.log").write_text("2026-11-18T10:00:00.000Z web · hola · b1 · neurona aaa\n", encoding="utf-8")
        monkeypatch.setattr(PM, "recortar_ventana", lambda lineas, i, f: lineas)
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


# ──────────────────────────────────────────────────────────────────────────────
# PRU1129B · evidencias por ejecución, enlace vivo, motivos con dueño,
#            ventanas mezcladas y tabla corta aparato × aparato × medio
# ──────────────────────────────────────────────────────────────────────────────

# Recortes de registros REALES (2026-11-29), sin direcciones IP: solo nombres de aparato y neuronas de prueba.
ENLACE_VIVO_BLE = (
    "2026-11-29T03:45:53.202Z web (Maggaboard) 2026-11-29T03:45:51.170Z · nativa · ble-enlace · b1 · "
    "neurona 62d50afc-6354-414c-9835-028f525b9d4a · escrituras/s=0.2 bytes/escritura=5 ms-puente=0.1 phy=2M mtu=515 rol=periferico"
)
CAMBIO_MEDIO = (
    "2026-11-29T03:45:52.000Z · control-medio cambio uso=ordenes de=ninguno a=directo:red-local "
    "causa=inicial ms=8 kbps=5000"
)
INTERCAMBIO_HOLA = (
    "2026-11-29T03:45:53.202Z web (Maggaboard) 2026-11-29T03:45:51.168Z · web · hola · b3 · "
    "neurona 9a543488-7ba5-4a78-aba4-932b0c2aab5f · saludo firmado (primero); prueba de cuenta incluida"
)
CIERRE_ACTUAL = (
    "2026-11-29T04:12:30.000Z web 2026-11-29T04:12:29.900Z · llamada · banco prueba-control fin "
    "id=B4-MB-MX-041200 ok=true motivo=aceptada"
)
CIERRE_AJENO = (
    "2026-11-29T04:12:31.000Z web 2026-11-29T04:12:30.900Z · llamada · banco prueba-control fin "
    "id=B4-MT-TF-041231 ok=true motivo=aceptada"
)


class TestEnlaceVivo:
    """Punto 2: el enlace estable se demuestra con vida, no solo con la línea de apertura."""

    def test_expande_el_patron_de_apertura_y_deja_los_demas(self):
        debe = [r"· (abierto|ligado) ·", r"relevo.*entregado"]
        expandido = PM.expandir_criterio_enlace(debe)
        assert expandido[0] == PM.PATRON_ENLACE_VIVO and expandido[1] == debe[1]
        assert PM.expandir_criterio_enlace([r"otra.cosa"]) == [r"otra.cosa"]

    def test_escrituras_por_segundo_cumple_el_criterio_de_apertura(self):
        crit = {"mac": {"debe": [r"· (abierto|ligado) ·"], "no_debe": []}}
        ev = PM.evaluar_prueba(crit, {"mac": [ENLACE_VIVO_BLE]}, {"mac": "local"})
        assert ev["aparatos"]["mac"]["estado"] == "ok"

    def test_control_medio_directo_cumple_el_criterio_de_apertura(self):
        crit = {"mac": {"debe": [r"· (abierto|ligado) ·"], "no_debe": []}}
        ev = PM.evaluar_prueba(crit, {"mac": [CAMBIO_MEDIO]}, {"mac": "local"})
        assert ev["aparatos"]["mac"]["estado"] == "ok"

    def test_intercambio_hola_con_neurona_cumple_el_criterio_de_apertura(self):
        crit = {"tableta": {"debe": [r"· (abierto|ligado) ·"], "no_debe": []}}
        ev = PM.evaluar_prueba(crit, {"tableta": [INTERCAMBIO_HOLA]}, {"tableta": "espejo-mac"})
        assert ev["aparatos"]["tableta"]["estado"] == "ok"

    def test_lineas_sin_vida_no_cumplen(self):
        crit = {"mac": {"debe": [r"· (abierto|ligado) ·"], "no_debe": []}}
        ev = PM.evaluar_prueba(crit, {"mac": ["2026-11-29T03:45:00.000Z · cerrado · b1"]}, {"mac": "local"})
        assert ev["aparatos"]["mac"]["estado"] == "fallo"


class TestEvidenciasPorEjecucion:
    """Punto 1: cada ejecución en su carpeta, y el puntero apunta a la última."""

    def test_dos_ejecuciones_en_el_mismo_segundo_no_se_pisan(self, tmp_path, monkeypatch):
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
        dt_ = dt(10, 0, 0)
        logs = {"mac": {"enlaces.log": ["2026-11-18T10:00:00.000Z hola"]}}
        primera = PM._guardar_evidencias("B4-MB-MX", dt_, logs)
        segunda = PM._guardar_evidencias("B4-MB-MX", dt_, logs)
        assert primera != segunda and primera.is_dir() and segunda.is_dir()
        assert segunda.name == primera.name + "-2"
        puntero = json.loads((tmp_path / "evidencias" / "B4-MB-MX.ultima.json").read_text(encoding="utf-8"))
        assert puntero["carpeta"] == segunda.name

    def test_recoger_usa_el_ultimo_inicio_y_apunta_a_su_carpeta(self, tmp_path, monkeypatch):
        pruebas = tmp_path / "pruebas"; pruebas.mkdir()
        (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [
            {"id": "B1-MT-A1", "titulo": "Uno", "aparatos": ["mac"]}]}), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
        monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
        monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
        monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
        mac = tmp_path / "maclogs"; mac.mkdir()
        monkeypatch.setattr(PM, "MAC_LOGS", mac)
        (tmp_path / "datos").mkdir()
        monkeypatch.setattr(PM, "recortar_ventana", lambda lineas, i, f: lineas)
        monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
        monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: nada"])
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
        # Dos inicios: manda el último.
        (pruebas / "registro.jsonl").write_text(
            PM.linea_registro_inicio("B1-MT-A1", "2026-11-18T10:00:00Z") + "\n" +
            PM.linea_registro_inicio("B1-MT-A1", "2026-11-18T11:22:33Z", ["B1-MT-A1-112233"]) + "\n",
            encoding="utf-8")
        (mac / "enlaces.log").write_text("2026-11-18T11:22:34.000Z web · hola · b1 · neurona aaa\n", encoding="utf-8")
        assert PM.main(["recoger", "B1-MT-A1"]) == 0
        carpetas = sorted((pruebas / "evidencias").glob("B1-MT-A1-*"), key=lambda d: d.name)
        assert len(carpetas) == 1 and carpetas[0].name.startswith("B1-MT-A1-20261118-112233")
        resumen = json.loads((carpetas[0] / "resumen.json").read_text(encoding="utf-8"))
        assert resumen["ordenes"] == ["B1-MT-A1-112233"]
        assert PM._dir_evidencias("B1-MT-A1") == carpetas[0]


class TestMotivosConDueno:
    """Punto 3: cada motivo dice qué aparato lo dijo y qué hay que hacer."""

    def test_traduce_los_cuatro_motivos_del_actor(self):
        nombres = {"mac": "MaggaBook", "maggabox": "Maggabox", "telefono": "Maggaphone"}
        espera = PM.traducir_motivo("espera-permiso", "maggabox", "mac", nombres)
        sin_ap = PM.traducir_motivo("sin-aparato", "telefono", "mac", nombres)
        sin_cuenta = PM.traducir_motivo("sin-cuenta", "telefono", "mac", nombres)
        pausa = PM.traducir_motivo("pausa-local", "maggabox", "mac", nombres)
        assert "Control entre mis neuronas" in espera and "Maggabox" in espera
        assert "Maggaphone" in sin_ap and "vinculada" in sin_ap and "MaggaBook" in sin_ap
        assert "sesión iniciada" in sin_cuenta and "Maggaphone" in sin_cuenta
        assert "pausa" in pausa and "Maggabox" in pausa

    def test_agrupa_por_el_aparato_destino_y_olvida_las_que_van_bien(self):
        ordenes = [
            {"ok": False, "motivo": "espera-permiso", "origen": "mac", "destino": "maggabox"},
            {"ok": False, "motivo": "pausa-local", "origen": "mac", "destino": "maggabox"},
            {"ok": True, "motivo": "aceptada", "origen": "mac", "destino": "telefono"},
        ]
        grupos = PM.agrupar_motivos(ordenes, {"maggabox": "Maggabox", "telefono": "Maggaphone"})
        assert list(grupos) == ["maggabox"] and len(grupos["maggabox"]) == 2

    def test_formatea_un_bloque_por_aparato(self):
        grupos = {"maggabox": ["enciende «Control entre mis neuronas» en Maggabox"]}
        md = PM.formatear_motivos_agrupados(grupos, {"maggabox": "Maggabox"})
        assert "Qué hacer en cada aparato" in md and "Maggabox" in md and "enciende" in md
        assert PM.formatear_motivos_agrupados({}) == ""


class TestVentanasMezcladas:
    """Punto 4: solo cuentan los cierres de las órdenes de ESTA ejecución."""

    def test_las_ordenes_viven_en_un_sidecar_no_en_la_linea_de_inicio(self, tmp_path, monkeypatch):
        monkeypatch.setattr(PM, "REGISTRO_JSONL", tmp_path / "registro.jsonl")
        PM._anotar_ordenes("B4-MB-MX", "2026-11-29T04:12:00Z", ["B4-MB-MX-041200"])
        assert PM._leer_ordenes("B4-MB-MX", "2026-11-29T04:12:00Z") == ["B4-MB-MX-041200"]
        assert PM._leer_ordenes("B4-MB-MX", "otra-hora") == []
        assert "ordenes" not in PM.linea_registro_inicio("B4-MB-MX", "2026-11-29T04:12:00Z")

    def test_filtrar_por_orden_quita_los_cierres_ajenos(self):
        lineas = [CIERRE_ACTUAL, CIERRE_AJENO, "2026-11-29T04:12:32.000Z web · hola · b1 · neurona aaa"]
        filtradas = PM.filtrar_por_orden(lineas, ["B4-MB-MX-041200"])
        assert CIERRE_ACTUAL in filtradas and CIERRE_AJENO not in filtradas
        assert any("hola" in ln for ln in filtradas)
        assert PM.filtrar_por_orden(lineas, []) == lineas

    def test_evaluar_directorio_no_acepta_el_cierre_de_otra_prueba(self, tmp_path):
        criterios = {"mac": {"debe": [r"prueba-control fin id=\S+ .*ok=true"], "no_debe": []}}
        prueba = {"id": "B4-MB-MX", "aparatos": ["mac"], "criterios": criterios}
        d = tmp_path / "B4-MB-MX-20261129-041230"; d.mkdir()
        (d / "mac_enlaces.log").write_text(CIERRE_AJENO + "\n", encoding="utf-8")
        (d / "resumen.json").write_text(json.dumps({
            "aparatos": {"mac": {"lineas": 1, "fuente": "local"}},
            "ordenes": ["B4-MB-MX-041200"]}), encoding="utf-8")
        ev = PM.evaluar_directorio(prueba, d)
        # Sin líneas propias no se puede medir: «sin dato» (nunca ok), jamás se da por bueno el cierre ajeno.
        assert ev["aparatos"]["mac"]["estado"] == "sin-dato"
        (d / "mac_enlaces.log").write_text(CIERRE_ACTUAL + "\n" + CIERRE_AJENO + "\n", encoding="utf-8")
        ev = PM.evaluar_directorio(prueba, d)
        assert ev["aparatos"]["mac"]["estado"] == "ok"


class TestTablaAparatos:
    """Punto 5: tabla corta aparato ↔ aparato × medio con ok / qué falta."""

    def test_tabla_dice_medio_y_lo_que_falta(self):
        filas = [
            {"id": "B1-MB-MX-WIFI", "resultado": "ok", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox", "antena": "wifi", "nota": None},
            {"id": "B2-MB-MX", "resultado": "parcial", "aparatos": ["mac", "maggabox"], "par": "mac→maggabox", "antena": "malla", "nota": "falta mensaje-malla entregado"},
        ]
        md = PM.formatear_tabla_aparatos(filas)
        assert "Aparato ↔ aparato × medio" in md
        assert "| mac↔maggabox | wifi | ✅ ok |" in md
        assert "mac→maggabox | malla | ⚠️ parcial" in md
        assert "B2-MB-MX" in md and "falta mensaje-malla entregado" in md
