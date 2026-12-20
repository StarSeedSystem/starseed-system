# Control directo de Astraura (Freefall) y funciones básicas del dock — análisis e integración

Petición de Maggasukha del 17-12-2026. Dirección: Claude (análisis y contrato). Implementación: MetaGenesis, en la cola
`cola-direccion-1217b.json`.

## 1. Lo que pidió

**Dock.** En el dock inferior del Menú StarSeed (antes «menú Trinity»), a la izquierda y antes de todas las apps, van unas funciones básicas:

- retroceder o regresar desde cualquier página, sitio, ventana o acción ejecutada (deshacer y rehacer);
- historial del portapapeles;
- un editor de funciones rápidas.

Por defecto están a la izquierda, pero se pueden mover a cualquier zona del dock, y sus iconos y funciones se pueden editar.

**Freefall.** Freefall (github.com/walidboulanouar/freefall) va en la Librería: preinstalado, autoactualizable y modificable por caso.

- Es la función predeterminada de la orbe de Astraura: al pulsarla, Astraura controla el equipo y el sistema de forma directa e
  instantánea («como Skydive»), nativa y configurable.
- Modelos y agentes:
  - BitNet, Cactus Needle y Laya/Jev para que sea lo más instantáneo posible;
  - varios agentes con varios modelos;
  - neuronas P2P multiantena para compartir agentes;
  - servidores públicos y privados de StarSeed y proveedores externos.
- El medio es el más directo y eficiente, y se elige de forma automática y configurable.
- Debe servir también para controlar otras neuronas, nodos y servidores, con permisos seguros por función.
- Todo debe explicarse en las guías de introducción.

## 2. Qué trae Freefall (licencia MIT)

**Cómo funciona**

- La pantalla y la voz alimentan un **planificador** que escribe una orden por línea. Cada línea se ejecuta en cuanto está
  completa, sin esperar al plan entero.
- Un **modelo de decisión rápido** responde preguntas cerradas: ¿es para mí?, ¿ya está hecho?, ¿es riesgoso?, ¿el plan quedó viejo?
- **Órdenes instantáneas sin modelo**, en ~1 ms: «baja», «siguiente pestaña», «acerca», «escribe…», «abre Safari», «otra vez».
- **Gramática de órdenes:** `click`, `type`, `press`, `drag`, `scroll`, `open`, `point`, `inspect`, `say`, `done`, más tareas y
  notas. Incluye elementos de accesibilidad (`press #N`) y tinta para el modo guía (`circle`, `arrow`, `highlight`).

**Modos**

- Ensayo: planea y no toca nada.
- Guía: explica, señala y dibuja, nunca actúa.
- Segundo plano: actúa en otra app y tu puntero no se mueve.
- Conducir: usa el ratón y el teclado reales.

**Seguridad**

- Esc dos veces lo para todo.
- Si mueves el ratón o tocas el teclado, se pausa.
- Pide confirmación antes de enviar, borrar, pagar, escribir credenciales o cerrar.
- Nunca lee campos de contraseña.
- No envía telemetría.

**Modelos y extras**

- Acepta cualquier modelo: OpenAI, Anthropic, Gemini, OpenRouter o cualquier servidor compatible con OpenAI (Ollama, vLLM,
  LM Studio). Por ahí entran nuestros servidores locales.
- Servidor MCP: otros agentes (Claude Code, Codex, directores) observan, piden tareas y mandan órdenes por la misma compuerta.
- Mide seis tiempos por acción (observación, transporte, inferencia, envío, respuesta, retorno).

**Límites**

- App de macOS 14+ sin firmar: pide «Abrir de todos modos» y permisos propios.
- Linux x86_64 solo en vista previa. Sin Android ni Windows.
- Controla un solo equipo, con un planificador cada vez.

## 3. Lo que StarSeed OS ya tiene y se reutiliza

