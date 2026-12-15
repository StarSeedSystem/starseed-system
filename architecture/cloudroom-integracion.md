# Cloudroom — Contrato de integración con MetaGenesis

> Inventario generado desde `room-cli --help` v180 y subcomandos. Cada fila: función, para qué sirve a MetaGenesis, qué director la usaría, riesgos (coste, permisos, datos), orden de integración. **Marcado con ⚠️ lo que necesita el visto bueno de Maggasukha**.

---

## Resumen ejecutivo

Hoy MetaGenesis usa **1 sola función**: `thread spawn --machine cloud` (hilo de nube por tarea).
Cloudroom v180 expone **30+ funciones** en 14 grupos de comandos. Este contrato propone integrarlas en 4 fases, priorizando lo que desbloquea capacidad local gratuita y automatización de directores.

| Fase | Qué integra | Capacidad nueva | Visto bueno Maggasukha |
|------|-------------|-----------------|------------------------|
| 1 | `machine register` (A1, Maggabox) + `thread spawn --machine <id>` | Hilos locales **sin tope mensual ni créditos** (hoy 2 máquinas: ~2,9 GB libres) | ⚠️ **SÍ** — inscribir máquinas propias |
| 2 | `environment diff-patch` + `thread tell` como **corredor de puertas** (tsc → vitest → build → revisión) | Sandbox de nube ejecuta las MISMAS puertas que el enjambre local | No (ya usa `diff-patch` en `cloudroom_lanzar`) |
| 3 | `loop create/run` para trabajos periódicos de directores | Directores corren solos cada N horas/días sin orquestador humano | ⚠️ **SÍ** — activar bucles autónomos |
| 4 | `director lessons` + `director autonomous` como fuente del **director optimizador** | Lecciones aprendidas automáticas → retroalimentan `potenciar_capacidad` / `buscar_capacidad` | ⚠️ **SÍ** — modo autónomo del Director |

---

## Inventario completo (una fila por función)

