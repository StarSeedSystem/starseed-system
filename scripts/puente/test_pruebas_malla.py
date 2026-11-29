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
from types import SimpleNamespace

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


class TestSshMaggabox:
    """SSH de Maggabox: las opciones documentadas y la ruta remota con $HOME."""

    def test_no_fuerza_address_family_inet(self, monkeypatch):
        visto = {}

        def falso_run(cmd, **kwargs):
            visto["cmd"] = cmd
            return SimpleNamespace(returncode=0, stdout="linea-1\nlinea-2\n", stderr="")

        monkeypatch.setattr(PM.subprocess, "run", falso_run)
        assert PM._ejecutar_ssh("ls") == ["linea-1", "linea-2"]
        assert not any("AddressFamily=inet" in parte for parte in visto["cmd"])
        assert "IdentitiesOnly=yes" in visto["cmd"]
        assert "BatchMode=yes" in visto["cmd"]

    def test_lee_logs_remotos_con_home_del_servidor(self, monkeypatch):
        comandos = []

        def falso_ssh(comando):
            comandos.append(comando)
            if comando.startswith("ls -1"):
                return [f"{PM.MAGGABOX_LOGS}/control-neuronas.log"]
            return ["2026-11-18T10:00:01.000Z sesion-abierta"]

        monkeypatch.setattr(PM, "_ejecutar_ssh", falso_ssh)
        logs = PM._recoger_logs_maggabox(dt(10), dt(11))
        assert "control-neuronas.log" in logs
        assert any("$HOME/.local/share/app.starseed.os" in c for c in comandos)
        assert not any("/home/runner" in c for c in comandos)


class TestEspejo:
    """El espejo del enlaces.log: formato real `web (Nombre)` repartido por aparato."""

    ENLACES = [
        "2026-11-18T10:00:00.500Z web (Maggaboard) 2026-11-18T10:00:00.400Z · llamada · b1 · senal-recibida app",
        "2026-11-18T10:00:01.500Z web (Maggaphone) 2026-11-18T10:00:01.400Z · mensaje-malla · b1 · entregado",
        "2026-11-18T10:00:02.500Z web 2026-11-18T10:00:02.400Z · control-sesion · inicio de=00112233 nivel=controlar",
        "2026-11-18T10:00:03.500Z web (Maggabox) 2026-11-18T10:00:03.400Z · relevo · b1 · entregado destino=aaa",
        "2026-11-18T10:00:04.500Z web (Maggaboard) 2026-11-18T10:00:04.400Z · archivo · b1 · verificado",
    ]

    def test_reparte_por_nombre_y_deja_la_mac_sin_nombre(self, tmp_path, monkeypatch):
        (tmp_path / "enlaces.log").write_text("\n".join(self.ENLACES) + "\n", encoding="utf-8")
        monkeypatch.setattr(PM, "MAC_LOGS", tmp_path)
        partes = PM._espejo_de_enlaces(dt(10), dt(11))
        assert len(partes["tableta"]) == 2
        assert len(partes["telefono"]) == 1
        assert len(partes["maggabox"]) == 1
        assert len(partes["mac"]) == 1
        assert "Maggaphone" in partes["telefono"][0]

    def test_ventana_descarta_lo_de_fuera(self, tmp_path, monkeypatch):
        (tmp_path / "enlaces.log").write_text("\n".join(self.ENLACES) + "\n", encoding="utf-8")
        monkeypatch.setattr(PM, "MAC_LOGS", tmp_path)
        partes = PM._espejo_de_enlaces(dt(10, 0, 4), dt(10, 0, 5))
        assert "tableta" in partes
        assert len(partes["tableta"]) == 1
        assert "maggabox" not in partes
        assert "telefono" not in partes


