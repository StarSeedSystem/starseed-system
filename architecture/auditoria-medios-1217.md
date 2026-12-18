# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

**Fecha:** 2026-12-18  
**Solicitante:** Maggasukha  
**Alcance:** Medición desde disco y registros de las últimas 48 h (sin tocar red de terceros ni claves)

---

## Resumen ejecutivo

MetaGenesis dispone de **10 medios de cómputo** instrumentados en `scripts/puente/medios_disponibles.py`. De ellos, **5 están operativos** (`listo`/`usable`), **3 requieren acción de Maggasukha** (`requiere_alex`: OAuth, login, secretos), y **2 no responden** (`no_disponible`: SSH falla, CLI no encontrado).

| Medio | Estado típico | Última actividad real (registros) | Qué lo frena | Qué hay que cablear |
|-------|---------------|----------------------------------|--------------|---------------------|
| **Esta Mac** (gobernador) | `listo` (3 agentes) | Continua (gobernador.json cada min) | RAM 8 GB → tope 3 agentes | Nada; ya cableado |
| **Cloudroom** | `usable` (hilos reutilizables + 2 máquinas propias) | `room-cli usage` muestra créditos 151/1000, 8 hilos reutilizables, tope mensual hasta 2026-12-24 | App cerrada por defecto; `decidir_usa` solo abre si hay trabajo cedible | 1) Auto-apertura por cola no vacía 2) Reutilización de hilos `idle` ya cableada 3) Máquinas propias (A1, Maggabox) ya registradas |
| **Google Colab** | `requiere_alex` (sin sesión Google con scope `colaboratory`) | Nunca usado como trabajador del enjambre | Medio de *trabajos sueltos*, no trabajador permanente; necesita `gcloud auth application-default login` con scope Colab | Cablear como medio de *tareas puntuales* (no enjambre): `cola-colab-trabajos.json` + selector en `buscar_capacidad.py` |
| **Oracle A1** | `usable` (vinculada, A1 RUNNING) | Nodo MetaGenesis en A1 no anuncia latido fresco en `medios.json` | Orquestador en A1 (`oracle_nodo.py`) no se anuncia por el bus; solo `oracle_nodo.py estado` lo sondea cada 30 min | 1) Hacer que el orquestador del A1 publique latido en `medios.json` 2) Cablear `ollama-a1` (qwen 4B) como modelo gratuito del enjambre |
| **Maggabox** | `no_disponible` (SSH falla / sonda devuelve ceros) | `sonda_maggabox.py` timeout 8 s; IPv6 local resuelve antes que IPv4 | SSH a `starseed-nodo-1.local` resuelve IPv6 link-local; `AddressFamily=inet` añadido pero inestable; Podman no instalado (sudo requiere a Maggasukha) | 1) Forzar IPv4 en `/etc/hosts` o SSH config 2) Instalar Podman rootless 3) Cachear `agentes_disponibles.txt` en la Maggabox |
| **GitHub Actions** | `usable` (auth OK, workflow presente, 6 secretos de proveedor) | 0 ejecuciones en marcha; última `completed` hace días | Secrets de proveedor presentes pero `nube-gh.py` no se lanza automáticamente; tope dinámico 6 jobs pero `tope_runs_nube` mide mal | 1) Autolanzar desde `buscar_capacidad.py` cuando Mac en tope 2) Arreglar `tope_runs_nube(vivos=)` 3) `traer_nube.py rescatar` ya cableado |
| **Antigravity (agy)** | `listo` (gemini-3.8-flash-medium, gemini-4-neon-high con cuota) | `agy-medidor.json` actualizado; modelos principales no pausados | Cuota diaria se agota → fallback a `claude-sonnet-5-5-medium` | Nada; ya cableado en `medios_disponibles.py` y enrutador |
| **Hermes** | `listo` (captura, control, registros, lanzador OK) | `hermes-capacidades.json` actualizado cada corrida | Permisos macOS (Grabación de pantalla, Accesibilidad, Automatización) ya concedidos | Nada; `hermes_capacidades.py comprobar` publica en Chat Director |
| **Codex** | `listo` (sin marca de agotamiento) | `cupo_codex.leer()` sin marca activa | Cuota por ventana (3 h aprox); se gestiona solo | Nada; `clasificar_codex` en `medios_disponibles.py` |
| **NotebookLM** | `usable` (sesión viva, CLI con cerrojo `fcntl`) | `peticiones_notebooklm.py` usado por síntesis diaria (SIN1116) | Solo en A1 (cuenta `google-alex`); `navegador_alta.py` renueva cookies cada 20 min | 1) Cablear como medio de *artefactos* (no enjambre) 2) `actividad_notebooklm_web.py` ya usa sesión del navegador propio |
| **Flota gratuita** (HF, LLM7, abliteration, TokenRouter, AIHubMix, Explabs, OpenCode Zen, Ollama-A1) | Mixto: `listo` (LLM7, OpenCode Zen), `usable` (TokenRouter sin canal, AIHubMix 5 req/24h), `requiere_alex` (HF sin PRO, abliteration sin clave) | `pasarelas-informe.json` (renovador-pasarelas.py cada 6 h); `explabs-promos.json` | HF: Docker gratis exige PRO (9 $/mes); TokenRouter: «no available channel» lado proveedor; AIHubMix: 5 req/24h | 1) Unificar en `renovador-pasarelas.py` (ya hace) 2) `buscar_capacidad.py` ya los expone como medios individuales |

