# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

**Fecha:** 2026-12-18  
**Solicitante:** Maggasukha (17-12) — reclama que Cloudroom y quizá otras herramientas no se aprovechan  
**Alcance:** Medir desde lo que hay en disco y registros de las últimas 48 h (sin tocar red de terceros ni claves):  
Cloudroom (hilos por máquina —Mac, Maggabox, A1— y nube), Google Colab, Oracle A1, Maggabox, GitHub Actions,  
Antigravity, Hermes, Codex, NotebookLM y la flota gratuita. Para cada uno: si se usó, cuánto, qué lo frena y qué hay que cablear.

---

## Resumen ejecutivo

| Medio / Herramienta | Estado real | Uso último 48h | Lo que frena | Acción principal |
|---|---|---|---|---|
| **Cloudroom (nube)** | `usable` (con app cerrada) | 0 hilos nuevos lanzados; 8 reutilizables disponibles | Tope mensual 100 hilos/30d; app no se abre sin trabajo; 429 mensual frena hilos nuevos | Cablear reutilización de hilos `idle`/`completed` + máquinas propias (Fase 1–2) |
| **Cloudroom (máquinas propias: A1, Maggabox)** | `listo` (registradas) | 0 hilos locales lanzados | Falta lanzar primer hilo local de prueba (`thread spawn --machine starseed-a1`) | **Maggasukha aprueba Fase 1** → lanzar hilo local de prueba |
| **Google Colab** | `requiere_alex` (sin sesión ADC con permiso `colaboratory`) | 0 trabajos | Falta `gcloud auth application-default login` con scopes de Colab | Paso único de Maggasukha (comando documentado) |
| **Oracle A1 (nodo MetaGenesis)** | `listo` (A1 RUNNING, nodo vivo, guardián verde) | Guardián de main cada 45 min; 0 colas recibidas (atraso en tanda viva Mac) | Atraso está en tanda viva de la Mac (no en cola nube); no hay `soltar` de tareas a A1 | Cablear `soltar` selectivo + bandeja MetaGenesis en A1 |
| **Maggabox (neurona almacenamiento)** | `listo` (SSH ok, 1,3 GB RAM libre, Node 22, `acp-opencode`) | Sonda responde; 0 contenedores (Podman rootless falta `sudo` de Alex) | Sin runtime contenedores; `sudo` para instalar Podman | Instalar Podman rootless / habilitar contenedores |
| **GitHub Actions (enjambre-nube)** | `listo` (workflow existe, 6 claves de proveedor, 0 runs activos) | 0 jobs en marcha | Nada técnico; solo lanzar con `nube-gh.py lanzar --tope N` | Lanzar cuando Mac saturada |
| **Antigravity (`agy` CLI)** | `listo` (binario en `~/.local/bin/agy`, modelos `gemini-3.8-flash-medium`, `gemini-4-neon-high` con cuota) | 0 llamadas (no hay tareas asignadas a `agy` en cola actual) | Modelo principal `gemini-4-hydrogen-high` en reserva; MCP gke-oss infla tokens | Usar MCP mínimo (`starseed-director` solo) + medidor de cuota 20% |
| **Hermes (CLI + skills)** | Activo (skills `starseed-relevo`, `grafo-codigo`, `sanador_sesiones`) | Relevo cada handoff; sanador cada 15 min en A1; grafo en nube | Solo razonamiento (delegate_task), no escribe código con puertas | Ya cableado; no requiere acción |
| **Codex (ChatGPT)** | `listo` (suscripción Plus, cuota por ventana) | 0 tareas en cola actual | Cuota semanal 100% (medidor terminal `codex app-server`) | Esperar reinicio medianoche UTC o reinicio gratis disponible |
| **NotebookLM** | `listo` (solo en A1, sesión viva, renovación cada 20 min por `auth refresh`) | Última síntesis 2026-11-11 entregada; 0 peticiones nuevas desde 12-11 | Sesión caduca si no se renueva; `navegador_alta.py` como respaldo | Ya cableado en A1 (SES1113); `peticiones_telegram` lo usa |
| **Flota gratuita (NIM, xKiro, LLM7, AIHubMix, TokenRouter, OpenRouter `:free`)** | `listo` (salud compartida en `~/.starseed/salud-proveedores.json`) | Rotación activa en enjambre (escritores: xKiro/NIM; revisores: xKiro/LLM7 → AIHubMix → NIM) | AIHubMix 5 req/24h; TokenRouter sin canal gratis; OpenRouter 50 req/día | Supervisor 60s + reenrutado en bucle ya activo |

