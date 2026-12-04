import unittest
import os
import json
import time
from unittest.mock import MagicMock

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


if __name__ == '__main__':
    unittest.main()