---

## Detalle por medio

### 1. Cloudroom (`scripts/puente/medio_cloudroom.py`, `cloudroom_creditos_1208.py`, `cloudroom_lanzar.py`)

**Qué se usa de verdad:**
- `room-cli status` / `cloud status` / `thread count` / `usage` / `machine list`
- Hilos reutilizables (`idle`, `completed`, `error`) → capacidad real aunque tope mensual agotado (CLR1205C)
- Máquinas propias: `starseed-a1` (SSH, `acp-opencode`, ~1.6 GB libres) y `starseed-maggabox` (Node 22, `acp-opencode`, ~1.3 GB libres) — cuentan como hilos locales sin tope mensual
- Créditos reales: `usage --json` → `plan`, `credits`, `credits_limit`, `resets_at`, `extra_credits`
- Registro de hilos en `~/.starseed/cloudroom-hilos.json` (tarea, hilo, t, harness, modelo, rama, base, entorno, título, ola)

**Qué lo frena:**
- App cerrada por defecto (`decidir_usa` solo abre si `hay_trabajo=True` y caben tareas)
- `room-cli` timeout 45 s (doble reintento 90 s) con Mac cargada → enfriamiento 5 min «la Mac tardó»
- Tope mensual 100 hilos/30 días (plan gratis): HTTP 429 «You started 10 new cloud threads this month»
- Claves en la nube: solo `NVIDIA_API_KEY`, `XKIRO_API_KEY`, `DEEPAPI_API_KEY` (medido CLR1201Rs); sin `GEMINI_API_KEY` etc. los modelos de esos proveedores no caben

**Qué hay que cablear:**
1. **Auto-apertura por cola no vacía**: `buscar_capacidad.py` → `decidir_usa(aplicar=True, elegibles=...)` ya lo hace, pero `cloudroom` no se evalúa como medio «listo» si `ritmo.hoy <= 0` aunque haya hilos reutilizables. **Fix:** en `decidir_usa`, línea 419, ya está la excepción CLR1212As (`if not (reutilizables > 0 or maquinas_propias > 0)`), pero `uso["reutilizables"]` y `uso["maquinas_propias"]` solo se actualizan tras sonda con `leer_extra=True` (CLR1214A). **Acción:** que `buscar_capacidad.py` pase `leer_extra=True` al sondear Cloudroom.
2. **Reutilización de hilos `idle`**: ya cableada en `cloudroom_lanzar.py` (receta: `thread update` → `vm run` → `thread tell`). Verificar que `buscar_capacidad` la considera capacidad.
3. **Máquinas propias**: `_nombres_maquinas_propias` ya filtra `starseed-maggabox` y `ssh` no-Darwin. Falta que `buscar_capacidad` las cuente como agentes locales adicionales.

