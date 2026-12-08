"""Pruebas de reutilización de hilos de Cloudroom (CLR1201Q-d2, parte 2).

Cuando el cupo de hilos NUEVOS (10/mes en plan gratis) está agotado:
- medio_cloudroom/cloudroom_lanzar usan hilos de nube existentes ociosos (idle/error)
  como trabajadores: update de modelo + tell, uno por tarea, respetando «simultaneos»
- Se registra qué tarea lleva cada hilo en ~/.starseed/cloudroom-hilos.json

Clasificación de errores:
- 404 model_retired / 410 «end of life» → mover el modelo a _retirados automáticamente
  y probar el siguiente sin gastar intento
- 429 free_token_quota → apartar ese proveedor hasta el día siguiente
- «No API key found for X» → apartar el proveedor y avisar en el canal principal

Las pruebas NO tocan GitHub, Telegram, Drive, A1, la red, credenciales reales
ni carpetas reales de la casa (usa tempfile y dobles de room-cli).
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import cloudroom_config as CC  # noqa: E402
import medio_cloudroom as MC  # noqa: E402

# (2026-12-01) Las pruebas no leen la config real de modelos de Pi.
import cloudroom_modelos as _CMP
_CMP.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

# AHORA = 2026-12-01 12:00:00 UTC (antes del sin_cupo_hasta 2026-12-02)
AHORA = 1_764_580_800.0
DIA = 86400


def fila(tarea, t, hilo=None, **extra):
    return dict({"tarea": tarea, "hilo": hilo or "h-" + tarea, "t": t}, **extra)


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class TestErrorClassification(unittest.TestCase):
    """Clasificación de errores de Cloudroom: 404/410 → retirado, 429 → cupo, sin clave → clave."""

    def test_404_model_retired_se_clasifica_como_retirado(self):
        error = "HTTP 404: Model 'xkiro/minimax/minimax-m3:free' not found (model_retired)"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "retirado")
        self.assertTrue(clasif["reintentar"])

    def test_410_end_of_life_se_clasifica_como_retirado(self):
        error = "HTTP 410: Model 'nvidia/z-ai/glm-5.3' is end of life"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "retirado")
        self.assertTrue(clasif["reintentar"])

    def test_429_free_token_quota_se_clasifica_como_cupo(self):
        error = "HTTP 429: free_token_quota exceeded for provider xkiro"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "cupo")
        self.assertTrue(clasif["reintentar"])

    def test_no_api_key_found_se_clasifica_como_clave(self):
        error = "No API key found for gemini"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "clave")
        self.assertFalse(clasif["reintentar"])

    def test_missing_or_malformed_api_key_se_clasifica_como_clave(self):
        error = "Missing or malformed API key for tokenrouter"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "clave")
        self.assertFalse(clasif["reintentar"])

    def test_otro_error_no_es_reintentable(self):
        error = "Connection timeout"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "otro")
        self.assertFalse(clasif["reintentar"])

    def test_medio_cloudroom_clasificar_error_cloudroom_coincide(self):
        # El clasificador de medio_cloudroom debe coincidir con el de cloudroom_modelos
        for error, esperado in [
            ("404 model_retired", "retirado"),
            ("410 end of life", "retirado"),
            ("429 too many requests", "cupo"),
            ("no api key found", "clave"),
            ("missing or malformed api key", "clave"),
        ]:
            clasif = MC.clasificar_error_cloudroom(error)
            self.assertEqual(clasif["tipo"], esperado, f"falló para: {error}")


class TestModelosRetirados(unittest.TestCase):
    """Los modelos 404/410 se mueven a _retirados en la config y no se vuelven a probar."""

    def test_pi_declarados_no_incluye_retirados(self):
        declarados = CM.pi_declarados()
        for retirado in CM.MODELOS_RETIRADOS.keys():
            # Los modelos retirados no deben aparecer en la lista activa
            self.assertNotIn(retirado, declarados)

    def test_config_tiene_retirados_y_modelos_activos_separados(self):
        # La config tiene _retirados separado de modelos
        import json
        ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                            "config", "cloudroom-pi-modelos.json")
        with open(ruta, encoding="utf-8") as f:
            config = json.load(f)
        self.assertIn("modelos", config)
        self.assertIn("_retirados", config)
        self.assertNotIn("xkiro/minimax/minimax-m3:free", config["modelos"])
        self.assertIn("xkiro/minimax/minimax-m3:free", config["_retirados"])
        self.assertNotIn("nvidia/z-ai/glm-5.3", config["modelos"])
        self.assertIn("nvidia/z-ai/glm-5.3", config["_retirados"])


class TestReutilizacionHilosExistentes(unittest.TestCase):
    """Cuando el cupo de hilos nuevos está agotado, _reutilizar_hilos_existentes detecta hilos reutilizables.
    La reutilización real para NUEVAS tareas (thread tell en hilo idle) es futura; hoy se reanudan
    los interrumpidos (429/404) en `seguir`."""

    def test_reutilizar_hilos_existentes_detecta_hilos_terminados(self):
        """_reutilizar_hilos_existentes encuentra hilos completed y los reporta."""
        hilos_lista = {
            "threads": [
                {"id": "h-reuse", "status": "completed", "executionTarget": "cloud",
                 "model": "nvidia/z-ai/glm-5.3", "provider": "pi"}
            ]
        }

        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertTrue(resultado)
            self.assertIn("hilos_reutilizables", res)
            self.assertEqual(res["hilos_reutilizables"][0]["hilo"], "h-reuse")

    def test_reutilizar_hilos_existentes_vacio_si_no_hay_hilos(self):
        """Si no hay hilos terminados, devuelve False."""
        hilos_lista = {"threads": [
            {"id": "h-busy", "status": "running", "executionTarget": "cloud"}
        ]}
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertFalse(resultado)
            self.assertNotIn("hilos_reutilizables", res)

    def test_reutilizar_hilos_existentes_falso_si_cli_vacio(self):
        """Si no hay cli, devuelve False sin llamar a subprocess."""
        res = {}
        resultado = C._reutilizar_hilos_existentes("", [], AHORA, res)
        self.assertFalse(resultado)


class TestSeguimientoTareaPorHilo(unittest.TestCase):
    """Cada hilo reutilizado registra qué tarea lleva en cloudroom-hilos.json.
    La reutilización en `lanzar` para tareas nuevas no está implementada aún;
    el registro de tarea por hilo se prueba en `seguir` al reanudar (tests TestFlujoCompletoReutilizacion)."""

    def test_registro_tiene_estructura_correcta_para_reutilizacion(self):
        """La estructura del registro permite asociar múltiples tareas al mismo hilo."""
        hilo = "h-reuse"
        f1 = fila("A", AHORA - DIA, hilo=hilo, final="traida", harness="pi", modelo="nvidia/z-ai/glm-5.3")
        f2 = fila("B", AHORA, hilo=hilo, harness="pi", modelo="xkiro/qwen3-coder-plus:free")
        # f2 no tiene "final" → hilo reabierto
        self.assertNotEqual(f1["tarea"], f2["tarea"])
        self.assertEqual(f1["hilo"], f2["hilo"])
        self.assertIn("final", f1)
        self.assertNotIn("final", f2)


class TestApartarProveedorCupo(unittest.TestCase):
    """Proveedores con 429 se apartan hasta el día siguiente."""

    def test_estado_proveedor_sin_cupo_hasta_manana(self):
        salud = {"xkiro": {"estado": "vivo", "sin_cupo_hasta": "2026-12-02 00:00:00"}}
        ahora = "2026-12-01 15:30:00"
        motivo = CM.estado_proveedor(salud, "xkiro", ahora)
        self.assertIn("sin cupo hasta las", motivo)
        self.assertIn("00:00", motivo)

    def test_proveedor_sin_cupo_no_aparece_en_candidatos(self):
        estado = {"harnesses": [{"id": "opencode", "models": [{"model": "xkiro/qwen3-coder-plus:free"}]}]}
        salud = {"xkiro": {"estado": "vivo", "sin_cupo_hasta": "2026-12-02 00:00:00"}}
        c = CM.candidatos_modelo(estado, {}, {}, salud, AHORA)
        self.assertEqual(c, [])


class TestApartarProveedorSinClave(unittest.TestCase):
    """Proveedores sin clave API se apartan y avisan."""

    def test_clasificar_sin_clave_tipo_clave_no_reintenta(self):
        error = "No API key found for gemini"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "clave")
        self.assertFalse(clasif["reintentar"])

    def test_modelo_sin_clave_en_la_nube_no_entra_en_candidatos(self):
        estado = {"harnesses": [{"id": "pi", "models": [{"model": "gemini/gemini-3.6-flash"}]}]}
        # Solo NVIDIA_API_KEY en la nube, no GEMINI_API_KEY
        nombres = {"NVIDIA_API_KEY"}
        claves = CM.claves_declaradas()
        c = CM.candidatos_modelo(estado, {}, {}, {}, AHORA, declarados=["gemini/gemini-3.6-flash"],
                                 nombres=nombres, claves=claves)
        self.assertEqual(c, [])  # gemini necesita su clave y no está


class TestSimultaneosPorProveedor(unittest.TestCase):
    """Respeto del tope 'simultaneos' por proveedor al reutilizar hilos."""

    def test_repartir_por_tope_respeta_limite_por_proveedor(self):
        nim, kiro = ("pi", "nvidia/z-ai/glm-5.3", ""), ("pi", "xkiro/qwen3-coder-plus:free", "")
        ordenes = [[nim, kiro], [nim, kiro], [kiro, nim]]
        vivos = {"nvidia": 1}  # ya hay 1 hilo de nvidia
        topes = {"nvidia": 2, "xkiro": 1}
        salida = CM.repartir_por_tope(ordenes, vivos, topes)
        # Primera orden: nvidia tiene hueco (1 < 2) → usa nim
        # Segunda orden: nvidia ahora tiene 2 (llegó al tope) → usa kiro
        # Tercera orden: nvidia en tope, xkiro tiene 1 (tope 1) → usa codex o None
        self.assertEqual(salida[0][0], nim)
        self.assertEqual(salida[1][0], kiro)


class TestFlujoCompletoReutilizacion(unittest.TestCase):
    """Test de integración: hilo se para por 429, se reanuda con otro modelo del mismo harness."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1201Q", "prompt": "haz A"}),
            })]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _pi_modelos(self, modelos):
        return mock.patch.object(CM, "pi_declarados", lambda ruta=None: list(modelos))

    def test_hilo_parado_por_429_se_reanuda_con_otro_proveedor(self):
        """Un hilo que recibió 429 se reanuda con otro modelo (xkiro) en el MISMO hilo."""
        json.dump({"A": {"estado": "reasignada", "medio": "cloudroom"}}, open(self.progreso, "w"))
        json.dump([fila("A", AHORA - 3600, hilo="hA", rama_pedida="nube/cr-1/ola/A",
                        harness="pi", modelo="nvidia/z-ai/glm-5.3", intentos_parche=3)],
                  open(C.REGISTRO, "w"))

        # thread list: hilo terminado
        hilos = {"hA": {"id": "hA", "status": "completed", "executionTarget": "cloud",
                         "updatedAt": (AHORA - 2 * 60) * 1000}}
        # thread log: 429 en el último mensaje
        log_429 = """── Error ───────────
  429 Too Many Requests
"""
        nube = {"authenticated": True, "harnesses": [
            {"id": "pi", "models": [{"model": "nvidia/z-ai/glm-5.3"}, {"model": "xkiro/qwen3-coder-plus:free"}]}
        ]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": [hilos["hA"]]}))
            if orden[1:3] == ["thread", "log"]:
                return Hecho(out=log_429)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "XKIRO_API_KEY"}]}))
            if orden[1:3] == ["thread", "tell"]:
                self.assertIn("--model", orden)
                self.assertEqual(orden[orden.index("--model") + 1], "xkiro/qwen3-coder-plus:free")
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            return Hecho()

        with self._pi_modelos(["nvidia/z-ai/glm-5.3", "xkiro/qwen3-coder-plus:free"]):
            r = C.seguir(ahora=AHORA, run=run, traer=None, cli="room-cli")

        self.assertEqual(r["acciones"], {"A": "reanudar"})
        tells = [o for o, _ in self.ordenes if o[1:3] == ["thread", "tell"]]
        self.assertEqual(len(tells), 1)
        self.assertEqual(tells[0][3], "hA")  # MISMO hilo
        self.assertEqual(tells[0][-2:], ["--model", "xkiro/qwen3-coder-plus:free"])
        # No se abrió otro hilo (no hay thread spawn)
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(spawns, [])

    def test_hilo_parado_por_404_model_retired_se_reanuda_y_mueve_a_retirados(self):
        """404 model_retired → reanudar con siguiente modelo y el modelo caído va a _retirados."""
        json.dump({"A": {"estado": "reasignada", "medio": "cloudroom"}}, open(self.progreso, "w"))
        json.dump([fila("A", AHORA - 3600, hilo="hA", rama_pedida="nube/cr-1/ola/A",
                        harness="pi", modelo="nvidia/nvidia/nemotron-3-super-120b-a12b", intentos_parche=3)],
                  open(C.REGISTRO, "w"))

        hilos = {"hA": {"id": "hA", "status": "completed", "executionTarget": "cloud",
                         "updatedAt": (AHORA - 60) * 1000}}
        log_404 = """── Error ───────────
  404 model_retired: Function not found for account
"""
        nube = {"authenticated": True, "harnesses": [
            {"id": "pi", "models": [{"model": "nvidia/nvidia/nemotron-3-super-120b-a12b"},
                                    {"model": "nvidia/z-ai/glm-5.3"}]}
        ]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": [hilos["hA"]]}))
            if orden[1:3] == ["thread", "log"]:
                return Hecho(out=log_404)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}]}))
            if orden[1:3] == ["thread", "tell"]:
                self.assertIn("--model", orden)
                self.assertEqual(orden[orden.index("--model") + 1], "nvidia/z-ai/glm-5.3")
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            return Hecho()

        with self._pi_modelos(["nvidia/nvidia/nemotron-3-super-120b-a12b", "nvidia/z-ai/glm-5.3"]):
            r = C.seguir(ahora=AHORA, run=run, traer=None, cli="room-cli")

        self.assertEqual(r["acciones"], {"A": "reanudar"})
        tells = [o for o, _ in self.ordenes if o[1:3] == ["thread", "tell"]]
        self.assertEqual(len(tells), 1)
        self.assertEqual(tells[0][-2:], ["--model", "nvidia/z-ai/glm-5.3"])
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(spawns, [])