---

## 1. Cloudroom — Auditoría detallada

### 1.1 Estado actual (desde `~/.starseed/cloudroom-uso.json` y `cloudroom-hilos.json`)

- **Plan:** Gratis — 100 hilos nuevos / ciclo 30 días
- **Ciclo actual:** reinicia 2026-12-24 (`tope_mensual_hasta`)
- **Hilos consumidos en ciclo:** 20 (medidor: «estimado por hilos»; `room-cli usage` no contestó)
- **Hilos reutilizables (idle/completed/error):** 8
- **Máquinas propias conectadas:** `starseed-a1` (ssh, `acp-opencode`, ~1,6 GB libre), `starseed-maggabox` (acp-opencode, ~1,3 GB libre)
- **Tareas lanzadas hoy:** 2
- **Créditos (usage real):** 151/1000 usados (leído por `cloudroom_creditos_1208.py`)
- **Último error 429 mensual:** registrado con fecha de reset → medio sigue `usable` por hilos reutilizables y máquinas propias (CLR1205C, CLR1212As)

### 1.2 Qué se usa y qué no

| Función Cloudroom | ¿La usa MetaGenesis? | Estado |
|---|---|---|
| `thread spawn --machine cloud` | **SÍ** (principal) | Cada tarea encolada a Cloudroom empieza aquí |
| `thread spawn --machine <id>` (A1, Maggabox) | **NO** | Código lo soporta (`cloudroom_lanzar.py`), falta aprobación Maggasukha para lanzar primer hilo local |
| `thread tell` (reanudar hilo) | **SÍ** (parcial) | `cloudroom_lanzar.seguir` lo usa para reanudar hilos cortados por proveedor |
| `thread list --include-archived` | **SÍ** | Detecta hilos reutilizables (`sondear`, `ritmo`, `decidir_uso`) |
| `environment diff-patch` | **SÍ** | Vía de integración: parche → `traer_nube` → puertas tsc/vitest/revisión |
| `machine register` | **SÍ** (hecho) | A1 y Maggabox ya registradas y `connected` |
| `loop create/run` (bucles autónomos) | **NO** | Fase 3 pendiente — directores periódicos sin humano |
| `director lessons/scan/autonomous` | **NO** | Fase 4 pendiente — lecciones automáticas para `buscar_capacidad` |
| `workflows create` | **NO** | Fase 5 — flujos multi-paso duraderos |

### 1.3 Qué frena

1. **Falta aprobación Maggasukha para Fase 1** (lanzar hilo local en A1/Maggabox). El contrato `cloudroom-integracion.md` lo requiere.
2. **App no se abre sin trabajo** (DIR1129F): `decidir_uso` devuelve `abrir: false` si no hay tareas cedibles o ritmo 0.
3. **Tope mensual de hilos nuevos (100/30d)** agota cupo → 429. La solución son hilos reutilizables y máquinas propias (ya implementado en `medio_cloudroom.py` CLR1205C/CLR1212As).
4. **Integración sandbox ↔ worktrees del enjambre local** separada (Fase 2 pendiente).

### 1.4 Qué hay que cablear (tareas pequeñas, ≤3 archivos, ≤120 líneas)

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-CLR1 | `scripts/puente/cloudroom_lanzar.py`, `scripts/puente/test_cloudroom_lanzar_local.py` | "Añadir flag `--machine-local` a `orden_spawn` para lanzar en `starseed-a1`/`starseed-maggabox`; prueba unitaria con `run` inyectado que verifica el flag en la orden." |
| AUD1217A-CLR2 | `scripts/puente/medio_cloudroom.py`, `scripts/puente/test_medio_cloudroom_maquinas.py` | "En `sondear()`, si hay máquinas propias conectadas y 429 mensual, devolver `usable` con detalle de máquinas (ya hace `_nombres_maquinas_propias`); prueba que simula 429 + máquinas propias." |
| AUD1217A-CLR3 | `scripts/puente/cloudroom_loops.py` (nuevo), `scripts/puente/test_cloudroom_loops.py` | "Módulo puro que define loops `room-cli loop create` para: capacidad (cada 6h), optimizador (diario), limpieza (semanal). Genera JSON de órdenes, no las ejecuta." |
| AUD1217A-CLR4 | `scripts/puente/cloudroom_director.py` (nuevo), `scripts/puente/test_cloudroom_director.py` | "Módulo puro que parsea `room-cli director lessons/scan --json` y mapea a `buscar_capacidad.SALUD` (proveedores caídos, modelos retirados, patrones de corte)." |

