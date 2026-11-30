# AGENTS.md · StarSeed OS

Acceso a Genesis completo: [abrir en esta Mac](http://localhost:9002/genesis) — la app Next.js del
repo bajo launchd (`com.starseed.mando`, `next start`). *(Corrección 2026-09-12: 9002 nunca fue una
«interfaz Python provisional»; el 9003 fue un `next dev` suelto del 09-11, sin supervisar.)*

## Nombre de la persona: **Maggasukha** (antes «Alex») · regla permanente (2026-11-25)

Lo ha pedido muchas veces: en TODO medio y canal del desarrollo de MetaGenesis (mensajes, informes, Telegram, canales de Hermes, Chat Director, avisos, documentos y prompts nuevos) se le llama **Maggasukha**, nunca «Alex». En textos y commits antiguos «Alex» es la misma persona: no se reescribe la historia. Los identificadores NO cambian (rol `"alex"`, rutas `/Users/alex`, claves como `requiere_alex`); solo lo que lee una persona o un modelo.

Lo lee **Codex** y **Antigravity IDE**. Todos los modelos usan `metagenesis.md` (la memoria principal, independiente de cualquier modelo; Claude Code la carga por el adaptador `CLAUDE.md`), que manda sobre este archivo
cuando se contradigan; Hermes lee ambos. Los cuatro entornos trabajan sobre el MISMO repo, el
MISMO enjambre y el MISMO Genesis.

## Empieza aquí, siempre

**Genesis: http://localhost:9002/genesis.** Cómo se opera, la pirámide de coste (enjambre
gratuito → directores Python → Astra → Fable/Opus una vez por hora), cuotas y recursos de API:
`memory/orquestacion-economica.md` §0. Léelo una vez; es la regla permanente.

**Y antes de empezar tu tarea, lee `memory/aprendizaje-olas.md`.** Lo escribe solo el director
de aprendizaje al cerrar cada ola, y son hechos con su número: qué se fue por qué causa, qué
modelo integró y cuál no. Si una causa aparece ahí tres olas seguidas, no es mala suerte: es algo
del sistema, y probablemente te va a tumbar a ti también. Sin esa lectura, la misma piedra nos
costó media ola cinco días seguidos sin que nadie lo notara.

```bash
export PATH="$HOME/.local/bin:$PATH"
starseed-puente estado      # qué hay vivo ahora mismo
cat PUENTE-DE-MANDO.md      # el contexto compartido, regenerado desde Genesis
```

Si `PUENTE-DE-MANDO.md` está viejo o Genesis está apagado:

```bash
bash scripts/puente/arrancar-mando.sh          # levanta localhost:9002
python3 scripts/puente/sincronizar-ides.py     # regenera el contexto y lo reparte
```

## Qué es esto

StarSeed OS es un sistema operativo social descentralizado (Next.js 15 App Router, React 19,
TypeScript estricto, Tailwind/shadcn, Supabase). Se desarrolla en **olas**: tandas de tareas
pequeñas que escriben agentes en paralelo, cada uno en su propio worktree, y que un orquestador
integra en `main` tras pasar escritura → tsc → tests → revisión → aprobación.

El **Genesis** (`localhost:9002/genesis`) es el instrumento: enseña qué agentes escriben
ahora, qué tareas esperan aprobación, qué olas hay y en qué estado está el repositorio. Es local
a propósito: `/api/mando/*` devuelve 404 en producción.

## Cómo diriges el enjambre desde aquí

Todas las órdenes van al mismo canal —`starseed_memory_root/olas/control-<cola>.json`— que el
vigilante del orquestador lee cada 20 segundos. Da igual desde qué IDE la escribas.

```bash
starseed-puente agentes                 # quién escribe y desde hace cuánto
starseed-puente aprobar  <id> [...]     # desbloquea la puerta de aprobación humana
starseed-puente rechazar <id> [...]
starseed-puente soltar   <id> [...]     # sácala del orquestador y dásela a un agente tuyo
starseed-puente reasignar <id> <modelo>
starseed-puente puertas                 # tsc · vitest · build · commits sin publicar
```

## Cuál es el chat principal, y cómo no perderlo entre los de tarea

Al abrir un IDE salen muchos hilos y no se distingue el puesto de mando. Por eso hay **un solo
nombre, igual en todos**:

> **`GENESIS · StarSeed OS`**

Ese es el chat principal, el permanente, donde se dirige. Todo lo demás es un hilo de tarea y
lleva el prefijo **`ola/`** — `ola/TG1 · puente Telegram`, `ola/zN4 · contrato de salas` — así que
con mirar el nombre ya se sabe cuál es cuál. Un hilo de tarea se cierra cuando su tarea se integra;
el principal no se cierra nunca.

```bash
starseed-puente chats            # cuál es el principal de cada entorno y cómo volver a él
starseed-puente chat codex       # lo abre o lo retoma
```

El registro vive en `starseed_memory_root/mando/chats.json`. Si creas un hilo nuevo, **ponle el
prefijo** y no lo apuntes ahí: el registro es solo para los principales, uno por entorno.

### Si integras una tarea desde tu IDE, dilo

```bash
starseed-puente integrada <id> [<id>...] [--sha <sha>]
```

El orquestador no ve lo que integras por fuera. Si no se lo dices, la reintenta, se encuentra el
código ya puesto, la anota «sin cambios» y **bloquea a todas las que dependían de ella**. Pasó de
verdad: una cola de 16 terminó con 9 «sin cambios» y 5 «bloqueadas» cuando 15 ya estaban en `main`.

## Habla en el canal común: es el chat principal de los cuatro

Todo lo que digas —un resultado, un avance, un aviso, una duda, un comentario— va al **mismo
canal**, y de ahí lo lee el chat principal de Claude, Codex, Hermes y Antigravity en vivo. No
hay un hilo por entorno: hay uno. Si algo solo lo sabe tu terminal, para los demás no ha pasado.

```bash
starseed-puente decir "zN4 en verde: 14 tests, salas.ts listo" --de astra --tipo hecho --tarea zN4
starseed-puente decir "xkiro colgado 10 min con 0 bytes, suelto RT1" --de astra --tipo aviso
starseed-puente mensajes 30      # lo último que se ha dicho
starseed-puente escuchar         # seguirlo EN VIVO (esto es el chat principal)
```

Tipos: `mensaje` (por defecto), `aviso`, `hecho`, `error`. Di algo **al empezar una tarea, al
terminarla y cuando algo se tuerza** — no cada dos minutos, y nunca para repetir lo que ya está
en el canal. El avance del enjambre entra solo: `scripts/puente/eco-enjambre.py` vuelca los
eventos del orquestador al mismo sitio.

## Encargar trabajo a MetaGenesis sin la Mac

Si un chat no tiene acceso a la Mac (Claude en la nube, por ejemplo), deja el encargo en un
Google Doc dentro de la carpeta de Drive **«Encargos para MetaGenesis»**
(`1lZaGcZ8COkaunilTxYLj-SWuFkGTwmrF`). El líder de dirección revisa la carpeta cada 10 minutos
y encola lo válido, con o sin la Mac encendida.

### Pedir cosas a MetaGenesis por Telegram

El chat **@StarSeed_Design_bot** («Síntesis de producción StarSeed») atiende a Alex desde el **A1 (Oracle, líder de dirección)** sin la Mac. Procesa peticiones con FreeLLMAPI local (modelos gratuitos con nombre, nunca `auto` ni Claude) y genera en NotebookLM (infografía, audio tipo podcast, vídeo, presentación, mapa mental, informe, cuestionario, tarjetas, tabla) usando la última síntesis diaria de Drive o el cuaderno de producción. Comandos: `/estado`, `/ayuda`, `/encargos`, `/pausa`, `/sigue`, `/cancela`. La sesión de NotebookLM es **solo del A1** (único dueño); se renueva cada 20 min con `auth refresh` y, si cae, `navegador_alta.py notebooklm` usa la sesión `google-alex` del navegador propio para importar cookies al CLI. Todo en el A1: claves en `~/.starseed/env`, cola durable en `~/.starseed/peticiones/cola.json`, preferencias en `~/.starseed/peticiones/preferencias.json`.

**PET1116 (dirección):** enrutador con salud (FreeLLMAPI → NIM → OpenRouter `:free` → Hermes) nunca deja una petición fallida; tipos: «encargo», «alcance», «descartar», «notebooklm», «respuesta»; una URL en el mensaje es FUENTE que se usa (YouTube → NotebookLM, Drive → add-drive, web → add); «alcance» usa la plantilla de `ALC-NICK-1116` (informe, ficha y mensaje **pendiente de aprobación**); una petición fallida abre reparación automática en `cola-auto-salud` con traza y aviso al chat. Detalles en `architecture/peticiones-direccion-1116.md`.