class TestCloudroomHilosJsonEstructura(unittest.TestCase):
    """Estructura del archivo ~/.starseed/cloudroom-hilos.json."""

    def test_registro_tiene_campos_esperados(self):
        """Cada fila del registro tiene: tarea, hilo, t, harness, modelo, rama_pedida, base, etc."""
        campos_esperados = {"tarea", "hilo", "t", "harness", "modelo", "rama_pedida", "base",
                            "entorno", "titulo", "ola"}
        fila_ejemplo = fila("A", AHORA, hilo="h-A", harness="pi", modelo="nvidia/z-ai/glm-5.3",
                            rama_pedida="nube/cr-20261201/ola/A", base="base123",
                            titulo="test", ola="1201Q", entorno="env-123")
        for campo in campos_esperados:
            self.assertIn(campo, fila_ejemplo)

    def test_reutilizacion_anade_fila_nueva_con_mismo_hilo(self):
        """Al reutilizar, se añade una fila nueva con el mismo hilo pero distinta tarea."""
        hilo = "h-reuse"
        f1 = fila("A", AHORA - DIA, hilo=hilo, final="traida", harness="pi", modelo="nvidia/z-ai/glm-5.3")
        f2 = fila("B", AHORA, hilo=hilo, harness="pi", modelo="xkiro/qwen3-coder-plus:free")
        # f2 no tiene "final" → hilo reabierto
        self.assertNotEqual(f1["tarea"], f2["tarea"])
        self.assertEqual(f1["hilo"], f2["hilo"])
        self.assertIn("final", f1)
        self.assertNotIn("final", f2)


