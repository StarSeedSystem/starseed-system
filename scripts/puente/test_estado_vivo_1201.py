import unittest
from unittest.mock import patch
from estado_vivo import generar_estado_vivo

class TestEstadoVivo(unittest.TestCase):
    @patch('estado_vivo.get_nodos_estado')
    @patch('estado_vivo.get_canales_estado')
    @patch('estado_vivo.get_proyectos_estado')
    @patch('estado_vivo.get_versiones_estado')
    @patch('estado_vivo.get_permisos_estado')
    def test_generar_estado_vivo(self, mock_permisos, mock_versiones, mock_proyectos, mock_canales, mock_nodos):
        # Mock de datos de prueba
        mock_nodos.return_value = {"nodos": [{"id": "nodo-1", "estado": "online", "version": "1.0.0"}]}
        mock_canales.return_value = {"canales": [{"id": "CAN1201M", "estado": "activo"}]}
        mock_proyectos.return_value = {"proyectos": [{"id": "RES1201C", "estado": "sincronizado"}]}
        mock_versiones.return_value = {"versiones": [{"id": "v1", "estado": "producción", "lecciones": "evitar fallos"}]}
        mock_permisos.return_value = {"permisos": {"nodo-1": ["lectura", "escritura"]}}

        # Ejecutar la función
        estado = generar_estado_vivo()

        # Verificar que los datos mock se usaron correctamente
        self.assertEqual(estado["nodos"], {"nodos": [{"id": "nodo-1", "estado": "online", "version": "1.0.0"}]})
        self.assertEqual(estado["canales"], {"canales": [{"id": "CAN1201M", "estado": "activo"}]})
        self.assertEqual(estado["proyectos"], {"proyectos": [{"id": "RES1201C", "estado": "sincronizado"}]})
        self.assertEqual(estado["versiones"], {"versiones": [{"id": "v1", "estado": "producción", "lecciones": "evitar fallos"}]})
        self.assertEqual(estado["permisos"], {"permisos": {"nodo-1": ["lectura", "escritura"]}})

if __name__ == '__main__':
    unittest.main()