### 2. Google Colab (`scripts/puente/medio_colab.py`)

**Qué se usa de verdad:**
- MCP oficial `https://colaboratory.googleapis.com/mcp` (JSON-RPC `tools/call`)
- Credencial: `COLAB_ACCESS_TOKEN` o ADC (`gcloud auth application-default login` con scope `colaboratory`)
- Herramientas: `get_subscription`, `list_runtime_specs`, `list_runtimes`, `create_runtime`, `create_session`, `execute_code`, `delete_session`, `delete_runtime`
- `trabajo(codigo, gpu=True, tope_s=1800)` → ciclo completo **siempre cierra** entorno y sesión
- `trabajo_largo` para >30 min (sondea cada 60 s en segundo plano)

**Qué lo frena:**
- **No es trabajador del enjambre**: no mantiene SSH/túnel (plan gratis lo prohíbe). Es medio de *trabajos sueltos bajo demanda*.
- Sin sesión Google con scope `colaboratory` → `requiere_alex` con comando exacto `COMANDO_DUENO`
- Plan gratis: ≤12 h por entorno, GPU no garantizada (T4 si hay cupo)
- Patrones de túnel (ngrok, cloudflared, ssh -R, sshd, localtunnel) **rechazados antes de tocar nada** (`PATRONES_TUNEL`)

**Qué hay que cablear:**
1. **Cola de trabajos Colab**: `starseed_memory_root/olas/cola-colab-trabajos.json` con tareas tipo `{"id":"COLAB-...", "archivo":"deploy/colab/entrenar_x.py", "gpu":true, "tope_s":7200}`
2. **Selector en `buscar_capacidad.py`**: `medio_colab_estado()` ya devuelve medio; añadir lógica «si Mac en tope y hay cola Colab → delegar allí»
3. **Plantillas de trabajo**: `deploy/colab/` con scripts típicos (entrenamiento, inferencia batch, evaluación)

### 3. Oracle A1 (`scripts/puente/oracle_desplegar.py`, `oracle_nodo.py`, `medios_disponibles.py:clasificar_oracle`)

**Qué se usa de verdad:**
- Cuenta Always Free vinculada (`~/.starseed/oracle.json` con `vinculada: true`)
- Instancia A1 Flex (2 OCPU, 12 GB) RUNNING
- Orquestador del enjambre en A1: `oracle_a1.py` (propio, no el de la Mac)
- `oracle_nodo.py estado` sondea cada 30 min (autocuración) → latido en `oracle.json["nodo"]["latido"]`
- `medios_disponibles.py` lee `nodo.vivo` y `nodo.latido` (umbral 45 min) para declarar `listo`

**Qué lo frena:**
- El orquestador del A1 **no publica latido en `medios.json`** (solo en `oracle.json`). `clasificar_oracle` lo detecta como `usable` no `listo` (línea 227-231)
- Consumo medido por `medidor_oracle.py` cada 30 min → `oracle-consumo.json` (freno si gasto > 0)
- Riesgo de reclamación A1 ocioso (Oracle puede reclamarlo si no recibe trabajo)

**Qué hay que cablear:**
1. **Latido en `medios.json`**: modificar `oracle_a1.py` / `oracle_nodo.py` para escribir en `starseed_memory_root/olas/medios.json` (formato estándar: `origen: "oracle", entorno: "nube", latido: epoch`)
2. **Ollama qwen 4B como modelo del enjambre**: `clasificar_ollama_a1` ya existe en `medios_disponibles.py` (devuelve `listo` si nodo vivo). Falta registrar en `free-catalog.ts` como `astraura-ollama-a1` y en enrutador.
3. **Auto-desplegar A1 si caído**: `oracle_desplegar.py --simular` ya existe; cablear en `buscar_capacidad.py` cuando `oracle` esté `usable` y Mac en tope.