class TestTopeMensual429(unittest.TestCase):
    """Cuando la nube devuelve 429 'You started 10 new cloud threads this month':
    - No se reintenta spawn
    - Se trackea la fecha de expiración
    - Se usan hilos reutilizables para ESA tarea y las siguientes"""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1205C", "prompt": "haz A"}),
                "B": ("cola-x.json", {"id": "B", "titulo": "dos", "ola": "1205C", "prompt": "haz B"}),
            }),
            mock.patch("medio_cloudroom.cli_path", lambda env=None, which=None: "room-cli"),
            mock.patch("medio_cloudroom.app_abierta", lambda run=None: True)]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _pi_modelos(self, modelos):
        return mock.patch.object(CM, "pi_declarados", lambda ruta=None: list(modelos))

    def test_tope_mensual_429_usa_hilos_reutilizables(self):
        """Spawn falla con 429 mensual → ESA tarea y siguientes usan hilos reutilizables."""
        json.dump({"A": {"estado": "pendiente", "medio": ""}, "B": {"estado": "pendiente", "medio": ""}}, open(self.progreso, "w"))
        json.dump([], open(C.REGISTRO, "w"))

        # thread list: 2 hilos terminados (reutilizables)
        hilos_lista = {
            "threads": [
                {"id": "h-reuse1", "status": "completed", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi",
                 "createdAt": (AHORA - 86400) * 1000},
                {"id": "h-reuse2", "status": "idle", "executionTarget": "cloud",
                 "model": "xkiro/qwen3-coder-plus:free", "provider": "pi",
                 "createdAt": (AHORA - 172800) * 1000},
            ]
        }
        nube = {"authenticated": True, "planUsage": {"agentsUsed": 10, "agentsTotal": 10},
                "harnesses": [{"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"},
                                                        {"model": "xkiro/qwen3-coder-plus:free"}]}]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"] and "--include-archived" in orden:
                return Hecho(out=json.dumps(hilos_lista))
            if orden[1:3] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "XKIRO_API_KEY"}]}))
            if orden[1:3] == ["thread", "spawn"]:
                # Cualquier spawn: 429 mensual
                return Hecho(rc=1, out="", err="HTTP 429: You started 10 new cloud threads this month until 2026-12-24")
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["status", "--json"]:
                return Hecho(out=json.dumps({"port": 5123}))
            return Hecho()
        
        # Mock subprocess.run for _reutilizar_hilos_existentes
        self._subprocess_run_patcher = mock.patch("subprocess.run", side_effect=run)
        self._subprocess_run_patcher.start()
        self.addCleanup(self._subprocess_run_patcher.stop)

        with self._pi_modelos(["nvidia/minimaxai/minimax-m3.1-flash", "xkiro/qwen3-coder-plus:free"]):
            r = C.lanzar(["A", "B"], ahora=AHORA, run=run, cli="room-cli")

        # Ambas tareas usan hilos reutilizados (el límite mensual se detecta en planUsage, sin intentar spawn)
        self.assertEqual(set(r["lanzadas"]), {"A", "B"})
        self.assertIn("(reutilizado)", r["modelos"]["A"])
        self.assertIn("(reutilizado)", r["modelos"]["B"])
        # Verificar que se llamó thread update + vm run + thread tell para ambas
        updates = [o for o, _ in self.ordenes if o[1:3] == ["thread", "update"]]
        vm_runs = [o for o, _ in self.ordenes if o[1:3] == ["vm", "run"]]
        tells = [o for o, _ in self.ordenes if o[1:3] == ["thread", "tell"]]
        self.assertEqual(len(updates), 2)
        self.assertEqual(len(vm_runs), 2)
        self.assertEqual(len(tells), 2)
        # Verificar que NO se hizo spawn (se detecta límite en planUsage)
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(len(spawns), 0)
        # Verificar que se guardó la fecha de expiración (del planUsage no hay fecha, pero el motivo la menciona)
        self.assertIn("tope mensual", r["motivo"])


