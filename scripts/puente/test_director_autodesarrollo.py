#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de director_autodesarrollo (IMN1021Db): sin red, carpetas temporales, lanzadores inyectados."""
import json, os, sys, tempfile, unittest
from datetime import datetime, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import director_autodesarrollo as D

NOCHE = datetime(2026, 10, 23, 3, 0)
CAP = {"huecos_mac": 2, "huecos_a1": 0, "huecos_nube": 0, "proveedores_con_cupo": 2, "presion_mac": 0}
MD = "## Mejoras detectadas\n1. **Arreglar el lector** — corregir el error de lectura en `scripts/puente/suenos.py:10`, impacto 3 esfuerzo 1\n"


class DirectorTest(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); self.home = os.path.join(self.t.name, "h"); self.raiz = os.path.join(self.t.name, "r")
        os.makedirs(self.home); os.makedirs(self.raiz)
        self.llamadas = []
        self.lanzador_vacio = lambda *a: True

    def tearDown(self):
        self.t.cleanup()

    def _flota(self, raiz, tareas):
        self.__dict__.setdefault("entregadas", []).append([t["id"] for t in tareas])
        return {"accion": "probada", "tareas": len(tareas)}

    def correr(self, **kw):
        args = dict(ahora=NOCHE, capacidad=CAP, home=self.home, raiz=self.raiz, existe_ruta=lambda r: True,
                    lanzador_diario=lambda: self.llamadas.append("diaria") or True,
                    lanzador_profundo=lambda *a: self.llamadas.append(a) or True,
                    agente_referencias=lambda raiz, ahora: None,
                    agente_alcance=lambda raiz, ahora: None,
                    agente_buzon_encargos=lambda raiz, ahora: None,
                    agente_sintesis=lambda raiz, ahora: {"ok": True},
                    avisar=lambda texto, telegram: None,
                    motor_formulacion=lambda prompt, rol="codigo": "{}",
                    datos={"diaria": MD, "profunda": {}, "astraura": {}, "directores": {}})
        args.setdefault("a_la_flota", self._flota)
        args.update(kw); return D.ciclo(**args)

    def leer(self, *ruta):
        return json.load(open(os.path.join(*ruta), encoding="utf-8"))

    def _aprobadas(self, titulos):
        ruta = os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "propuestas.json"); os.makedirs(os.path.dirname(ruta))
        json.dump([{"id": "profunda:p%02d" % i, "titulo": x, "cuerpo": "Cambiar src/a%02d.ts" % i, "tipo": "codigo", "fuente": "profunda",
                    "archivos": ["src/a%02d.ts" % i], "estado": "aprobada", "via": "codigo", "decidida": "2026-01-01T00:00:00Z"}
                   for i, x in enumerate(titulos)], open(ruta, "w"))
        return ruta

    def test_lo_aprobado_de_golpe_se_encarga_por_tandas_y_en_orden(self):
        ruta = self._aprobadas(["Arreglar el panel %02d" % i for i in range(30)])
        r = self.correr(datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}})
        self.assertEqual(r["autodesarrolladas"], D.FORMULAR_POR_CICLO)
        estados = {p["id"]: p for p in json.load(open(ruta))}
        cola = self.leer(self.raiz, "starseed_memory_root", "olas", r["cola"])
        self.assertEqual([t["id"] for t in cola], [D.id_de_tarea("profunda:p%02d" % i) for i in range(D.FORMULAR_POR_CICLO)])
        self.assertEqual(sum(p["estado"] == "encargada" for p in estados.values()), D.FORMULAR_POR_CICLO)
        self.assertEqual(sum(p["estado"] == "aprobada" for p in estados.values()), 30 - D.FORMULAR_POR_CICLO)

    def test_publicar_main_queda_descartada_en_el_disco(self):
        ruta = self._aprobadas(["Publicar los commits acumulados en main"])
        self.correr(datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}})
        self.assertEqual(json.load(open(ruta))[0]["estado"], "descartada")

    def test_seco_no_lanza_ni_escribe(self):
        r = self.correr(seco=True)
        self.assertTrue(r["toca_ejecutar"]); self.assertEqual(self.llamadas, [])
        self.assertFalse(os.path.exists(os.path.join(self.raiz, "starseed_memory_root")))

    def test_lanza_diaria_y_profunda_una_vez(self):
        r = self.correr(); self.assertEqual(r["lanzado"], ["diaria", "profunda", "sintesis-produccion"])
        self.correr(); self.assertEqual(self.llamadas.count("diaria"), 1)  # no repite el mismo día
        self.assertEqual(self.llamadas.count(("lanzar",)), 1)
        self.correr(); self.assertIn(("consolidar", "--sin-telegram"), self.llamadas)

    def test_sin_capacidad_en_inteligente_no_ejecuta(self):
        r = self.correr(capacidad=None); self.assertFalse(r["toca_ejecutar"]); self.assertIn("sin dato", r["motivo_toca"])
        self.assertEqual(self.llamadas, [])

    def test_escribe_cola_y_propuestas_y_no_repite(self):
        r = self.correr(); self.assertEqual(r["autodesarrolladas"], 1)
        cola = self.leer(self.raiz, "starseed_memory_root", "olas", r["cola"])
        self.assertTrue(cola[0]["prompt"].startswith("Comprueba si sigue haciendo falta; si ya está hecho, responde NO APLICA"))
        self.assertLessEqual(len(cola[0]["archivos"]), 3)
        props = self.leer(self.raiz, "starseed_memory_root", "imaginacion", "propuestas.json")["propuestas"]
        self.assertEqual(props[0]["estado"], "encargada")
        self.assertTrue(os.path.isfile(os.path.join(self.home, "dream-encargado.json")))
        self.assertEqual(self.correr(ahora=datetime(2026, 10, 23, 3, 15))["autodesarrolladas"], 0)

    def test_la_tarea_se_formula_con_el_motor_real(self):
        """(DR1121-2) La cola se formula con el motor real, no con una plantilla fija."""
        vistos = []

        def motor(prompt, rol="codigo"):
            vistos.append((prompt, rol))
            return json.dumps({"propuesta": {"titulo": "Arreglar el lector (motor)", "cuerpo": "hecho por el motor",
                                             "tipo": "codigo", "referencias": [], "archivos": ["scripts/puente/suenos.py"]}})

        # (REP0102) Al motor solo se le pregunta lo que la propuesta no dice: los archivos.
        ruta = self._aprobadas(["Arreglar el lector"])
        sin = json.load(open(ruta)); sin[0]["archivos"] = []; json.dump(sin, open(ruta, "w"))
        r = self.correr(motor_formulacion=motor, datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}})
        cola = self.leer(self.raiz, "starseed_memory_root", "olas", r["cola"])
        self.assertEqual(len(vistos), 1)
        self.assertNotIn("tipo", cola[0], "lo aprobado como código se escribe, no se analiza")
        self.assertEqual(cola[0]["titulo"], "Arreglar el lector (motor)")
        self.assertNotIn("propuesta", cola[0])
        self.assertLessEqual(len(cola[0]["archivos"]), 3)

    def test_recomienda_si_quedan_plantillas_abiertas(self):
        """(DR1121-2) Si quedan plantillas abiertas, el ciclo las devuelve como recomendaciones."""
        os.makedirs(os.path.join(self.raiz, "starseed_memory_root", "imaginacion"), exist_ok=True)
        with open(os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "plantillas.json"), "w", encoding="utf-8") as f:
            json.dump({"plantillas": [{"id": "p1", "titulo": "Patrón Horizon", "archivos": ["src/a.tsx"], "estado": "abierta"}]}, f)
        r = self.correr()
        self.assertEqual(len(r.get("recomendaciones") or []), 1)
        self.assertIn("Patrón Horizon", r["recomendaciones"][0]["titulo"])

    def test_conserva_estado_de_alex_y_encarga_lo_aprobado(self):
        self.correr(capacidad=None)  # registra la propuesta sin encargarla
        ruta = os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "propuestas.json")
        d = self.leer(ruta); d["propuestas"][0]["estado"] = "aprobada"; d["propuestas"][0]["aprobacion_diff"] = True
        json.dump(d, open(ruta, "w", encoding="utf-8"))
        r = self.correr(); cola = self.leer(self.raiz, "starseed_memory_root", "olas", r["cola"])
        self.assertTrue(cola[0]["aprobacion"])

    def test_automatico_apagado_todo_espera_y_avisa(self):
        json.dump({"automatico": False}, open(os.path.join(self.home, "autodesarrollo.json"), "w"))
        avisos = []; r = self.correr(avisar=lambda t, tg: avisos.append((t, tg)))
        self.assertEqual(r["autodesarrolladas"], 0); self.assertEqual(r["esperando_aprobacion"], 1)
        self.assertTrue(avisos[0][1])

    def test_cerrojo_ocupado(self):
        with D.cerrojo(os.path.join(self.home, "cerrojos", "autodesarrollo.lock")) as uno:
            self.assertTrue(uno); r = self.correr()
        self.assertEqual(r["motivo_toca"], "otro ciclo en marcha")

    def test_medir_capacidad_sin_dato(self):
        self.assertIsNone(D.medir_capacidad(self.home))
        json.dump({"maximo": 3, "presion": 1}, open(os.path.join(self.home, "gobernador.json"), "w"))
        json.dump({"nim": {}, "xkiro": {"caido": True}}, open(os.path.join(self.home, "salud-proveedores.json"), "w"))
        self.assertEqual(D.medir_capacidad(self.home), {"huecos_mac": 3, "huecos_a1": 0, "huecos_nube": 0, "proveedores_con_cupo": 1, "presion_mac": 1})

    def test_criterio_utilidad_importancia_destino_puros(self):
        propuesta = {
            "id": "test:lectura", "titulo": "Arreglar el lector de archivos",
            "cuerpo": "corregir error en src/lib/algo.ts", "archivos": ["src/lib/algo.ts"],
            "verificacion": "verificado",
        }
        valor, motivo = D.AD.utilidad(propuesta, lambda r: False)
        self.assertEqual(valor, 0.0)
        self.assertIn("ninguno", motivo)

    def test_liderazgo_con_arriendo_vigente_de_otra_neurona_no_ejecuta(self):
        """Con un arriendo vigente de otra neurona, toca_ejecutar es False y motivo_toca dice 'no soy líder'."""
        from unittest.mock import patch
        with patch("lider_direccion.soy_lider", return_value={
            "soy": False,
            "arriendo": {"dueno": "a1", "caduca": NOCHE.timestamp() + 600}
        }):
            r = self.correr()
            self.assertFalse(r["toca_ejecutar"])
            self.assertIn("no soy líder", r["motivo_toca"])
            self.assertIn("a1", r["motivo_toca"])

    def test_liderazgo_con_arriendo_caducado_ejecuta(self):
        """Con un arriendo caducado (caduca < NOCHE.timestamp()), toca_ejecutar es True."""
        from unittest.mock import patch
        with patch("lider_direccion.soy_lider", return_value={
            "soy": False,
            "arriendo": {"dueno": "a1", "caduca": NOCHE.timestamp() - 100}
        }):
            r = self.correr()
            self.assertTrue(r["toca_ejecutar"])

    def test_liderazgo_sin_arriendo_ejecuta(self):
        """Sin arriendo (lider_info es None o sin arriendo), toca_ejecutar es True."""
        from unittest.mock import patch
        with patch("lider_direccion.soy_lider", return_value={"soy": True, "motivo": "líder en local"}):
            r = self.correr()
            self.assertTrue(r["toca_ejecutar"])

    def test_ciclo_seco_no_lanza_y_devuelve_resultado(self):
        # (SUP0311B, 2026-11-03) Llamando al ciclo sin home ni raiz la prueba usaba ~/.starseed (su cerrojo y sus
        # ajustes): si el director vivo estaba a media pasada daba «otro ciclo en marcha» y la puerta de
        # la autopublicación vetó 51ec29440 por «pruebas del puente en rojo». `correr` usa el temporal.
        res = self.correr(seco=True, ahora=datetime(2026, 10, 23, 3, 0), capacidad={"huecos_mac": 1, "huecos_a1": 0, "huecos_nube": 0, "proveedores_con_cupo": 2, "presion_mac": 0}, lanzador_diario=self.lanzador_vacio, lanzador_profundo=self.lanzador_vacio, datos={"diaria": "## mejoras detectadas\n1. **Arreglar el lector**", "profunda": {}, "astraura": {}, "directores": {}})
        # Con seco, toca ejecutar (hay capacidad) pero no lanza
        self.assertTrue(res["toca_ejecutar"])
        self.assertEqual(res["lanzado"], [])
        self.assertIn("motivo_toca", res)

    def test_ninguna_prueba_usa_el_home_vivo(self):
        """(SUP0311B) En este archivo el ciclo solo se llama desde los `correr` (home y raiz temporales):
        el cerrojo, los ajustes y el estado de ~/.starseed son del director vivo."""
        import re
        src = open(os.path.abspath(__file__), encoding="utf-8").read()
        llamadas = re.findall(r"\bD\.ciclo\(([^)]*)\)", src)
        self.assertTrue(llamadas)
        self.assertEqual([a for a in llamadas if a != "**args"], [])
        self.assertEqual(src.count("home=self.home, raiz=self.raiz"), src.count("return D.ciclo(**args)"))
        # (SUP1124G) Y ninguno deja el motor real de formulación: `starseed-sub codigo` es un agente de código
        # (opencode) que el 24-11 se quedó vivo, con un vitest entero, en el árbol de pruebas de la autopublicación.
        aguja = "motor_formulacion=lambda prompt, rol=" + '"codigo": "{}"'
        correr = re.findall(r"(?m)^\s+(?:args\.update\(kw\); )?return D\.ciclo\(\*\*args\)$", src)
        self.assertEqual(len(correr), 4)
        self.assertEqual(src.count(aguja), len(correr))
        # (SUP1124H) Cada `correr` inyecta agente_sintesis y avisar falsos para no tocar red ni Telegram.
        aguja_sin = "agente_sintesis=lambda raiz, ahora:" + ' {"ok": True}'
        self.assertEqual(src.count(aguja_sin), len(correr))
        aguja_av = "avisar=lambda texto, telegram:" + " None"
        self.assertEqual(src.count(aguja_av), len(correr))

    def test_ciclo_con_datos_inyectados_recolecta_propuestas(self):
        datos_diaria = "## mejoras detectadas\n1. **Arreglar el lector** — corregir error de lectura"
        res = self.correr(datos={"diaria": datos_diaria, "profunda": {}, "astraura": {}, "directores": {}})
        self.assertGreaterEqual(res["propuestas"], 1)
        # El archivo de propuestas debe existir (se escribió atómicamente)
        props_file = os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "propuestas.json")
        self.assertTrue(os.path.isfile(props_file))


