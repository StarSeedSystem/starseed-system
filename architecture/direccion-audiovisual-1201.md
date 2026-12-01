# Canal de diseño atendido por la dirección de MetaGenesis, no por NotebookLM (CAN1201G · DAV1201 · PRO1130F)

**Fecha:** 2026-12-01 · **Pedido de Maggasukha** (chat de producción, 00:21–00:27):
- «el canal de diseño sigue sin responder con los directores y procesos multiagénticos completos de MetaGenesis, solo
  está respondiendo con archivos de NotebookLM, lo cual es útil pero no para la dirección principal del canal, más bien
  como herramienta para que los agentes lo usen»;
- «si esta Mac está encendida se puede usar con el resto de medios como el A1 y la Maggabox y las demás capacidades
  completas de MetaGenesis»;
- «los folders de cada proyecto que están en Google Drive también deben sincronizarse mediante las capas de almacenamiento
  de StarSeed OS de mi cuenta con el nodo Maggabox desde la Biblioteca, en cualquier medio, vinculados a MetaGenesis para
  los contextos, bien acomodados en la biblioteca del cerebro StarSeed de mi cuenta».

## 1. Diagnóstico (medido el 01-12)

| Hecho | Evidencia |
|---|---|
| Sus dos pedidos de las 00:06 y las 00:16 («se aprueba el desarrollo… usando toda MetaGenesis… del #3 al #11, pasos 00 a 03» y «te pedí que lo hagas con MetaGenesis… paso por paso con múltiples agentes») recibieron «Recibido ✓», «✅ Preferencia guardada» y un informe de NotebookLM sobre la síntesis del 30-11 | `audiovisual-sync.jsonl` del A1; `cola.json` ids 568779577 y 568779578, plan `tipo: encargo`, `avisado_sin_encargo: True`, `hechos: ['report']` |
| El modo encargo nunca llega a la dirección | `peticiones_telegram.atender`: si `_clientes_de_encargo()` es None (DIR1121B), un encargo se degrada a `notebooklm`/`respuesta`; y aun con clientes, `atender_encargo` solo ejecuta frentes de NotebookLM + Drive (`peticiones_productor`) |
| Una petición se guardó como preferencia | `preferencias.json` clave `preferencia` = texto del pedido de las 00:16 (limpiada el 01-12; respaldo `.antes-prd1201`) |
| Tres pedidos del 29-11 caducaron sin hacerse | `cola.json` 568779549, 568779561 y 568779563, estado `caducada` («Retiro de la cola tras 24 h sin poder hacerla») |
| El espejo A1 → Mando no trajo los mensajes del 01-12 | `starseed_memory_root/mando/director/audiovisual.jsonl` termina el 30-11 17:22 |

## 2. Principio

El chat de diseño lo atiende la **dirección audiovisual de MetaGenesis** con todos sus medios:
- **Mac** (cuando está encendida): el enjambre y sus escritores, Antigravity y Claude cuando hay cupo.
- **A1:** flota gratuita, NotebookLM, Drive y Telegram.
- **Maggabox:** la capa personal y Blender.
- **Contenedores en la nube.**

Cada pedido de trabajo se convierte en **talleres multiagente** con roles. NotebookLM es **una herramienta** que el
director y los agentes consultan; nunca es la respuesta del canal.

**Taller por etapa** (implementado de forma provisional en `~/.starseed/produccion/director-av/director_av.py`):

| Paso | Qué hace |
|---|---|
| INV | Investigación con la respuesta de NotebookLM como insumo |
| VAR | Tres versiones completas: sobria, expresiva y experimental |
| CRI | Crítica con rúbrica y puntuación |
| FIN | Versión recomendada con notas de dirección |
| CRI2 / FIN2 | Segunda vuelta en guion y storyboard |

- Cada paso es una tarea `analisis` en `modo: libre` (`rol: diseno`, `capacidad: alta`) del enjambre, y su salida va a
  `starseed_memory_root/imaginacion/agentes/`.
- La etapa siguiente parte del resultado de la anterior.
- Al cerrar una etapa:
  - un Google Doc en la carpeta de esa etapa (Producción StarSeed);
  - una copia en la capa personal de la Maggabox;
  - una copia en `starseed_memory_root/produccion/produccion-starseed/<NN>/` como contexto de MetaGenesis;
  - la ficha del caso al día;
  - una tarjeta en el chat, como mucho una cada 2 h, salvo que un proyecto termine.

**En marcha:** PRD1201, con #3–#11 y #13 (el pedido del 29-11, «Biblioteca de mensajes de difusión») en sus etapas 00–03.
Son 180 pasos.

## 3. Tareas

### CAN1201G · El bot entrega el trabajo a la dirección (prioridad 100)

- En `peticiones_telegram.atender`, todo pedido de trabajo va al **buzón del director audiovisual** en lugar de
  degradarse a NotebookLM. Cuenta como pedido de trabajo un encargo, una aprobación («se aprueba», «apruebo»,
  «desarrolla», «hazlo con MetaGenesis») o un pedido de producción.
  - El buzón es `~/.starseed/produccion/buzon-director.jsonl` en el A1. Lo leen el director de la Mac (por SSH) y, si la
    Mac no está, el del A1 (DAV1201A).
  - El bot contesta **una** tarjeta: «📝 Entendí: … Lo hace MetaGenesis así: talleres por proyecto y etapa, con varios
    agentes… Te aviso por caso».
  - NotebookLM solo responde cuando se pide un artefacto explícito (audio, vídeo, infografía, informe de un cuaderno).
- **Nunca** se guarda una petición como preferencia, salvo que empiece por «recuerda», «siempre» o «a partir de ahora».
  La heurística que creó la clave `preferencia` se elimina.
- **Nada caduca en silencio:** lo que no se puede hacer en 24 h pasa al buzón con su motivo, y el resumen del día lo
  muestra como pendiente. No se retira nunca sin decirlo en una línea.
- El espejo A1 → `director/audiovisual.jsonl` trae también los entrantes, para que el Mando y Genesis los vean.
- **Pruebas** con Telegram y NotebookLM falsos:
  - el texto real de las 00:06 y el de las 00:16 van al buzón y producen 1 tarjeta, sin preferencia y sin informe de
    NotebookLM;
  - «hazme un audio del cuaderno» sigue yendo a NotebookLM;
  - nada caduca sin aviso.

### DAV1201A · Director audiovisual en el repo, multimedio

- Porta `director_av.py` y `prd1201_a1.py` a `scripts/puente/director_audiovisual.py`, con pruebas.
- **Planificador genérico:** de un pedido del buzón y los casos de `expedientes.json` salen talleres por proyecto ×
  etapa, con roles por etapa, la rúbrica y la segunda vuelta en las etapas creativas.
- **Dónde corre:**
  - en la Mac, como servicio launchd, cuando está encendida (lo provisional: `com.starseed.director-av`, cada 5 min);
  - en el A1 cuando la Mac no responde, con el medio del enjambre del A1 y la flota gratuita.
- **Claude** solo para verificar y dirigir cuando `limites_claude.py` lo permita. Hoy el presidente lo tiene apagado
  hasta el 05-12.
- **Jev** da una segunda opinión anotada en la elección de versión.
- **Reintentos:** hasta 3 por paso con otro id (`-rN`). Sin salida tras 3 intentos, el caso queda «necesita dirección»
  y se avisa una vez.
- **Medidores en Genesis:** pasos hechos de los totales, en vuelo y modelo por paso.

### PRO1130F · Las carpetas de cada proyecto en las capas de almacenamiento de su cuenta

- `capas_privadas/maggasukha/produccion-starseed` es una **fuente** del cerebro de la cuenta (CER1201Sa,
  `cerebro-fuentes.json` por defecto) y un almacén de la Biblioteca (PRO1130E, ALC1125G), con el mismo árbol que Drive:
  categoría › #NN proyecto › etapa.
- **Sincronía Drive ↔ Maggabox** (PRO1130D): lo ligero en las dos, lo pesado solo en la Maggabox con `pesados.md` en
  Drive.
- **Contexto de MetaGenesis:** `contexto_agente.py --rol produccion|diseno --area <caso>` lee la ficha, los entregables
  de `starseed_memory_root/produccion/produccion-starseed/<NN>/` y `capa.json`, para que cualquier agente trabaje con el
  estado real del proyecto.
- **Pruebas sin red:** un archivo nuevo en una etapa de la Maggabox aparece en el manifiesto del cerebro y en la
  Biblioteca, y el agente lo recibe en su contexto.

## 3b. Ampliación del 01-12 01:15 (hecha por Claude, director_audiovisual.py)

Pedido de Maggasukha: «mejora los bots y agentes de diseño con los contextos, memorias, fundamentos de la identidad y
sistemas de diseño de StarSeed; los mejores modelos de IA de diseño para 00–03; sugerencias listas para los próximos
pasos; contenido profesional para cada red social y formato, con mensajes inspiradores que llamen a usar StarSeed OS y
formar parte, para todo tipo de público».

- **Contexto StarSeed en cada paso:** `contexto_starseed()` lo arma una vez al día. Entra en cada paso con su tope y
  según la etapa; la tarea no se recorta nunca (`ajustar`). Incluye:
  - la filosofía y los principios (`01-fundamentos.md`);
  - el ecosistema y sus registros (`02`), la composición y el movimiento (`03`/`04`) y la capa de vídeo (`08`);
  - las áreas reales del OS (`areas.ts`);
  - los fundamentos de la biblioteca, vía NotebookLM, una vez por semana;
  - los públicos, las redes y sus formatos, y las herramientas de la Librería por etapa.
- **Identidad breve para todos los agentes de diseño de MetaGenesis:**
  - `starseed_memory_root/produccion/contexto-marca-breve.md` → sección «identidad» de `contexto_agente.py` para los
    roles investigador-diseno, investigador-alcance, sintesis-produccion, director-audiovisual y disenador;
  - copia en el A1 → `canal_direccion.contexto_marca()` en las respuestas del bot.
- **PRD1201 crece:** a 00–03 se suman 09 Publicación y difusión (paquete multiformato por red y por público) y
  «Próximos pasos» (04–09 con tres rutas: local, mixta y premium, y Higgsfield con su cotización). El Doc de los
  próximos pasos va a la carpeta «00 Ficha y plan». Son 288 pasos.
- **Los mejores modelos de diseño, medidos:** las notas «n/10» de cada crítica (CRI → VAR, CRI2 → FIN; nunca un modelo
  juzgándose a sí mismo) se acumulan por modelo en `~/.starseed/diseno/recomendacion-rotacion.json`:
  - en `medias`, la que lee `analista.orden_diseno`;
  - en `creatividad`, con su número de críticas.
  Las notas del director de diseño mandan, porque aquí solo se rellenan los modelos que él no ha medido. La flota de
  diseño pone primero a quien mejor crea.
- **Pendiente para el enjambre (DAV1201C):** cuando vuelva el cupo de Claude (05-12), un paso VER con Sonnet sobre cada
  FIN2, si `limites_claude.py` lo permite; y bocetos visuales (Blender e HyperFrames) de los storyboards aprobados.

## 4. Reglas

- Nada se publica, envía ni genera en Higgsfield sin la palabra de Maggasukha. Su nombre civil no aparece.
- No se copian credenciales entre nodos. Las pruebas no usan red. No se hace push ni deploy sin su palabra.
