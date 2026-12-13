#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de medio_colab.py: sin red ni credenciales reales (transporte doble)."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import medio_colab as C  # noqa: E402
import medios_disponibles as M  # noqa: E402

TOKEN = "ya29.TOKEN-SECRETO-DE-PRUEBA-123456"
CRED = {"token": TOKEN, "proyecto": "proy-x"}
SPECS = {"runtimeSpecs": [
    {"runtimeSpec": "cpu-std", "variant": "VARIANT_CPU", "eligible": True},
    {"runtimeSpec": "t4-std", "variant": "VARIANT_GPU", "accelerator": "T4", "eligible": True},
    {"runtimeSpec": "a100", "variant": "VARIANT_GPU", "accelerator": "A100", "eligible": False},
]}


def ok(d):
    return 200, json.dumps({"jsonrpc": "2.0", "id": "1", "result": {"structuredContent": d}})


class Doble:
    def __init__(self, specs=SPECS, plan="SUBSCRIPTION_TIER_FREE", falla_exec=None, falla_delete=False, entornos=None):
        self.llamadas, self.specs, self.plan = [], specs, plan
        self.falla_exec, self.falla_delete, self.entornos = falla_exec, falla_delete, entornos or []
        self.cabeceras = []

    def __call__(self, cuerpo, cab):
        n = cuerpo["params"]["name"]
        a = cuerpo["params"]["arguments"]
        self.llamadas.append((n, a))
        self.cabeceras.append(cab)
        if n == "get_subscription":
            return ok({"tier": self.plan})
        if n == "list_runtime_specs":
            return ok(self.specs)
        if n == "list_runtimes":
            return ok({"runtimes": self.entornos})
        if n == "create_runtime":
            return ok({"name": "runtimes/r1"})
        if n == "create_session":
            return ok({"name": "runtimes/r1/sessions/s1"})
        if n == "execute_code":
            if self.falla_exec:
                raise RuntimeError("fallo con Bearer " + TOKEN)
            return ok({"stdout": "hola\n", "stderr": "", "result": "", "executionError": None})
        if n == "delete_runtime" and self.falla_delete:
            return 500, json.dumps({"error": {"message": "boom " + TOKEN, "status": "INTERNAL"}})
        return ok({})

    def nombres(self):
        return [n for n, _ in self.llamadas]


class EstadoMedio(unittest.TestCase):
    def test_sin_credencial_requiere_al_dueno_con_el_comando(self):
        d = C.estado_medio(leer=lambda: {"credencial": False, "motivo": "no hay sesión"}, ahora=0)
        self.assertEqual(d["estado"], "requiere_alex")
        self.assertEqual(d["siguiente_paso"], C.COMANDO_DUENO)
        self.assertIn("colaboratory", d["siguiente_paso"])
        self.assertIn(d["estado"], M.ESTADOS)

    def test_gratis_con_gpu_elegible(self):
        d = C.estado_medio(leer=lambda: {"credencial": True, "suscripcion": "free", "specs": SPECS["runtimeSpecs"], "entornos": []}, ahora=0)
        self.assertEqual(d["estado"], "usable")
        self.assertIn("plan free", d["capacidad"])
        self.assertIn("T4", d["detalle"])
        self.assertIn("0 entornos", d["detalle"])

    def test_gratis_sin_gpu_elegible_lo_dice(self):
        specs = [s for s in SPECS["runtimeSpecs"] if not s["runtimeSpec"] == "t4-std"]
        d = C.estado_medio(leer=lambda: {"credencial": True, "suscripcion": "free", "specs": specs, "entornos": []}, ahora=0)
        self.assertIn("sin GPU elegible", d["detalle"])

    def test_horas_de_los_entornos_abiertos(self):
        ents = [{"name": "runtimes/a", "createTime": "1970-01-01T00:00:00Z"}]
        d = C.estado_medio(leer=lambda: {"credencial": True, "suscripcion": "pro", "specs": [], "entornos": ents}, ahora=7200)
        self.assertIn("1 entorno(s)", d["detalle"])
        self.assertIn("2.0 h", d["detalle"])

    def test_error_de_auth_vuelve_a_pedir_sesion_y_otro_error_no(self):
        d = C.estado_medio(leer=lambda: {"credencial": True, "error": "x", "error_auth": True}, ahora=0)
        self.assertEqual(d["estado"], "requiere_alex")
        d = C.estado_medio(leer=lambda: {"credencial": True, "error": "x"}, ahora=0)
        self.assertEqual(d["estado"], "no_disponible")

    def test_leer_real_con_transporte_doble_y_sin_credencial(self):
        r = C.leer_real(env={}, leer_archivo=lambda ruta: None)
        self.assertFalse(r["credencial"])
        doble = Doble()
        r = C.leer_real(env={C.NOMBRE_VARIABLE: TOKEN, C.VAR_PROYECTO: "p"}, pedir=doble, leer_archivo=lambda ruta: None)
        self.assertEqual(r["suscripcion"], "free")
        self.assertEqual(len(r["specs"]), 3)

    def test_inventario_usa_el_estado_de_colab(self):
        d = M.medio_colab_estado(leer=lambda: {"credencial": False, "motivo": "x"}, ahora=0)
        self.assertEqual(d["id"], "colab")
        self.assertEqual(d["estado"], "requiere_alex")
        self.assertEqual(d["siguiente_paso"], C.COMANDO_DUENO)