class Imaginacion1024Test(unittest.TestCase):
    """Ola 1024I · IMG1024C: fuente «agentes», automático, reimaginación y agente de referencias."""
    EXISTEN = {"src/lib/a.ts", "src/lib/b.ts", "src/lib/c.ts", "src/lib/d.ts", "src/lib/nucleo/x.ts"}

    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); self.home = os.path.join(self.t.name, "h"); self.raiz = os.path.join(self.t.name, "r")
        self.mem = os.path.join(self.raiz, "starseed_memory_root"); os.makedirs(self.home); os.makedirs(self.raiz)
        self.referencias = []

    def tearDown(self):
        self.t.cleanup()

    def _flota(self, raiz, tareas):
        self.__dict__.setdefault("entregadas", []).append([t["id"] for t in tareas])
        return {"accion": "probada", "tareas": len(tareas)}

    def ajustes(self, **auto):
        d = {"aprobar": True, "reimaginar": True, "umbral": 0.75, "max_reimaginaciones": 1}; d.update(auto)
        json.dump({"auto": d}, open(os.path.join(self.home, "autodesarrollo.json"), "w"))

    def agentes(self, nombre, contenido):
        carpeta = os.path.join(self.mem, "imaginacion", "agentes"); os.makedirs(carpeta, exist_ok=True)
        json.dump(contenido, open(os.path.join(carpeta, nombre), "w", encoding="utf-8"), ensure_ascii=False)

    def correr(self, **kw):
        args = dict(ahora=NOCHE, capacidad=CAP, home=self.home, raiz=self.raiz, existe_ruta=lambda r: r in self.EXISTEN,
                    lanzador_diario=lambda: True, lanzador_profundo=lambda *a: True,
                    agente_referencias=lambda raiz, ahora: self.referencias.append((raiz, ahora)) or {"ok": True},
                    agente_alcance=lambda raiz, ahora: None,
                    agente_buzon_encargos=lambda raiz, ahora: None,
                    agente_sintesis=lambda raiz, ahora: {"ok": True},
                    avisar=lambda texto, telegram: None,
                    motor_formulacion=lambda prompt, rol="codigo": "{}",
                    datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}})
        args.setdefault("a_la_flota", self._flota)
        args.update(kw); return D.ciclo(**args)

    def props(self):
        return {p["id"]: p for p in json.load(open(os.path.join(self.mem, "imaginacion", "propuestas.json"), encoding="utf-8"))["propuestas"]}

    def test_recoge_las_propuestas_libres_y_la_fuente_se_apaga(self):
        self.agentes("referencias-diseno.json", [{"titulo": "Mejorar la paleta", "tipo": "diseño", "cuerpo": "Libre",
                                                   "referencias": ["https://ref.org"], "archivos": ["src/lib/a.ts"]}])
        self.correr(); p = self.props()["agentes:referencias-diseno--mejorar-la-paleta"]
        self.assertEqual((p["fuente"], p["agente"], p["tipo"], p["referencias"][0]["url"]), ("agentes", "referencias-diseno", "diseno", "https://ref.org"))
        self.assertEqual(self.correr()["propuestas"], 1)  # no se repite
        json.dump({"fuentes": {"agentes": False}}, open(os.path.join(self.home, "autodesarrollo.json"), "w"))
        os.remove(os.path.join(self.mem, "imaginacion", "propuestas.json"))
        self.assertEqual(self.correr()["propuestas"], 0)

    def test_integra_lo_que_llega_reimagina_lo_que_no_y_cierra_la_cadena(self):
        self.ajustes()
        self.agentes("vigia.json", [{"titulo": "Arreglar el lector", "archivos": ["src/lib/a.ts"], "verificacion": "verificado"},
                                    {"titulo": "Mejorar la caché", "archivos": ["src/lib/a.ts", "src/fantasma.ts"]}])
        r = self.correr()
        self.assertEqual(r["autodesarrolladas"], 1)
        self.assertEqual(r["reimaginaciones_encargadas"], 1)
        self.assertEqual(r["cola_reimaginar"], "cola-suenos-reimaginar-2026-10-23.json")
        props = self.props(); vieja = props["agentes:vigia--mejorar-la-cache"]
        self.assertEqual(props["agentes:vigia--arreglar-el-lector"]["estado"], "encargada")
        self.assertEqual((vieja["estado"], vieja["reimaginacion"]["por"]), ("reimaginando", "automatica"))
        self.assertIn("src/fantasma.ts", vieja["reimaginacion"]["notas"])
        cola = json.load(open(os.path.join(self.mem, "olas", r["cola_reimaginar"]), encoding="utf-8"))
        self.assertEqual((cola[0]["tipo"], cola[0]["modo"], cola[0]["salida"]), ("analisis", "reimaginar", vieja["reimaginacion"]["salida"]))
        self.assertEqual(self.correr(ahora=NOCHE.replace(minute=15))["reimaginaciones_encargadas"], 0)  # ya encargada
        # llega la versión nueva (formato libre, sin version_de: la pone el director)
        json.dump([{"titulo": "Mejorar la caché del lector", "archivos": ["src/lib/a.ts"]}],
                  open(os.path.join(self.raiz, vieja["reimaginacion"]["salida"]), "w", encoding="utf-8"))
        self.correr(ahora=NOCHE.replace(minute=30)); props = self.props()
        nueva = next(p for p in props.values() if p.get("version_de") == vieja["id"])
        self.assertEqual(props[vieja["id"]]["estado"], "reimaginada")
        self.assertEqual(nueva["version"], 2)
        self.assertEqual(nueva["estado"], "nueva")  # 0,6 < 0,75 y la cadena ya gastó su reimaginación
        self.assertIn("sin reimaginaciones libres", nueva["motivo_destino"])

    def test_alta_y_critica_nunca_se_integran_solas_en_el_director(self):
        self.ajustes(umbral=0.6, max_reimaginaciones=5)
        self.agentes("a.json", [{"titulo": "Arreglar todo", "archivos": ["src/lib/a.ts", "src/lib/b.ts", "src/lib/c.ts", "src/lib/d.ts"], "verificacion": "verificado"},
                                {"titulo": "Arreglar el núcleo", "archivos": ["src/lib/nucleo/x.ts"], "verificacion": "verificado"},
                                {"titulo": "Arreglar poco", "archivos": ["src/lib/a.ts"], "verificacion": "verificado", "importancia": "alta"}])
        r = self.correr(consejo=lambda p: {"p": 1.0, "prioridad": "subir"})
        self.assertEqual((r["autodesarrolladas"], r["reimaginaciones_encargadas"], r["esperando_aprobacion"]), (0, 0, 3))
        props = self.props()
        self.assertEqual(props["agentes:a--arreglar-el-nucleo"]["importancia"], "crítica")  # como lo lee Genesis
        self.assertTrue(props["agentes:a--arreglar-el-nucleo"]["aprobacion_diff"])
        self.assertFalse(os.path.isdir(os.path.join(self.mem, "olas")))

    def test_jev_veta_y_no_se_le_vuelve_a_preguntar(self):
        self.ajustes(); preguntas = []
        self.agentes("a.json", [{"titulo": "Arreglar el lector", "archivos": ["src/lib/a.ts"], "verificacion": "verificado"}])
        veto = lambda p: preguntas.append(p["id"]) or {"p": 0.9, "veta": True}
        self.assertEqual(self.correr(consejo=veto)["autodesarrolladas"], 0)
        self.assertEqual(self.props()["agentes:a--arreglar-el-lector"]["estado"], "nueva")
        self.correr(consejo=veto, ahora=NOCHE.replace(minute=15))
        self.assertEqual(len(preguntas), 1)

    def test_encender_el_boton_decide_lo_que_esperaba(self):
        json.dump({"automatico": False}, open(os.path.join(self.home, "autodesarrollo.json"), "w"))
        self.agentes("a.json", [{"titulo": "Arreglar el lector", "archivos": ["src/lib/a.ts"], "verificacion": "verificado"}])
        self.assertEqual(self.correr()["esperando_aprobacion"], 1)
        json.dump({"automatico": False, "auto": {"aprobar": True}}, open(os.path.join(self.home, "autodesarrollo.json"), "w"))
        r = self.correr(ahora=NOCHE.replace(minute=15))
        self.assertEqual((r["autodesarrolladas"], r["esperando_aprobacion"]), (1, 0))

    def test_lo_que_pide_alex_se_encarga_aunque_el_tope_sea_cero(self):
        self.ajustes(max_reimaginaciones=0)
        os.makedirs(os.path.join(self.mem, "imaginacion"))
        lista = [{"id": "diaria:x", "fuente": "diaria", "titulo": "X", "estado": "reimaginando", "version": 4,
                  "reimaginacion": {"notas": "más corta", "referencias": [], "pedida": NOCHE.isoformat(), "por": "alex"}},
                 {"id": "diaria:y", "fuente": "diaria", "titulo": "Y", "estado": "reimaginando", "version": 2,
                  "reimaginacion": {"notas": "", "por": "automatica", "antes": "pregunta"}}]
        json.dump(lista, open(os.path.join(self.mem, "imaginacion", "propuestas.json"), "w"))  # forma de lista
        r = self.correr()
        self.assertEqual(r["reimaginaciones_encargadas"], 1)
        guardado = json.load(open(os.path.join(self.mem, "imaginacion", "propuestas.json"), encoding="utf-8"))
        self.assertIsInstance(guardado, list)  # se respeta la forma que había
        por_id = {p["id"]: p for p in guardado}
        self.assertRegex(por_id["diaria:x"]["reimaginacion"]["tarea"], r"^RIM-diaria-x-[0-9a-f]{6}-v5$")
        self.assertEqual(por_id["diaria:y"]["estado"], "pregunta")

    def test_reimaginacion_que_no_llega_vuelve_a_la_lista(self):
        os.makedirs(os.path.join(self.mem, "imaginacion"))
        hace = (NOCHE - timedelta(days=4)).isoformat()
        p = {"id": "diaria:x", "fuente": "diaria", "titulo": "X", "estado": "reimaginando",
             "reimaginacion": {"por": "alex", "antes": "esperando-aprobacion", "tarea": "RIM-x", "encolada": hace,
                               "salida": "starseed_memory_root/imaginacion/agentes/reimaginada-diaria-x-v1.json"}}
        json.dump({"propuestas": [p]}, open(os.path.join(self.mem, "imaginacion", "propuestas.json"), "w"))
        self.correr()
        q = self.props()["diaria:x"]
        self.assertEqual(q["estado"], "esperando-aprobacion")
        self.assertIn("no llegó", q["motivo_destino"])

    def test_sin_capacidad_no_encarga_reimaginaciones(self):
        self.ajustes()
        self.agentes("a.json", [{"titulo": "Mejorar la caché", "archivos": ["src/lib/a.ts"]}])
        r = self.correr(capacidad=None)
        self.assertEqual((r["reimaginando"], r["reimaginaciones_encargadas"]), (1, 0))
        self.assertNotIn("tarea", self.props()["agentes:a--mejorar-la-cache"]["reimaginacion"])

    def test_agente_de_referencias_solo_cuando_toca_imaginar(self):
        r = self.correr()
        self.assertEqual(self.referencias, [(self.raiz, NOCHE)])
        self.assertIn("referencias-diseno", r["lanzado"])
        self.correr(seco=True); self.correr(capacidad=None)
        self.assertEqual(len(self.referencias), 1)
        r = self.correr(agente_referencias=lambda raiz, ahora: 1 / 0, ahora=NOCHE.replace(minute=15))
        self.assertIn("referencias-diseno", r["lanzado"])  # su fallo no tumba el ciclo

    def test_modulo_del_agente_protegido(self):
        import types
        llamadas, previo = [], sys.modules.get("agente_referencias_diseno")
        try:
            sys.modules["agente_referencias_diseno"] = None  # no existe: import falla → nada
            self.assertIsNone(D._agente_referencias(self.raiz, NOCHE))
            m = types.ModuleType("agente_referencias_diseno"); sys.modules["agente_referencias_diseno"] = m
            self.assertIsNone(D._agente_referencias(self.raiz, NOCHE))  # sin `ciclo`
            m.ciclo = lambda raiz, ahora: llamadas.append((raiz, ahora))
            self.assertEqual(D._agente_referencias(self.raiz, NOCHE), {"ok": True})
            self.assertEqual(llamadas, [(self.raiz, NOCHE)])
            m.ciclo = lambda raiz, ahora: 1 / 0
            r = self.correr(agente_referencias=None)
            self.assertIn("referencias-diseno", r["lanzado"])
        finally:
            if previo is None: sys.modules.pop("agente_referencias_diseno", None)
            else: sys.modules["agente_referencias_diseno"] = previo

    def test_consejo_jev_por_la_puerta_comun(self):
        import decidir
        previo = decidir.consultar
        try:
            decidir.consultar = lambda *a, **k: {"medio": "regla", "p": None, "respuesta": "sí"}
            self.assertIsNone(D._consejo_jev({"titulo": "x"}))  # Jev calla: manda la regla
            decidir.consultar = lambda *a, **k: {"medio": "local", "p": 0.1, "respuesta": "no"}
            self.assertEqual(D._consejo_jev({"titulo": "x"}), {"p": 0.9, "veta": True})
            decidir.consultar = lambda *a, **k: {"medio": "local", "p": 0.95, "respuesta": "sí"}
            self.assertEqual(D._consejo_jev({"titulo": "x"}), {"p": 0.95})
            decidir.consultar = lambda *a, **k: 1 / 0
            self.assertIsNone(D._consejo_jev({"titulo": "x"}))
        finally:
            decidir.consultar = previo

    def test_agente_sintesis_protegido(self):
        """_agente_sintesis importa protegido y llama a agente_sintesis.ciclo si existe."""
        import types
        llamadas, previo = [], sys.modules.get("agente_sintesis")
        try:
            sys.modules["agente_sintesis"] = None  # no existe: import falla → nada
            self.assertIsNone(D._agente_sintesis(self.raiz, NOCHE))
            m = types.ModuleType("agente_sintesis"); sys.modules["agente_sintesis"] = m
            self.assertIsNone(D._agente_sintesis(self.raiz, NOCHE))  # sin `ciclo`
            m.ciclo = lambda raiz, ahora, **kw: llamadas.append((raiz, ahora))
            self.assertEqual(D._agente_sintesis(self.raiz, NOCHE), {"ok": True})
            self.assertEqual(llamadas, [(self.raiz, NOCHE)])
            m.ciclo = lambda raiz, ahora, **kw: 1 / 0
            r = self.correr(agente_sintesis=None)
            self.assertIn("sintesis-produccion", r["lanzado"])  # su fallo no tumba el ciclo
        finally:
            if previo is None: sys.modules.pop("agente_sintesis", None)
            else: sys.modules["agente_sintesis"] = previo

    def test_el_director_llama_al_agente_sintesis_si_existe(self):
        llamadas = []
        r = self.correr(agente_sintesis=lambda raiz, ahora: llamadas.append((raiz, ahora)) or {"ok": True})
        self.assertEqual(llamadas, [(self.raiz, NOCHE)])
        self.assertIn("sintesis-produccion", r["lanzado"])
        self.correr(seco=True, capacidad=None)
        self.assertEqual(len(llamadas), 1)

    def test_buzon_encargos_protegido(self):
        """_buzon_encargos importa protegido y llama a encargos_buzon.ciclo si existe."""
        import types
        llamadas, previo = [], sys.modules.get("encargos_buzon")
        try:
            sys.modules["encargos_buzon"] = None  # no existe: import falla → nada
            self.assertIsNone(D._buzon_encargos(self.raiz, NOCHE))
            m = types.ModuleType("encargos_buzon"); sys.modules["encargos_buzon"] = m
            self.assertIsNone(D._buzon_encargos(self.raiz, NOCHE))  # sin `ciclo`
            m.ciclo = lambda raiz, ahora, **kw: llamadas.append((raiz, ahora))
            self.assertEqual(D._buzon_encargos(self.raiz, NOCHE), {"ok": True})
            self.assertEqual(llamadas, [(self.raiz, NOCHE)])
            m.ciclo = lambda raiz, ahora, **kw: 1 / 0
            r = self.correr(agente_buzon_encargos=None)
            self.assertIn("buzon-encargos", r["lanzado"])  # su fallo no tumba el ciclo
        finally:
            if previo is None: sys.modules.pop("encargos_buzon", None)
            else: sys.modules["encargos_buzon"] = previo

    def test_el_director_llama_al_buzon_encargos_si_existe(self):
        llamadas = []
        r = self.correr(agente_buzon_encargos=lambda raiz, ahora: llamadas.append((raiz, ahora)) or {"ok": True})
        self.assertEqual(llamadas, [(self.raiz, NOCHE)])
        self.assertIn("buzon-encargos", r["lanzado"])
        self.correr(seco=True, capacidad=None)
        self.assertEqual(len(llamadas), 1)