class TestSinDato:
    """Un aparato sin líneas es «sin dato», nunca «fallo»; el fallo exige datos."""

    def _bateria(self, tmp_path, monkeypatch):
        bateria = {
            "pruebas": [
                {
                    "id": "B1-MT-A1",
                    "bloque": "B1",
                    "ronda": 1,
                    "aparatos": ["mac", "tableta"],
                    "antena": "ble",
                    "criterios": {
                        "mac": {"debe": [r"ok"], "no_debe": []},
                        "tableta": {"debe": [r"ok"], "no_debe": [r"malo"]},
                    },
                }
            ]
        }
        ruta = tmp_path / "bateria.json"
        ruta.write_text(json.dumps(bateria), encoding="utf-8")
        monkeypatch.setattr(PM, "BATERIA_JSON", ruta)
        monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
        dir_ev = tmp_path / "evidencias" / "B1-MT-A1-20261118-100000"
        dir_ev.mkdir(parents=True)
        return dir_ev

    def _resumen(self, dir_ev, mac, tableta):
        datos = {
            "id": "B1-MT-A1",
            "aparatos": {
                "mac": {"lineas": 1, "fuente": mac},
                "tableta": {"lineas": 0 if tableta == "sin-acceso" else 1, "fuente": tableta},
            },
            "sin_dato": [] if tableta != "sin-acceso" else ["tableta"],
        }
        (dir_ev / "resumen.json").write_text(json.dumps(datos), encoding="utf-8")

    def test_aparato_sin_lineas_da_parcial_y_no_fallo(self, tmp_path, monkeypatch):
        dir_ev = self._bateria(tmp_path, monkeypatch)
        self._resumen(dir_ev, "local", "sin-acceso")
        (dir_ev / "mac_enlaces.log").write_text("ok\n", encoding="utf-8")
        estado, resultados, _, _ = PM._evaluar_prueba("B1-MT-A1")
        assert estado == "parcial"
        assert resultados["mac"]["estado"] == "ok"
        assert resultados["tableta"]["estado"] == "sin-dato"
        assert "sin-acceso" in resultados["tableta"]["motivo"]

    def test_si_todos_faltan_el_global_es_sin_dato(self, tmp_path, monkeypatch):
        dir_ev = self._bateria(tmp_path, monkeypatch)
        self._resumen(dir_ev, "sin-acceso", "sin-acceso")
        estado, resultados, _, _ = PM._evaluar_prueba("B1-MT-A1")
        assert estado == "sin-dato"
        assert all(r["estado"] == "sin-dato" for r in resultados.values())

    def test_un_no_debe_con_datos_si_es_fallo(self, tmp_path, monkeypatch):
        dir_ev = self._bateria(tmp_path, monkeypatch)
        self._resumen(dir_ev, "local", "espejo")
        (dir_ev / "mac_enlaces.log").write_text("ok\n", encoding="utf-8")
        (dir_ev / "tableta_espejo.log").write_text("malo\n", encoding="utf-8")
        estado, resultados, _, _ = PM._evaluar_prueba("B1-MT-A1")
        assert estado == "fallo"
        assert resultados["tableta"]["estado"] == "fallo"


class TestBateria1128:
    """La batería 1128 cubre los seis pares en las dos direcciones y separa pasos."""

    def _bateria(self):
        return PM.cargar_bateria()

    def test_tiene_trece_pruebas_y_ids_unicos(self):
        pruebas = self._bateria()["pruebas"]
        assert len(pruebas) == 13
        ids = [p["id"] for p in pruebas]
        assert len(ids) == len(set(ids))

    def test_las_cuatro_neuronas_aparecen(self):
        aparatos = {a for p in self._bateria()["pruebas"] for a in p["aparatos"]}
        assert aparatos == set(PM.APARATOS)

    def test_los_seis_pares_van_en_las_dos_direcciones(self):
        pares = set()
        for p in self._bateria()["pruebas"]:
            if p["id"].startswith("B5"):
                continue
            assert len(p["aparatos"]) == 2
            pares.add(frozenset(p["aparatos"]))
        assert len(pares) == 6
        dirigidos = {tuple(p["aparatos"]) for p in self._bateria()["pruebas"] if not p["id"].startswith("B5")}
        assert len(dirigidos) == 12

    def test_cada_prueba_separa_persona_y_direccion(self):
        for p in self._bateria()["pruebas"]:
            assert p["pasos_persona"], p["id"]
            assert p["pasos_direccion"], p["id"]
            assert set(p["aparatos"]) <= set(PM.APARATOS)

    def test_criterios_compilan_y_son_de_sus_aparatos(self):
        for p in self._bateria()["pruebas"]:
            for aparato, crit in p["criterios"].items():
                assert aparato in p["aparatos"], p["id"]
                for patron in crit.get("debe", []) + crit.get("no_debe", []):
                    PM.re.compile(patron)


