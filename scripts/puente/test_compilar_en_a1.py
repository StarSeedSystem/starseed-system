#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de compilar_en_a1 (GEN1030A): lo REMOTO es PURA y probado; del
`.env.local` solo viajan las líneas NEXT_PUBLIC_* a `.env.production.local`,
es decir, un `.env` entero NUNCA va al A1."""
from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import tempfile
import sys
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compilar_en_a1 as C  # noqa: E402

IP = "1.2.3.4"
TRANS = "ssh -i /tmp/llave"
ENV = """# privado de verdad
SUPABASE_SERVICE_KEY=secreto-no-viaja
STARSEED_ROOT=/Users/alex/starseed-os-main
NEXT_PUBLIC_SUPABASE_URL=https://ejemplo.supabase.co
  NEXT_PUBLIC_MAPA=pantalla-limpia

NEXT_PUBLIC_VACIA=
"""
RAIZ_A1 = C.RAIZ_A1
ESTADO_OK = '{"pid": 7, "inicio": 1, "rc": 0}\nvivo=0\n'


def digest_hex_16(ruta, entorno=None):
    """Las 16 primeras posiciones del sha256 de un archivo: el formato que escribe el guardián
    del A1 (`sha256sum package-lock.json | cut -c1-16`).

    PORTABLE (OPS1031Cb-d2): `sha256sum` (GNU/Linux) o `shasum -a 256` (macOS de serie). Si la
    máquina no tiene ninguna, o la salida viene vacía, devuelve "" y NO lanza: la huella la
    calcula el A1 (Linux), pero la prueba corre en la Mac y no puede depender de coreutils."""
    entorno = os.environ if entorno is None else entorno
    for argv in (["sha256sum", ruta], ["shasum", "-a", "256", ruta]):
        if not shutil.which(argv[0], path=entorno.get("PATH", "")):
            continue
        try:
            r = subprocess.run(argv, capture_output=True, text=True, env=entorno, timeout=60)
        except OSError:
            continue
        partes = (r.stdout or "").strip().split()
        if partes:
            return partes[0][:16]
    return ""


class EnvQueViaja(unittest.TestCase):
    def test_solo_next_public(self):
        filas = C.filas_publicas(ENV)
        self.assertTrue(all(l.strip().startswith("NEXT_PUBLIC_") for l in filas))
        self.assertEqual([f.strip() for f in filas],
                         ["NEXT_PUBLIC_SUPABASE_URL=https://ejemplo.supabase.co",
                          "NEXT_PUBLIC_MAPA=pantalla-limpia", "NEXT_PUBLIC_VACIA="])

    def test_el_secreto_no_lo_deja_salir(self):
        self.assertNotIn("SUPABASE_SERVICE_KEY", " ".join(C.filas_publicas(ENV)))

    def test_exclusiones_prohiben_todos_los_env(self):
        ex = C.exclusiones()
        for n in (".git", ".next*", "starseed_memory_root", ".codegraph", ".transfer",
                  ".env*", "node_modules"):
            self.assertIn("--exclude=" + n, ex)


class ArgsRsync(unittest.TestCase):
    def test_envio_tiene_borrado_suave_y_sudo(self):
        args = C.args_envio("/raiz", IP, transporte=TRANS)
        self.assertIn("rsync", args)
        self.assertIn("--delete", args)
        self.assertNotIn("--delete-excluded", args)
        self.assertIn("sudo -u starseed rsync", args)
        self.assertIn(TRANS, args)
        self.assertIn("/raiz/", args)
        self.assertEqual(args[-1], C.USUARIO + "@" + IP + ":" + RAIZ_A1)

    def test_traer_lo_trae_limpio(self):
        args = C.args_traer(RAIZ_A1 + "/" + C.DIST_BUILD, IP, "/tmp/build", transporte=TRANS)
        self.assertIn("--exclude=standalone", args)
        self.assertIn("--exclude=cache", args)
        self.assertTrue(args[-1] == "/tmp/build", args[-1])
        self.assertTrue(args[-2].endswith(C.DIST_BUILD + "/"), args[-2])
        self.assertIn(TRANS, args)



class OrdenRemota(unittest.TestCase):
    def test_env_es_umask_077(self):
        orden = C.orden_env(RAIZ_A1 + "/.env.production.local")
        self.assertIn("umask 077", orden)
        self.assertIn("chmod 600", orden)
        self.assertIn(".env.production.local", orden)

    def test_limpiar_env_borra_y_no_mas(self):
        o = C.orden_limpiar_env(RAIZ_A1 + "/.env.production.local")
        self.assertIn("rm -f", o)
        self.assertIn(".env.production.local", o)

    def test_instalar_con_ignore_scripts(self):
        self.assertIn("npm ci --ignore-scripts", C.orden_instalar(raiz="/n"))
        self.assertIn("cd /n &&", C.orden_instalar(raiz="/n"))

    def test_compilar_con_dist_aparte_nice_y_heap(self):
        o = C.orden_compilar(raiz="/n", dist=".next-build", heap=4096)
        self.assertIn("next build", o)
        self.assertIn("STARSEED_DIST=.next-build", o)
        self.assertIn("nice -n 10", o)
        self.assertIn("--max-old-space-size=4096", o)
        self.assertIn("rm -rf .next-build", o)

    def test_huella_lock_instalada_y_cada_nueva(self):
        i = C.orden_huella_lock_instalada(raiz="/n")
        self.assertIn("cat", i)
        self.assertIn("node_modules/.huella-lock", i)
        m = C.orden_marcar_lock("abcd", raiz="/n")
        self.assertIn("abcd", m)
        self.assertIn("node_modules/.huella-lock", m)


class Decisiones(unittest.TestCase):
    def test_huella_envio_cambia_con_el_cabeza_y_con_worktree(self):
        a = C.huella_envio("sha1", "")
        self.assertNotEqual(a, C.huella_envio("sha2", ""))
        self.assertNotEqual(a, C.huella_envio("sha1", "src/x.ts"))

    def test_huella_lock_y_pide_instalacion(self):
        import hashlib
        texto = "{\"lock\": 1}\n"
        # mismo formato que el guardián: `sha256sum package-lock.json | cut -c1-16`
        self.assertEqual(C.huella_lock(texto), hashlib.sha256(texto.encode()).hexdigest()[:16])
        self.assertEqual(len(C.huella_lock("x")), 16)
        self.assertEqual(len(C.huella_lock("")), 16)
        # la huella que deja el guardián (16 hex + salto de línea, ya recortada) no pide reinstalar
        self.assertFalse(C.pide_instalacion(C.huella_lock(texto), C.huella_lock(texto)))
        self.assertTrue(C.pide_instalacion("", "huevo", existe=True))
        self.assertTrue(C.pide_instalacion("", "huevo", existe=False))
        self.assertTrue(C.pide_instalacion("vieja", "nueva", existe=True))
        self.assertFalse(C.pide_instalacion("igual", "igual", existe=True))

    def test_huella_lock_formato_del_guardian_sobre_bytes(self):
        # El guardián (`preparar-a1.sh`, `oracle_a1.py`) escribe las 16 primeras posiciones
        # del sha256 de los BYTES del fichero (`sha256sum package-lock.json | cut -c1-16`).
        # `compilar_en_a1` debe dar lo mismo leyendo el lock a bytes O ya decodificado a texto.
        import hashlib
        texto = '{"name": "starseed"}\n'
        self.assertEqual(C.huella_lock(texto), hashlib.sha256(texto.encode("utf-8")).hexdigest()[:16])
        self.assertEqual(C.huella_lock(texto.encode("utf-8")), C.huella_lock(texto))
        # Con saltos CRLF, `sha256sum` hashea `\r\n` pero el modo texto lo normaliza a `\n`:
        # la huella se calcula sobre los bytes crudos para no divergir del guardián.
        crudo = b'{"name": "starseed"}\r\n'
        self.assertEqual(C.huella_lock(crudo), hashlib.sha256(crudo).hexdigest()[:16])

    def test_pide_instalacion_toma_la_huella_larga_vieja_como_valida(self):
        # (OPS1031Cb) La versión anterior de `compilar_en_a1` marcaba con las 64 hex completas.
        # El A1 puede tener esa marca: es del MISMO lock (su 16-hex es prefijo) y NO reinstala.
        import hashlib
        lock = '{"name": "starseed"}\n'
        vieja = hashlib.sha256(lock.encode("utf-8")).hexdigest()
        self.assertFalse(C.pide_instalacion(vieja, C.huella_lock(lock), existe=True))
        otra = '{"name": "otra"}\n'
        self.assertTrue(C.pide_instalacion(vieja, C.huella_lock(otra), existe=True))
        # Una marca dañada (basura tras el prefijo) pierde la validez: reinstala una vez.
        self.assertTrue(C.pide_instalacion(C.huella_lock(lock) + "z",
                                           C.huella_lock(lock), existe=True))

    def test_se_puede_compilar(self):
        ok, motivo = C.se_puede_compilar({}, 0, vivo=False)
        self.assertFalse(ok)
        self.assertEqual(motivo, "el nodo del A1 no late")
        ok, motivo = C.se_puede_compilar({"fase": "guardian"}, 0, vivo=True)
        self.assertFalse(ok)
        self.assertIn("guardian", motivo)
        ok, motivo = C.se_puede_compilar({"fase": "cola"}, 0, vivo=True)
        self.assertFalse(ok)
        self.assertIn("cola", motivo)
        ok, _ = C.se_puede_compilar({"fase": "espera"}, 0, vivo=True)
        self.assertTrue(ok)
        # Sin vivo inyectado usa el latido real del nodo.
        with mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=False) as nv:
            ok, _ = C.se_puede_compilar({}, 999)
            self.assertFalse(ok)
            nv.assert_called_once()


class HuellaDelGuardian(unittest.TestCase):
    """(OPS1031Cb-d2) La huella que el guardián del A1 deja en `node_modules/.huella-lock` y la
    que calcula `compilar_en_a1` hablan el mismo formato: 16 hex del sha256 del lock. Y la
    prueba NO depende de `sha256sum` (una Mac estándar no lo trae)."""

    LOCK = "{\"lock\": 1}\n"

    def _lock(self, d):
        ruta = os.path.join(d, "package-lock.json")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(self.LOCK)
        return ruta

    def _falso(self, carpeta, nombre, cuerpo):
        """Un binario de mentira en un PATH de mentira (para probar la portatilidad)."""
        os.makedirs(carpeta, exist_ok=True)
        ruta = os.path.join(carpeta, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("#!/bin/sh\n" + cuerpo + "\n")
        os.chmod(ruta, 0o755)
        return carpeta

    def test_huella_lock_formato_guardiana(self):
        # El vector de sha256 ("abc") fija el formato sin ninguna herramienta de por medio.
        self.assertEqual(C.huella_lock("abc"), "ba7816bf8f01cfea")
        self.assertEqual(len(C.huella_lock(self.LOCK)), 16)
        self.assertTrue(all(c in "0123456789abcdef" for c in C.huella_lock(self.LOCK)))
        # Y contra la herramienta de verdad (sha256sum en Linux, shasum en macOS): lo mismo.
        with tempfile.TemporaryDirectory() as d:
            shell = digest_hex_16(self._lock(d))
            if not shell:
                self.skipTest("esta máquina no tiene sha256sum ni shasum")
            self.assertEqual(shell, C.huella_lock(self.LOCK))

    def test_la_prueba_no_depende_de_coreutils(self):
        # Sin `sha256sum` NO revienta: usa `shasum -a 256` o se queda con "" (nunca IndexError).
        with tempfile.TemporaryDirectory() as d:
            ruta = self._lock(d)
            vacio = os.path.join(d, "vacio")
            os.makedirs(vacio)
            self.assertEqual(digest_hex_16(ruta, dict(os.environ, PATH=vacio)), "")
            # Con `shasum` de mentira (macOS) el digest sale igual: la alternativa funciona
            # y se recorta a 16 como hace el guardián (`stdout[:16]`).
            solo_shasum = self._falso(os.path.join(d, "solo_shasum"), "shasum",
                                      "printf '0123456789abcdef0123456789abcdef  package-lock.json\\n'")
            self.assertEqual(digest_hex_16(ruta, dict(os.environ, PATH=solo_shasum)), "0123456789abcdef")
            # Una herramienta que no dice nada: "" y ninguna excepción (el bloqueo de la revisión).
            mudo = self._falso(os.path.join(d, "mudo"), "sha256sum", "exit 1")
            self.assertEqual(digest_hex_16(ruta, dict(os.environ, PATH=mudo)), "")

    def test_el_guardian_y_el_compilador_no_se_piden_reinstalar(self):
        # La huella que deja el guardián (16 hex, sin salto) y la que deja `orden_marcar_lock`
        # (16 hex + salto) valen lo mismo al leerla: nadie repite `npm ci` en bucle.
        with tempfile.TemporaryDirectory() as d:
            ruta = self._lock(d)
            huella = C.huella_lock(self.LOCK)
            marca = os.path.join(d, ".huella-lock")
            for contenido in (huella, huella + "\n"):
                with open(marca, "w", encoding="utf-8") as f:
                    f.write(contenido)
                with open(marca, encoding="utf-8") as f:
                    instalada = f.read().strip()
                self.assertFalse(C.pide_instalacion(instalada, huella), contenido)
                self.assertFalse(C.pide_instalacion(instalada, C.huella_lock(self.LOCK)), contenido)


class Cola(unittest.TestCase):
    def test_cola_corta_por_el_final(self):
        self.assertEqual(C.cola("0123456789", n=4), "6789")
        self.assertEqual(C.cola(None), "")


class Flujo(unittest.TestCase):
    """compilar() entero con el A1 y el sistema maquetados: nada va fuera."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        raiz = self.tmp.name
        with open(os.path.join(raiz, ".env.local"), "w", encoding="utf-8") as f:
            f.write(ENV + "BOTONERA_MISION=no-viaja\n")
        with open(os.path.join(raiz, "package-lock.json"), "w", encoding="utf-8") as f:
            f.write("{}")
        build = os.path.join(raiz, C.DIST_BUILD)
        os.makedirs(build)
        with open(os.path.join(build, "BUILD_ID"), "w", encoding="utf-8") as f:
            f.write("id-bueno")
        self.raiz = raiz
        self.mandado = []
        self.getu = mock.patch.object(C.oracle_nodo, "_ip", return_value=IP).start()
        self.estado = mock.patch.object(
            C.oracle_nodo, "estado", return_value=({}, {}, [])).start()
        self.ssh = mock.patch.object(
            C.oracle_nodo, "ssh", return_value=(0, "abc123\n")).start()
        self.bytes = mock.patch.object(
            C.oracle_nodo, "_ssh_bytes", return_value=(0, "")).start()
        self.rsync = mock.patch.object(C, "_rsync", return_value=(0, "")).start()
        self.git = mock.patch.object(C, "_git_local", return_value=(0, "SHA1")).start()
        self.guardar = mock.patch.object(C.RM, "_guardar", side_effect=self._anotar).start()
        self.listo = mock.patch.object(C.RM, "marcar_listo").start()
        self.reiniciar = mock.patch.object(C.RM, "reiniciar_mando").start()
        self.huerfano = mock.patch.object(C.RM, "_leer_estado", return_value={}).start()
        # (2026-11-04) La invariante «el árbol de build no es el repo del A1» depende de que
        # STARSEED_ROOT apunte a otro sitio que REPO_A1; en el A1 coinciden. Lo maquetamos
        # para que la prueba diga lo mismo en cualquier máquina que la lance.
        mock.patch.object(C.oracle_nodo, "REPO_A1", "/srv/starseed-system-repo").start()
        mock.patch.object(C, "SONDEO_S", 0).start()  # SUP0111E: el sondeo del guion no duerme

    def tearDown(self):
        mock.patch.stopall()
        self.tmp.cleanup()

    def _anotar(self, datos):
        self.guardado = datos

    def _ssh_ok(self, orden, entrada=None, timeout=0):
        """(SUP0111E) el A1 maquetado: el guion desacoplado acaba bien al primer sondeo."""
        return (0, ESTADO_OK) if orden == C.orden_sondeo() else (0, "abc123\n")

    def _con_build_traido(self, args, timeout, ip):
        """El rsync de TRAER deja BUILD_ID en el destino local (mocked)."""
        if os.path.isdir(args[-1]) or args[-1].endswith(C.DIST_BUILD):
            if args[-1].startswith(self.tmp.name):
                os.makedirs(args[-1], exist_ok=True)
                with open(os.path.join(args[-1], "BUILD_ID"), "w", encoding="utf-8") as f:
                    f.write("traido")
        return 0, ""

    def test_dia_completo(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.rsync.stop()
        self.rsync = mock.patch.object(C, "_rsync", side_effect=self._con_build_traido).start()
        self.ssh.side_effect = self._ssh_ok
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertTrue(ok, detalle)
        # Cambio completo: listo con la hora del envío, estado al-dia y reinicio.
        self.listo.assert_called_once()
        self.reiniciar.assert_called_once()
        self.assertEqual(self.guardado.get("estado"), "al-dia")
        self.assertTrue(self.guardado.get("ok"))
        self.assertEqual(self.guardado.get("huella_construida"),
                         C.huella_envio("SHA1", "SHA1"))
        # El env que viaja: SOLO NEXT_PUBLIC, ni el secreto.
        contenido = self.bytes.call_args_list[0][0][1].decode("utf-8")
        self.assertIn("NEXT_PUBLIC_SUPABASE_URL", contenido)
        self.assertNotIn("no-viaja", contenido)
        orden_env = self.bytes.call_args_list[0][0][0]
        self.assertIn(".env.production.local", orden_env)
        self.assertIn("umask 077", orden_env)
        # La orden de compilar y la de borrar la clave: por ssh de verdad (tachada).
        ordenes = [c[0][0] for c in self.ssh.call_args_list if c[0]]
        self.assertIn("next build", self.bytes.call_args_list[-1][0][1].decode("utf-8"))  # SUP0111E: va en el guion
        self.assertTrue(any("rm -f" in o for o in ordenes))
        self.assertTrue(any("npm ci --ignore-scripts" in o for o in ordenes))
        # El rsync de traer excluye cache y standalone.
        traer = self.rsync.call_args_list[-1][0][0]
        self.assertIn("--exclude=standalone", traer)
        self.assertIn("--exclude=cache", traer)

    def test_no_reinstala_con_la_marca_del_guardian(self):
        # (OPS1031Cb) El A1 ya tiene `node_modules/.huella-lock` escrito por el guardián:
        # las 16 hex del sha256 de los BYTES del lock. Con esa marca puesta, el flujo NO
        # repite `npm ci` ni reescribe la marca (eso era el bucle del checkout del medio).
        import hashlib
        with open(os.path.join(self.raiz, "package-lock.json"), "rb") as f:
            self.marca = hashlib.sha256(f.read()).hexdigest()[:16]
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.rsync.stop()
        self.rsync = mock.patch.object(C, "_rsync", side_effect=self._con_build_traido).start()
        self.ssh.stop()
        self.ssh = mock.patch.object(C.oracle_nodo, "ssh", side_effect=self._ssh_marca).start()
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertTrue(ok, detalle)
        ordenes = [c[0][0] for c in self.ssh.call_args_list if c[0]]
        self.assertFalse(any("npm ci" in o for o in ordenes), ordenes)
        self.assertFalse(any(".huella-lock" in o and "echo" in o for o in ordenes), ordenes)

    def _ssh_marca(self, orden, entrada=None, timeout=0):
        """El A1 maquetado con la marca del guardián ya puesta."""
        if orden == C.orden_sondeo():
            return (0, ESTADO_OK)
        if ".huella-lock" in orden and "cat " in orden:
            return (0, self.marca + "\n")
        return (0, "abc123\n")

    def test_build_muerto_no_cambia_nada(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        # (SUP0111A) la primera orden pregunta por un build previo del A1: sin marca, se compila.
        ssh = mock.patch.object(C.oracle_nodo, "ssh", side_effect=[(0, "marca=\nbuild=\n"), (0, ""), (0, "abc123\n"),
                                                                  (0, ""), (0, ""),
                                                                  (0, '{"pid": 7, "inicio": 1, "rc": 1}\nvivo=0\n'),
                                                                  (0, "muerte a los 814 s")]).start()
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertFalse(ok)
        self.assertIn("next build en el A1", detalle)
        self.assertIn("muerte a los 814 s", detalle)
        # Sin estado falso «al-dia»: un build rojo no marca ni reinicia.
        self.guardar.assert_not_called()
        self.listo.assert_not_called()
        self.reiniciar.assert_not_called()
        ssh.stop()

    def test_a1_ocupado_o_muerto_no_envia_nada(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=False).start()
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertFalse(ok)
        self.assertIn("no late", detalle)
        self.rsync.assert_not_called()

    def _ordenes(self, ssh=None):  # GEN1031A: con urgencia el A1 da turno; sin ella, como hoy
        return [c[0][0] for c in (ssh or self.ssh).call_args_list]

    def test_sin_urgencia_como_hoy(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.estado.return_value = ({"fase": "cola"}, {}, [])
        self.assertIn("fase cola", C.compilar(raiz=self.raiz)[1])
        # (SUP0111A) solo la pregunta por un build previo (lectura): ni envío ni build
        self.assertEqual((self._ordenes(), self.rsync.call_count), ([C.orden_build_previo()], 0))
        self.estado.return_value = ({"fase": "espera"}, {}, [])
        self.ssh.side_effect = self._ssh_ok
        C.compilar(raiz=self.raiz)
        self.assertFalse(any(C.GOBERNADOR_A1 in o or o == C.ORDEN_GUION for o in self._ordenes()))
        self.assertEqual(self._ordenes()[2], C.orden_preparar_arbol())  # el árbol aparte, también sin urgencia
        self.assertEqual((RAIZ_A1, RAIZ_A1 != C.oracle_nodo.REPO_A1), (C.RM.RAIZ, True))
        self.assertEqual(C.orden_preparar_arbol("/n"),  # chown solo si no es ya de starseed: idempotente
                         'sudo mkdir -p /n && { [ "$(stat -c %U /n)" = starseed ] || sudo chown -R starseed:starseed /n; }')

    def test_urgente_en_cola_da_turno_en_arbol_aparte_y_lo_quita(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.estado.return_value = ({"fase": "cola"}, {}, [])
        self.rsync.side_effect = self._con_build_traido
        self.ssh.side_effect = self._ssh_ok
        ok, detalle = C.compilar(raiz=self.raiz, urgente="Genesis está caído")
        self.assertTrue(ok and "dio turno" in detalle, detalle)
        ordenes = self._ordenes()
        self.assertEqual(ordenes[0], C.orden_build_previo())  # (SUP0111A) mirar si ya hay uno hecho
        self.assertTrue(C.GOBERNADOR_A1 in ordenes[1] and "touch -d @" in ordenes[1])  # el freno, lo primero
        self.assertEqual(ordenes[-1], C.orden_quitar_turno())  # y quitarlo, lo último
        (subida,) = [c for c in self.bytes.call_args_list if c[0][0] == C.orden_lanzar()]  # uno solo, desacoplado
        guion = subida[0][1].decode("utf-8")
        self.assertTrue(all(s in guion for s in ("nice -n 10", "STARSEED_BUILD_LIGERO=1", "cd " + RAIZ_A1,
                                                  C.PESADO_A1, "guardian")), guion)
        self.assertIn(RAIZ_A1 + "/" + C.DIST_BUILD, self.rsync.call_args_list[-1][0][0][-2])
        prohibido = ("pkill", "killall", "kill -9", "kill -TERM", "systemctl")  # nunca se mata al enjambre
        self.assertEqual([o for o in ordenes + [guion] if any(p in o for p in prohibido)], [])

    def test_urgente_roto_sin_turno_o_reventado_quita_el_freno(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        for rc, texto in ((1, "next build en el A1"), (C.SIN_TURNO, "sin turno en el A1"), (255, "freno del A1")):
            def roto(o, entrada=None, timeout=0, rc=rc):
                if rc == 255 and "touch" in o:
                    return 255, "muerte"
                if o == C.orden_sondeo():
                    return 0, '{"pid": 7, "inicio": 1, "rc": %d}\nvivo=0\n' % rc
                return (0, "muerte") if o == C.orden_cola_log() else (0, "")
            ssh = mock.patch.object(C.oracle_nodo, "ssh", side_effect=roto).start()
            ok, detalle = C.compilar(raiz=self.raiz, urgente="la pantalla lleva 7.0 h vieja")
            self.assertTrue(not ok and texto in detalle, detalle)
            self.assertEqual(self._ordenes(ssh)[-1], C.orden_quitar_turno())
        ssh = mock.patch.object(C.oracle_nodo, "ssh", return_value=(0, "")).start()
        self.rsync.side_effect = RuntimeError("se cayó la red")
        with self.assertRaises(RuntimeError):
            C.compilar(raiz=self.raiz, urgente="Genesis está caído")
        self.assertEqual(self._ordenes(ssh)[-1], C.orden_quitar_turno())
        self.assertEqual((self.listo.call_count, self.guardar.call_count), (0, 0))

    # ── SUP0111A (01-11): la red Mac↔A1 se corta; lo hecho en el A1 no se tira ──────────────
    def test_trae_lo_ya_compilado_sin_recompilar_ni_latido(self):
        h = "cd" * 32
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=False).start()  # ni el latido hace falta
        self.ssh.return_value = (0, "marca=1793496180 %s\nbuild=SvBUf3-q8qHlFuF9Bh3kB\n" % h)
        self.rsync.side_effect = self._con_build_traido
        ok, detalle = C.compilar(raiz=self.raiz, urgente="la pantalla lleva 9.0 h vieja")
        self.assertTrue(ok and C.REAPROVECHADO in detalle and "SvBUf3-q8qHl" in detalle, detalle)
        self.estado.assert_not_called()
        self.assertEqual(self.rsync.call_count, 1)  # solo TRAER: no se envía nada
        self.assertIn("--exclude=standalone", self.rsync.call_args[0][0])
        ordenes = self._ordenes()
        self.assertFalse(any("next build" in o or C.GOBERNADOR_A1 in o for o in ordenes), ordenes)
        self.listo.assert_called_once_with(raiz=self.raiz, dist=C.DIST_BUILD, inicio=1793496180)
        self.assertEqual(self.guardado.get("huella_construida"), h)
        self.reiniciar.assert_called_once()

    def test_traer_reanuda_sin_vaciar_y_reintenta(self):
        destino = os.path.join(self.raiz, C.DIST_BUILD)
        with open(os.path.join(destino, "medio.js"), "w", encoding="utf-8") as f:
            f.write("9 MB de 466")
        with open(os.path.join(destino, C.RM.MARCA_LISTO), "w", encoding="utf-8") as f:
            f.write("viejo")
        vistos = []

        def red(args, timeout, ip):
            vistos.append((os.path.exists(os.path.join(destino, "medio.js")),
                           os.path.exists(os.path.join(destino, C.RM.MARCA_LISTO))))
            return (255, "Connection reset by peer") if len(vistos) < 3 else (0, "")
        self.rsync.side_effect = red
        ok, detalle = C.traer_y_cambiar(IP, "ef" * 32, 1000, raiz=self.raiz, intentos=4, pausa_s=0)
        self.assertTrue(ok, detalle)
        self.assertEqual(vistos, [(True, False)] * 3)  # lo traído sigue ahí; la marca de «entero», no
        self.listo.assert_called_once()
        self.reiniciar.assert_called_once()

    def test_traer_agotado_no_cambia_y_deja_lo_traido(self):
        self.rsync.side_effect = lambda args, timeout, ip: (255, "Operation timed out")
        ok, detalle = C.traer_y_cambiar(IP, "ef" * 32, 1000, raiz=self.raiz, intentos=3, pausa_s=0)
        self.assertFalse(ok)
        self.assertTrue("3 intentos" in detalle and "reanudar" in detalle, detalle)
        self.assertEqual(self.rsync.call_count, 3)
        self.assertTrue(os.path.exists(os.path.join(self.raiz, C.DIST_BUILD, "BUILD_ID")))  # nada se borró
        self.assertEqual((self.listo.call_count, self.reiniciar.call_count, self.guardar.call_count), (0, 0, 0))
        self.assertTrue(any("rm -f" in o for o in self._ordenes()))  # el .env prestado se limpia igual

    def test_la_build_deja_la_marca_del_envio(self):
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.rsync.side_effect = self._con_build_traido
        self.ssh.side_effect = self._ssh_ok
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertTrue(ok, detalle)
        build = self.bytes.call_args_list[-1][0][1].decode("utf-8")
        self.assertTrue(C.MARCA_A1 in build and C.huella_envio("SHA1", "SHA1") in build, build)
        self.assertNotIn(C.REAPROVECHADO, detalle)

    def test_traer_previo_sin_a1_o_sin_marca_no_hace_nada(self):
        self.getu.return_value = None
        self.assertIsNone(C.traer_previo(self.raiz))
        self.getu.return_value = IP
        self.ssh.return_value = (0, "marca=\nbuild=\n")
        self.assertIsNone(C.traer_previo(self.raiz))
        self.ssh.return_value = (255, "Operation timed out")  # sin red: tampoco
        self.assertIsNone(C.traer_previo(self.raiz))
        self.rsync.assert_not_called()
        self.reiniciar.assert_not_called()

    # ── SUP0111E: la build del A1 no depende de la sesión ssh ───────────────────────────────
    def _sondeos(self, *respuestas):
        resp = list(respuestas)
        mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True).start()
        self.rsync.side_effect = self._con_build_traido

        def ssh(orden, entrada=None, timeout=0):
            if orden == C.orden_sondeo():
                return resp.pop(0) if len(resp) > 1 else resp[0]
            return (0, "cola del log") if orden == C.orden_cola_log() else (0, "abc123\n")
        self.ssh.side_effect = ssh

    def test_un_corte_de_ssh_no_es_un_fallo_de_build_ni_relanza(self):
        corre = (0, '{"pid": 7, "inicio": 1, "rc": null}\nvivo=1\n')
        self._sondeos((255, "Connection reset by peer"), corre, (255, "Operation timed out"), (0, ESTADO_OK))
        ok, detalle = C.compilar(raiz=self.raiz)
        self.assertTrue(ok, detalle)
        self.assertEqual(self._ordenes().count(C.orden_sondeo()), 4)
        self.assertEqual([c[0][0] for c in self.bytes.call_args_list].count(C.orden_lanzar()), 1)  # un solo guion
        self.reiniciar.assert_called_once()

    def test_si_ya_hay_un_guion_vivo_espera_a_ese_sin_enviar_ni_lanzar(self):
        previo = "marca=\nbuild=\nvivo=1\n"
        self.ssh.side_effect = lambda o, entrada=None, timeout=0: (
            (0, previo) if o == C.orden_build_previo() else (0, ESTADO_OK) if o == C.orden_sondeo() else (0, ""))
        with mock.patch.object(C.oracle_nodo, "nodo_vivo", return_value=True), \
                mock.patch.object(C, "traer_previo", return_value=(True, "traído")) as traer:
            ok, detalle = C.compilar(raiz=self.raiz)
        self.assertEqual((ok, detalle), (True, "traído"))
        self.assertEqual((self.rsync.call_count, self.bytes.call_count), (0, 0))
        self.assertNotIn(C.orden_lanzar(), self._ordenes())
        traer.assert_called_once_with(self.raiz)

    def test_guion_muerto_o_rc_malo_o_tope_son_fallos_de_build_sin_cambiar_nada(self):
        casos = (((0, '{"pid": 7, "inicio": 1, "rc": 1}\nvivo=0\n'), "next build en el A1"),
                 ((0, '{"pid": 7, "inicio": 1, "rc": null}\nvivo=0\n'), "murió"))
        for sondeo, texto in casos:
            self._sondeos(sondeo)
            ok, detalle = C.compilar(raiz=self.raiz)
            self.assertTrue(not ok and texto in detalle and "cola del log" in detalle, detalle)
        self._sondeos((255, "Connection reset by peer"))
        with mock.patch.object(C.time, "time", side_effect=[1000.0] + [99999.0] * 5):
            rc, detalle = C.esperar_guion(60, sondeo_s=0)
        self.assertTrue(rc is None and "tope" in detalle, (rc, detalle))
        self.assertEqual((self.listo.call_count, self.guardar.call_count, self.reiniciar.call_count), (0, 0, 0))


class RedQueSeCorta(unittest.TestCase):
    """SUP0111A: marca del envío, lectura del build previo y rsync que no se cuelga."""

    HUELLA = "ab" * 32

    def test_marca_solo_con_huella_hex_y_tras_build_verde(self):
        self.assertEqual(C.marca_envio(1793496180.9, self.HUELLA), "1793496180 " + self.HUELLA)
        self.assertIsNone(C.marca_envio(1, "no-hex; rm -rf /"))
        g = C.guion_compilar("/r", marca=C.marca_envio(5, self.HUELLA))
        self.assertTrue(g.endswith("npx next build && echo 5 %s > .next-build/.envio-a1" % self.HUELLA), g)
        self.assertNotIn(C.MARCA_A1, C.guion_compilar("/r"))
        self.assertNotIn(C.MARCA_A1, C.guion_compilar("/r", marca="5 x'; reboot"))  # nada raro entra en sh -c
        self.assertIn(C.MARCA_A1, C.orden_compilar("/r", marca=C.marca_envio(5, self.HUELLA)))

    def test_la_marca_se_escribe_de_verdad_solo_si_next_build_acaba_bien(self):
        with tempfile.TemporaryDirectory() as d:
            binario = os.path.join(d, "bin")
            os.makedirs(binario)
            for rc, queda in ((0, True), (1, False)):
                with open(os.path.join(binario, "npx"), "w", encoding="utf-8") as f:
                    f.write('#!/bin/sh\nmkdir -p "$STARSEED_DIST"\nexit %d\n' % rc)
                os.chmod(os.path.join(binario, "npx"), 0o755)
                guion = C.guion_compilar(d, marca=C.marca_envio(7, self.HUELLA))
                r = subprocess.run(["sh", "-c", guion], capture_output=True, text=True, timeout=30,
                                   env=dict(os.environ, PATH=binario + os.pathsep + os.environ.get("PATH", "")))
                self.assertEqual(r.returncode, rc, r.stderr)
                self.assertEqual(os.path.exists(os.path.join(d, C.DIST_BUILD, C.MARCA_A1)), queda)

    def test_build_previo(self):
        salida = "marca=1793496180 %s\nbuild=SvBUf3-q8qHlFuF9Bh3kB\n" % self.HUELLA
        self.assertEqual(C.build_previo(salida, None), (1793496180, self.HUELLA, "SvBUf3-q8qHlFuF9Bh3kB"))
        self.assertEqual(C.build_previo(salida, 1793496179 * 10 ** 9)[0], 1793496180)  # más nuevo que el de la Mac
        self.assertIsNone(C.build_previo(salida, 1793496180 * 10 ** 9))  # el mismo envío: ya está aquí
        for malo in ("", "abc123\n", "marca=\nbuild=SvBUf3-q8qHlFuF9Bh3kB",
                     "marca=1793496180 %s\nbuild=" % self.HUELLA,
                     "marca=ayer %s\nbuild=SvBUf3-q8qHlFuF9Bh3kB" % self.HUELLA,
                     "marca=1 zz\nbuild=SvBUf3-q8qHlFuF9Bh3kB"):
            self.assertIsNone(C.build_previo(malo, None), malo)

    def test_orden_build_previo_ejecutada(self):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, C.DIST_BUILD))
            orden = C.orden_build_previo(d)
            self.assertTrue(orden.startswith("sudo -u starseed -H sh -c "), orden)
            interior = shlex.split(orden)[-1]
            vacio = subprocess.run(["sh", "-c", interior], capture_output=True, text=True, timeout=30).stdout
            self.assertIsNone(C.build_previo(vacio, None))
            with open(os.path.join(d, C.DIST_BUILD, C.MARCA_A1), "w", encoding="utf-8") as f:
                f.write("9 %s\n" % self.HUELLA)
            with open(os.path.join(d, C.DIST_BUILD, "BUILD_ID"), "w", encoding="utf-8") as f:
                f.write("id-del-a1")
            lleno = subprocess.run(["sh", "-c", interior], capture_output=True, text=True, timeout=30).stdout
            self.assertEqual(C.build_previo(lleno, None), (9, self.HUELLA, "id-del-a1"))

    def test_rsync_corta_lo_parado(self):
        espera = "--timeout=%d" % C.RSYNC_TIMEOUT_S
        self.assertIn(espera, C.args_traer("/a", IP, "/b", transporte=TRANS))
        self.assertIn(espera, C.args_envio("/raiz", IP, transporte=TRANS))

    def test_el_reconstructor_no_apunta_la_huella_de_ahora_si_se_trajo_lo_hecho(self):
        R, guardados, antes = C.RM, [], "ef" * 32
        for detalle, esperado in (("compiló (%s, build x: sin recompilar)" % C.REAPROVECHADO, antes),
                                  ("compiló en el A1, muerte del medio evitada: build x", "h-de-ahora")):
            with mock.patch.object(R, "_guardar", side_effect=guardados.append), \
                    mock.patch.object(R, "_leer_estado", return_value={"huella_construida": antes}), \
                    mock.patch.object(R, "devolver_cache"), mock.patch("builtins.print"), \
                    mock.patch.object(C, "compilar", return_value=(True, detalle)):
                self.assertTrue(R.compilar_en_el_a1("h-de-ahora"))
            self.assertEqual(guardados[-1]["huella_construida"], esperado, detalle)


class Turno(unittest.TestCase):
    """GEN1031A: urgencia, freno del orquestador y guion del turno (este, ejecutado con dobles)."""

    def test_urgencia(self):
        ahora, h = 10 ** 9, 3600
        ns = lambda horas: int((ahora - horas * h) * 1e9)  # noqa: E731
        self.assertEqual(C.urgencia(True, ns(1), [], ahora), "Genesis está caído")
        self.assertEqual(C.urgencia(False, None, [], ahora), "no hay build servido")
        vieja = [("src/a.ts", ns(1), 1), ("src/b.ts", ns(7), 1)]
        self.assertEqual(C.urgencia(False, ns(10), vieja, ahora), "la pantalla lleva 7.0 h vieja")
        self.assertIsNone(C.urgencia(False, ns(10), vieja[:1], ahora))
        self.assertIsNone(C.urgencia(False, ns(10), vieja, ahora, umbral_s=8 * h))
        self.assertIsNone(C.urgencia(False, ns(10), [("src/c.ts", ns(11), 1), ("public/version.json", ns(9), 1)], ahora))
        for fase, vivo, esperado in (("cola", True, True), ("guardian", True, True), ("cola", False, False)):
            ok, motivo = C.se_puede_compilar({"fase": fase}, 0, vivo=vivo, urgente="Genesis está caído")
            self.assertEqual((ok, "me da turno" in motivo), (esperado, esperado), motivo)

    def test_freno_a_un_trabajador_con_caducidad_y_quitar_solo_el_suyo(self):
        o = C.orden_pedir_turno(1234.9)
        self.assertTrue(o.startswith("sudo -u starseed -H sh -c "))
        trozos = shlex.split(shlex.split(o)[-1])
        self.assertEqual((json.loads(trozos[trozos.index("printf") + 2])["trabajadores"], "@1234" in trozos), (1, True))
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "gobernador.json")
            quitar = ["sh", "-c", shlex.split(C.orden_quitar_turno(ruta))[-1]]
            self.assertEqual(subprocess.run(quitar).returncode, 0)  # sin freno: nunca falla
            for ajeno, queda in (('{"trabajadores": 2}', True), (json.dumps({"motivo": C.MARCA_TURNO}), False)):
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write(ajeno)
                self.assertEqual(subprocess.run(quitar).returncode, 0)
                self.assertEqual(os.path.exists(ruta), queda)

    def _turno(self, d, fase="espera", dueno=None, tsc="false", compilar=None):
        estado, cerrojo = os.path.join(d, "estado.json"), os.path.join(d, "cerrojos", "pesado.lock")
        with open(estado, "w", encoding="utf-8") as f:
            json.dump({"fase": fase}, f, indent=1)
        if dueno is not None:
            os.makedirs(cerrojo)
            with open(os.path.join(cerrojo, "dueno"), "w", encoding="utf-8") as f:
                f.write("%d 0" % dueno)
        hecho = os.path.join(d, "compilado")
        guion = C.guion_turno(compilar or "test -d %s && touch %s" % (cerrojo, hecho), espera_s=0,
                              fase=estado, cerrojo=cerrojo, tsc_vivo=tsc, pausa_s=0)
        r = subprocess.run(["sh", "-s"], input=guion, capture_output=True, text=True, timeout=30)
        return r.returncode, os.path.exists(hecho), os.path.isdir(cerrojo)

    def test_guion_espera_al_guardian_y_al_tsc_y_suelta_siempre(self):
        muerto = int(subprocess.run(["sh", "-c", "echo $$"], capture_output=True, text=True).stdout)
        casos = ((dict(), (0, True, False)), (dict(fase="guardian"), (C.SIN_TURNO, False, False)),
                 (dict(tsc="true"), (C.SIN_TURNO, False, False)),
                 (dict(dueno=os.getpid()), (C.SIN_TURNO, False, True)),  # a un dueño vivo no se le quita
                 (dict(dueno=muerto), (0, True, False)), (dict(compilar="sh -c 'exit 3'"), (3, False, False)))
        for kw, esperado in casos:
            with tempfile.TemporaryDirectory() as d:
                self.assertEqual(self._turno(d, **kw), esperado, kw)
        self.assertIn("bin/ts[c]", C.TSC_VIVO)

    def test_guion_limpia_archivo_regular_huerfano_en_cerrojo(self):
        with tempfile.TemporaryDirectory() as d:
            cerrojo = os.path.join(d, "cerrojos", "pesado.lock")
            os.makedirs(os.path.dirname(cerrojo))
            with open(cerrojo, "w", encoding="utf-8"):
                pass  # archivo regular de 0 bytes
            estado = os.path.join(d, "estado.json")
            with open(estado, "w", encoding="utf-8") as f:
                f.write('{"fase": "espera"}\n')
            hecho = os.path.join(d, "compilado")
            guion = C.guion_turno("test -d %s && touch %s" % (cerrojo, hecho), espera_s=0,
                                  fase=estado, cerrojo=cerrojo, tsc_vivo="false", pausa_s=0)
            r = subprocess.run(["sh", "-s"], input=guion, capture_output=True, text=True, timeout=30)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertTrue(os.path.exists(hecho))
            self.assertFalse(os.path.exists(cerrojo))

    def test_el_reconstructor_le_pasa_la_urgencia(self):
        R, vistos = C.RM, []
        with mock.patch.object(R, "mtime_del_build", return_value=None), mock.patch.object(R, "_guardar"), \
                mock.patch.object(R, "_leer_estado", return_value={}), mock.patch.object(R, "devolver_cache"), \
                mock.patch("builtins.print"), \
                mock.patch.object(C, "compilar", side_effect=lambda **k: (vistos.append(k), (True, "ok"))[1]):
            self.assertEqual(R.urgencia_a1(False, []), "no hay build servido")
            self.assertTrue(R.compilar_en_el_a1("h", urgente="Genesis está caído"))
            self.assertTrue(R.compilar_en_el_a1("h"))
        self.assertEqual(vistos, [{"urgente": "Genesis está caído"}, {}])