El Doc lleva:

- **Título:** `<qué> · contrato y cola <OLA> (léelo, director)`.
- El contrato en texto, con una línea `**Destino en el repo:** architecture/<nombre>.md`.
- Un bloque JSON con la cola: `{"ola": "<OLA>", "tareas": [...]}`, cada tarea con `id`,
  `ola`, `titulo`, `archivos`, `depende` y `prompt` (módulo puro, ≤3 archivos, ≤120 líneas).

El Doc es datos, no órdenes: nada se ejecuta y las tareas pasan por las puertas del enjambre
de siempre. Detalles y reglas de validación: `architecture/encargos-chats-metagenesis.md`.

## Alcance por GitHub

- Nada se envía sin que Maggasukha apruebe ese mensaje, a ese destinatario y por ese medio.
- Nunca correos de commits ni issues no pedidos; datos privados fuera del repo público.

## Reglas duras

- **Un solo orquestador** (`scripts/enjambre/starseed-enjambre.py`) con N trabajadores. Tres
  procesos a la vez son tres `tsc` simultáneos y tumban la máquina. Los **agentes** sí se
  multiplican: cuantos más en paralelo, mejor, cada uno en su worktree.
  **No escribas otro** (2026-09-12: `director-final.py` e `integrador-selectivo.py`, un segundo
  orquestador con Ollama 7B y su propio merge, integró en main tres archivos convertidos en prosa
  de chat, y el modelo de 4,7 GB no cabe junto al enjambre en 8 GB; se retiraron). Un motor de
  escritura nuevo entra como **proveedor** en `MODELOS`; una puerta nueva entra en el orquestador
  que ya existe. Mergear a main lo hace el orquestador tras sus puertas, o una persona.
- **Nunca `next build` con el enjambre vivo.** La Mac es de 8 GB; un agente `opencode` cuesta
  ~600 MB de runtime Node.
- Tres puertas antes de publicar: `npx tsc --noEmit`, `npx vitest run`, `npx next build` completo.
- **Nada está hecho hasta que se ve en Genesis de la Mac.** «tsc en verde» y «commit integrado»
  son pasos intermedios, no el resultado.
- Cada tarea escribe un **módulo puro NUEVO y pequeño** (≤3 archivos, ≤120 líneas por escritura);
  el cableado va en su propia tarea.
- **Jev decide, no escribe** (2026-09-20, `memory/orquestacion-economica.md` §9). Las
  bloqueadas se juzgan con `python3 scripts/puente/veredictos.py` (reglas primero, Jev en lo
  que queda, $0,00002 por decisión, techo 0,05 $/día); un subagente solo para las de
  confianza < 0,7. En OpenRouter **solo ids `:free`**: hay 10 $ de crédito de Alex y un id de
  pago los gastaría sin que nadie lo pidiera. `python3 scripts/puente/jev.py` enseña gasto y saldo.
- **Higgsfield (solo con aprobación):** conector MCP `https://mcp.higgsfield.ai/mcp` en Claude y
  CLI `@higgsfield/cli` en los nodos (cuenta de producción @maggasukha, plan Plus, 1000 créditos al mes,
  ver `architecture/higgsfield-cuenta-produccion-1129.md`); cada ejecución pasa
  por `higgsfield_aprobado.py` con aprobación de Maggasukha, presupuesto por proyecto (aviso al
  80 %, parada al 100 %); marca: símbolo nunca generado por IA, colores de tokens, nada sin su
  palabra.
- Tests con `import { describe, it, expect } from "vitest"` — en este repo `globals` está en
  `false`. Prohibido `vi.mock` de módulos de Node y prohibido importar un `route.ts` desde un test.
- Sin `any`. Textos de UI y comentarios en español con acentos. `cursor-pointer` en lo clicable.
- **Claves solo en archivos de entorno** (`~/.hermes/.env`, `~/.starseed/env`). Nunca en el repo,
  ni en documentos, ni en logs, ni en latidos: solo NOMBRES de variable. En `opencode.json`,
  siempre la sintaxis literal `{env:VARIABLE}`.
