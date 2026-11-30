# Canal Audiovisual y diseño: mensajes claros, casos con seguimiento y progreso real · contrato y cola CAN1130

**Fecha:** 2026-11-30 · **Prioridad:** la más alta del canal. Sustituye a PET1130A y PET1130B y a las partes de
mensajes de DIS1126, PSF1113 y SIN1116 que choquen.

## 1. Pedido de Maggasukha (30-11, 17:11)

> «El chat del canal de diseño tiene muchos errores, no es coherente ni estético, ni siquiera es entendible… de tanto
> texto no entiendo cuáles son las propuestas ni lo que se ha desarrollado de cada una, y las síntesis diarias son todos
> los días lo mismo porque no tienen un seguimiento de progreso realista… Corrígelo todo, el canal y todos los agentes,
> con mensajes simples y entendibles, sin saturar… Los mensajes deben llevar seguimiento de respuesta a cada caso y
> entender lo que yo entiendo.»

## 2. Diagnóstico medido (26 al 30-11, `audiovisual-sync.jsonl` y registros del A1)

| Problema | Ejemplo real |
|---|---|
| Una petición produce 4 mensajes y el último no trae la respuesta | «Recibido ✓ Lo atiende MetaGenesis en el A1, sin la Mac ni Claude.» → «El modo de encargo por frentes… aún no está listo…» → «En marcha en NotebookLM…» → «Listo ✓ También quedó en el cuaderno: <enlace>» |
| Muros de texto con markdown crudo | Respuesta de 3.934 caracteres con `**` y `#` sin formato (Telegram no recibe `parse_mode`) |
| Nombre equivocado y jerga | «Hola Alex», «Canal 3», «frentes», «encargo», «cola», «A1», «SHA-256» |
| Un «Sí» dispara un informe de NotebookLM | 26-11 03:38: «Si» → «En marcha en NotebookLM… informe» |
| Una petición guardada como preferencia | «✅ Preferencia guardada: preferencia = Enviame antes la idea…» |
| Avisos contradictorios en ráfaga | 30-11 17:48: 3 × «No pude con…, lo reintento como encargo» y, en el mismo minuto, 3 × «Retiro de la cola tras 24 h…» |
| Avisos técnicos en el chat de diseño | «La Mac no responde (la puerta contestó 401). Dejo la orden en cola…» |
| La síntesis diaria satura | Por día: «en marcha» + resumen de ~3.000 caracteres + «lista» + «formatos» + hasta 8 archivos. Además, 2 o 3 documentos por día, y propuestas que se repiten a diario (vídeos 4 y 5, los mismos tres contactos, Higgsfield) |
| No hay seguimiento por caso | Ningún mensaje dice a qué propuesta responde, ni qué cambió desde la última vez |

## 3. Principios (todos los agentes del canal)

1. **Una idea por mensaje.** Máximo unas 6 líneas (≤ 600 caracteres; ≤ 1.024 en el pie de una imagen). Lo largo va en
   un documento o una imagen enlazada, nunca en el chat.
2. **Todo es un caso con número** (`#2`) y nombre humano. Cada mensaje sobre un caso responde en su hilo
   (`reply_to_message_id` del mensaje raíz del caso) y dice en qué fase está.
3. **Cada mensaje responde tres preguntas:** qué es, en qué va y qué necesito de ti. Si no hace falta nada, lo dice.
4. **Una petición = una tarjeta que se edita.** «Entendí… → Trabajando… → Listo (con el contenido)» con
   `editMessageText`. Nunca tres mensajes de estado.
5. **El resultado trae el contenido**, en 3 a 6 líneas más el enlace. Nunca solo «Listo» con un enlace a un cuaderno.
6. **La voz de Maggasukha:** español natural, frases cortas, sin jerga interna. Se le llama Maggasukha.
   - Palabras prohibidas en el chat: ola, frente, encargo, cola, A1, Mac, puerta, commit, SHA, orquestador, enjambre,
     NotebookLM (si no importa), «Canal 3» y los identificadores internos.
