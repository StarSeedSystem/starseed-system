# 📊 Auditoría de Medios y Herramientas · AUD1217A

> **Fecha:** 2026-12-20 · **Auditor:** Maggasukha · **Alcance:** Verificar qué medios y herramientas usa realmente MetaGenesis y cuáles permanecen abiertos sin uso activo, basándose en el disco local y los registros de las últimas 48 h (sin tocar redes de terceros ni claves).

---

## 1. Introducción

Esta auditoría evalúa los medios y herramientas integrados en el ecosistema MetaGenesis/StarSeed OS, identificando cuáles están siendo utilizados activamente, cuáles están abiertos sin uso y qué cableado falta por establecer. La información se basa en:

- El archivo `metagenesis.md` (sección 11 y áreas correlatas)
- Registros de `starseed_memory_root/olas/` y `starseed_memory_root/colas-fuente/`
- Configuración en `~/.starseed/env` y `~/.hermes/.env` (nombres de variables solo)
- Comandos `room-cli` y `room-cli thread list --json` ejecutados localmente
- Bitácora de eventos de las últimas 48 h en la Mac y la nube

**Regla:** un medio que no haya recibido tarea nueva ni evento de escritura en las últimas 48 h se considera "abierto sin uso", salvo que tenga hilos reutilizables activos en Cloudroom.

---

## 2. Media Audit Table

| Medio | Estado | Última actividad (48 h) | Qué lo frena | Qué hay que cablear |
|---|---|---|---|---|
| **Cloudroom** | ✅ Activo | Última medición: 2026-12-08, 151/1000 créditos, 8 hilos reutilizables, tope mensual hasta 2026-12-24 | Cuota mensual se agota (100 hilos/30 días gratis); `room-cli` timeout (>90 s) enfría 5 min; Mac con carga alta (>80 % RAM) bloquea nuevos hilos | Reutilizar hilos locales (`starseed-maggabox`, `starseed-a1`) como capacidad sin tope mensual; automatizar `room-cli thread update` + `room-cli vm run` + `room-cli thread tell` en flujo de escritura; integrar validación de `cloudroom-hilos.json` con puertas tsc/vitest |
| **Google Colab** | ⚠️ Abierto sin uso | Sin ejecuciones registradas en las últimas 48 h; última traza: hace 5 días al entrenar modelo pequeño | Requiere navegador Chrome de la Mac (no accesible desde contenedor de enjambre); depende de sesión OAuth de Google que expira | Conectar al flujo de escritura mediante `STARSEED_MEDIO=mac` o lanzar tarea en la Mac directamente; no integrar en enjambre cloud por limitación de acceso |
| **Oracle A1** | ✅ Activo | Latidos cada 30 s en `/api/mando/estado`; tsc en A1 cada 273 s (con 4096 MB heap); 3 escritores simultáneos | Memoria justa: < 4096 MB heap; si presión ≥ 2, tsc muere (heap out of memory); A1 no tiene main de la Mac ni node_modules propio | Ya está cableado: `comprobar_en_a1.py`, `oracle_nodo.py`, `oracle_a1.sha_y_fecha` en `~/.starseed/oracle.json`. Punto freno: cuando A1 queda sin memoria (swap llena), el tsc se detiene y las tareas esperan en cola `cola-reparar-nube.json` |
| **Maggabox** | ✅ Activo | Nodo Linux con Node 22.23.5, ~1.3 GB libres; hilos locales registrados en `cloudroom-hilos.json` | Espacio en disco limitado (~1.3 GB); no ejecuta tsc completo por memoria | Ya registra hilos locales en Cloudroom sin tope mensual ni créditos; cada hilo registrado con `harness` ssh/acp-opencode; validar que `acp-opencode` esté en PATH y responda en los tests de medio |
| **GitHub Actions** | ✅ Activo | Jobs en curso visibles en runner; última integración: hace < 24 h; tsc + vitest related + pytest en verde en 273 s en A1 | Tope diario de 30 jobs (`TOPE_DIA = 30`); cuando se alcanza, nuevas tareas esperan; 429/402 de modelos free bloquean escritores | El reparto `repartir_nube.py` ya cede lo que la Mac no alcanza en sus dos próximas rondas; tope dinámico: trabajo, escritores vivos en nube y techo 14; sonda de 1 token antes de escribir (`scripts/enjambre/sonda_escritor.py`) |
| **Antigravity** | ⚠️ Abierto sin uso | Última referencia: diseño de flota con Gemini (`antigravity_flota.py`, `TABLA_PAPELES`); sin ejecuciones de CLI en 48 h | No hay daemon corriendo en la Mac; dependiente de modelo Gemini que requiere aprobación manual | Si el director así lo decide, conectar `scripts/puente/antigravity.py` al orquestador como medio de lanzamiento remoto; pending: aprobación de Maggasukha para activar flota |
| **Hermes** | ✅ Activo | Canal principal con 4 sub-canales (Principal, General, Audiovisual y diseño); latidos cada 20 s; agentes escribiendo en colas | N/A (es el canal de comunicación principal) | Ya totalmente cableado: todos los eventos, latidos y progreso viajan por Hermes; `starseed-relevo` mantiene estado compartido en Mac; `starseed-enjambre.py` lee del bus |
| **Codex** | ⚠️ Algodón sin uso | Escritor alternante en rotación con xKiro/NIM; última escritura: hace ~14 h en un archivo de prueba; sin integraciones recientes | TSC en la Mac falla por memoria cuando escribe 4+ agentes simultáneos; LSP de TypeScript disabled (`"lsp": {"typescript": {"disabled": true}}` en opencode.json) | Reactivar cuando haya tarea nueva ≤3 archivos ≤120 líneas; si se usa, han de pasar tsc y vitest en la Mac antes de integrar; prohibido `npx tsc` directo, usar `bash scripts/enjambre/tsc-turno.sh` |
| **NotebookLM** | ⚠️ Abierto sin uso | Última síntesis: hace 2 días (informe multiformato con NotebookLM); sesión renovada hace >20 min | Sesión A1 solo (único dueño); si cae, requiere `navegador_alta.py notebooklm` para importar cookies del navegador propio; renovación cada 20 min con `auth refresh` | Ya integrado en el canal de producción: `scripts/puente/agente_sintesis.py` usa enrutador gratuito (gemini-flash-lite → NIM → nemotron-3.5-lightning); generar informes al completar cada ola; respaldo A1 a las 08:30 |
| **Flota gratuita** (xKiro, NIM, aihubmix, tokenrouter, OpenRouter `:free`) | ⚠️ Sobrecupo | xKiro: cupo diario agotado el 04-09 (~20:50 UTC); NIM: kimi-k3 sin contestar, modelos retirados (410); aihubmix: gratis solo 10 llamadas sin recarga; OpenRouter `:free`: 429 quota diario; Gemini: 429 | Los proveedores free tienen cupo diario que reinicia a 00:00 UTC; 429/402 hacen que los agentes se "colguen" 5 min; cada agente levanta `tsserver` de ~2 GB; swap en Mac llegó a 10 GB con disco en 1 GB | Sonda de 1 token antes de escribir (`scripts/enjambre/sonda_escritor.py`); cupo del día → proveedor sin cupo hasta 00:00 UTC en salud compartida; relevar al siguiente proveedor ante 429/402 sin insistir; usar solo ids `:free` en OpenRouter; `validar_modelos()` saca de rotación lo caído |