| # | Comando / Subcomando | Para qué sirve a MetaGenesis | Director responsable | Riesgos (coste / permisos / datos) | Orden | Visto bueno Maggasukha |
|---|----------------------|------------------------------|----------------------|------------------------------------|-------|------------------------|
| 1 | `thread spawn --machine cloud` | **YA USADA**: lanza tarea a hilo de nube (100/mes gratis) | Director de capacidad (nube) | Cupo 100 hilos/30 días; gasta créditos de modelos de pago | 0 (actual) | No |
| 2 | `thread spawn --machine <id>` | Lanza tarea a **máquina propia** (A1, Maggabox): **hilos locales ilimitados, sin créditos** | Director de capacidad (local) | Requiere inscribir máquinas; memoria limitada (~1,6 GB A1, ~1,3 GB Maggabox) | **1** | ⚠️ **SÍ** — inscribir máquinas |
| 3 | `thread tell` | Reanuda hilo parado por corte de proveedor/modelo (mismo hilo, **no gasta cupo**) | Director de capacidad (nube) | Ya implementado en `cloudroom_lanzar.seguir` | 2 | No |
| 4 | `environment diff-patch` | Extrae parche del sandbox cuando el agente no empuja rama (entra por puertas tsc/vitest/build) | Director de puertas | Ya implementado en `cloudroom_lanzar._parche` | 2 | No |
| 5 | `thread list --include-archived` | Detecta hilos `idle`/`completed` reutilizables (capacidad real > cupo teórico) | Director de capacidad | Solo lectura | 2 | No |
| 6 | `machine register` | Inscribe Mac propia (ssh, daemon user service con linger) como proveedor local | Director de infraestructura | **Expone la Mac a Cloudroom**; acceso SSH; daemon persistente | **1** | ⚠️ **SÍ** |
| 7 | `machine list` / `machine show` | Consulta máquinas disponibles y su estado (connected, providers, memoria) | Director de infraestructura | Solo lectura | 1 | No |
| 8 | `machine providers` | Lista proveedores de CLI disponibles en la máquina (hoy: `acp-opencode`; `pi` no en A1) | Director de capacidad | Solo lectura | 1 | No |
| 9 | `loop create` | Crea ejecución programada de agente/script (local o nube) con cron/expresión | Director de automatización | **Ejecuta código autónomo en sandbox**; gasta cupo si usa nube | **3** | ⚠️ **SÍ** — bucles autónomos |
| 10 | `loop list` / `loop run` / `loop delete` | Gestiona loops existentes | Director de automatización | Solo lectura/gestión | 3 | No |
| 11 | `director ping` | Comprueba si el Director de Cloudroom está vivo | Director de salud | Solo lectura | 4 | No |
| 12 | `director scan` | Escanea hilos y devuelve resumen (estado, modelo, proveedor, duración) | Director de observabilidad | Solo lectura | 4 | No |
| 13 | `director lessons` | **Lecciones aprendidas** del Director: qué modelos fallan, qué proveedores saturan, patrones de error | **Director optimizador** (Jev) | **Dato valioso para `buscar_capacidad` / `potenciar_capacidad`** | **4** | ⚠️ **SÍ** — modo autónomo |
| 14 | `director autonomous` | Activa/desactiva modo autónomo del Director (gestiona hilos, reanuda, rota modelos solo) | Director optimizador | **Toma decisiones sin humano**; gasta cupo/créditos | **4** | ⚠️ **SÍ** — modo autónomo |
| 15 | `workflows create` | Flujos duraderos multi-paso (ej: investigación → síntesis → validación → publicación) | Director de flujos | Estado persistente en Cloudroom; gasta hilos por paso | 5 | ⚠️ **SÍ** si auto-ejecutables |
| 16 | `connect` | Abre túnel desde teléfono / comparte puertos locales con la nube | Director de acceso remoto | **Expone puertos locales**; túnel externo | 6 | ⚠️ **SÍ** |
| 17 | `vm create` / `vm list` / `vm start` / `vm stop` / `vm delete` | Gestión completa de sandboxes (VMs) para aislamiento total | Director de infraestructura | **Recursos de máquina anfitriona** (CPU, RAM, disco) | 7 | ⚠️ **SÍ** si persistentes |
| 18 | `terminal open` / `terminal send` / `terminal close` | Terminal interactiva en sandbox (debug, inspección manual) | Director de debugging | Acceso shell completo en sandbox | 7 | No (bajo demanda) |
| 19 | `file read` / `file write` / `file list` / `file delete` | FS remoto del sandbox (leer/escribir artefactos sin git) | Director de artefactos | **Lectura/escritura arbitraria** en sandbox | 7 | No (bajo demanda) |
| 20 | `environment list` / `show` / `status` | Estado del entorno de un hilo (runtime, dependencias, puertos) | Director de observabilidad | Solo lectura | 2 | No |
| 21 | `skill install` / `list` / `remove` | Instala skills (prompts + herramientas) en el sandbox del hilo | Director de habilidades | Código arbitrario en sandbox | 8 | ⚠️ **SÍ** si auto-instalables |
| 22 | `plugin install` / `list` / `remove` | Plugins de Cloudroom (extensiones del runtime) | Director de infraestructura | Modifica comportamiento del runtime | 8 | ⚠️ **SÍ** |
| 23 | `marketplace search` / `install` / `list` | Busca e instala skills/plugins publicados por la comunidad | Director de habilidades | **Código de terceros** en sandbox | 8 | ⚠️ **SÍ** |
| 24 | `instructions set` / `get` / `list` | Instrucciones personalizadas por hilo/proyecto (system prompt persistente) | Director de prompts | Persiste en Cloudroom; afecta a todos los hilos | 5 | No |
| 25 | `github connect` / `disconnect` / `repos` | Vincula cuenta GitHub, lista repos, gestiona permisos de la nube | Director de GitHub | **Token GitHub en la nube de Cloudroom** | 5 | ⚠️ **SÍ** |
| 26 | `secret set` / `get` / `list` / `delete` | Gestión de secretos en la nube (API keys para modelos de pago) | Director de claves | **Secretos en la nube de Cloudroom** (no en repo) | 5 | ⚠️ **SÍ** |
| 27 | `keep-awake enable` / `disable` / `status` | Mantiene sandbox vivo entre tareas (evita cold start) | Director de rendimiento | **Consume recursos mientras inactivo** | 6 | ⚠️ **SÍ** |
| 28 | `internet-watch enable` / `disable` | Monitoriza conectividad del sandbox (reintenta si cae red) | Director de fiabilidad | Solo observación | 6 | No |
| 29 | `provider-retry configure` / `status` | Configura reintentos automáticos por proveedor (429, 5xx, timeout) | Director de fiabilidad | Afecta comportamiento de `thread tell` reanudación | 4 | No |
| 30 | `setup export` / `apply` | Exporta/importa configuración completa **sin secretos** (machines, loops, skills, env) | Director de infraestructura | **Porta configuración entre máquinas/entornos** | 1 | No (útil para backup) |
| 31 | `usage show` / `export` | Estadísticas de uso: hilos, créditos, cupo, modelos, proveedores | Director de capacidad / facturación | Solo lectura | 2 | No |
| 32 | `cloud status` / `check` / `github` / `env` / `repo` / `setup` / `auto-delete` | Estado de la cuenta en la nube, claves, repos conectados, auto-limpieza | Director de infraestructura | `cloud env` maneja **claves de API en la nube** | 0 (parcial) | ⚠️ **SÍ** para `cloud env set` |

