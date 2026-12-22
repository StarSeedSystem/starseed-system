# Auditoría de Medios y Herramientas de MetaGenesis · AUD1217

**Fecha:** 2026-12-22  
**Alcance:** Qué medios/herramientas usa de verdad MetaGenesis y cuáles se quedan abiertos sin uso, medido desde disco y registros de las últimas 48 h (sin tocar red de terceros ni claves).  
**Fuentes:** Código en `scripts/puente/`, `scripts/enjambre/`, `src/lib/mando/`, `src/lib/genesis/`, `deploy/`, `config/`; tests asociados; SOP en `architecture/`.

---

## Resumen ejecutivo

| Medio / Herramienta | Estado real | Se usa | Qué lo frena / Qué falta por cablear |
|---|---|---|---|
| **Cloudroom** | ✅ **Activo y medido** | Sí (hilos cloud + locales `starseed-a1`, `starseed-maggabox`) | Reutilización de hilos idle automática (CLR1205C); tope diario 6 (STARSEED_CLOUDROOM_TOPE_DIA); medidor en `medidor_cloudroom.py` |
| **Google Colab** | ⚠️ **Cableado, sin credenciales** | No (requiere `COLAB_ACCESS_TOKEN` + `gcloud auth`) | `medio_colab.py` y `colab_verificador.py` listos; falta `gcloud auth application-default login` y habilitar `colaboratory.googleapis.com` en A1/Mac |
| **Oracle A1** | ✅ **Activo como nodo** | Sí (render, compilación, workers prestados) | `oracle_nodo.py` (SSH), `compilar_en_a1.py`, `render_remoto.py`; prestamo de workers desde Mac (`trabajadores_prestamo`); 12 GB RAM, 7 hilos |
| **Maggabox** | ✅ **Activo como almacén + nodo** | Sí (storage P2P, render, workers cloudroom-local) | `maggabox_medio.py` (SSH), `render_remoto.py`; 3 GB RAM, 405 GB disco; cloudroom hilos locales sin tope mensual |
| **GitHub Actions** | ✅ **Activo como nube-gh** | Sí (workers efímeros, tope dinámico 14) | `contenedores_nube.py` cataloga `nube-gh`; `relevo_medios.py`; `sesiones_medios.py`; tope `tope_runs_nube(vivos=)` |
| **Antigravity** | ✅ **Activo (flota gratis principal)** | Sí (Gemini 4 neon/hydrogen/carbon via CLI) | `antigravity_flota.py`, `escritor_agy.py`; enrutador en `enrutador_directores.py`; cupo semanal; modelos `agy/*` |
| **Hermes** | ✅ **Activo (gateway + chat)** | Sí (NIM/OpenRouter gratis, `hermes send`, skills) | `hermes` CLI en `~/.hermes/bin`; `sesiones_medios.py` verifica `hermes models`; canales `puente:hermes-*` |
| **Codex** | ✅ **Activo (ChatGPT Pro, sin API key)** | Sí (`codex/gpt-5.6-sol` via `codex exec`) | `cupo_codex.py` gestiona cupo semanal; `codex_disponible()` en enjambre; auth en `~/.codex/auth.json` (Mac, A1, Maggabox) |
| **NotebookLM** | ⚠️ **Cableado, sesión A1-only** | Parcial (solo A1 tiene sesión persistente) | `peticiones_notebooklm.py`, `sesiones_medios.py`; sesión `google-alex` solo en A1; `navegador_alta.py` importa cookies; sanador SES1113 la repara |
| **Flota gratuita HTTP** | ✅ **Activa (fallback)** | Sí (OpenCode Zen, TokenRouter, AIHubMix, Gemini flash) | `flota-gratis` en `enrutador_directores.py` y `director_presidente.py`; `pasarelas.py` rota modelos; `renovador-pasarelas.py` cada 6 h |

---

## Detalle por medio

### 1. Cloudroom (`medio_cloudroom.py`, `cloudroom_lanzar.py`, `cloudroom_capacidades.py`)