class Ola1025STest(unittest.TestCase):
    """Ola 1025S · IMG1025A: el automático decide todas las fuentes y tipos, con tope por ciclo y sin duplicadas."""
    ESQUEMA = json.dumps({"agent": "Hephaestus-NEON", "capabilities": ["ARM64_Vectorization", "Self_Correction"],
                          "allocated_cores": 3})
    RICO = ("## Qué\nUna guía de tono para la comunidad.\n\n## Por qué\n" + "Textos claros que explican cada función sin jerga. " * 30
            + "\n\n- claridad\n- cercanía\n- accesibilidad\n\nVer https://www.w3.org/WAI/ y https://material.io/x y https://a11y.org/\n")

    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); self.home = os.path.join(self.t.name, "h"); self.raiz = os.path.join(self.t.name, "r")
        self.mem = os.path.join(self.raiz, "starseed_memory_root"); os.makedirs(self.home); os.makedirs(self.raiz)
        json.dump({"auto": {"aprobar": True, "reimaginar": True, "umbral": 0.75, "max_reimaginaciones": 2}},
                  open(os.path.join(self.home, "autodesarrollo.json"), "w"))
        self.aplicadas = []

    def tearDown(self):
        self.t.cleanup()

    def _flota(self, raiz, tareas):
        self.__dict__.setdefault("entregadas", []).append([t["id"] for t in tareas])
        return {"accion": "probada", "tareas": len(tareas)}

    def aplicar(self, item):
        self.aplicadas.append(item); return None

    def correr(self, **kw):
        args = dict(ahora=NOCHE, capacidad=CAP, home=self.home, raiz=self.raiz, existe_ruta=lambda r: False,
                    lanzador_diario=lambda: True, lanzador_profundo=lambda *a: True, agente_referencias=lambda raiz, ahora: None,
                    agente_alcance=lambda raiz, ahora: None, agente_buzon_encargos=lambda raiz, ahora: None,
                    agente_sintesis=lambda raiz, ahora: {"ok": True},
                    avisar=lambda texto, telegram: None,
                    motor_formulacion=lambda prompt, rol="codigo": "{}",
                    aplicar_astraura=self.aplicar,
                    datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}, "agentes": {}})
        args.setdefault("a_la_flota", self._flota)
        args.update(kw); return D.ciclo(**args)

    def sembrar(self, lista):
        os.makedirs(os.path.join(self.mem, "imaginacion"), exist_ok=True)
        json.dump({"propuestas": lista}, open(os.path.join(self.mem, "imaginacion", "propuestas.json"), "w", encoding="utf-8"), ensure_ascii=False)

    def props(self):
        return {p["id"]: p for p in json.load(open(os.path.join(self.mem, "imaginacion", "propuestas.json"), encoding="utf-8"))["propuestas"]}

    def astraura(self, ident, nivel="medium", estado="pregunta", **extra):
        p = {"id": "astraura:" + ident, "fuente": "astraura", "titulo": "Esquema de Agente Mutado: Hephaestus-NEON", "cuerpo": self.ESQUEMA,
             "archivos": [], "cita": "astraura:creacion/" + ident, "estado": estado, "auto_firma": "1|1|1|0,75|2",
             "origen": {"fecha": "2026-10-24", "tipo": "creacion", "id": ident, "importance_level": nivel,
                        "requires_user_approval": True, "status": "pending_approval"}}
        p.update(extra); return p

    def libre(self, ident, cuerpo=None, **extra):
        p = {"id": "agentes:a--" + ident, "fuente": "agentes", "agente": "a", "tipo": "contenido", "titulo": "Guía " + ident,
             "cuerpo": self.RICO if cuerpo is None else cuerpo, "archivos": [], "referencias": [], "estado": "nueva", "version": 1,
             "origen": {"fecha": "2026-10-24"}}
        p.update(extra); return p

    def test_la_firma_vieja_alcanza_a_astraura_y_la_aplica_en_su_backend(self):
        self.sembrar([self.astraura("creation_1")])
        r = self.correr()
        p = self.props()["astraura:creation_1"]
        self.assertEqual((p["estado"], p["auto_firma"], p["via"]), ("hecha", D.AD.firma(D.AL.validar_ajustes(
            {"auto": {"aprobar": True, "reimaginar": True}})), "astraura"))
        self.assertEqual(self.aplicadas, [{"item_id": "creation_1", "item_type": "creation"}])
        self.assertEqual((r["aplicadas_astraura"], r["autodesarrolladas"]), (1, 0))  # nunca a la cola de código
        self.assertFalse(os.path.isdir(os.path.join(self.mem, "olas")))

    def test_astraura_dormida_espera_y_tres_rechazos_vuelven_a_tu_lista(self):
        self.sembrar([self.astraura("creation_1"), self.astraura("creation_2", titulo="Otro esquema")])
        llamadas = []
        caida = lambda item: llamadas.append(item) or "el backend 1.58 no responde"
        for minuto in (0, 15, 30):
            self.correr(aplicar_astraura=caida, ahora=NOCHE.replace(minute=minuto))
        self.assertEqual(len(llamadas), 3)  # una por ciclo: si no responde, la segunda espera su turno
        props = self.props()
        self.assertEqual({props[i]["estado"] for i in props}, {"aprobada"})  # un fallo del medio no cuenta
        self.assertIn("no responde", props["astraura:creation_1"]["motivo_destino"])
        rechaza = lambda item: llamadas.append(item) or "el backend 1.58 respondió HTTP 500"
        for minuto in (45, 50, 55):
            self.correr(aplicar_astraura=rechaza, ahora=NOCHE.replace(minute=minuto))
        props = self.props()
        self.assertEqual({props[i]["estado"] for i in props}, {"pregunta"})
        self.assertIn("HTTP 500", props["astraura:creation_2"]["motivo_destino"])
        self.assertNotIn("aprobada_por", props["astraura:creation_2"])

    def test_lo_que_integro_alex_en_genesis_no_va_a_la_cola_de_codigo(self):
        self.sembrar([self.astraura("creation_1", estado="aprobada", decidida="2026-10-23T10:00:00"),
                      self.libre("x", estado="aprobada", auto_firma=None)])
        r = self.correr()
        props = self.props()
        self.assertEqual((props["astraura:creation_1"]["estado"], self.aplicadas), ("hecha", []))  # el servidor ya la aplicó
        self.assertEqual(r["autodesarrolladas"], 0)
        ent = props["agentes:a--x"]
        self.assertEqual((ent["estado"], r["entregables_encargados"]), ("encargada", 1))
        cola = json.load(open(os.path.join(self.mem, "olas", r["cola_entregables"]), encoding="utf-8"))
        self.assertTrue(r["cola_entregables"].startswith("cola-suenos-entregables-"))
        self.assertEqual((cola[0]["tipo"], cola[0]["modo"], cola[0]["salida"]), ("analisis", "libre", ent["entregable"]["salida"]))
        # llega el entregable: hecha, y la fuente «agentes» no lo convierte en otra propuesta
        os.makedirs(os.path.join(self.mem, "imaginacion", "agentes"), exist_ok=True)
        json.dump({"propuestas": [{"titulo": "Guía terminada", "cuerpo": "## Tono\nClaro."}]},
                  open(os.path.join(self.raiz, ent["entregable"]["salida"]), "w", encoding="utf-8"))
        r = self.correr(ahora=NOCHE.replace(minute=15), datos={"diaria": "", "profunda": {}, "astraura": {}, "directores": {}})
        props = self.props()  # (sin «agentes» en los datos: el director lee la carpeta de verdad)
        self.assertEqual((props["agentes:a--x"]["estado"], len(props)), ("hecha", 2))
        self.assertEqual(r["entregables"], {"recibido": 1})

    def test_contenido_rico_se_integra_solo_como_entregable(self):
        self.sembrar([self.libre("rica")])
        r = self.correr()
        p = self.props()["agentes:a--rica"]
        self.assertEqual((p["estado"], p["aprobada_por"], r["entregables_encargados"]), ("encargada", "automatica", 1))
        self.assertEqual(r["decisiones"].get("aprobada"), 1)

    def test_tope_por_ciclo_y_en_vuelo_por_importancia_y_lo_mas_reciente(self):
        flojas = [self.libre("f%02d" % i, cuerpo="Una idea suelta %d." % i, origen={"fecha": "2026-10-%02d" % (1 + i)}) for i in range(30)]
        flojas[0]["importancia_declarada"] = "media"  # la más vieja, pero más importante: entra la primera
        self.sembrar(flojas)
        r = self.correr()
        props = self.props()
        reim = sorted(i for i, p in props.items() if p["estado"] == "reimaginando")
        self.assertEqual((len(reim), r["decisiones"]["aplazadas"], r["reimaginaciones_encargadas"]), (12, 18, 12))
        self.assertIn("agentes:a--f00", reim)
        self.assertIn("agentes:a--f29", reim); self.assertNotIn("agentes:a--f01", reim)
        aplazada = props["agentes:a--f01"]
        self.assertEqual(aplazada["estado"], "nueva"); self.assertNotIn("auto_firma", aplazada); self.assertIn("espera turno", aplazada["motivo_destino"])
        self.assertEqual(self.correr(ahora=NOCHE.replace(minute=15))["decisiones"].get("reimaginando"), 12)
        tercero = self.correr(ahora=NOCHE.replace(minute=30))
        self.assertEqual((tercero["decisiones"].get("reimaginando", 0), tercero["reimaginando"]), (0, 24))  # 24 en vuelo: no sale más

    def test_duplicadas_se_descartan_y_se_queda_la_mas_reciente(self):
        self.sembrar([self.astraura("creation_1792891927"), self.astraura("creation_1792892530"),
                      self.astraura("creation_1792890000", estado="nueva")])
        r = self.correr()
        props = self.props()
        self.assertEqual(r["decisiones"]["duplicadas"], 2)
        for viejo in ("astraura:creation_1792891927", "astraura:creation_1792890000"):
            self.assertEqual((props[viejo]["estado"], props[viejo]["motivo_destino"]), ("descartada", "duplicada de astraura:creation_1792892530"))
        self.assertEqual(props["astraura:creation_1792892530"]["estado"], "hecha")
        self.assertEqual(len(self.aplicadas), 1)

    def test_lo_ya_autorizado_por_astraura_y_lo_importante(self):
        viva = self.astraura("bgauth_1_athena", nivel="high", titulo="⚡ [AUTORIZADO] Permiso Concedido")
        viva["origen"].update(tipo="rama", requires_user_approval=False, status="running")
        self.sembrar([viva, self.astraura("creation_9", nivel="critical_security", titulo="Esquema crítico")])
        self.correr()
        props = self.props()
        self.assertEqual(props["astraura:bgauth_1_athena"]["estado"], "descartada")
        critica = props["astraura:creation_9"]
        self.assertEqual((critica["estado"], critica["importancia"]), ("esperando-aprobacion", "crítica"))
        self.assertEqual(self.aplicadas, [])

    def test_con_presion_de_memoria_encarga_el_analisis_pero_no_lo_pesado(self):
        """Ola 1025S: la Mac casi siempre está en presión 2. Reimaginar y preparar entregables son análisis por
        HTTP en el orquestador vivo (con su propio tope): se encargan igual. Lo pesado (código, aplicar en
        Astraura) espera a que toque ejecutar."""
        viva = self.astraura("bgauth_1_athena", titulo="Autorizada")
        viva["origen"].update(requires_user_approval=False, status="running")
        self.sembrar([viva, self.astraura("creation_1"), self.libre("rica"), self.libre("floja", cuerpo="Idea suelta.")])
        presion = dict(CAP, presion_mac=2)
        r = self.correr(capacidad=presion)
        self.assertFalse(r["toca_ejecutar"]); self.assertIn("presión", r["motivo_toca"])
        props = self.props()  # se escribió aunque no tocara ejecutar
        self.assertEqual(props["astraura:bgauth_1_athena"]["estado"], "descartada")
        self.assertEqual((props["astraura:creation_1"]["estado"], props["agentes:a--rica"]["estado"]), ("aprobada", "encargada"))
        self.assertEqual(props["agentes:a--floja"]["estado"], "reimaginando")
        self.assertIn("tarea", props["agentes:a--floja"]["reimaginacion"])
        self.assertTrue(r["toca_analizar"])
        self.assertEqual((self.aplicadas, r["entregables_encargados"], r["reimaginaciones_encargadas"]), ([], 1, 1))
        self.assertEqual(sorted(self.entregadas[-1]), sorted([props["agentes:a--floja"]["reimaginacion"]["tarea"],
                                                              props["agentes:a--rica"]["entregable"]["tarea"]]))
        r = self.correr(ahora=NOCHE.replace(minute=15))  # vuelve la capacidad: se aplica lo de Astraura
        self.assertEqual((len(self.aplicadas), r["entregables_encargados"], r["reimaginaciones_encargadas"]), (1, 0, 0))
        self.assertEqual(len(self.entregadas[-1]), 2)  # lo que sigue esperando se vuelve a ofrecer (sin repetir)

    def test_sin_proveedores_ni_dato_no_encarga_analisis(self):
        self.sembrar([self.libre("floja", cuerpo="Idea suelta.")])
        r = self.correr(capacidad=dict(CAP, presion_mac=2, proveedores_con_cupo=0))
        self.assertFalse(r["toca_analizar"]); self.assertIn("cupo", r["motivo_analisis"])
        self.assertEqual(r["reimaginaciones_encargadas"], 0)
        r = self.correr(capacidad=None, ahora=NOCHE.replace(minute=15))
        self.assertFalse(r["toca_analizar"]); self.assertIsNone(r["flota"])

    def test_seco_decide_en_memoria_y_no_escribe(self):
        self.sembrar([self.astraura("creation_1"), self.astraura("creation_2")])
        antes = open(os.path.join(self.mem, "imaginacion", "propuestas.json"), encoding="utf-8").read()
        r = self.correr(seco=True)
        self.assertEqual(r["decisiones"], {"duplicadas": 1, "aprobada": 1})
        self.assertEqual(r["estados"], {"descartada": 1, "aprobada": 1})
        self.assertEqual(open(os.path.join(self.mem, "imaginacion", "propuestas.json"), encoding="utf-8").read(), antes)
        self.assertEqual(self.aplicadas, [])

    def test_directores_sigue_siendo_manual(self):
        self.sembrar([{"id": "directores:T1", "fuente": "directores", "titulo": "¿A qué nube?", "estado": "pregunta"},
                      {"id": "directores:T2", "fuente": "directores", "titulo": "¿A qué nube?", "estado": "pregunta"}])
        r = self.correr()
        self.assertEqual({p["estado"] for p in self.props().values()}, {"pregunta"})
        self.assertEqual(r["decisiones"], {})

    def test_una_aprobada_de_alcance_no_genera_tarea(self):
        """INV1025N · R2: aprobar un borrador de alcance lo deja listo para el panel, nunca en la cola."""
        self.sembrar([self.libre("borrador", agente="alcance", estado="aprobada", decidida="2026-10-23T10:00:00")])
        r = self.correr()
        p = self.props()["agentes:a--borrador"]
        self.assertEqual((p["estado"], p["envio"]), ("aprobada", "pendiente"))
        self.assertEqual((r["autodesarrolladas"], r["entregables_encargados"]), (0, 0))
        self.assertIsNone(r["cola"]); self.assertIsNone(r["cola_entregables"])
        self.assertFalse(os.path.isdir(os.path.join(self.mem, "olas")))

    def test_un_borrador_de_alcance_no_se_mueve_solo_ni_con_auto_ni_con_jev(self):
        """INV1025N · R8: alta y crítica nunca solas; el alcance lo dice explícito y Jev ni se consulta."""
        preguntas = []
        self.sembrar([self.libre("borrador", agente="alcance")])
        r = self.correr(consejo=lambda p: preguntas.append(p["id"]) or {"p": 0.99})
        p = self.props()["agentes:a--borrador"]
        self.assertEqual((p["estado"], p["importancia"]), ("esperando-aprobacion", "alta"))
        self.assertEqual((r["autodesarrolladas"], r["esperando_aprobacion"]), (0, 1))
        self.assertNotEqual(p.get("aprobada_por"), "automatica")
        self.assertEqual(preguntas, [])

    def test_el_director_llama_al_agente_de_alcance_si_existe(self):
        llamadas = []
        r = self.correr(agente_alcance=lambda raiz, ahora: llamadas.append((raiz, ahora)) or {"ok": True})
        self.assertEqual(llamadas, [(self.raiz, NOCHE)])
        self.assertIn("alcance", r["lanzado"])
        self.correr(seco=True, capacidad=None)
        self.assertEqual(len(llamadas), 1)

    def test_item_astraura(self):
        self.assertEqual(D.item_astraura(self.astraura("c1")), {"item_id": "c1", "item_type": "creation"})
        rama = self.astraura("b1"); rama["origen"]["tipo"] = "rama"
        self.assertEqual(D.item_astraura(rama)["item_type"], "branch")
        self.assertIsNone(D.item_astraura(self.libre("x")))