class TestInformePares:
    """El informe agrupa por antena y pinta el par en el orden de la prueba."""

    def test_agrupa_por_antena_y_muestra_el_par(self):
        filas = [
            {"id": "B1-MT-A1", "titulo": "uno", "resultado": "ok", "aparatos": ["mac", "tableta"], "antena": "ble"},
            {"id": "B2-MP-A1", "titulo": "dos", "resultado": "parcial", "aparatos": ["mac", "telefono"], "antena": "malla"},
        ]
        texto = PM.formatear_informe_pares(filas)
        assert "### Antena ble" in texto
        assert "### Antena malla" in texto
        assert "mac↔tableta" in texto
        assert "mac↔telefono" in texto
        assert "✅ ok" in texto


class TestEmpezarYCorrer:
    """`empezar` publica solo lo de persona; `correr` encadena y mapea sin-dato a parcial."""

    def test_empezar_no_pide_manos_para_lo_que_lanza_la_direccion(self, tmp_path, monkeypatch):
        prueba = {
            "id": "B1-MT-A1",
            "titulo": "uno",
            "aparatos": ["mac", "tableta"],
            "antena": "ble",
            "pasos": ["Enciende la tableta.", "La dirección lanza una prueba-control."],
            "pasos_persona": ["Enciende la tableta."],
            "pasos_direccion": [{"tipo": "prueba-control"}],
        }
        monkeypatch.setattr(PM, "cargar_bateria", lambda: {"pruebas": [prueba]})
        monkeypatch.setattr(PM, "REGISTRO_JSONL", tmp_path / "registro.jsonl")
        publicado = []
        lanzado = []
        monkeypatch.setattr(PM, "_publicar_chat_director", lambda msg, tipo="aviso": publicado.append(msg))
        monkeypatch.setattr(PM, "_lanzar_pasos_direccion", lambda pid, p: lanzado.append(pid) or [])
        assert PM.cmd_empezar(SimpleNamespace(id="B1-MT-A1")) == 0
        assert "Enciende la tableta." in publicado[0]
        assert "La dirección lanza una prueba-control." not in publicado[0]
        assert lanzado == ["B1-MT-A1"]

    def test_correr_encadena_y_cierra_parcial_si_falta_dato(self, monkeypatch):
        pasos = []
        cierre = {}
        monkeypatch.setattr(PM, "cmd_empezar", lambda args: pasos.append("empezar") or 0)
        monkeypatch.setattr(PM, "cmd_recoger", lambda args: pasos.append("recoger") or 0)
        monkeypatch.setattr(PM.time, "sleep", lambda s: pasos.append(f"espera:{s:g}"))
        monkeypatch.setattr(PM, "_evaluar_prueba", lambda pid: ("sin-dato", {"mac": {"estado": "sin-dato"}}, PM.Path("/tmp/ev"), {"id": pid}))
        monkeypatch.setattr(PM, "_imprimir_evaluacion", lambda estado, res: pasos.append(f"eval:{estado}"))
        monkeypatch.setattr(PM, "cmd_cerrar", lambda args: cierre.update(vars(args)) or 0)
        rc = PM.cmd_correr(SimpleNamespace(id="B1-MT-A1", espera=3, nota=""))
        assert rc == 0
        assert pasos == ["empezar", "espera:3", "recoger", "eval:sin-dato"]
        assert cierre["resultado"] == "parcial"
