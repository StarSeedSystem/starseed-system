# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

**Fecha:** 2026-12-18  
**Alcance:** Qué medios/herramientas usa de verdad MetaGenesis y cuáles se quedan abiertos sin uso, medido desde disco y registros de las últimas 48 h (sin tocar red de terceros ni claves).

---

## Resumen ejecutivo

| Medio / Herramienta | Estado real | Se usa | Qué lo frena | Qué hay que cablear |
|---|---|---|---|---|
| **Cloudroom** | Sonda completa, hilos reutilizables, máquinas propias (A1, Maggabox) | Parcial | Falta dispatch del enjambre a hilos Cloudroom y a máquinas propias | Conectar `medio_cloudroom` al orquestador como target de workers |
| **Google Colab** | Implementado como medio de proceso bajo demanda (MCP oficial) | No | No está en la rotación de writers del enjambre ni en `buscar_capacidad` | Añadir Colab como writer en `starseed-enjambre.py` y en `medios_disponibles.py` |
| **Oracle A1** | A1 RUNNING, nodo MetaGenesis vivo, consumo monitorizado | Parcial | El A1 corre su propio orquestador aislado; la Mac no le reparte tareas | Unificar colas: que `nube-gh.py` / orquestador Mac envíen a A1 vía `oracle_nodo.py` |
| **Maggabox** | Sonda SSH funcional, Debian 13, ~1.3 GB RAM, Node 22, acp-opencode | No | Detectada pero nunca usada como worker | Registrar Maggabox en `pool_agentes_locales.py` y darle tareas del enjambre |
| **GitHub Actions** | Workflow `enjambre-nube.yml` maduro, FreeLLMAPI en runner, 3 workers/job | Sí | Tope de jobs concurrentes (14) y reaperturas mal contadas (ya arreglado en CAP1025) | Verificar que `traer_nube.py` integra bien; nada crítico |
| **Antigravity (agy)** | CLI instalado, 3 modelos gratuitos Gemini, medidor de cuota | Sí | Cuota diaria se agota; fallback a claude-sonnet-5-5-medium | Nada urgente; rotación ya integra agy tras Codex |
| **Hermes** | Chat principal, Dream nocturno, skills de director, Telegram bridge | Sí | El skill `starseed-director` no está cableado al orquestador en vivo | Conectar skill Hermes → `starseed-puente` órdenes (aprobar, soltar, reasignar) |
| **Codex** | Writer en rotación (prefijo `codex/`), cupo ChatGPT, medidor `cupo_codex.py` | Sí | Cuota por ventana (3 h); se apaga solo con `STARSEED_CODEX_ESCRITOR=0` | Nada urgente; rotación ya lo pone al frente cuando hay cupo |
| **NotebookLM** | 9 formatos, sesión 20 min, agente síntesis lo usa para respaldo A1 08:30 | Parcial | Solo lo usa el agente síntesis; peticiones Telegram tipo `notebooklm` no llegan a ejecutarse | Cablear `hacer_notebooklm` en `peticiones_telegram.py` con clientes reales |
| **Flota gratuita (10 gateways)** | FreeLLMAPI local + 9 gateways remotos con claves en `~/.starseed/env` | Parcial | Rotación en `starseed-enjambre.py` no usa todos; algunos gateways sin salud verificada | Unificar en `FreeLLMAPI` del runner y Mac; salud cada 30 min en `renovador-pasarelas.py` |
| **Higgsfield** | CLI instalado, aprobación Maggasukha obligatoria, presupuesto por proyecto | No | Solo se dispara a mano por Telegram `/higgsfield`; no hay tareas del enjambre que lo usen | Crear writer `higgsfield` en orquestador (solo tareas con `aprobación: higgsfield`) |

---

## Detalle por medio

### 1. Cloudroom (`scripts/puente/medio_cloudroom.py`)