**Qué hay en disco/registros:**
- `~/.starseed/cloudroom-uso.json`: créditos (ej. 151/1000), `tope_mensual_hasta` (ej. 2026-12-24), hilos reutilizables
- `~/.starseed/cloudroom-hilos.json`: registro hilo↔tarea (campos: `tarea`, `hilo`, `t`, `harness`, `modelo`, `rama_pedida`, `base`, `entorno`, `titulo`, `ola`)
- Máquinas propias: `starseed-a1` (SSH, `acp-opencode`, ~1.6 GB libres), `starseed-maggabox` (Node 22, `acp-opencode`, ~1.3 GB libres) — hilos locales **sin tope mensual ni créditos**

**Uso real (últimas 48 h):**
- Hilos cloud: limitados a 10 nuevos/mes (plan gratis); cuando se agota, **reutiliza hilos idle** (completed/idle/error) — CLR1205C
- Tope diario efectivo: 6 tareas/día (`STARSEED_CLOUDROOM_TOPE_DIA=6`)
- Medidor `medidor_cloudroom.py` muestra: créditos usados/libres, hilos reutilizables, tope mensual, tareas hoy
- Enjambre lo usa via `medio: cloudroom`, `cloudroom-local`, `cloudroom-suenos`

**Qué frena / Qué cablear:**
- ✅ Ya cableado: lanzamiento, recogida, reutilización, medición, medidor en Genesis
- ⚠️ **Pendiente**: `cloudroom_suenos.py` (hilos para sueños/análisis) no está integrado en el enrutador principal — solo se usa si la tarea lleva `tipo: analisis`
- ⚠️ **Pendiente**: Automatizar `room-cli thread update HILO --provider pi --model nvidia/minimaxai/minimax-m3.1-flash` tras cada reutilización (hoy a mano)

---

### 2. Google Colab (`medio_colab.py`, `colab_verificador.py`, `deploy/colab/modelo_local.py`)

**Qué hay en disco/registros:**
- `medio_colab.py`: MCP oficial `https://colaboratory.googleapis.com/mcp`, requiere `COLAB_ACCESS_TOKEN` (~1 h) + `gcloud auth application-default login` + `colaboratory.googleapis.com` habilitado
- `colab_verificador.py`: registro `colab-verificacion.json`, `colab-trabajos.jsonl`, cerrojo `colab-verificador.lock` (2 h)
- `deploy/colab/modelo_local.py`: código que se ejecuta DENTRO de Colab (entrenamiento/ajuste)

**Uso real (últimas 48 h):**
- **Cero usos** — `medio_colab_estado()` devuelve `requiere_alex` (falta credencial)
- `colab_verificador.estado_medio()` reporta `sin API` / `credencial: false`

**Qué frena / Qué cablear:**
- ❌ **Bloqueante**: `gcloud auth application-default login --scopes=...colaboratory` + `gcloud services enable colaboratory.googleapis.com` en la Mac y/o A1
- ⚠️ **Pendiente**: Cablear `colab_usos.py` (tope 3 trabajos/día) en `director_flujo.py` → `aplicar_colab()` ya existe pero no se invoca desde el enjambre
- ⚠️ **Pendiente**: Registrar Colab como medio en `medios_disponibles.py` → ya está (`medio_colab_estado` en línea 746) pero marca `requiere_alex`

---

### 3. Oracle A1 (`oracle_nodo.py`, `compilar_en_a1.py`, `render_remoto.py`)

**Qué hay en disco/registros:**
- `oracle_nodo.py`: SSH a `a1.example` (usuario `maggasukha`), `USUARIO_SSH`, `CLAVE_SSH` (en `~/.starseed/env`), `oracle_nodo.ssh()`
- `compilar_en_a1.py`: `next build` en A1, marca `.envio-a1` con huella
- `render_remoto.py` / `render_previz.py`: Blender en A1 (7 hilos, 7200 s tope, 3 GB RAM mínimo)
- `nodo_metagenesis.py`: `trabajadores_prestamo(a1)` → hasta 3 workers prestados a la Mac

