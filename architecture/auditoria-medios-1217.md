# Auditoría de medios y herramientas de MetaGenesis (AUD1217A)

> Medición desde lo que hay en disco y registros de las últimas 48 h (sin tocar red de terceros ni claves).
> Para cada medio: si se usó, cuánto, qué lo frena y qué hay que cablear.

---

## 1. Resumen ejecutivo

| Medio | Estado | Uso real (48 h) | Lo que frena | Acción principal |
|-------|--------|-----------------|--------------|------------------|
| **Cloudroom** | `usable` (con matices) | ~20 hilos nube gastados del ciclo; 8 reutilizables; 2 máquinas propias (A1, Maggabox) | Tope mensual 100 hilos (429), timeout `room-cli` con Mac cargada, app no se abre sola sin trabajo | Arreglar lectura `room-cli usage` (créditos reales), mejorar reutilización de hilos `idle`/`error` |
| **Google Colab** | `requiere_alex` (sin sesión ADC) | 0 trabajos | Falta `gcloud auth application-default login` con scope `colaboratory`; facturación al habilitar API no documentada | Ejecutar comando único de Alex; verificar facturación en primer uso real |
| **Oracle A1** | `listo` (nodo vivo, guardián verde) | Orquestador 2 trabajadores + BitNet + servicios 24/7 | Micro instancias (coturn, vigía) en «Out of host capacity»; riesgo reclamación si <20 % CPU/red/mem 7 días | Reintento automático micro; medidor de consumo (OC1010) ya cableado; main vivo de la Mac → A1 ya funciona |
| **Maggabox** | `no_disponible` (SSH ok, sin contenedores) | 0 tareas | Sin Podman/Docker (requiere `sudo` de Alex); 3,9 GB RAM límite hilos código | Instalar Podman rootless; `STARSEED_CLOUDROOM_POR_MAQUINA=1` ya configurado |
| **GitHub Actions** | `usable` (secretos puestos, workflow presente) | 0 runs recientes (cola vacía) | Disparo manual / `nube-gh.py lanzar`; secrets rotación via `nube-gh.py secretos` | Automatizar disparo desde Genesis cuando hay atraso fuera de tanda viva Mac |
| **Antigravity (agy)** | `usable` (modelos principales con cuota) | Escritor en rotación gratuita | Cuota diaria → pausa hasta medianoche; no hay fallback automático a siguiente proveedor | Cablear en `buscar_capacidad` espera de reinicio cuota |
| **Hermes** | Activo (sesión viva, canales sincronizados) | Canal Principal, General, Audiovisual | Solo en Mac (no en nube); relevo a Codex/Claude si cae | Ya cableado en `starseed-relevo` y `canales-direccion.json` |
| **Codex (ChatGPT)** | `usable` (sin marca de agotamiento) | Escritor en rotación (cuota compartida enjambre) | Ventana 3 h ~80 % tope; `gpt-reserve`/`codex-auto-review` no escriben código | Medidor `cupo_codex` ya filtra; `TOPE_CODEX_PCT=80` en `cloudroom_modelos` |
| **NotebookLM** | `requiere_alex` (sesión A1 líder) | 0 (solo síntesis diaria 08:30) | Sesión caduca ~20 min; `navegador_alta.py notebooklm` importa cookies; solo dueño A1 | Automatizar `auth refresh` cada 20 min en A1; respaldo `storage_state.buena-*` |
| **Flota gratuita** | `listo` (rotación xKiro/NIM/AIHubMix/TokenRouter/OpenRouter :free/LLM7/abliteration/Explabs) | Escritores principales del enjambre | 429/quota → cooldown 1 h; salud compartida `salud-proveedores.json`; xKiro cuota diaria agotada ~20:50 UTC | `buscar_capacidad` sondea todo; `supervisor_proveedores` cada 60 s; `renovador-pasarelas` cada 6 h |

---

## 2. Detalle por medio

### 2.1 Cloudroom (`medio_cloudroom.py`, `cloudroom_lanzar.py`, `cloudroom_modelos.py`)

**Qué hace:** Agentes de código en hilos de su nube (100 hilos/30 días plan gratis) + hilos locales gratis en máquinas propias registradas (starseed-a1 SSH, starseed-maggabox acp-opencode).