**Qué hay en disco:**
- Sonda completa: `status`, `cloud status`, `thread list --json`, `machine list --json`, `usage`
- Hilos reutilizables (idle/completed/error) → capacidad real aunque se agote el tope mensual (100 hilos/30 días)
- Máquinas propias: `starseed-a1` (ssh, ~1.6 GB), `starseed-maggabox` (acp-opencode, ~1.3 GB) — cuentan como hilos locales sin tope mensual
- Créditos: lectura real (`cloudroom_creditos_1208.py`)
- Gestión de app: abrir/cerrar, ayudante de launchd, acceso al Mac (off por defecto)
- Registro de hilos en `~/.starseed/cloudroom-hilos.json` (tarea, hilo, modelo, rama, harness, ola)

**Registros 48 h:** `~/.starseed/cloudroom-uso.json` muestra `creditos 151/1000`, `8 reutilizable(s)`, `tope mensual hasta 2026-12-24`, `2 tarea(s) hoy`.

**Qué lo frena:** El orquestador (`starseed-enjambre.py`) no tiene Cloudroom como target de workers. La sonda devuelve `usable` pero nadie le da trabajo.

**Qué cablear:**
1. Añadir `cloudroom` a `ESCRITORES_DISPONIBLES` en `starseed-enjambre.py` con harness `pi` / `acp-opencode`
2. Que `buscar_capacidad.py` cuente hilos reutilizables + máquinas propias como capacidad Cloudroom
3. `nube-gh.py lanzar` debe poder escribir colas para Cloudroom (rama `nube/cloudroom-<run>`)

---

### 2. Google Colab (`scripts/puente/medio_colab.py`)

**Qué hay en disco:**
- Cliente MCP oficial (`https://colaboratory.googleapis.com/mcp`) con JSON-RPC `tools/call`
- OAuth vía `gcloud auth application-default login` (ADC) + `COLAB_QUOTA_PROJECT`
- Detección de plan (free/pro/pro+), specs GPU elegibles (T4 primero), entornos abiertos
- Ejecución de trabajos sueltos: `create_runtime` → `create_session` → `execute_code` → `delete_session` → `delete_runtime` (siempre cierra)
- Prohibición de túneles (ngrok, ssh -R, cloudflared, etc.) verificada en código
- Trabajo largo en background con sondeo (`trabajo_largo`)

**Registros 48 h:** No hay `~/.starseed/colab-uso.json` ni `colab-trabajos.json` — nunca se ha lanzado un trabajo real.

**Qué lo frena:** `medios_disponibles.py` llama a `medio_colab_estado()` pero el resultado no alimenta `buscar_capacidad.py` ni el orquestador. No hay writer `colab` en `starseed-enjambre.py`.

**Qué cablear:**
1. Añadir writer `colab` en `starseed-enjambre.py` (usa `medio_colab.trabajo` con código que lanza el agente)
2. Registrar uso en `~/.starseed/colab-uso.json` (trabajos hoy, GPU usada, segundos)
3. `buscar_capacidad.py` debe sumar Colab como medio cuando `estado_medio() == usable`

---

### 3. Oracle A1 (`clasificar_oracle` en `medios_disponibles.py`)

**Qué hay en disco:**
- `~/.starseed/oracle.json`: vinculada, región, instancias, nodo MetaGenesis
- `~/.starseed/oracle-consumo.json`: medidor cada 30 min (gasto, margen CPU/RAM, riesgo reclamación A1)
- A1 RUNNING, nodo vivo (latido < 45 min), guardián de main verde
- Capacidad: 2 OCPU · 12 GB · 2 micro 1 GB · 10 TB/mes

**Registros 48 h:** `oracle-consumo.json` muestra `freno: false`, `margen: {cpu_libre_pct: "87,5", mem_libre_gb: "9,2"}`, `reclamacion.riesgo: false`.

**Qué lo frena:** El A1 corre `oracle_nodo.py` (su propio orquestador) que lee colas locales. La Mac no le envía tareas; `nube-gh.py` solo dispara GitHub Actions. Dos orquestadores paralelos sin cola unificada.