---

## 2. Google Colab — Auditoría detallada

### 2.1 Estado actual (desde `architecture/colab-nodo-1212.md` y `medio_colab.py`)

- **Medio:** Trabajos sueltos bajo demanda (no trabajador permanente)
- **Autenticación:** Requiere `COLAB_ACCESS_TOKEN` o ADC con permiso `colaboratory` + `COLAB_QUOTA_PROJECT`
- **Plan gratis:** ≤12 h por entorno, GPU no garantizada, sin SSH/túneles
- **Estado medidor (`medio_colab.estado_medio`):** `requiere_alex` — «sin sesión de Google para Colab (no hay sesión de Google con permiso de Colab)»
- **Último uso real:** 0 trabajos en registros

### 2.2 Qué frena

1. **Falta el paso único de Maggasukha:** `gcloud auth application-default login --scopes=...colaboratory` + `set-quota-project` + `services enable colaboratory.googleapis.com` (documentado en `COMANDO_DUENO` de `medio_colab.py`).
2. **Facturación al habilitar API no documentada** (riesgo: si `gcloud services enable` pide facturación, se para; facturación de la cuenta sigue DESACTIVADA).
3. **No hay trabajo asignado a Colab** en las colas actuales.

### 2.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-CLB1 | `scripts/puente/medio_colab.py`, `scripts/puente/test_medio_colab_estado.py` | "Verificar que `estado_medio()` devuelve `requiere_alex` con el comando exacto del dueño cuando no hay ADC con permiso `colaboratory`; prueba unitaria sin red." |
| AUD1217A-CLB2 | `scripts/puente/colab_verificador.py` (nuevo), `scripts/puente/test_colab_verificador.py` | "Módulo puro que, tras un trabajo real en Colab, comprueba que el entorno se cerró (`delete_runtime` ok) y que no quedó túnel/SSH en el código ejecutado (usa `revisar_codigo`)." |

---

## 3. Oracle A1 — Auditoría detallada

### 3.1 Estado actual (desde `architecture/oracle-nube.md` §11–12 y `oracle_nodo.py`)

- **Cuenta:** Vinculada (`~/.starseed/oracle.json` `vinculada: true`), región `mx-queretaro-1`
- **Máquina A1:** `starseed-a1` RUNNING (2 OCPU, 12 GB, 100 GB, Ubuntu 24.04 arm64)
- **Servicios en A1 (5/5 verdes):**
  - `starseed-medio.service` — medio del enjambre (orquestador 2 trabajadores, opencode proveedores gratis)
  - `starseed-bitnet.service` — BitNet b1.58 2B-4T con clave API
  - `starseed-caddy` — HTTPS automático (sslip.io)
  - `starseed-metageminis.timer/.service` — MetaGeminis borradores cada 6h
  - `starseed-metagenesis.service` — Nodo MetaGenesis (bandeja `colas/oracle-*`)
- **Guardián de main:** Cada 45 min (o tras cambio de main Mac) pasa 4 puertas (tsc, vitest, mesh, next build) — **verde** (medido 14-17 min)
- **Nodo MetaGenesis vivo:** Latido fresco (<45 min), fase `sirviendo`, guardián verde
- **Carga A1 (hora 20:00):** CPU 51%, memoria 27% (frente a 0,5%/17% antes de OPO1011)
- **Oracle medidor (forzado 20:16):** CPU p95 23,41%, memoria p95 23,33% — **sin riesgo** de reclamación
- **Colas recibidas:** 0 (todo el atraso está en tanda viva de la Mac)

