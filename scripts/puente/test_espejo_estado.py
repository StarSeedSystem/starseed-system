#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import io
import json
import os
import sys
import tarfile
import tempfile
import unittest

sys.path.append(os.path.join(os.path.dirname(__file__)))
import espejo_estado
from espejo_estado import empaquetar, que_copiar

AHORA = 1_800_000_000.0
RECIENTE = AHORA - 3600  # hace una hora
VIEJO = AHORA - 30 * 24 * 3600  # hace un mes


class PruebasSeleccion(unittest.TestCase):
    """qué_copiar: contrato de qué sale de la Mac hacia el espejo."""

    def pares(self, *nombres, mtime=RECIENTE):
        return [(n, mtime) for n in nombres]

    def test_siempre_viajan_los_cuatro_fijos(self):
        sel = que_copiar(self.pares("progreso.json", "progreso.md", "medios.json",
                                    "puntos-control.json", mtime=VIEJO), AHORA)
        self.assertEqual(sel, ["medios.json", "progreso.json", "progreso.md", "puntos-control.json"])

    def test_cola_reciente_viaja_y_cola_vieja_no(self):
        sel = que_copiar(self.pares("cola-viva.json") + [("cola-muerta.json", VIEJO)], AHORA)
        self.assertEqual(sel, ["cola-viva.json"])

    def test_logs_viajan_siempre(self):
        sel = que_copiar(self.pares("ola-1012C.jsonl", "orquestador.log", mtime=VIEJO), AHORA)
        self.assertEqual(sel, ["ola-1012C.jsonl", "orquestador.log"])

    def test_descarta_secretos_y_rutas_raras(self):
        sel = que_copiar(self.pares("cola-x.json", ".env", "env.local", "claves.json",
                                    "../fuera.json", "/absoluto.json", "cola-.git.json"), AHORA)
        self.assertEqual(sel, ["cola-x.json"])

    def test_cola_justo_en_el_corte_viaja(self):
        sel = que_copiar([("cola-borde.json", AHORA - espejo_estado.COLA_VENTANA_S)], AHORA)
        self.assertEqual(sel, ["cola-borde.json"])

    def test_que_copiar_selecciona_correctamente(self):
        listado = self.pares(
            "progreso.json", "progreso.md", "medios.json", "puntos-control.json",
            "cola-1.json", "cola-2.json", "cola-antigua.json",
            "evento1.jsonl", "evento2.jsonl", "log.txt",
        )
        seleccion = que_copiar(listado, AHORA)
        esperados = {
            "progreso.json",
            "progreso.md",
            "medios.json",
            "puntos-control.json",
            "cola-1.json",
            "cola-2.json",
            "cola-antigua.json",
            "evento1.jsonl",
            "evento2.jsonl",
            "log.txt",
        }
        self.assertEqual(set(seleccion), esperados)