**Qué cablear:**
1. `nube-gh.py lanzar` debe aceptar `--target oracle` y escribir cola en `enjambre/colas/cola-oracle-<fecha>.json`
2. `oracle_nodo.py` debe leer esa cola (pull desde GitHub o push vía `oracle_nodo.py recibir`)
3. `traer_nube.py` ya rescata ramas `nube/*`; añadir `nube/oracle-<run>` al mismo flujo

---

### 4. Maggabox (`sonda_maggabox.py` + `clasificar_maggabox`)

**Qué hay en disco:**
- SSH a `starseed-nodo-1.local` con clave `~/.ssh/starseed_nodo1`
- Sonda devuelve: `discoLibreGb`, `ramLibreMb`, `cpu`, `contenedores` (Podman rootless falta por sudo)
- Registrado en Cloudroom como máquina propia `starseed-maggabox` (harness `acp-opencode`)

**Registros 48 h:** Sonda devuelve `listo` con disco > 0, CPU > 0, pero `contenedores: false`.

**Qué lo frena:** No está en `pool_agentes_locales.py` ni en la rotación de writers. Cloudroom la ve como hilo local pero el orquestador no le da trabajo directo.

**Qué cablear:**
1. Añadir Maggabox a `pool_agentes_locales.py` (capacidad: 1 worker opencode, Node 22, ~1.3 GB RAM)
2. `buscar_capacidad.py` debe contarla como medio local cuando SSH responde
3. Tareas pesadas (build nativo, render vídeo) → Maggabox vía `pool_agentes_locales.enviar`

---

### 5. GitHub Actions (`.github/workflows/enjambre-nube.yml`)

**Qué hay en disco:**
- Workflow maduro: `workflow_dispatch` con inputs `cola`, `trabajadores` (3), `minutos` (45)
- FreeLLMAPI en runner (claves de 8 proveedores), opencode 1.18.33 fijo
- Rama de entrega `nube/<run_id>`, ramas de tareas `nube-ola/<run>/ola/*`
- Tachado de claves en artefactos, subida de log/latidos/progreso (7 días)
- `nube-gh.py` gestiona secretos, lanza cola, trae ramas, repara

**Registros 48 h:** Runs recientes en verde con commits; `traer_nube.py` integra cada 30 min.

**Qué lo frena:** Nada crítico. El tope de 14 jobs concurrentes y reaperturas diarias (CAP1025) ya está arreglado.

**Qué cablear:** Verificar que `traer_nube.py rescatar` trae también ramas `nube/oracle-*` y `nube/cloudroom-*` cuando existan.

---

### 6. Antigravity CLI — `agy` (`clasificar_agy`)

**Qué hay en disco:**
- Binario `~/.local/bin/agy` con sesión Google de Alex
- Modelos: `gemini-3.8-flash-medium`, `gemini-4-neon-high`, `claude-sonnet-5-5-medium` (fallback)
- Medidor `~/.starseed/agy-medidor.json` con `pausado_hasta` por cuota
- Writer en orquestador: `escritor_agy` (prefijo `antigravity/` o `agy/`)

**Registros 48 h:** `agy-medidor.json` muestra modelos principales pausados por cuota tras medianoche; fallback activo.

**Qué lo frena:** Cuota diaria limitada; rotación ya lo pone tras Codex. Funciona como diseñó.

**Qué cablear:** Nada urgente.

---

### 7. Hermes (chat + skills + Dream)

**Qué hay en disco:**
- `scripts/hermes/skills/starseed-director/SKILL.md`: skill para dirigir enjambre desde chat Hermes
- `scripts/hermes/starseed-dream.sh`: cron diario ~07:00, escribe en `starseed_memory_root/logs/`
- `scripts/puente/sincronizar-ides.py`: reparte `PUENTE-DE-MANDO.md` a Codex, Hermes, Gemini, Cursor, Copilot
- Telegram bridge: `hermes send -t telegram:Maggasukha`

**Registros 48 h:** Dream diario en logs; `PUENTE-DE-MANDO.md` regenerado cada ola.

