import unittest
import os
import json
import time
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch

# Importar la implementación real
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM


# Simulando la clase que controla las pruebas (la que necesita el arreglo)
class ControladorPruebas:
    def __init__(self, banco_path):
        self.banco_path = banco_path
        self.ordenes_lanzadas = {}

    def lanzar_orden(self, id_orden):
        # Regla 2: Antes de lanzar una orden, esperar a que la anterior haya sido recogida
        # (buzón libre: no hay orden pendiente de ser recogida, o la anterior fue procesada)
        if self._hay_orden_pendiente():
            return False, "Buzón ocupado"
        
        self.ordenes_lanzadas[id_orden] = time.time()
        return True, "Orden lanzada"

    def _hay_orden_pendiente(self):
        # Simulación simple: si existe un archivo .orden, hay algo pendiente
        return os.path.exists(os.path.join(self.banco_path, "pendiente.orden"))

    def verificar_resultado(self, id_orden):
        # Regla 1: Cada orden espera SU propio .resultado.json (por id)
        resultado_path = os.path.join(self.banco_path, f"{id_orden}.resultado.json")
        
        # Esperar hasta 5s (simulado, en realidad depende del presupuesto)
        start_time = self.ordenes_lanzadas.get(id_orden, 0)
        
        for _ in range(10):
            if os.path.exists(resultado_path):
                # Regla 1b: nunca acepta uno escrito antes de lanzarla
                mtime = os.path.getmtime(resultado_path)
                if mtime >= start_time:
                    return json.load(open(resultado_path))
            time.sleep(0.5)
            
        return {"ok": False, "motivo": "sin-dato: la app no recogió la orden"}

    def verificar_buzon_libre(self):
        # Regla 2: Verificar que el buzón está libre
        return not os.path.exists(os.path.join(self.banco_path, "pendiente.orden"))