**Uso real (registro `~/.starseed/cloudroom-hilos.json` + `cloudroom-uso.json`):**
- Hilos nube consumidos en ciclo actual: **20** (de 100 gratis)
- Hilos reutilizables (`idle`/`completed`/`error`): **8**
- Máquinas propias conectadas: **2** (`starseed-a1`, `starseed-maggabox`)
- Créditos nube (plan gratis 1000/ventana 30 días): **~151 usados / 1000** (fuente: `room-cli usage` falla, se estima por hilos)
- Tope mensual hilos nuevos: **agotado el 2026-12-24** (HTTP 429 «You started 10 new cloud threads this month»)
- Tareas hoy: **2** (registro local)

**Qué lo frena:**
1. **Tope mensual 100 hilos** — al agotarse, `room-cli thread spawn` devuelve 429; el medio **no se enfría** (CLR1205C): anota `tope_mensual_hasta` y sigue usable mientras haya hilos reutilizables o máquinas propias.
2. **Timeout `room-cli` con Mac cargada** — `status` tarda 12–45 s; se reintenta una vez con doble timeout (90 s); si persiste, enfría 5 min con motivo «la Mac tardó (timeout room-cli)», no «no disponible».
3. **App no se abre sola** — Regla DIR1129F: «no se abre lo que no se usa». `sondear()` devuelve `reposo` con app cerrada y sin trabajo. Solo `decidir_usa()` la abre si hay hilos que seguir o tareas que caben.
4. **Lectura `room-cli usage` falla** — El medidor `medidor_cloudroom.py` intenta `usage --json` y `usage --threads --json` pero falla (timeout/estructura); cae a «estimado por hilos (usage no contestó)» con 151/1000 créditos a la vista.
5. **Modelos de pago sin clave en la nube** — `nvidia/…`, `xkiro/…`, `gemini/…` necesitan su `*_API_KEY` en `room-cli cloud env`; sin ella, HTTP 400 y se pierde hilo del ciclo (medido: 50 hilos sin usar el 01-12).

**Qué hay que cablear:**
- Arreglar lectura real de créditos via `room-cli usage` (parsear `credits`/`credits_limit` no `used`/`total`).
- Mejorar reutilización de hilos `error` (hoy solo `idle`/`completed`); `thread update` + `thread tell` los revive sin gastar hilo nuevo.
- Documentar en arquitectura la regla `DE_PAGO` / `NO_ESCRITORES` de `buscar_capacidad` (qué proveedores se apartan y por qué).

---

### 2.2 Google Colab (`medio_colab.py`, `architecture/colab-nodo-1212.md`)

**Qué hace:** Medio de **proceso bajo demanda** (trabajos sueltos), no trabajador permanente. Usa MCP alojado `https://colaboratory.googleapis.com/mcp` (8 herramientas: `get_subscription`, `list_runtime_specs`, `create_runtime`, `create_session`, `execute_code`, `delete_session`, `delete_runtime`).

**Uso real:** 0 trabajos (sin sesión ADC válida).

**Qué lo frena:**
1. **Falta sesión de Google con scope `colaboratory`** — Comando único de Alex (copiar y pegar):
   ```bash
   gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory && gcloud auth application-default set-quota-project "$(gcloud config get-value project)" && gcloud services enable colaboratory.googleapis.com
   ```
2. **Facturación al habilitar API no documentada** — `gcloud services enable` podría pedir facturación (cuenta sigue SIN facturación). Riesgo: se para si pide facturación.
3. **Plan gratis: 12 h máx por entorno, GPU no garantizada** — `execute_code` corta a 600 s/llamada; reanudación no documentada.
4. **Prohibido en gratis:** SSH, túneles, escritorios remotos, workers distribuidos. El código lo rechaza antes de tocar nada (`PATRONES_TUNEL`).

**Qué hay que cablear:**
- Ejecutar comando de Alex y verificar `python3 scripts/puente/medio_colab.py estado` → `usable`.
- Probar primer trabajo real (`deploy/colab/modelo_local.py`) y confirmar facturación / campos `list_runtime_specs` / reanudación `execute_code`.