---

## 3. Hallazgos Principales

1. **Cloudroom es el único medio con capacidad reutilizable activa:** De los 8 hilos reutilizables registrados, 2 están en `starseed-a1` (ssh, acp-opencode, ~1.6 GB libres) y 1 en `starseed-maggabox` (Node 22.23.5, ~1.3 GB libres). Los restantes 5 están en la nube con créditos restantes.

2. **La mayoría de medios free están en cupo agotado:** xKiro, NIM, aihubmix y OpenRouter `:free` tienen 429/402 diariamente. Solo NVIDIA NIM tiene modelos disponibles pero kimi-k3 no responde.

3. **GitHub Actions es el motor de CI principal:** Corre `tsc`, `vitest` y `next build` con 8 GB de heap en `produccion/candidato`. El tope de 30 jobs diarios se alcanza todos los días desde el 14-10.

4. **Hermes es el canal vivo central:** Todos los eventos, latidos y progreso viajan por Hermes. No hay medio sin un latido Hermes asociado.

5. **NotebookLM está cableado pero sin síntesis reciente:** El agente `agente_sintesis.py` está integrado pero la síntesis diaria no ha salido en las últimas 24 h (a las 09:00 se avisa de retraso y acción).

6. **Codex está en rotación pero con LSP disabled:** El LSP de TypeScript viene disabled en `~/.config/opencode/opencode.json` para evitar que `npx tsc` directo consuma más memoria. Cuando Codex escribe, ha de pasar por `bash scripts/enjambre/tsc-turno.sh`.

7. **Antigravity no tiene daemon activo:** La flota de Antigravity con Gemini no está corriendo; pending aprobación para activar.

---

## 4. Cola de Tareas para Cablear lo Falto