---

## Detalle de las 4 fases propuestas

### Fase 1 — Máquinas propias como capacidad local (PRIORIDAD ALTA)

**Qué**: `machine register` para A1 (`starseed-a1`, ya inscrita, connected, `acp-opencode`) y Maggabox (`starseed-maggabox`, connected, Node 22.23.5, `acp-opencode`). `thread spawn --machine <id>` para lanzar hilos locales.

**Por qué**: 
- Hilos locales = **sin tope mensual (100/30d), sin créditos, sin latencia de red**.
- A1: ~1,6 GB RAM libres. Maggabox: ~1,3 GB RAM libres. Juntas ≈ 2,9 GB para hilos paralelos.
- Hoy `cloudroom_lanzar` solo usa `--machine cloud`. Cambiar a máquina local es **un flag**.

**Riesgos**: 
- Daemon SSH persistente en la Mac (user service con `linger`).
- Memoria compartida con el enjambre local (8 GB total).
- `pi` (NIM/xKiro/Gemini) no disponible en A1; solo `opencode`.

**Visto bueno Maggasukha**: ⚠️ **REQUERIDO** para inscribir máquinas y lanzar hilos locales.

**Archivos a tocar**:
- `scripts/puente/cloudroom_lanzar.py`: `orden_spawn` acepta `--machine <id>` (ya lo soporta CLI).
- `scripts/puente/cloudroom_modelos.py`: `candidatos_modelo` filtra por proveedores disponibles en la máquina (`machine providers`).
- `scripts/puente/medio_cloudroom.py`: `sondear` incluye máquinas locales en capacidad.

---

### Fase 2 — Sandbox como corredor de puertas (YA PARCIAL)

**Qué**: Usar `environment diff-patch` + `thread tell` no solo para recoger resultado, sino para **ejecutar las puertas del enjambre dentro del sandbox** (tsc → vitest → build → revisión) antes de devolver el parche.

**Por qué**: 
- Hoy el agente en la nube corre `tsc` y pruebas por su cuenta (brief lo pide). No hay verificación centralizada.
- `diff-patch` ya convierte el resultado en commit verificable por `traer_nube`.
- `thread tell` permite **inyectar comandos de verificación** en el hilo vivo (reanudación).

**Riesgos**: 
- Tiempo extra en sandbox (cupo de hilo).
- Sandbox puede no tener `node_modules` / cache (cold start).

**Visto bueno Maggasukha**: No (extensión de lo ya implementado).

**Archivos a tocar**:
- `scripts/puente/cloudroom_lanzar.py`: `brief` incluye paso explícito de puertas; `seguir` inyecta `thread tell` con orden de verificación si el hilo termina sin rama.

---

### Fase 3 — Loops para trabajos periódicos de directores (PRIORIDAD MEDIA)

**Qué**: `loop create` con expresión cron para que directores corran solos:
- **Director de capacidad**: `loop` cada 6h → `sondear` + `lanzar` si hay cupo y tareas.
- **Director optimizador**: `loop` diario → `buscar_capacidad` + `potenciar_capacidad` + actualiza salud/proveedores.
- **Director de limpieza**: `loop` semanal → `apagar_ayudante`, `cerrar_app`, poda hilos archivados > 30d.

**Por qué**: 
- Elimina necesidad de orquestador humano disparando pasadas.
- Los directores ya son funciones puras (`ritmo`, `evaluar_modelos`, `cupo_claude`); solo falta el trigger temporal.

