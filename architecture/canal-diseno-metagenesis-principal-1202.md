# Canal de diseño con MetaGenesis como dirección principal multimedio (MGD1202 · 02-12-2026)

**Pedido de Maggasukha (02-12 01:35, con captura de la app de Mac `/metagenesis`):**
- El canal de diseño de **MetaGenesis** debe ser el **canal principal** desde cualquier medio (app de Mac, navegador local o remoto por cuenta, Astraura), y NO relegarse a Telegram.
- Los enlaces de carpetas y archivos de cada paso deben apuntar primero a la **Biblioteca de StarSeed OS vinculada a la cuenta (almacenamiento de Maggabox)** y llevar su **copia en Google Drive** como respaldo.
- Todos los chats del canal de diseño en todos los medios (**MetaGenesis, Telegram `@StarSeed_Design_bot`, Hermes, Claude, Antigravity y Astraura › Genesis**) deben quedar enlazados y sincronizados bidireccionalmente desde MetaGenesis.
- Los mensajes en MetaGenesis deben incluir **directamente los archivos enviados de los desarrollos de los agentes de formato libre**, con herramientas y capacidades profesionales autoadaptables y sin errores de UI (`Fetch is aborted`).

## 1. Diagnóstico medido en los 6 medios (02-12 01:45)

| Medio | Hallazgo verificado |
|---|---|
| **MetaGenesis (`director_audiovisual.py` / `taller_produccion.py`)** | Las entregas de etapas y del taller se enviaban solo a Telegram (`prd1201_a1.py avisar`) con enlaces de Drive; nunca escribían en `starseed_memory_root/mando/director/audiovisual.jsonl` ni adjuntaban `archivos`. |
| **MetaGenesis UI (`panel-chat-especializado.tsx`)** | Al escribir un pedido desde MetaGenesis iba a `audiovisual.jsonl` y Telegram, pero no entraba al buzón del director (`buzon-director.jsonl`); además mostraba banner rojo `Fetch is aborted` en WebKit cuando `guardia-fetch.ts` abortaba un sondeo (`AbortError`). |
| **Cuadro `@StarSeed_Design_bot`** | `canales-direccion-servidor.ts` leía `~/.starseed/peticiones/mensajes_recibidos.log` en la Mac, que tenía 4 líneas de prueba del `2026-11-17 20:23:09` en vez del registro real del A1. |
| **Telegram A1 (`prd1201_a1.py` / `sincronizador_direccion.py`)** | `sincronizar_todos_los_canales()` no llamaba a `sincronizar_desde_a1_audiovisual()`, y `prd1201_a1.py avisar` enviaba a Telegram sin registrar la salida en `audiovisual-sync.jsonl`. |
| **Antigravity (`~/.starseed/canales-direccion.json`)** | `audiovisual` no tenía `antigravity_chat_id`, y `sincronizar_desde_antigravity()` solo sincronizaba el canal `principal`. |
| **Astraura › Chats › Genesis (`hilo-puente.tsx`)** | `ESCRITURA_A1 = false` bloqueaba la escritura y no mostraba adjuntos de desarrollos ni enlaces principales a la Biblioteca sobre Maggabox. |

## 2. Arquitectura canónica: MetaGenesis primero

1. **Fuente de verdad única**: `starseed_memory_root/mando/director/audiovisual.jsonl` (servido por `/api/mando/canales-direccion?canal=audiovisual` en la Mac y por el túnel cifrado de `MetaGenesisRemoto` en cualquier app/navegador con la cuenta de Maggasukha).
2. **Sincronía bidireccional desde MetaGenesis**:
   - **Pedidos desde MetaGenesis / Antigravity / Hermes**: si `canal_direccion.es_pedido_de_trabajo(texto)` es verdadero, `publicar_en_canal_especializado("audiovisual", ...)` encola automáticamente en `buzon-director.jsonl` (Mac + A1) y responde en MetaGenesis con `tarjeta_entendi(...)`.
   - **Entregas de `director_audiovisual.py` y `taller_produccion.py` (verificadas §0)**: publican primero en MetaGenesis con enlace principal de **Biblioteca · Maggabox**, **copia en Google Drive** y el **archivo `.md` o material verificado adjunto** en `archivos`; la tarjeta agrupada a Telegram actúa como notificación espejo.
   - **Telegram A1 ↔ Mac**: `prd1201_a1.py avisar` registra cada salida en `audiovisual-sync.jsonl`; `sincronizar_desde_a1_audiovisual()` corre en cada pasada de `sincronizar_todos_los_canales()` respetando marcas temporales reales y filtrando ruido técnico.
   - **Antigravity ↔ MetaGenesis**: `audiovisual.antigravity_chat_id` sincroniza los turnos de la dirección de diseño en `audiovisual.jsonl` con cursor independiente.
   - **Hermes ↔ MetaGenesis**: `espejar_hacia_hermes("audiovisual", ...)` mantiene al día la sesión dedicada `Audiovisual y diseño`.