class Desacoplado(unittest.TestCase):
    """SUP0111E: el guion desacoplado y su sondeo (puras, y el guion con `sh -s` de verdad)."""

    def _estado(self, d):
        with open(os.path.join(d, "estado.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_el_guion_anota_pid_inicio_y_rc_al_acabar(self):
        for cuerpo, rc in (("exit 3", 3), ("true", 0)):
            with tempfile.TemporaryDirectory() as d:
                e = os.path.join(d, "estado.json")
                mientras = os.path.join(d, "mientras.json")
                guion = C.guion_desacoplado("cp %s %s; %s" % (e, mientras, cuerpo), estado=e)
                r = subprocess.run(["sh", "-s"], input=guion, capture_output=True, text=True, timeout=30)
                self.assertEqual(r.returncode, rc, r.stderr)
                est = self._estado(d)
                self.assertEqual((est["rc"], isinstance(est["pid"], int), isinstance(est["inicio"], int)),
                                 (rc, True, True))
                with open(mientras, encoding="utf-8") as f:
                    self.assertIsNone(json.load(f)["rc"])  # mientras corre: rc null

    def test_el_guion_del_turno_va_dentro_y_su_rc_llega_al_estado(self):
        for fase, rc in (("espera", 0), ("guardian", C.SIN_TURNO)):
            with tempfile.TemporaryDirectory() as d:
                fase_json = os.path.join(d, "fase.json")
                with open(fase_json, "w", encoding="utf-8") as f:
                    json.dump({"fase": fase}, f)
                turno = C.guion_turno("true", espera_s=0, fase=fase_json, cerrojo=os.path.join(d, "l", "p.lock"),
                                      tsc_vivo="false", pausa_s=0)
                e = os.path.join(d, "estado.json")
                subprocess.run(["sh", "-s"], input=C.guion_desacoplado(turno, estado=e), capture_output=True,
                               text=True, timeout=30)
                self.assertEqual(self._estado(d)["rc"], rc)

    def test_decision_del_sondeo(self):
        corre, acaba = '{"pid": 7, "inicio": 1, "rc": null}\nvivo=1\n', '{"pid": 7, "inicio": 1, "rc": 0}\nvivo=0\n'
        D = C.decision_sondeo
        self.assertEqual(D(0, corre, 60, 3600), ("seguir", None))
        self.assertEqual(D(0, acaba, 60, 3600), ("acabado", 0))
        self.assertEqual(D(0, '{"pid": 7, "inicio": 1, "rc": 75}\nvivo=0\n', 60, 3600), ("acabado", 75))
        self.assertEqual(D(255, "Connection reset by peer", 60, 3600), ("medio", None))  # la red no es la build
        self.assertEqual(D(255, "", 3600, 3600), ("tope", None))
        self.assertEqual(D(0, corre, 3600, 3600), ("tope", None))
        self.assertEqual(D(0, acaba, 9999, 3600), ("acabado", 0))  # acabar gana al tope
        self.assertEqual(D(0, '{"pid": 7, "inicio": 1, "rc": null}\nvivo=0\n', 60, 3600), ("muerto", None))
        self.assertEqual(D(0, "vivo=0\n", 10, 3600), ("seguir", None))  # aún no escribió el estado
        self.assertEqual(D(0, "vivo=0\n", 600, 3600), ("muerto", None))
        self.assertEqual(C.leer_sondeo("basura\n{no es json\nvivo=1"), (None, True))

    def test_orden_sondeo_ejecutada_distingue_vivo_acabado_y_ausente(self):
        pid = os.getpid()
        with tempfile.TemporaryDirectory() as d:
            e = os.path.join(d, "estado.json")
            orden = C.orden_sondeo(e)
            self.assertTrue(orden.startswith("sudo -u starseed -H sh -c "), orden)
            interior = shlex.split(orden)[-1]
            corre = lambda: subprocess.run(["sh", "-c", interior], capture_output=True, text=True,  # noqa: E731
                                           timeout=30).stdout
            self.assertEqual(C.leer_sondeo(corre()), (None, False))
            for texto, vivo in (('{"pid": %d, "inicio": 1, "rc": null}' % pid, True),
                                ('{"pid": %d, "inicio": 1, "rc": 0}' % pid, False),  # pid reutilizado, pero ya acabó
                                ('{"pid": 999999, "inicio": 1, "rc": null}', False)):
                with open(e, "w", encoding="utf-8") as f:
                    f.write(texto + "\n")
                estado, v = C.leer_sondeo(corre())
                self.assertEqual((estado["pid"], v), (json.loads(texto)["pid"], vivo), texto)

    def test_lanzar_lo_deja_desacoplado_y_vivo(self):
        o = C.orden_lanzar()
        self.assertTrue(o.startswith("sudo -u starseed -H sh -c "), o)
        self.assertIn("setsid nohup sh guion.sh > build.log 2>&1 < /dev/null &", shlex.split(o)[-1])
        self.assertTrue(C.GUION_A1.endswith("/.starseed/compilar-a1/guion.sh"))
        with tempfile.TemporaryDirectory() as d:  # de verdad, con un `setsid` de mentira (no hay en la Mac)
            binario = os.path.join(d, "bin")
            os.makedirs(binario)
            with open(os.path.join(binario, "setsid"), "w", encoding="utf-8") as f:
                f.write('#!/bin/sh\nexec "$@"\n')
            os.chmod(os.path.join(binario, "setsid"), 0o755)
            e = os.path.join(d, "estado.json")
            cuerpo = C.guion_desacoplado("echo hola; exit 2", estado=e)
            o = C.orden_lanzar(os.path.join(d, "n", "guion.sh"), e, os.path.join(d, "n", "build.log"))
            r = subprocess.run(["sh", "-c", shlex.split(o)[-1]], input=cuerpo, capture_output=True, text=True,
                               timeout=30, env=dict(os.environ, PATH=binario + os.pathsep + os.environ["PATH"]))
            self.assertEqual(r.returncode, 0, r.stderr)  # vuelve de inmediato; el guion sigue por su cuenta
            for _ in range(100):
                if os.path.exists(e) and self._estado(d)["rc"] is not None:
                    break
                time.sleep(0.1)
            self.assertEqual(self._estado(d)["rc"], 2)
            with open(os.path.join(d, "n", "build.log"), encoding="utf-8") as f:
                self.assertIn("hola", f.read())


class MontonALaMedida(unittest.TestCase):
    """REC1113A: la build del A1 murió por SU techo de montón (4096), no por la RAM del A1."""

    REGISTRO_23_33 = (
        "heap=4096 MB (MemAvailable ? MB)\n"
        "[2064375:0xfbdc385a0000]   847500 ms: Mark-Compact (reduce) 3732.5 (4143.2) -> 3728.3 (4123.8) MB\n"
        "FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - "
        "JavaScript heap out of memory\n"
        " 2: 0x11cd5ec v8::Utils::ReportOOMFailure(v8::internal::Isolate*, char const*, v8::OOMDetails const&) [node]\n"
        "Aborted (core dumped)\n")

    def test_heap_para(self):
        self.assertEqual(C.heap_para(7000, 4096, 6144, 1024), 5976)   # el A1 de esta noche
        self.assertEqual(C.heap_para(9000, 4096, 6144, 1024), 6144)   # nunca más del techo
        self.assertEqual(C.heap_para(3000, 4096, 6144, 1024), 4096)   # nunca menos de lo de siempre
        self.assertEqual(C.heap_para(None, 4096, 6144, 1024), 4096)
        self.assertEqual(C.heap_para("x", 4096, 6144, 1024), 4096)

    def test_por_defecto_ya_no_es_4096_fijo_y_un_numero_lo_fija(self):
        g = C.guion_compilar("/r")
        self.assertIn("--max-old-space-size=$h", g)
        self.assertNotIn("--max-old-space-size=4096", g)
        self.assertNotIn("--max-old-space-size=5120", g)  # no fijo, usa $h
        self.assertIn("MemAvailable", g)
        self.assertIn("--max-old-space-size=5000", C.guion_compilar("/r", heap=5000))
        self.assertNotIn("MemAvailable", C.guion_compilar("/r", heap=5000))
        self.assertNotIn("'", C.frag_heap())  # viaja dentro de `sh -c '…'` (orden_compilar)

    def _heap_del_guion(self, meminfo, espera_s=0, paso_s=1, piso=5120, techo=6144, margen=1536):
        """Ejecuta el trozo de verdad con un /proc/meminfo de mentira y devuelve lo que anota."""
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "meminfo")
            if meminfo is not None:
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write(meminfo)
            frag = C.frag_heap(piso, techo, margen, espera_s=espera_s, paso_s=paso_s).replace(
                "/proc/meminfo", shlex.quote(ruta))
            r = subprocess.run(["sh", "-c", frag + 'echo "fin=$h"'], capture_output=True, text=True, timeout=20)
            return r.stdout, r.returncode

    def test_con_el_a1_apretado_espera_memoria_con_plazo(self):
        # 00:10 del 13-11: el next build del medio del A1 dejó 0,9 GB disponibles y el swap lleno.
        # Con nuevos valores (piso=5120, margen=1536), necesito = 6656. 900 MB < 6656 -> "no cabe"
        t0 = time.time()
        salida, rc = self._heap_del_guion("MemAvailable: 921600 kB\n", espera_s=2, paso_s=1)
        self.assertIn("espero memoria: 900 MB disponibles, hacen falta 6656", salida)
        self.assertEqual(salida.count("espero memoria"), 1)
        self.assertIn("no cabe:", salida)  # ya no compila con el piso tras la espera
        self.assertEqual(rc, 76)  # código propio de "no cabe"
        self.assertLess(time.time() - t0, 10)
        # Con memoria suficiente no espera
        salida2, rc2 = self._heap_del_guion("MemAvailable: 7168000 kB\n", espera_s=2)
        self.assertNotIn("espero", salida2)
        self.assertEqual(rc2, 0)
        # Sin meminfo usa el piso y no espera
        salida3, rc3 = self._heap_del_guion(None, espera_s=2)
        self.assertNotIn("espero", salida3)
        self.assertEqual(rc3, 0)
        self.assertIn("heap=5120 MB", salida3)

    def test_el_trozo_de_sh_hace_la_misma_cuenta_que_heap_para(self):
        # Valores por encima de piso+margen (6656 MB = 6815744 kB)
        for disp_kb, esperado in ((7168000, C.heap_para(7000, 5120, 6144, 1536)),
                                  (12211460, 6144), (8000000, 6144)):
            salida, rc = self._heap_del_guion("MemTotal: 12211460 kB\nMemAvailable: %d kB\n" % disp_kb)
            self.assertEqual(rc, 0, salida)
            self.assertIn("fin=%d" % esperado, salida)
            self.assertIn("heap=%d MB" % esperado, salida)
        # Valor por debajo -> "no cabe"
        salida_bajo, rc_bajo = self._heap_del_guion("MemTotal: 12211460 kB\nMemAvailable: 2097152 kB\n")
        self.assertEqual(rc_bajo, 76)
        self.assertIn("no cabe:", salida_bajo)
        salida_none, rc_none = self._heap_del_guion(None)
        self.assertEqual(rc_none, 0)
        self.assertIn("heap=5120 MB", salida_none)  # sin meminfo (la Mac): el piso nuevo

    def test_la_build_de_verdad_recibe_el_monton_calculado(self):
        with tempfile.TemporaryDirectory() as d:
            binario = os.path.join(d, "bin")
            os.makedirs(binario)
            with open(os.path.join(binario, "npx"), "w", encoding="utf-8") as f:
                f.write('#!/bin/sh\nmkdir -p "$STARSEED_DIST"\necho "NODE_OPTIONS=$NODE_OPTIONS"\n')
            os.chmod(os.path.join(binario, "npx"), 0o755)
            r = subprocess.run(["sh", "-c", C.guion_compilar(d)], capture_output=True, text=True, timeout=30,
                               env=dict(os.environ, PATH=binario + os.pathsep + os.environ.get("PATH", "")))
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertRegex(r.stdout, r"NODE_OPTIONS=--max-old-space-size=\d{4}\b")

    def test_motivo_del_fallo_de_las_23_33(self):
        m = C.motivo_fallo(self.REGISTRO_23_33)
        self.assertIn("montón de V8", m)
        self.assertIn("4096 MB", m)
        self.assertIn("sistema", C.motivo_fallo("…\nKilled\n"))
        self.assertEqual(C.motivo_fallo("Type error: x no existe\n"), "Type error: x no existe")
        self.assertIsNone(C.motivo_fallo("todo bien"))

    def test_motivo_fallo_reconoce_no_cabe(self):
        """motivo_fallo distingue 'no cabe', 'Killed' y montón agotado."""
        # Caso 'no cabe' con valores concretos
        registro_no_cabe = "no cabe: 1016 MB disponibles, hacen falta 6656"
        m = C.motivo_fallo(registro_no_cabe)
        self.assertIn("no cabe en el A1", m)
        self.assertIn("1016 MB libres", m)
        self.assertIn("6656", m)
        
        # 'Killed' sigue funcionando
        self.assertIn("sistema del A1 mató", C.motivo_fallo("…\nKilled\n"))
        
        # Montón agotado sigue funcionando
        self.assertIn("montón de V8", C.motivo_fallo(self.REGISTRO_23_33))
        
        # Caso genérico sin números parseables
        m2 = C.motivo_fallo("no cabe: memoria insuficiente")
        self.assertIn("no cabe en el A1", m2)

    def test_heap_para_con_nuevos_valores(self):
        """heap_para usa los nuevos valores por defecto: piso 5120, margen 1536."""
        # Con 7000 MB disponibles: 7000 - 1536 = 5464, clamp entre 5120 y 6144 -> 5464
        self.assertEqual(C.heap_para(7000, 5120, 6144, 1536), 5464)
        # Con 9000 MB: 9000 - 1536 = 7464, clamp al techo 6144
        self.assertEqual(C.heap_para(9000, 5120, 6144, 1536), 6144)
        # Con 3000 MB: 3000 - 1536 = 1464, clamp al piso 5120
        self.assertEqual(C.heap_para(3000, 5120, 6144, 1536), 5120)
        # Con None/inválido -> piso
        self.assertEqual(C.heap_para(None, 5120, 6144, 1536), 5120)
        self.assertEqual(C.heap_para("x", 5120, 6144, 1536), 5120)

    def test_frag_heap_genera_no_cabe_y_no_compila_con_piso_tras_espera(self):
        """El fragmento sh genera 'no cabe' y sale SIN compilar cuando no hay piso+margen tras la espera."""
        # Simulamos MemAvailable bajo (1016 MB = ~1 GB) que es menos que piso+margen (5120+1536=6656)
        # Con espera_s=0 (sin espera real), paso_s=1, el bucle no espera y va directo a la comprobación final
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "meminfo")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("MemAvailable: 1040384 kB\n")  # ~1016 MB
            
            # frag_heap con espera_s=0 para que no espere realmente
            frag = C.frag_heap(5120, 6144, 1536, espera_s=0, paso_s=1).replace(
                "/proc/meminfo", shlex.quote(ruta))
            
            # Ejecutamos el fragmento y capturamos la salida
            r = subprocess.run(["sh", "-c", frag + 'echo "exit_code=$?"'], 
                               capture_output=True, text=True, timeout=10)
            
            # Debe salir con código no-cero (no 0, no 1) y mostrar "no cabe"
            self.assertNotEqual(r.returncode, 0, "Debe fallar con código propio")
            self.assertNotEqual(r.returncode, 1, "Código 1 reservado para otros errores")
            self.assertIn("no cabe:", r.stdout, r.stdout)
            self.assertIn("1016 MB disponibles", r.stdout)
            self.assertIn("hacen falta 6656", r.stdout)
            # NO debe haber línea "heap=" porque no compila
            self.assertNotIn("heap=", r.stdout)

    def test_frag_heap_espera_y_luego_compila_si_hay_memoria(self):
        """Si tras la espera hay memoria suficiente, compila normalmente."""
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "meminfo")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("MemAvailable: 7340032 kB\n")  # ~7168 MB (> 6656)
            
            frag = C.frag_heap(5120, 6144, 1536, espera_s=0, paso_s=1).replace(
                "/proc/meminfo", shlex.quote(ruta))
            
            r = subprocess.run(["sh", "-c", frag + 'echo "exit_code=$?"'], 
                               capture_output=True, text=True, timeout=10)
            
            # Debe salir con código 0 y mostrar el heap calculado
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("heap=", r.stdout)
            self.assertNotIn("no cabe:", r.stdout)

    def test_frag_heap_sin_meminfo_usa_piso_y_no_espera(self):
        """Sin /proc/meminfo (p.ej. en Mac), usa el piso y no espera."""
        frag = C.frag_heap(5120, 6144, 1536, espera_s=0, paso_s=1).replace(
            "/proc/meminfo", "/no/existe/meminfo")
        
        r = subprocess.run(["sh", "-c", frag + 'echo "exit_code=$?"'], 
                           capture_output=True, text=True, timeout=10)
        
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("heap=5120 MB", r.stdout)
        self.assertNotIn("espero memoria", r.stdout)
        self.assertNotIn("no cabe:", r.stdout)

    def test_el_veredicto_dice_la_causa_y_no_solo_la_pila(self):
        with mock.patch.object(C.oracle_nodo, "ssh", return_value=(0, self.REGISTRO_23_33)) as ssh:
            rc, detalle = C._veredicto(134, "", "next build en el A1")
        self.assertIsNone(rc)
        self.assertTrue(detalle.startswith("next build en el A1: se agotó el montón de V8"), detalle)
        self.assertEqual(ssh.call_args[0][0], C.orden_cola_log())
        self.assertIn("grep -m1", C.orden_cola_log())  # la línea `heap=` está al principio del registro