**Riesgos**: 
- **Ejecución autónoma sin supervisión humana** (gasta cupo/créditos si mal configurado).
- `loop` en nube gasta hilos del cupo; `loop` en máquina local no.

**Visto bueno Maggasukha**: ⚠️ **REQUERIDO** para activar bucles autónomos.

**Archivos a tocar**:
- Nuevo: `scripts/puente/cloudroom_loops.py` (módulo puro: define loops, genera `room-cli loop create`).
- `scripts/puente/medio_cloudroom.py`: `decidir_uso` puede ser llamado por loop.

---

### Fase 4 — Director de Cloudroom como fuente del optimizador (PRIORIDAD MEDIA-ALTA)

**Qué**: 
- `director lessons` → alimenta `buscar_capacidad.SALUD` y `potenciar_capacidad` (qué proveedores fallan, qué modelos retirados).
- `director scan` → observabilidad en Genesis (hilos vivos, modelos, proveedores, cortes).
- `director autonomous` → **solo tras validación humana**: el Director rota modelos, reanuda hilos, gestiona cupo solo.

**Por qué**: 
- Hoy `buscar_capacidad` usa salud compartida (`~/.starseed/salud-proveedores.json`) escrita a mano.
- El Director de Cloudroom **ve la realidad** de cada hilo (log, corte, proveedor, modelo).
- Lecciones automáticas = retroalimentación real, no heurística.

**Riesgos**: 
- `director autonomous` = **agente que toma decisiones de gasto** (cupo, créditos, modelos).
- Datos de hilos (prompts, salidas) procesados por el Director de Cloudroom.

**Visto bueno Maggasukha**: ⚠️ **REQUERIDO** para modo autónomo y para usar lecciones como fuente oficial.

**Archivos a tocar**:
- `scripts/puente/cloudroom_director.py` (nuevo módulo puro: parsea `director lessons/scan`, mapea a `buscar_capacidad`).
- `scripts/puente/buscar_capacidad.py`: fuente `director_lessons` además de `salud-proveedores.json`.
- `scripts/puente/potenciar_capacidad.py`: considera lecciones del Director.

---

## Matriz de riesgos y decisiones

| Función | Coste directo | Permisos requeridos | Datos que salen de la Mac | Decisión Maggasukha |
|---------|---------------|---------------------|---------------------------|---------------------|
| `machine register` | 0 € | SSH daemon, linger, acceso fs | Clave pública SSH, IP local | ⚠️ **APROBAR** |
| `thread spawn --machine local` | 0 € (RAM/CPU local) | Acceso a repo clonado | Código del repo (copia) | ⚠️ **APROBAR** (tras register) |
| `loop create` (nube) | Cupo 100/30d | Sandbox en nube | Código + prompt del enjambre | ⚠️ **APROBAR** caso a caso |
| `loop create` (local) | 0 € | Sandbox local | Código del repo (copia) | ⚠️ **APROBAR** |
| `director autonomous` | Cupo/créditos modelos | Control total de hilos | Logs completos de hilos | ⚠️ **APROBAR** tras auditoría |
| `director lessons` | 0 € | Lectura logs hilos | Resúmenes anonimizados | ⚠️ **APROBAR** (solo lectura) |
| `cloud env set` | Coste modelo de pago | Clave API en nube Cloudroom | Secreto en nube (no en repo) | ⚠️ **APROBAR** por clave |
| `connect` / `keep-awake` | Recursos nube | Túnel externo / sandbox vivo | Puertos locales expuestos | ⚠️ **APROBAR** |
| `skill/plugin/marketplace` | 0 € | Código arbitrario en sandbox | Código de terceros en sandbox | ⚠️ **APROBAR** por item |

---

## Orden de integración recomendado (con hitos)