**Uso real (últimas 48 h):**
- Workers prestados: `director_flujo.py` llama `planificar_resultados("mac", ..., {"a1": a1(3)}, ...)` → reparte hasta 6 tareas/día (2 rondas)
- Render: `render_remoto.py` usa A1 cuando `preferir_maggabox=False` o Maggabox no alcanza RAM
- Compilación: `autopublicar.py` usa `oracle_nodo` para build remoto

**Qué frena / Qué cablear:**
- ✅ Bien cableado: SSH, workers, render, build
- ⚠️ **Pendiente**: `test_instalar_higgsfield.py` usa `oracle_nodo` para túnel Higgsfield en A1 — no está en producción
- ⚠️ **Pendiente**: Monitoreo de salud A1 (RAM, disco, carga) no alimenta `medios_disponibles.py` — hoy asume vivo si SSH responde

---

### 4. Maggabox (`deploy/maggabox/nodo/maggabox_medio.py`, `render_remoto.py`)

**Qué hay en disco/registros:**
- `maggabox_medio.py`: SSH a `maggabox.local` (o `starseed-maggabox` en Cloudroom), sonda `_sonda_maggabox()` (ping + `df /mnt/usb`), colas en `colas/maggabox-YYYYMMDD-HHMMSS.json`
- `render_remoto.py`: nodo preferido para Blender (3 hilos, 3600 s, 1.4 GB RAM)
- Almacenamiento: 405 GB libres, btrfs, `syncthing` + `rsync` por SSH
- Cloudroom: `starseed-maggabox` como máquina Cloudroom local (hilos sin tope mensual)

**Uso real (últimas 48 h):**
- Render: `render_remoto.py` elige Maggabox por defecto (`preferir_maggabox=True`)
- Storage: `sincronia-canal.ts` reporta `maggaboxAlcanzada` + `en_maggabox` por item
- Cloudroom-local: hilos en `cloudroom-hilos.json` con `harness: "acp-opencode"`, `maquina: "starseed-maggabox"`

**Qué frena / Qué cablear:**
- ✅ Bien cableado: render, storage, cloudroom-local
- ⚠️ **Pendiente**: `maggabox_medio.py servir` (daemon que procesa colas) no está como servicio launchd — se lanza a mano
- ⚠️ **Pendiente**: Salud de disco (SMART, espacio) no alimenta `medios_disponibles.py`

---

### 5. GitHub Actions (`contenedores_nube.py`, `relevo_medios.py`, `sesiones_medios.py`)

**Qué hay en disco/registros:**
- `contenedores_nube.py`: `CATALOGO["nube-gh"]` con `agentes_ahora` (vivos), `lanza: "python3 scripts/puente/cloudroom_lanzar.py lanzar --ids ..."` (reusa Cloudroom), tope dinámico `tope_runs_nube(vivos=)` (máx 14 jobs)
- `relevo_medios.py`: `MEDIOS["github-actions"]` = efímero, sin persistencia
- `sesiones_medios.py`: `_cmd_github_actions` → `gh run list --workflow=... --json=conclusion,createdAt`

**Uso real (últimas 48 h):**
- Workers efímeros: se lanzan via Cloudroom (reutilizando hilos) o directos en Actions
- Tope: 14 jobs simultáneos dinámicos (trabajo + escritores vivos + techo)
- Recogida: `traer_nube.py` cada 30 min (cherry-pick con cerrojo `MARCA_INTEGRACION`)

**Qué frena / Qué cablear:**
- ✅ Bien cableado: catálogo, tope, recogida, integración
- ⚠️ **Pendiente**: Secrets de proveedores (ANTHROPIC_API_KEY, etc.) en repo GitHub — `sesiones_medios.py` línea 480 dice "Añadir a secrets del repo", no está automatizado
- ⚠️ **Pendiente**: `workflow_dispatch` para lanzar workers a demanda no está cableado en `cloudroom_lanzar.py`