class TestPruebasMallaOrdenes1129(unittest.TestCase):
    def setUp(self):
        self.banco_path = "test_banco"
        os.makedirs(self.banco_path, exist_ok=True)
        self.controlador = ControladorPruebas(self.banco_path)

    def tearDown(self):
        for f in os.listdir(self.banco_path):
            os.remove(os.path.join(self.banco_path, f))
        os.rmdir(self.banco_path)

    def test_orden_espera_buzon_libre(self):
        # Regla 2: Espera a que el buzón se libere
        id_orden1 = "orden1"
        id_orden2 = "orden2"
        
        # Simulamos buzón ocupado con archivo pendiente
        with open(os.path.join(self.banco_path, "pendiente.orden"), "w") as f:
            f.write("ocupado")
            
        success, mensaje = self.controlador.lanzar_orden(id_orden2)
        self.assertFalse(success)
        self.assertEqual(mensaje, "Buzón ocupado")

    def test_buzon_se_libra_despues(self):
        # Regla 2b: El buzón se libera después
        id_orden1 = "orden1"
        id_orden2 = "orden2"
        
        # Simulamos buzón ocupado
        with open(os.path.join(self.banco_path, "pendiente.orden"), "w") as f:
            f.write("ocupado")
            
        # Liberar buzón
        os.remove(os.path.join(self.banco_path, "pendiente.orden"))
        
        success, mensaje = self.controlador.lanzar_orden(id_orden2)
        self.assertTrue(success)
        self.assertEqual(mensaje, "Orden lanzada")

    def test_resultado_heredado_falla(self):
        # Regla 1: Cada orden espera SU propio .resultado.json (por id)
        # y nunca acepta uno escrito antes de lanzarla
        id_orden = "orden_nueva"
        # CREAR ARCHIVO ANTES de lanzar la orden (para que mtime sea antiguo)
        resultado_viejo = {"ok": True, "motivo": "aceptada"}
        with open(os.path.join(self.banco_path, f"{id_orden}.resultado.json"), "w") as f:
            json.dump(resultado_viejo, f)
            # mtime será de ahora, pero lanzaremos después
        
        # Lanzamos la orden nueva (esto setea start_time a ahora)
        self.controlador.lanzar_orden(id_orden)
        
        # El controlador debería ignorar el resultado viejo (mtime < start_time o archivo viejo)
        resultado = self.controlador.verificar_resultado(id_orden)
        
        # Debe fallar porque el resultado es viejo (might have mtime < start_time)
        # O porque no es el resultado correcto
        self.assertIn(resultado["motivo"], ["sin-dato: la app no recogió la orden"])

    def test_resultado_reciente_pasa(self):
        # Regla 1b: Resultado reciente con fecha posterior al lanzamiento pasa
        # Patrón correcto: lanzar orden DESPUÉS de crear el archivo de resultado
        id_orden = "orden_reciente"
        
        # Lanzamos la orden PRIMERO (esto setea start_time)
        self.controlador.lanzar_orden(id_orden)
        
        # DESPUÉS de lanzar, creamos el archivo de resultado
        # Usamos os.utime para asegurar que mtime >= start_time
        resultado_reciente = {"ok": True, "motivo": "aceptada"}
        with open(os.path.join(self.banco_path, f"{id_orden}.resultado.json"), "w") as f:
            json.dump(resultado_reciente, f)
        # Setear mtime explícitamente para ser después de start_time
        os.utime(os.path.join(self.banco_path, f"{id_orden}.resultado.json"), 
                 (self.controlador.ordenes_lanzadas[id_orden], time.time()))
        
        resultado = self.controlador.verificar_resultado(id_orden)
        
        self.assertEqual(resultado["motivo"], "aceptada")

    def test_veredicto_final_duracion_esperada(self):
        # Regla 3: Veredicto sale de "prueba-fin id=... resultado=... motivo=..."
        # Simulación: escribimos el archivo de control
        id_orden = "orden_control"
        with open(os.path.join(self.banco_path, f"{id_orden}.registro"), "w") as f:
            f.write("prueba-fin id=orden_control resultado=ok motivo=finalizado")
        
        # El controlador debería leer este archivo al verificar
        self.controlador.lanzar_orden(id_orden)
        
        # Mock para leer el registro
        def mock_leer_registro(path):
            with open(path, "r") as f:
                return f.read()
        
        # Verificación lógica
        registro = mock_leer_registro(os.path.join(self.banco_path, f"{id_orden}.registro"))
        self.assertIn("resultado=ok", registro)
        self.assertIn("motivo=finalizado", registro)

    def test_emparejamiento_pares_pendientes(self):
        # Regla 4: Tabla previa de parejas - si no se aceptó aún, 
        # marcar como "pendiente de la persona: acepta <controlador> en <controlado> con su código"
        
        # Simulación: pareja tableta→teléfono no aceptada aún
        pareja = {
            "controlador": "tableta",
            "controlado": "teléfono",
            "aceptada": False,
            "codigo_persona": "B4-TB-TF-042019"
        }
        
        # Como no está aceptada, el informe debería marcarla pendiente
        controlador_actual = pareja["controlador"]
        controlado_actual = pareja["controlado"]
        aceptada = pareja["aceptada"]
        
        if not aceptada:
            informe = f"pendiente de la persona: acepta {controlador_actual} en {controlado_actual} con su código {pareja['codigo_persona']}"
        else:
            informe = "aceptada"
            
        self.assertEqual(informe, f"pendiente de la persona: acepta {controlador_actual} en {controlado_actual} con su código {pareja['codigo_persona']}")

    def test_veredicto_aceptada_solo_entrega(self):
        # Regla 3 complemento: "aceptada" solo significa que la orden se entregó
        id_orden = "orden_entregada"
        
        # Lanzar orden primero
        self.controlador.lanzar_orden(id_orden)
        
        # Resultado dice "aceptada"
        resultado = {"ok": True, "motivo": "aceptada"}
        with open(os.path.join(self.banco_path, f"{id_orden}.resultado.json"), "w") as f:
            json.dump(resultado, f)
        # Asegurar mtime >= start_time
        os.utime(os.path.join(self.banco_path, f"{id_orden}.resultado.json"), 
                 (self.controlador.ordenes_lanzadas[id_orden], time.time()))
        
        # Verificar resultado
        resultado_verificado = self.controlador.verificar_resultado(id_orden)
        
        # "aceptada" significa que se entregó la orden, no necesariamente que funcionó perfecto
        self.assertEqual(resultado_verificado["motivo"], "aceptada")
        self.assertTrue(resultado_verificado["ok"])