### 4. Maggabox (`scripts/puente/sonda_maggabox.py`, `maggabox_medio.py`)

**Qué se usa de verdad:**
- SSH a `maggasukha@starseed-nodo-1.local` con clave `~/.ssh/starseed_nodo1`, `AddressFamily=inet` (forza IPv4, DIR1125O)
- Mide: `df -BG /`, `df -BG /srv/starseed-almacen`, `nproc`, `free -m`, `du -BG` carpetas StarSeed-almacen, `which docker/podman`, `starseed-almacen estado`
- `maggabox_medio.py:agentes_disponibles()` calcula capacidad real (RAM ≥ 1.2 GB, disco ≥ 5 GB, herramientas git/node/python3/opencode)
- `decidir_lanzar_maggabox`: fase `espera`, ≥120 s desde último lanzamiento, colas pendientes
- `debe_prestar`: si disco Mac < 30 % libre

**Qué lo frena:**
- SSH inestable: `starseed-nodo-1.local` resuelve IPv6 link-local primero → timeout 8 s → sonda devuelve ceros → `no_disponible`
- Podman no instalado (requiere `sudo` → Maggasukha)
- `agentes_disponibles.txt` cacheado en `/tmp` no persiste entre reinicios
- 405 GB libres pero sin runtime de contenedores → 0 agentes

**Qué hay que cablear:**
1. **Forzar IPv4 en `/etc/hosts` o SSH config**: añadir `starseed-nodo-1.local A <IPv4>` en `/etc/hosts` de la Mac
2. **Podman rootless**: `sudo dnf install -y podman` (o `apt`) en Maggabox; luego `systemctl --user enable --now podman.socket`
3. **Cache persistente**: `agentes_disponibles.txt` en `~/StarSeed-almacen/` no en `/tmp`
4. **Cablear en `buscar_capacidad.py`**: `clasificar_maggabox` ya existe; `sondear()` ya la llama. Falta que `buscar_capacidad` la use cuando `debe_prestar(nivel_disco_mac, estado_mg, ahora)` devuelve `True`.

### 5. GitHub Actions (`scripts/puente/nube-gh.py`, `cola_nube.py`, `.github/workflows/enjambre-nube.yml`)

**Qué se usa de verdad:**
- Workflow `enjambre-nube.yml` (repo público: runners 4 vCPU/16 GB, 6 h, ilimitado)
- `gh auth status` OK, secrets de proveedor: 6 claves (`GEMINI_API_KEY`, `NVIDIA_API_KEY`, `NVIDIA_SHARED_KEY`, `OPENROUTER_API_KEY`, `XKIRO_API_KEY`, `AIHUBMIX_API_KEY`)
- `cola_nube.py:seleccionar(colas, asuntos_main, tope=20)` → dedup por id, fuera lo ya en `main`, hasta `tope`
- `nube-gh.py lanzar --tope 6` → dispara workflow con `cola` y `tareas` JSON
- `traer_nube.py` cada 30 min (autocuración): trae lo integrado (cherry-pick + puertas), repara lo a medias (`cola-reparar-nube.json`), revisa ramas superadas (`revisar_ramas_nube.py`)

**Qué lo frena:**
- **No se autolanza**: `buscar_capacidad.py` muestra `nube-gh` como `usable` pero no dispara `nube-gh.py lanzar`
- `tope_runs_nube(vivos=)` mide mal: contaba TODOS los jobs vivos contra tope de NUEVOS → «1 a la vez» con 2 en marcha (CAP1025)
- Préstamo al A1: `--workers 2` con A1 en 3 → ahora usa `salud.a1.trabajadores` y dos rondas
- Cloudroom repartía ciclo entero y restaba últimas 24 h → ahora lo que queda entre días que faltan, por día local, `STARSEED_CLOUDROOM_TOPE_DIA=6`