## 3. Convención canónica de enlaces (Biblioteca · Maggabox + Drive)

- **Carpeta en Biblioteca (principal, cualquier medio con la cuenta)**:
  `/library?tab=personal&capa=produccion-starseed&ruta=<urlencoded_rel>`
- **Archivo en Biblioteca (principal)**:
  `/library?tab=personal&capa=produccion-starseed&archivo=<urlencoded_rel_archivo>` y visor `/biblioteca/visor?ruta=<urlencoded_rel_archivo>`
- **Copia en Google Drive (respaldo)**: URL `https://docs.google.com/...` o `https://drive.google.com/drive/folders/...`.

## 4. Esquema de archivos adjuntos en mensajes (`archivos`)

Cada mensaje en `audiovisual.jsonl` puede incluir `archivos: [...]`:

```json
{
  "nombre": "paz1202-04 Bocetos Blender.md",
  "formato": "markdown",
  "mime": "text/markdown",
  "tamano": 90511,
  "ruta_capa": "1 · Películas y ensayos/#03 · «Una solución para la paz :)»/04 Bocetos Blender/paz1202-04.md",
  "ruta_local": "03/paz1202-04 Bocetos Blender.md",
  "url_biblioteca": "/library?tab=personal&capa=produccion-starseed&archivo=...",
  "url_visor": "/biblioteca/visor?ruta=...",
  "url_drive": "https://docs.google.com/document/d/.../edit",
  "extracto": "Primeras líneas útiles del desarrollo..."
}
```

## 5. Tareas de producto para el enjambre (`MGD1202A–D`)

- **`MGD1202A` (prioridad 100)**: `src/lib/mando/canales-direccion-servidor.ts`, `src/app/api/mando/canales-direccion/archivo/route.ts`, `src/lib/mando/__tests__/canales-direccion-archivos.test.ts` — expone `archivos` adjuntos en `MensajeCanalEspecializado` y sirve descargas/vistas previas autenticadas (`guardianMando` + Bearer remoto) de `produccion-starseed` y capa Maggabox, con respaldo Drive.
- **`MGD1202B` (prioridad 100, dep `MGD1202A`)**: `src/components/mando/panel-chat-especializado.tsx`, `src/components/mando/__tests__/panel-chat-especializado.test.tsx` — ignora `AbortError` (`Fetch is aborted`) en sondeos si hay datos previos, añade modo expandido/autoscroll, renderiza adjuntos directos (`archivos`), botones **«Abrir en Biblioteca · Maggabox»** y **«Copia en Drive»**, y acciones rápidas `✅ Aprobar` / `✏️ Cambios`.
- **`MGD1202C` (prioridad 99, dep `MGD1202B`)**: `src/components/mando/herramientas-autoadaptables-diseno.tsx`, `src/components/mando/panel-chat-especializado.tsx`, `src/components/mando/__tests__/herramientas-autoadaptables-diseno.test.tsx` — barra interactiva autoadaptable conectada a Biblioteca Maggabox, Blender, HyperFrames, Stitch/DESIGN.md, NotebookLM, Alcance y cotizador Higgsfield por proyecto `#1–#14`.
- **`MGD1202D` (prioridad 99, dep `MGD1202A`)**: `src/components/chats-genesis/hilo-puente.tsx`, `src/lib/chats-genesis/__tests__/hilo-puente-diseno.test.tsx` — enlaza Astraura › Chats › Genesis (`Audiovisual y diseño`) al mismo hilo de MetaGenesis con adjuntos y enlaces Biblioteca · Maggabox + Drive.

## 6. Reglas vigentes

- Se le llama siempre **Maggasukha**; nunca su nombre civil ni nombres de persona en pantalla.
- Verificación obligatoria (§0 del `02-12 00:00`): ningún material de taller entra a carpetas definitivas sin aprobación de un director de diseño.
- Código de producto en `src/` lo escribe el enjambre; pruebas en verde sin red; sin `git push` ni despliegues sin palabra explícita.