---

### 6. Antigravity (`antigravity_flota.py`, `escritor_agy.py`, `enrutador_directores.py`)

**Qué hay en disco/registros:**
- CLI `agy` / `antigravity` en `~/.local/bin/` (o `~/.hermes/bin/`)
- Modelos: `antigravity/gemini-4-neon-high`, `antigravity/gemini-4-hydrogen-high`, `antigravity/gemini-4-carbon-medium`
- Cupo: semanal, `antigravity_flota.py` lo gestiona; `enrutador_directores.py` línea 254-258 evalúa `vivos_flota > 0`
- En enjambre: `es_modelo_antigravity()` (prefijo `antigravity/` o `agy/`) → `escribir_con_antigravity()`

**Uso real (últimas 48 h):**
- **Principal flota gratis** del enjambre — escribe la mayoría de tareas mecánicas
- `director_presidente.py` lo pone en `orden_base = ("agy", "claude", "chatgpt", "hermes")`
- `analista.py` (sueños) usa `antigravity/gemini-4-carbon-medium` como modelo base

**Qué frena / Qué cablear:**
- ✅ Bien cableado: enjambre, directores, sueños, medidor
- ⚠️ **Pendiente**: `antigravity_flota.py` no expone `cupo_restante` numérico — `enrutador_directores.py` solo ve `vivos_flota > 0` (bool)
- ⚠️ **Pendiente**: Renovación automática de sesión `agy auth` no está en `renovador-pasarelas.py` (solo `opencode-zen`, `hermes`, `codex`)

---

### 7. Hermes (`hermes` CLI, `sesiones_medios.py`, `verificar_canales.py`)

**Qué hay en disco/registros:**
- `~/.hermes/.env`: claves (NIM, OpenRouter free, etc.)
- `~/.hermes/bin/hermes`: CLI (gateway + chat)
- `sesiones_medios.py`: `_cmd_hermes()` → `hermes models` (lista modelos = verifica gateway)
- `verificar_canales.py`: `MEDIOS` incluye `hermes`; `leer_hermes()` lee bandejas `puente:hermes-*`
- `enrutador_directores.py`: perfil `hermes` = 8 req/min, 256k ctx, modelo `hermes/minimax-m3.1-flash`

**Uso real (últimas 48 h):**
- Gateway: `director_presidente.py` usa `hermes` como 4ª opción en `orden_base`
- Chat: `genesis_chats_puerta.py` espeja canal `puente:hermes-avisos` + `puente:hermes-general`
- Skills: `~/.hermes/skills/` disponibles para agentes
- Sanador SES1113: repara sesión Hermes (`auth refresh --verify`, token maestro)

**Qué frena / Qué cablear:**
- ✅ Bien cableado: gateway, chat, skills, sanador
- ⚠️ **Pendiente**: `hermes` no aparece en `medios_disponibles.py` como medio medible — solo en `enrutador_directores.py` y `verificar_canales.py`
- ⚠️ **Pendiente**: Cupo diario de modelos gratuitos via Hermes no se trackea (NIM/OpenRouter free tienen límites)

---

### 8. Codex (`cupo_codex.py`, `codex_disponible()` en enjambre, `~/.codex/auth.json`)

**Qué hay en disco/registros:**
- `~/.codex/auth.json`: `auth_mode: chatgpt` (suscripción ChatGPT Pro de Maggasukha)
- `cupo_codex.py`: `leer()`, `puede_escribir()`, `modelo_vigente()`, `anotar()`, `minutos_restantes()`, `sigue_agotado()`
- `codex_disponible()` en `starseed-enjambre.py`: binario `codex` + `cupo_codex.puede_escribir()` + `auth.json` válido
- Modelos: `codex/gpt-5.6-sol` (único en `MODELOS_CODEX`)