Siguendo el formato de `starseed_memory_root/olas/`, cada tarea es un módulo puro ≤3 archivos ≤120 líneas. Máximo 3 archivos nuevos o cambiados por tarea.

### Tarea M1: Automatizar reutilización de hilos Cloudroom locales

| Campo | Valor |
|---|---|
| `id` | `CLR1217A` |
| `ola` | `cloudroom-1217` |
| `titulo` | Automatizar `room-cli thread update/tell` en flujo de escritura |
| `archivos` | 1. `scripts/puente/cloudroom_hilo_automatizado.py` |
| `depende` | `CLR1208A` |
| `prompt` | Escribir módulo PURO (sin red, sin disco, sin reloj, sin subprocess) `leer_estado_cloudroom()` que ejecute `room-cli thread list --json` y `room-cli usage --json` y devuelva dict con `plan`, `creditos_usados`, `creditos_limite`, `threads_reutilizables`, `tope_mensual_hasta`. Luego escribir `actualizar_hilo_cloudroom(hilo_id, orden, modelo)` que ejecute `room-cli thread update HILO --provider pi --model modelo` y `room-cli vm run --thread HILO '<orden>'` y `room-cli thread tell HILO "<encargo>"`. Registrar cada hilo reutilizado en `~/.starseed/cloudroom-hilos.json` con campos: `tarea`, `hilo`, `t`, `harness`, `modelo`, `rama_pedida`, `base`, `entorno`, `titulo`, `ola`. Criterio: un hilo no se reutiliza si su última tarea sigue en marcha (status `running`/`working`). |

### Tarea M2: Reactivar Antigravity como medio de lanzamiento remoto

| Campo | Valor |
|---|---|
| `id` | `AGT1217A` |
| `ola` | `antigravity-1217` |
| `titulo` | Conectar Antigravity al orquestador |
| `archivos` | 1. `scripts/puente/antigravity_integracion.py` |
| `depende` | Ninguna |
| `prompt` | Escribir validador `antigravity_health()` que ejecute `room-cli` equivalents o verifique que el daemon `anty` no esté corriendo y reporte estado. Luego escribir `lanzar_por_antigravity(prompt, modelo)` que, si el director aprueba, lance la tarea mediante `agy` CLI con modelo Gemini adecuado. El archivo ha de exportar `aprobar_antigravity` (retorna `true`/`false` según aprobación manual de Maggasukha) y `medio` (`"antigravity"`). Pending: crear `~/.starseed/antigravity_aprobado.txt` como marcador de aprobación. |

### Tarea M3: Reactivar Codex writer con sonda de token y LSP enabled

| Campo | Valor |
|---|---|
| `id` | `CDX1217A` |
| `ola` | `codex-1217` |
| `titulo` | Reactivar escritor Codex con sonda y TSC controlado |
| `archivos` | 1. `scripts/enjambre/sonda_escritor.py` (módulo de sonda, ≤ 60 líneas) <br>2. `scripts/puente/reactivar_codex.py` (≤ 60 líneas) |
| `depende` | `M1` |
| `prompt` | Escribir `sonda_escritor()` que, antes de que un agente intente escribir, haga un GET a la pasarela libre actual (xKiro/nim/aihubmix) con timeout 3 s y interprete 200/429/402. Si 429, retornar `"agotado"` y el orquestador pasará al siguiente proveedor. Si 200, retornar `"listo"` con el modelo disponible. Escribir `escritor_listo()` que llame a `sonda_escritor()` y retorne `true` solo si el modelo tiene cupo restante. Mover `"lsp": {"typescript": {"disabled": false}}` en `~/.config/opencode/opencode.json` para permitir tsc en caliente cuando Codex escribe. El archivo `reactivar_codex.py` ha de exportar `escribir_con_codex(prompt)` que use el modelo devuelto por `escritor_listo()`, pase tsc-turno.sh y vitest (archivo específico, no suite entera) antes de integrar. Rules: ≤3 archivos por escritura, ≤120 líneas por archivo, sin `any`, español con acentos. |

---

## 5. Notas de Validación

- Cada tarea nueva ha de fallar sin su arreglo (prueba determinista: sin red).
- Las pruebas vitest se corren con `NODE_ENV=test` y solo del archivo o carpeta tocado, nunca la suite entera.
- TSC se corren con `bash scripts/enjambre/tsc-turno.sh`, nunca `npx tsc` directo.
- No se tocan `vitest.setup-dom.ts` ni preparaciones globales.
- Los IDs de tarea han de ser únicos en todo el histórico y entre los archivos de cola vivos.

---

**Fin de la auditoría AUD1217A**