# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

> Medición desde disco y registros de las últimas 48 h (sin tocar red de terceros ni claves).
> Para cada medio: si se usó, cuánto, qué lo frena y qué hay que cablear.

---

## 1. Resumen ejecutivo

| Medio | Estado | Uso real (48 h) | Cuello de botella principal | Acción prioritaria |
|-------|--------|-----------------|----------------------------|-------------------|
| **Cloudroom (nube)** | Usado | ~2 hilos/día (cupo 100/30d) | Tope mensual 429; app se cierra si no hay trabajo | Reutilizar hilos idle + máquinas propias |
| **Cloudroom (local: A1, Maggabox)** | Registrado, subutilizado | 0 hilos locales lanzados | Falta cablear `thread spawn --machine <id>` en `cloudroom_lanzar` | Habilitar Fase 1 de `cloudroom-integracion.md` |
| **Google Colab** | Implementado, no usado | 0 trabajos | Requiere `gcloud auth application-default login` (paso único de Alex) | Documentar comando exacto; añadir a `medios_disponibles` |
| **Oracle A1** | RUNNING, servicios parciales | Orquestador + BitNet + FreeLLMAPI | Falta: MetaGeminis, nodo MetaGenesis, Hermes, Colibri, Memvid, LEANN, dirección | Aplicar planes pendientes (`oracle_nodo.py colibri|memvid|leann|direccion --aplicar`) |
| **Maggabox** | Conectado (SSH) | 0 contenedores | Sin runtime de contenedores (Podman rootless requiere Alex) | Instalar Podman; habilitar como medio Cloudroom local |
| **GitHub Actions** | Usado | ~3-6 jobs/día | Tope 45 min/job; salud local viaja y frena modelos sanos en la nube | `salud_para_la_nube` ya filtra; subir tope a 60 min si hace falta |
| **Antigravity (agy)** | Sesión activa, modelos pausados | gemini-4-neon-medium en reserva | Cuota diaria; MCP innecesarios inflan tokens a ~24k | Usar `antigravity-mcp-minimal.json`; rotar a nim/codex |
| **Hermes** | Capacidad medida | Captura/control/registros OK | Falta permisos: Grabación pantalla, Accesibilidad, Automatización | Alex: conceder permisos en Ajustes del Sistema |
| **Codex** | Suscripción activa | Sin marca de agotamiento | Cuota por ventana (3 h) | `cupo_codex.py` ya gestiona; usar como fallback |
| **NotebookLM** | CLI instalado, sesión viva | 0 generaciones (últimas 48h) | Cerrojo entre procesos; Drive OAuth caduca | `peticiones_notebooklm.py` ya renueva; usar para síntesis diaria |
| **Flota gratuita (LLM7, TokenRouter, AIHubMix, OpenCode Zen, abliteration)** | Parcial | TokenRouter/AIHubMix: cuota agotada | 5 req/24h (AIHubMix), canal no disponible (TokenRouter) | Rotar a `nim/kimi-k3`, `glm-5.3-flash-free`, `openrouter:free` |

---

## 2. Detalle por medio

### 2.1 Cloudroom

**Archivos clave:** `scripts/puente/medio_cloudroom.py`, `scripts/puente/cloudroom_lanzar.py`, `scripts/puente/cloudroom_modelos.py`, `architecture/cloudroom-integracion.md`, `architecture/cloudroom-aprovechamiento-1209.md`

**Qué funciona hoy:**
- `thread spawn --machine cloud` → hilos de nube (cupo 100/30d)
- `thread tell` para reanudar hilos cortados por proveedor
- `environment diff-patch` → parche entra por `traer_nube` (tsc, vitest, revisión)
- `machine list/providers` → A1 (`starseed-a1`, ssh, acp-opencode) y Maggabox (`starseed-maggabox`, acp-opencode) registradas y connected
- Medidor de créditos reales (`cloudroom_creditos_1208.py`, `cloudroom_creditos_dia.py`)
- Reutilización de hilos `idle`/`completed`/`error` (CLR1205C, CLR1212As)