---

### 2.3 Oracle A1 (`architecture/oracle-nube.md`, `scripts/puente/oracle_nodo.py`)

**Qué hace:** Nube 24/7 Always Free (2 OCPU / 12 GB ARM, 100 GB disco, 10 TB/mes salida). Servicios en A1: Caddy, Astraura 1.58 (backend+BitNet+Needle3 3 GB), Postgres, Mesh server, MediaMTX, SearXNG+Valkey, n8n, **Orquestador enjambre 2 trabajadores**, BitNet server, MetaGeminis timer, nodo MetaGenesis.

**Uso real (medido 2026-10-10, actualizado por autocuración):**
- A1 RUNNING, CPU p95 **23.41 %**, memoria p95 **23.33 %** → **sin riesgo** de reclamación (umbral 20 %).
- Guardián de main: tsc 20 s, vitest 549 s, mesh 5 s, next build 266 s → **verde 14.1 min**.
- Main vivo de la Mac → A1: `git bundle` cada 45 min si cambió, importado a `refs/mac/main`.
- Nodo MetaGenesis vivo (latido < 45 min), bandeja `colas/oracle-*` procesada antes que guardián.
- Micro instancias (coturn, vigía): **«Out of host capacity»** en región `mx-queretaro-1` desde el 07-10; reintento cada 20 min 24 h (`.transfer/oracle/reintentar.sh`).

**Qué lo frena:**
1. **Micro instancias no arrancan** — Coturn (TURN para llamadas/malla) y vigía (sonda servicios A1 + túnel Mac + Supabase) en cola por capacidad de host Oracle. Fallback: subir al A1 (hay sitio en §3 de `oracle-nube.md`).
2. **Riesgo reclamación por inactividad** — Si 7 días CPU p95 < 20 %, red < 20 %, mem < 20 % (solo A1). El guardián + BitNet + servicios mantienen > 20 % mem; CPU p95 subió de 0.5 % a 23 % tras arreglar ciclo.
3. **Ciclo de la neurona no corría** — `vigia_medidores.py` importaba `autocuracion_mando` en bucle y Python cacheaba el módulo; línea `oracle_nodo.py ciclo` nunca llegaba. Arreglado: vigía se recarga solo (`huellas_del_puente` / `codigo_cambiado` → `os.execv`).
4. **Nodo MetaGenesis no estaba en el A1** — Paquete se instaló antes de que existiera; ahora `starseed-metagenesis.service` instalado y `STARSEED_LANZADOR_SECRETO` en claves.

**Qué hay que cablear:**
- Reintento automático micro con backoff y fallback a A1 (ya en `oracle_desplegar.py --simular` → `--aplicar` con palabra de Alex).
- Medidor de consumo Oracle (OC1010) ya cableado: `medidor_oracle.py` cada 30 min → `oracle-consumo.json` → Genesis «Consumo y créditos».

---

### 2.4 Maggabox (`sonda_maggabox.py`, `architecture/almacenamiento-distribuido.md`)

**Qué hace:** Nodo Debian 13 (starseed-nodo-1.local), SSH con clave `~/.ssh/starseed_nodo1`, IPv4 forzada (0.6 s vs 8.5 s IPv6). Almacenamiento espejo/versiones/respaldos/pesados/capas en `~/StarSeed-almacen/`. Cloudroom: máquina propia `starseed-maggabox` (acp-opencode, ~1.3 GB libre).

**Uso real:** SSH conecta, `df -BG /` da disco libre, `free -m` da RAM, `nproc` da CPU. **Sin contenedores** (`docker`/`podman` no instalados — requiere `sudo` de Alex).

**Qué lo frena:**
1. **Sin runtime de contenedores** — `contenedores: false` en sonda; `STARSEED_CLOUDROOM_POR_MAQUINA=1` limita a 1 hilo código (opencode ~2.4 GB RAM).
2. **RAM 3.9 GB** — Límite real para hilos de código; sueños (solo lectura) no cuentan.
3. **Descanso tras fallos** — `FALLOS_PARA_DESCANSAR=6`, `DESCANSO_MAQUINA_H=3`: 37 hilos seguidos error en Maggabox (thread/start sin respuesta) → descanso 3 h.