class EGMRevisionTest(unittest.TestCase):
    """Pruebas de la integración con EGM revision (RPO1104E)."""

    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.home = os.path.join(self.t.name, "h")
        self.raiz = os.path.join(self.t.name, "r")
        self.mem = os.path.join(self.raiz, "starseed_memory_root")
        os.makedirs(self.home)
        os.makedirs(self.raiz)
        # No escribimos autodesarrollo.json: usa valores por defecto (auto.aprobar=False, umbral 0.6)

    def tearDown(self):
        self.t.cleanup()

    def _flota(self, raiz, tareas):
        self.__dict__.setdefault("entregadas", []).append([t["id"] for t in tareas])
        return {"accion": "probada", "tareas": len(tareas)}

    def _correr(self, llamar_egm=None, **kw):
        args = dict(ahora=NOCHE, capacidad=CAP, home=self.home, raiz=self.raiz, existe_ruta=lambda r: True,
                    lanzador_diario=lambda: True, lanzador_profundo=lambda *a: True,
                    agente_referencias=lambda raiz, ahora: None,
                    agente_alcance=lambda raiz, ahora: None,
                    agente_buzon_encargos=lambda raiz, ahora: None,
                    agente_sintesis=lambda raiz, ahora: {"ok": True},
                    avisar=lambda texto, telegram: None,
                    motor_formulacion=lambda prompt, rol="codigo": "{}",
                    datos={"diaria": MD, "profunda": {}, "astraura": {}, "directores": {}, "agentes": {}})
        args.setdefault("a_la_flota", self._flota)
        if llamar_egm is not None:
            args["llamar_egm"] = llamar_egm
        args.update(kw)
        return D.ciclo(**args)

    def test_egm_revision_bloquea_no_encola_ola(self):
        """Si la revisión EGM devuelve objeción 'bloquea', la ola no se encola."""
        def llamar_bloquea(prompt, modelo):
            return "bloquea: La ola no tiene objetivo claro\nimporta: Falta contexto"
        r = self._correr(llamar_egm=llamar_bloquea)
        self.assertEqual(r["autodesarrolladas"], 0)
        self.assertIsNone(r.get("cola"))
        props_file = os.path.join(self.mem, "imaginacion", "propuestas.json")
        props = json.load(open(props_file, encoding="utf-8"))
        # La propuesta debe quedar en estado descartada con motivo EGM
        self.assertTrue(any(p.get("estado") == "descartada" and p.get("motivo_destino", "").startswith("EGM:") for p in props.get("propuestas", [])))

    def test_egm_revision_sin_bloquea_encola_ola(self):
        """Si la revisión EGM no tiene objeciones 'bloquea', la ola se encola normalmente."""
        def llamar_sin_bloquea(prompt, modelo):
            return "importa: Podría mejorar el orden\nmenor: Detalle de estilo"
        r = self._correr(llamar_egm=llamar_sin_bloquea)
        self.assertEqual(r["autodesarrolladas"], 1)
        self.assertIsNotNone(r.get("cola"))

    def test_egm_revision_error_red_encola_como_hoy(self):
        """Si la revisión EGM falla (red/modelo), la ola se encola como hoy."""
        def llamar_falla(prompt, modelo):
            raise ConnectionError("sin red")
        r = self._correr(llamar_egm=llamar_falla)
        self.assertEqual(r["autodesarrolladas"], 1)
        self.assertIsNotNone(r.get("cola"))

    def test_egm_revision_sin_modelos_encola_como_hoy(self):
        """Si no hay modelos disponibles, la ola se encola como hoy."""
        r = self._correr(llamar_egm=None)
        self.assertEqual(r["autodesarrolladas"], 1)
        self.assertIsNotNone(r.get("cola"))