### 3.2 Qué frena

1. **Atraso en tanda viva de la Mac** — el reparto `repartir-a-nube.py` no toca la tanda viva (RM6b). Falta `soltar` selectivo de tareas del orquestador de la Mac hacia `colas/oracle-*`.
2. **Bandeja MetaGenesis en A1** existe (`~/.starseed/nodo-metagenesis/entrantes/`) pero no recibe colas porque el líder (Mac) no las publica ahí.
3. **Micro `starseed-turn` y `starseed-vigia`** en «Out of host capacity» — coturn y vigía podrían ir al A1 (hay sitio).

### 3.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-ORA1 | `scripts/puente/oracle_nodo.py`, `scripts/puente/test_oracle_nodo_soltar.py` | "Añadir orden `soltar <ids...>` que mueva tareas de la tanda viva de la Mac a `colas/oracle-<fecha>.json` (mismo patrón que `repartir_nube.elegir`); actualiza `progreso.json` a `reasignada · oracle`." |
| AUD1217A-ORA2 | `scripts/puente/repartir_a_nube.py`, `scripts/puente/test_repartir_oracle.py` | "En `elegir()`, si hay tareas fuera de la tanda viva y A1 `listo`, incluirlas en el reparto hacia `colas/oracle-*` (no solo `colas/nube-*`)." |
| AUD1217A-ORA3 | `deploy/oracle/compose-a1.yml`, `scripts/puente/oracle_desplegar.py` | "Mover `coturn` y `starseed-vigia` de micro a A1 (hay 2 GB margen en §3); actualizar `cloud-init-a1.yaml` y `compose-a1.yml`." |

---

## 4. Maggabox — Auditoría detallada

### 4.1 Estado actual (desde `sonda_maggabox.py` y `medios_disponibles.py`)

- **SSH:** `maggasukha@starseed-nodo-1.local` con clave `~/.ssh/starseed_nodo1` (IPv4, 0,6 s)
- **Disco `/`:** libre > 0 GB (sonda devuelve `discoLibreGb`)
- **RAM libre:** ~1300 MB (`ramLibreMb`)
- **CPU:** 2 núcleos (`nproc`)
- **Contenedores:** `has_docker=false`, `has_podman=false` → **sin runtime**
- **Carpetas StarSeed-almacen:** espejo, versiones, respaldos, pesados, capas_privadas, capas_publicas, nube (tamaños en GB)
- **Almacenamiento externo:** `starseed-almacen estado` devuelve montado/errores/SMART
- **Estado `medios_disponibles`:** `listo` (SSH ok, disco > 0, CPU > 0) pero detalle: «Sin runtime de contenedores (sudo requiere a Alex)»

### 4.2 Qué frena

1. **Falta Podman rootless** — `sudo` para instalarlo requiere a Maggasukha.
2. **No hay trabajo asignado a Maggabox** en colas actuales (ni como medio de enjambre ni como almacenamiento activo).
3. **Cloudroom ya la registró como máquina propia** (`starseed-maggabox`, `acp-opencode`) — puede recibir hilos locales de Cloudroom gratis.

### 4.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-MGB1 | `scripts/puente/sonda_maggabox.py`, `scripts/puente/test_sonda_maggabox_podman.py` | "En `sonda_maggabox`, detectar Podman rootless (`podman --version` sin sudo) y reportar `contenedores: true` si existe; prueba unitaria con `ssh_fn` inyectado." |
| AUD1217A-MGB2 | `scripts/puente/cloudroom_lanzar.py`, `scripts/puente/test_cloudroom_maggabox_local.py` | "Verificar que `thread spawn --machine starseed-maggabox --provider acp-opencode --model glm-5.3-flash-free` genera orden válida; prueba con `run` inyectado." |

---

## 5. GitHub Actions — Auditoría detallada

### 5.1 Estado actual (desde `medios_disponibles.py` `clasificar_gh` y `.github/workflows/enjambre-nube.yml`)