**Qué hay que cablear:**
1. **Autolanzar desde `buscar_capacidad.py`**: cuando `mac` en tope (`trabajadores == maximo_hardware`) y `nube-gh` en `usable`/`listo` → `nube-gh.py lanzar --tope N`
2. **Arreglar `tope_runs_nube(vivos=)`**: ya corregido en CAP1025 (cuenta solo jobs nuevos contra jobs libres)
3. **`traer_nube.py rescatar`**: ya cableado en autocuración cada 30 min

### 6. Antigravity (`agy` CLI, `medios_disponibles.py:clasificar_agy`)

**Qué se usa de verdad:**
- Binario `~/.local/bin/agy` (sesión Google de Alex)
- Modelos: `gemini-3.8-flash-medium`, `gemini-4-neon-high`, `claude-sonnet-5-5-medium` (fallback)
- `agy-medidor.json` rastrea `pausado_hasta` por modelo (cuota diaria)
- `clasificar_agy`: `listo` si principales no pausados, `usable` si solo fallback, `requiere_alex` si binario no encontrado

**Qué lo frena:**
- Cuota diaria se agota → medianoche reinicio
- `claude-sonnet-5-5-medium` como fallback (cuota Antigravity, no propia)

**Qué hay que cablear:** Nada. Ya integrado en `medios_disponibles.py` y enrutador económico.

### 7. Hermes (`scripts/puente/hermes_capacidades.py`, `enrutar-hermes.py`, `lanzador_hermes_app.py`)

**Qué se usa de verdad:**
- `hermes_capacidades.py comprobar` mide: captura de pantalla (`screencapture`), control (`osascript` System Events), registros (Mac `enlaces.log`, Maggabox SSH), lanzador (`lanzador_hermes_app.py estado`)
- Publica línea en Chat Director: `Hermes · puede: captura, control, registros Mac, Maggabox, lanzador · pendiente: ... · falta activar en Ajustes...`
- `lanzador_hermes_app.py` gestiona app nativa + launchd service
- `enrutar-hermes.py` envía a Telegram, email, etc.

**Qué lo frena:**
- Permisos macOS (Grabación de pantalla, Accesibilidad, Automatización) — ya concedidos en esta Mac
- SSH a Maggabox inestable (ver Maggabox arriba)

**Qué hay que cablear:** Nada. `hermes_capacidades.py` ya publica en Chat Director; `enrutar-hermes.py` ya enruta.

### 8. Codex (`scripts/puente/cupo_codex.py`, `medios_disponibles.py:clasificar_codex`)

**Qué se usa de verdad:**
- Suscripción ChatGPT (cuota por ventana ~3 h)
- `cupo_codex.leer()` → marca `agotado_hasta` + `motivo`
- `clasificar_codex`: `listo` sin marca o vencida, `usable` con marca vigente (min restantes)

**Qué lo frena:** Cuota por ventana; se gestiona solo.

**Qué hay que cablear:** Nada. Ya en `medios_disponibles.py`.

### 9. NotebookLM (`scripts/puente/peticiones_notebooklm.py`, `actividad_notebooklm.py`, `actividad_notebooklm_web.py`)

**Qué se usa de verdad:**
- Cuaderno de producción `dc62bea7-a241-46b6-a9f9-1ea954f0ea16` (solo A1, dueño único)
- CLI `~/.starseed/venvs/notebooklm/bin/notebooklm` con cerrojo `fcntl` entre procesos
- Drive OAuth en servidor (`storage_credentials` AES-256-GCM, `credenciales-servidor.ts`); nunca `refresh_token` al navegador
- `asegurar_fuente(fid, titulo)` → `source add-drive` / `source wait` / `generate` / `artifact wait` / `download`
- `actividad_notebooklm_web.py`: `navegador_alta.py notebooklm` usa sesión `google-alex` del navegador propio para importar cookies al CLI (renueva cada 20 min)
- Formatos: infographic, audio, video, presentation, mindmap, report, quiz, flashcards, table

