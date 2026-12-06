# Espacios dedicados y reparto de recursos (ESP1205 · LIM1206)

Regla de Maggasukha (05-12 23:39, repetida el 06-12 03:19): los directores manejan la selección automática de herramientas y la distribución de los recursos; reparten las capacidades haciendo espacios dedicados a los desarrollos más laboriosos y prioritarios, ordenan, pausan y reanudan procesos y agentes, y consideran siempre todos los nodos sincronizados a través de MetaGenesis.

## Qué es un espacio
La petición de un director: «necesito una máquina para este trabajo». Lleva título, orden, prioridad (1 urgente, 2 normal, 3 cuando se pueda), nodos candidatos (`mac`, `maggabox`, `a1`), requisitos (carga, presión de memoria, swap, RAM libre, procesos que estorban, `claude`) y plazos.

## Cómo se reparte
El gobernador de recursos (launchd, cada 60 s) da una vuelta:
1. Mide cada nodo candidato.
2. Si un nodo cumple, lanza ahí el trabajo en su carpeta `~/.starseed/espacios/<id>/` (salida y código de salida).
3. Si ninguno cumple y la petición ya esperó `espera_min`, su nodo CEDE: el enjambre deja de lanzar agentes nuevos. Lo que está en marcha termina; nada se congela ni se mata.
4. Cuando el nodo cumple, lanza; mientras dura, sigue reteniendo; al acabar suelta y el enjambre se reanuda solo.
5. Si tras `ceder_max_min` no hubo hueco, suelta, aplaza una hora y reintenta; nunca retiene para siempre. La retención caduca sola a los 4 minutos si el gobernador muere.

## Límite de uso del plan de Claude (LIM1206)
- `equipo_claude.llamar` reconoce el aviso «You've hit your … limit · resets H:MMam», guarda la hora de reinicio en `~/.starseed/produccion/equipo-claude/limite.json` y no vuelve a llamar hasta entonces: el paso espera o va a otro motor.
- Un espacio con requisito `"claude": true` no arranca mientras Claude descansa y NO hace ceder a su nodo por eso.
- `mesa_previz.py` sale con código 75 si no produjo ningún veredicto por el límite (3 por otra causa): el espacio queda «fallido», no «hecho».

## Uso
- Pedir: `ESP.pedir(titulo, orden, pide=…, prioridad=…, nodos=[…], requisitos={…})` o `espacios_dedicados.py pedir '<json>'`; también por la herramienta del director en el MCP.
- Ver: `espacios_dedicados.py estado`; sucesos en `~/.starseed/espacios/sucesos.jsonl`.
- Cancelar: `espacios_dedicados.py cancelar <id>`.
- El director audiovisual ya pide espacio para su taller en vez de lanzarlo él (con reposo para no insistir en bucle).

## Pendiente
- Que la mesa de bocetos pase a Gemini o a la flota cuando Claude descansa, en vez de esperar.
- Panel en el Mando.

Código: `scripts/puente/espacios_dedicados.py`, `gobernador-recursos.py`, `equipo_claude.py`, `mesa_previz.py`. Pruebas: `test_espacios_dedicados.py`, `test_equipo_claude.py`.

---

## Render remoto de Blender (SOL1206A · NOD1206)

### Problema
Hoy los bocetos solo se renderizan en la Mac (8 GB, siempre cargada) y la Maggabox (4 núcleos, 3 GB libres, carga 0,2) no hace nada.

### Solución
`scripts/arsenal/render_remoto.py` ejecuta renders de Blender sin interfaz en nodos remotos (Maggabox, A1), dejando libre la Mac para el enjambre.

#### Flujo
1. **Entrada**: `<nodo> <carpeta_taller> <spec.json> [--formato 16x9]`
2. **spec.json** define: escena, frames, motor (CYCLES/EEVEE), salida, formato, recursos_polyhaven
3. **Preparación**: copia al nodo SOLO lo necesario (motor.py, spec, recursos Poly Haven de la caché)
4. **Ejecución**: `blender -b -P motor.py -- <spec>` con CYCLES en CPU, hilos = núcleos-1, tope de tiempo/memoria
5. **Recuperación**: trae fotogramas y registro a la misma ruta `salida/` que usa la Mac

#### Nodos y preferencia
Orden de preferencia: **maggabox** → **a1** → **mac** (solo si los otros no cumplen o no contestan).

- **Maggabox**: Blender 5.2.3 oficial en `~/StarSeed-almacen/arsenal/blender/blender`, 4 núcleos, 3 GB RAM libre, tope 3600s, hilos=3
- **A1**: 8 núcleos, 6 GB RAM libre, tope 7200s, hilos=7
- **Mac**: último recurso, 8 GB, tope 3600s, hilos=6

#### Integración con espacios dedicados
- Un espacio de tipo `render` (`tipo: "render"`) usa `REQUISITOS_RENDER` (más estrictos: carga_max=6.0, ram_libre_min_mb=2000, swap_max_pct=80) y `nodos` fijos en orden de preferencia: maggabox, a1, mac
- Lleva `ordenes` por nodo (cada nodo puede tener su comando específico)
- El gobernador mide cada nodo y lanza donde haya hueco
- **Cerrojo Blender**: nunca dos Blender a la vez en un nodo (bloqueo por tipo render en `decidir()`)
- Cierra el grupo de procesos si se pasa de `duracion_max_min`

#### Integración con render_previz
`scripts/arsenal/render_previz.py` acepta `--nodo auto` y delega en `render_remoto`:
- `--nodo auto`: usa `render_remoto.seleccionar_nodo()` para elegir maggabox, a1 o mac según disponibilidad real (sin lanzar render de prueba)
- `--nodo maggabox|a1|mac`: usa el nodo especificado directamente
- Copia los frames resultantes de `carpeta_taller/salida/` a la carpeta de salida solicitada

#### Pruebas
- `scripts/arsenal/test_render_remoto.py`: 18 pruebas con dobles (sin red ni Blender real)
- `scripts/puente/test_espacios_dedicados.py`: 27 pruebas (no rotas)

Código: `scripts/arsenal/render_remoto.py`, `scripts/arsenal/render_previz.py`, `scripts/puente/espacios_dedicados.py`.
Pruebas: `scripts/arsenal/test_render_remoto.py`, `scripts/puente/test_espacios_dedicados.py`.
