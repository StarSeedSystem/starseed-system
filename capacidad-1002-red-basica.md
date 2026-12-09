# Capacidad Red Básica · PRUEBA-001

**Objetivo:** Verificar conectividad y respuesta del router de malla en condiciones normales.

**Archivos nuevos:**
- `pruebas_malla.py` – Módulo de prueba de conectividad (1 archivo, ~80 líneas)
- `tests/test_rediscover.py` – Pruebas de rediscover y estado del router

**Dependencias:** Ninguna (depende [])

**Prompt (español):**
Desarrollar un módulo de pruebas puro que ejecute 5 órdenes de prueba `correr B4-...` al router de malla y verifique que todas responden correctamente. El módulo debe:
1. Importar solo funciones del router sin credenciales ni red externa
2. Ejecutar `correr B4-001` a `correr B4-005` con delay de 65s entre cada una
3. Capturar el resultado `prueba-fin` de cada orden
4. Devolver un reporte JSON con: id prueba, estado (OK/FAIL), tiempo de respuesta, y el texto exacto de `prueba-fin`
5. No tocar GitHub, no usar credenciales, no compilar nada

Este módulo es independiente de cualquier otro trabajo y no depende de otros encargos.