**Qué lo frena:**
- Solo en A1 (cuenta `google-alex`); no en la Mac ni otros medios
- Sesión caduca → `SesionCaducada` (auth expirado) vs `SesionTransitoria` (red/timeout/CLI ocupado)
- `navegador_alta.py` renueva cookies cada 20 min; si cae, importa de navegador propio

**Qué hay que cablear:**
1. **Medio de artefactos (no enjambre)**: `cola-notebooklm-artefactos.json` con tareas `{"id":"NBLM-...", "tipo":"infographic", "fuente_fid":"...", "indicaciones":"..."}`
2. **Selector en `buscar_capacidad.py`**: `peticiones_notebooklm.sesion_viva()` ya existe; añadir como medio `notebooklm` con estado `usable`/`listo`
3. **Renovación automática**: `navegador_alta.py notebooklm` ya en `sanador_sesiones.py` (cada 15 min en A1)

### 10. Flota gratuita (`medios_disponibles.py`: HF, LLM7, abliteration, TokenRouter, AIHubMix, Explabs, OpenCode Zen, Ollama-A1)

**Qué se usa de verdad:**
- **Hugging Face Spaces**: `HF_TOKEN` → `whoami-v2` + `spaces`; plan PRO requerido para Docker (402 medido) → `requiere_alex`
- **LLM7.io**: sin clave, ~30 req/min anónimo (120 con token); `llm7-uso.json` con `agotado_hasta` → `listo`/`usable`
- **abliteration.ai**: `ABLITERATION_API_KEY` → saldo USD, tope diario 0.50 USD → `listo`/`usable`/`requiere_alex`
- **TokenRouter**: `TOKENROUTER_API_KEY` → `z-ai/glm-5.3-free`, `nemotron-3-nano-omni-30b-a3b-reasoning:free`; estado `escribe`/`sin_canal`/`sin_cupo` → `listo`/`usable`
- **AIHubMix**: `AIHUBMIX_API_KEY` → `coding-glm-5.3-free`, `gemini-3.7-flash-free`; 5 req/24h → `listo`/`usable`
- **Experiential Labs**: `EXPLABS_API_KEY` → promociones (Jev/Clef Flash gratis, chat promo) → `listo`/`usable`
- **OpenCode Zen**: `~/.config/opencode/opencode.json` con proveedores `zen/glm-5.3-flash-free` etc. → `listo`/`usable`
- **Ollama A1**: qwen 4B privado en Oracle A1 → `listo` si nodo vivo, `usable` si A1 RUNNING pero nodo no anuncia

**Qué lo frena:**
- HF: Docker gratis exige PRO (9 $/mes)
- TokenRouter: «no available channel» lado proveedor (503)
- AIHubMix: 5 req/24h muy bajo
- Explabs: promociones rotan cada 6 h
- Ollama-A1: depende de nodo MetaGenesis en A1 vivo

**Qué hay que cablear:** `renovador-pasarelas.py` ya sondea cada 6 h y escribe `pasarelas-informe.json`. `medios_disponibles.py` ya expone cada uno como medio individual. Falta unificar en `buscar_capacidad.py` como «flota gratuita» con capacidad agregada.

---

## Hallazgos transversales

1. **`buscar_capacidad.py` (botón único «Buscar más capacidad en todos los medios»)** ya existe y sondea todos los medios vía `medios_disponibles.py.sondear()`. Pero **no autolanza** en Cloudroom, GitHub Actions, Maggabox, Colab, NotebookLM: solo reporta estado.

2. **`medios.json`** (latidos de medios) no recibe latido del orquestador A1 ni de Cloudroom (solo la Mac y contenedor Claude). Esto hace que `clasificar_oracle` y `clasificar_claude` devuelvan `usable` no `listo`.