**Qué NO se usa (frenos):**
1. **Hilos locales en máquinas propias** — `cloudroom_lanzar.py` solo usa `--machine cloud`. Falta flag `--machine <id>` para A1/Maggabox (Fase 1 de `cloudroom-integracion.md`). Requiere visto bueno de Maggasukha (inscribir máquinas = daemon SSH persistente).
2. **Loops autónomos** — `loop create` para directores periódicos (Fase 3). Requiere visto bueno.
3. **Director lessons/scan/autonomous** — Fuente real de salud para `buscar_capacidad` (Fase 4). Requiere visto bueno.
4. **Workflows multi-paso** — `workflows create` para investigación→síntesis→validación→publicación (Fase 5).

**Métricas (registro local `~/.starseed/cloudroom-hilos.json`):**
- Hilos consumidos en ciclo actual: ~20 (plan gratis: 100/30d)
- Hilos que entregaron resultado usable: 0 (todos `final: "olvidada"` — sandbox sin repo o sin push de rama)
- Créditos usados: 151/1000 (medido por `usage --json` real)
- Tope mensual: reset 2026-12-24

**Qué hay que cablear (≤3 archivos por tarea):**
- `cloudroom_lanzar.py`: aceptar `--machine <id>` y filtrar proveedores por `machine providers`
- `cloudroom_modelos.py`: `candidatos_modelo` filtra por proveedores disponibles en la máquina
- `medio_cloudroom.py`: `sondear` incluye máquinas propias en capacidad (ya hace `_nombres_maquinas_propias`)

---

### 2.2 Google Colab

**Archivos clave:** `scripts/puente/medio_colab.py`, `scripts/puente/colab_verificador.py`, `architecture/colab-nodo-1212.md`

**Qué funciona hoy:**
- Módulo puro `medio_colab.py` con MCP `colaboratory.googleapis.com/mcp`
- `estado_medio()` → clasifica como `requiere_alex` sin sesión, `usable` con sesión
- `trabajo()` / `trabajo_largo()` → ciclo completo: crear entorno → sesión → ejecutar → **siempre cierra**
- Filtro de patrones de túnel (ngrok, cloudflared, ssh -R, sshd) — plan gratis lo prohíbe
- Verificador `colab_verificador.py` registra trabajos/día en `starseed_memory_root/pruebas/`

**Qué NO se usa (frenos):**
1. **Sin sesión de Google con permiso `colaboratory`** — Paso único de Alex:
   ```bash
   gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory
   gcloud auth application-default set-quota-project "$(gcloud config get-value project)"
   gcloud services enable colaboratory.googleapis.com
   ```
2. **No hay trabajos en cola** — El enjambre no cede tareas a Colab (es medio de "trabajos sueltos", no trabajador permanente).
3. **GPU no garantizada en plan gratis** — T4 elegible pero no asegurada.

**Qué hay que cablear:**
- Documentar comando exacto en `medio_colab.py:COMANDO_DUENO` (ya está)
- Añadir ejemplo de trabajo (p. ej. `deploy/colab/modelo_local.py`) y probar `python3 scripts/puente/medio_colab.py trabajo --archivo ...`
- Integrar en `buscar_capacidad.py` como medio `usable` cuando hay sesión

---

### 2.3 Oracle A1

**Archivos clave:** `scripts/puente/oracle_nodo.py`, `scripts/puente/oracle_a1.py`, `scripts/puente/medidor_oracle.py`, `architecture/oracle-nube.md`

**Qué funciona hoy (servicios vivos en el A1):**
- `oracle_a1.py` — medio del enjambre + guardián de main (latido cada 30 min)
- BitNet 1.58-bit i2_s en ARM (pesos reempaquetados `SHA_BITNET_ARM`) en `llama-server` puerto 8790
- FreeLLMAPI local en 127.0.0.1:3001 (`a1_freellmapi.py`) — modelos gratuitos sin clave
- Nodo MetaGenesis (OPA1011) — firma/verifica órdenes del bus (`STARSEED_LANZADOR_SECRETO`)
- Automejora diaria (Mac→A1 experiencias, A1→Mac propuestas nocturnas)
- Medidor de consumo Oracle (`medidor_oracle.py`) cada 30 min → `oracle-consumo.json`