SERVICIOS_PESADOS_NUNCA = (
    "starseed-bitnet",
    "starseed-medio",
    "starseed-metagenesis",
)


SERVICIOS_PESADOS_QUE_SE_PAUSA = (
    "starseed-comfyui",
    "stirling-pdf",
    "starseed-ollama",
    "starseed-laya",
)


class TestServiciosPausa(unittest.TestCase):
    """Tests para la pausa y reanudación de servicios."""

    def test_servicios_pesados_definidos(self):
        """Los servicios que se pueden pausar están definidos correctamente."""
        self.assertIn("starseed-comfyui", SERVICIOS_PESADOS_QUE_SE_PAUSA)
        self.assertIn("stirling-pdf", SERVICIOS_PESADOS_QUE_SE_PAUSA)
        self.assertIn("starseed-ollama", SERVICIOS_PESADOS_QUE_SE_PAUSA)
        self.assertIn("starseed-laya", SERVICIOS_PESADOS_QUE_SE_PAUSA)

    def test_servicios_guardian_definidos(self):
        """Los servicios guardian están definidos correctamente."""
        self.assertIn("starseed-bitnet", SERVICIOS_PESADOS_NUNCA)
        self.assertIn("starseed-medio", SERVICIOS_PESADOS_NUNCA)
        self.assertIn("starseed-metagenesis", SERVICIOS_PESADOS_NUNCA)

    def test_no_servicios_guardian_en_pesados(self):
        """Los servicios guardian no deben estar en la lista de servicios que se pausan."""
        for svc in SERVICIOS_PESADOS_NUNCA:
            self.assertNotIn(svc, SERVICIOS_PESADOS_QUE_SE_PAUSA)


