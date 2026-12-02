# architecture/estado-vivo-metagenesis.md

## Estado Vivo de MetaGenesis
Un índice único que sincroniza nodos, neuronas, canales, proyectos, versiones y permisos.

### Estructura del Índice
- **Nodos y Neuronas:** estado, versión, almacenamiento/procesamiento.
- **Canales y Medios:** estado y configuración de canales de producción.
- **Proyectos:** estado de copias (RES1201C) y encargos en `main`.
- **Versiones:** historial, fallos y lecciones aprendidas (RES1201C/V).
- **Permisos y Accesos:** qué tiene concedido cada medio (sin valores secretos).

### Implementación
- El archivo `scripts/puente/estado_vivo.py` genera un índice con datos mock de nodos, canales, proyectos, versiones y permisos.
- Se guarda en la Mac, replicado en `Maggabox` y `A1`.
- MetaGenesis lo sirve a las vistas y chats (Telegram, Hermes, Antigravity, Astraura).

### Pruebas
- `scripts/puente/test_estado_vivo_1201.py` verifica la generación del estado vivo con datos mock.
- Usa unittest estándar de Python para pruebas unitarias.

### Vista "Estado vivo" (UI)
- Secciones plegables en Genesis (frescura de datos).
- Enlaces automáticos a las lecciones de `historial_eventos.py`.