class PruebasEmpaquetar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.olas = self.tmp.name
        for nombre, lineas in (("progreso.json", 1), ("cola-a.json", 1), ("ola-x.jsonl", 300)):
            with open(os.path.join(self.olas, nombre), "w", encoding="utf-8") as f:
                if nombre.endswith(".json"):
                    json.dump({"prueba": nombre}, f)
                else:
                    f.write(("línea de %s\n" % nombre) * lineas)

    def tearDown(self):
        self.tmp.cleanup()

    def test_empaquetar_crea_tar_gz(self):
        corte = espejo_estado.LOG_LINEAS
        seleccion = [
            "progreso.json", "progreso.md", "medios.json", "puntos-control.json",
            "cola-1.json", "evento1.jsonl", "log.txt",
        ]
        # Crear los archivos en el setup temporal
        for nombre in seleccion:
            ruta_f = os.path.join(self.olas, nombre)
            with open(ruta_f, "w", encoding="utf-8") as f:
                if nombre.endswith(".json"):
                    json.dump({"test": "data"}, f)
                elif nombre.endswith(".md"):
                    f.write("\n".join(f"linea {i}" for i in range(300)))
                else: # .jsonl or .txt
                    f.write("\n".join(f"linea {i}" for i in range(200)))
        
        with tempfile.TemporaryDirectory() as tmp_dir:
            ruta_tar = empaquetar(seleccion, self.olas, tmp_dir)
            self.assertTrue(os.path.exists(ruta_tar))
            
            extra_dir = os.path.join(tmp_dir, "extra")
            os.makedirs(extra_dir, exist_ok=True)
            
            with tarfile.open(ruta_tar, "r:gz") as tar:
                tar.extractall(path=extra_dir)
            
            contenido_extra = os.listdir(extra_dir)
            self.assertEqual(set(contenido_extra), set(seleccion))
            
            esperadas_lineas = {
                "progreso.json": 1,
                "progreso.md": 300,
                "medios.json": 1,
                "puntos-control.json": 1,
                "cola-1.json": 1,
                "evento1.jsonl": corte,
                "log.txt": corte,
            }
            for nombre, esperada in esperadas_lineas.items():
                ruta_extra = os.path.join(extra_dir, nombre)
                with open(ruta_extra, "r", encoding="utf-8") as f:
                    lineas = f.read().splitlines()
                if nombre in ["evento1.jsonl", "log.txt"]:
                     self.assertEqual(len(lineas), corte, f"{nombre}: {len(lineas)} != {corte}")
                else:
                     self.assertEqual(len(lineas), esperada, f"{nombre}: {len(lineas)} != {esperada}")

    def _tar(self, seleccion):
        with tempfile.TemporaryDirectory() as salida:
            ruta = empaquetar(seleccion, self.olas, salida)
            self.assertLessEqual(os.path.getsize(ruta), espejo_estado.TOPE_BYTES)
            with open(ruta, "rb") as f:
                contenido = io.BytesIO(f.read())
        return tarfile.open(fileobj=contenido, mode="r:gz")

    def test_archivos_en_la_raiz_del_tar_y_logs_recortados(self):
        with self._tar(["progreso.json", "cola-a.json", "ola-x.jsonl"]) as tar:
            self.assertEqual(sorted(tar.getnames()), ["cola-a.json", "ola-x.jsonl", "progreso.json"])
            ola_x = tar.extractfile("ola-x.jsonl")
            self.assertIsNotNone(ola_x)
            self.assertEqual(ola_x.read().decode().count("\n"),
                             espejo_estado.LOG_LINEAS)
            progreso = tar.extractfile("progreso.json")
            self.assertIsNotNone(progreso)
            self.assertIn(b"prueba", progreso.read())

    def test_log_txt_y_corte_exacto_se_extraen_enteros_en_disco(self):
        """Rescatado de rama nube (RTRTRTS1010-EV-ORACLE-1abc): un log reconocido por
        nombre con extensión ``.txt`` se trata igual que ``.log``, y un log con justo
        ``LOG_LINEAS`` líneas no pierde ninguna; el paquete se extrae en disco con los
        archivos en su raíz (no en un subdirectorio)."""
        corte = espejo_estado.LOG_LINEAS
        with open(os.path.join(self.olas, "log.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join("Log line %d" % i for i in range(corte)))  # sin salto final
        with open(os.path.join(self.olas, "evento1.jsonl"), "w", encoding="utf-8") as f:
            f.write("".join(json.dumps({"evento": i}) + "\n" for i in range(corte + 50)))
        with open(os.path.join(self.olas, "progreso.md"), "w", encoding="utf-8") as f:
            f.write("\n".join("Línea %d" % i for i in range(300)))
        seleccion = ["evento1.jsonl", "log.txt", "progreso.json", "progreso.md"]
        with tempfile.TemporaryDirectory() as salida:
            ruta = empaquetar(seleccion, self.olas, salida)
            self.assertLessEqual(os.path.getsize(ruta), espejo_estado.TOPE_BYTES)
            extra = os.path.join(salida, "extra")
            with tarfile.open(ruta, "r:gz") as tar:
                tar.extractall(path=extra)
            self.assertEqual(sorted(os.listdir(extra)), sorted(seleccion))
            esperadas = {"evento1.jsonl": corte, "log.txt": corte,
                         "progreso.json": 1, "progreso.md": 300}
            for nombre, esperada in esperadas.items():
                with open(os.path.join(extra, nombre), "r", encoding="utf-8") as f:
                    lineas = f.read().splitlines()
                self.assertEqual(len(lineas), esperada, nombre)
            with open(os.path.join(extra, "log.txt"), "r", encoding="utf-8") as f:
                self.assertEqual(f.read().splitlines()[-1], "Log line %d" % (corte - 1))

    def test_solo_los_logs_se_recortan_y_conservan_las_ultimas_lineas(self):
        """Rescatado de rama nube (GN1010A-d3c): el estado en Markdown viaja ENTERO aunque sea largo;
        un log por nombre (no solo ``*.jsonl``) se recorta, y se queda con lo más reciente, no con el principio."""
        largo = espejo_estado.LOG_LINEAS + 100
        with open(os.path.join(self.olas, "progreso.md"), "w", encoding="utf-8") as f:
            f.write("".join("Línea %d\n" % i for i in range(largo)))
        with open(os.path.join(self.olas, "orquestador.log"), "w", encoding="utf-8") as f:
            f.write("\n".join("registro %d" % i for i in range(largo)))  # sin salto al final
        with self._tar(["orquestador.log", "progreso.md"]) as tar:
            md_file = tar.extractfile("progreso.md")
            self.assertIsNotNone(md_file)
            md = md_file.read().decode("utf-8").splitlines()
            self.assertEqual(len(md), largo)
            self.assertEqual(md[0], "Línea 0")
            log_file = tar.extractfile("orquestador.log")
            self.assertIsNotNone(log_file)
            log = log_file.read().decode("utf-8").splitlines()
            self.assertEqual(len(log), espejo_estado.LOG_LINEAS)
            self.assertEqual(log[0], "registro %d" % (largo - espejo_estado.LOG_LINEAS))
            self.assertEqual(log[-1], "registro %d" % (largo - 1))

    def test_empaquetar_todos_los_tipos_archivo_con_lineas_correctas(self):
        """Rescatado de rama nube (RTCOL1012I): todos los archivos SIEMPRE, colas recientes y logs
        se empaquetan con sus líneas correctas (JSON: 1, MD: completo, logs: LOG_LINEAS)."""
        corte = espejo_estado.LOG_LINEAS
        # SIEMPRE files
        with open(os.path.join(self.olas, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump({"prueba": "progreso"}, f)
        with open(os.path.join(self.olas, "medios.json"), "w", encoding="utf-8") as f:
            json.dump({"prueba": "medios"}, f)
        with open(os.path.join(self.olas, "puntos-control.json"), "w", encoding="utf-8") as f:
            json.dump({"prueba": "puntos"}, f)
        with open(os.path.join(self.olas, "progreso.md"), "w", encoding="utf-8") as f:
            f.write("\n".join("Línea %d" % i for i in range(300)))
        # Recent cola
        with open(os.path.join(self.olas, "cola-1.json"), "w", encoding="utf-8") as f:
            json.dump({"prueba": "cola1"}, f)
        # Logs
        with open(os.path.join(self.olas, "evento1.jsonl"), "w", encoding="utf-8") as f:
            f.write("".join(json.dumps({"evento": i}) + "\n" for i in range(corte + 50)))
        with open(os.path.join(self.olas, "log.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join("Log line %d" % i for i in range(corte)))  # sin salto final

        seleccion = [
            "progreso.json", "medios.json", "puntos-control.json",
            "progreso.md", "cola-1.json", "evento1.jsonl", "log.txt"
        ]
        with tempfile.TemporaryDirectory() as salida:
            ruta = empaquetar(seleccion, self.olas, salida)
            self.assertLessEqual(os.path.getsize(ruta), espejo_estado.TOPE_BYTES)
            extra = os.path.join(salida, "extra")
            with tarfile.open(ruta, "r:gz") as tar:
                tar.extractall(path=extra)
            # Files extract directly in extra/ (no subdirectory in current implementation)
            self.assertEqual(sorted(os.listdir(extra)), sorted(seleccion))
            esperadas = {
                "progreso.json": 1,
                "medios.json": 1,
                "puntos-control.json": 1,
                "progreso.md": 300,
                "cola-1.json": 1,
                "evento1.jsonl": corte,
                "log.txt": corte,
            }
            for nombre, esperada in esperadas.items():
                ruta_extra = os.path.join(extra, nombre)
                with open(ruta_extra, "r", encoding="utf-8") as f:
                    lineas = f.read().splitlines()
                self.assertEqual(len(lineas), esperada, f"{nombre}: {len(lineas)} != {esperada}")
            # Verify log.txt keeps the last lines
            with open(os.path.join(extra, "log.txt"), "r", encoding="utf-8") as f:
                self.assertEqual(f.read().splitlines()[-1], "Log line %d" % (corte - 1))

    def test_empaquetar_crea_tar_gz(self):
        seleccion = [
            "progreso.json",
            "progreso.md",
            "medios.json",
            "puntos-control.json",
            "cola-1.json",
            "evento1.jsonl",
            "log.txt",
        ]
        with tempfile.TemporaryDirectory() as tmp_olas:
            for nombre, lineas in [
                ("progreso.json", 1),
                ("progreso.md", 300),
                ("medios.json", 1),
                ("puntos-control.json", 1),
                ("cola-1.json", 1),
                ("evento1.jsonl", 200),
                ("log.txt", 200),
            ]:
                ruta = os.path.join(tmp_olas, nombre)
                with open(ruta, "w", encoding="utf-8") as f:
                    if nombre.endswith(".json"):
                        json.dump({"prueba": nombre}, f)
                    else:
                        f.write(("línea de %s\n" % nombre) * lineas)
            with tempfile.TemporaryDirectory() as tmp_dir:
                ruta_tar = empaquetar(seleccion, tmp_olas, tmp_dir)
                self.assertTrue(os.path.exists(ruta_tar))
                with tarfile.open(ruta_tar, "r:gz") as tar:
                    nombres = set(tar.getnames())
                    self.assertEqual(nombres, set(seleccion))
                    esperadas_lineas = {
                        "progreso.json": 1,
                        "progreso.md": 200,
                        "medios.json": 1,
                        "puntos-control.json": 1,
                        "cola-1.json": 1,
                        "evento1.jsonl": 200,
                        "log.txt": 200,
                    }
                    for nombre, esperada in esperadas_lineas.items():
                        contenido = tar.extractfile(nombre).read().decode()
                        lineas = contenido.splitlines()
                        self.assertEqual(len(lineas), esperada, f"{nombre}: {len(lineas)} != {esperada}")


class PruebasEnviarEstado(unittest.TestCase):
    """enviar_estado con ssh falso: freno de 5 min, huella y orden de extracción atómica."""

    def setUp(self):
        import oracle_nodo
        self.on = oracle_nodo
        self.tmp = tempfile.TemporaryDirectory()
        self.olas = os.path.join(self.tmp.name, "olas")
        os.makedirs(self.olas)
        with open(os.path.join(self.olas, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump({"ola": "1012C"}, f)
        self.on.OLAS = self.olas
        self.on.ESPEJO_HASH = os.path.join(self.tmp.name, "h")
        self.on.ESPEJO_TIEMPO_ULTIMO = os.path.join(self.tmp.name, "t")
        self.on.ESPEJO_DIR_A1 = "/espejo/falso"
        self.llamadas = []
        self.on._ssh_bytes = lambda orden, datos, timeout=0: (self.llamadas.append((orden, datos)), (0, ""))[1]

    def tearDown(self):
        self.tmp.cleanup()

    def test_envia_una_vez_y_luego_frena_por_huella_y_por_tiempo(self):
        r1 = self.on.enviar_estado(ahora=1000.0)
        self.assertTrue(r1["ok"] and "archivos" in r1, r1)
        self.assertEqual(len(self.llamadas), 1)
        # Misma huella: no reenvía aunque pasen los 5 min
        r2 = self.on.enviar_estado(ahora=1000.0 + self.on.ESPEJO_INTERVALO_S + 1)
        self.assertTrue(r2["ok"] and len(self.llamadas) == 1, r2)
        # Huella distinta: sí reenvía
        with open(os.path.join(self.olas, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump({"ola": "1012D"}, f)
        r3 = self.on.enviar_estado(ahora=1000.0 + 2 * (self.on.ESPEJO_INTERVALO_S + 1))
        self.assertTrue(r3["ok"] and len(self.llamadas) == 2, r3)

    def test_freno_de_tiempo(self):
        self.on.enviar_estado(ahora=1000.0)
        with open(os.path.join(self.olas, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump({"ola": "otra"}, f)
        r = self.on.enviar_estado(ahora=1000.0 + 60)
        self.assertTrue(r["ok"] and "no" in r and len(self.llamadas) == 1, r)

    def test_orden_remota_atomica_y_tar_valido(self):
        self.on.enviar_estado(ahora=1000.0)
        orden, datos = self.llamadas[0]
        # Extracción en carpeta nueva y cambio por rename, nunca encima de la viva
        self.assertIn(".nuevo", orden)
        self.assertIn("mv", orden)
        self.assertIn("tar xzf", orden)
        # Sin marcas de máquina: el comando solo conoce la ruta de destino
        self.assertNotIn("@", orden)
        with tarfile.open(fileobj=io.BytesIO(datos), mode="r:gz") as tar:
            self.assertEqual(tar.getnames(), ["progreso.json"])


if __name__ == "__main__":
    unittest.main()
