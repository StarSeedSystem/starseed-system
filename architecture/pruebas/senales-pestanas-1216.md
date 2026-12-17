# Pruebas funcionales de cada pestaña de Señales · 2026-12-16 (rama `sen1216`)

Página `/senales` (`src/components/mesh/signals-center.tsx`). Pruebas de componente (jsdom) y de integración con datos
realistas: varias neuronas, varias antenas por neurona, señales vivas y caídas, y sin datos. Todo sin red, sin Supabase,
sin Telegram y sin carpetas reales; las claves y cadenas de ejemplo no existen en los archivos de prueba.

Regla que se comprobó en cada pestaña: lo que no se midió se dice («no medible», «sin dato», «sin fuente»), nunca se
inventa un número, y ningún dato raro (NaN, infinitos, listas vacías, almacenamiento corrupto) tumba la página.

## Resultado global

| Carpeta | Archivos | Pruebas |
|---|---|---|
| `src/components/mesh` + `src/lib/senales` + `src/components/network` + `src/lib/network` | 156 | 1786 pasan, 3 omitidas de antes |
| `src/ai/astraura/mesh` | 17 | 211 pasan |
| Guarda `nombre-genesis` | 1 | 2 pasan |

Pruebas nuevas de este frente: 222 en 10 archivos. `tsc` sobre los archivos tocados: sin errores.

## Pestaña «Antenas y señales»

Archivos: `detected-signals-panel.test.tsx` (28), `antenas-bandas-senales.test.ts` (20), `signals-center-pestanas.test.tsx` (21).

| Función | Resultado |
|---|---|
| Cabecera y total de antenas controlables (página y modo incrustado) | Bien |
| Vista por categoría y vista «Por antena» | Bien |
| Filtro de familia (LoRa, Wi-Fi, Bluetooth, IP, USB) | Bien |
| Estados vacíos por antena con su acción real de conexión | Bien |
| Escaneo Bluetooth: iniciar, parar y «no disponible» | Bien |
| Aviso de simulador y modo compacto | Bien |
| Fuentes que no responden (`unavailable`) | Bien |
| Ficha de señal: «no medible» honesto, edad de «oído por última vez» | Bien |
| Acciones de la ficha: conectar serie, BLE, daemon; abrir Red Mesh; abrir neuronas | Bien |
| Wi-Fi por IP, «añadir servidor» con el endpoint bien armado | Bien |
| «Sincronizar ahora» por LoRa (`transmit` con destino) y por neurona (solicitud + QR) | Bien |
| Acción deshabilitada: aviso con su pista; fallo: aviso de error | Bien |
| GPS: sin geolocalización, éxito, permiso denegado, sin radio | Bien |
| NFC: lector real y respaldo cuando no hay | Bien |
| App nativa (`window.open` con `noopener`) | Bien |
| Tarjetas informativas sin botones, estado de BWP «en línea» / «sin vínculo» | Bien |
| Inventario de antenas, bandas por región, presets recomendados, distancia estimada | Bien |
| Detección de ocho clases de señal, NFC no soportado, permisos de GPS | Bien |
| Contador de reglas (plural, singular, datos corruptos) | Bien |
| Botón «Señales por personalidad» → ventana de configuración | Bien |
| Sin señales y rechazo de `detectSignals` | **Corregido** (ver abajo) |

## Pestaña «Red Mesh»

Archivo: `red-mesh-pestana.test.tsx` (27).

| Función | Resultado |
|---|---|
| Panel de control de la malla (estado, transporte, región) | Bien |
| Panel de antenas | Bien |
| Privacidad de la malla (cinco interruptores y sus valores por defecto) | Bien |
| Panel de pares | Bien |
| Chip de estado sobre el almacén real de la malla | Bien |

## Pestaña «Router»

Archivos: `router-center.test.tsx` (25), `routers-malla-plan.test.tsx` (18). Se tocó `router-center.tsx` lo mínimo.

| Función | Resultado |
|---|---|
| Cinco roles de router, persistencia y campos por neurona | Bien |
| Generar NetJSON (JSON válido en cuatro roles, nombre de equipo saneado) | Bien |
| Copiar al portapapeles (éxito y fallo) | Bien |
| Compatibilidad OpenWrt: sin campos, «desconocido», «bloqueado por el operador» | Bien |
| OpenWISP: conectar, enviar solo tras conectar, falta de URL, autenticación, error | Bien |
| OpenWISP: mensaje de éxito | **Corregido** |
| Antenas de telecomunicaciones: alta, baja, persistencia, dBm opcional, NaN no se guarda | Bien |
| Solo se listan las antenas propias o sin dueño; almacenamiento corrupto | Bien |
| Lista de routers de la malla: alta, baja, portátil, persistencia | Bien |
| Plan de troncales: solo con routers OpenWrt, no a sí mismo, sin duplicados | Bien |
| Canales legales por región, banda 2,4 / 5 GHz, anchos, límite de potencia (PIRE) | Bien |
| Clave de malla (32 caracteres, distinta cada vez, no se guarda), guion UCI, descarga | Bien |

