# -*- coding: utf-8 -*-
"""USV1223A · la USB StarSeed Viva: qué toca, qué se copia, qué se cifra y qué se avisa."""
import importlib.util
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import revisor_almacenamiento as RA  # noqa: E402
import usb_viva as U  # noqa: E402

AHORA = 1_800_000_000.0


def cargar(nombre):
    spec = importlib.util.spec_from_file_location(nombre.replace("-", "_"), os.path.join(AQUI, nombre + ".py"))
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


class Decidir(unittest.TestCase):
    def test_lo_que_nunca_se_hizo_toca_y_lo_reciente_no(self):
        estado = {"trabajos": {"repos": {"resultado": "bien", "t": AHORA - 600}, "memoria": {"resultado": "bien", "t": AHORA - 7 * 3600}}}
        self.assertEqual(U.tocan(estado, {"repos": 1, "memoria": 6, "guias": 24}, AHORA), ["guias", "memoria"])

    def test_lo_que_fallo_se_reintenta_a_la_media_hora_y_no_antes(self):
        for hace, toca in ((600, []), (1800, ["base"])):
            estado = {"trabajos": {"base": {"resultado": "falló", "t": AHORA - hace}}}
            self.assertEqual(U.tocan(estado, {"base": 168}, AHORA), toca)

    def test_versiones_las_ultimas_y_los_canales_fijos(self):
        def pub(tag, fecha, **mas):
            return dict({"tag_name": tag, "published_at": fecha, "assets": [1]}, **mas)
        pubs = [pub("v1", "2026-01"), pub("v3", "2026-03"), pub("canal-pruebas", "2026-09"), pub("v2", "2026-02"),
                pub("v4", "2026-04", draft=True), pub("v5", "2026-05", assets=[])]
        self.assertEqual([p["tag_name"] for p in U.elegir_versiones(pubs, 2, ["canal-pruebas"])], ["v3", "v2", "canal-pruebas"])

    def test_secretos_y_nombres(self):
        for n in (".env", ".env.local", "firma.p12", "auth.json", "Credentials.json", "id_ed25519"):
            self.assertTrue(U.es_secreto(n), n)
        for n in (".env.example", "README.md", "tokens.css"):
            self.assertFalse(U.es_secreto(n), n)
        self.assertEqual(U.nombre_seguro("Acta 3/4: final?"), "Acta 3-4- final-")

    def test_sistema_de_cada_instalador(self):
        for n, s in (("A.dmg", "Mac"), ("a.apk", "Android"), ("a.exe", "Windows"), ("a.AppImage", "Linux (cualquiera)")):
            self.assertEqual(U.sistema_de(n), s)
        self.assertIn("comprobación", U.sistema_de("a.exe.sig"))


class Avisar(unittest.TestCase):
    def test_avisa_una_vez_al_dia_y_calla_si_todo_va_bien(self):
        dichos = []
        estado = {"ultima_conexion": AHORA - 9 * 86400}
        self.assertIn("9 días", U.avisar(estado, AHORA, dichos.append))
        self.assertIsNone(U.avisar(estado, AHORA + 3600, dichos.append))
        self.assertIsNotNone(U.avisar(estado, AHORA + 25 * 3600, dichos.append))
        self.assertIsNone(U.avisar({"ultima_conexion": AHORA}, AHORA, dichos.append))
        self.assertEqual(len(dichos), 2)

    def test_poco_espacio_avisa_por_debajo_del_limite_y_una_vez_por_semana(self):
        def estado(libre):
            return {"ultima_conexion": AHORA, "volumenes": {"viva": {"libre_gb": libre, "avisar_gb": 10}}, "sobras": {"bytes": 3 * U.GB}}
        self.assertIsNone(U.motivo_de_aviso(estado(10), AHORA))
        e, dichos = estado(9.4), []
        self.assertIn("9.4 GB libres", U.avisar(e, AHORA, dichos.append))
        self.assertIn("3.0 GB", dichos[0])
        e["volumenes"]["viva"]["libre_gb"] = 9.1
        e["ultima_conexion"] = AHORA + 2 * 86400
        self.assertIsNone(U.avisar(e, AHORA + 2 * 86400, dichos.append))
        e["ultima_conexion"] = AHORA + 8 * 86400
        self.assertIsNotNone(U.avisar(e, AHORA + 8 * 86400, dichos.append))

    def test_la_revision_avisa_una_vez_y_solo_si_hay_algo(self):
        dichos = []
        e = {"sobras": {"grupos": 2, "n": 5, "bytes": U.GB}}
        self.assertIn("No se ha borrado nada", U.avisar_revision(e, dichos.append))
        self.assertIsNone(U.avisar_revision(e, dichos.append))
        self.assertIsNone(U.avisar_revision({"sobras": {"grupos": 0}}, dichos.append))

    def test_un_archivo_danado_es_lo_primero(self):
        estado = {"trabajos": {"verificar": {"danados": ["a.dmg"], "fallos_seguidos": 9}}, "ultima_conexion": AHORA}
        self.assertIn("a.dmg", U.motivo_de_aviso(estado, AHORA))


