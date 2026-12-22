# 💠 Orquestación multiagente económica — regla permanente (Adenda 219 · 2026-09-02)

> **Para cualquier modelo que trabaje en StarSeed, desde cualquier medio** (Claude Code en
> el Mac, Cowork/claude.ai, Hermes, Gemini, Codex, OpenCode, Antigravity, el propio OS):
> **ningún modelo, proveedor ni sesión debe agotar sus créditos.** Las tareas se
> **ramifican** por coste e inteligencia (lo mecánico a modelos gratis/baratos, lo difícil
> a modelos capaces), el progreso se **autoenruta** a otros modelos y sesiones para que la
> tarea continúe sola, y cada ola termina con su **punto de relevo** escrito.

## Nombre de la persona: **Maggasukha** (antes «Alex») · regla permanente (2026-11-25)

Lo ha pedido muchas veces: en TODO medio y canal del desarrollo de MetaGenesis (mensajes, informes, Telegram, canales de Hermes, Chat Director, avisos, documentos y prompts nuevos) se le llama **Maggasukha**, nunca «Alex». En textos y commits antiguos «Alex» es la misma persona: no se reescribe la historia. Los identificadores NO cambian (rol `"alex"`, rutas `/Users/alex`, claves como `requiere_alex`); solo lo que lee una persona o un modelo.

## 0. Cómo se opera Genesis — vinculado a cada sesión (regla permanente · 2026-09-12)

**Abrir Genesis (2026-09-20):** doble clic en `~/Desktop/Genesis.command` (fuente `scripts/puente/Genesis.command`): revive lo caído por launchd, compila si falta el build (con turno) y abre `http://localhost:9002/genesis`. El visor viejo de :8899 (`Orquestacion-StarSeed.command`) está retirado en `docs/legado/`.

**Enlace:** Genesis vive en **http://localhost:9002/genesis** en la Mac (servicio launchd
`com.starseed.mando`; si no responde: `bash scripts/puente/instalar-servicios.sh`). Desde la
terminal: `starseed-puente estado | agentes | olas | cola | puertas | briefing | mensajes`.
Desde Telegram: el bot `@starseed_puente_bot` con `/estado /agentes /olas /cola /puertas`.
Todo lo que dice cualquier agente o modelo va al canal común `starseed_memory_root/mando/canal.jsonl`
(`starseed-puente decir "…"`), que es el chat principal de los cuatro IDE y de Telegram.

**Quién vigila qué, y con qué modelo — la pirámide de coste:**

| capa | quién | modelo / coste | cada | qué hace |
| --- | --- | --- | --- | --- |
| 0 · trabajo | el enjambre (N agentes, UN orquestador) | flota gratuita (§5): llm7, NIM, Groq, OpenRouter, Apinex… | continuo | escribe las olas, ≤3 archivos / ≤120 líneas por tarea |
| 1 · directores 24/7 | `vigilante` · `director` · `guardia` · `eco` · `ecoides` · `telegram` (launchd) | **cero créditos**: Python puro | 90 s / 180 s | relanza el enjambre si hay trabajo real, **reconcilia `progreso.json` con git**, aprueba lo revisado, congela BitNet, replica el canal a los IDE |
| 2 · dirección | Astra (Codex/ChatGPT) como director principal | cupo de ChatGPT | cuando hace falta | diseña olas, decide dependencias, verifica en localhost |
| 3 · revisión de precisión | **Claude Fable / Opus** (Cowork o Claude Code) | créditos de Claude, los caros | **una vez por hora** (tarea programada) y cuando algo se rompe | audita a los directores (¿reconciliaron? ¿aprobaron bien?), la salud completa de Genesis medidor a medidor, y **arregla lo que la capa 1 no sabe arreglar** |

**Escalera de escalado (regla de Alex, 2026-09-12) — «0 en curso con pendientes» es una alarma, no un
estado.** Cuando hay tareas pendientes y nadie escribe, o una tarea falla, **los directores lo resuelven
solos, sin esperar a nadie**: el vigilante relanza; el director reconcilia `progreso.json`, reintenta
UNA vez con otro proveedor lo que quedó `sin_cambios` (p316H) y, si sigue sin salir, **sube de
peldaño** (p316J + p316K):

| peldaño | quién escribe | cuándo | tope |
| --- | --- | --- | --- |
| 0 | flota gratuita (§5), 2 intentos con proveedores distintos | siempre primero | — |
| 1 | **Claude más barato** (el `haiku` más reciente del catálogo vivo de Anthropic) | tras 2 intentos gratis fallidos | 20 tareas/día |
| 2 | **Claude medio** (`sonnet` más reciente) | solo si la tarea es compleja (≥3 archivos, `dificultad: alta`, o revisión bloqueante de diseño) y haiku falló | 5 tareas/día |
| 3 | Claude caro (`opus`/`fable`) | **nunca solo**: lo pide una persona, o el carril de alta capacidad de abajo | — |

Cuando se agota un tope o una tarea falla en el peldaño 2, el director **para y avisa a Alex** en el canal
(y por Telegram) con la tarea, lo probado y la decisión que hace falta. Los modelos de pago **no entran
en la rotación gratuita**: solo se usan cuando la tarea trae `modelo: anthropic/...` explícito, y el
gasto del día queda en `starseed_memory_root/olas/escalada-gasto.json`.

**Carril de alta capacidad (regla de Alex, 2026-10-21).** Para las tareas muy complicadas de
cualquier cola —las que piden más detalle técnico y creativo: animación o diseño fino, contratos
delicados en ≥3 archivos, `capacidad`/`dificultad: alta`, o la escalera de arriba agotada— se
usan agentes potentes y especializados, del más barato al más caro, y solo los útiles para esa
tarea:

| orden | quién | coste |
| --- | --- | --- |
| 1 | los gratuitos más fuertes y creativos: OpenCode Zen (`glm-5.3-flash-free`, `deepseek-v4.1-flash-free`, `minimax-m3.1-flash-free`, `big-pickle`), NIM (`kimi-k3`), el Gemini más nuevo con cuota gratis | 0 |
| 2 | Codex / ChatGPT | suscripción |
| 3 | Antigravity `agy` (CLI 1.5.11, cuenta de Google de Alex) | cuota de Antigravity |
| 4a | **sesiones de Claude Code en la nube** con Opus 5.5 (`claude --model claude-opus-5-5 --cloud …`) | **crédito de sesiones en la nube** (250 $, vence el 4-11 a las 23:59 PT): no toca el límite semanal |
| 4b | agentes Opus 5.5 en el contenedor de la sesión de dirección (Cowork) — solo sin crédito de nube | límite semanal de Claude |

**`agy` en el Director presidente (GEM1118A, 2026-11-18):** el orden es Claude → Hermes → `agy` → Codex; usa la sesión de la cuenta de Google de Alex en la Mac (`~/.local/bin/agy`), sin clave de API, con `gemini-3.8-flash-medium` (`gemini-4-neon-medium` para mensajes largos o de plan), `--mode plan`, stdin cerrado y tope de 135 s; vacío, cuota, sesión caída o tiempo agotado pasan al motor siguiente y nunca se publican.

**El crédito de 250 $ solo lo gastan las sesiones de Claude Code en la nube** (2026-10-22, medido).
- Lo gastan las que se abren desde claude.ai/code, la pestaña Code del móvil, la app de escritorio con «Nube» o `claude --cloud`.
- NO lo gastan Cowork (esta dirección), las tareas programadas (routines), Projects ni Remote Control. Por eso siguió
  intacto del 27-09 al 21-10: todo corría en Cowork y las dos agentes del piloto GUI1021D/E subieron la semana del 72 al 74 %.
- Prueba: al abrir la primera sesión en la nube (XR1010AAd-d1) el crédito bajó de 250 a 248 $ y la semana siguió en 74 %.

Cómo se opera el peldaño 4a (mientras quede crédito):
- Lanzar desde la Mac, en la raíz del repo: `claude --model claude-opus-5-5 --cloud "$(cat <brief>.md)"`. El orden importa:
  `--cloud` toma un valor opcional y, si va antes de `--model`, se queda sin descripción. Necesita una terminal de verdad;
  desde un proceso sin TTY se envuelve en `script -q <log> …` (stdin de `tail -f <teclas>`). La salida trae
  `View: https://claude.ai/code/session_…`, que se anota en `~/.starseed/alta-capacidad-nube.json`.
- Brief: `scripts/puente/plantillas/alta-capacidad-nube.md` + el `prompt` de la tarea (las colas no viajan en git).
  La sesión clona `origin/main` de GitHub (puede ir unos commits por detrás de la Mac) y hace `npm ci`.
- La tarea queda `reasignada · claude-nube` mientras la sesión trabaja; ningún reclamador toca ese medio.
- La sesión empuja `nube/cc-<fecha>/ola/<ID>`, con asunto `Ola 1022C · … · <ID>: …`.
  Al aparecer la rama, la tarea vuelve a `pendiente` y se corre `traer_nube.py revisar --aplicar`, que la trae con las
  puertas de la Mac. Si la sesión solo pudo empujar a `claude/…`, se trae a mano.
  `vercel.json` no despliega `nube/**` ni `claude/**`.
- **Medio de capacidad, no solo carril difícil (2026-10-22, Alex: «¿por qué solo hay 6 agentes y no se agregan solos
  más en más medios, como el contenedor de Claude de los créditos?»).** Mientras quede crédito, las sesiones de Claude
  en la nube son un medio más del enjambre: cogen solas las tareas listas que el resto no cierra (alta capacidad,
  ≥ 3 archivos, o ya fallidas con otros modelos) y, si sobra presupuesto del día, las demás. Modelo por tarea:
  `claude-opus-5-5` para lo difícil, `sonnet` para lo demás (más barato). Lo automatiza ALT1022Ac (`alta-capacidad-nube.py
  ciclo`, servicio `com.starseed.alta-nube` cada 15 min) y ALT1022C las cuenta en Contenedores, Agentes y «Buscar más capacidad».
- **Ritmo:** el crédito restante entre los días que faltan (~18 $/día al empezar); como mucho 4 sesiones vivas;
  se paran con 10 $ de reserva. Saldo: claude.ai/settings/usage → «Créditos de sesiones en la nube»,
  anotado con `credito_claude_nube.py declarar --restante N`.
- Lo automatiza la ola 1022A (`cola-alta-capacidad-1022.json`). Al vencer o agotarse el crédito,
  las sesiones en la nube vuelven a contar en el límite del plan, sin avisar: entonces rige el 4b.
- **La rueda que gastó ~186 $ (2026-10-22/23, `4f2c1f726`):** 284 sesiones en 21 h. Otros actores devolvían a
  `pendiente` las tareas prestadas, `seguir` las «olvidaba» del registro (y con ellas su gasto del día) y el saldo era
  el declarado, nunca el real: el carril las relanzaba sin fin. Ahora manda un **historial permanente**
  (`~/.starseed/alta-nube-historial.jsonl`, nunca se poda): la misma tarea no se relanza en 24 h ni más de 2 veces,
  como mucho **6 lanzamientos al día** (`STARSEED_ALTA_NUBE_DIA`), el saldo se estima restando lo lanzado desde la
  última declaración y las prestadas sin sesión abierta se devuelven (`huerfanas`). El carril queda **en pausa**
  (`~/.starseed/alta-nube-pausada.json`, servicio `com.starseed.alta-nube` fuera de launchd) hasta que Alex decida;
  crédito declarado: 50 $. Regla: un lanzador que gasta dinero cuenta lo GASTADO en un registro que nadie más
  toca, no lo que «está vivo» en un estado que otros reescriben.
- **Experiential Labs (2026-10-23, pasarela `api.experientiallabs.ai`, clave en `EXPLABS_API_KEY` y
  `STARSEED_PASARELA_EXPLABS_KEY` de `~/.starseed/env`):** medido, ningún modelo de chat es gratis; los de
  DECISIÓN sí (Jev y Clef Flash, coste 0). Jev los usa antes que OpenRouter (pirámide: BitNet local → Laya →
  Experiential gratis → Experiential en descuento, p. ej. Clef al 50 %, solo con presupuesto del día y del
  mes → OpenRouter de pago; `STARSEED_JEV_EXPLABS=0` o `STARSEED_JEV=0` lo apagan). Solo valen los de
  `/v1/systemone`: GPT-6 Luna Decisions es gratis hasta el 14-nov pero va por `/v1/decisions` con otra forma
  (la pasarela da 400 en systemone), así que se anota en `decisiones_otra_api` y no se usa. Los modelos de chat en
  PROMOCIÓN (descuento, gastan créditos de la cuenta) entran como revisores de la pasarela `EXPLABS`
  (solo revisor, 6 rpm). `scripts/puente/explabs_promos.py` rehace la lista cada 6 h desde la autocuración
  (`~/.starseed/explabs-promos.json` y la línea `STARSEED_PASARELA_EXPLABS_MODELOS`). Perfil aparte de Claude
  Code por la pasarela: `claude-explabs` (`~/.claude-explabs`, claude-opus-5.5): cobra por token; una sesión
  en este repo escribe ~520 k tokens de caché al arrancar (≈ 3 $ medidos), así que se usa para lo que lo vale.
- **Reparar medidores (2026-10-23, `cf422f2ec`…`0a236fdf4`):** cada medidor de Genesis tiene «Reparar» junto a
  «Comprobar ahora» (`scripts/puente/reparar_medidor.py`, `/api/mando/reparar`): comprueba, aplica la acción de
  cada veredicto (`REGLAS`) y vuelve a comprobar; lo que espera a Alex no se repara solo y se dice. Los directores
  lo hacen solos cada 10 min (paso 7 de `autocuracion_mando.revisar`, `--todos`, con mínimo por medidor) y lo
  anuncian en el Chat Director. Un medidor que «sigue igual» tras reparar suele ser un comprobador que mide
  distinto que Genesis: se arregla la medida, no se repite la reparación.