**Qué lo frena:** El skill `starseed-director` define acciones (`aprobar`, `soltar`, `reasignar`, `puertas`) pero **no están cableadas** a `starseed-puente` real. El director en Hermes no puede ejecutar órdenes; solo las describe.

**Qué cablear:**
1. En `starseed-director` skill, mapear cada acción a `bash starseed-puente <acción> <args>`
2. Añadir `starseed-puente` al PATH del entorno Hermes (ya está en `~/.local/bin`)
3. Probar: desde Hermes chat, `/aprobar TG1` → dispara `starseed-puente aprobar TG1`

---

### 8. Codex CLI (`starseed-enjambre.py` + `cupo_codex.py`)

**Qué hay en disco:**
- Writer con prefijo `codex/` (modelos `codex/gpt-5.6-sol`, etc.)
- Cupo por ventana (3 h) medido en `~/.starseed/codex-cupo.json`
- Interruptor `STARSEED_CODEX_ESCRITOR=0` para apagar
- Rotación: Codex al frente cuando hay cupo, luego agy, luego opencode

**Registros 48 h:** `codex-cupo.json` muestra agotado hasta próxima ventana; `STARSEED_CODEX_ESCRITOR=1`.

**Qué lo frena:** Cuota de ChatGPT; ya gestiona el orquestador (sale de rotación cuando agotado).

**Qué cablear:** Nada urgente.

---

### 9. NotebookLM (`peticiones_notebooklm.py` + `agente_sintesis.py`)

**Qué hay en disco:**
- 9 formatos obligatorios: infografía, audio podcast, vídeo, presentación, mapa mental, informe, cuestionario, tarjetas, tabla
- Cliente: `notebooklm` CLI (create, ask, generate, add-drive, add-source)
- Sesión: `auth refresh --verify` cada 20 min, `storage_state.buena-*` de respaldo
- Agente síntesis (`agente_sintesis.py`): lo usa para respaldo A1 a las 08:30 (investigación profunda, 9 formatos)
- Telegram bot: tipo `notebooklm` en peticiones, pero `hacer_notebooklm` lanza error «clientes reales no disponibles»

**Registros 48 h:** Síntesis diaria se genera (agente nativo + respaldo NotebookLM). Peticiones Telegram tipo `notebooklm` caen en «modo de encargo aún no tiene clientes».

**Qué lo frena:** `peticiones_telegram.py:946` lanza `RuntimeError` en `hacer_notebooklm` porque `peticiones_notebooklm.py` no expone clientes reales (solo funciones sueltas).

**Qué cablear:**
1. Exponer `ClienteNotebookLM` y `ClienteDrive` en `peticiones_notebooklm.py` (ya existen como clases internas)
2. En `hacer_notebooklm`, instanciar clientes reales y llamar `create` / `ask` / `generate` / `add-drive`
3. Registrar uso en `~/.starseed/notebooklm-uso.json` (formato, fuente, créditos estimados)

---

### 10. Flota gratuita (10 gateways)

**Qué hay en disco:**
| Gateway | Modelos clave | Estado | Archivo de estado |
|---|---|---|---|
| FreeLLMAPI (local) | Groq, NVIDIA, OpenRouter, xKiro, Gemini, Mistral, Cerebras, Cohere | En Mac y runner | `~/.starseed/freellmapi.db` |
| LLM7.io | gemma3:27b, codestral | Sin clave, ~30 req/min | `~/.starseed/llm7-uso.json` |
| abliteration.ai | Pago por saldo | Clave en env | `~/.starseed/abliteration-uso.json` |
| TokenRouter | z-ai/glm-5.3-free, nemotron-3-nano-omni-30b-a3b-reasoning:free | Clave en env | `pasarelas-informe.json` |
| AIHubMix | coding-glm-5.3-free, gemini-3.7-flash-free | Clave en env, 5 req/24h | `pasarelas-informe.json` |
| OpenCode Zen | glm-5.3-flash, deepseek-v4.1-flash, minimax-m3.1-flash, big-pickle | Config en `~/.config/opencode/opencode.json` | — |
| Experiential Labs | Jev/Clef Flash gratis, chat promos | Clave en env | `~/.starseed/explabs-promos.json` |
| Ollama A1 | qwen 4B privado | En A1, sin clave | `oracle.json` nodo vivo |
| NVIDIA NIM | minimax-m3.1-flash, nemotron-3.5-lightning | Clave `NVIDIA_API_KEY` en nube | — |
| Gemini Flash Lite | gemini-flash-lite | Clave `GEMINI_API_KEY` | — |