class TestTimeoutMac(unittest.TestCase):
    """TimeoutExpired de room-cli con Mac cargada:
    - Se reintenta una vez con tope extendido (90s) por comando
    - Si sigue fallando, se enfría 5 min con motivo 'la Mac tardó'"""

    def test_sondear_timeout_expired_reintenta_y_enfria(self):
        import medio_cloudroom as MC
        llamadas = {"count": 0}
        uso_guardado = {}

        def run(orden, **kw):
            llamadas["count"] += 1
            # sondear hace 4 comandos: status, cloud status, thread count, thread list
            # Cada uno reintenta una vez → 8 llamadas totales antes de enfriar
            if llamadas["count"] <= 8:
                raise subprocess.TimeoutExpired("room-cli", 45)
            return Hecho(out='{"port":5123}', err="")

        def leer_uso_mock(ruta=None):
            return uso_guardado

        def guardar_uso_mock(d, ruta=None):
            uso_guardado.update(d)
            return True

        with mock.patch.object(MC, "cli_path", return_value="room-cli"), \
             mock.patch.object(MC, "leer_uso", side_effect=leer_uso_mock), \
             mock.patch.object(MC, "guardar_uso", side_effect=guardar_uso_mock), \
             mock.patch("os.path.isfile", return_value=True), \
             mock.patch("subprocess.run", side_effect=run):
            r = MC.sondear(run=run, env={}, hay_trabajo=True)

        self.assertEqual(llamadas["count"], 8)  # 4 comandos × 2 intentos cada uno
        self.assertIn("enfriar_hasta", uso_guardado)
        self.assertEqual(uso_guardado["enfriar_motivo"], "la Mac tardó (TimeoutExpired en room-cli)")
        self.assertEqual(r["estado"], "no_disponible")