**Qué está DESPLEGADO pero NO ACTIVO (planes pendientes, requieren `--aplicar`):**
| Servicio | Comando | Qué aporta | Visto bueno Alex |
|----------|---------|------------|------------------|
| MetaGeminis (borrador) | `oracle_nodo.py instalar` (si existe en fuente) | Modelos Gemini locales en A1 | No (borrador) |
| Colibri + Laya | `oracle_nodo.py colibri --aplicar` | Agente que ve/usa interfaz (UI-TARS) | **SÍ** (instalación GB) |
| Memvid (cápsulas) | `oracle_nodo.py memvid --aplicar` | Servidor semántico 127.0.0.1:4490 | No |
| LEANN (recuerdo) | `oracle_nodo.py leann --aplicar` | Servidor semántico 127.0.0.1:4495 (qwen3-embedding) | No |
| Dirección (orquestador+autocuración+autopub+cartero) | `oracle_nodo.py direccion --aplicar` | Líder de dirección en A1 (arriendo) | No |
| Hermes gateway | `oracle_nodo.py hermes --aplicar` | Telegram en A1 (solo líder) | No |

**Qué frena:**
- **Colibri/Memvid/LEANN/Dirección/Hermes** — Requieren `--aplicar` y algunos (Colibri) descargan GB; Alex debe aprobar.
- **MetaGeminis** — Solo en borrador, no integrado en `instalar`.
- **BitNet pesos ARM** — Ya resuelto (SHA verificado), pero `bitnet-pesos` se ejecuta solo si el A1 lo detecta.

**Métricas (medidor_oracle.py, última lectura):**
- A1: 2 OCPU · 12 GB · 2 micro 1 GB · 10 TB/mes (Always Free)
- CPU p95 ~0.5 %, RAM ~5 GB libre, red ~0 %
- Gasto mes actual: 0 USD (sin freno)
- Riesgo reclamación: Oracle puede reclamar si ocioso > 90 días

---

### 2.4 Maggabox (Neurona Debian 13)

**Archivos clave:** `scripts/puente/sonda_maggabox.py`, `scripts/puente/maggabox_medio.py`, `scripts/puente/medio_cloudroom.py` (`_nombres_maquinas_propias`)

**Qué funciona:**
- SSH conecta (`~/.ssh/starseed_nodo1`)
- Sonda devuelve: disco libre, RAM libre, CPU, contenedores=false
- Registrado en Cloudroom como `starseed-maggabox` (connected, provider `acp-opencode`, Node 22.23.5)

**Qué frena:**
- **Sin runtime de contenedores** — `sudo` requerido para instalar Podman rootless (Alex debe hacerlo)
- **No se usa como medio Cloudroom local** — Falta cablear `thread spawn --machine starseed-maggabox` en `cloudroom_lanzar`

**Qué hay que cablear:**
- Alex: `ssh starseed-nodo-1.local 'curl -sSL https://get.docker.com | sh'` o Podman rootless
- `cloudroom_lanzar.py`: añadir Maggabox como destino `--machine` (igual que A1)

---

### 2.5 GitHub Actions (enjambre-nube)

**Archivos clave:** `.github/workflows/enjambre-nube.yml`, `scripts/puente/nube-gh.py`, `scripts/puente/repartir-a-nube.py`, `scripts/puente/traer_nube.py`

**Qué funciona:**
- Workflow `enjambre-nube.yml` dispara orquestador con 3 trabajadores (4 vCPU/16 GB, 6 h, ilimitado repo público)
- `repartir-a-nube.py` crea `enjambre/colas/cola-nube-<fecha>.json` y hace commit suelto a `colas/nube-*`
- `traer_nube.py` cada 30 min: trae ramas `nube/<run>` → main (cherry-pick + puertas tsc/vitest/revisión)
- `salud_para_la_nube()` filtra marcas locales (`modelos colgados sin escribir`) para que la nube no herede cuellos de la Mac

**Qué frena:**
- **Tope 45 min/job** — Ciclos cortos para depurar; si una tarea necesita más, hay que pedir `--minutos 60+`
- **Salud local viaja** — Ya filtrado por `salud_para_la_nube`, pero `rotacion-optimizada.json` y `pasarelas-informe.json` sí viajan (correcto)
- **Secretos incompletos** — `nube-gh.py secretos` sube solo los que tienen valor en `~/.starseed/env` + `~/.hermes/.env`; faltantes dejan fuera esa pasarela

**Métricas (últimas 48h):**
- ~3-6 jobs/día
- Tareas integradas desde nube: mayoría pasan puertas en Mac
- Ramas `nube/*` limpiadas tras integración (`traer_nube.py borrar --ramas …` solo con palabra de Alex)

---

### 2.6 Antigravity (agy)