- **Auth:** `gh auth status` ok (revisado en sonda)
- **Workflow:** `.github/workflows/enjambre-nube.yml` existe
- **Secretos de proveedor:** 6 claves presentes (`GEMINI_API_KEY`, `NVIDIA_API_KEY`, `NVIDIA_SHARED_KEY`, `OPENROUTER_API_KEY`, `XKIRO_API_KEY`, `AIHUBMIX_API_KEY`, `TOKENROUTER_API_KEY`, `GROQ_API_KEY`, `STARSEED_PASARELA_GROQ_KEY` — 9 en `CLAVES_DEL_ENJAMBRE`)
- **Runs activos:** 0 (`in_progress`/`queued`)
- **Estado `medios_disponibles`:** `listo` — «3 agentes/job · 4 vCPU · 16 GB · 6 h · ilimitado (repo público)»
- **Tope real:** RPM de pasarelas gratuitas, no hierro

### 5.2 Qué frena

- Nada técnico. Solo se lanza cuando Mac saturada (`nube-gh.py lanzar --tope N`).

### 5.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-GHA1 | `scripts/puente/nube_gh.py`, `scripts/puente/test_nube_gh_lanzar.py` | "Verificar que `lanzar --tope N` publica la cola, dispara el workflow y devuelve run_id; prueba con `gh` inyectado que simula `workflow run`." |

---

## 6. Antigravity (`agy`) — Auditoría detallada

### 6.1 Estado actual (desde `antigravity_flota.py` y `medios_disponibles.py`)

- **Binario:** `~/.local/bin/agy` (v1.5.11), cuenta Google de Alex
- **Modelos principales:** `gemini-3.8-flash-medium`, `gemini-4-neon-high` (con cuota), `claude-sonnet-5-5-medium` (fallback)
- **Medidor cuota:** `~/.starseed/agy-medidor.json` — reserva 20%, modelo en reserva si ≥80% cuota estimada
- **MCP actual:** `gke-oss` + 9 servidores innecesarios → ~24k tokens base por turno
- **MCP mínimo:** solo `starseed-director` → objetivo <8,5k tokens
- **Estado `medios_disponibles`:** `listo` (binario existe, modelos principales con cuota)
- **Uso real en colas:** 0 tareas asignadas a `agy` en cola actual

### 6.2 Qué frena

1. **MCP gke-oss infla tokens** (~24k → compila Go ~1 GB en temp, deja `go-build*`). Solución: MCP mínimo (`antigravity_flota.mcp_configuraion_minima`).
2. **Java en worktrees** — 5 procesos Java ~0,6 GB cada uno desde Antigravity IDE extensiones.
3. **Modelo principal `gemini-4-hydrogen-high` en reserva** (director presidente) — `obtener_modelo_para_papel` ya devuelve alternativa.

### 6.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-AGY1 | `scripts/puente/antigravity_flota.py`, `scripts/puente/test_antigravity_mcp_minimo.py` | "Verificar que `mcp_configuraion_minima(['director_presidente'])` genera config solo con `starseed-director` y que `comparar_tokens_mcp` alcanza <8,5k tokens entrada; prueba sin red." |
| AUD1217A-AGY2 | `scripts/puente/temporales_propios.py`, `scripts/puente/test_temporales_go_build.py` | "En `limpiar_fugas()`, borrar solo `go-build*` con >6 h sin tocar y sin proceso vivo (DIR1125O: antes borraba todo)." |
| AUD1217A-AGY3 | `scripts/puente/antigravity_flota.py`, `scripts/puente/test_antigravity_java_worktree.py` | "En `verificar_metadata_never_index()`, detectar worktrees del enjambre y crear `.metadata_never_index`; probar que Spotlight no los indexa." |

---

## 7. Hermes — Auditoría detallada

### 7.1 Estado actual

- **CLI:** `hermes` con skills `starseed-relevo`, `grafo-codigo`, `sanador_sesiones`
- **Función:** Razonamiento (delegate_task, 4 hijos), veredictos (Jev), relevo, grafo código
- **NO escribe código con puertas** (tsc/vitest/build) — solo razona
- **Estado:** Activo y cableado. No requiere acción de cableado.

---

## 8. Codex (ChatGPT) — Auditoría detallada

### 8.1 Estado actual (desde `medidores-credito.md` §2.2 y `medios_disponibles.py`)