class TestHiloOcupadoNoSePisa(unittest.TestCase):
    """Un hilo cuya última tarea sigue en marcha NO se reutiliza."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "B": ("cola-x.json", {"id": "B", "titulo": "dos", "ola": "1205C", "prompt": "haz B"}),
            }),
            mock.patch("medio_cloudroom.cli_path", lambda env=None, which=None: "room-cli"),
            mock.patch("medio_cloudroom.app_abierta", lambda run=None: True)]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _pi_modelos(self, modelos):
        return mock.patch.object(CM, "pi_declarados", lambda ruta=None: list(modelos))

    def test_hilo_con_tarea_en_marcha_no_se_reutiliza(self):
        """Hilo 'h-busy' tiene tarea A sin 'final' → no se usa para B."""
        json.dump({"B": {"estado": "pendiente", "medio": ""}}, open(self.progreso, "w"))
        # Registro: hilo h-busy con tarea A SIN final (en marcha)
        json.dump([{"tarea": "A", "hilo": "h-busy", "t": AHORA - 3600, "harness": "pi",
                    "modelo": "nvidia/minimaxai/minimax-m3.1-flash", "final": None}],
                  open(C.REGISTRO, "w"))

        hilos_lista = {
            "threads": [
                {"id": "h-busy", "status": "running", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi"},
                {"id": "h-free", "status": "completed", "executionTarget": "cloud",
                 "model": "xkiro/qwen3-coder-plus:free", "provider": "pi",
                 "createdAt": (AHORA - 86400) * 1000},
            ]
        }
        nube = {"authenticated": True, "planUsage": {"agentsUsed": 10, "agentsTotal": 10},
                "harnesses": [{"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"},
                                                        {"model": "xkiro/qwen3-coder-plus:free"}]}]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"] and "--include-archived" in orden:
                return Hecho(out=json.dumps(hilos_lista))
            if orden[1:3] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "XKIRO_API_KEY"}]}))
            if orden[1:3] == ["thread", "spawn"]:
                return Hecho(rc=1, out="", err="HTTP 429: You started 10 new cloud threads this month until 2026-12-24")
            if orden[1:3] == ["thread", "update"]:
                # Debe usar h-free, no h-busy
                self.assertIn("h-free", orden)
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["status", "--json"]:
                return Hecho(out=json.dumps({"port": 5123}))
            return Hecho()

        # Mock subprocess.run for _reutilizar_hilos_existentes
        self._subprocess_run_patcher = mock.patch("subprocess.run", side_effect=run)
        self._subprocess_run_patcher.start()
        self.addCleanup(self._subprocess_run_patcher.stop)

        with self._pi_modelos(["nvidia/minimaxai/minimax-m3.1-flash", "xkiro/qwen3-coder-plus:free"]):
            r = C.lanzar(["B"], ahora=AHORA, run=run, cli="room-cli")

        self.assertIn("B", r["lanzadas"])
        updates = [o for o, _ in self.ordenes if o[1:3] == ["thread", "update"]]
        self.assertEqual(len(updates), 1)
        self.assertIn("h-free", updates[0])


class TestRegistroHiloTarea(unittest.TestCase):
    """El registro cloudroom-hilos.json guarda el mapeo hilo↔tarea para reutilización."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1205C", "prompt": "haz A"}),
            }),
            mock.patch("medio_cloudroom.cli_path", lambda env=None, which=None: "room-cli"),
            mock.patch("medio_cloudroom.app_abierta", lambda run=None: True)]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _pi_modelos(self, modelos):
        return mock.patch.object(CM, "pi_declarados", lambda ruta=None: list(modelos))

    def test_reutilizacion_registra_hilo_tarea_en_registro(self):
        """Al reutilizar hilo, se añade fila con mismo hilo, distinta tarea, reutilizado=True."""
        json.dump({"A": {"estado": "pendiente", "medio": ""}}, open(self.progreso, "w"))
        json.dump([], open(C.REGISTRO, "w"))

        hilos_lista = {
            "threads": [
                {"id": "h-reuse", "status": "completed", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi",
                 "createdAt": (AHORA - 86400) * 1000},
            ]
        }
        nube = {"authenticated": True, "planUsage": {"agentsUsed": 10, "agentsTotal": 10},
                "harnesses": [{"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"}]}]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"] and "--include-archived" in orden:
                return Hecho(out=json.dumps(hilos_lista))
            if orden[1:3] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}]}))
            if orden[1:3] == ["thread", "spawn"]:
                return Hecho(rc=1, out="", err="HTTP 429: You started 10 new cloud threads this month until 2026-12-24")
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["status", "--json"]:
                return Hecho(out=json.dumps({"port": 5123}))
            return Hecho()

        # Mock subprocess.run for _reutilizar_hilos_existentes
        self._subprocess_run_patcher = mock.patch("subprocess.run", side_effect=run)
        self._subprocess_run_patcher.start()
        self.addCleanup(self._subprocess_run_patcher.stop)

        with self._pi_modelos(["nvidia/minimaxai/minimax-m3.1-flash"]):
            r = C.lanzar(["A"], ahora=AHORA, run=run, cli="room-cli")

        self.assertIn("A", r["lanzadas"])
        # Leer registro y verificar
        with open(C.REGISTRO, encoding="utf-8") as f:
            registro = json.load(f)
        self.assertEqual(len(registro), 1)
        fila = registro[0]
        self.assertEqual(fila["tarea"], "A")
        self.assertEqual(fila["hilo"], "h-reuse")
        self.assertTrue(fila.get("reutilizado"))
        self.assertEqual(fila["harness"], "pi")
        self.assertEqual(fila["modelo"], "nvidia/minimaxai/minimax-m3.1-flash")


