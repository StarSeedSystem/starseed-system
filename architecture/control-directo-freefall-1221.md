# Control directo de Astraura (Freefall) · actualización 1221 del contrato

Sigue a `architecture/control-directo-freefall-1217.md`; lo que no cambia aquí sigue valiendo (secciones 1–12 de 1217).
Dirección: Claude. Código: PR #5 (rama `claude/freefall-orbe-1221`, borrador). Inventario: `matriz-cobertura-freefall.md`
(722 ids, paquetes FFS1221-01…27). Atribución en cada archivo portado: «Adaptado de Freefall (github.com/walidboulanouar/freefall,
MIT, Walid Boulanouar)».

## 1. Qué trae el PR #5

Paquetes hechos: 01 gramática, 02 reflejo, 03 compuerta, 04 sesión, 05 capas de modelos, 06 ejecutor DOM, 13 orbe y compañero,
15 (la parte de interfaz: Esc×2, «tu entrada gana», pastilla), 22 (ajustes; destinos y transporte se guardan pero aún no se usan)
y 25 (ficha de Freefall en la Librería, siembra v30). La revisión adversarial (ALTA-1…5, MEDIA-1…6, BAJA-1…4) está arreglada en
`b8a394b` con pruebas de regresión. Estado de las pruebas: 56 archivos y 1 270 pruebas en verde.

### Mapa de la API (todo en `src/lib/control-directo/` salvo lo marcado)

| Pieza | Archivo | Qué usar |
|---|---|---|
| Entrada única | `crear-control.ts` | `crearControlDirecto(opciones)` → `ejecutar`, `confirmar`, `reanudar`, `detener`, `registrarEsc`, `registrarEntradaUsuario`, `enCurso`. Por defecto: modo `ensayo`, destino `os`, nivel `controlar`, confirmación pendiente caduca a los 60 s. `riesgoCompartido()` para el decisor de pruebas. |
| Interfaz | `control-ui.ts` | `ControladorControlUI` (abrir, cerrar, cambiarModo, señalar, elegirModo, pedir, confirmar, reanudar, detener, destruir), `controlDirectoUI()`, `abrirControlDirecto(origen)`, `opcionesDeAjustes(ajustes, destino)` (hoy ignora `destinos` y `transporte`: lo arregla FDE1221A), `puertosConCompanero`. |
| Ajustes | `perfil.ts` | `AjustesControlDirecto` en `starseed.control-directo.ajustes.v1` (sincronizado por `settings-sync` y `realtime-sync`), `leer/guardar/aplicarParcheControl`, `modoEfectivo`, `fuentesPlanPermitidas`, `motoresDecisorPermitidos`, `receptoresSinConsentimiento`, `aceptarReceptores`, `exportar/importarPerfilControl`. |
| Sesión | `sesion.ts`, `sesion-turnos.ts` | `SesionControl`, eventos `turno/linea/confirmacion/final`, finales `done, asked, stuck, stopped, paused, needs_confirmation, error, budget, unverified`, `LIMITES_POR_DEFECTO` (6 turnos, 120 s), `relojes()` con los seis relojes. |
| Gramática y reflejo | `gramatica*.ts`, `instantaneas*.ts` | `ParserLineas`, `parsearLinea`, `formatearOrden`; reflejo ES/EN con paridad del fixture de Freefall. |
| Seguridad | `compuerta.ts`, `campo-seguro.ts`, `bloqueo-agente.ts` | `ParadaEmergencia` (Esc×2 en 1 s), `EntradaUsuario` (1,5 s quieto), modos `ensayo/guia/fondo/conducir`, campo seguro falla cerrado, un agente por neurona. |
| Modelos | `decisor.ts`, `decisor-motores.ts`, `planificador.ts`, `capas-modelos.ts` | Decisor BitNet :8790 → Needle WASM → Needle servidor → Jev → local; planificador local → StarSeed → gratis → pago; `MedidorCapas`. |
| Ejecución | `ejecutor.ts`, `ejecutor-dom.ts`, `tabla-elementos.ts`, `mapeo.ts` | Vías DOM con `#N`, `ink_unavailable` hasta FTI1221D, neurona propia por la puerta nativa propia (`puerta-propia.ts` → `control_entrada_propia.rs`, FF1221N1: apagada de fábrica, se enciende con diálogo nativo, Rust decide antes de actuar; sin ella → `native_gate_missing`), canal remoto con `mandarOrden`. |
| Destinos | `destinos.ts` | `registrarSesionControl`, `filtrarDestinosDisponibles`, color de la neurona que actúa. |
| UI | `src/components/aurora/control-directo/`, `src/components/astraura/control-directo-section.tsx` | Caja, compañero, escucha de entrada real (`isTrusted`), panel de ajustes en Astraura; dock en `src/lib/dock/funciones-basicas.ts`. |

## 2. Qué va a la cola del enjambre