class EnDisco(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.viva, self.kit = os.path.join(self.tmp, "viva"), os.path.join(self.tmp, "kit")
        for r in (self.viva, self.kit):
            os.makedirs(os.path.join(r, ".starseed"))
        self.cfg = {"volumenes": {k: {"uuid": k, "nombre": k, "minimo_libre_gb": 0} for k in ("viva", "kit")}, "carpetas": []}
        p = mock.patch("os.path.ismount", return_value=True)
        p.start()
        self.addCleanup(p.stop)
        self.ctx = U.Contexto(self.cfg, {"viva": self.viva, "kit": self.kit})

    def test_se_reconoce_por_identificador_y_no_por_nombre(self):
        rutas = U.localizar(self.cfg["volumenes"], self.tmp, lambda r: "VIVA" if r.endswith("kit") else "", lambda r: True)
        self.assertEqual(rutas, {"viva": self.kit})

    def test_no_escribe_si_se_desenchufo_o_no_cabe(self):
        with mock.patch("os.path.ismount", return_value=False), self.assertRaises(U.Desconectada):
            self.ctx.comprobar()
        with self.assertRaises(RuntimeError):
            self.ctx.comprobar("viva", 10 ** 18)

    def test_verificar_anota_y_luego_detecta_el_dano(self):
        ruta = os.path.join(self.viva, "a.txt")
        with open(ruta, "w") as f:
            f.write("bueno")
        self.assertIn("1 de 1", U.trabajo_verificar(self.ctx))
        fecha = os.stat(ruta).st_mtime
        with open(ruta, "w") as f:
            f.write("malos")
        os.utime(ruta, (fecha, fecha))  # mismo tamaño y fecha: solo la huella lo delata
        with self.assertRaises(RuntimeError) as e:
            U.trabajo_verificar(self.ctx)
        self.assertEqual(e.exception.danados, ["a.txt"])

    def test_verificar_acepta_un_archivo_actualizado(self):
        ruta = os.path.join(self.viva, "a.txt")
        for texto in ("uno", "otra versión"):
            with open(ruta, "w") as f:
                f.write(texto)
            self.assertIn("sin daños", U.trabajo_verificar(self.ctx))

    @unittest.skipUnless(shutil.which("rsync"), "sin rsync")
    def test_copiar_deja_fuera_claves_y_regenerable_y_conserva_lo_borrado(self):
        origen, destino = os.path.join(self.tmp, "o"), os.path.join(self.viva, "d")
        for rel in ("a.md", ".env", ".env.example", "node_modules/x.js", "sub/llave.pem", "sub/b.md"):
            os.makedirs(os.path.dirname(os.path.join(origen, rel)), exist_ok=True)
            open(os.path.join(origen, rel), "w").close()
        U._rsync(origen, destino)
        os.remove(os.path.join(origen, "a.md"))
        U._rsync(origen, destino)
        hay = sorted(os.path.relpath(os.path.join(b, n), destino) for b, _, ns in os.walk(destino) for n in ns)
        self.assertEqual(hay, [".env.example", "a.md", "sub/b.md"])

    @unittest.skipUnless(shutil.which("gpg"), "sin gpg")
    def test_lo_cifrado_se_abre_igual_y_no_deja_copia_en_claro(self):
        import io
        destino = os.path.join(self.viva, "x.gpg")
        with mock.patch.dict(os.environ, {"GNUPGHOME": tempfile.mkdtemp(dir=self.tmp)}):
            _, total = U.cifrar_flujo(io.BytesIO(b"secreto" * 1000).read, destino, "clave de prueba")
        self.assertEqual(total, 7000)
        with open(destino, "rb") as f:
            self.assertNotIn(b"secreto", f.read())
        self.assertEqual(sorted(os.listdir(self.viva)), [".starseed", "x.gpg"])

    def test_una_carpeta_lenta_sigue_luego_y_un_fallo_de_verdad_no_se_tapa(self):
        self.ctx.cfg = dict(self.ctx.cfg, carpetas=[{"id": x, "origen": "nodo:" + x, "destino": x} for x in ("lenta", "otra")])
        self.ctx.comprobar = lambda *a: None

        def copia(origen, destino):
            if origen.endswith("lenta"):
                raise subprocess.TimeoutExpired("rsync", 1)
            if falla:
                raise RuntimeError("permiso denegado")
        with mock.patch.object(U, "_rsync", copia):
            falla = False
            with self.assertRaisesRegex(RuntimeError, "próxima pasada con lenta"):
                U.trabajo_carpetas(self.ctx)
            falla = True
            with self.assertRaises(RuntimeError) as e:
                U.trabajo_carpetas(self.ctx)
            self.assertNotIn("próxima pasada", str(e.exception))

    def test_un_modelo_danado_no_frena_a_los_demas(self):
        self.ctx.kit = self.tmp
        self.ctx.comprobar = lambda *a: None
        bien = hashlib.sha256(b"x").hexdigest()
        self.ctx.cfg = dict(self.ctx.cfg, modelos=[{"archivo": a, "bytes": 1, "sha256": h, "url": "u"} for a, h in (("a", "0"), ("b", bien))])

        def baja(o, *a, **k):
            with open(o[o.index("-o") + 1], "w") as f:
                f.write("x")
            return subprocess.CompletedProcess(o, 0, "", "")
        with mock.patch.object(U, "orden", baja), self.assertRaisesRegex(RuntimeError, "dañados: a$"):
            U.trabajo_modelos(self.ctx)
        self.assertEqual(os.listdir(os.path.join(self.tmp, "Modelos-de-IA")), ["b"])

    def test_drive_no_recorre_lo_que_se_vuelve_a_generar(self):
        arbol = {"root": [("P", "p")], "p": [("node_modules", "n"), ("src", "s")], "s": [], "n": []}
        vistas = []

        class Falso:
            def __init__(self, cuenta):
                pass

            def hijos(self, carpeta):
                vistas.append(carpeta)
                return [{"id": i, "name": n, "mimeType": U.CARPETA_DRIVE} for n, i in arbol[carpeta]]
        self.ctx.cfg = dict(self.ctx.cfg, drive=[{"cuenta": "x", "ruta": "P"}])
        with mock.patch.object(U, "Drive", Falso):
            U.trabajo_drive(self.ctx)
        self.assertEqual(vistas, ["root", "p", "s"])
        self.assertTrue(os.path.exists(os.path.join(self.viva, ".starseed", "google-drive-vistos.json")))

    def test_si_drive_no_se_recorre_entero_no_queda_lista_para_la_revision(self):
        class Falso:
            def __init__(self, cuenta):
                pass

            def hijos(self, carpeta):
                return [{"id": "p", "name": "P", "mimeType": U.CARPETA_DRIVE}] if carpeta == "root" else [{"id": "a", "name": "a.txt", "mimeType": "text/plain", "modifiedTime": "1"}]
        self.ctx.cfg = dict(self.ctx.cfg, drive=[{"cuenta": "x", "ruta": "P"}])
        self.ctx.fin = 0
        with mock.patch.object(U, "Drive", Falso), self.assertRaisesRegex(RuntimeError, "próxima pasada"):
            U.trabajo_drive(self.ctx)
        self.assertFalse(os.path.exists(os.path.join(self.viva, ".starseed", "google-drive-vistos.json")))

    def test_drive_encuentra_carpetas_con_acentos_en_dos_piezas(self):
        self.assertTrue(U.mismo_nombre("Fundacio\u0301n", "Fundaci\u00f3n "))
        self.assertFalse(U.mismo_nombre("Fundacion", "Fundaci\u00f3n"))

    def test_una_usb_cerrada_se_abre_con_el_llavero_sin_ensenar_la_contrasena(self):
        import plistlib
        vistos = []

        def ejecutar(argv, **k):
            vistos.append((argv, k.get("input")))
            return subprocess.CompletedProcess(argv, 0, plistlib.dumps({"Locked": cerrada}), b"")
        vol = {"viva": {"uuid": "U", "nombre": "Viva", "cifrado": True}, "kit": {"uuid": "K", "nombre": "Kit"}}
        cerrada = False
        self.assertFalse(U.abrir_cerrados(vol, {}, lambda: self.fail("no hace falta la contraseña"), ejecutar))
        cerrada = True
        self.assertFalse(U.abrir_cerrados(vol, {"viva": "/x"}, lambda: "secreta", lambda *a, **k: self.fail("ya está abierta")))
        self.assertFalse(U.abrir_cerrados(vol, {}, lambda: "", ejecutar))
        self.assertTrue(U.abrir_cerrados(vol, {}, lambda: "secreta", ejecutar))
        self.assertEqual(vistos[-1][1], b"secreta")
        self.assertNotIn("secreta", " ".join(sum((a for a, _ in vistos), [])))

    def test_la_direccion_de_la_base_va_por_partes(self):
        e = U.entorno_pg("postgresql://ana.x:cl%40ve@" + "servidor.ejemplo:6543/postgres")
        self.assertEqual((e["PGHOST"], e["PGPORT"], e["PGUSER"], e["PGPASSWORD"], e["PGDATABASE"]),
                         ("servidor.ejemplo", "6543", "ana.x", "cl@ve", "postgres"))
        with self.assertRaises(RuntimeError):
            U.entorno_pg("postgresql:///postgres")

    def test_la_lista_de_repositorios_incluye_los_privados_de_las_dos_cuentas(self):
        def rep(n):
            return {"full_name": n, "name": n.split("/")[1], "owner": {"login": n.split("/")[0]}, "default_branch": "main"}

        def falsa(o, *a, **k):
            privado = [rep("b/secreto"), rep("ajena/otro")] if o[2].startswith("user/repos") else [rep("a/publico")] if "users/A/" in o[2] else []
            return subprocess.CompletedProcess(o, 0, json.dumps(privado), "")
        self.ctx.cfg = dict(self.ctx.cfg, cuentas_github=["A", "b"], programas=[])
        with mock.patch.object(U, "orden", falsa):
            self.assertEqual({x["repo"] for x in U._repos(self.ctx)}, {"a/publico", "b/secreto"})
            self.ctx.cfg["programas"] = [{"repo": "a/perdido", "nombre": "P", "carpeta": "2-P"}]
            with self.assertRaisesRegex(RuntimeError, "a/perdido"):
                U._repos(self.ctx)

    def test_el_repositorio_conserva_ramas_borradas_y_trae_lo_de_la_mac(self):
        def git(ruta, *a):
            subprocess.run(["git", "-C", ruta, "-c", "user.name=p", "-c", "user.email=p@p"] + list(a), check=True, capture_output=True)
        fuera, mac = os.path.join(self.tmp, "github"), os.path.join(self.tmp, "mac")
        for r in (fuera, mac):
            os.makedirs(r)
            git(r, "init", "-q", "-b", "main")
            git(r, "commit", "-q", "--allow-empty", "-m", r)
        git(fuera, "branch", "vieja")
        repos = [{"repo": "x/y", "rama": "main", "local": mac, "programa": True, "carpeta": "1"}]
        real = U.orden

        def falsa(argv, *a, **k):
            return real([fuera if x == "https://github.com/x/y.git" else x for x in argv], *a, **k)
        with mock.patch.object(U, "_repos", return_value=repos), mock.patch.object(U, "orden", falsa):
            U.trabajo_repos(self.ctx)
            git(fuera, "branch", "-D", "vieja")
            U.trabajo_repos(self.ctx)
        refs = subprocess.run(["git", "-C", os.path.join(self.viva, "1", "repositorio.git"), "for-each-ref", "--format=%(refname)"],
                              capture_output=True, text=True).stdout.split()
        self.assertEqual(refs, ["refs/heads/main", "refs/heads/vieja", "refs/mac/heads/main"])


class Vinculos(unittest.TestCase):
    def test_el_cerebro_de_la_cuenta_conserva_lo_que_eligio_la_persona(self):
        cfg = U.leer_json(U.CONFIG)
        estado = {"cuenta": "u1", "conectada": True, "ultima_conexion": 90,
                  "trabajos": {t: {"resultado": "bien", "ultimo_bien": 50} for t in ("repos", "codigo", "instaladores")}}
        llamadas = []

        def pedir(metodo, ruta, cuerpo=None, extra=""):
            llamadas.append((metodo, cuerpo))
            return [{"config": {"otra": 1, "almacenPreferencias": {"pausado": True}}}] if metodo == "GET" else None

        self.assertEqual(U.sincronizar_cerebro(cfg, estado, 100, pedir), {"pausado": True})
        config = llamadas[1][1]["config"]
        self.assertEqual((config["otra"], config["almacenPreferencias"]), (1, {"pausado": True}))
        por_ruta = {c["ruta"]: c["estado"] for c in config["almacen"]["carpetas"]}
        self.assertEqual(por_ruta["1-StarSeed-OS"], "al-dia")
        self.assertEqual(por_ruta["6-Boveda-cifrada"], "pendiente")
        self.assertEqual(por_ruta["8-Archivo-de-la-Mac"], "archivo")
        self.assertNotIn("/Users", str(config))

    def test_si_borra_el_cerebro_de_su_cuenta_no_reaparece(self):
        estado = {"cuenta": "u1"}
        metodos = []
        U.sincronizar_cerebro(U.leer_json(U.CONFIG), estado, 1, lambda m, *a: metodos.append(m) or [])
        self.assertEqual((metodos, estado["cuenta"]), (["GET"], None))

    def test_la_configuracion_y_las_guias_son_coherentes(self):
        cfg = U.leer_json(U.CONFIG)
        self.assertEqual(set(cfg["cada_horas"]), set(U.ORDEN))
        self.assertEqual(sum(bool(m.get("para_preguntar")) for m in cfg["modelos"]), 1)
        for m in cfg["modelos"]:
            self.assertEqual(len(m["sha256"]), 64)
        guias = os.path.join(U.CODIGO, "docs", "usb-viva")
        for p in cfg["programas"]:
            self.assertTrue(os.path.exists(os.path.join(guias, "viva", p["carpeta"], "LEEME.txt")))
        for c in cfg["carpetas"]:
            self.assertTrue(os.path.exists(os.path.join(guias, "viva", c["destino"].split("/")[0], "LEEME.txt")), c["id"])

    def test_metagenesis_la_ve_conectada_y_desconectada(self):
        R = cargar("recopilar-capacidades-nodos")
        estado = {"conectada": True, "volumenes": {"viva": {"ruta": "/V", "libre_gb": 60, "total_gb": 78}, "kit": {"ruta": "/K", "libre_gb": 20, "total_gb": 37}},
                  "trabajos": {"repos": {"resultado": "bien", "ultimo_bien": AHORA - 1800}, "base": {"resultado": "falló"}}, "ultima_conexion": AHORA}
        f = R.ficha_usb_viva(estado, AHORA)
        self.assertEqual((f["discoLibreGb"], f["discoTotalGb"], f["conectado"]), (80, 115, True))
        self.assertIn("hace 30 min", f["rol"])
        self.assertIn("por revisar: base", f["rol"])
        self.assertIn("desde", R.ficha_usb_viva(dict(estado, conectada=False), AHORA))
        self.assertIsNone(R.ficha_usb_viva({}, AHORA))

    def test_la_lista_dice_que_hay_y_cuanto_ocupa_sin_lo_oculto(self):
        with tempfile.TemporaryDirectory() as d:
            for ruta, texto in (("1-X/a.txt", "abc"), ("1-X/sub/b.txt", "de"), ("1-X/.DS_Store", "z"), ("1-X/.env", "s"), (".starseed/estado.json", "{}"), ("LEEME.txt", "l")):
                os.makedirs(os.path.dirname(os.path.join(d, ruta)), exist_ok=True)
                with open(os.path.join(d, ruta), "w") as f:
                    f.write(texto)
            lista, uso = U.listar({"viva": d}, AHORA)
        self.assertEqual(sorted(lista["carpetas"]), ["viva", "viva/1-X", "viva/1-X/sub"])
        self.assertEqual([f[0] for f in lista["carpetas"]["viva/1-X"]["f"]], [".env", "a.txt"])
        self.assertEqual(uso, {"viva/1-X": {"bytes": 6, "archivos": 3}})

    def test_el_servicio_arranca_al_conectar_un_disco(self):
        with open(os.path.join(AQUI, "instalar-servicios.py"), encoding="utf-8") as f:
            texto = f.read()
        self.assertIn('AL_CONECTAR = {"usb-viva"}', texto)
        self.assertIn("StartOnMount", texto)

    def test_los_directores_la_proponen_a_ella_y_no_a_la_vieja(self):
        vol = ["/Volumes/StarSeed-USB", "/Volumes/StarSeed-Viva", "/Volumes/StarSeedKit"]
        nombres = [d["nombre"] for d in RA.destinos_disponibles({}, lambda: vol, lambda r: 50.0)]
        self.assertEqual(nombres, ["USB StarSeed-Viva"])
        self.assertEqual(len(RA.destinos_disponibles({}, lambda: vol[:1], lambda r: 20.0)), 1)


if __name__ == "__main__":
    unittest.main()