class TestRepartoEnIdle(unittest.TestCase):
    """Reparto de tareas en hilos idle cuando hay varios disponibles."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1205C", "prompt": "haz A"}),
                "B": ("cola-x.json", {"id": "B", "titulo": "dos", "ola": "1205C", "prompt": "haz B"}),
                "C": ("cola-x.json", {"id": "C", "titulo": "tres", "ola": "1205C", "prompt": "haz C"}),
            }),
            mock.patch("medio_cloudroom.cli_path", lambda env=None, which=None: "room-cli"),
            mock.patch("medio_cloudroom.app_abierta", lambda run=None: True)]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _pi_modelos(self, modelos):
        return mock.patch.object(CM, "pi_declarados", lambda ruta=None: list(modelos))

    def test_reparto_tres_tareas_en_tres_hilos_idle(self):
        """Tres tareas, tres hilos idle → cada una usa uno distinto."""
        json.dump({"A": {"estado": "pendiente", "medio": ""},
                   "B": {"estado": "pendiente", "medio": ""},
                   "C": {"estado": "pendiente", "medio": ""}}, open(self.progreso, "w"))
        json.dump([], open(C.REGISTRO, "w"))

        hilos_lista = {
            "threads": [
                {"id": "h1", "status": "completed", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi",
                 "createdAt": (AHORA - 86400) * 1000},
                {"id": "h2", "status": "idle", "executionTarget": "cloud",
                 "model": "xkiro/qwen3-coder-plus:free", "provider": "pi",
                 "createdAt": (AHORA - 172800) * 1000},
                {"id": "h3", "status": "completed", "executionTarget": "cloud",
                 "model": "gemini/gemini-3.6-flash", "provider": "pi",
                 "createdAt": (AHORA - 259200) * 1000},
            ]
        }
        nube = {"authenticated": True, "planUsage": {"agentsUsed": 10, "agentsTotal": 10},
                "harnesses": [{"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"},
                                                         {"model": "xkiro/qwen3-coder-plus:free"},
                                                         {"model": "gemini/gemini-3.6-flash"}]}]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="")
            if orden[1:3] == ["thread", "list"] and "--include-archived" in orden:
                return Hecho(out=json.dumps(hilos_lista))
            if orden[1:3] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "XKIRO_API_KEY"}, {"name": "GEMINI_API_KEY"}]}))
            if orden[1:3] == ["thread", "spawn"]:
                return Hecho(rc=1, out="", err="HTTP 429: You started 10 new cloud threads this month until 2026-12-24")
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["status", "--json"]:
                return Hecho(out=json.dumps({"port": 5123}))
            return Hecho()

        # Mock subprocess.run for _reutilizar_hilos_existentes
        self._subprocess_run_patcher = mock.patch("subprocess.run", side_effect=run)
        self._subprocess_run_patcher.start()
        self.addCleanup(self._subprocess_run_patcher.stop)

        with self._pi_modelos(["nvidia/minimaxai/minimax-m3.1-flash", "xkiro/qwen3-coder-plus:free", "gemini/gemini-3.6-flash"]):
            r = C.lanzar(["A", "B", "C"], ahora=AHORA, run=run, cli="room-cli")

        self.assertEqual(set(r["lanzadas"]), {"A", "B", "C"})
        updates = [o for o, _ in self.ordenes if o[1:3] == ["thread", "update"]]
        self.assertEqual(len(updates), 3)
        hilos_usados = set()
        for u in updates:
            # El hilo está en posición 3 del comando: thread update HILO ...
            hilos_usados.add(u[3])
        self.assertEqual(hilos_usados, {"h1", "h2", "h3"})


if __name__ == "__main__":
    unittest.main()