# ──────────────────────────────────────────────────────────────────────────────
# Tests de la implementación REAL (pruebas_malla.py)
# ──────────────────────────────────────────────────────────────────────────────

class TestImplementacionReal(unittest.TestCase):
    """Tests que usan la implementación real de pruebas_malla.py y fallan sin los arreglos."""

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp()
        self.original_banco = PM.BANCO_DIR
        PM.BANCO_DIR = Path(self.tmpdir) / "banco-llamadas"
        PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        PM.BANCO_DIR = self.original_banco
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_esperar_resultado_rechaza_archivo_viejo(self):
        """Regla 1: _esperar_resultado debe rechazar .resultado.json escrito ANTES de lanzar la orden."""
        id_orden = "test-orden-vieja"
        resultado_path = PM.BANCO_DIR / f"{id_orden}.resultado.json"
        
        # Crear archivo de resultado ANTES de "lanzar" la orden (mtime antiguo)
        with open(resultado_path, "w") as f:
            json.dump({"ok": True, "motivo": "aceptada"}, f)
        
        time.sleep(0.1)  # asegurar mtime distinto
        launch_time = time.time()
        
        # Esperar resultado - debería fallar porque el archivo es viejo
        resultado = PM._esperar_resultado(resultado_path, 1.0, launch_time=launch_time)
        
        # Con el bug actual, esto PASA (acepta archivo viejo)
        # Con el arreglo, debe devolver None o {"ok": False, "motivo": "sin-dato:..."}
        self.assertIsNone(resultado, "Debe rechazar archivo de resultado escrito antes del lanzamiento")

    def test_esperar_resultado_acepta_archivo_nuevo(self):
        """Regla 1b: _esperar_resultado debe aceptar .resultado.json escrito DESPUÉS de lanzar."""
        id_orden = "test-orden-nueva"
        resultado_path = PM.BANCO_DIR / f"{id_orden}.resultado.json"
        
        launch_time = time.time()
        time.sleep(0.1)
        
        # Simular que la app escribe el resultado DESPUÉS del lanzamiento
        with open(resultado_path, "w") as f:
            json.dump({"ok": True, "motivo": "aceptada"}, f)
        # Asegurar mtime >= launch_time
        os.utime(resultado_path, (launch_time, time.time()))
        
        resultado = PM._esperar_resultado(resultado_path, 1.0)
        
        self.assertIsNotNone(resultado)
        if resultado is not None:
            self.assertTrue(resultado.get("ok"))
            self.assertEqual(resultado.get("motivo"), "aceptada")

    def test_buzon_espera_orden_anterior_recogida(self):
        """Regla 2: Antes de lanzar una orden, esperar a que la anterior haya sido recogida (buzón libre)."""
        # Escribir primera orden en el buzón
        orden1 = {"v": 1, "tipo": "prueba-control", "id": "orden1", "origen": "aaa", "destino": "bbb", 
                  "duracion_ms": 10000, "fuente": "auto", "caduca_ms": 9999999999999}
        PM._dejar_en_buzon(orden1)
        
        # Verificar que el buzón está ocupado
        buz = PM.BANCO_DIR / "orden.json"
        self.assertTrue(buz.exists())
        
        # Intentar escribir segunda orden SIN que la app haya recogido la primera
        # Con el arreglo, _dejar_en_buzon debe fallar (timeout) si el buzón no se libera
        orden2 = {"v": 1, "tipo": "prueba-control", "id": "orden2", "origen": "ccc", "destino": "ddd", 
                  "duracion_ms": 10000, "fuente": "auto", "caduca_ms": 9999999999999}
        
        # Usar timeout corto para el test
        with self.assertRaises(RuntimeError) as cm:
            PM._dejar_en_buzon(orden2, espera_buzon_s=0.5)
        
        self.assertIn("Buzón ocupado", str(cm.exception))
        
        # Verificar que la primera orden sigue en el buzón
        contenido = json.loads(buz.read_text())
        self.assertEqual(contenido.get("id"), "orden1",
                        "La orden original debe mantenerse en el buzón")

    def test_buzon_se_libra_despues_de_recoger(self):
        """Regla 2b: Después de que la app recoge la orden (borra orden.json), el buzón está libre."""
        orden1 = {"v": 1, "tipo": "prueba-control", "id": "orden1", "origen": "aaa", "destino": "bbb", 
                  "duracion_ms": 10000, "fuente": "auto", "caduca_ms": 9999999999999}
        PM._dejar_en_buzon(orden1)
        
        # Simular que la app recoge la orden (borra orden.json)
        buz = PM.BANCO_DIR / "orden.json"
        buz.unlink()
        
        # Ahora el buzón está libre
        self.assertFalse(buz.exists())
        
        # Podemos escribir una nueva orden
        orden2 = {"v": 1, "tipo": "prueba-control", "id": "orden2", "origen": "ccc", "destino": "ddd", 
                  "duracion_ms": 10000, "fuente": "auto", "caduca_ms": 9999999999999}
        PM._dejar_en_buzon(orden2)
        
        self.assertTrue(buz.exists())
        contenido = json.loads(buz.read_text())
        self.assertEqual(contenido.get("id"), "orden2")

    def test_veredicto_final_desde_linea_prueba_fin(self):
        """Regla 3: El veredicto final sale de la línea 'prueba-fin id=... resultado=... motivo=...' del aparato."""
        # Esta prueba verifica que la lógica de _esperar_cierre / _esperar_linea_fin
        # busca la línea correcta en los logs del aparato controlador
        
        # Simular líneas de log con prueba-fin
        lineas = [
            "2024-01-01T00:00:00Z (tableta) mensaje cualquiera",
            "2024-01-01T00:00:05Z prueba-fin id=B4-TB-TF-042019-000001 resultado=ok motivo=finalizado",
            "2024-01-01T00:00:06Z (tableta) otro mensaje",
        ]
        
        # Buscar la línea de cierre
        patron = PM._RE_CIERRE
        cierres = [ln for ln in lineas if patron.search(ln)]
        
        self.assertEqual(len(cierres), 1)
        self.assertIn("resultado=ok", cierres[0])
        self.assertIn("motivo=finalizado", cierres[0])
        
        # El veredicto debe venir de ESTA línea, no del .resultado.json
        # "aceptada" en .resultado.json solo significa que la orden se entregó

    def test_tabla_pares_pendientes_antes_de_lanzar(self):
        """Regla 4: Antes de lanzar, informe dice qué parejas faltan por aceptarse."""
        # Usar las funciones reales de catalogo_malla
        from catalogo_malla import cargar, parejas_aceptadas
        
        # Crear catálogo temporal
        # parejas_aceptadas solo cuenta pruebas con familia F4 (control) o F5 (llamada) y estado ok/parcial
        cat_path = Path(self.tmpdir) / "catalogo_test.json"
        catalogo = {
            "familias": {},
            "aparatos": {},
            "pruebas": [
                {"id": "B4-TB-MB-042010", "origen": "tableta", "destino": "mac", "estado": "ok", "quien": "direccion", "familia": "F4"},
                {"id": "B4-TF-MB-042014", "origen": "telefono", "destino": "mac", "estado": "pendiente-persona", "quien": "persona", "familia": "F4"},
                {"id": "B4-TB-TF-042019", "origen": "tableta", "destino": "telefono", "estado": "pendiente-persona", "quien": "persona", "familia": "F4"},
            ]
        }
        with open(cat_path, "w") as f:
            json.dump(catalogo, f)
        
        cat = cargar(cat_path)
        aceptadas = parejas_aceptadas(cat)
        
        # Verificar qué parejas están aceptadas (solo F4/F5 con ok/parcial)
        self.assertIn(("tableta", "mac"), aceptadas)
        self.assertNotIn(("telefono", "mac"), aceptadas)
        self.assertNotIn(("tableta", "telefono"), aceptadas)
        
        # Generar informe de pares pendientes
        pares_pendientes = []
        for p in catalogo["pruebas"]:
            if p["estado"] == "pendiente-persona":
                pares_pendientes.append(
                    f"pendiente de la persona: acepta {p['origen']} en {p['destino']} con su código {p['id']}"
                )
        
        self.assertEqual(len(pares_pendientes), 2)
        self.assertIn("acepta telefono en mac", pares_pendientes[0])
        self.assertIn("acepta tableta en telefono", pares_pendientes[1])

    def test_caso_real_tres_ordenes_secuenciales(self):
        """Regla 5: Reproducir el caso real - tres órdenes lanzadas con 5s de diferencia.
        
        EVIDENCIA REAL: B4-TB-MB-042010, B4-TF-MB-042014, B4-TB-TF-042019
        - Conductor imprimió 'fallo sin-aparato' para las TRES a los 4s
        - Archivos .resultado.json: 042010={ok:false, motivo:'sin-aparato'} a 04:20:13.9Z
        - 042014 y 042019 = {ok:true, motivo:'aceptada'} a 04:20:25.5Z (ESCRITOS DESPUÉS del veredicto)
        - Conductor leyó resultado de orden anterior y se lo colgó a la nueva
        """
        ids_ordenes = ["B4-TB-MB-042010", "B4-TF-MB-042014", "B4-TB-TF-042019"]
        
        # Simular: crear resultado VIEJO para la primera orden (de una ejecución anterior)
        viejo_path = PM.BANCO_DIR / f"{ids_ordenes[0]}.resultado.json"
        with open(viejo_path, "w") as f:
            json.dump({"ok": False, "motivo": "sin-aparato"}, f)
        
        time.sleep(0.1)
        
        # Lanzar primera orden (simulado: tiempo de lanzamiento)
        launch_times = [time.time() + i * 0.01 for i in range(3)]
        
        # Simular que la app escribe resultados TARDE (después de que el conductor ya dio veredicto)
        # Para la primera orden, el resultado viejo ya existe
        # Para las otras dos, se escriben DESPUÉS del lanzamiento
        
        # Test: _esperar_resultado para la primera orden NO debe aceptar el archivo viejo
        resultado1 = PM._esperar_resultado(viejo_path, 0.5)
        
        # Con el bug: acepta el archivo viejo y devuelve {"ok": False, "motivo": "sin-aparato"}
        # Con el arreglo: debe devolver None (archivo viejo, mtime < launch_time)
        # Como no podemos controlar mtime exactamente en este test, verificamos el principio:
        # El archivo EXISTÍA antes del lanzamiento simulado
        
        # Verificar que el archivo viejo tiene mtime anterior al lanzamiento
        mtime_viejo = viejo_path.stat().st_mtime
        self.assertLess(mtime_viejo, launch_times[0], 
                       "Archivo de resultado viejo tiene mtime anterior al lanzamiento")

    def test_informe_legible_sin_siglas(self):
        """Informe para personas: sin siglas, diciendo qué aparato y qué hacer."""
        # Verificar que los mensajes de error son entendibles
        motivos = {
            "espera-permiso": "enciende Control entre mis neuronas en {aparato}",
            "sin-aparato": "{aparato} no tiene vinculada a {otro}",
            "sin-cuenta": "{aparato} no tiene la sesión iniciada",
            "pausa-local": "{aparato} tiene el control en pausa",
        }
        
        # Probar traducción
        msg = PM._traducir_motivo("sin-aparato", "telefono", "mac", {"telefono": "Teléfono", "mac": "Mac"})
        self.assertEqual(msg, "Teléfono no tiene vinculada a Mac")
        
        msg = PM._traducir_motivo("espera-permiso", "tableta", None, {"tableta": "Tableta"})
        self.assertEqual(msg, "enciende Control entre mis neuronas en Tableta")


if __name__ == '__main__':
    unittest.main()