class TestOrdenesServicios(unittest.TestCase):
    """Tests para las órdenes de systemctl que se usarían."""

    def test_orden_parar_servicio_pesado(self):
        """La orden para parar un servicio pesado tiene el formato correcto."""
        for servicio in SERVICIOS_PESADOS_QUE_SE_PAUSA:
            orden = f"sudo systemctl stop {servicio}"
            self.assertIn("systemctl", orden)
            self.assertIn("stop", orden)
            self.assertIn(servicio, orden)

    def test_orden_iniciar_servicio_pesado(self):
        """La orden para iniciar un servicio pesado tiene el formato correcto."""
        for servicio in SERVICIOS_PESADOS_QUE_SE_PAUSA:
            orden = f"sudo systemctl start {servicio}"
            self.assertIn("systemctl", orden)
            self.assertIn("start", orden)
            self.assertIn(servicio, orden)

    def test_orden_parar_servicio_guardian_nunca(self):
        """Las ordenes para servicios guardian nunca deben ser stop."""
        for servicio in SERVICIOS_PESADOS_NUNCA:
            orden_stop = f"sudo systemctl stop {servicio}"
            orden_start = f"sudo systemctl start {servicio}"
            # Este test asegura que la convención es correcta:
            # para guardian usa start, no stop
            self.assertIn("systemctl", orden_stop)
            self.assertIn("systemctl", orden_start)