7. **Silencio técnico.** Lo que no le pide nada ni le informa de un caso va al Mando (canal general), no al chat de
   diseño. Ejemplos: sesiones, colas, la Mac, reintentos, reinicios.
8. **Ritmo.** Como mucho 1 resumen diario y los avisos de decisiones; lo demás se agrupa. Nunca el mismo aviso dos
   veces en 24 h. Los formatos de NotebookLM solo se envían si los pide; si no, van en un enlace.
9. **Formato:** `parse_mode=HTML` escapado, con `<b>` solo en etiquetas cortas y emojis como iconos de tipo (uno por
   mensaje). Botones `inline_keyboard` para decidir y para abrir.

## 4. Plantillas (texto literal; los agentes rellenan lo que va entre {})

**🎬 Caso nuevo** (cuando Maggasukha convierte una idea en caso o pide algo nuevo):
```
🎬 <b>#{n} · {nombre}</b>
{qué es, en una frase}
<b>Fase:</b> {Idea|Guion|Storyboard|Bocetos 3D|Producción|Entrega}
<b>Siguiente:</b> {siguiente paso y quién lo hace}
[📄 Ver] [✅ Adelante] [✏️ Cambiar] [⏸ Después]
```

**🔄 Avance** (en el hilo del caso, solo si algo cambió de verdad):
```
🔄 <b>#{n} · {nombre}</b> — {fase anterior} → <b>{fase nueva}</b>
{qué se hizo, 1-2 líneas, con la prueba: archivo, render o enlace}
<b>Te toca:</b> {decisión} | <b>No necesito nada de ti.</b>
[📄 Ver] [✅ Aprobar] [✏️ Cambios]
```

**❓ Decisión** (una sola pregunta y opciones claras):
```
❓ <b>#{n} · {nombre}</b>
{la pregunta en una línea}
A) {opción}  ·  B) {opción}
[A] [B] [✏️ Otra cosa]
```

**📝 Petición recibida** (la misma tarjeta se edita hasta el resultado):
```
📝 <b>Entendí:</b> {su pedido en una línea, con sus palabras}
<b>Lo hago así:</b> {plan en una línea} · {caso #n, si aplica}
```
Luego se edita a:
```
✅ <b>{título corto}</b>
{resultado en 3-6 líneas: lo esencial, no un índice}
[📄 Documento] [🖼 Imagen] [🎧 Audio]   (solo los que existan)
```

**⚠️ No pude** (una vez, sin contradicciones):
```
⚠️ <b>{qué no salió}</b>
{por qué, en palabras simples} · {qué hago ahora: reintento a las HH:MM | lo dejo en pausa}
[🔁 Reintentar ya] [⏸ Dejarlo]
```

**☀️ Resumen del día** (un mensaje: el tablero en imagen y este pie):
```
☀️ <b>Resumen del día · {d mmm}</b>
<b>Avanzó:</b> {#n qué cambió; …} | nada nuevo en tus casos desde ayer
<b>Te toca decidir:</b> {#n, #m…}
<b>Ideas nuevas:</b> {máx. 3, títulos cortos, que no estén en el banco} | ninguna
[📄 Síntesis completa] [🎧 Audio, vídeo e infografía] [💡 Ver ideas]
```

**💬 Respuesta a una pregunta:** 2 a 6 líneas que contestan. Si hay más, un enlace. Nada de saludos ni de despedidas
largas.

## 5. Casos (expedientes)

- **Registro:** `~/.starseed/peticiones/expedientes.json`. La dirección ya lo sembró en
  `~/.starseed/canal/expedientes.json` con 12 casos; pásalo a la ruta definitiva y deja un enlace en la vieja.
  - Campos por caso: `id`, `nombre`, `tipo`, `fase` (0-5), `estado` (`decides | trabajo | espera | listo | pausa |
    descartado`), `hay`, `falta`, `enlace`, `mensaje_raiz` (id de Telegram), `historial[{fecha, que, de, prueba}]`.
