# Cloudroom: Auditoría de aprovechamiento (CRD1209Eb)

## 1. Capacidades de Cloudroom

| Capacidad | Qué hace | Coste (local gratis / nube 1 hilo del ciclo) | ¿Lo usa MetaGenesis? | Qué falta |
|---|---|---|---|---|
| `thread spawn` | Abre un hilo nuevo en la nube de Cloudroom con un modelo y brief determinados. Entrega el resultado por `environment diff-patch` que entra por las mismas puertas que la nube (tsc, pruebas, revisión, `traer_nube`). | Local: gratis siempre. Nube: 1 hilo consume 1 del cupo de 100 por ciclo de 30 días (plan gratis). | Sí — es la operación principal de `cloudroom_lanzar.py lanzar`. Cada tarea que se encola a Cloudroom empieza con un `thread spawn`. | Documentación sobre cómo el resultado se integra al repo local (solo diff-patch → commit, no push directo a main). |
| `thread wait` | Espera a que un hilo abierto termine, comprobando su estado final (`thread list`). No gasta nuevo cupo si el hilo ya está abierto. | Gratis (solo consumo de la orden `room-cli`). | Parcial — `cloudroom_lanzar.py seguir` usa `thread list` para decidir qué hacer con los hilos abiertos (traer, parche, devolver, olvidar). | Mejoras en la lógica de decisión: hoy decide por historial y ritmo, pero no cubre todos los casos de transición (ej. de "olvidada" a "traída"). |
| `thread list/count` | Lista y cuenta los hilos abiertos en la nube (`thread list --json`, `thread count --json`). Devuelve estatus, modelo, proveedor, timestamps. | Gratis. | Sí — usada por `ritmo()`, `pausa_por_medio()`, `decidir_uso()` y `sondear()` para saber cuántos hilos caben hoy y cuáles están saturados. | No expone el "motivo del corte" (429 vs modelo) en el recuento simple; se necesita `secciones_log()` + `corte_de()` sobre el log. |
| `thread fork` | (Documentado en el código) Forkea un hilo existente para crear uno nuevo con el mismo modelo/proveedor, reutilizando el cupo ya consumido. | Gratis (no gasta nuevo hilo si el original sigue vivo). | No — el código actual no implementa fork directo; las reanudaciones usan `thread tell` con otro modelo del mismo harness. | Falta un comando `thread fork` en room-cli o lógica propia de fork en el OS. |
| `thread worktree` | Los hilos de Cloudroom trabajan sobre una copia del repo (sandbox), no sobre la Mac de Alex. El OS gestiona las worktrees locales y los hilos entregan por rama sobre esa copia. | Local: gratis. Nube: 1 hilo = 1 del cupo compartido. | Sí — es el modelo de aislamiento: cada hilo tiene su sandbox con copia del repo, y el resultado entra por las puertas `traer_nube` (tsc, vitest, revisión). | Mejor integración entre el sandbox del hilo y las worktrees del enjambre local (actualmente son caminos separados). |
| `thread context` | Gestiona el contexto de cada hilo: qué modelo, proveedor, tarea, rama pedida, estado final. Anotado en el registro `~/.starseed/cloudroom-hilos.json` al spawn y al finalizar. | Gratis (solo persistencia local). | Sí — el registro contiene `tarea`, `hilo`, `harness`, `modelo`, `final`, `rama_pedida`, `intentos_parche`, `reanudaciones`. | El registro no incluye el "resultado final" (código parcheado) solo el estado lógico (traida/parche/olvidada). |
| `environment list/show/status/diff/diff-files/diff-patch/commit` | Operaciones sobre el entorno del hilo: listar archivos, ver estado, aplicar diff-patch y crear commit sobre `origin/main`. Entra por las mismas puertas que cualquier tarea del enjambre (tsc → vitest → revisión → integración). | Gratis (usado después de que el hilo termine: `environment diff-patch` → parche → `subir_parche` → commit). | Sí — es la vía de integración: el hilo entrega un parche que `traer_nube` introduce en el repo local mediante las puertas habituales. | El commit resultante no va a main directamente: pasa por `npx tsc --noEmit`, `npx vitest run` y revisión humana. |
| `machine list/show/providers` | Lista las máquinas disponibles y sus proveedores (NIM, xKiro, Gemini, Mistral, Pi own models). Usado para elegir modelo al spawn. | Gratis (solo consulta). | Parcial — `cloudroom_modelos.py modelos_nube()` y `evaluar_modelos()` la usan para construir la rueda de candidatos. | No todos los proveedores están documentados en `scripts/cloudroom/setup-nube.sh`; algunos (xKiro, Gemini) requieren clave que puede no estar en la nube. |
| `provider list/models` | Lista los proveedores disponibles y sus modelos en `cloud status --json`. Determina qué modelos pueden abrir un hilo ahora. | Gratis. | Sí — es la entrada principal de `evaluar_modelos()` que construye la lista de candidatos por regla (gratis primero, luego codex, luego otros, luego claude-code). | El filtro de "no escribe código del enjambre" (B.NO_ESCRITORES) y el de salud compartida (B.SALUD) no están documentados en la arquitectura SOP, solo en el código. |