**Qué hay que cablear:**
- Instalar Podman rootless (Alex: `sudo` en Terminal).
- Verificar `max_hilos_codigo(ram_total, mem_disponible, swap_usado)` respeta presión memoria (0 hilos si MemAvailable < 1 GB o swap > 2 GB).

---

### 2.5 GitHub Actions (`nube-gh.py`, `.github/workflows/enjambre-nube.yml`)

**Qué hace:** Enjambre en runners públicos gratuitos (4 vCPU / 16 GB, 6 h, ilimitado). Workflow `enjambre-nube.yml` disparado por `nube-gh.py lanzar` con cola `enjambre/colas/cola-nube-*.json`. Empuja rama `nube/<run-id>`; Mac trae con `traer_nube.py` y publica con 4 puertas.

**Uso real:** 0 runs recientes (cola vacía, tanda viva Mac absorbe todo el trabajo).

**Qué lo frena:**
1. **Disparo manual** — `nube-gh.py lanzar --tope 6` desde Mac o Genesis «Buscar más capacidad».
2. **Secrets rotación** — `nube-gh.py secretos` copia de `~/.starseed/env` + `~/.hermes/.env` a secrets GitHub (nombres en pantalla, nunca valores).
3. **Estado de la Mac viaja con la cola** — `rotacion-optimizada.json`, `pasarelas-informe.json`, `salud-proveedores.json` (saneados de claves) en `enjambre/colas/estado-<cola>/`. Sin esto, nube prueba rotación entera y pierde horas con modelos sin cuota (gemini) o colgados (glm-5.3).
4. **Cerrojo lanzamiento** — `nube-gh.py` usa `fcntl.flock` en `~/.starseed/nube-lanzar.lock` (3 min máx) para evitar lanzamientos simultáneos Mac + A1 + «Buscar más capacidad».

**Qué hay que cablear:**
- Automatizar disparo desde Genesis cuando hay atraso fuera de tanda viva Mac (hoy: `repartir-a-nube.py` da 0 si todo en tanda viva).
- `traer_nube.py rescatar` ya repara ramas «trabajo a medias» y cierra sucesoras (CAP1025).

---

### 2.6 Antigravity CLI (`agy`, `medios_disponibles.py:clasificar_agy`)

**Qué hace:** Escritores `gemini-3.8-flash-medium`, `gemini-4-neon-high`, `claude-sonnet-5-5-medium` (cuota Antigravity). Binario `~/.local/bin/agy` con sesión Google de Alex.

**Uso real:** En rotación gratuita del enjambre (alternando con xKiro/NIM).

**Qué lo frena:**
1. **Cuota diaria** — Modelos principales se pausan (`pausado_hasta` en `~/.starseed/agy-medidor.json`); fallback `claude-sonnet-5-5-medium` si tiene cuota.
2. **Sin auto-espera de reinicio** — `medios_disponibles` dice «esperar a medianoche» pero no hay lógica de reintento automático en el orquestador.

**Qué hay que cablear:**
- En `buscar_capacidad.py`, si `agy` en `usable` por cuota, calcular `minutos_restantes` y reintentar automáticamente.

---

### 2.7 Hermes (`starseed-relevo`, `canales-direccion.json`)

**Qué hace:** Sesión viva en Mac, canales sincronizados (Principal, General, Audiovisual) vía `relevo_eventos` (Supabase, limpieza 7 días con copia resumida en Mac/Maggabox). Lee/escribe `starseed_memory_root/relevo/`.

**Uso real:** Activo, relevo Claude ⇄ Hermes ⇄ enjambre funcionando.

**Qué lo frena:**
1. **Solo en Mac** — No corre en nube (GitHub Actions, Oracle, Cloudroom). Si Mac apagada, relevo se hace por `claude/relevo-actual.md` (copia subida en cada handoff).
2. **Contexto largo = créditos** — Cada llamada reenvía todo historial; regla: sesión nueva + relevo antes que sesión eterna.

**Qué hay que cablear:** Ya cableado. `~/.hermes/skills/starseed-relevo` y `~/.hermes/SOUL.md` cargan el protocolo.

---

### 2.8 Codex (`cupo_codex.py`, `cloudroom_modelos.py`)

