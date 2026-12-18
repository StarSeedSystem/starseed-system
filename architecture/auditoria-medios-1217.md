# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

**Fecha:** 2026-12-18  
**Fuente:** Código en disco (`scripts/puente/*.py`), registros en `starseed_memory_root/`, colas de enjambre.  
**Alcance:** Medición desde lo que hay en disco y registros de 48 h (sin tocar red de terceros ni claves).

---

## Resumen ejecutivo

| Medio | Estado real | Uso medido | Qué lo frena | Qué hay que cablear |
|-------|-------------|------------|--------------|---------------------|
| **Cloudroom** | Usable (con hilos reutilizables y máquinas propias) | Hilos de nube + A1 + Maggabox; reutilización de `idle/completed/error` | Tope mensual 100 hilos/30 días; app cerrada si no hay trabajo; crédito no siempre sondeado | 1. Sondeo de créditos en cada pasada 2. Reutilización automática de hilos en `buscar_capacidad` 3. Modelo por tarea (rueda) en máquinas propias |
| **Google Colab** | Requiere_Alex (sin sesión ADC) | 0 trabajos en 48 h | Falta `gcloud auth application-default login` con scope `colaboratory` | 1. Guion de inicio de sesión único del dueño 2. Integración en `medios_disponibles` como medio de proceso bajo demanda |
| **Oracle A1** | Usable (vinculada, A1 RUNNING, nodo MetaGenesis vivo) | Nodo MetaGenesis anunciado por bus; Ollama qwen 4B disponible | Consumo > 0 frena el medio; riesgo de reclamación por ociosidad | 1. Medidor de consumo ya cableado (lee `oracle-consumo.json`) 2. Ollama A1 como escritor en `buscar_capacidad` |
| **Maggabox** | No_disponible (SSH falla / sonda sin respuesta) | 0 en 48 h | SSH `starseed-nodo-1.local` no conecta; Podman rootless no instalado | 1. Verificar `~/.ssh/starseed_nodo1` 2. Instalar Podman rootless 3. Sonda SSH en `medios_disponibles` |
| **GitHub Actions** | Listo (3 claves de proveedor, workflow presente) | Jobs en marcha variables; 14 máx. concurrentes | Sin escritores vivos con cupo no lanza jobs; tope dinámico por `tope_runs_nube` | 1. Ya cableado en `buscar_capacidad` / `repartir-a-nube` 2. Reaperturas potenciadas (1103) |
| **Antigravity (agy)** | Requiere_Alex (binario no encontrado) | 0 en 48 h | `agy` no instalado en `~/.local/bin/agy` ni PATH | 1. Instalar Antigravity CLI y `agy login` con cuenta Google de Alex |
| **Hermes** | Activo (bus de chat/notificaciones) | Canal Principal vivo; avisos de fichaje diarios | No es medio de cómputo; solo transporte de mensajes | Ya cableado: `director_chat.publicar`, `hermes send` |
| **Codex** | Listo (suscripción ChatGPT, sin marca de agotamiento) | Sesiones en ventana de 3 h | Cuota por ventana; no llega a la nube (solo Mac) | Ya cableado en `medios_disponibles` (`clasificar_codex`) |
| **NotebookLM** | Usado por A1 (síntesis diaria SIN1116) | 1 ejecución/día a las 08:30 (investigación profunda, 9 formatos) | Sesión expira a 20 min; requiere `auth refresh` o cookies de navegador | Ya cableado en `agente_sintesis.py` + `navegador_alta.py` |
| **Flota gratuita** | Parcial (NIM, OpenRouter :free, TokenRouter, AIHubMix, LLM7, abliteration, FreeLLMAPI, opencode Zen) | Variables; sondas de 1 token por proveedor en `buscar_capacidad` | Cuotas diarias (429), modelos retirados, canales sin disponibilidad (503) | Ya cableado: `renovador-pasarelas.py`, `sonda_escritor.py`, salud compartida |

---

## Detalle por medio

### 1. Cloudroom (`scripts/puente/medio_cloudroom.py`, `cloudroom_lanzar.py`, `cloudroom_suenos.py`)

**Qué hay en disco:**
- `~/.starseed/cloudroom-uso.json`: estado de uso, app abierta por dirección, enfriamientos, tope mensual, créditos, hilos reutilizables, máquinas propias.
- `~/.starseed/cloudroom-hilos.json`: registro de hilos (tarea, hilo, harness, modelo, rama, entorno, título, ola).
- `~/.starseed/cloudroom-agentes-apagados/`: plists de ayudantes del sistema parados.

