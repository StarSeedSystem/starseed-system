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
- Órdenes por nodo (`ordenes`) para llevar trabajos a la Maggabox o al A1 (música con ACE-Step, renders sin interfaz).
- Que la mesa de bocetos pase a Gemini o a la flota cuando Claude descansa, en vez de esperar.
- Panel en el Mando.

Código: `scripts/puente/espacios_dedicados.py`, `gobernador-recursos.py`, `equipo_claude.py`, `mesa_previz.py`. Pruebas: `test_espacios_dedicados.py`, `test_equipo_claude.py`.