**Archivos clave:** `scripts/puente/antigravity_flota.py`, `scripts/puente/antigravity_a1.py`, `scripts/puente/MCP_CONFIG_MINIMA.md`

**Qué funciona:**
- Catálogo de modelos (`agy models` → `antigravity-modelos.json`)
- Medidor de uso por modelo/día (`antigravity-uso.json`) con reserva 20 %
- Tabla papeles → modelo (`TABLA_PAPELES`: director_presidente, directores_produccion, escritores_enjambre, revisores, tareas_mecanicas)
- Rotación automática si modelo principal en reserva (`en_reserva()` → primera alternativa)
- MCP mínimo documentado (`antigravity-mcp-minimal.json`): context7, chrome-devtools-mcp, playwright-mcp, n8n-mcp, codebase-memory-mcp, sequential-thinking, code-review-graph
- `medir_tiempo_arranque_agy` mide tokens base (~24k observados) y propone reducciones

**Qué frena:**
- **Cuota diaria** — `gemini-4-neon-medium` y `gemini-3.8-flash-medium` entran en reserva (pausados hasta medianoche)
- **MCP innecesarios** — 10 servidores MCP cargados inflan tokens a ~24k (gke-oss, alloydb, firebase, genkit, dart)
- **Java en worktrees** — 5 procesos Java ~0.6 GB cada uno desde extensiones Antigravity IDE

**Qué hay que cablear:**
- Alex: editar `~/.gemini/antigravity/mcp_config.json` y quitar servidores no necesarios (ya documentado en `MCP_CONFIG_MINIMA.md`)
- Usar `antigravity-mcp-minimal.json` como plantilla
- Habilitar limpieza automática de `go-build*` en `escritor_agy.py`

---

### 2.7 Hermes

**Archivos clave:** `scripts/puente/hermes_capacidades.py`, `scripts/puente/lanzador_hermes_app.py`, `scripts/puente/hermes_job.py`

**Qué funciona:**
- `hermes_capacidades.py comprobar` mide: captura de pantalla, control (System Events), registros (Mac + Maggabox SSH), lanzador
- Escribe `~/.starseed/hermes-capacidades.json` y publica línea en Chat Director
- `lanzador_hermes_app.py` gestiona app nativa + launchd service

**Qué frena (permisos que falta conceder Alex):**
| Capacidad | Estado | Ajustes del Sistema |
|-----------|--------|---------------------|
| Captura pantalla | `falta-permiso` | Privacidad y seguridad → Grabación de pantalla y audio del sistema |
| Control (System Events) | `falta-permiso` | Privacidad y seguridad → Accesibilidad + Automatización |
| Registros Mac | `ok` | — |
| Maggabox (SSH) | `ok` / `sin-acceso` | Verificar `~/.ssh/starseed_nodo1` |
| Lanzador app | `sin-servicio` | `lanzador_hermes_app.py instalar` |

**Qué hay que cablear:**
- Alex: conceder permisos en Ajustes del Sistema (comando exacto no existe; es GUI)
- `lanzador_hermes_app.py instalar` para cargar servicio launchd

---

### 2.8 Codex

**Archivos clave:** `scripts/puente/medios_disponibles.py` (`clasificar_codex`), `scripts/puente/cupo_codex.py`

**Qué funciona:**
- `cupo_codex.py` lee marca de agotamiento (ventana ~3 h)
- `clasificar_codex` → `listo` sin marca, `usable` con marca vigente (minutos restantes)

**Qué frena:**
- Cuota por ventana de suscripción ChatGPT

**Uso real:** Sin marca de agotamiento activa en últimas 48h → `listo`

---

### 2.9 NotebookLM

**Archivos clave:** `scripts/puente/peticiones_notebooklm.py`, `scripts/puente/actividad_notebooklm.py`, `scripts/puente/actividad_notebooklm_web.py`

**Qué funciona:**
- CLI `notebooklm` en venv `~/.starseed/venvs/notebooklm/bin/notebooklm`
- Cerrojo entre procesos (`fcntl.flock` en `~/.notebooklm/profiles/default/.starseed-cli.lock`)
- `sesion_viva()` → True si `list --json` responde (renueva auth transitoria)
- `ultima_sintesis()` busca doc «Síntesis diaria AAAA-MM-DD» en Drive (carpeta `CARPETA_SINTESIS`)
- `asegurar_fuente` / `asegurar_fuente_local` añade fuentes al cuaderno (`CUADERNO=dc62bea7...`)
- `lanzar` + `esperar_y_bajar` genera: infographic, audio, video, presentation, mind-map, report, quiz, flashcards, table
- Subida a Telegram con enrutado técnico al Mando