**Qué hace:** Suscripción ChatGPT, cuota por ventana (~3 h). Usado como escritor en rotación (cuota compartida con enjambre Mac).

**Uso real:** Sin marca de agotamiento activa → `listo`.

**Qué lo frena:**
1. **Tope 80 %** — `TOPE_CODEX_PCT=80` en `cloudroom_modelos`: si medidor `cupo_codex` ≥ 80 %, Codex se descarta para hilos nube (es la cuota del enjambre Mac).
2. **Modelos no escritores** — `gpt-reserve`, `codex-auto-review` filtrados (`CODEX_NO_ESCRIBEN`).

**Qué hay que cablear:** Ya cableado. `cupo_codex.leer()` → `medidores-credito.json` → `clasificar_codex` → `cloudroom_modelos.evaluar_modelos`.

---

### 2.9 NotebookLM (`actividad_notebooklm.py`, `peticiones_notebooklm.py`, `agente_sintesis.py`)

**Qué hace:** Genera 9 formatos (infografía, audio podcast, vídeo, presentación, mapa mental, informe, cuestionario, tarjetas, tabla) desde última síntesis diaria Drive o cuaderno producción. CLI `notebooklm-py` v0.8.6 en Mac (`/Users/alex/bin/notebooklm`) y A1 líder (venv propio + sesión por túnel SSH). Perfiles: `default` (alexbordongarrigos@gmail.com), `fundacion` (fundacionstarseed@gmail.com).

**Uso real:** Síntesis diaria 08:30 (A1 líder) con NotebookLM (investigación profunda, informe completo, 9 formatos). Avances en chat por hitos.

**Qué lo frena:**
1. **Sesión caduca ~20 min** — `auth refresh` renueva; si cae, `navegador_alta.py notebooklm` usa sesión `google-alex` del navegador propio (Chrome fundación) para importar cookies al CLI.
2. **Solo dueño A1** — Sesión NotebookLM es **solo del A1** (único dueño); claves en `~/.starseed/env`, cola durable `~/.starseed/peticiones/cola.json`.
3. **Sanador de sesiones (SES1113)** — Corre cada 15 min en A1: `auth refresh --verify`, token maestro, `storage_state.buena-*`, `navegador_alta.py`, pedir a Mac, escalado autoservicio. **Claude nunca es paso necesario**.

**Qué hay que cablear:**
- Verificar `auth refresh` automático cada 20 min en A1 (ya en sanador).
- Respaldo `storage_state.buena-*` probado para recuperación sin navegador.

---

### 2.10 Flota gratuita (`buscar_capacidad.py`, `medios_disponibles.py`, `supervisor_proveedores`)

**Qué hace:** Orquestación económica: lo mecánico a subagentes gratis, lo difícil al modelo capaz, releva al siguiente proveedor ante 429/402 sin insistir. Proveedores (orden): xKiro (40 gratis, 5M tok/día), NIM (82 modelos), AIHubMix (54 gratis), TokenRouter, OpenRouter `:free`, LLM7.io (sin clave), abliteration.ai (saldo), Explabs, Groq, Cerebras, Mistral, Cohere.

**Uso real:** Escritores principales del enjambre (rotación verificada 2026-09-04: xKiro qwen3-coder-plus, NIM kimi-k3, xKiro minimax-m3, NIM deepseek-v4-flash, xKiro qwen3.8-max, NIM deepseek-v4-pro, xKiro deepseek-v4-pro, xKiro devstral-medium). Revisores: xKiro qwen3.7-plus, minimax-m2.7-highspeed, AIHubMix, TokenRouter, NIM, OpenRouter, Gemini.

**Qué lo frena:**
1. **Cuotas diarias** — xKiro `:free` agotada ~20:50 UTC; AIHubMix gratis solo 10 llamadas sin recarga.
2. **Salud compartida** — `~/.starseed/salud-proveedores.json` (supervisor cada 60 s): 2 fallos seguidos → proveedor caído, modelos salen de rotación al instante.
3. **Cooldowns** — 429 → espera 75 s, reintenta mismo modelo 2 veces; si todos caídos, espera hasta 45 min (`ESPERA_PROVEEDOR_S`).
4. **Modelos caídos/retirados** — `validar_modelos()` al arrancar ola saca de rotación lo que ya no exista (gpt-oss-120b, qwen3-coder-480b, kimi-k2.6).
5. **BitNet local congelado** — Mientras enjambre escribe, `guardia-memoria.py` congela motor local (Mac 8 GB); Jev nativo usa pirámide: 1) BitNet local b1.58-2B (logits), 2) OpenRouter `:free`, 3) regla determinista.