**Máquinas propias registradas (CLR1212As):**
- `starseed-a1` (proveedor SSH, `acp-opencode`, ~1.6 GB libres)
- `starseed-maggabox` (Node 22.23.5, `acp-opencode`, ~1.3 GB libres)

**Hilos reutilizables:** Estados `idle`, `completed`, `error`, `failed` cuentan como capacidad aunque el tope mensual de hilos nuevos esté agotado (HTTP 429).

**Uso real (últimas 48 h según colas):**
- Cola `cola-nube-20261217-1741.json` cedió tareas a Cloudroom (ver `buscar_capacidad.py` paso 2a).
- `cloudroom_lanzar.py` lanza por prioridad las tareas que la Mac cede a la nube, siguiendo hilos abiertos (`seguir`) y lanzando nuevas (`lanzar`).
- Sueños (análisis) también usan Cloudroom (`cloudroom_suenos.py`).

**Qué lo frena:**
1. Tope mensual de 100 hilos nuevos / 30 días (plan gratis).
2. App cerrada si no hay trabajo que darle (`decidir_uso` no abre sin `hay_trabajo`).
3. Créditos no sondeados en cada pasada (solo en `_lectura_extra` opt-in).
4. Modelo único por defecto (`opencode/big-pickle`) causaba rate limit en máquinas propias (CLR1217A: ahora rueda de 3 modelos gratis).

**Qué hay que cablear (tareas pequeñas):**
- [ ] Sondeo de créditos (`room-cli usage`) en cada pasada de `buscar_capacidad` → `cloudroom_lanzar`.
- [ ] Reutilización automática de hilos `idle/completed/error` en `lanzar` (ya implementado en `leer_registro` + `hilos_reutilizables`).
- [ ] Rueda de modelos por tarea en máquinas propias (CLR1217A: `STARSEED_CLOUDROOM_MODELOS_MAQUINA`).
- [ ] Enfriamiento de modelo por cupo (30 min) y reanudación con otro modelo (`plan_reanudar_maquina`).

---

### 2. Google Colab (`scripts/puente/medio_colab.py`)

**Qué hay en disco:**
- MCP endpoint: `https://colaboratory.googleapis.com/mcp` (JSON-RPC `tools/call`).
- Credencial: `COLAB_ACCESS_TOKEN` o ADC (`~/.config/gcloud/application_default_credentials.json`).
- Proyecto de cuota: `COLAB_QUOTA_PROJECT` o `quota_project_id` del ADC.

**Estado real:** `requiere_alex` — no hay sesión de Google con permiso `colaboratory` en el ADC.

**Uso real:** 0 trabajos en 48 h.

**Qué lo frena:**
- Paso único del dueño: `gcloud auth application-default login --scopes=...colaboratory... && gcloud auth application-default set-quota-project ... && gcloud services enable colaboratory.googleapis.com`.
- Plan gratis: ≤12 h por entorno, GPU no garantizada (T4 primera elegible).
- Prohíbe túneles/SSH (`ngrok`, `cloudflared`, `ssh -R`, `sshd`, `localtunnel`).

**Qué hay que cablear:**
- [ ] Guion `iniciar_colab.command` que ejecuta el comando del dueño y verifica `medio_colab.py estado`.
- [ ] Integración en `medios_disponibles.py` → `clasificar_colab` (ya existe `estado_medio`).
- [ ] Trabajo bajo demanda: `medio_colab.py trabajo --archivo deploy/colab/modelo_local.py`.

---

### 3. Oracle A1 (`scripts/puente/medios_disponibles.py` → `clasificar_oracle`, `oracle_desplegar.py`)

**Qué hay en disco:**
- `~/.starseed/oracle.json`: vinculada, región, instancias (A1), nodo MetaGenesis.
- `~/.starseed/oracle-consumo.json`: leído por `medidor_oracle.py` cada 30 min (freno si gasto > 0, margen CPU/RAM, riesgo de reclamación).

**Estado real:** `usable` — vinculada, A1 RUNNING, nodo MetaGenesis vivo (latido < 45 min).

**Uso real:**
- Nodo MetaGenesis anunciado por bus (`origen: oracle` en `medios.json`).
- Ollama qwen 4B privado en A1 (`clasificar_ollama_a1` → `listo` si nodo vivo).

**Qué lo frena:**
- Consumo > 0 MXN → freno duro (`requiere_alex`).
- Riesgo de reclamación por ociosidad (A1 ocioso desde fecha X).
- Sin orquestador del enjambre anunciado → `usable` no `listo`.