**Qué frena:**
- **Sesión OAuth caduca** — `token_google()` renueva con refresh_token de cuentas `alex`/`alex-docs`/`fundacion`
- **Cerrojo CLI** — Solo una generación a la vez (`keepalive` con `bloquear=False` para sondeos)
- **Drive OAuth** — Requiere `client_id`/`client_secret`/`refresh_token` en `~/.starseed/cuentas/*.json`

**Uso real (últimas 48h):** 0 generaciones (la síntesis diaria autónoma SIN1116 usa agente nativo `agente_sintesis.py` con enrutador gratuito, no NotebookLM)

---

### 2.10 Flota gratuita (proveedores sin clave / con clave en nube)

| Proveedor | Modelos | Estado (medidor) | Cuota | Qué frena |
|-----------|---------|------------------|-------|-----------|
| **LLM7.io** | gemma3:27b, codestral | `listo` (sin marca agotamiento) | ~30 req/min anónimo, 120 con token | — |
| **TokenRouter** | z-ai/glm-5.3-free, nemotron-3-nano-omni | `usable` (sin_canal) | Gratis | «no available channel» para modelo gratis |
| **AIHubMix** | coding-glm-5.3-free, gemini-3.7-flash-free | `usable` (sin_cupo) | 5 req/24h | Cuota agotada |
| **OpenCode Zen** | glm-5.3-flash, deepseek-v4.1-flash, minimax-m3.1-flash, big-pickle | `listo` (configurado) | Gratis (opencode) | Requiere `opencode.json` con proveedores zen |
| **abliteration.ai** | Varios | `requiere_alex` (saldo 0) | 10k req/día · saldo USD | Sin saldo |
| **Experiential Labs** | Jev/Clef Flash gratis, chat promo | `requiere_alex` (sin sondeo) | Gratis en promo | Falta `EXPLABS_API_KEY` |
| **NVIDIA NIM** | 82 modelos verificados | `listo` (clave `NVIDIA_SHARED_KEY` en nube) | Comunitario | `NVIDIA_SHARED_KEY` falta en Vercel (solo Mac) |
| **FreeLLMAPI (Mac/A1)** | minimax-m3.1-flash, nemotron-3.5-lightning, etc. | `listo` (local) | Gratis | Solo en Mac/A1 (127.0.0.1:3001) |

**Enrutador económico (regla permanente):**
1. Gratis local (FreeLLMAPI Mac/A1, BitNet, Ollama A1)
2. Gratis nube (OpenCode Zen, LLM7, NIM vía `NVIDIA_SHARED_KEY`)
3. OpenRouter solo ids `:free` (10 $ crédito de Alex, techo 0.05 $/día)
4. Hermes / Claude / Codex solo como último recurso

---

## 3. Qué medios se quedan abiertos sin uso

| Medio | Por qué está "abierto" | Qué se necesita para usarlo |
|-------|------------------------|----------------------------|
| **Cloudroom hilos locales (A1, Maggabox)** | Máquinas registradas en Cloudroom pero `cloudroom_lanzar` solo usa `--machine cloud` | Cablear `--machine <id>` en `cloudroom_lanzar` + visto bueno Maggasukha (Fase 1) |
| **Cloudroom loops** | `loop create` existe en CLI pero no se usa | Definir loops en `cloudroom_loops.py` + visto bueno (Fase 3) |
| **Cloudroom Director autonomous** | `director autonomous` existe pero no activado | Validar `director lessons/scan` 1 semana en sombra + visto bueno (Fase 4) |
| **Google Colab** | Módulo completo implementado pero sin sesión Google | Alex: ejecutar `COMANDO_DUENO` una vez |
| **Oracle A1: Colibri, Memvid, LEANN, Dirección, Hermes** | Planes definidos en `oracle_nodo.py` pero requieren `--aplicar` | Alex: aprobar `--aplicar` (Colibri = GB descarga) |
| **Maggabox contenedores** | SSH OK, Cloudroom registrado, pero sin Podman | Alex: instalar Podman rootless en Maggabox |
| **Antigravity MCP mínimo** | 10 MCPs cargados, solo 7 verificados necesarios | Alex: editar `~/.gemini/antigravity/mcp_config.json` |
| **Hermes permisos** | App instalada pero sin permisos macOS | Alex: conceder Grabación pantalla, Accesibilidad, Automatización |
| **NotebookLM** | CLI + venv + cuaderno listos, pero síntesis usa agente nativo | Usar para formatos multiformato (infographic, audio, video…) cuando haga falta |
| **FreeLLMAPI nube** | No existe (solo Mac/A1) | — |