**Registros 48 h:** `pasarelas-informe.json` muestra TokenRouter `sin_canal`, AIHubMix `escribe`, FreeLLMAPI activo en runner.

**Qué lo frena:** La rotación en `starseed-enjambre.py` usa lista fija de escritores; no consulta `pasarelas-informe.json` para saber cuáles están vivos. FreeLLMAPI en Mac no arranca automáticamente (solo en runner).

**Qué cablear:**
1. `renovador-pasarelas.py` ya sonda cada gateway y escribe `pasarelas-informe.json`
2. Modificar `starseed-enjambre.py` para leer `pasarelas-informe.json` y construir `ESCRITORES_DISPONIBLES` dinámicamente
3. Arrancar FreeLLMAPI en Mac al iniciar servicios (`instalar-servicios.sh`)

---

### 11. Higgsfield (`higgsfield_aprobado.py` + Telegram)

**Qué hay en disco:**
- CLI `@higgsfield/cli` instalado vía `instalar_higgsfield.py`
- Cuenta producción `@maggasukha`, plan Plus, 1000 créditos/mes
- Aprobación obligatoria Maggasukha (`higgsfield_aprobado.py` verifica sesión + presupuesto)
- Presupuesto por proyecto (aviso 80%, parada 100%)
- Telegram: `/higgsfield`, `/higgsfield aprobar <id>`, `/higgsfield presupuesto <proyecto> <créditos>`
- Propuestas en `starseed_memory_root/produccion/higgsfield/propuestas.json`

**Registros 48 h:** `propuestas.json` vacío; no hay propuestas aprobadas ni generaciones.

**Qué lo frena:** Solo se dispara a mano por Telegram. No hay tareas del enjambre tipo `higgsfield` ni writer en orquestador.

**Qué cablear:**
1. Crear writer `higgsfield` en `starseed-enjambre.py` (solo para tareas con `aprobacion: "higgsfield"`)
2. Tarea tipo `higgsfield` → genera propuesta → espera aprobación → ejecuta `higgsfield generate` → devuelve resultado
3. Integrar con `higgsfield_aprobado.py` para verificación de sesión y presupuesto

---

## Conclusiones y prioridades

### Crítico (bloquea capacidad real)
1. **Cloudroom → orquestador**: Hilos reutilizables + máquinas propias (A1, Maggabox) detectados pero sin dispatch.
2. **Colab → orquestador**: Medio completo implementado pero invisible para el enjambre.
3. **Oracle A1 → cola unificada**: Dos orquestadores paralelos; unificar en una sola cola.

### Alto (capacidad infrautilizada)
4. **Maggabox → pool local**: Nodo Debian con opencode listo, solo falta registrar en `pool_agentes_locales.py`.
5. **FreeLLMAPI Mac → auto-arranque**: En runner funciona; en Mac no arranca con `instalar-servicios.sh`.
6. **Rotación dinámica de gateways**: Leer `pasarelas-informe.json` en vez de lista fija.

### Medio (funcionalidad incompleta)
7. **Hermes skill → starseed-puente**: Director en chat no puede ejecutar órdenes reales.
8. **NotebookLM clientes reales**: Peticiones Telegram tipo `notebooklm` fallan en `hacer_notebooklm`.
9. **Higgsfield writer**: Solo a mano por Telegram; integrar en enjambre con aprobación.

### Bajo (mejoras)
10. Verificar `traer_nube.py` rescata ramas `oracle-*` y `cloudroom-*`.
11. Documentar capacidad real de cada medio en `PUENTE-DE-MANDO.md` (ya lo hace `buscar_capacidad.py`).