- **Botones:** `callback_data` = `caso:{n}:{accion}` con las acciones `si | cambios | pausa | ver | a | b`.
  - El bot atiende `callback_query`: responde con `answerCallbackQuery`, actualiza el caso, añade el evento al
    historial y edita la tarjeta del caso.
  - «Cambios» pide el texto en el hilo (`force_reply`).
- **Texto:** «#2 sí», «#4 cambios: …», «#6 tema: …», «#9 pausa» y cualquier respuesta dentro del hilo de un caso se
  aplican a ese caso.
- **Respuestas cortas** («sí», «ok», «dale», «no») se aplican a la **última pregunta abierta**. Si no hay ninguna, se
  pregunta «¿Sí a qué? Dime el número del caso». Nunca disparan NotebookLM.
- **Lo que pide Maggasukha y no es un caso** (una pregunta, un dato) se contesta con la plantilla 💬. Si genera
  trabajo de varios pasos, se ofrece convertirlo en caso con un botón.
- **Banco de ideas:** `~/.starseed/peticiones/banco_ideas.json`.
  - Siembra: el inventario del 30-11 (Drive › Videos › Proyectos en desarrollo › «Inventario de producción
    audiovisual · 30-11-2026», 242 ideas; los JSON están en `~/.starseed/produccion/inventario/` de la Mac).
  - Las ideas no son casos hasta que Maggasukha pulsa «➕ Convertir en caso».
  - `libro_recomendaciones.py` pasa a escribir aquí.

## 6. Síntesis diaria con progreso real

- **Avanzó:** solo cuenta lo que tiene prueba en el registro de casos o en Drive o el repo con fecha de hoy:
  entregables nuevos, decisiones de Maggasukha, cambios de fase. Si no hubo nada, lo dice en una línea.
- **Ideas nuevas:** como mucho 3 por día. Se deduplican contra el banco y contra los casos por título normalizado y
  por tema; lo repetido no se propone.
- **Envío:** un solo mensaje al chat (tablero y pie, plantilla ☀️).
  - El documento largo va a Drive.
  - Los 9 formatos, a la carpeta del día, sin enviarse uno a uno.
  - Las propuestas de Higgsfield solo con el paquete aprobado (HGF1129C) y como caso.
- **Una síntesis por día:** PET1130C ya está en main. La nativa añade su parte al mismo documento.
- **Retirar el respaldo provisional:** al quedar esto en marcha, se retiran `sintesis_respaldo.sh`,
  `starseed-sintesis-respaldo.timer` y `~/.starseed/peticiones/sintesis_hoy.py`. Este último ya envía en el formato
  nuevo desde el 30-11.

## 7. Tablero visual

- `~/.starseed/canal/tablero.py` (provisional, de la dirección) dibuja el tablero de los casos con la marca Trinity
  Liquid Crystal:
  - fuentes Inter y Rajdhani incrustadas y el símbolo oficial;
  - grupos: «Te toca decidir», «En trabajo», «En espera de tu pedido» y «Listo»;
  - barra de 6 fases por caso.
- Usa el Chromium sin pantalla del nodo en dos pasadas: mide la altura y luego hace la captura.
- **Pasa al repo** como `scripts/puente/tablero_produccion.py`, con pruebas sobre el HTML (sin navegador). Se envía en
  el resumen diario y cuando Maggasukha escribe «tablero».
- **En el Mando:** un panel «Producción» con las mismas tarjetas y los mismos botones, que llaman a la misma API de
  casos.

## 8. Voz de los agentes

Todos los textos que un modelo redacta para este chat pasan dos filtros.
1. **Instrucción de sistema común** (`canal_estilo.py`) con los principios del §3 y las plantillas del §4. Ejemplo
   antes y después:
   - antes: «Hola Alex. Desde el **Canal 3**… 1. **Sincronización con el Cuaderno StarSeed:**…» (1.034 caracteres);
   - después: «📝 Entendí: quieres saber cómo va lo que pediste el 25-11 (ideas, guiones y storyboards de las
     propuestas). Va así: ✅ inventario hecho, 🔄 guiones de los casos #4 y #5 esperando tu validación. Te aviso aquí
     cuando haya algo que ver.»