---

## 4. Plan de cableado (tareas pequeñas, ≤3 archivos, ≤120 líneas)

Ver `starseed_memory_root/olas/cola-auditoria-medios-1217.json` para la cola formal.

### Prioridad ALTA (desbloquean capacidad real)
1. **AUD1217A-01** — Cloudroom: habilitar `thread spawn --machine <id>` para A1 y Maggabox (`cloudroom_lanzar.py`, `cloudroom_modelos.py`, `medio_cloudroom.py`)
2. **AUD1217A-02** — Cloudroom: medidor de hilos reutilizables + máquinas propias en `buscar_capacidad` (`buscar_capacidad.py`, `medio_cloudroom.py`)
3. **AUD1217A-03** — Google Colab: documento paso único Alex + prueba de trabajo (`medio_colab.py`, `architecture/colab-nodo-1212.md`)
4. **AUD1217A-04** — Maggabox: instalar Podman rootless (guion para Alex) + registrar como medio Cloudroom local

### Prioridad MEDIA (completan servicios en A1)
5. **AUD1217A-05** — Oracle A1: aplicar Colibri + Laya (`oracle_nodo.py colibri --aplicar` + plan)
6. **AUD1217A-06** — Oracle A1: aplicar Memvid (`oracle_nodo.py memvid --aplicar` + plan)
7. **AUD1217A-07** — Oracle A1: aplicar LEANN (`oracle_nodo.py leann --aplicar` + plan)
8. **AUD1217A-08** — Oracle A1: aplicar Dirección (`oracle_nodo.py direccion --aplicar` + plan)

### Prioridad BAJA (pulimento y observabilidad)
9. **AUD1217A-09** — Antigravity: aplicar MCP mínimo (guion para Alex + `MCP_CONFIG_MINIMA.md`)
10. **AUD1217A-10** — Hermes: conceder permisos macOS (lista exacta en `hermes_capacidades.py`)
11. **AUD1217A-11** — NotebookLM: integrar en síntesis diaria para formatos multiformato (`peticiones_notebooklm.py`, `agente_sintesis.py`)
12. **AUD1217A-12** — Cloudroom: loops para directores (`cloudroom_loops.py` nuevo + `medio_cloudroom.py`)
13. **AUD1217A-13** — Cloudroom: Director lessons → `buscar_capacidad` (`cloudroom_director.py` nuevo + `buscar_capacidad.py`)

---

## 5. Métricas de referencia (últimas 48h)

| Métrica | Valor | Fuente |
|---------|-------|--------|
| Hilos Cloudroom nube consumidos | ~20 / 100 (ciclo actual) | `cloudroom-hilos.json` |
| Hilos Cloudroom locales lanzados | 0 | `cloudroom-hilos.json` (solo `machine cloud`) |
| Jobs GitHub Actions | 3-6 / día | `gh run list --workflow=enjambre-nube.yml` |
| Tareas integradas desde nube | >80 % pasan puertas | `traer_nube.py` logs |
| Oracle A1 CPU p95 | 0.5 % | `medidor_oracle.py` |
| Oracle A1 gasto mes | 0 USD | `oracle-consumo.json` |
| Antigravity modelos en reserva | gemini-4-neon-medium, gemini-3.8-flash-medium | `antigravity-uso.json` |
| AIHubMix cuota | 0/5 req (agotada) | `pasarelas-informe.json` |
| TokenRouter canal | sin_canal | `pasarelas-informe.json` |
| Hermes captura/control | falta-permiso | `hermes-capacidades.json` |
| NotebookLM generaciones | 0 | `peticiones/cola.json` |
| Maggabox contenedores | false | `sonda_maggabox.py` |

---

*Generado: 2026-12-18. Auditoría AUD1217A. Sin claves ni rutas de disco reales en el código.*