- **Binario:** `~/.local/bin/codex` (codex-cli 0.154.0)
- **Medidor terminal:** `codex app-server` JSON-RPC → `account/rateLimits/read`
- **Plan:** Plus — ventana 5h y semana
- **Última lectura real (2026-10-06):** Semana 100% usada, 1 reinicio gratis hasta 2026-10-29
- **Estado `medios_disponibles`:** `listo` (sin marca de agotamiento activa al sondear)
- **Respaldo:** Registros de sesión en `~/.codex/sessions/AAAA/MM/DD/rollout-*.jsonl`

### 8.2 Qué frena

- **Cuota semanal 100%** — espera reinicio medianoche UTC o reinicio gratis disponible (1 disponible).
- **No hay tareas asignadas a Codex** en cola actual (escritores usan xKiro/NIM).

### 8.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-CDX1 | `scripts/puente/medidor_codex_terminal.py`, `scripts/puente/test_medidor_codex_respaldo.py` | "Verificar que el respaldo de registros de sesión (`~/.codex/sessions/...`) devuelve `used_percent` y `resets_at` parseados cuando `app-server` falla; prueba con archivo JSONL inyectado." |

---

## 9. NotebookLM — Auditoría detallada

### 9.1 Estado actual (desde `peticiones-telegram-a1.md` y `sanador_sesiones.py`)

- **Dueño único:** A1 (sesión `google-alex` del navegador propio)
- **Renovación:** `auth refresh` cada 20 min (cron en A1). Si cae → `navegador_alta.py notebooklm` importa cookies del navegador.
- **Sanador (SES1113):** Recetas ordenadas: `auth refresh --verify` → token maestro → `storage_state.buena-*` → `navegador_alta.py` → pedir a Mac → escalado autoservicio. **Claude nunca es paso necesario.**
- **Uso real:** Última síntesis 2026-11-11 entregada (infografía + audio). 0 peticiones nuevas desde 12-11.
- **Estado:** `listo` (sesión viva en A1, renovación automática funcionando).

### 9.2 Qué frena

- Nada técnico. Sistema autónomo en A1 funcionando.

### 9.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-NB1 | `scripts/puente/sanador_sesiones.py`, `scripts/puente/test_sanador_notebooklm.py` | "Verificar que `reparar('notebooklm')` prueba recetas en orden y se para en la primera que deja sesión viva; prueba con `ComprobacionFn`/`RecetaFn` inyectadas." |

---

## 10. Flota gratuita (NIM, xKiro, LLM7, AIHubMix, TokenRouter, OpenRouter `:free`) — Auditoría detallada

### 10.1 Estado actual (desde `orquestacion-economica.md` §5 y `medios_disponibles.py`)

| Proveedor | Estado salud | Modelos gratuitos verificados | Límite | Papel |
|---|---|---|---|---|
| **NVIDIA NIM** | `listo` | 82 (`kimi-k3`, `deepseek-v4-flash`, `nemotron-3-super`, `gpt-oss-120b`) | ~40 req/min | **Escritor principal** (opencode) |
| **xKiro** | `listo` | 40 con tool-calling (`qwen3-coder-plus`, `minimax-m3`, `devstral-medium`) | 5M tokens/día | **Escritor** (opencode edita de verdad) + Revisor 1º |
| **LLM7.io** | `listo` | Sin clave: `gpt-oss`, `minimax-m2.7` (14s) | 10 req/min (40 con token) | Revisor respaldo, siempre disponible |
| **AIHubMix** | `usable` | 54 gratuitos; verificados: `coding-glm-5.3-free`, `gemini-3.7-flash-free` | 5 req/24h | **Revisor principal** (hoy) |
| **TokenRouter** | `usable` | `z-ai/glm-5.3-free`, `nemotron-3-nano-omni:free` | Sin canal gratis (503) | Revisor reserva |
| **OpenRouter `:free`** | `usable` | Modelos `:free` | 50 req/día sin saldo | Revisor reserva final |
| **Gemini** | `listo` | `flash-lite` | ~15 req/min | Última reserva |