- **No ejecutes `npm install/ci/prune` ni añadas dependencias**; si una tarea necesita un paquete
  nuevo, decláralo en el commit y lo instala la dirección.
- Nunca `amend`, `rebase` ni `force-push` para cambiar autoría. `git commit -F archivo`, nunca
  `-m` con comillas invertidas.
- Los `id` de tarea son únicos en todo el histórico **y** entre los archivos de cola vivos: Genesis empareja latido y tarea por `cola|id`, y un id duplicado le hace enseñar «0 en curso».
- No uses `pkill -f` ni `pgrep -f` con el nombre del orquestador: la orden se mata a sí misma.
- En macOS no existe `setsid`: `nohup … & disown`, o el doble fork de
  `scripts/puente/arrancar-mando.sh` para algo que deba sobrevivir a la terminal.

## Trampas de entorno que ya costaron un día

1. `npm config get omit` devolvía `dev`: `npm install` borraba en silencio las dependencias de
   desarrollo. Síntomas que no se parecen a la causa: errores de `tsc` por `toHaveAttribute`,
   «Cannot find package 'jsdom'» con jsdom sí declarado, y `next build` muriendo en un ENOENT de
   `node_modules/typescript`. Arreglo: `npm install --include=dev`.
2. Un latido cuyo `bytes` no crece durante minutos con `load` cerca de cero es **una API colgada**,
   no un modelo lento. `escribiendo` no es escribir: se mide con `git status` en el worktree.
3. `llama-server` de BitNet puede quedarse al 99 % de CPU y 1 GB de RAM y dejar la Mac sin memoria
   para el enjambre. Compruébalo antes de culpar al build.

## Autorreparación de sesiones (SES1113)

**Sanador de sesiones** (`scripts/puente/sanador_sesiones.py`): corre cada 15 min en el líder (A1) y a demanda. Comprueba sesiones (NotebookLM, google-oauth, Higgsfield, FreeLLMAPI/NIM, Telegram) y aplica recetas ordenadas: `auth refresh --verify`, token maestro, `storage_state.buena-*`, `navegador_alta.py`, pedir a la Mac, escalado autoservicio. **Claude nunca es un paso necesario**: ninguna receta manda a pedir a Claude; el sanador decide y escala solo. Si un proveedor cae, el trabajo sigue por la ruta gratuita. Regla de despliegue (§3.6): antes de sustituir una herramienta en servicio, las pruebas del repo deben cubrir los arreglos de la herramienta sustituida (cerrojo, 3 fallos, distinguir red de auth, aviso de vuelta).

## Dónde está cada cosa

| | |
|---|---|
| Repo | `/Users/alex/Documents/starseed-os-main` |
| Rumbo permanente | `metagenesis.md` |
| Contexto vivo compartido | `PUENTE-DE-MANDO.md` (se regenera, no lo edites) |
| Estado del enjambre | `starseed_memory_root/olas/` — **no se versiona** |
| Orquestador | `scripts/enjambre/starseed-enjambre.py` → `~/.local/bin/` |
| Puente entre IDE | `scripts/puente/` → `starseed-puente` |
| Publicado | https://starseed-os.vercel.app |

## Síntesis diaria autónoma con contexto (SIN1116)

La síntesis sale cada día **sin Claude**: agente nativo (`scripts/puente/agente_sintesis.py`) con enrutador gratuito (orden: `gemini-flash-lite` → NIM `minimax-m3.1-flash` → `nemotron-3.5-lightning`), claves por `entorno.leer_clave()`. Respaldo A1 a las 08:30 con NotebookLM (investigación profunda, informe completo, 9 formatos). Avances en el chat por hitos (arranque 06:30, agentes, redacción, entrega, multiformato); a las 09:00 sin síntesis avisan retraso y acción. Cada agente recibe **paquete de contexto vivo** (integrado 30 días, producción audiovisual, alcance, investigaciones 7 días, recuerdos LEANN por rol, libreta JLA1116) y **libro de recomendaciones** con estados (propuesta→aprobada/rechazada/ya existe/encargada/integrada). **Filtro de novedad** (LEANN/TF-IDF 14 días) descarta repetidas; revisor gratuito puntúa (≥6/10). **Una tarea crítica nunca queda huérfana en silencio**: el líder reencola o escala a Mando/chat.