- **Entrada y pantalla nativas:**
  - `native/src-tauri/src/control_entrada*.rs` para macOS y Linux;
  - `android/ControlEntradaStarSeed.kt` para Android;
  - `control_pantalla_*`.
  
  Se usan en el control entre neuronas, junto con `src/lib/control-remoto/` (niveles, sellado, quién controla, color de cada
  neurona, registro de sesiones).
- **Mausbot**, en `src/lib/mausbot/cursor-agente.ts`: el cursor del agente, con los niveles nada, proponer, aplicar-bajo y aplicar.
- **Capas de modelos de Astraura:** Needle, BitNet 1.58, Bonsai, Laya y Jev, con el enrutador «gratis primero».
- **La malla P2P multiantena**, las capas de conciencia y el reparto de capacidad entre neuronas.
- **Dock:** acciones rápidas (`src/lib/dock/acciones-rapidas.ts`), pulsación larga, orden arrastrable y aviso de deshacer.

## 4. Recomendación: «Caída libre» nativa en StarSeed, no una segunda app

Se porta el **cerebro** de Freefall a StarSeed (en TypeScript, con su atribución MIT): gramática, órdenes instantáneas,
compuerta, modos y el bucle de planificador y decisor. Se ejecuta con el **ejecutor que StarSeed ya tiene**. Así se consigue esto:

- Los permisos de macOS ya los tiene StarSeed OS (Accesibilidad y Grabación de pantalla, que Maggasukha dio el 11-11), sin una
  segunda app que pida lo mismo.
- Funciona donde corre StarSeed: macOS, Linux, Android, Windows y la web dentro de la app. Freefall solo cubre macOS y Linux en
  vista previa.
- Usa la malla, el control remoto, los permisos y el registro que ya están hechos y probados.
- Los modelos son los de Astraura: locales primero.

Freefall original también queda en la Librería, preinstalado y autoactualizable, con dos usos:

- **Motor alternativo** en Mac y Linux: su cerebro de Python con `freefall serve`, apuntado a los modelos locales de StarSeed.
- **Servidor MCP** para los directores y agentes de MetaGenesis.

### Recorrido de una petición

```
Orbe (pulsar) · voz · texto · otro agente (MCP)
        │
        ▼
 Reflejo: órdenes instantáneas sin modelo ───────────────┐
        │ (si no encaja)                                  │
        ▼                                                 │
 Decisor rápido: Needle / BitNet 1.58, local (<100 ms)    │
   ¿es para mí?  ¿hecho?  ¿riesgoso?  ¿plan viejo?         │
        │                                                 │
        ▼                                                 │
 Planificador por capas: Laya/Jev/Bonsai local →          │
   servidores StarSeed (públicos o privados) →            │
   proveedores externos (gratis primero)                  │
   (una orden por línea, en flujo)                        │
        │                                                 │
        ▼                                                 ▼
 Compuerta de seguridad (permisos, riesgo, confirmación, modo)
        │
        ▼
 Ejecutor según el destino:
   · dentro de StarSeed OS → Mausbot sobre la interfaz (DOM)
   · esta neurona → entrada nativa (Tauri / Android)
   · otra neurona o nodo → canal del control remoto (P2P o capa)
        │
        └──► cuadros nuevos de pantalla ──► decisor y planificador
```

## 5. Capas de modelos y multiagente

| Capa | Qué hace | Modelos | Dónde | Objetivo |
|---|---|---|---|---|
| Reflejo | Órdenes instantáneas | ninguno | esta neurona | < 5 ms |
| Decisor | Preguntas cerradas sobre el cuadro actual | Cactus Needle, BitNet 1.58 | esta neurona | < 100 ms |
| Anclaje | Encontrar el elemento | árbol de accesibilidad o DOM; OmniParser si no alcanza | esta neurona o una cercana | < 300 ms |
| Planificador | Pasos, una línea cada vez | Laya, Jev, Bonsai locales → servidores StarSeed → externos | lo más cercano con capacidad | primera línea < 1 s |
| Enjambre | Repartir una tarea grande | muchos agentes rápidos en paralelo | neuronas de la cuenta y nodos de la malla | — |