| Hito | Qué se entrega | Archivos nuevos/modificados | Puerta |
|------|----------------|----------------------------|--------|
| **H1** | Inventario validado (`cloudroom_capacidades.py` + tests) | `scripts/puente/cloudroom_capacidades.py`, `test_cloudroom_capacidades_1205.py` | tsc, vitest |
| **H2** | Contrato firmado (este doc) | `architecture/cloudroom-integracion.md` | Aprobación Maggasukha |
| **H3** | Fase 1: Máquinas locales operativas | `cloudroom_lanzar.py` (flag `--machine`), `cloudroom_modelos.py` (filtro providers), `medio_cloudroom.py` (capacidad local) | tsc, vitest, **Maggasukha prueba 1 hilo local** |
| **H4** | Fase 2: Corredor de puertas en sandbox | `cloudroom_lanzar.py` (brief con puertas, `seguir` inyecta verificación) | tsc, vitest, hilo real pasa puertas |
| **H5** | Fase 3: Loops de directores definidos | `cloudroom_loops.py` (nuevo), `medio_cloudroom.py` (llamable por loop) | tsc, vitest, **Maggasukha aprueba 1 loop en seco** |
| **H6** | Fase 4: Director lessons → salud | `cloudroom_director.py` (nuevo), `buscar_capacidad.py` (fuente director) | tsc, vitest, **Maggasukha aprueba modo lectura** |
| **H7** | Fase 4 completa: Director autonomous (opcional) | `cloudroom_director.py` (modo auto), `potenciar_capacidad.py` (lee lecciones) | **Maggasukha aprueba tras 1 semana en sombra** |

---

## Notas de implementación

1. **Módulos puros primero**: Cada fase empieza con módulo puro (≤3 archivos, ≤120 líneas) + tests. Cableado en tarea separada.
2. **Nada de secretos en código**: `cloud env set` usa stdin; nombres de variables en `STARSEED_CLOUDROOM_*`.
3. **Gratis primero**: Máquinas locales → loops locales → nube solo si cabe cupo.
4. **Relevo automático**: `provider-retry` + `director lessons` → `buscar_capacidad` rota proveedores sin humano.
5. **Observabilidad en Genesis**: `director scan` + `usage show` → panel de medios en tiempo real.
6. **Rollback**: `setup export` antes de cada fase; `setup apply` para revertir.

---

## Próximos pasos inmediatos

1. **Maggasukha aprueba Fase 1** (inscribir A1 y Maggabox ya hechas; falta lanzar primer hilo local).
2. Ejecutar `room-cli thread spawn --machine starseed-a1 --provider opencode --model glm-5.3-flash-free --prompt "test" --json` en seco.
3. Validar que `diff-patch` trae resultado y pasa `tsc` + `vitest` en `traer_nube`.
4. Con H3 en verde, diseñar loops de Fase 3 (qué directores, qué frecuencia, qué máquina).

---

*Documento vivo: se actualiza al cerrar cada hito. Fecha: 2026-12-08. Autor: Hermes → Claude (CLR1205D).*
## CLR1214A · Cloudroom hace trabajo de verdad y gasta sus créditos con ritmo (14-12)

- **Sueños por Cloudroom** (`scripts/puente/cloudroom_suenos.py`): las tareas `tipo: analisis` no privadas se dan primero a las máquinas
  propias (starseed-a1, starseed-maggabox: sin créditos) y después a hilos de nube YA abiertos reutilizados (`thread update` + `thread tell`;
  el cupo de hilos nuevos da 429). El hilo trabaja en solo lectura y contesta un JSON que se valida con el analista y se escribe donde lo
  dejaría la tubería de los sueños; la tarea pasa a «informe». Registro propio `~/.starseed/cloudroom-suenos.json`, `medio: cloudroom-suenos`.
- **Código cedido**: en una máquina propia va su proveedor (`acp-opencode`, `STARSEED_CLOUDROOM_PROVEEDOR_MAQUINA`), sin el modelo de la
  nube; la pausa del medio y la falta de modelos de nube ya no paran las máquinas; se reutilizan también los hilos en error propios y los
  «Security sweep» (`STARSEED_CLOUDROOM_REUSO_TITULOS`).
- **Tope de créditos por día** (`cloudroom_creditos_dia.py`): `min(tope, créditos que quedan ÷ días hasta el reinicio)`; tope por
  `STARSEED_CLOUDROOM_CREDITOS_DIA` o `tope_creditos_dia` en `~/.starseed/cloudroom-uso.json` (defecto 90); coste estimado por tarea 12
  (`STARSEED_CLOUDROOM_CREDITOS_POR_TAREA`). Con 849 créditos y 10 días salen ~85 al día.
- **Medidor**: lee el `usage --json` real (`credits`/`credits_limit`) y añade `extras.en_curso` y `extras.ritmo_creditos`.
- La app solo se abre con trabajo y no se cierra con sueños en marcha (`STARSEED_CLOUDROOM_NO_CERRAR` la deja siempre abierta).