if __name__ == "__main__":
    unittest.main()


def test_aviso_lento_no_tumba_el_ciclo(monkeypatch, tmp_path):
    """(1102) `hermes send` que pasa de 40 s ya no lanza TimeoutExpired fuera de _avisar_real."""
    import subprocess as sp, importlib
    da = importlib.import_module("director_autodesarrollo")
    falso = tmp_path / "hermes"; falso.write_text("#!/bin/sh\n"); falso.chmod(0o755)
    monkeypatch.setattr(da.shutil, "which", lambda n: str(falso))
    def lento(*a, **k): raise sp.TimeoutExpired(a[0], 40)
    monkeypatch.setattr(da.subprocess, "run", lento)
    da._avisar_real("prueba", True)  # no debe lanzar


def test_piezas_direccion_incluye_director():
    """IMG1102C: piezas_direccion debe incluir director_autodesarrollo en el A1."""
    import oracle_nodo as ON
    piezas = ON.piezas_direccion("/tmp")
    nombres = [p[0] for p in piezas]
    assert "director" in nombres
    assert any("director_autodesarrollo.py" in p[1] for p in piezas)



def test_1103_huecos_fuera_del_inventario(tmp_path):
    import json as _j, os as _o, sys as _s, time as _t
    _s.path.insert(0, _o.path.dirname(_o.path.abspath(__file__)))
    import director_autodesarrollo as _D
    inv = {"contenedores": [
        {"id": "nube-gh", "estado": "usable", "agentes_libres": 24},
        {"id": "oracle", "estado": "listo", "agentes_libres": 2},
        {"id": "claude-nube", "estado": "listo", "agentes_libres": 4},
        {"id": "cloudroom", "estado": "no_disponible", "agentes_libres": 5}]}
    assert _D.huecos_fuera(inv, ahora=1000, mtime=900) == (2, 24)
    assert _D.huecos_fuera(inv, ahora=10_000, mtime=10) == (0, 0)
    assert _D.huecos_fuera(None) == (0, 0)
    (tmp_path / "gobernador.json").write_text(_j.dumps({"maximo": 2, "trabajando": 2, "presion": 2}))
    (tmp_path / "salud-proveedores.json").write_text(_j.dumps({"nim": {"estado": "ok"}}))
    c = tmp_path / "contenedores.json"
    c.write_text(_j.dumps(inv))
    cap = _D.medir_capacidad(str(tmp_path), contenedores=str(c))
    assert cap["huecos_nube"] == 24 and cap["huecos_a1"] == 2 and cap["huecos_mac"] == 0
    assert _D.medir_capacidad(str(tmp_path))["huecos_nube"] == 0   # home de pruebas: no lee el inventario real