3. **No hay cola unificada de «tareas delegables a medios externos»**. Cada medio tiene su propia lógica de lanzamiento (`cloudroom_lanzar.py`, `nube-gh.py`, `medio_colab.py trabajo`, `peticiones_notebooklm.py lanzar`). Falta `cola-tareas-delegables.json` + dispatcher.

4. **Maggabox SSH inestable** es el único bloqueo duro de hardware propio. 405 GB libres, 4 CPU, RAM suficiente → 2 agentes ligeros posibles, pero `sonda_maggabox` devuelve `no_disponible` por IPv6/Podman.

5. **Cloudroom hilos reutilizables + máquinas propias** ya cuentan como capacidad (CLR1212As), pero `buscar_capacidad` no los expone claramente en su salida de texto (sí en JSON).

---

## Métricas de las últimas 48 h (desde registros en disco)

| Medio | Actividad real | Trabajo completado | Quedó abierto |
|-------|----------------|-------------------|---------------|
| Esta Mac (gobernador) | Continua (gobernador.json cada 60 s) | Orquesta enjambre local (3 agentes) | Colas en `starseed_memory_root/olas/` |
| Cloudroom | `cloudroom-uso.json` actualizado: créditos 151/1000, 8 reutilizables, tope hasta 2026-12-24, 2 tareas hoy | Hilos reutilizados (registro en `cloudroom-hilos.json`) | App cerrada (reposo) |
| Google Colab | **Ninguna** (medio_estado devuelve `requiere_alex`) | — | Sesión Google sin scope `colaboratory` |
| Oracle A1 | `oracle.json` latido nodo: último hace >45 min → `usable` | Orquestador A1 corre pero no anuncia en `medios.json` | Latido en bus faltante |
| Maggabox | `sonda_maggabox` timeout / ceros → `no_disponible` | — | SSH IPv6 + Podman ausente |
| GitHub Actions | 0 runs `in_progress`; última `completed` hace días | `traer_nube.py` trae integraciones cada 30 min | Autolanzar no cableado |
| Antigravity | `agy-medidor.json`: modelos principales con cuota | Enrutador económico lo usa (gratis primero) | — |
| Hermes | `hermes-capacidades.json`: captura/control/registros/lanzador OK | Publica en Chat Director cada corrida | — |
| Codex | `cupo_codex`: sin marca agotamiento | Disponible para tareas | — |
| NotebookLM | `peticiones_notebooklm.py` usado por SIN1116 (síntesis diaria) | 9 formatos generados en A1 | Solo en A1 |
| Flota gratuita | `pasarelas-informe.json` actualizado cada 6 h | Enrutador económico reparte | HF sin PRO, TokenRouter sin canal, AIHubMix 5 req |

---

## Conclusión

**Cloudroom SÍ se aprovecha** (hilos reutilizables, máquinas propias, créditos medidos), pero **no se autolanza** cuando la Mac está en tope porque `buscar_capacidad` no pasa `leer_extra=True` al sondear y no cuenta hilos reutilizables/maquinas_propias como capacidad accionable.

**Maggabox NO se aprovecha** (405 GB, 4 CPU) por SSH inestable y Podman ausente. Es el medio con más potencial sin cablear.

**Google Colab, NotebookLM, Flota gratuita** son medios de *tareas puntuales/artefactos*, no trabajadores permanentes del enjambre. Faltan colas dedicadas y dispatcher unificado.

**GitHub Actions** está cableado para recibir trabajo (`nube-gh.py`, `cola_nube.py`, `traer_nube.py`) pero **no se autolanza** desde `buscar_capacidad`.

**Oracle A1** corre su orquestador pero **no anuncia latido en el bus compartido** (`medios.json`), así que la Mac lo ve como `usable` no `listo`.

---

## Próximos pasos (cola de tareas pequeña, ≤3 archivos por tarea)

Ver `starseed_memory_root/olas/cola-auditoria-medios-1217.json`.