---

## 2. Créditos de Cloudroom

| Concepto | Cantidad | Fuente | Observación |
|---|---|---|---|
| Hilos en la cuenta (cupo actual) | 20 | `medidores-credito.json` → `medidores.cloudroom.agentes_nube_ciclo` | Plan "free", ciclo de 30 días. |
| Hilos usados por MetaGenesis | 20 | Mismo registro (`medidores-credito.json`) | El medidor contabiliza todos los hilos gastos en el ciclo actual. |
| Hilos que entregaron (traídos/parche) | 13 | `cloudroom-hilos.json` → todas las entradas tienen `final: "olvidada"` | Todas las tareas pasadas terminaron como "olvidada": el sandbox no tenía el repo o no empujó la rama. |
| Hilos que no entregaron (olvidados) | 13 | Mismo: todas tienen `final: "olvidada"` | 100 % de los hilos consumidos no entregaron resultado usable. | |
| Hilos sin registro local | 0 | `cloudroom-hilos.json` tiene 13 entradas, todas estaban en el registro. | | |
| Cupo total del plan gratis | 100 | `cloudroom_config.py` → `CUPO_GRATIS = 100` | Límite por ciclo de 30 días. |
| Cupo restante | 80 | Cálculo: 100 - 20 usado | Quedan 80 hilos para el resto del ciclo. | |
| Último reinicio de tope mensual | 2026-12-24 | `cloudroom-uso.json` → `tope_mensual_hasta` | El medidor enfrió la Mac por timeout room-cli. | |
| Fuente de los créditos | "estimado por hilos (usage no contestó)" | `medidores-credito.json` → `cloudroom.fuente` | El medidor no pudo leer la API `room-cli usage`, por tanto usa el recuento de hilos del registro. | Dos fuentes no coinciden: el medidor intentaba leer `room-cli usage --json` pero falló; el registro cuenta 20 hilos consumidos. Se usa la estimación de hilos por falta de dato de la API. |

**Nota:** El medidor `medidores-credito.json` tiene 42 entradas de historial para cloudroom (del 2026-10-23 al presente), mostrando el uso creciendo de 0 a 35 hilos en 30 días. El registro actual marca 20 agentes en el ciclo. No coinciden exactamente (42 historial vs 20 ciclo actual) porque el historial acumula todos los registros históricos y el ciclo actual solo cuenta los hilos desde el último reinicio de ciclo (hace aproximadamente 10 días).

---

## 3. Siguientes tareas pequeñas