2. **Filtro de salida:**
   - corrige el nombre;
   - quita el markdown crudo y lo pasa a HTML;
   - corta a la plantilla;
   - si el texto pasa de 600 caracteres, lo resume con el modelo gratuito o lo convierte en documento con enlace;
   - marca y registra la jerga prohibida.
3. **Alcance:** lo mismo para el bot, el planificador, la síntesis, el puente de Hermes del canal (sincronizador) y
   el puente de Astraura `peticiones`.

## 9. Lo que dejó la dirección el 30-11 (provisional, fuera del repo, en el A1)

- `~/.starseed/canal/canal.py`: mensajero con HTML, botones de enlace y revisión de longitud, markdown y nombre.
  También `tablero.py`, `expedientes.json` (12 casos), las fuentes y el símbolo.
- `~/.starseed/peticiones/sintesis_hoy.py`, el respaldo de las 08:30:
  - mientras trabaja ya no escribe en el chat;
  - al final envía UN mensaje con el tablero y la plantilla ☀️;
  - la copia anterior es `sintesis_hoy.py.antes-canal-1130`.
- Se envió al chat un mensaje único con el tablero y el formato nuevo.

## 10. Pruebas de aceptación (obligatorias, sin red y sin Telegram real)

1. Ningún mensaje del chat de diseño supera 600 caracteres (1.024 en pie de imagen), ni lleva `**`, `#`, «Alex» ni
   palabras de la lista prohibida. Una prueba recorre todos los remitentes con modelos falsos que devuelven textos
   «malos».
2. Una petición produce exactamente 1 mensaje enviado más 0 a N ediciones. Un «Sí» sin pregunta abierta produce 1
   mensaje que pregunta el número del caso y no llama a NotebookLM.
3. `callback_query` `caso:2:si` cambia el estado del caso 2, añade el evento al historial, responde el callback y edita
   la tarjeta. «#4 cambios: X» guarda X en el caso 4.
4. Dos días seguidos sin cambios: el resumen dice «nada nuevo» y no repite ideas del banco.
5. Los avisos técnicos (Mac 401, sesión, reintento, retiro de la cola) no llegan al chat de diseño. Llegan al Mando.
6. Un fallo produce un solo aviso ⚠️ sin contradicciones (nunca «lo reintento» y «lo retiro» a la vez).

## 10b. Por qué fallaron los intentos anteriores

Cada ola añadió un caso especial más en `recibir()`, unas 20 ramas, y su propio `decir()`. Esta ola centraliza:
- **un mensajero** para todos los remitentes;
- **un enrutador** de lo que entra: comando, caso, respuesta corta, pregunta o petición;
- **un registro de casos.**

## 11. Cola CAN1130 (`starseed_memory_root/olas/cola-can1130.json`, adelantada)

| Tarea | Qué |
|---|---|
| CAN1130A | Mensajero único `canal_mensajes.py`: plantillas, HTML, límites, filtro de voz, sin duplicados, ritmo, y lo técnico al Mando; todos los remitentes migran a él |
| CAN1130B | Casos: registro, botones con `callback_query`, hilos, «#n …», respuestas cortas y banco de ideas |
| CAN1130C | El ciclo de una petición en una sola tarjeta editada; «Entendí…»; resultado con contenido; fallo sin contradicciones; enrutador limpio en `recibir()` |
| CAN1130D | Síntesis con progreso real y un solo mensaje diario; se retira el respaldo provisional |
| CAN1130E | Voz de los agentes: `canal_estilo.py`, filtro de salida y pruebas con salidas malas |
| CAN1130F | El tablero al repo y el panel «Producción» en el Mando |
| CAN1130G | Avisos técnicos fuera del chat de diseño; limpieza de preferencias mal guardadas |