**Por qué no crecían los agentes (medido el 2026-10-22, 6 agentes con 59 tareas listas):**
1. La Mac: el gobernador la baja a 2 por RAM (≈ 100 MB libres y swap llena). Es un límite real.
2. `clasificar_fallo_motor` leía «quota»/«402»/«429»/«503» en TODA la salida de opencode, que incluye lo que el agente
   lee: cada tarea sin cambios que tocara archivos de cupos apartaba a su proveedor «sin cupo» 24 h. En el A1 estaban
   así Zen, freellmapi, google y openrouter, y una tarea esperó 40 min con todos vivos. Arreglado (`29ce92b06`): solo
   cuentan las últimas líneas de error. Las marcas falsas se borraron en la Mac y en el A1.
3. «Buscar más capacidad» no contaba a Zen como escritor de la nube (no tiene sonda HTTP): el tope era 1 job.
   Arreglado (`80854e08b`, ZEN1021B).
4. La autopublicación llevaba 63 commits frenada por claves de mentira en pruebas sin la marca «fake»: la nube
   trabajaba sobre el main de ayer. Arreglado (`5f9c09a93`).
5. La nube no vuelve a coger lo que ya falló 3 veces (45 tareas hoy): esas son justo las del medio Claude en la nube.

Cómo se opera el peldaño 4b:
- Una tarea cerrada por agente, sobre un árbol igual a main de la Mac (lo que no compila no
  cuenta: `enjambre/`, `.agent/`, `queue/` pueden faltar).
- tsc limpio y vitest en verde en el contenedor antes de traerla; se integra con
  `commit-seguro.py` y «· ID:» en el asunto, para que el reconciliador la cierre.
- **Cupo:** antes de lanzar, se lee `~/.starseed/limites-claude.json` o claude.ai/settings/usage.
  Semana < 80 % y sesión < 70 %; como mucho 2 agentes Opus a la vez.
- Nunca para lo mecánico, que va a la capa 0.
- El informe de la sesión anota los tokens de cada agente y cuánto subió la semana.

Las candidatas las lista `python3 scripts/puente/alta-capacidad.py` (ola 1021A,
`cola-alta-capacidad-1021.json`). La escalera marca `alta_capacidad: true` cuando se agota.

**Piloto (2026-10-21):** GUI1021D y GUI1021E, las demos animadas de la guía.
- Dos agentes Opus, de ~240k y ~280k tokens.
- 12/12 y 14/14 pruebas, tsc limpio.
- Commits `72b74dbfe` y `afac01877`.

**Autorreparación de sesiones (SES1113):** la caída de un proveedor se rodea por la ruta gratuita y no bloquea. El sanador (`scripts/puente/sanador_sesiones.py`) corre cada 15 min en el líder (A1) y a demanda, con recetas ordenadas por sesión (NotebookLM, google-oauth, Higgsfield, FreeLLMAPI/NIM, Telegram). **Claude nunca es un paso necesario**: el sanador decide y escala solo; a Maggasukha solo se le pide el inicio de sesión de Google una vez al día como mucho, con paso autoservicio. Regla de despliegue (§3.6): antes de sustituir una herramienta en servicio, las pruebas del repo deben cubrir los arreglos de la herramienta sustituida (cerrojo, 3 fallos, distinguir red de auth, aviso de vuelta).

**Regla de cuotas:** la cuota de Claude se renueva por **ventana de 5 horas** y por **semana**; la
de ChatGPT/Codex por ventana de horas y semana también; las gratuitas por día o por minuto (§5).
Nunca se gasta la ventana entera de un proveedor caro: si Claude va por encima del 80 % de la
semana, la capa 3 pasa a **solo lectura** (auditar y proponer) y lo que haya que escribir se
ramifica al enjambre o a Astra. **Lo largo y pesado va siempre a la capa 0**, aunque tarde más.

**Lo que la capa 3 comprueba cada hora (y anuncia en el canal como `SALUD · …`):**
1. Orquestador: ¿hay latido fresco? Si no y hay pendientes reales, ¿por qué no relanzó el vigilante?
2. Directores: ¿los seis servicios `com.starseed.*` con pid y exit 0? (`bash scripts/puente/instalar-servicios.sh estado`)
3. `progreso.json` honesto: cero `en_curso` sin latido, cero `bloqueada` cuya dependencia ya está en main
   (`python3 scripts/puente/reconciliar_progreso.py` sin `--aplicar` lo lista).
4. Proveedores: cuáles agotados, cuándo renuevan, a quién se está enrutando.
5. Cada medidor de Genesis contra la realidad (cabecera, olas, agentes, puertas, disco).
6. Punta de git: `main` local vs `origin/main`, árbol limpio, y **que ningún archivo haya encogido**
   (ver regla de abajo). Publicar solo con las tres puertas en verde.
7. Sugerencias: qué mejorar del Puente, escritas como tareas para el enjambre, no hechas a mano.

**Regla nueva (2026-09-12), aprendida a golpes:** *la salida de un motor de escritura es un
CANDIDATO, no un archivo.* Codex CLI como motor escribió su respuesta de chat dentro de
`starseed-enjambre.py`, `router.ts` y `free-catalog.ts` (3.641 → 141 líneas; 1.694 → 5) y un
«director final» los integró en main sin pasar las puertas. Por eso ahora: `test_guiones_parsean.py`,
la puerta de sintaxis en `lanzar-enjambre.sh`, y `archivos_degenerados()` + vitest obligatorio en
el orquestador (tarea p316G). **Un archivo que encoge más de la mitad en un «fix» no se integra.**
`director-final.py` e `integrador-selectivo.py` **se retiraron** el mismo día: eran un segundo
orquestador (regla rota) con Ollama 7B (no cabe en 8 GB junto al enjambre); lo que valía de ellos
—la puerta de archivos degenerados— pasa al orquestador único.

**RAM, disco y dónde corren los agentes (2026-09-12, tras un kernel panic a las 14:04):**
- La Mac tiene **8 GB**. No caben a la vez: `next build` (≥2,5 GB) + voz (`tts-server`, ~0,9 GB) +
  BitNet (`llama-server`, ~0,5 GB) + `next dev` + el enjambre. Regla: **el build se hace con el
  enjambre parado y voz/BitNet descargados** (`launchctl unload` de `com.starseed.astraura-voice` y
  `com.starseed.astraura`, y se recargan al terminar), con `NODE_OPTIONS=--max-old-space-size=2560`.
  El guardia congela BitNet (y, cuando entre la tarea p316F, también la voz) mientras el enjambre escribe.
  **Nunca un `next dev` permanente**: Genesis es `next start` sobre el build.
- Disco: nunca por debajo de **5 GB libres** (con 1 GB SQLite se corrompió y Hermes perdió sus chats).
  Lo regenerable (cachés de apps, `node_modules` de worktrees, builds viejos, `npm cache`) se borra sin
  preguntar; lo pesado que haya que conservar (modelos, exportes, vídeos) va al **Google Drive
  vinculado**, nunca a `~/Documents`. Datos de proyecto y de cuentas: jamás, y con copia antes de tocar.
- **La nube trabaja sola (2026-09-13):** tres latidos programados (`:12`, `:32`, `:52`) nacen en un
  contenedor limpio, clonan `origin/main`, leen las colas **versionadas** en `enjambre/colas/*.json`
  (lo único que sobrevive al contenedor es git: `starseed_memory_root/` no existe allí), seleccionan lo
  pendiente contra `git log main` (una tarea está hecha si su id figura en un asunto), lanzan UN
  orquestador con 6 trabajadores 25 min, pasan las tres puertas (allí sí cabe `next build`) y publican.
  Un comando lo hace todo cuando exista: `bash scripts/enjambre/nube-arrancar.sh` (p317A); la Mac
  reparte el atraso con `scripts/puente/repartir-a-nube.py` (p317B) y marca `reasignada · nube`.
  **Lo que solo puede hacer Alex:** añadir `StarSeedSystem/starseed-system` a las **fuentes de la
  sesión** en la app — sin eso el push desde la nube da 403 y todo vuelve como parches en el proyecto.
  La flota de la nube no tiene claves (por diseño): llm7 y lo que no exija clave; si se quiere NIM allí,
  la clave va en las variables de entorno de la tarea programada, nunca en el repo ni en un chat.
- **Más agentes sin más RAM: la máquina virtual de Claude en la nube** (la tarea horaria y las sesiones
  de Cowork) corre su propio orquestador con `STARSEED_MEDIO=nube` y 6 trabajadores sobre un clon de
  `origin/main`; `medios.py` reparte las tareas entre Mac y nube por lease y se reorganiza si uno cae.
  Lo que la nube integra llega a la Mac por `origin/main` (o por parche en el proyecto si el proxy da 403).
  Cuando la Mac vaya justa, **la ola va a la nube, no a más procesos en la Mac.**

**Recursos de API — solo nombres de variable, nunca valores** (los valores viven en
`~/.starseed/env` y `~/.hermes/.env`, chmod 600): `GROQ_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`,
`GEMINI_API_KEY`, `GOOGLE_API_KEY`, `DEEPSEEK_API_KEY`, `HF_TOKEN`, `TOKENROUTER_API_KEY`, `AIHUBMIX_API_KEY`,
`XKIRO_API_KEY`, `ANTHROPIC_API_KEY`, `STARSEED_PASARELA_GROQ_*`, `STARSEED_PASARELA_APINEX_*`,
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. El catálogo vivo de modelos gratuitos está en
`src/ai/astraura/free-catalog.ts`; el orquestador rota claves solo (`clave_activa`/`agotar_clave`).

### Potencia de Claude (22-12-2026)

Maggasukha manda cuánto trabaja Claude con el nivelador de MetaGenesis › Ajustes › Potencia de Claude. Mientras haya un nivel puesto,
sustituye a los topes de cupo de Claude de este documento. Detalle: `metagenesis.md`, «Potencia de Claude»; código:
`scripts/puente/nivelador_claude.py`.

## 1. Regla de conducta del modelo (léela como instrucción)

1. Antes de empezar una ola, estima su coste. Si tu presupuesto de sesión no la cubre,
   **divide** la ola y delega las partes mecánicas (búsquedas, resúmenes, clasificación,
   refactors pequeños, verificación de texto) a subagentes gratuitos.
2. Reserva tu capacidad para **orquestar, decidir y verificar**. Texto antes que capturas;
   ediciones dirigidas antes que regenerar archivos; mapas/adendas antes que re-explorar.
3. Cuando un proveedor devuelva 429/402/«quota», **no insistas**: releva al siguiente de la
   cadena y sigue. El relevo es preventivo (presupuesto diario) y también reactivo.
4. Si te acercas a tu propio límite (contexto o créditos), **deja el punto de relevo**:
   commit + adenda del proyecto + `starseed_memory_root/state.md` con «hecho / verificado /
   pendiente / siguiente paso exacto». Otro modelo continúa desde ahí sin re-explorar.
5. Nunca guardes claves en el repo, en las memorias ni en documentos: solo nombres de
   variables. Las claves viven en `.env.local`, en Vercel (Environment Variables) y en
   `~/.hermes/.env`.
6. **Cierra cada respuesta con un informe de uso** (regla de Alex, 2026-09-03): qué modelos,
   APIs, tokens y créditos se usaron en la respuesta, cuánto queda (presupuesto de la sesión,
   contadores diarios de `uso-diario.json`, `GET openrouter.ai/api/v1/auth/key`, lo que cada
   proveedor exponga) y qué opciones de enrutamiento hay para continuar (capas de §2).

## 2. Las tres capas que ya existen (y dónde se editan)

| Capa | Qué hace | Dónde se ve/edita |
|---|---|---|
| **Desarrollo · `starseed-sub <rol> "prompt"`** (`~/.local/bin/starseed-sub`) | Despacha subtareas por ROL (`resumen`, `razonar`, `codigo` + alias) a una cadena de motores gratis: `hermes` (OpenRouter `:free`, Nous), `opencode`, **`nim`** (NVIDIA NIM directo). Relevo preventivo por presupuesto diario (`uso-diario.json`, `_LIMITE_DIA`) y reactivo por fallo. | Editar `ROLES` y `_LIMITE_DIA` en el script. |
| **Hermes (gateway y CLI)** (`~/.hermes/config.yaml`) | Modelo por defecto + `fallback_providers` (nous → openrouter → **nvidia**). Proveedor personalizado `providers.nvidia` (OpenAI-compatible, `key_env: NVIDIA_API_KEY`). | `hermes -z "…" -m <modelo> --provider nvidia` · editar `fallback_providers`. |
| **Runtime del OS · Astraura** (`src/ai/astraura/router.ts` + `free-catalog.ts`) | `astrauraChat` clasifica la tarea, puntúa fuentes (`freeFirst`, `perTask`, `disabledSources`, privacidad, dificultad), releva con enfriamiento por fuente y registra cada ruta (`readRouteLog`, clave `starseed.astraura.routes.v1`). Proxies comunitarios con clave rotatoria **solo en el servidor**: `/api/ai/openrouter` (`OPENROUTER_SHARED_KEY`) y `/api/ai/nvidia` (`NVIDIA_SHARED_KEY`). | Ventana de Astraura → pestaña **Inteligencia** (`src/components/astraura/inteligencia-section.tsx`): motores en uso, modelo/tokens/contexto, editar motor por tipo de agente, instrucciones, conexiones. |

## 3. Proveedores gratuitos disponibles (catálogo vivo en `free-catalog.ts`)

Astraura 1.58-bit (propio, primario) · Ollama/LM Studio locales · Gemini (clave gratis) ·
Groq · Cerebras · OpenRouter `:free` (comunitario) · **NVIDIA NIM** (comunitario; 82 modelos
verificados el 2026-09-02: Nemotron 3 Ultra/Super/Nano/3.5 Lightning, DeepSeek V4 Flash/Pro,
Kimi K3, gpt-oss 120B, Gemma 4 31B, Mistral Large 2, Llama 3.2 Vision) · Pollinations/LLM7
sin clave · Cloudflare Workers AI · Hugging Face · Mistral · Nous · OpenCode.

Medido el 2026-09-02 con la clave comunitaria: Nemotron 3 Super 1,0 s · Ultra 2,3 s ·
Kimi K3 3,8 s · DeepSeek V4 Flash 7,4 s · gpt-oss 120B 24 s · DeepSeek V4 Pro puede pasar
del minuto (dejarlo para tareas largas). `mistralai/codestral-22b` NO se sirve en chat (404).