def test_1103_ultima_profunda_de_la_semana(tmp_path):
    import json as _j, os as _o, sys as _s
    from datetime import datetime as _dt
    _s.path.insert(0, _o.path.dirname(_o.path.abspath(__file__)))
    import director_autodesarrollo as _D
    for fecha, top in (("2026-10-20", [{"titulo": "vieja"}]), ("2026-10-31", [{"titulo": "de la sesión"}]), ("2026-11-01", None)):
        (tmp_path / fecha).mkdir()
        if top is not None:
            (tmp_path / fecha / "consolidado.json").write_text(_j.dumps({"top": top}))
    fecha, c = _D.ultima_profunda(str(tmp_path), _dt(2026, 11, 2, 20, 0))
    assert fecha == "2026-10-31" and c["top"][0]["titulo"] == "de la sesión"
    assert _D.ultima_profunda(str(tmp_path), _dt(2026, 11, 20, 0, 0)) == ("", {})
    assert _D.ultima_profunda(str(tmp_path / "no-existe"), _dt(2026, 11, 2)) == ("", {})


def test_id_de_tarea_sin_espacios_ni_acentos_1106i():
    import re as _re
    tid = D.id_de_tarea("diaria:endurecer el sandbox del iframe de código del lienzo")
    assert tid.startswith("IMG-diaria-endurecer-el-sandbox-del-iframe-d-")
    assert _re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tid)
    assert D.id_de_tarea("agentes:reimaginada-profunda") == "IMG-agentes-reimaginada-profunda"
    assert D.id_de_tarea("x: ñandú — ¿sí?") == "IMG-x-nandu-si"
    largo = "agentes:referencias-diseno--agentes-referencias-diseno-2026-12-31-1-"
    assert D.id_de_tarea(largo + "1") != D.id_de_tarea(largo + "2"), "dos propuestas nunca comparten tarea"
    assert D.id_de_tarea(largo + "1") == D.id_de_tarea(largo + "1") and len(D.id_de_tarea(largo + "1")) <= 64