**Qué hay que cablear:**
- [ ] Ollama A1 como escritor en `buscar_capacidad` → `escritores_en_la_nube` (ya en `clasificar_ollama_a1`).
- [ ] Medidor de consumo ya cableado (lee `oracle-consumo.json` en `clasificar_oracle`).

---

### 4. Maggabox (`scripts/puente/maggabox_medio.py`, `sonda_maggabox.py`)

**Qué hay en disco:**
- SSH a `maggasukha@starseed-nodo-1.local` con key `~/.ssh/starseed_nodo1`.
- Volúmenes: `/Volumes/Maggabit` (405 GB), `/Volumes/MaggabitTrabajo`, `/Volumes/MaggabitBoveda`.
- Colas en `colas/maggabox-*` (ramas Git).

**Estado real:** `no_disponible` — SSH falla o sonda devuelve ceros.

**Uso real:** 0 en 48 h.

**Qué lo frena:**
1. SSH `starseed-nodo-1.local` no resuelve / connection refused.
2. Podman rootless no instalado (`sudo` requiere a Alex).
3. Sin runtime de contenedores → `opencode` no corre en contenedor.

**Qué hay que cablear:**
- [ ] Verificar `~/.ssh/starseed_nodo1` y conectividad mDNS (`starseed-nodo-1.local`).
- [ ] Instalar Podman rootless en Maggabox (guion con `sudo` para Alex).
- [ ] Sonda SSH en `medios_disponibles.py` → `clasificar_maggabox` (ya existe, usa `sonda_maggabox.sonda_maggabox`).
- [ ] Capacidad real: `agentes_disponibles()` mide RAM/CPU/disco/herramientas vía SSH.

---

### 5. GitHub Actions (`scripts/puente/buscar_capacidad.py`, `repartir-a-nube.py`, `nube-gh.py`)