## Pestaña «Mapa»

Archivos: `mapa-multiantena-datos-raros.test.ts` (45), `barra-mapa.test.tsx` (15), `mapa-senales-espectro.test.tsx` (8),
`ajustes-centro-tarjeta.test.tsx` (15), más las 30 pruebas ya existentes de `mapa-senales`, `vista-espectro`,
`ficha-senal-espectro`, `lista-aparatos`, `mapa-vivo-red`, `panel-red-compartida` y `mapa-3d`.

| Función | Resultado |
|---|---|
| Modelo multiantena: tres neuronas, antenas LoRa, BLE, IP, serie, relés y cuentas ajenas | Bien |
| Neurona caída: tenue, contada como desconectada, «Ocultar desconectados» | Bien |
| Anonimato de cuentas ajenas, salvo la que eligió mostrarse en el radar público | Bien |
| Filtro «De quién»: todas, mi cuenta, otras, sin cuenta (recuentos fijos) | Bien |
| Filtro de familia (6 familias, una a una y todas ocultas) | Bien |
| Eje de altura: calidad, frescura, saltos, plano; «no medida» se queda en el suelo | Bien |
| Datos raros: ángulo, radio y precisión NaN o infinitos, distancias enormes o negativas, `lastHeard` NaN o futuro, familia desconocida, métrica de saltos corrupta | Bien |
| Calidad NaN | **Corregido** |
| Lista vacía, ids repetidos, 500 señales | Bien |
| Escalas de distancia (BLE/Wi-Fi) con NaN o infinito | Bien |
| Encuentros NFC: sin sitio, NaN, sin permiso, ajenos privados, fuera del disco, caducados | Bien |
| Barra del mapa: Mapa 3D / Plano, familias con recuento, De quién, Ocultar desconectados | Bien |
| Controles 3D: altura, Recentrar, Desde arriba, Etiquetas, Girar (no existe con movimiento reducido) | Bien |
| Botón «Espectro»: abrir y cerrar, cuenta honesta, medios sin fuente con su motivo, ficha, filtros | Bien |
| Espectro con datos raros (frecuencia y fuerza NaN, infinitas, negativas) | Bien |
| Salir del espectro al pulsar Mapa 3D / Plano, modo solo plano | Bien |
| Tarjeta «Mi neurona» y ajustes: guardar nombre (éxito, pendiente, fallo, excepción, Enter) | Bien |
| Privacidad del radar público: modos Anónima, Visible, Oculta; interruptores solo con «Visible» | Bien |
| Radar compartido, caída a plano sin WebGL, selección compartida lienzo-lista | Bien (pruebas existentes) |

## Qué se arregló

1. **`signals-center.tsx` · rechazo sin capturar.** `detectSignals(...)` se llama en un efecto y tras cada acción; si fallaba,
   quedaba un rechazo sin capturar (la página podía mostrar «Algo no salió como esperábamos»). Ahora se conserva la última
   lista buena. Se encontró en rojo con la prueba de rechazo y quedó en verde.
2. **`router-center.tsx` · mensaje de OpenWISP.** Decía «Configuración enviada al controlador», pero el envío solo asigna
   `templates: []`; la NetJSON generada no se envía. Ahora dice «Dispositivo actualizado en el controlador, sin plantillas:
   pega la NetJSON generada en OpenWISP.» (la honestidad la fija una prueba).
3. **`mapa-3d.ts` · calidad que no es un número.** Con `quality: NaN` el marcador salía con radio y altura NaN (se rompe la
   geometría del lienzo). Ahora una calidad no finita se trata como «sin métrica»: color y texto neutros, radio mínimo,
   altura «no medida», y cuenta en `sinCalidad`.
   La revisión adversarial (sen1216-rev) vio que el arreglo era parcial y lo extendió a `lineaResumen` («NaN/100»), `factorError`
   (halo NaN al reubicar), `porcentaje` y la ficha de la señal, y al radio del plano (`vista-plana.tsx`); prueba nueva con NaN e infinitos. Se encontró en rojo con la prueba de datos raros.

## Pendiente (fuera de este frente o de diseño)

- `RouterCenter.pushToOpenwisp` solo asigna una lista de plantillas vacía; enviar de verdad la NetJSON necesita una decisión de diseño.
- `RoutersMallaPanel`: `PERFILES_WIFI` solo tiene UE, EE. UU. y Japón; otros países usan el perfil de la UE como referencia. La revisión añadió el aviso visible; los perfiles reales de MX, BR, AR, etc. siguen pendientes (necesitan fuente del regulador de cada país).
- La etiqueta «País / LAN CIDR» de `RouterCenter` es un único campo para el CIDR y confunde.
- `TABLA_HARDWARE` de `router-center.tsx` está vacía: la compatibilidad OpenWrt siempre responde «desconocido» (conocido).
- Las opciones de radio, modulación, ancho de banda y espectrograma por antena en Router son de otro frente.