class Credencial(unittest.TestCase):
    def test_adc_se_renueva_y_toma_el_proyecto_del_archivo(self):
        adc = {"type": "authorized_user", "refresh_token": "r", "client_id": "c", "client_secret": "s", "quota_project_id": "qp"}
        c = C.credencial(env={}, leer_archivo=lambda r: adc, refrescar=lambda cuerpo: {"access_token": TOKEN})
        self.assertEqual((c["token"], c["proyecto"], c["motivo"]), (TOKEN, "qp", ""))

    def test_sin_proyecto_lo_dice(self):
        c = C.credencial(env={C.NOMBRE_VARIABLE: TOKEN}, leer_archivo=lambda r: None)
        self.assertIn(C.VAR_PROYECTO, c["motivo"])

    def test_fallo_al_renovar_no_filtra_el_token(self):
        adc = {"type": "authorized_user", "refresh_token": "rr-secreto-123", "client_id": "c", "client_secret": "ss-secreto-123"}

        def mal(_):
            raise RuntimeError("refresh_token=rr-secreto-123")
        c = C.credencial(env={}, leer_archivo=lambda r: adc, refrescar=mal)
        self.assertNotIn("rr-secreto", json.dumps(c))


class Trabajo(unittest.TestCase):
    def test_ciclo_completo_en_orden_y_con_gpu(self):
        d = Doble()
        r = C.trabajo("print('hola')", pedir=d, cred=CRED)
        self.assertTrue(r["ok"], r)
        self.assertTrue(r["gpu"])
        self.assertEqual(r["salida"], "hola\n")
        n = d.nombres()
        for a, b in zip(["get_subscription", "list_runtime_specs", "create_runtime", "create_session", "execute_code", "delete_session", "delete_runtime"],
                        [x for x in n if x not in ("list_runtimes",)]):
            self.assertEqual(a, b)
        crear = [a for nombre, a in d.llamadas if nombre == "create_runtime"][0]
        self.assertEqual(crear["runtime"]["runtimeSpec"], "t4-std")

    def test_cierra_sesion_y_entorno_aunque_execute_code_falle(self):
        d = Doble(falla_exec=True)
        r = C.trabajo("print(1)", pedir=d, cred=CRED)
        self.assertFalse(r["ok"])
        self.assertIn("delete_session", d.nombres())
        self.assertIn("delete_runtime", d.nombres())
        self.assertNotIn(TOKEN, json.dumps(r))

    def test_si_no_puede_cerrar_el_entorno_lo_dice_sin_token(self):
        d = Doble(falla_delete=True)
        r = C.trabajo("print(1)", pedir=d, cred=CRED)
        self.assertIn("NO pude cerrar el entorno", r["motivo"])
        self.assertNotIn(TOKEN, json.dumps(r))

    def test_rechaza_tuneles_sin_tocar_nada(self):
        for codigo in ("!pip install pyngrok\nngrok http 80", "!cloudflared tunnel", "!service sshd start", "!ssh -R 80:localhost:80 x", "!npm i localtunnel"):
            d = Doble()
            r = C.trabajo(codigo, pedir=d, cred=CRED)
            self.assertFalse(r["ok"])
            self.assertIn("túnel", r["motivo"])
            self.assertEqual(d.llamadas, [])

    def test_rechaza_mas_de_12_horas_en_gratis_pero_no_en_pro(self):
        d = Doble()
        r = C.trabajo("1", pedir=d, cred=CRED, tope_s=13 * 3600)
        self.assertFalse(r["ok"])
        self.assertIn("12 horas", r["motivo"])
        self.assertNotIn("create_runtime", d.nombres())
        d2 = Doble(plan="SUBSCRIPTION_TIER_PRO_PLUS")
        self.assertTrue(C.trabajo("1", pedir=d2, cred=CRED, tope_s=13 * 3600)["ok"])

    def test_sin_gpu_elegible_corre_en_cpu_y_lo_dice_o_se_niega_si_la_exige(self):
        specs = {"runtimeSpecs": [SPECS["runtimeSpecs"][0]]}
        r = C.trabajo("1", pedir=Doble(specs=specs), cred=CRED)
        self.assertTrue(r["ok"])
        self.assertFalse(r["gpu"])
        self.assertIn("CPU", r["motivo"])
        d = Doble(specs=specs)
        r = C.trabajo("1", pedir=d, cred=CRED, exigir_gpu=True)
        self.assertFalse(r["ok"])
        self.assertNotIn("create_runtime", d.nombres())

    def test_sin_credencial_da_el_comando(self):
        r = C.trabajo("1", pedir=Doble(), cred={"token": "", "proyecto": "", "motivo": "no hay sesión"})
        self.assertFalse(r["ok"])
        self.assertIn(C.COMANDO_DUENO, r["motivo"])

    def test_el_token_solo_viaja_en_la_cabecera(self):
        d = Doble()
        C.trabajo("1", pedir=d, cred=CRED)
        self.assertEqual(d.cabeceras[0]["Authorization"], "Bearer " + TOKEN)
        self.assertEqual(d.cabeceras[0]["x-goog-user-project"], "proy-x")
        for _, a in d.llamadas:
            self.assertNotIn(TOKEN, json.dumps(a))

    def test_respuesta_sse_y_error_con_token_en_el_mensaje(self):
        def sse(cuerpo, cab):
            return 200, 'event: message\ndata: ' + json.dumps({"result": {"structuredContent": {"a": 1}}}) + "\n"
        self.assertEqual(C.llamar("x", {}, sse, CRED), {"a": 1})

        def malo(cuerpo, cab):
            return 403, json.dumps({"error": {"message": "Bearer " + TOKEN, "status": "PERMISSION_DENIED"}})
        with self.assertRaises(C.ErrorColab) as cm:
            C.llamar("x", {}, malo, CRED)
        self.assertNotIn(TOKEN, str(cm.exception))
        self.assertEqual(cm.exception.codigo, "PERMISSION_DENIED")

        def explota(cuerpo, cab):
            raise OSError("conexión con " + TOKEN)
        with self.assertRaises(C.ErrorColab) as cm:
            C.llamar("x", {}, explota, CRED)
        self.assertNotIn(TOKEN, str(cm.exception))


if __name__ == "__main__":
    unittest.main()