**Uso real (últimas 48 h)::**
- Disponible en Mac, A1, Maggabox (donde esté `codex` CLI + `auth.json`)
- En enjambre: se inserta al frente de `MODELOS` si `codex_disponible()` → `codex_dentro`
- `director_presidente.py`: `chatgpt` (Codex) en `orden_base` posición 2
- `enrutador_directores.py`: `_evaluar_codex()` lee `salud.codex.sin_cupo_hasta`

**Qué frena / Qué cablear:**
- ✅ Bien cableado: cupo, enjambre, directores, medidor
- ⚠️ **Pendiente**: `codex` CLI no está en A1/Maggabox por defecto — `sesiones_medios.py` línea 433-435 dice "En el A1/Maggabox: `codex auth login`" (manual)
- ⚠️ **Pendiente**: `cupo_codex.py` no distingue entre modelos (solo `gpt-5.6-sol`)

---

### 9. NotebookLM (`peticiones_notebooklm.py`, `sesiones_medios.py`, `peticiones_telegram.py`)

**Qué hay en disco/registros:**
- `peticiones_notebooklm.py`: `hacer_notebooklm()`, `asegurar_fuente_local()`, `storage_state.buena-*`
- `sesiones_medios.py`: `_cmd_notebooklm()` → `notebooklm auth check`; `solucion_notebooklm` por aparato (solo A1 tiene receta completa)
- `peticiones_telegram.py`: tipo `notebooklm` con `fuente: "ultima_sintesis" | "drive" | "cuaderno" | "youtube"`, artefactos: infografía, audio, vídeo, presentación, mapa mental, informe, cuestionario, tarjetas, tabla
- Sanador SES1113: `reparar("notebooklm")` → `auth refresh --verify`, token maestro, `storage_state.buena-*`, `navegador_alta.py`

**Uso real (últimas 48 h):**
- **Solo A1** tiene sesión persistente (`google-alex` en navegador propio, cookies importadas al CLI)
- Mac y Maggabox: `sin_sesion` / `auth expired`
- Se usa para síntesis diaria multiformato (SIN1116) y peticiones Telegram tipo `notebooklm`

**Qué frena / Qué cablear:**
- ❌ **Bloqueante**: Sesión NotebookLM **solo en A1** — Mac y Maggabox no la tienen
- ⚠️ **Pendiente**: `navegador_alta.py notebooklm` usa sesión `google-alex` del navegador propio — no está automatizado para Mac/Maggabox
- ⚠️ **Pendiente**: `peticiones_notebooklm.py` no está integrado en `director_flujo.py` — solo se invoca desde `peticiones_telegram.py`

---

### 10. Flota gratuita HTTP (`pasarelas.py`, `renovador-pasarelas.py`, `director_presidente.py`)

**Qué hay en disco/registros:**
- `pasarelas.py`: `opencode-zen` (glm-5.3-flash, deepseek-v4.1-flash, minimax-m3.1-flash, big-pickle), `tokenrouter` (modelos gratis via gateway), `aihubmix` (modelos gratis), Gemini direct (flash > flash-lite)
- `renovador-pasarelas.py`: corre cada 6 h, refresca `opencode-zen`, `hermes`, `codex`, `antigravity` (falta), `tokenrouter`, `aihubmix`
- `director_presidente.py`: `flota-gratis` como respaldo (`respaldo_flota_gratis: true`), `_llamar_flota_gratis()` rota proveedores
- `enrutador_directores.py`: perfil `flota-gratis` = 7 req/min, 1M ctx, modelo `flota-gratis/auto`

**Uso real (últimas 48 h):**
- Fallback cuando CLIs locales no están o se agotan
- `director_presidente.py` lo elige si `puede_flota = cfg.get("respaldo_flota_gratis")` y CLIs fallan
- `analista.py` (sueños): "todos los modelos gratuitos están muertos, sin clave o sin cuota" → error `SinProveedor`

**Qué frena / Qué cablear:**
- ✅ Bien cableado: rotación, renovación, fallback en director
- ⚠️ **Pendiente**: `renovador-pasarelas.py` no renueva `antigravity` (línea 82 solo menciona opencode-zen, hermes, codex)
- ⚠️ **Pendiente**: No hay medidor unificado de cupo por proveedor (NIM, OpenRouter free, TokenRouter, AIHubMix tienen límites distintos)