## 4. Variables de entorno (solo nombres)

`NVIDIA_SHARED_KEY` (+`_2`,`_3`,`_4`) · `OPENROUTER_SHARED_KEY` (+`_2`…) · `RESEND_API_KEY` ·
`GROQ_API_KEY`/claves personales en Ajustes → Inteligencia (cifradas en el dispositivo) ·
`NVIDIA_API_KEY` en `~/.hermes/.env` (Hermes y `starseed-sub`).

## 5. Flota de proveedores (2026-09-04)

Flota real comprobada hoy. REGLA ABSOLUTA: nunca escribir una clave; solo el **nombre** de la
variable de entorno (viven en `~/.hermes/.env` con permisos 600 y en `.env.local`, jamás en el
repositorio).

| Proveedor | base_url | Variable de entorno | Modelos gratuitos verificados | Límite conocido | Papel en el enjambre |
|---|---|---|---|---|---|
| **NVIDIA NIM** | `https://integrate.api.nvidia.com/v1` | `NVIDIA_API_KEY` / `NVIDIA_SHARED_KEY` | 82 modelos (`kimi-k3`, `deepseek-v4-flash`, `gpt-oss-120b`, `nemotron-3-super`) | ~40 req/min | **ESCRITOR principal** vía opencode |
| **AIHubMix** | `https://aihubmix.com/v1` | `AIHUBMIX_API_KEY` | 412 modelos, 54 gratuitos; verificados: `coding-glm-5.3-free` (1,4 s) y `gemini-3.7-flash-free` (3,2 s); sin canal ahora mismo: `minimax-m3-free`, `nemotron-3.5-lightning-free`, `hy3-free`; los NO gratuitos (`glm-5.2`) dan 403 por saldo | — | **REVISOR principal** desde hoy |
| **OpenRouter `:free`** | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` | modelos `:free` | 50 peticiones/día sin saldo (se agota pronto: da 429 el resto del día) | revisor de reserva |
| **Google Gemini** | `generativelanguage.googleapis.com` | `GEMINI_API_KEY` | `flash-lite` | ~15 req/min | última reserva (se deja al final para no gastar en Google) |
| **TokenRouter** | `https://api.tokenrouter.io/v1` | `TOKENROUTER_API_KEY` | `z-ai/glm-5.3-free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | **PENDIENTE**: su API exige una clave de INFERENCIA que empieza por `tr_`; los tokens `sk-` del panel (de gestión) devuelven 401 «Missing or malformed API key» | — |
| **Nous Portal** | — | — | — | cuota del plan | orquestación y verificación |
| **xKiro** | `https://api.xkiro.com/v1` | `XKIRO_API_KEY` | 40 gratuitos con tool-calling (`qwen3-coder-plus`, `minimax-m3`, `devstral-medium`…) | 5M tokens/día; cuota diaria en los `:free` | **ESCRITOR** (opencode edita de verdad con ellos) y revisor primero |
| **LLM7.io** (itsfree.ai) | `https://api.llm7.io/v1` | `LLM7_API_KEY` (opcional) | **sin clave**: `gpt-oss` (20B) y `minimax-m2.7` (verificados 2026-09-05, revisión real en 14 s); con token: 44 modelos (deepseek-v4-flash, glm-5.3-flash…). Sus etiquetas «claude/gpt-6» son reventa: no se usan | 10 req/min sin clave (40 con token) | revisor de respaldo, siempre disponible |
| **FreeTheAi** | `https://api.freetheai.xyz/v1` | `FREETHEAI_API_KEY` | 60+ modelos (gpt-oss-120b…); clave por su Discord (`/signup` y `/checkin` diario; la crea Alex, nunca un agente) | 10-35 req/min, 250/día | revisor de reserva (solo con clave) |
| **Pasarela declarada por entorno** | `STARSEED_PASARELA_<NOMBRE>_URL` | `STARSEED_PASARELA_<NOMBRE>_KEY` (+ `_MODELOS`, `_RPM`) | cualquier enrutador OpenAI-compatible: **freellmapi** en local (`http://127.0.0.1:3001/v1`, 29 proveedores gratis tras un bearer, ~40 MB RSS), NavyAI, pasarela propia… | el que declare `_RPM` (10 si falta) | revisor; entra sin tocar código en el orquestador y en el catálogo de Genesis |
| **Higgsfield** (pago, créditos limitados) | `https://mcp.higgsfield.ai/mcp` (Claude) · `@higgsfield/cli` (nodos) | `HIGGSFIELD_API_KEY` (cuenta Fundación) | modelos de vídeo/imagen/audio Cinema Studio | aprobado por Maggasukha, presupuesto por proyecto | **solo con aprobación**: vía `higgsfield_aprobado.py`; nunca tareas rutinarias ni respaldo automático |
| **Antigravity** (`agy` CLI) | Cuenta Google de Alex (sin clave API) | `gemini-4-hydrogen/neon/argon` (low…xhigh), `gemini-3.8-flash` (low/medium/high), `claude-opus-5-5`, `claude-sonnet-5-5` (low/medium/high, cuota Antigravity), `gpt-oss-120b-medium` | cuota de Antigravity (ventana día/semana) | **DIRECCIÓN y META-GENESIS**: Director presidente, directores, escritores, revisores, tareas mecánicas (§23) |

### Catálogos de proveedores gratuitos (2026-09-05)

- **itsfree.ai/?cat=api** — directorio de 25 proveedores con nivel gratuito verificado (Groq, Cerebras,
  Cloudflare Workers AI, ModelScope, Z.ai, SambaNova, OpenCode Zen, LLM7, NVIDIA, Gemini…). Los que
  faltan en nuestra flota necesitan una cuenta que solo Alex puede abrir: Groq, Cerebras, Cloudflare,
  ModelScope, Z.ai, SambaNova, OpenCode Zen (y el token de LLM7 para pasar de 10 a 40 req/min).
- **github.com/tashfeenahmed/freellmapi** (MIT) — enrutador autoalojado: 29-34 proveedores gratis,
  358-635 endpoints, ~4-7.400 M tokens/mes, un solo bearer, failover automático en 429/5xx, perfiles
  `auto`, `auto:fast`, `auto:smart`; catálogo vivo en freellmapi.co/models. Candidato a correr en la nube
  (Node 20+, ~40 MB) cuando Alex meta sus claves en su panel (puerto 3001); se conecta como pasarela.
- **github.com/Free-The-Ai/free-ai** — pasarela comunitaria (ver fila FreeTheAi).
- **github.com/public-apis/public-apis** — ya indexado en `starseed_memory_root/fuentes/apis-publicas.json`.

## 5bis. Flota Antigravity (`agy`) para MetaGenesis (2026-11-20, GEM1119C)

**CLI:** `~/.local/bin/agy` (v1.5.11), cuenta de Google de Alex, sin clave API, 100 % headless.
**Regla de llamada:** `stdin=DEVNULL`, `cwd` del repo, `--print-timeout ≥ 180 s`, `--mode plan`, sin `--dangerously-skip-permissions`.

### Modelos ofrecidos por `agy models`

| Familia | Niveles | Uso principal |
|---|---|---|
| `gemini-4-hydrogen` | low, medium, high, xhigh | Dirección: planes, revisiones, decisiones (high/xhigh) |
| `gemini-4-neon` | low, medium, high, xhigh | Directores producción/pruebas/capacidad (medium) |
| `gemini-4-argon` | low, medium, high, xhigh | Reserva para contexto muy largo |
| `gemini-3.8-flash` | low, medium, high | Enjambre: escritores (medium), mecánicas (low); fallback revisores |
| `claude-opus-5-5` | low, medium, high | Alternativa dirección si hay cuota (high) |
| `claude-sonnet-5-5` | low, medium, high | Fallback escritores tras 2 fallos (medium); revisores |
| `gpt-oss-120b` | medium | Tareas especializadas, reserva |

### Tabla de papeles → modelo (implementada en `scripts/puente/antigravity_flota.py`)

| Papel | Modelo principal (Antigravity) | Alternativa Antigravity | Alternativas fuera de Antigravity |
|---|---|---|---|
| **Director presidente / dirección** | `gemini-4-hydrogen-high` | `claude-opus-5-5-high` | Hermes, Codex |
| **Directores producción/pruebas/capacidad** | `gemini-4-neon-medium` | — | Hermes, Codex, `nim/kimi-k3` |
| **Escritores del enjambre** | `gemini-3.8-flash-medium` | — | `nim/kimi-k3`, `nim/deepseek-v4-flash`, `xkiro/qwen3-coder-plus` (tras 2 fallos → `claude-sonnet-5-5-medium`) |
| **Revisores** | `claude-sonnet-5-5-medium` | — | AIHubMix, `nim/deepseek-v4-pro`, OpenRouter `:free` |
| **Tareas mecánicas** | `gemini-3.8-flash-low` | — | `nim/gpt-oss-20b`, LLM7 `minimax-m2.7`, OpenRouter `:free` |

### Regla de reserva del 20 % (regla de economía de Alex: no agotar ningún modelo)

- Cada modelo lleva medidor en `~/.starseed/antigravity-uso.json`: llamadas, tiempo, errores de cuota y su texto.
- Cuota diaria estimada = promedio últimos 7 días × 1,5 (o máximo si hay errores de cuota recientes).
- **Reserva = 20 % de la cuota estimada** — nunca se gasta.
- Si llamadas de hoy ≥ 80 % de la cuota estimada → modelo **en reserva**.
- En reserva: `obtener_modelo_para_papel()` devuelve la primera alternativa disponible (Antigravity u otra flota).
- Medidor y catálogo: `python3 scripts/puente/antigravity_flota.py modelos|uso|papel <nombre>|config|medir-arranque <modelo>`.

### Contexto y acceso para agentes `agy` por papel

- `--add-dir starseed_memory_root` y `--add-dir .` (repo).
- Memorias MetaGenesis inyectadas en el prompt: `relevo`, `plan_de_pruebas`, `registro_de_pruebas`, `orquestacion-economica.md`.
- Servidores MCP de MetaGenesis añadidos con `agy mcp add` (lista en `~/.starseed/antigravity-config.json`, sin claves en repo).
- Cuenta de Google de Alex: **modo lectura por defecto**; enviar correos, publicar, compartir o borrar requiere confirmación explícita de Alex.

### Medida de arranque y tokens de base (GEM1118A, 2026-11-18)

- `gemini-3.8-flash-low`: 89 s, ~24 000 tokens de entrada base por turno.
- `agy agents` lista agentes disponibles (ej. `firestore-rules-author`).
- Propuestas para reducir tokens/arranque: agente propio con system prompt corto, reutilizar conversación (`--conversation`/`--continue`), limitar `--add-dir` y MCP a lo estricto.

## 6. Agentes de código disponibles

- **opencode 1.2.15** — `opencode run --model <proveedor>/<modelo> --dir <ruta>`, configurado en
  `~/.config/opencode/opencode.json` con los proveedores `nvidia` y `aihubmix`. Es el ESCRITOR
  principal del enjambre.
- **UTIM** (`@emend-ai/utim` v2.3.19) — «Universal Terminal Intelligence Manager», instalado
  como segundo tipo de trabajador para multiplicar agentes en paralelo.

## 7. Política de enrutamiento automático del enjambre

Escribir con xKiro y NVIDIA NIM (opencode) y revisar con xKiro → LLM7 (sin clave) → AIHubMix →
tokenrouter → NIM → OpenRouter → Gemini → FreeTheAi → pasarelas declaradas. Ante un fallo o cuota
agotada se releva en cascada sin que ningún proveedor llegue a agotarse. Los cupos por minuto los
declara cada proveedor en `~/.local/bin/starseed-enjambre.py` (constante `CUPOS_RPM`; las
pasarelas, con `STARSEED_PASARELA_<NOMBRE>_RPM`).

## 8. Protocolo de relevo entre sesiones y medios

1. **Al abrir**: leer `metagenesis.md`, `starseed_memory_root/index.md`, la última adenda del
   proyecto (`claude/adenda-NNN-…`) y `claude/memorias-workflow-continuidad.md`.
2. **Durante**: cada bloque verificado → commit con trailer; cada decisión → adenda.
3. **Al cerrar o al acercarse al límite**: punto de relevo en `state.md` + adenda + push.
4. **Verificación obligatoria**: nada se reporta como hecho sin probarlo en localhost con
   interacción real (regla de Alex).

## 7. Relevo Claude ⇄ Hermes ⇄ enjambre (2026-09-03)

- Estado compartido: `starseed_memory_root/relevo/` (estado.json · relevo.md · bitacora.jsonl · PROMPT-HERMES.md · PROMPT-metagenesis.md), CLI `~/.local/bin/starseed-relevo` (Python sin dependencias).
- Protocolo: `estado --por <agente>` al empezar → `nota --de <agente>` al avanzar → `handoff --de <agente> --a <otro> "resumen"` al parar. `tarea`/`pendiente` para trabajo compartido; `contexto <agente> clave=valor` para sesión/modelo/estado.
- Qué comparte: uso/cuota por motor (uso-diario.json del enjambre + modelos de progreso.md + límites), contexto de cada agente (sesión, modelo, tamaño), rutas y carpetas, git (HEAD, sin push, sin commit), cola y progreso de olas (procesadas, sin cambios, bloqueantes, restantes), tareas, pendientes, adenda actual, enlaces.
- Hermes: skill `~/.hermes/skills/starseed-relevo/SKILL.md` + bloque en `~/.hermes/SOUL.md` + enlace en `~/.hermes/memories/MEMORY.md`. Chat nuevo de StarSeed en Hermes = pegar `PROMPT-HERMES.md` (o `starseed-relevo prompt --para hermes`).
- Claude sin puente a la Mac: doc del proyecto `claude/relevo-actual.md`; Alex pega `PROMPT-metagenesis.md` en la sesión nueva.
- Un solo agente escribe en el working tree a la vez; los crons de Hermes no hacen git add -A ni push (el watchdog del túnel quedó sin permiso de git el 03-09).
- Contexto largo = créditos: cada llamada reenvía TODO el historial (>200k tokens es caro aunque los tokens nuevos sean pocos). Sesión nueva + relevo antes que sesión eterna. Nunca reportar como «créditos restantes» un contador de contexto.