def test_fusion_con_disco_respeta_lo_decidido_durante_el_ciclo_1106():
    a0 = {"id": "a", "estado": "pregunta", "utilidad": 1.0}
    b0 = {"id": "b", "estado": "nueva"}
    d0 = {"id": "d", "estado": "nueva", "utilidad": 1.0}
    inicial = {p["id"]: D.huella_propuesta(p) for p in (a0, b0, d0)}
    ciclo = [dict(a0), dict(b0, estado="descartada"), dict(d0, estado="encargada")]
    # Mientras, Genesis integra «a», reescribe «d» igual (JavaScript guarda 1.0 como 1) y nace «c».
    disco = {"propuestas": [dict(a0, estado="aprobada", decidida="X"), dict(b0), dict(d0, utilidad=1),
                            {"id": "c", "estado": "nueva"}]}
    fuera = D.fusionar_con_disco(inicial, ciclo, disco)
    assert [(p["id"], p["estado"]) for p in fuera] == [("a", "aprobada"), ("b", "descartada"), ("d", "encargada"),
                                                        ("c", "nueva")]
    assert D.fusionar_con_disco(inicial, ciclo, []) == ciclo

    def test_es_publicacion_de_main(self):
        """Probar la nueva función es_publicacion_de_main."""
        import director_autodesarrollo as D
        
        # Propuesta que es de Alex y en su título aparece "publicar"
        p1 = {"id": "diaria:pub-1", "fuente": "diaria", "titulo": "Publicar main", "cuerpo": "Publicar main en production", "estado": "nueva"}
        self.assertTrue(D.AD.es_publicacion_de_main(p1))
        
        # Propuesta que es de Alex y en su título aparece "publicación"
        p2 = {"id": "diaria:pub-2", "fuente": "diaria", "titulo": "Publicación de main", "cuerpo": "Publicación de main", "estado": "nueva"}
        self.assertTrue(D.AD.es_publicacion_de_main(p2))
        
        # Propuesta que es de Alex y en su título aparece "desplegar"
        p3 = {"id": "diaria:pub-3", "fuente": "diaria", "titulo": "Desplegar a Vercel", "cuerpo": "Desplegar main a Vercel", "estado": "nueva"}
        self.assertTrue(D.AD.es_publicacion_de_main(p3))
        
        # Propuesta que es de Alex y en su título aparece "deploy"
        p4 = {"id": "diaria:pub-4", "fuente": "diaria", "titulo": "Deploy a vercel", "cuerpo": "Deploy main a vercel", "estado": "nueva"}
        self.assertTrue(D.AD.es_publicacion_de_main(p4))
        
        # Propuesta que es de Alex y en su título aparece "vercel"
        p5 = {"id": "diaria:pub-5", "fuente": "diaria", "titulo": "Arreglar vercel", "cuerpo": "Arreglar vercel", "estado": "nueva"}
        self.assertTrue(D.AD.es_publicacion_de_main(p5))
        
        # Propuesta que es de Alex pero en su título NO aparece ninguna palabra clave
        p6 = {"id": "diaria:pub-6", "fuente": "diaria", "titulo": "Arreglar bug", "cuerpo": "Arreglar un bug de main", "estado": "nueva"}
        self.assertFalse(D.AD.es_publicacion_de_main(p6))
        
        # Propuesta que NO es de Alex (no toca algo que solo decide Alex)
        p7 = {"id": "diaria:pub-7", "fuente": "diaria", "titulo": "Arreglar el lector", "cuerpo": "Arreglar el lector de archivos", "estado": "nueva"}
        self.assertFalse(D.AD.es_publicacion_de_main(p7))
        
        # Propuesta que es de Alex pero en su título la palabra clave no está presente en su texto
        p8 = {"id": "diaria:pub-8", "fuente": "diaria", "titulo": "Arreglar cosa", "cuerpo": "Arreglar algo de vercel", "estado": "nueva"}
        self.assertFalse(D.AD.es_publicacion_de_main(p8))