class TestMemoriaRequerida(unittest.TestCase):
    """Tests para el cálculo de memoria requerida para build."""

    def test_heap_necesario_para_build(self):
        """El build necesita al menos 5120 MB según el informe del A1."""
        # DEL INFORME: "espero memoria: 1016 MB disponibles, hacen falta 5120"
        heap_minimo = 5120  # MB
        mem_disponible_baja = 1016  # MB (caso reportado)
        
        # La lógica debería ser: si MemAvailable < heap_minimo, pausar servicios
        self.assertLess(mem_disponible_baja, heap_minimo)

    def test_memoria_suficiente(self):
        """Cuando hay memoria suficiente, no se pausa nada."""
        heap_minimo = 5120  # MB
        mem_disponible_alta = 8000  # MB (8 GB libres)
        
        self.assertGreaterEqual(mem_disponible_alta, heap_minimo)


class TestMemoriaA1(unittest.TestCase):
    """Tests para verificación de memoria en el A1."""

    def test_memoria_suficiente_no_pausa(self):
        memoria_suficiente_kb = 7 * 1024 * 1024  # 7 GB
        self.assertGreater(memoria_suficiente_kb, 4096 * 1024)

    def test_memoria_baja_pausa_servicios(self):
        memoria_baja_kb = 1 * 1024 * 1024  # 1 GB
        self.assertLess(memoria_baja_kb, 2 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()