- **Enjambre.** Una petición grande se reparte en subtareas («busca esto en el navegador», «prepara el archivo», «abre la sala»).
  Cada agente trabaja sobre su propia ventana o app.
- **Agentes prestados por la malla.** Las neuronas con capacidad libre ofrecen decisores y planificadores por P2P. Un agente
  prestado **solo actúa con los permisos de quien lo pide** y nunca ve más pantalla que la necesaria.
- **Medio.** Se elige solo el transporte más directo (Bluetooth, Wi-Fi Direct, red local, capa o servidor), con la misma
  lógica multiantena de las llamadas y del control remoto. Se puede fijar a mano.
- Cada capa se configura: qué modelo, dónde corre y si puede salir del equipo.

## 6. La orbe

- **Pulsar la orbe** activa el control directo: escucha, ve la pantalla y muestra un compañero visible donde va a actuar.
  **Mantener pulsada** abre el menú de siempre (chat, conversación en vivo, Exocórtex). Ambas acciones se pueden cambiar en los ajustes.
- El primer uso es un ensayo: enseña dónde actuaría sin tocar nada. Después se elige el modo (guía, segundo plano o conducir).
- Siempre se ve cuándo Astraura está actuando y sobre qué neurona.

## 7. Control de otras neuronas, nodos y servidores

- **Destino:** esta neurona, otra neurona de la cuenta, o un nodo o servidor público o privado. Se elige de una lista, nunca
  escribiendo el id salvo en las privadas.
- **Permisos por función,** reutilizando los niveles del control remoto: ver, guiar (señalar sin actuar), actuar, terminal y ajustes.
  - El otro lado da su consentimiento igual que hoy.
  - Se usa el color de la neurona que actúa y se anota en el registro de sesiones.
- **Reglas vigentes que se mantienen:**
  - un nodo público solo presta cómputo dentro de un contenedor aislado;
  - un voto de comunidad nunca anula el permiso del dueño de un aparato personal.

## 8. Seguridad (por defecto; configurable salvo lo marcado)

- Esc dos veces y «tu entrada gana» siempre están activos (**no se pueden apagar**).
- Confirma antes de lo que no se deshace: enviar, borrar, pagar, escribir credenciales y cerrar apps o ventanas. Se puede ajustar por destino.
- Contraseñas y campos seguros: **nunca** se leen ni se escriben.
- Con solo modelos locales, nada sale del equipo. Con modelos externos se dice qué se envía y a quién antes de empezar.
- Toda acción queda en el registro de la sesión, con sus tiempos.

## 9. Funciones básicas del dock

- **Grupo «Básicas»**, a la izquierda por defecto: Atrás, Deshacer, Rehacer, Portapapeles y Editar funciones. Se puede mover a
  cualquier zona del dock (izquierda, centro o derecha), reordenar y cambiar sus iconos y funciones.
- **Historial universal de acciones.**
  - Se apuntan las páginas, ventanas, secciones y acciones reversibles, cada una con su forma de deshacerse.
  - «Atrás» vuelve al estado anterior.
  - «Deshacer» y «Rehacer» trabajan sobre la última acción reversible.
- **Portapapeles.**
  - Historial local, cifrado en el almacén seguro, con límite de elementos.
  - Se puede pausar, borrar, fijar elementos y pegar de nuevo.
  - Excluye lo copiado de campos seguros y lo que parezca una clave.
  - En la app nativa también recoge lo copiado fuera de StarSeed mientras el sistema lo permita. En Android solo en primer plano.
- **Editor de funciones rápidas.** Es un catálogo: atrás, deshacer, rehacer, portapapeles, control directo, captura, buscar,
  nota rápida y más. Se eligen, se colocan y se cambian el icono y la acción.

### 9.1 Reparación y rediseño (DCK1220A · 2026-12-20)

Pedido de Maggasukha: «los iconos de las acciones rápidas deben ser sin el botón circular… con sus iconos correctos… separadas
de las apps con una línea… ninguna de las opciones funcionan». Por qué no funcionaba ninguna:

- **Iconos:** `ArrowLeft`, `RotateCcw` y `Clipboard` no estaban en `DOCK_ICON_MAP` → Atrás, Deshacer y Portapapeles caían a
  la rejilla genérica (`LayoutGrid`). Ahora: Atrás `ArrowLeft`, Adelante `ArrowRight`, Deshacer `Undo2`, Rehacer `Redo2`,
  Portapapeles `ClipboardList`, Editar funciones `SlidersHorizontal` (claves añadidas a `DockIconKey` y al mapa; una prueba
  falla si alguna vuelve a caer al genérico). `FUNCIONES_DEFAULTS_VERSION` 1 → 2: conserva lo que eligió cada cuenta.
- **Atrás:** llamaba a `historial.atras()`, que solo quitaba una entrada del diario y no navegaba. Ahora `history.back()`;
  desactivado («no hay página anterior») si la Navigation API (o el recuento de rutas de la sesión) dice que no hay.
- **Deshacer/Rehacer:** el historial solo deshacía si la ÚLTIMA entrada era reversible, y cada cambio de ruta se apunta
  encima; además nadie registraba acciones reversibles ni conocía las pilas de los editores. Ahora hay una sola puerta,
  `src/lib/navegacion/deshacer-activo.ts`: primero el editor activo (documento, presentación, tabla y panel en vivo se
  registran con `usePilaDeshacerActiva`), después el historial del OS (pila propia de acciones reversibles; «quitar del
  dock» ya se registra). Sin nada que deshacer, el botón se desactiva y lo dice.
- **Portapapeles:** era un `TODO`. Ahora abre el panel del historial (`src/lib/portapapeles/historial-portapapeles.ts`):
  25 elementos, fijar, quitar, borrar lo no fijado, pausar, volver a copiar y traer lo del sistema si el navegador lo permite.
  Nunca apunta campos de contraseña ni lo que parece una clave. **Solo en la memoria de la pestaña**: el almacén cifrado
  sigue pendiente y sin cifrado no se persiste nada copiado.
- **Editar funciones** (antes «Editor») abre «Personalizar dock» con la sección «Funciones rápidas» (mostrar, lado, orden).
  Captura → `/camara`, Buscar → `/hub?tab=buscador`, Nota rápida → `/documentos`; Control directo, desactivado con su motivo.
- **Diseño:** glifos sueltos sin círculo (≥ 44 px de toque, hover con halo azul, foco visible) y `SeparadorDock`, una línea
  vertical de cristal entre las funciones y las apps (otra antes de las de la derecha). Ya no son celdas del carril de apps:
  no entran en levantar/arrastrar, y eso devolvió el guardado del orden por teclado, que la 1217 había roto.

## 10. Librería y guías

- Freefall entra en la Librería: MIT, preinstalado como módulo de Astraura y de la Protomolécula y autoactualizable por releases.
  Los «perfiles de control» (modelo por capa, modo, confirmaciones, destinos, medio) se guardan y se comparten.
- Guía de introducción «Control directo de Astraura»: qué hace, las capas, los modos, la seguridad, el control de otras neuronas,
  dónde se configura y una demostración en modo ensayo.

## 11. Fases

1. **Web**, sin compilar; llega a las apps nativas por capas: funciones básicas del dock, gramática, compuerta, capas de modelos,
   ejecutor dentro del OS y hacia otras neuronas (canal actual), orbe, ajustes, Librería y guía.
2. **Nativo**, necesita una compilación que apruebe Maggasukha:
   - entrada sobre la propia neurona desde Astraura, si el comando nativo actual solo acepta sesiones remotas;
   - portapapeles del sistema;
   - motor alternativo de Freefall en Mac y Linux.
3. **Enjambre de la malla:** agentes prestados entre neuronas con medición de latencia real.

## 12. Lo que necesita aprobación de Maggasukha

- La compilación de prueba de la fase 2, cuando el diagnóstico NAT1217B diga exactamente qué falta.
- Opcional: instalar la app Freefall original en la Mac (sin firmar; pide «Abrir de todos modos» y sus propios permisos).
  No hace falta para la integración nativa.