`/mnt/project-files/freefall/cola-direccion-1221-freefall.json`: 67 tareas de ≤ 3 archivos, encadenadas por archivo para no chocar.

| Paquete | Tareas | Ids |
|---|---|---|
| 14 Tinta | 5 | FTI1221A–E |
| 15 Pausa y confirmaciones (resto web) | 4 | FPA1221A–D |
| 16 Voz (oído local, VAD, parar por voz, respuesta hablada) | 8 | FVO1221A–H |
| 18 Tareas, notas, memoria y rutinas | 7 | FTA1221A–G |
| 19 Registro, relojes, historial, banco, página de prueba | 8 | FRE1221A–H |
| 22 Ajustes que faltan | 4 + 1 | FAJ1221A–D, FDE1221A (usar `destinos` y `transporte`) |
| 12 Nodos (solo web) | 3 | FDE1221B–D |
| 23 Privacidad | 7 | FPR1221A–G |
| 24 Guías (incluye la guía «Control directo de Astraura») | 5 | FGU1221A–E |
| 26 Diagnóstico | 6 | FDI1221A–F |
| 27 Proveedores (sin ChatGPT/Codex hasta D5) | 9 | FPV1221A–I |

La lista de pruebas por función está en `architecture/pruebas/freefall-pruebas-1221.md` (359 filas + 17 pruebas de aparato).

## 3. Pendiente de nivel Claude (no va a la cola)

- **07 Anclaje visual**: `point "…"` con visión local (Bonsai VLM u OmniParser, en la neurona o en una cercana de la malla cifrada); tope de 20 s y 2 pulsaciones; Gemini Computer Use solo como último eslabón con consentimiento.
- **17 Live**: conversación dúplex local primero (oído local + Laya/Jev + voz local), herramientas `act/find/check/say/draw/task` por la compuerta, barge-in. Los Live externos solo con consentimiento.
- **20 MCP**: servidor del control directo para los directores de MetaGenesis (stdio y HTTP solo 127.0.0.1 con token); las mismas reglas que el orbe.
- **21 Protocolo**: decidir si el protocolo v1 de Freefall (sobres, cuadros binarios, prueba de propietario HMAC, reconexión) se adopta para el canal entre neuronas o se marca «no aplica» con su equivalente en el canal remoto actual.
- **25 (resto)**: lanzador del motor alternativo (`freefall serve`) y verificación de firma de los manifiestos; necesita la app nativa.

## 4. Pendiente nativo (necesita la aprobación del dueño para compilar)

- **08 Captura propia**: ScreenCaptureKit, xcap, Windows.Graphics.Capture, MediaProjection; cuadro nuevo < 250 ms, anillo de 8, contraseñas en negro antes de codificar, compañero fuera del cuadro.
- **09 Puerta propia macOS / Linux**: AX y eventos HID en la Mac; AT-SPI y XTest en Linux X11; Wayland responde «sin soporte» con motivo hasta tener portal. Parser y compuerta en Rust con los mismos vectores. Esc×2 global fuera de la ventana.
- **10 Android**: control directo por el servicio de accesibilidad. Hay que arreglar `native/src-tauri/android/ControlEntradaStarSeed.kt:829`: con alcance `total` deja escribir en un campo de contraseña (lo permitió CTL1117K); el contrato §8 dice que nunca. Ver D6 y AP-12.
- **11 Windows completo**: SendInput etiquetado, UIA, captura, hooks de solo escucha, NVDA. Falta un aparato Windows para probar.

## 5. Decisiones del dueño

- **D1 · Confirmación del Mausbot.** En modo fondo, el Mausbot en `aplicar-bajo` pide confirmación de lo no reversible además de la compuerta de la sesión. Recomendación de la revisión: mantenerla (dos llaves).
- **D2 · Escuchas de seguridad por defecto.** Que `crearControlDirecto` instale siempre Esc×2 y «tu entrada gana» (solo eventos `isTrusted`), y no solo la caja. Recomendación: sí.
- **D3 · Consentimiento y primer uso entre aparatos.** Hoy viajan con la cuenta (están dentro de los ajustes sincronizados), así que la tableta no vuelve a ensayar ni a preguntar. ¿Por cuenta o por aparato?
- **D4 · Cuenta atrás de la confirmación.** StarSeed usa 10 s por defecto (1–10); Freefall usa 3 s. La pendiente caduca a los 60 s sin hacerse.
- **D5 · ChatGPT / Codex.** ¿Se quiere usar el plan de ChatGPT o Codex como planificador? Está fuera de la cola hasta que se decida.
- **D6 · Contraseñas en Android con alcance total.** Cambiar la excepción de CTL1117K para que nunca se escriba en una contraseña (recomendado), o dejarla documentada como excepción consciente.

Sospechas que quedan por medir en aparato: la cadena del decisor no tiene un tope global de 2,5 s cuando un motor se cuelga (AP-10); la plataforma por defecto es macOS si no se detecta; el lanzador de la Librería necesita lo nativo.