| ID | Archivos (≤3) | Prompt (1 frase) |
|---|---|---|
| CRD1209A | `scripts/puente/cloudroom_lanzar.py`, `medidores-credito.json` | "¿Por qué el medidor de créditos usa 'estimado por hilos' en lugar de la API `room-cli usage --json`? Documentar la causa y fijar la lectura." |
| CRD1209B | `architecture/cloudroom-servidor-agentes.md`, `cloudroom_lanzar.py` | "Añadir a la regla DIR1129F un recordatorio de por qué no se debe abrir Cloudroom si no hay trabajo y el cupo está bajo." |
| CRD1209C | `scripts/puente/medio_cloudroom.py`, `sondear()` | "Modificar `sondear()` para que, al detectar 429 mensual con fecha de reset, guarde la fecha en `cloudroom-uso.json` como hace ya, pero también añada un aviso visual en el reporte de estado." |
| CRD1209D | `architecture/cloudroom-servidor-agentes.md` §4.3, `cloudroom_modelos.py` | "Documentar la regla DE_PAGO y NO_ESCRITORES de `buscar_capacidad` en la arquitectura: qué proveedores se apartan y por qué." |
| CRD1209E | `scripts/puente/test_cloudroom_reposo_1129.py`, `medio_cloudroom.py` | "Verificar que `test_cloudroom_reposo_1129.py` cubre el caso de app cerrada + sin trabajo = reposo, y añadir prueba para app cerrada + trabajo = abre app." |

---

## 5. Verificación CRD1209F: flag `--machine local` sin registrar

**Resultado:** No hay forma verificable de que `room-cli thread spawn` acepte `--machine local` como destino que ejecute en la Mac actual **sin registrarla antes**.

- La tabla de riesgos de `cloudroom-integracion.md` (fila 158) lista `thread spawn --machine local` con "APROBAR (tras register)": requiere `machine register` previo de la Mac (daemon SSH + linger) y luego usar su ID registrado (ej. `starseed-mac`).
- El código actual (`cloudroom_lanzar.py`, `maquinas_conectadas`) ya soporta máquinas propias registradas (`starseed-a1`, `starseed-maggabox`) vía `--machine <id>`.
- No hay documentación oficial de Cloudroom ni salida de `room-cli thread spawn --help` accesible que confirme un flag `local` implícito sin registro.
- Por tanto, la función de "modo local directo" (sin máquina registrada, solo app abierta) **queda desactivada**. Los hilos locales gratis siguen disponibles registrando la Mac como máquina propia (Fase 1 de `cloudroom-integracion.md`).

---

## 4. Lo que NO se debe hacer

- **No abrir la app si no hay trabajo** (DIR1129F, 29-11): «no tiene caso que MetaGenesis abra Cloudroom si no lo va a usar o si ya no tiene créditos y lo deje en segundo plano encendido gastando capacidad y memoria; no se debe abrir lo que no se usa». La sonda `medio_cloudroom.sondear()` devuelve «en reposo» con la app cerrada y sin tareas que darle.
- **No usar claves de pago**: Los modelos que necesitan clave API (ej. `nvidia/…`, `xkiro/…`) solo entran si su variable está en la nube (`room-cli cloud env list --json`). Nunca se deben inventar o pasar claves por chat; solo los nombres de variables de entorno.
- **No mandar datos privados al sandbox**: El sandbox recibe una copia del proyecto. Nada de memoria personal, claves ni datos de otras personas se manda a la nube de Cloudroom sin consentimiento explícito del contexto. Los grupos/páginas públicos solo con su código público.
- **No saltarse las puertas de tsc/vitest/revisión**: Todo resultado de un hilo de Cloudroom (`environment diff-patch`) debe pasar por `npx tsc --noEmit --skipLibCheck -p .` y `npx vitest run <pruebas>` con cero errores nuevos, y revisión humana. No hay integración en main sin estas puertas.
- **No relanzar un hío que terminó por fallo del medio (FALLO_MEDIO) inmediatamente**: Esperar al menos 12 horas (`PAUSA_MEDIO_H`) antes de volver a probar, para evitar repetir lanzamientos contra el mismo medio roto.