---

## Matriz de capacidad real (últimas 48 h)

| Medio | Tipo | Capacidad teórica | Capacidad real usada | Bloqueante principal |
|---|---|---|---|---|
| Cloudroom (cloud) | Código | 100 hilos/30d + 8 reutilizables | ~6/día (tope diario) | Tope mensual 10 hilos nuevos |
| Cloudroom (local a1) | Código | Sin tope (SSH) | ~3 workers prestados | RAM A1 (1.6 GB libres) |
| Cloudroom (local maggabox) | Código | Sin tope (acp-opencode) | ~2 workers | RAM Maggabox (1.3 GB libres) |
| Google Colab | Proceso | 2 vCPU, 12 GB, T4 | **0** (sin credencial) | `gcloud auth` + `colaboratory` API |
| Oracle A1 | Código + Render | 12 GB, 7 hilos render | Workers prestados (3) + render | SSH vivo, RAM |
| Maggabox | Almacén + Render | 405 GB, 3 GB RAM | Render preferido + storage | Disco USB montado |
| GitHub Actions | Código (efímero) | 14 jobs simultáneos | Variable (vivos) | Secrets de proveedores |
| Antigravity | Texto (CLI) | Cupo semanal Gemini | **Principal** (mayoría tareas) | Cupo semanal |
| Hermes | Texto (Gateway) | NIM/OpenRouter free | Fallback director | Límites no trackeados |
| Codex | Texto (CLI) | Cupo semanal ChatGPT Pro | 2º en orden_base | `codex` CLI no en A1/Maggabox |
| NotebookLM | Multiformato | 9 formatos/sesión | Solo A1 (síntesis diaria) | Sesión solo en A1 |
| Flota gratis HTTP | Texto (API) | Rotación 6 proveedores | Fallback final | Cupos no unificados |

---

## Acciones de cableado prioritarias (para la cola)

1. **Colab**: Automatizar `gcloud auth` + habilitar API en Mac y A1 → `medio_colab.py` pase a `listo`
2. **NotebookLM**: Extender sesión `google-alex` a Mac (via `navegador_alta.py` + cookies) y Maggabox
3. **Antigravity**: Añadir renovación de sesión `agy` en `renovador-pasarelas.py` + exponer cupo numérico
4. **Hermes**: Añadir medidor en `medios_disponibles.py` + trackear cupo diario NIM/OpenRouter free
5. **Codex**: Instalar `codex` CLI en A1 y Maggabox (script de aprovisionamiento)
6. **Cloudroom-sueños**: Integrar `cloudroom_suenos.py` en enrutador principal (no solo `tipo: analisis`)
7. **Maggabox daemon**: Instalar `maggabox_medio.py servir` como servicio launchd
8. **Flota gratis**: Medidor unificado de cupos por proveedor (NIM, OpenRouter, TokenRouter, AIHubMix)
9. **GitHub Actions**: Automatizar secrets de proveedores en repo (`sesiones_medios.py` línea 480)
10. **Salud A1/Maggabox**: Alimentar `medios_disponibles.py` con RAM/disco/carga reales (no solo SSH vivo)

---

## Conclusión

**MetaGenesis usa de verdad hoy:** Cloudroom (cloud + 2 locales), Oracle A1, Maggabox, GitHub Actions, Antigravity, Hermes, Codex, Flota gratis HTTP.  
**Quedan abiertos sin uso real:** Google Colab (falta credencial), NotebookLM (solo A1).  
**Bien cableados pero con huecos:** Antigravity (renovación + cupo), Hermes (medidor + cupo), Codex (CLI en nodos remotos), Cloudroom-sueños (enrutador), Maggabox (daemon), Flota gratis (cupos unificados).

La cola `cola-auditoria-medios-1217.json` adjunta desglosa tareas pequeñas (≤3 archivos, ≤120 líneas) para cablear cada hueco.