## 📚 Fuentes externas de APIs, herramientas y patrones (regla permanente · 2026-09-04)

Antes de inventar un endpoint, un conector o un patrón de agente, **se mira si ya existe**. Seis
catálogos indexados en local, refrescables con `starseed-fuentes refrescar` y consultables con
`starseed-fuentes buscar <texto>` (acepta español). Índices en `starseed_memory_root/fuentes/`:

| Fuente | Licencia | Para qué |
|---|---|---|
| [public-apis](https://github.com/public-apis/public-apis) | MIT | 1737 APIs públicas gratuitas en 51 categorías → `apis-publicas.json` |
| [awesome-mcp-servers](https://github.com/punkpeye/awesome-mcp-servers) | MIT | 3477 servidores MCP → `mcp-servers.json`. Todo agente debe llevar los MCP que su tarea necesite |
| [awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) | Apache-2.0 | 100+ agentes y habilidades: siempre activos, equipos multiagente, voz, UI generativa, memoria, RAG |
| [OpenDesign](https://github.com/nexu-io/open-design) | Apache-2.0 | Diseño nativo de agentes: prototipos, presentaciones, paneles, imágenes, documentos y motion MP4; importa de Figma |
| [Langflow](https://github.com/langflow-ai/langflow) | MIT | Flujos de agente visuales desplegables como API o servidor MCP; candidato a diseñar las olas |
| [OpenHands Agent Canvas](https://github.com/OpenHands/openhands) | MIT | Ejecuta agentes en local/Docker/VM. Sin CLI headless (verificado): sirve para paralelizar fuera de la Mac, no como ejecutor del enjambre |

El enjambre las reparte solo: `contexto_inteligente()` mira las palabras de cada tarea y le pasa al
agente **el puntero y el comando de búsqueda**, nunca el catálogo entero (economía de contexto).

### Flota de escritores del enjambre (verificada 2026-09-04)

**xKiro** (`https://api.xkiro.com/v1`, clave en la variable `XKIRO_API_KEY`) — 110 modelos, **40
gratis con tool-calling** y 5M tokens/día. Comprobado en vivo que **opencode SÍ edita archivos**
con ellos (qwen3-coder-plus, minimax-m3 y devstral-medium modificaron un archivo de prueba);
esto es lo que fallaba con aihubmix y tokenrouter, que se quedan de revisores. Su Cloudflare
rechaza el User-Agent por defecto de urllib con 403: las llamadas HTTP mandan uno propio.

Escritores en rotación, alternando proveedor para repartir carga:
xkiro/qwen3-coder-plus · nim/kimi-k3 · xkiro/minimax-m3 · nim/deepseek-v4-flash ·
xkiro/qwen3.8-max · nim/deepseek-v4-pro · xkiro/deepseek-v4-pro · xkiro/devstral-medium.

Revisores: xkiro/qwen3.7-plus y xkiro/minimax-m2.7-highspeed primero, luego aihubmix,
tokenrouter, NIM, OpenRouter y Gemini al final (Google se reserva).

`validar_modelos()` comprueba los catálogos de NIM y xKiro al arrancar cada ola y saca de la
rotación lo que ya no exista. Modelos caídos el 2026-09-04: gpt-oss-120b (410, fin de vida),
qwen3-coder-480b (fuera del catálogo) y kimi-k2.6 (opencode no lo resuelve).

⚠️ Claves SOLO en `~/.hermes/.env` (chmod 600) y `.env.local` (ignorado por git). Nunca en el
repositorio, ni en documentos, ni en memorias: solo el nombre de la variable.

### Supervisor en tiempo real (2026-09-04)

Nada espera a una comprobación programada. Tres capas, todas dentro del propio orquestador:

1. **Supervisor de proveedores** (`supervisor_proveedores`, cada `STARSEED_SONDEO_S`=60 s): sondea
   con un GET barato xkiro, nim, aihubmix, tokenrouter y openrouter. Dos fallos seguidos y el
   proveedor se marca **caído** en `~/.starseed/salud-proveedores.json`, que **comparten todas las
   olas**: sus modelos salen de la rotación al instante y ninguna tarea pierde el tiempo
   intentándolo. Cuando vuelve a responder, se reincorpora solo. Ambos sucesos avisan al momento
   (bus + Hermes).
2. **Reenrutado dentro del bucle**: antes de cada intento se relee la salud; si ese proveedor
   acaba de caerse, se salta sin gastar intento (evento `reenrutado`).
3. **Vigilante de tareas** (cada 20 s), en dos tiempos:
   - `STARSEED_ARRANQUE_S`=120 s sin escribir **ni una línea** desde que empezó la fase → no está
     pensando, está atascado: se corta y se reenruta.
   - `STARSEED_ESTANCADO_S`=420 s sin avance a mitad de trabajo → mismo corte.
   La línea de partida del log se guarda por fase, para no confundir «escribió algo» con «el log
   ya venía lleno de una ola anterior».

La espera por memoria bajó de 15 a 5 minutos (`STARSEED_ESPERA_MEM_S`): pasado ese plazo arranca
igual y, si de verdad no puede, el vigilante lo corta a los dos minutos.

`starseed-vivo` muestra la salud de los cinco proveedores junto al estado de cada tarea.


## 9. Jev de consejero y el crédito de OpenRouter (regla permanente · 2026-09-20)

**Qué es.** Jev (TypeSafe, en OpenRouter) es un modelo de *decisión*, no de texto: recibe el
estado (JSON ≤ 32k tokens) y preguntas tipadas y devuelve respuestas con probabilidad — `noul`
(sí/no → `{"noul": p}`), `choice` (una opción entre ≤ 255, con probabilidades y `confidence`),
`score` (nivel en una escala; su `criteria` es un ARRAY ordenado). Medido: **0,56 s y
$0,000019 por decisión**; 34 decisiones sobre todo el atasco (79 tareas) costaron $0,00089.
Endpoint `POST https://openrouter.ai/api/alpha/decisions`, modelo `~typesafe/jev-latest`
(apunta siempre a la última versión), misma `OPENROUTER_API_KEY`.

**Para qué sirve y para qué no.** Abarata las DECISIONES, no la escritura de código: el enjambre
sigue escribiendo con Gemini directo, NIM, apinex y los gratuitos de OpenRouter. Jev entra donde
antes había un turno entero de LLM o una lista de subcadenas.

**Dónde está cableado** (todo puro, el consejero es un argumento opcional; sin clave, sin red,
sin presupuesto o con `STARSEED_JEV=0` devuelve None y la regla de siempre decide sola):

| Punto | Regla determinista (manda) | Jev (afina) |
|---|---|---|
| `scripts/puente/veredictos.py` (bloqueadas) | dependencia → esperar · sin archivos → descartar · objeción del revisor → reintentar con ella · todos los modelos muertos → reintentar tal cual | lo que queda; escribe `olas/veredictos.json` con `confianza` y `fuente` |
| `importancia.suena` (Telegram) | listas SIEMPRE/NUNCA de Alex, tipos fuertes | zona de duda: suena si P ≥ 0,8 |
| `pasarelas.clasificar` (errores) | pistas de texto y código HTTP | error desconocido: si confianza > 0,6 |
| `resolucion_automatica.decidir` (aprobar sola) | director + verificadores conformes | solo VETA si P(integrar sin visto bueno) < 0,3 |

Hermes (director de Genesis) ejecuta `veredictos.py` primero y lanza un subagente **solo** para
las filas con `fuente: jev` y `confianza < 0,7`. El orden de las colas sigue siendo determinista
y sin modelo (decisión del 13/09): Jev opina, no ordena.

**El crédito (10 $, recargados el 2026-09-20) se cuida así:**
- Techo en `jev.py`: **0,05 $/día y 1 $/mes** (`STARSEED_JEV_DIA_USD`, `STARSEED_JEV_MES_USD`);
  pasado, Jev se calla. Caché de 6 h por huella: la misma pregunta no se paga dos veces.
- Gasto y saldo a la vista: `python3 scripts/puente/jev.py` (anota en `~/.starseed/jev-uso.json`,
  saldo de OpenRouter cacheado 1 h). Va en cada informe de gasto.
- En OpenRouter **solo ids `:free`** para agentes y para Hermes: con crédito en la cuenta, un id de
  pago se cobraría sin que nadie lo pidiera. El renovador trae cada 30 min los gratuitos con
  herramientas del catálogo público (`modelos_extra`, los de más contexto primero; copia en
  `~/.starseed/openrouter-gratuitos.json`), `pasarelas.modelos_utiles` los mete en la rotación y
  `enrutar-hermes` le da a Hermes el de más contexto. Así la flota se actualiza sola cuando
  OpenRouter estrena o retira gratuitos. Los 10 $ desbloquean además 1.000 peticiones diarias a
  esos gratuitos.
- Jev es consejero con umbral explícito, **nunca oráculo**: en RS3b contestó «descartar» 0,65 con
  confianza 0,47 — dividido — y la regla humana era reintentar. Decide con lo que le cuentas.
- Endpoint en *alpha*: si cambia el formato, `jev.py` devuelve None y nada se rompe.

## 10. Cuántos agentes a la vez y cómo añadir más (regla permanente · 2026-09-20)

Alex: «los directores deben vincular la mayor cantidad de agentes simultáneos». La respuesta
honesta tiene dos partes, y las dos están medidas.

**1. Por máquina, el tope lo pone la memoria, no el modelo.** Cada agente de código
(opencode/codex + su `git worktree` + las puertas `tsc`/`vitest`) cuesta ~1,5 GB en punta y las
puertas van detrás de UN cerrojo compartido: con 5 en la Mac de 8 GB hubo 10 GB de swap y cada
puerta tardó 10× (ola 325). Por eso el **gobernador de recursos**
(`scripts/puente/gobernador-recursos.py`, launchd `com.starseed.gobernador`, cada minuto) calcula
`maximo_por_hardware(RAM, núcleos)` = ≤ 8,5 GB → 3 · ≤ 16,5 GB → 5 · ≤ 32,5 GB → 8 · más → 12,
nunca más de (núcleos − 1), y lo escribe en `~/.starseed/gobernador.json` junto con el **tope
vivo**. Alex (2026-09-20, 22:40): «olvida lo de 1 agente, añade la mayor cantidad posible»: el tope
vivo es SIEMPRE el máximo; solo si la RAM libre cae por debajo de 150 MB (colapso, no el tamaño
del swap: esta Mac vive con 12-14 GB de swap e integra igual) se quita UN trabajador, nunca menos
de 2. El uso interactivo ya no frena nada: solo decide si se despierta a BitNet. El orquestador (`tope_gobernador()` en `starseed-enjambre.py`) lo relee cada 20 s y
solo decide cuántos LANZA: nada en marcha se interrumpe; si el gobernador muere, vale `--workers`.
`director-config.json.trabajadores` es el máximo deseado; el gobernador solo puede bajarlo.

**2. Para tener MÁS agentes se añaden MEDIOS, no procesos.** El enjambre ya es multi-medio
(`medios.json`, arriendos de 120 s, failover automático): cada medio corre su propio orquestador
contra la misma cola y se reparten las tareas por arriendo. Receta para sumar un medio (Linux o
macOS, arm64 o x86_64):
  1. `git clone` del repo del OS + `bash scripts/enjambre/instalar.sh` (copia el orquestador a
     `~/.local/bin`) + Node 22 + las claves en `~/.starseed/env` (las guarda Alex con
     `scripts/puente/guardar-clave.sh --ambos`; nunca se copian por chat).
  2. `python3 scripts/puente/gobernador-recursos.py` → dice cuántos caben en ESA máquina.
  3. `starseed-enjambre.py starseed_memory_root/olas/<cola>.json --workers <maximo_hardware>` con
     la cola sincronizada (git o Drive) y el vigilante (`com.starseed.vigilante` / systemd) para
     relanzar solo.
  4. El medio tiene que poder **publicar**: `git push` autorizado (el contenedor de Cowork NO puede:
     el proxy deniega `StarSeedSystem/starseed-system` salvo que Alex lo añada a las fuentes de la
     sesión; hasta entonces sus commits viajan por `git bundle` en el bus).
Medios que caben hoy: Mac M1 8 GB → 3; contenedor de Cowork 2 vCPU/8 GB → 1 (y muere con la
sesión); **Oracle Free Tier ARM (2 OCPU/12 GB, gratis) → 1 permanente (núcleos − 1)**; un VPS de 16 GB/8
núcleos → 5. Hermes suma **agentes de razonamiento** aparte (delegate_task, 4 hijos a la vez, sin
RAM local: el límite es el RPM gratuito de Gemini), pero esos no pasan puertas ni integran código.
Oracle: con gasto 0 y margen medido, lo pesado y lo 24/7 va al A1; si el gasto pasa de 0, freno (medios → requiere_alex). Fuente: ~/.starseed/oracle-consumo.json (architecture/oracle-consumo.md §5).

**Los directores recuerdan esto así:** al reportar «agentes escribiendo ahora: N», decir también
«máximo en esta máquina: M (gobernador)» y, si Alex pide más, proponer el medio siguiente de la
lista, nunca subir `--workers` por encima de `maximo_hardware`.

**Cómo vuelve el trabajo de la nube (2026-09-20, 22:55).** El contenedor de Claude corre
`starseed-enjambre.py enjambre/colas/cola-nube-<fecha>.json --workers 2` (2 vCPU: 2 agentes, las
puertas se turnan) con `~/.starseed/env` propio y el mismo `opencode.json` de la Mac (solo `{env:…}`).
Sus commits no pueden hacer `push` (el proxy lo deniega): Claude los saca con
`git format-patch origin/main..main` y los aplica en la Mac con `git am`, y la Mac los publica con
las cuatro puertas (`publicar.py`). Las tareas repartidas quedan `reasignada · nube` en
`progreso.json` para que la Mac no las duplique; si la nube muere sin entregarlas, se devuelven a
`pendiente` y la Mac las retoma.

**Medios gratuitos medidos (2026-09-21, 01:40).** Hugging Face Spaces ya NO sirve: hospedar un
Space Docker/Gradio en CPU gratuita exige suscripción PRO (HTTP 402 al crearlo; el paquete queda
en `deploy/hf-space/` por si algún día hay PRO). El contenedor de Cowork se reinicia cada 1–2 h y
mata todos los procesos: refuerzo, nunca base. **El medio bueno es GitHub Actions**: este repo es
público, así que los runners son gratuitos y sin tope de minutos (4 vCPU / 16 GB, hasta 6 h por
job, varios jobs a la vez). `.github/workflows/enjambre-nube.yml` + `scripts/puente/nube-gh.py`
(`secretos` lo corre Alex: copia las claves de `~/.starseed/env` a los secretos del repo con `gh`;
`lanzar --tope N` reparte una cola-nube, la publica y dispara el workflow; `estado`; `traer` funde
las ramas `nube/<run>` en main y luego `publicar.py`). Cada job = 3 agentes de código; el tope real
pasa a ser el RPM de las pasarelas gratuitas, no el hierro. Hermes (`delegate_task`, 4 hijos) suma
razonamiento, no código con puertas.

**REGLA PERMANENTE DE CAPACIDAD (Alex, 2026-09-20).** «Sincroniza la mayor cantidad posible de
agentes simultáneos que los directores puedan manejar y que los servicios gratuitos nos ofrezcan;
recuérdalo en las memorias para todos los procesos y medios del desarrollo y el workflow, para
ser siempre lo más eficientes usando la mayor capacidad disponible simultánea.» Esto no es un
objetivo abstracto: es un **procedimiento obligatorio** antes de dar por bueno cualquier número
de agentes.

  1. **Sondear TODOS los medios**, nunca suponerlos: `python3 -c` sobre
     `scripts/puente/medios_disponibles.py` → `sondear()` devuelve cada medio con su estado
     (`listo` · `usable` · `requiere_alex` · `no_disponible`) y su capacidad real.
  2. **Encender lo que esté apagado** antes de pedir más hierro. Un medio en `usable` es un medio
     APAGADO, no uno que ya trabaja.
  3. **Sumar, no sustituir**: la Mac sigue con su máximo del gobernador mientras la nube trabaja.
  4. Solo entonces informar del número, y decirlo siempre con su desglose por medio.

**Lo que enseñó el 2026-09-20 sobre el paso 2.** El medio de GitHub Actions llevaba apagado
DESDE QUE SE ESCRIBIÓ y nadie lo notó, porque su fallo era mudo: cada push dejaba un run de 0 s
con cero jobs, y `gh workflow list` mostraba el workflow con su RUTA en vez de con su nombre —la
señal de que GitHub no pudo parsear el archivo ni una sola vez—. La causa la dijo `actionlint` en
una línea: `context "runner" is not allowed here`, por un `${{ runner.temp }}` en el `env:` de un
job, donde ese contexto no existe. **Por eso el paso 2 es obligatorio y se comprueba con hechos,
no con la intención de quien lo escribió.** Antes de tocar cualquier workflow:
`brew install actionlint && actionlint .github/workflows/<archivo>.yml`; un workflow cuyo nombre
en `gh workflow list` sea su ruta está roto, aunque el YAML sea válido para Python.

**Capacidad simultánea medida (2026-09-20, 19:00).**

| medio | estado | agentes | nota |
|---|---|---|---|
| Mac M1 8 GB | listo | **3** | tope del gobernador; es el suelo, no el techo |
| GitHub Actions (repo público) | usable | **3 por job, varios jobs** | 4 vCPU/16 GB, 6 h, minutos ilimitados; entrega por rama `nube/<run>` |
| Contenedor de Cowork | refuerzo | 2 | muere con la sesión y no puede `push`; sus commits viajan por parche |
| Google Cloud · Cloud Run Jobs | por construir | por medir | 180.000 vCPU·s/mes gratis (~25 h de 2 vCPU); hace falta una imagen en Artifact Registry |
| Google Cloud · Cloud Shell | **descartado como medio** | 0 | 50 h/semana, pero mata las sesiones NO interactivas a los 40 min y la doc dice «intended for interactive use only»: no sirve para agentes desatendidos |
| Colab / Kaggle | requiere_alex | 2 / 4 | falta un cuaderno lanzador que clone el repo y arranque el orquestador |
| Hugging Face | requiere_alex | 0 | Spaces Docker en CPU exige PRO (402 medido) |
| Oracle Free Tier | vinculándose (2026-10-07) · ver architecture/oracle-nube.md | 1 permanente (2 OCPU · 12 GB, núcleos − 1) | Cuenta recibida; A1 creado en mx-queretaro-1; desplegar con `oracle_desplegar.py` |

**El cuello de botella real, dicho sin adornos.** Con la nube encendida el hierro deja de mandar y
el límite pasa a ser (a) el RPM de las pasarelas gratuitas y (b) **cuántas tareas hay en cola**.
El 2026-09-20 hubo agentes parados no por falta de máquinas sino por falta de trabajo diseñado.
Un director que informe «3 agentes» sin decir cuántas tareas quedan pendientes está dando media
verdad: **más agentes que tareas no es capacidad, es ruido.**

## 11. Cinco trampas medidas el 2026-09-20 (06:00–06:40) que dejaban tareas «sin cambios»

Todas costaron tandas enteras y ninguna era culpa del modelo:

1. **OpenRouter mudo en opencode por una cabecera.** La atribución `X-Title` llevaba un punto
   medio («·», U+00B7); el fetch de Bun la rechaza (`Header 'x-title' has invalid value`) y
   TODOS los `openrouter/*:free` fallaban a los 0 s. Regla: cabeceras HTTP solo ASCII
   (`scripts/puente/openrouter.py` → `TITULO`; el `opencode.json` vivo y `deploy/nube`).
2. **Groq no escribe.** Su tramo gratuito limita 8000 TPM / 7000 ITPM y los prompts de escritura
   pesan 19–22k tokens («Request too large» a los 0 s). Fuera de `MODELOS` (escritores); sigue de
   revisor. Ambos errores están ahora en `PISTAS_PROVEEDOR`: no gastan intento.
3. **Un medio local «colgado» vencía los arriendos de sus tareas vivas.** 300 s sin bytes nuevos
   en NINGUNA tarea (tres rotando escritores mudos) → `reservar_tarea` daba por vencidos los
   arriendos de AG-3 y DV1 mientras escribían → «reasignada» sin nadie detrás. Ahora las tareas
   vivas del proceso conservan su arriendo y un arriendo ausente se retoma (`arriendo_de_otro`).
4. **El revisor veía `git diff HEAD~1`.** Con el commit final vacío con título (arreglo del
   salvavidas) el diff era vacío y bloqueaba «no contiene ninguna modificación» (HW-2). Ahora es
   `main...HEAD` en la revisión, en el análisis de aprobación y en el stat del visto bueno.
5. **Editar `progreso.json` con el orquestador vivo no sirve** (`guardar_prog` funde con su copia y
   para SUS tareas gana la memoria salvo `commit/bloqueante/sustituida/rechazada`). El director
   deja `olas/progreso-correcciones.json` y el vigilante lo aplica cuando el orquestador está
   parado, justo antes de `pendientes()`. `descartada` ya no se relanza sola.

Y dos reglas de convivencia: **ningún commit en `main` mientras el orquestador integra** (mi
commit de las 06:05 dejó un `index.lock` y el ff de JV4 falló; se integró a mano tras rebase de
su rama) y **un id vive en UNA sola cola** (cola-344 `MD2` y cola-334 `AG1/AG2` repetían ids de
las Olas 239/238: el vigilante y el reconciliador las daban por hechas y nunca corrieron →
renombradas `MD2b`, `AGR1`, `AGR2`).

## 12. Verde que no hizo nada, y trabajo verde que se tiraba (regla permanente · 2026-09-21)

Tres fallos medidos esta madrugada. Los tres tenían la misma forma: **el sistema
decía que todo iba bien y no iba bien**. Por eso van juntos.

### 12.1 Un paso verde que no hizo nada es peor que uno rojo

`p316Gb` añadió `scripts/enjambre/puerta_degenerados.py` a las 00:05. El
orquestador lo importa en la línea 52. `instalar.sh` copiaba al lado del
orquestador una lista de módulos **escrita a mano**, así que en la nube no
llegaba, y cada run moría en 0,2 s con `ModuleNotFoundError`… y terminaba en
**success**, porque la orden acababa en `|| true`. Seis horas de runners
gratuitos tirados sin que saltara ninguna alarma.

- **Regla.** Ningún paso automático termina en verde habiendo fallado. Si el
  proceso que da sentido al paso no pudo trabajar, el paso **falla** y enseña
  las últimas líneas de su log. Un aviso (`::warning::`) no basta: nadie lee los
  avisos de un job verde.
- **Regla.** Las listas de dependencias no se escriben a mano: se **deducen**.
  `instalar.sh` copia ahora todo `.py` de `scripts/enjambre/` que no sea prueba.
  Una lista a mano se queda corta el día que alguien añade un módulo, y no avisa.

### 12.2 Alcance parcial: se integra lo verde y lo que falta sale como tarea

El desatascador rechazaba toda rama con «alcance incompleto» a los 6 minutos.
Coste de una sola noche, con las **cuatro puertas en verde** y la revisión sin
pegas en los tres casos:

| tarea | trabajo del agente | alcance |
|---|---|---|
| NE1c | 3 672 s | faltaba 1 de 3 archivos |
| R6b  | 2 920 s | faltaban 2 de 6 |
| R7b  | 2 882 s | faltaban 4 de 9 |

Dos horas y media de trabajo útil a la basura para volver a pedirlo entero — y
el reintento vuelve a fallar igual, porque el problema no era el agente: era
pedir 6 o 9 archivos en una tarea. Política nueva (`clasificar_puertas`):

- revisión **bloqueante** → rechazar (hay un defecto de verdad).
- **no tocó ninguno** de sus archivos → rechazar (hizo otra cosa).
- **tocó algunos pero no todos** → aprobar, integrar lo verde, y lo que falta
  sale como tarea `<id>s` con SOLO esos archivos y el sha de lo ya integrado.
- verde y completa → no se toca: la decide una persona.

### 12.3 Una tarea = un archivo cuando no hay nadie que apruebe

En la nube no hay revisor humano: solo sobrevive lo que pasa las cuatro puertas
solo. **Las tareas que se reparten a la nube llevan UN archivo.** Las de 3, 6 y
9 archivos son las que fallan, y fallan tarde, después de 40-60 min de agente.
El encargo lleva escrito que no hay revisor y que el agente compruebe su propio
`npx tsc --noEmit` antes de terminar.

### 12.4 Un test que vigila nombres no vigila nada

`test_aprobacion_y_congelado.py` comprobaba el **texto fuente** del guardia
(`"marcar(pid)" in src`, `"marcado == pid" in src`). Al reescribir el guardia se
quedó en rojo sin que nada estuviera mal, y como esas pruebas son de estilo
pytest, `unittest discover` no las corría: rojas y mudas a la vez. Reescritas
contra la **conducta** (`decidir(...)`). Las puertas de Python son dos y
distintas: `scripts/puente/` con `unittest`, `scripts/enjambre/` con `pytest`.

## 13. La contabilidad del trabajo tiene que ser verdad (regla permanente · 2026-09-21)

Tres formas distintas de que el sistema creyera algo falso sobre su propio
trabajo. Las tres costaron horas y ninguna daba error.

### 13.1 Una dependencia que no existe no es una dependencia

`p318Jb` declaraba `depende: [p318I]` y **p318I no existe**: ni tarea, ni entrada
en progreso, ni en ninguna cola. El vigilante llamaba a `seleccionar_pendientes()`
**sin la hora**, y sin hora esa función no aparta las bloqueadas por dependencias
abiertas ni aplica el orden por importancia: devolvía la lista cruda con esa tarea
imposible a la cabeza. Una ola cada tres minutos, 120 olas, 240 commits de ruido y
**cero trabajo entre las 04:00 y las 14:26**.

- **Regla.** Quien pida tareas al planificador le pasa la hora. Sin ella no hay ni
  prioridad ni filtro de bloqueadas, y eso no se nota: sale una lista, solo que es
  la lista equivocada.

### 13.2 Una ruta declarada que no existe condena a la tarea para siempre

Tres tareas (X6, M4, S5) declaraban archivos con rutas que no existen —
`src/app/(app)/instalar/page.tsx` cuando el archivo es `src/app/instalar/page.tsx`;
`src/components/messages/message-bubble.tsx` cuando es `.../messages/dm/...`. El
control de alcance mide contra lo declarado, así que una ruta mal escrita hace que
una tarea **terminada** parezca incompleta para siempre, y el reintento vuelve a
fallar igual.

- **Regla.** Antes de dar una tarea por incompleta por «alcance», se comprueba que
  sus rutas existan. Si la ruta está mal, lo que falta es corregir la tarea, no
  repetir el trabajo.
- **Corolario.** «Integrado» no es «aplicado»: `acompanante-personalidad.tsx` tenía
  176 líneas en main y **nadie lo importaba**. Código muerto cuenta como no hecho.

### 13.3 Un verificador que da falsas alarmas deja de leerse

La publicación de las 20:30 dijo «95 de 98 verificados; 8c3fce00, 19244c9d,
b1c0fb5e no están aplicados». Los tres eran falsos: RN7 y RN1 **sí** estaban en
origin/main (se preguntó por la copia local de la rama remota sin refrescarla tras
el push) y 8c3fce00 **no existe** como objeto en el repositorio.

- **Regla.** Se refresca la referencia remota antes de juzgar si algo llegó.
- **Regla.** Lo que no se puede juzgar se dice tal cual. Un sha desconocido no es
  trabajo pendiente; contarlo como tal es la misma enfermedad que el job verde que
  no hizo nada, del revés.

### 13.4 La nube no puede juzgar dependencias

Run 35568545557: de seis tareas, **cuatro** bloqueadas por dependencias que allí no
existían (AG2→AG1, W2→W1, RN6→RN5, L9→L8), y RN5 se estaba integrando en la Mac en
ese mismo momento. La nube hace checkout de `origin/main` y ahí se queda: no ve el
trabajo vivo. **A la nube solo van tareas sin `depende`**, además de la regla de un
archivo de §12.3.

## 14. Crédito de Claude en la nube: 250 $ que vencen (regla permanente · 2026-09-27)

Alex tiene **«Créditos de sesiones en la nube»** en claude.ai → Ajustes → Uso: **250 $** que se
aplican solos a las sesiones de Claude en la nube y **vencen el 5 de noviembre de 2026 a la 1:59
a.m. (GMT-6)**. Al usarse o vencer vuelve el uso normal del plan (límites semanales que se
restablecen el sábado a las 4:00 a.m.). **No es Google Cloud ni sirve de servidor**: una sesión
en la nube es efímera, se apaga al quedar inactiva y no abre puertos, así que **no sustituye a
Oracle** para la capa nube de Astraura ni para la sincronización 24/7.

Cómo se aprovecha, en este orden:

1. **Sesiones en la nube cortas para lo que Claude hace bien:** supervisar el enjambre, aprobar
   diffs, compilar (`next build` en el contenedor, que la Mac no aguanta) y verificar en
   localhost. El código lo sigue escribiendo el enjambre gratuito.
2. **Director en la nube programado** (tarea programada «Director en la nube», cada 8 h): una
   sesión corta que lee el relevo, relanza lo que se atascó, aprueba lo verde y deja nota. Pide
   «Requerir esta computadora» en la app de escritorio para llegar a la Mac.
3. **Ritmo ideal ≈ 6,4 $/día** (250 $ / 39 días). Si a dos semanas del vencimiento queda más de
   la mitad, se usa más; si baja del 25 %, se cuida.
4. **Nada de sesiones eternas:** el contexto largo es lo que más gasta (medido el 27-09: una sola
   sesión releyó 750 M tokens de caché). Pasados ~200 M, relevo y sesión nueva.

Medidor: **«Crédito Claude nube»** en el pulso de trabajo de Genesis (`src/lib/mando/credito-claude.ts`,
`case "credito-claude"` en `medidores.ts`). No hay API, así que el saldo es el DECLARADO:
`python3 scripts/puente/credito_claude_nube.py declarar --restante <USD> [--semanal-todos <%>]`
(archivo `~/.starseed/credito-claude-nube.json`, chmod 600, fuera del repo). Cada sesión en la
nube puede dejar su consumo (solo tokens) con `credito_claude_nube.py uso > uso.json` y, en la Mac,
`credito_claude_nube.py anotar uso.json`: el medidor avisa de las sesiones demasiado largas.

## 15. Consumo de bases de datos: presupuesto diario, freno y medidor (2026-09-29)

**Por qué.** El proyecto Supabase del OS (`nxstilnyidvkqeosofuh`) quedó bloqueado por exceder la
salida gratuita (egress, 5 GB/ciclo) el 28-09 22:00 UTC, tres días después de volver a usarse:
pestañas del OS en la Mac pidiendo `/auth/v1/user`, `os_mesh_relay`, `neuron_devices`… sin parar
(picos de 27.000–33.000 peticiones/hora) y una publicación de Realtime con 107 tablas. Alex: «ya
no pueden haber errores de ese tipo que consuman los créditos» y «en Supabase agrega límites de
gastos diarios si es posible». **Dicho con honestidad: el plan gratuito de Supabase NO tiene
límite de gasto diario ni de tráfico por día. Los límites de esta sección son NUESTROS**, y se
hacen cumplir en tres capas (contrato «consumo», agentes G1/G2/G3):

1. **Cliente** (G1, `src/lib/consumo/*`): cortacircuitos ante 402, cubo de fichas por pestaña,
   presupuesto por dispositivo, pestaña líder y lectura del freno remoto `os_freno`.
2. **Vigía diaria** (G3, `scripts/puente/vigia_consumo.py`, cada 15 min desde el director de
   orquestación; cero tráfico del proyecto: lee la API de REGISTROS de gestión):
   - Por día UTC: peticiones (edge_logs) y **salida estimada**: `content-length` cuando la
     respuesta lo trae + media de lo medido de esa ruta × las que no; sin ninguna medida, un
     tamaño típico por tipo de ruta; errores 250 B. Realtime **estimado** = escrituras REST ×
     3 suscriptores × 800 B (los registros de Realtime no cuentan mensajes; se anotan aparte).
     Es una estimación y se dice así en el medidor (qué % fue medido).
   - Historial de 45 días en `~/.starseed/consumo-historial.json`; el día anterior se relee
     entero una vez al cambiar de día.
   - Presupuestos en `~/.starseed/presupuestos.json` (se crea solo; Genesis lo edita):
     `supabase_peticiones_dia` 25.000 · `supabase_mb_dia` 150 · `supabase_mb_ciclo` 5120 ·
     `ciclo_inicio` (fecha de inicio del ciclo de facturación; null = se supone el primer día
     medido) · `jev_usd_dia` 0,05 · `openrouter_usd_min_saldo` 2.
   - **70 %** del presupuesto (peticiones, MB del día o MB del ciclo, el mayor) → aviso al canal
     una vez al día. **100 %** → **freno remoto**: UNA escritura en `public.os_freno` (id=1:
     `activo`, `motivo`, `hasta` = próxima 00:00 UTC, `actualizado`) con la clave de servicio;
     los clientes frenan sus sondeos. A las 00:00 UTC (o si el día deja de superarlo) se apaga con
     otra escritura. Con 402 no se escribe nada (`restringido: true`).
   - **Detector de bucles**: una ruta > 1.500 peticiones/h o un agente (user-agent) + ruta > 800/h
     → «BUCLE · ruta · n/h desde «agente»» al canal (como mucho cada 3 h por bucle) y queda como
     «último bucle detectado» en Genesis. Rutas y agentes van saneados: sin ids ni nada que
     parezca una clave.
   - **Nunca en bucle**: si falla la API de registros, la vuelta se corta; un fallo al escribir
     el freno espera 1 h; «tabla inexistente» (migración `20260929090000_os_freno.sql` sin
     aplicar) avisa una vez y no se reintenta hasta el día siguiente. `--seco` mide sin escribir
     el freno ni avisar.
3. **Topes del servidor** (G3, `scripts/puente/limites_supabase.py`, a mano y una vez; idempotente):
   por la API de gestión con `SUPABASE_ACCESS_TOKEN` + `SUPABASE_PROJECT_REF`: PostgREST
   `max_rows` = 1000; Auth `rate_limit_token_refresh` 60/5 min por IP, `verify` 15, `otp` 10/h,
   `anonymous_users` 10/h, `web3` 10/h; Realtime (si la API expone los campos) clientes 60,
   eventos 50/s, presencia 10/s, uniones 20/s, 50 KB/s. Solo BAJA valores, solo parchea campos
   que existen y solo imprime nombres y números (la respuesta trae secretos: nunca se imprime).
   Cambiar Realtime desconecta una vez a los clientes. Primero `--seco`:
   `python3 scripts/puente/limites_supabase.py --seco` y luego sin `--seco`.

**Medidor en Genesis: «Consumo y créditos»** (bajo el pulso de trabajo;
`src/components/mando/medidor-consumo.tsx`, `GET/POST /api/mando/consumo`, lector
`src/lib/mando/consumo.ts`, tipos `src/lib/mando/consumo-tipos.ts`). Una fila por medio con barra y
estado: Supabase (peticiones y MB de hoy contra el presupuesto, ciclo contra 5 GB con días
restantes si se conoce el inicio, estado ok · aviso · freno · restringido 402, 3 rutas que más
piden, 14 días, último bucle), Jev/OpenRouter (USD de hoy / techo, saldo / mínimo) y Claude nube
(restante declarado, fecha de la declaración, enlace y comando para actualizarlo). Los presupuestos
se editan ahí mismo (POST local, validado). Lee cada 60 s SOLO con la pestaña visible, y avisa si
la vigía lleva más de 45 min sin medir.

**Qué hacer cuando salta:** mirar las 3 rutas y el último bucle en el medidor → buscar quién sondea
esa ruta (`grep -rn "<tabla>" src/`) → frenarlo con `esLider()`/`frenoActivo()`/visibilidad (ver
contrato G2) → nunca subir el presupuesto para «hacer sitio» a un bucle.

### 15.1 CON1010 · «Pausa de consumo» con 8.000 peticiones: causas medidas y ritmo adaptativo (2026-10-10)

**Qué pasó.** El 10-10 el proyecto llegó a 25.022 peticiones a las 19:48 UTC (días normales: 1.000–4.000)
y el navegador integrado de la Mac (`localhost:9002`, todas las pestañas que abren los agentes para
verificar, que comparten aparato) pasó de 8.000 hacia las 12:00 UTC: desde ahí el aviso «Este
dispositivo usó su presupuesto de hoy». Medido por aparato (IP+agente, sin imprimir la IP) y por
consulta en la API de registros:

| Ruta (20 h) | n | Quién | Causa raíz | Arreglo |
|---|---|---|---|---|
| `neuron_devices` (50 filas con capacidades) | 3.083 | navegador | latido del puente de Hermione cada 20 s en CADA pestaña, también oculta | elige sobre la lista compartida `listNeurons()` (5 min, nada oculta); latido 60 s solo visible (`hermione-bridge.ts`, `hermione-autosync.ts`) |
| `rpc/merge_user_prefs` | 3.389 | navegador | respaldo de tableros cada 30 s con `savedAt: Date.now()` (nunca igual) | huella del contenido, registro por aparato, re-subida de seguridad ≤ 6 h (`dashboards-sync.ts`) |
| `auth/v1/user` | 2.492 | navegador | ~21 `getUser()` al cargar cada página + el eco `SIGNED_IN` de supabase-js al volver a la pestaña | `getUser()` compartido 60 s y sin ecos de la misma cuenta (`consumo/auth-ahorro.ts` en `utils/supabase/client.ts`) |
| `astraura_mesh_nodes` POST/GET | 3.313 / 551 | backend Astraura (curl) | `register_node` subía la fila propia en cada latido local de 30 s, saltándose el tope del 09-10 | parche `~/Documents/IA 1.58 bit/_starseed_consumo/` (latido 5 min, descubrir 5 min) — SIN APLICAR |
| `astraura_state` POST / GET `updated_at` | 1.464 / 1.133 | backend Astraura | 5 secciones ruidosas cada 2 min; cerebros preguntan a la nube cada 2 min | mismo parche (sección ≤ 1/15 min, cerebros 10 min) |
| `astraura_state?select=data` | 1.575 | servidores Node | `destinoNube()` releía lo publicado en cada resolución (cada 10 s sin nube) | caché de lo publicado 5 min (`astraura/destino-nube.ts`) |

**Ritmo adaptativo (nuevo, `src/lib/consumo/ritmo.ts`).** Antes de la pausa el aparato baja solo:
curva del día = presupuesto × (fracción del día + 3 h); nivel 1 (×2) por encima de la curva o > 1.000
en la hora; nivel 2 (×4) ≥ 85 %, ≥ 1,5× la curva o > 2.000 en la hora; nivel 3 = pausa. Los bucles de
`bucle-fondo.ts` multiplican su intervalo (salvo `esencial: true`) y el cubo de fichas rellena más
despacio las lecturas no esenciales. Escribir, Auth y `senalEsencial()` nunca esperan. El registro del
día (`starseed.supabase.dia.v1`) guarda ahora también la hora en curso y las 15 rutas que más gastan,
compartidas por las pestañas; el aviso dice cuál gastó más y qué hace el OS, y en nivel 2 avisa ANTES
de la pausa («Modo ahorro de consumo»).

**Regla nueva.** Un sondeo que sube un valor con marca de tiempo (`savedAt`, `updated_at`, `visto`)
nunca se considera «igual»: la huella va sobre el CONTENIDO y la fecha solo cambia cuando cambia el
contenido. Y ningún oyente de `onAuthStateChange` relanza su arranque por un `SIGNED_IN` de la misma
cuenta: lo filtra `auth-ahorro.ts`, pero el código nuevo debe arrancar «al cambiar la cuenta», no «a
cada evento».

## 16. Sueños profundos: flota gratuita que lee, Claude que verifica (2026-09-29)

**Qué es.** Una sesión de sueños analiza cada área de StarSeed OS (las 11 de `areas.ts` + mando,
dashboards, gobernanza) con seis lentes (arquitectura-deuda, ux-accesibilidad-diseno,
rendimiento-consumo, seguridad-privacidad **privada**, pruebas-fiabilidad, coherencia-triada). SOP:
`architecture/suenos-profundos.md`.

**Reparto de coste (regla).** Leer y escribir los informes = tareas `tipo: "analisis"` del
orquestador único con la flota GRATUITA (`scripts/enjambre/analista.py`: lectura compartida por
área → síntesis por lente → contraste por otro proveedor; OpenRouter solo `:free`). Claude
(sesiones en la nube del crédito de 250 $, §14, y la interactiva) solo DIRIGE, VERIFICA y
CONSOLIDA, siempre por la terminal de la Mac y por localhost:9002. Jev aconseja
accionable/prioridad en la consolidación (local primero, techo diario, lo privado solo en local).

**Estado nuevo `informe`**: el sueño terminó bien sin código que integrar. Es terminal en el
orquestador, el vigilante, el reconciliador y Genesis, y **nunca** cuenta como «sin_cambios».
El vigilante no coge ninguna `cola-suenos-*` (ni la de la sesión ni la propuesta).

**Desplegar y lanzar en la Mac:**
```bash
cd ~/Documents/starseed-os-main
bash scripts/enjambre/instalar.sh && bash scripts/enjambre/instalar.sh --comprobar   # orquestador + analista.py
python3 scripts/puente/reconstruir_mando.py --una-vez                                # panel y /api/mando/suenos
python3 scripts/puente/suenos.py plan --horas 4 && python3 scripts/puente/suenos.py lanzar --horas 4
python3 scripts/puente/suenos.py estado        # o http://localhost:9002/genesis?pestana=procesos → «Sueños profundos»
curl -s -X POST http://localhost:9002/api/mando/suenos -H 'Content-Type: application/json' -d '{"accion":"lanzar","horas":4}'
```
**Supervisar (cada hora, tarea programada con «Requerir esta computadora»):** el bloque de
`scripts/puente/supervisor_suenos.md` — salud → desatascar → verificar 3-6 informes abriendo el
código citado (`suenos.py por-verificar`, `suenos.py veredicto … --por claude-<modelo>`) →
`suenos.py consolidar` cuando todo esté verificado (INFORME.md + `olas/cola-suenos-propuesta-<fecha>.json`,
que NO se lanza: se abre en el Diseñador). Tope del supervisor: ≤ 25 min y ≤ 6 informes por pasada.

**Lección de la primera sesión real (2026-09-29, 4 informes en 151 min).** Tres causas, las tres
arregladas: (1) ids muertos (403/404) reintentados en cada ronda de cada sueño → ahora la salud es
de la SESIÓN y un 403/404/410 saca el modelo al primer intento; (2) respuestas buenas rechazadas
(razonamiento antes del JSON, JSON cortado por max_tokens) → `extraer_json` robusto que rescata lo
completo y modo JSON donde se sabe; (3) una pausa GLOBAL de 104 s entre llamadas y una lista fija
de 8 modelos → sin pausa (el ritmo es el cupo por minuto de cada proveedor), flota VIVA sacada del
informe de pasarelas + rotación + revisores, y reparto por turnos entre todos. De paso, «dictionary
changed size during iteration» (progreso y latidos tocados por cinco hilos) → RLock y copias atómicas.
Regla: **una flota gratuita se reparte por turnos entre TODOS los proveedores vivos; nunca una lista fija.**

## 16bis. Redactor de la síntesis diaria: orden de modelos gratuitos (SIN1116 · 2026-11-21)

El redactor del agente nativo de síntesis (`scripts/puente/agente_sintesis.py`) usa el enrutador gratuito con **modelos nombrados que funcionan hoy**, en este orden exacto:

1. `gemini-flash-lite` (Google Gemini, clave `GEMINI_API_KEY`)
2. NIM `minimax-m3.1-flash` (NVIDIA NIM, clave `NVIDIA_API_KEY` / `NVIDIA_SHARED_KEY`)
3. `nemotron-3.5-lightning` (NVIDIA NIM, misma clave)

Con espera y presupuesto por modelo; nunca un modelo fijo que no exista en el catálogo vivo. Claves leídas por `entorno.leer_clave()` (acepta `export VAR=…`, `VAR=…` y comillas). Respaldo del A1 a las 08:30 usa NotebookLM (investigación profunda, informe completo, 9 formatos) y no sigue este orden.

## 17. Protocolo común de los agentes: un mismo contexto y Jev en todos (regla permanente · 2026-09-30)

**Qué pidió Alex.** «Que se usen más las habilidades, herramientas y conectores de Genesis,
como el uso de Jev en todos los agentes y subagentes, con el mismo workflow y contextos de memorias y
entendimientos completos y las mejores decisiones.» SOP: `architecture/protocolo-comun-agentes.md`.

**Regla.** Todo agente carga **el mismo contexto de su rol** y decide la duda por **la misma puerta**:
- `python3 scripts/puente/contexto_agente.py --rol escritor|revisor|analista|supervisor|subagente
  [--area X] [--tarea "…"] [--max N]`: reglas permanentes con su fuente, protocolo Jev, herramientas
  con su orden exacta, área (areas.ts) y relevo. Lo reciben solos el escritor (`contexto_inteligente`,
  2.200 compacto), el revisor (`revisar`, 900) y el analista (síntesis, 1.400); el supervisor y los
  subagentes lo piden como primera orden.
- `python3 scripts/puente/decidir.py si-no|elegir|puntuar --estado … --pregunta … --regla … --quien …`:
  Jev (BitNet local → Laya → OpenRouter con techo) con la regla de quien pregunta como respaldo.
  Umbral 0,8 para seguirle; puede vetar, nunca convierte un «no» en «sí»; si calla, manda la regla.
  Cada consulta es una **experiencia** con `quien`; `decidir.py confirmar <exp> --acierto si|no` cierra
  el ciclo (calibración y aprendizaje colectivo). `decidir.py uso`: gasto del día frente al techo.

**Dónde decide ya** (además de la tabla de la §9): triaje de las observaciones de cada sueño y
elección de modelo en su síntesis/contraste (`analista.py`), qué modelo reintenta una tarea de código
que ya falló, aceptar «sin cambios» tras 2 intentos de proveedores distintos solo con p ≥ 0,85 y qué
revisor va primero sin «último que respondió» (`consejo_enjambre.py`), y la segunda opinión anotada del
supervisor Claude al relanzar y en cada hallazgo (`supervisor_suenos.md`). Los fallos de PROVEEDOR
(429, 5xx, retirado) siguen en la regla: la señal es inequívoca.

**Coste.** ≤ 10 llamadas por sueño (≈ $0,0001 cada una por OpenRouter; gratis en local): una sesión de
84 sueños cabe de sobra en 0,20 $/día. Con el motor local congelado (enjambre escribiendo) Jev es
OpenRouter con techo o nada; tras 3 silencios seguidos los sueños no preguntan en 10 min.


## 18. Rotación por mérito, nada de pago por defecto y la nube sin modelo clavado (regla permanente · 2026-10-03)

Medido en `progreso.json` (736 tareas, 15-09 → 03-10), integradas/fallidas por escritor:
nvidia/moonshotai/kimi-k3 **115/9** (37 desde el 20-09), nvidia/deepseek-v4-flash 72/3,
google/gemini-3.6-flash **57/10** (52 recientes), codex/gpt-5.6-sol 39/4 (suscripción),
nvidia/deepseek-v4-pro 39/6, tokenrouter/glm-5.3 15/1 … y apinex **2/1 tras 313 eventos de
intentos**, llm7 caído desde el 09-09. La rotación por hash del id ponía a la cabeza, una de cada
tres veces, un modelo que casi nunca escribe, y cada intento fallido cuesta 12-25 min de la tarea.

- **Mérito** (`orden_por_merito` en `starseed-enjambre.py`): cota inferior de Wilson de la tasa de
  acierto POR INTENTO (un fallo es un estado malo con ese modelo o cada aparición en
  `modelos_fallidos`; así cuentan también los cuelgues). Medido así: gemini-3.6-flash 57/88,
  kimi-k3 115/251, deepseek-v4-flash 72/155. La cota y no la tasa simple porque con
  (aciertos+1)/(intentos+2) llm7 —2 de 2— encabezaba a gemini. La carga se reparte entre los
  `STARSEED_MERITO_CABEZA` (3) mejores; un modelo sin historia vale 0,3 (por delante de los que
  casi nunca escriben). Tras un fallo, Jev sigue eligiendo entre los sanos (§17).
- **Nada que cobre por token** sin permiso: `xai`, `deepseek` directo, `anthropic` y `openai` salen
  de la rotación salvo `STARSEED_PAGO=1` (sus claves viven en `~/.hermes/.env` para Hermes, y el
  orquestador las lee). Codex se queda: va por suscripción y cupo, no por token.
- **La nube (GitHub Actions) ya no recibe un modelo clavado.** `repartir_nube.MODELO_NUBE` era
  `llm7/minimax-m2.7` —caído— y cada tarea de la nube gastaba su primer intento en él (6+ min en
  el run 36712114201). Vacío: la nube rota entre la cabeza de `MODELOS` (gemini-3.6-flash, kimi-k3,
  deepseek-v4-pro), que se reordenó con estos datos porque allí no hay `progreso.json`.
- **Lo privado no sale de la Mac**: `repartir_nube.es_privada()` (tarea con `privado: true` o prompt
  «🔒 PRIVADO») — SP09294 se había mandado a la nube tres veces.
- **Un modelo que pide suscripción sale solo** (2026-10-03): apinex pasó sus `free/` a pago y
  opencode contesta «available only with a subscription» en 1-2 s. `exige_pago()` lo lee en la
  línea de error de la API (no en la salida de una herramienta) y `apartar_si_pide_pago()` lo
  saca de la corrida sin gastar intento y baja su mérito; antes Jev lo elegía para reintentar.
- **Ni un proceso huérfano** (2026-10-03, tras reiniciar la Mac): el LSP de opencode (`tsserver`
  ~2 GB) sobrevivía a su motor cuando este acababa bien; `recoger_grupo()` mata el grupo al
  terminar. Y la build del reconstructor **cede a mitad** si el enjambre arranca después de ella
  (`RC_CEDIDA`): el freno de máquina se mira también durante, no solo al empezar.

Quién gasta qué (para el informe de uso): el enjambre escribe con APIs gratuitas (NIM, Gemini AI
Studio, xKiro, tokenrouter, OpenRouter `:free`, Groq solo revisor) y Codex por suscripción; Jev
gasta céntimos de OpenRouter con techo 0,20 $/día (`decidir.py uso`); el crédito de Claude solo lo
gastan las sesiones de Claude (esta y las tareas programadas, §14); GitHub Actions es gratis en el
repo público. Los directores en Python y los vigilantes no gastan nada.

## 19. Ramas de la nube y ramas reutilizadas: al día, revisadas y archivadas (regla permanente · 2026-10-06)

- **Al día con main antes de escribir** (`poner_al_dia` en `starseed-enjambre.py`): `worktree()` reutiliza `ola/<id>`; ahora,
  antes de escribir y de las puertas, se guarda lo pendiente, rebase sobre main y, si choca, el intento viejo se archiva en
  `refs/archivo/ola/<id>/<sello>` y el agente arranca desde main con la lista de archivos que tocaba en su contexto. Medido:
  la ola auto-1005-211229 integró 0 de 12 por ramas de 162–571 commits de atraso.
- **El orquestador instalado no se queda atrás**: `lanzar-enjambre.sh` corre `instalar.sh` antes de lanzar si el repo trae una
  versión versionada, más nueva y que parsea (si la instalada es más nueva, avisa y la respeta).
- **Revisión de las superadas** (`revisar_ramas_nube.py`, en cada `traer_nube.py revisar --aplicar`): casos de prueba nuevos
  frente a main → regla (≥ 3 → rescatar) → Jev (`dominio=ramas-nube`, solo veta perder con p ≥ 0,8) → tarea `RT<id>` en
  `cola-rescate-nube.json`; archivo verificado (`refs/archivo/…` + `starseed_memory_root/archivo/ramas-nube-<fecha>.bundle`),
  aprendizaje en `starseed_memory_root/archivo/aprendizaje-ramas-nube.jsonl` y borrado con `--force-with-lease`.
  Lecciones y la revisión del 2026-10-06 (72 ramas → 18 tareas): `memory/aprendizaje-ramas-nube.md`.

## 20. Capacidad: escritores medidos y la tanda de la Mac que cede (regla permanente · 2026-10-10, CAP1010)

Alex: «¿por qué solo hay 6 agentes en curso? ¿es posible más, en más medios, con más tareas?».
Medido a las 15:05 (hora de la Mac): 34 listas y 75 en cadena; Mac 3 de 3 (tope del gobernador con
8 GB, swap 7,5 de 8 GB); la nube «2 jobs en marcha = su tope»; el A1 de Oracle sin un solo agente.
Lo que de verdad pasaba, con números:

- **Los dos jobs de la nube eran fantasma.** `buscar_capacidad.py` contaba 32 elegibles y «lanzo 2
  jobs»; el reparto en segundo plano (`repartir-a-nube.py`) daba «0 tareas» porque deja en la Mac
  TODO lo que está en su tanda viva (118 tareas, regla RM6b), y los dos jobs pedidos se contaban
  «en camino» 5 minutos sin existir. Y el A1 recibía «no hay atraso» por el mismo filtro.
  **Arreglo:** la tanda de la Mac **cede** (`repartir_nube.cedibles_de_la_tanda`): la Mac se guarda
  sus `tope × 2` listas siguientes (en su orden de prioridad) y cede las demás que ninguna tarea
  viva espera (`esperadas_por_otras`). El reparto (`repartir-a-nube.py --ceder`, que usa el botón) y
  el A1 (`oracle_nodo.lanzar`, por defecto) aplican el MISMO filtro que el botón cuenta
  (`reunir_nube`), así que el plan y el reparto ya no discrepan. Lo cedido recibe la orden
  `soltar` en `olas/control-<cola>.json` (el mismo mecanismo de «Reasignar → otro servidor») SOLO
  cuando el run ya existe. El «en camino» es lo que salió de verdad; si un despliegue no sale, el
  botón dice «salieron 0 de 2 job(s) · <motivo>».
- **El tope de jobs ya no es un 2 fijo** (`tope_runs_nube`): manda el más bajo de tres límites, y es
  el que se dice — el trabajo (1 job por cada 6 tareas que la nube puede coger), los modelos (2 jobs
  por cada escritor VIVO cuya clave llega a la nube: google, nvidia, openrouter, xkiro) y el techo
  `STARSEED_NUBE_MAX_RUNS` (6; GitHub deja 20 jobs a la vez en un repo público Free). Sin escritor en
  la nube, 0 jobs y lo dice: freellmapi (127.0.0.1 de la Mac) y Codex (sesión de la Mac) no llegan
  allí, y Groq allí solo revisa.
- **NIM tenía escritores y la rotación no los veía.** Medido con opencode 1.18.33 en el A1 (edición
  real de un archivo; con contexto de tamaño real, metagenesis.md ~14k tokens): `nvidia/nvidia/nemotron-3-super-120b-a12b`
  ESCRIBE (23 s) y `nvidia/z-ai/glm-5.3` ESCRIBE (56 s); `gpt-oss-20b` contesta sin editar;
  `deepseek-v4.1-flash` no termina en 300 s; `kimi-k3` tarda 45 s en 16 tokens (saturado en NIM, no
  la Mac: desde la Mac nemotron contesta en 0,7 s). El id de nemotron en `MODELOS` estaba SIN la
  organización (`nvidia/nemotron-…` en vez de `nvidia/nvidia/nemotron-…`) y `validar_modelos` lo
  sacaba en cada arranque; `deepseek-v4-flash-0731` (410, fin de vida 2026-09-21) y
  `deepseek-v4-pro-0813` (fuera del catálogo) seguían en la rotación. La sonda de NIM era kimi-k3:
  ahora nemotron. El botón ya no da a un proveedor por muerto porque UN modelo sea lento
  (`FALLOS_DEL_MODELO`: «no contesta», 5xx → se prueba el siguiente).
- **Groq NO escribe (medido otra vez):** qwen3.8-27b «Request too large … ITPM 7000, Requested 7498»
  con la orden mínima (el sistema de opencode ya pasa de 7000) y gpt-oss-120b «'reasoning_content'
  is unsupported». Sigue de revisor. **En la nube ni eso**: el workflow escribe `~/.starseed/env` con
  `printf '%q'`, que escapa las comas, y `leer_env` partía «openai/gpt-oss-120b\» → 404 en cada run
  desde el 10-04. Arreglado en el lector (`valor_env`, deshace los escapes del shell); el workflow no
  se tocó (sus archivos están protegidos para las herramientas remotas: ver `para_alex` del informe).
- **Fuera con su motivo** (`buscar_capacidad.RETIRADOS`, el botón los enseña): **apinex** (402 «Free
  10M tokens used», el resto pide suscripción), **tokenrouter** (glm-5.3-free 503 sin canal; su único
  `:free` 403 por crédito 0), **GitHub Models** (retirado el 2026-07-30; su API contesta `200
  text/plain «OK»` a todo, con clave buena, mala o sin clave). Por ese «OK», la sonda de escritor ya
  no acepta un 200 que no sea una respuesta de chat (`sonda_escritor.es_respuesta_de_chat`).

**Regla:** antes de decir «el tope es N», que el número salga de `tope_runs_nube` con su motivo; y
antes de meter o sacar un escritor, una edición REAL con opencode y contexto de tamaño real (el
chat de 16 tokens no dice si escribe: gpt-oss-20b contesta en 0,6 s y no edita).

## 21. Relevo del carril de Claude: nada de lo que Claude reparte depende de su crédito (regla permanente · 2026-10-26, REL1026A)

Alex: «los directores y agentes dejaron de funcionar cuando terminó tu crédito, no funcionó el autoenrutamiento
inteligente de modelos para que sea independiente de Claude». Los directores en Python y el enjambre gratuito no
dependen de Claude; lo que se quedó sin dueño fue el trabajo que la sesión de Claude repartía a sus propios agentes
(Sonnet/Opus en el contenedor de Cowork): al llegar el límite de sesión murieron y nadie sabía que existía.

- **Antes de repartir**, la sesión de Claude anota cada tarea en el carril
  (`scripts/puente/relevo_carril_claude.py registrar --json …`) y da `latido` cada vez que trabaja.
- **La autocuración** (paso 9, cada pasada del vigía) releva sola si el latido pasa de 45 min o si `limites_claude.py`
  da sesión o semana ≥ 98 %: lo integrado se cierra, lo demás se escribe como `olas/cola-relevo-claude-*.json` con ids
  `<ID>-rc` y un aviso en el prompt (empezar desde main, NO APLICA si ya está, primera parte coherente si es grande).
  MetaGenesis la toma como cualquier cola; el revisor de bloqueadas divide lo de más de 3 archivos y `capacidad: alta`
  va al carril de alta capacidad. Aviso único en el Chat Director.
- **Al volver**, Claude lee `relevo_carril_claude.py estado`, no repite lo relevado y cierra lo suyo con `cerrar`.
- Lógica pura y pruebas: `relevo_carril_claude_logica.py`, `test_relevo_carril_claude.py`. Contexto: metagenesis.md, trampa 23.

## 22. Captura de Jev y prueba en sombra: medir antes de instalar (2026-11-10, MGM1110B)

Regla de Alex: depender menos de proveedores externos, **midiendo primero y quedándose solo con lo que mejora de verdad**. Análisis y números: `modelos-propios-metagenesis` (MGM1110A, §3.6 y §7). Esta sección es la fase 0 (captura) y la fase 1 (sombra). **Ningún modelo local decide nada todavía** y no se instala nada.

**Fase 0, la captura** (`scripts/puente/jev_captura.py`, enganchada en `jev.decidir` con un `try` y en `decidir.consultar`/`consultar_lote` solo para pasar el dominio y enlazar con la experiencia).
- Cada llamada a Jev que obtiene respuesta añade una línea a `~/.starseed/jev-captura/AAAA-MM-DD.jsonl`: id estable, hora UTC, quién pregunta, dominio, tipos, estratos, medio y modelo que contestaron, **estado y preguntas completos** (instrucciones y opciones), respuestas, confianza, ms y `truncado`. Las respuestas servidas de la caché de 6 h no se repiten (su decisión ya está).
- Directorio `0700`, archivos `0600`, **fuera del repo**. Claves y tokens se tachan antes de escribir (patrones de `decidir._SECRETOS` más algunos propios); cada línea se acota a 16 KB y lo dice.
- **Nunca rompe ni frena una decisión**: solo `open(O_APPEND)` + `write`, sin red y sin cerrojo; cualquier fallo se traga y se cuenta (`jev_captura.FALLOS` y `fallos.log`). Coste medido: ~0,09 ms por llamada.
- Rotación: 14 días y 200 MB como mucho, lo más viejo primero.
- Interruptor: `STARSEED_JEV_CAPTURA=0` (por defecto encendida). Bajo pruebas (unittest/pytest) no escribe en el directorio real.
- **Privacidad**: estos prompts pueden llevar mensajes privados de Alex (el puente de Telegram es el mayor llamador). La captura se queda en la máquina donde ocurrió la llamada: **nunca se commitea, sube, copia a informes, al buzón ni al Mando**. Del archivo solo salen contadores y métricas.
- Resumen: `python3 scripts/puente/jev_captura.py resumen [--json]` (totales por día, tipo y estrato, y si se alcanzó la meta: **≥ 1.000 llamadas con los 5 estratos** `noul:bloqueadas`, `noul:aprobacion`, `noul:produccion`, `choice:enjambre:escritor`, `choice:ramas-nube`; la lista está en `ESTRATOS_OBJETIVO`). El estrato es «tipo:dominio», con el dominio que pasa quien llama a `decidir.consultar` (o su nombre si no lo pasa).

**Fase 1, la sombra** (`scripts/puente/jev_sombra.py`, `python3 scripts/puente/jev_sombra.py [ejecutar|informe|auto]`).
- Repite la captura por los peldaños que ya existen, **sin devolver nada a los directores**: `needle` (Needle 3 por `POST /api/needle/decidir` del backend de Astraura), `laya` (`/v1/systemone`, el contrato de Jev) y `bitnet` (`jev_local`, :8790). Un peldaño solo cuenta si **contesta una pregunta de prueba**; si no, se salta y el informe lo dice. No instala ni descarga nada.
- Por decisión y peldaño: respuesta, confianza, latencia y memoria pico del proceso (muestreada). Métricas: acuerdo con el proveedor (misma opción, o probabilidad del mismo lado de 0,5), acuerdo con confianza ≥ 0,7 y qué parte de las decisiones cubre, mediana y p90, y acierto frente al desenlace real cuando se conoce.
- **Veredicto por peldaño** (umbrales en `jev_sombra.UMBRALES`, un solo sitio): «faltan datos» con < 1.000 llamadas repetidas o un estrato ausente; «se queda» con acuerdo ≥ 90 % en los casos confiables, cobertura ≥ 40 % y mediana ≤ 3 s; «se descarta» en lo demás.
- **Todo desacuerdo con «descartar»/«rechazar»** (en la respuesta de cualquiera o en la pregunta) va a la lista de revisión manual: solo ids y las dos respuestas.
- Buen vecino: `nice 10`; solo corre con la máquina libre (carga ≤ 3, sin `pesado.lock` vivo, que nunca toma, y sin conversación en vivo) y se detiene en cuanto deja de estarlo; reanuda en `~/.starseed/jev-sombra/progreso.jsonl` (solo ids y métricas, sin textos). `STARSEED_JEV_SOMBRA=0` la apaga.
- Salida: `~/.starseed/jev-sombra/AAAA-MM-DD/informe.md` y `resultado.json` (métricas solamente) y `ultimo.json`.
- Autónoma: `director-orquestacion.py` lanza `jev_sombra.py auto` cada hora; `auto` no hace nada hasta que la captura alcanza la meta. El Mando enseña en el panel de Jev «Captura de Jev: N de 1.000 · estratos X de 5» y, después de una sombra, el veredicto por peldaño.
- Estado medido el 2026-11-10 en la Mac: BitNet contesta; Laya devuelve 503 en `/v1/systemone` y Needle no tiene sus pesos (la descarga de la rueda `cactus_needle` da 404 en Hugging Face), así que hoy esos dos se saltarían. Arreglarlos es previo a que la sombra pueda medirlos.

**Quitarlo todo**: `STARSEED_JEV_CAPTURA=0` y `STARSEED_JEV_SOMBRA=0`, y borrar `~/.starseed/jev-captura` y `~/.starseed/jev-sombra`. No queda ningún otro estado.

## 23. Proveedores de modelos opcionales: abliteration.ai y el modelo privado del A1 (2026-11-16, MOD1116 · PROPUESTA hasta que Alex diga «sí»)

> Alex (2026-11-16): añadir abliteration.ai como proveedor para MetaGenesis «donde sea más útil», contando los créditos de la cuenta, y analizar un modelo privado siempre gratis en el A1. Análisis completo: `MOD1116-analisis.md`; tareas: `cola-modelos-1116.json`. Nada de esto está instalado ni encendido.

- **Qué es abliteration.ai (verificado 2026-11-16 en su documentación, sin llamar a la API).** API compatible con OpenAI (`POST /v1/chat/completions`), pago por saldo en dólares (`GET /v1/credits` → `total_credits`, `total_usage`). **No hay créditos diarios documentados**: la cuenta se cuenta por saldo y gasto del día medidos aquí. `abliterated-model` ($1 entrada / $3 salida por millón, 256K) **no declara su modelo base** ni si es fijo o enrutador; `abliterated-model-large-flash` (base DeepSeek V4.1-Flash-1017, 1M) sí lo declara.
- **Clave.** Solo el nombre `ABLITERATION_API_KEY`, en `~/.starseed/env` de la Mac, puesta por Alex. Al ser de pago NO viaja al A1 (`CLAVES_A1` en `oracle_nodo.py`) ni a la nube (`SECRETOS` en `nube-gh.py`) salvo decisión suya escrita aquí. Nunca en memorias, informes ni chat.
- **Dónde entra (apagado por defecto: `STARSEED_ABLITERATION=1` lo enciende).** Sueños profundos, síntesis diaria y último relevo de Hermes, siempre AL FINAL de la rotación; **nunca** como escritor ni revisor de código (los prompts de escritura pesan ~22.000 tokens y el proveedor es de pago: §18). Cuenta del día como Jev (§9): `STARSEED_ABLITERATION_DIA_USD` (defecto 0,50), margen mínimo de saldo 0,50 USD, lectura de menos de 6 h; pasado el tope se calla.
- **Modelo privado del A1.** Candidato: `huihui_ai/qwen3.5-abliterated:4B` (3,3 GB, Q4_K_M, Apache 2.0, contexto de trabajo 8K), solo en `127.0.0.1`, unidad con tope de memoria y `Nice=10`; la 9b (6,6 GB) solo bajo demanda y con el guardián de `main` parado. Medido en este A1 con la base 4B: ≈4,8 tokens/s escribiendo; la 9b se estima en 2-2,5 (aritmética, no medida). Sirve a sesiones de imaginación, síntesis y sueños (esperan minutos); **no** a Telegram, a bots ni a escritores. Existe como pasarela solo mientras el servicio responde.
- **Dos avisos permanentes.** (1) Un modelo sin rechazos ofrecido a agentes y bots de otras personas deja la moderación de la app y las reglas de salas públicas y menores como única salvaguarda: es una elección explícita por cuenta o página, nunca el valor por defecto en espacios públicos (coherente con `architecture/modelos-recomendados.md` §10, Decisión 1). (2) No se da más trabajo al modelo hasta medirlo en tareas de la fábrica (`medida_modelo_privado.py`): quitar los rechazos no añade capacidad.
- **Quitarlo todo.** Sin `STARSEED_ABLITERATION` y sin el servicio del A1 no queda nada activo; `deshacer` del guion del A1 apaga Ollama y retira su configuración sin borrar los pesos.

## 24. Almacenamiento distribuido: ningún medio único, nada se para por disco y limpiezas solo con visto bueno (regla permanente · 2026-11-25, ALM1125)

Lo pidió Alex varias veces; el 25-11 el enjambre estuvo 4 h a 0 agentes porque la Mac bajó de 10 GB y el guardián del disco **paró** en vez de desviar, mientras la Maggabox tenía 405 GB libres. Contrato: `architecture/almacenamiento-distribuido.md`.

1. **Ningún medio único para lo fundamental.** Código con historia, memorias y contextos, claves cifradas, versiones instalables y datos de cuentas viven al menos en dos medios distintos además de GitHub (Mac, Maggabox, Drive, A1). Cada neurona nodo tiene lo necesario para desarrollar; lo que no cabe en una va a las demás.
2. **Nada se para por disco: se desvía.** Si un medio baja de su umbral, el trabajo nuevo va a otro medio con sitio y lo pesado y menos fundamental se traslada (copia → SHA-256 en los dos lados → solo entonces se quita del origen). Parar el enjambre es el último recurso y se avisa al momento por el canal principal con Telegram.
3. **Borrar, solo con visto bueno.** Los directores proponen (qué, cuánto, por qué sobra, si se regenera, dónde hay otra copia); Alex aprueba; lo ejecuta la dirección presidente. Nunca se borra lo que no tiene otra copia ni nada de cuentas, claves o proyecto.
4. **Todo medido y explicado.** El medidor «Almacenamiento» enseña cada medio con libre, total, para qué es y lo que ocupa StarSeed en él (Mac, Maggabox, A1, Drive; recogido cada 10 min por el vigía de medidores).
5. **Revisión preventiva.** Una vez al día y siempre que un medio baje del 15 % libre, el revisor de almacenamiento mide y propone, antes de que algo falle.
6. **ssh a la Maggabox:** rutas expandidas (nunca `$HOME` literal sin shell) y `-o AddressFamily=inet` (`starseed-nodo-1.local` resuelve antes a una IPv6 de enlace local que no contesta: 8,5 s por llamada).