**Qué hay en disco:**
- Workflow: `.github/workflows/enjambre-nube.yml`.
- Secretos necesarios: `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `XKIRO_API_KEY`, `AIHUBMIX_API_KEY`, `TOKENROUTER_API_KEY`, `GROQ_API_KEY`, `STARSEED_PASARELA_GROQ_KEY`.
- Tope dinámico: `MAX_RUNS_NUBE=14` (plan gratis 20 jobs, 6 para CI), `RUNS_POR_ESCRITOR=2`.

**Estado real:** `listo` — 3 claves de proveedor, workflow presente, autenticación `gh` OK.

**Uso real (últimas 48 h):**
- Jobs lanzados por `buscar_capacidad` → `plan_nube` → `_lanzar_en_fondo`.
- Reaperturas potenciadas (1103): tareas agotadas que volvieron sin intento real (`devuelta de la nube`, `el carril no dio sesión`) tienen 2 reaperturas extra.
- `traer_nube.py` cada 30 min trae lo integrado (cherry-pick con cerrojo `integrar`).

**Qué lo frena:**
- Sin escritores vivos con cupo → `tope_runs_nube` devuelve 0.
- Freno por mismo motivo (`freno_mismo_motivo`): si varias tareas fallaron igual recently, no lanza runs nuevos.
- Tope de 14 jobs concurrentes (repo público Free).

**Qué hay que cablear:**
- Ya cableado en `buscar_capacidad.py` (paso 2) y `repartir-a-nube.py`.
- Reaperturas potenciadas y `traer_nube` funcionando.

---

### 6. Antigravity CLI (`agy`) (`scripts/puente/medios_disponibles.py` → `clasificar_agy`)

**Qué hay en disco:**
- Binario: `~/.local/bin/agy` (sesión Google de Alex).
- Modelos: `gemini-3.8-flash-medium`, `gemini-4-neon-high`, `claude-sonnet-5-5-medium` (fallback).
- Medidor: `~/.starseed/agy-medidor.json` (pausado_hasta por modelo).

**Estado real:** `requiere_alex` — `agy` no encontrado en PATH ni `~/.local/bin/agy`.

**Uso real:** 0 en 48 h.

**Qué lo frena:**
- Antigravity CLI no instalado / `agy login` no hecho.

**Qué hay que cablear:**
- [ ] Instalar Antigravity CLI y `agy login` con cuenta Google de Alex.
- [ ] Medidor de cuota (`agy-medidor.json`) ya cableado en `clasificar_agy`.

---

### 7. Hermes (`scripts/puente/director_chat.py`, `hermes_capacidades.py`)

**Qué hay en disco:**
- Canal Principal: `GENESIS · StarSeed OS` (chat principal permanente).
- Hilos de tarea: prefijo `ola/`.
- Bus de eventos: tabla `relevo_eventos` en Supabase.
- CLI: `hermes send -t telegram:Maggasukha -s "<asunto>" "<cuerpo>"`.

**Estado real:** Activo — chat principal vivo, avisos de fichaje diarios llegan a Telegram.

**Uso real:**
- Directores publican en canal Principal (`director_chat.publicar`).
- `eco-enjambre.py` vuelca eventos del orquestador al canal.
- Avisos de fichaje: `hermes send -t telegram:Maggasukha ...`.

**Qué lo frena:**
- No es medio de cómputo; solo transporte.

**Qué hay que cablear:**
- Ya cableado: `director_chat`, `eco-enjambre`, `hermes send`.

---

### 8. Codex (`scripts/puente/medios_disponibles.py` → `clasificar_codex`, `cupo_codex.py`)

**Qué hay en disco:**
- Suscripción ChatGPT (cuota por ventana ~3 h).
- Marca de agotamiento: `cupo_codex.leer()` → `agotado_hasta`, `motivo`.

**Estado real:** `listo` — sin marca de agotamiento activa.

**Uso real:**
- Solo en Mac (contenedor de Claude/Cowork), no llega a la nube.
- 2 agentes mientras dure la sesión.

**Qué lo frena:**
- Cuota por ventana; agotado → `usable` hasta reinicio.

**Qué hay que cablear:**
- Ya cableado en `medios_disponibles` y `buscar_capacidad` (línea `texto_claude_nube` para crédito propio).

---

### 9. NotebookLM (`scripts/puente/agente_sintesis.py`, `actividad_notebooklm.py`, `navegador_alta.py`)

**Qué hay en disco:**
- Agente síntesis diaria (`agente_sintesis.py`) corre a las 06:30, entrega a las 08:30 con NotebookLM.
- Sesión NotebookLM solo del A1 (único dueño); se renueva cada 20 min con `auth refresh`.
- Si cae: `navegador_alta.py notebooklm` usa sesión `google-alex` del navegador propio para importar cookies al CLI.
- 9 formatos: informe, infografía, audio tipo podcast, vídeo, presentación, mapa mental, cuestionario, tarjetas, tabla.

**Estado real:** Usado por A1 para síntesis diaria (SIN1116).

**Uso real:**
- 1 ejecución/día (investigación profunda, informe completo, 9 formatos).
- Avances en chat por hitos (arranque, agentes, redacción, entrega, multiformato).

**Qué lo frena:**
- Sesión expira a 20 min; requiere `auth refresh --verify` o cookies de navegador.
- Solo A1 tiene acceso (único dueño de la sesión).

**Qué hay que cablear:**
- Ya cableado en `agente_sintesis.py` + `sanador_sesiones.py` (recetas: `auth refresh`, token maestro, `storage_state.buena-*`, `navegador_alta.py`, pedir a la Mac).

---

### 10. Flota gratuita (`scripts/puente/renovador-pasarelas.py`, `sonda_escritor.py`, `medios_disponibles.py`)

**Proveedores y estado (medido en `salud-proveedores.json` y sondas):**

| Proveedor | Modelos gratis | Estado típico | Qué lo frena |
|-----------|----------------|---------------|--------------|
| **NIM (NVIDIA)** | `nemotron-3.5-lightning`, `minimax-m3.1-flash`, `kimi-k3` | `escribe` / `sin_cupo_hasta` | 40 RPM por clave; 429 diarios |
| **OpenRouter :free** | `z-ai/glm-5.3-free`, `nemotron-3-nano-omni-30b-a3b-reasoning:free` | `sin_canal` (503) / `escribe` | Canal no disponible para modelo gratis |
| **TokenRouter** | `z-ai/glm-5.3-free`, `nemotron-3-nano-omni-30b-a3b-reasoning:free` | `sin_canal` / `sin_cupo` | Igual que OpenRouter |
| **AIHubMix** | `coding-glm-5.3-free`, `gemini-3.7-flash-free` | `escribe` (5 req/24h) / `sin_cupo` | Cuota muy baja (5/24h) |
| **LLM7.io** | `gemma3:27b`, `codestral` | `listo` / `usable` (cuota diaria) | ~30 req/min anónimo, 120 con token |
| **abliteration.ai** | 10k req/día, saldo USD | `listo` / `usable` (cerca tope 0.50 USD/día) | Saldo agotado / tope diario |
| **FreeLLMAPI** | Mistral + flota | `escribe` (auto) | A veces devuelve tool calls como texto → «sin cambios» |
| **opencode Zen** | `glm-5.3-flash`, `deepseek-v4.1-flash`, `nemotron-3.5-lightning`, `big-pickle`, `flint-v1.1-free`, `muse-ember-1.1-free` | `listo` (si `OPENCODE_API_KEY`) / `usable` | Sin sonda HTTP: solo responde dentro de `opencode` |
| **Groq** | `gpt-oss-120b` | `solo_revisa` | 7k tokens/min gratis; opencode no cabe; rechaza historial |
| **Hugging Face** | Spaces CPU basic (requiere PRO) | `requiere_alex` | Docker gratis exige PRO (9$/mes) |

**Uso real (últimas 48 h):**
- Sondas de 1 token por proveedor en `buscar_capacidad` (`_sondear_escritores`).
- Salud compartida (`salud-proveedores.json`) anota `sin_cupo_hasta` para que el orquestador no pierda 5 min por modelo.
- `FreeLLMAPI` fue el único escritor vivo en RSC1006Ks.

**Qué lo frena:**
- Cuotas diarias (429) → modelos enfriados en salud compartida.
- Modelos retirados / sin canal (503) → `RETIRADOS`, `SOLO_REVISAN`, `NO_ESCRITORES`.
- `opencode Zen` sin sonda HTTP → `MOTIVO_ZEN = "sin sonda: Zen gratis solo responde dentro de opencode"`.

**Qué hay que cablear:**
- Ya cableado: `renovador-pasarelas.py` (cada 6 h), `sonda_escritor.py` (1 token/proveedor), `buscar_capacidad` (sondas al pulsar botón).
- Falta: sonda HTTP real para opencode Zen (requiere `opencode` CLI).

---

## Conclusiones y prioridades

### Ya cableado y funcionando (no tocar):
1. **GitHub Actions** — reparto, reaperturas, `traer_nube`, tope dinámico.
2. **Cloudroom** — hilos reutilizables, máquinas propias, rueda de modelos (CLR1217A), sueños.
3. **Oracle A1** — medidor de consumo, nodo MetaGenesis, Ollama qwen 4B.
4. **Flota gratuita** — renovador de pasarelas, sondas, salud compartida, clasificación de escritores.
5. **NotebookLM** — síntesis diaria A1, sanador de sesiones.
6. **Hermes** — chat principal, eco-enjambre, avisos.
7. **Codex** — contenedor Mac, cuota por ventana.

### Requiere acción de Alex (solo claves/inicio de sesión):
1. **Google Colab** — `gcloud auth application-default login` con scope `colaboratory`.
2. **Antigravity (agy)** — instalar CLI y `agy login` con cuenta Google de Alex.
3. **Maggabox** — verificar SSH `starseed-nodo-1.local` e instalar Podman rootless (sudo).

### Tareas técnicas pequeñas (≤ 3 archivos, ≤ 120 líneas) para cablear lo que falte:
Ver `starseed_memory_root/olas/cola-auditoria-medios-1217.json`.

---

## Métricas de referencia (últimas 48 h)

| Métrica | Valor | Fuente |
|---------|-------|--------|
| Hilos Cloudroom lanzados | Ver `cloudroom-hilos.json` | `cloudroom_lanzar.py` |
| Hilos reutilizables disponibles | Ver `cloudroom-uso.json` → `reutilizables` | `medio_cloudroom.py` |
| Máquinas propias conectadas | `starseed-a1`, `starseed-maggabox` | `medio_cloudroom.py` → `_nombres_maquinas_propias` |
| Jobs GitHub Actions en marcha | Variable (0–14) | `buscar_capacidad.py` → `runs_en_marcha` |
| Escritores vivos con cupo | Variable (NIM, OpenRouter, etc.) | `salud-proveedores.json` + `_sondear_escritores` |
| Tareas agotadas reabribles | Ver `reaperturas.json` | `repartir_nube.py` → `leer_reaperturas` |
| Créditos Cloudroom usados/total | Ver `cloudroom-uso.json` → `creditos` | `cloudroom_creditos_1208.py` |
| Tope mensual Cloudroom hasta | Ver `cloudroom-uso.json` → `tope_mensual_hasta` | `medio_cloudroom.py` |
| Sesiones Codex activas | Ver `contenedores_nube.py` | `contenedores_nube.py` → `vivas_claude_nube` |

---