**Qué hay que cablear:**
- `renovador-pasarelas.py` cada 6 h ya sondea pasarelas (TokenRouter, AIHubMix, Groq, etc.) y actualiza `pasarelas-informe.json`.
- `buscar_capacidad.py` → `medios_disponibles.sondear()` ya sondea TODO y enciende `usable`. Botón único en Genesis «Buscar más capacidad en todos los medios» (CAP1025).

---

## 3. Matriz de cableado pendiente

| Medio | Qué falta | Archivo(s) destino | Prioridad |
|-------|-----------|-------------------|-----------|
| Cloudroom | Leer créditos reales `room-cli usage` (parsear `credits`/`credits_limit`) | `medidor_cloudroom.py`, `cloudroom_creditos_1208.py` | Alta |
| Cloudroom | Reutilizar hilos `error` (no solo `idle`/`completed`) | `cloudroom_lanzar.py:hilos_reutilizables` | Alta |
| Cloudroom | Documentar `DE_PAGO`/`NO_ESCRITORES` en arquitectura | `architecture/cloudroom-servidor-agentes.md` §4.3 | Media |
| Colab | Ejecutar comando Alex + verificar facturación / primer trabajo | `scripts/puente/medio_colab.py` (solo comando) | Alta |
| Oracle A1 | Reintento micro automático + fallback a A1 | `scripts/puente/oracle_desplegar.py`, `oracle_nodo.py` | Media |
| Maggabox | Instalar Podman rootless (Alex) | — (acción humana) | Alta |
| GitHub Actions | Disparo automático desde Genesis si atraso fuera de tanda viva | `scripts/puente/repartir-a-nube.py`, `buscar_capacidad.py` | Media |
| Antigravity | Auto-espera reinicio cuota en `buscar_capacidad` | `scripts/puente/buscar_capacidad.py` | Baja |
| NotebookLM | Verificar `auth refresh` cada 20 min en A1 + respaldo `storage_state.buena-*` | `scripts/puente/sanador_sesiones.py` | Media |
| Flota gratuita | Ya cableado (supervisor, renovador, buscar_capacidad) | — | — |

---

## 4. Conclusiones

1. **Cloudroom** es el medio con más fricción operativa: tope mensual 100 hilos, timeout CLI, lectura créditos rota. Pero tiene **hilos reutilizables (8)** y **2 máquinas propias** que cuentan como capacidad aunque el tope mensual esté agotado (CLR1205C/CLR1212As). Arreglar `usage` y reutilización `error` desbloquea ~85 hilos/ciclo extra.

2. **Oracle A1** ya es nodo vivo 24/7 con guardián verde, main vivo Mac→A1, nodo MetaGenesis, bandeja colas. Lo único abierto: micro instancias (coturn, vigía) en «Out of host capacity» — fallback a A1 documentado, reintento automático pendiente.

3. **Maggabox** solo necesita Podman rootless (Alex, `sudo`). Luego entra como máquina propia Cloudroom (acp-opencode) y almacenamiento espejo.

4. **GitHub Actions, Antigravity, Codex, Hermes, Flota gratuita** ya cableados y operativos. NotebookLM depende de sesión A1 (sanador cada 15 min).

5. **El botón «Buscar más capacidad en todos los medios» (Genesis)** ya sondea todo y enciende `usable`. Lo que falte es acción humana (claves, Podman, comando Colab) o arreglos menores (usage Cloudroom, micro Oracle).

---

## 5. Próximos pasos (tareas pequeñas, ≤ 3 archivos, ≤ 120 líneas)

Ver `starseed_memory_root/olas/cola-auditoria-medios-1217.json` para la cola formal con IDs, archivos, dependencias y prompts.