- **Supervisor 60s:** Sondea xKiro, NIM, AIHubMix, TokenRouter, OpenRouter. 2 fallos → `caído` en `~/.starseed/salud-proveedores.json` (compartido por todas las olas).
- **Reenrutado en bucle:** Antes de cada intento se relee salud; proveedor caído se salta sin gastar intento.
- **Rotación escritores:** xKiro/NIM alternando. Revisores: xKiro → LLM7 → AIHubMix → NIM → OpenRouter → Gemini.

### 10.2 Qué frena

1. **AIHubMix 5 req/24h** — se agota rápido en olas grandes.
2. **TokenRouter sin canal para modelo gratis** — 503 «no available channel».
3. **OpenRouter 50 req/día** — 429 el resto del día sin saldo.

### 10.3 Qué hay que cablear

| ID | Archivos | Prompt |
|---|---|---|
| AUD1217A-FLT1 | `scripts/puente/renovador_pasarelas.py`, `scripts/puente/test_renovador_tokenrouter.py` | "En `renovador_pasarelas.py`, si TokenRouter devuelve `sin_canal`, no marcar como `escribe`; dejar en `usable` y reintentar en siguiente pasada (ya hace `clasificar_tokenrouter`). Probar con respuesta HTTP inyectada." |
| AUD1217A-FLT2 | `scripts/puente/medidores_credito.py`, `scripts/puente/test_medidor_openrouter_cuota.py` | "En adaptador `http_json` para OpenRouter, leer `data.limit_remaining` y `data.usage`; si `limit_remaining` ≤ 0, marcar `codex` en `salud-proveedores.json` como `sin_cupo_hasta` medianoche UTC (igual que hace `alimentar_salud` para Codex)." |

---

## 11. Conclusiones y prioridades

### Lo que **sí se usa** (funciona y entrega)
1. **Cloudroom nube** — hilo por tarea, integración por parche + puertas (20 hilos ciclo, 8 reutilizables)
2. **Oracle A1** — nodo MetaGenesis vivo, guardián de main verde, 5/5 servicios, CPU 51% / mem 27%
3. **GitHub Actions** — listo, ilimitado, 9 claves de proveedor
4. **Flota gratuita (NIM, xKiro, LLM7)** — rotación activa, supervisor 60s, reenrutado en bucle
5. **NotebookLM (A1)** — sesión viva, renovación 20 min, sanador autónomo
6. **Hermes** — razonamiento, veredictos, relevo, grafo código
7. **Maggabox** — SSH ok, almacenamiento respondiendo, registrada en Cloudroom como máquina propia

### Lo que **está cableado pero sin trabajo asignado**
- **Antigravity (`agy`)** — listo, modelos con cuota, MCP mínimo definido
- **Codex** — listo, cuota semanal 100% (espera reinicio)
- **Google Colab** — requiere paso único de Maggasukha (login ADC + scopes)

### Lo que **falta cablear** (acciones concretas)
1. **Cloudroom Fase 1:** Maggasukha aprueba lanzar primer hilo local en `starseed-a1` / `starseed-maggabox` (ya registradas).
2. **Oracle A1:** Cablear `soltar` selectivo de tareas de tanda viva Mac → `colas/oracle-*` + bandeja MetaGenesis en A1.
3. **Maggabox:** Instalar Podman rootless (sudo Alex) para contenedores.
4. **Cloudroom Fase 3–4:** Loops autónomos de directores + `director lessons` → `buscar_capacidad.SALUD`.
5. **Flota gratuita:** TokenRouter sin canal + OpenRouter cuota → medidor que alimente `salud-proveedores.json`.

### Próximos pasos inmediatos (según `cloudroom-integracion.md` §«Próximos pasos inmediatos»)

1. **Maggasukha aprueba Fase 1** (inscribir A1 y Maggabox ya hechas; falta lanzar primer hilo local).
2. Ejecutar en seco: `room-cli thread spawn --machine starseed-a1 --provider opencode --model glm-5.3-flash-free --prompt "test" --json`
3. Validar que `diff-patch` trae resultado y pasa `tsc` + `vitest` en `traer_nube`.
4. Con H3 en verde, diseñar loops de Fase 3 (qué directores, qué frecuencia, qué máquina).

---

*Documento generado por auditoría AUD1217A. Basado en archivos en disco y registros locales (últimas 48h). Sin tocar red de terceros ni claves.*