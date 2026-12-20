# radios: configuración de radios por antena (RAD1216)

Módulo **puro** (sin React, sin red, sin `node:*`): decide y exporta la configuración de radio de cada antena de una
neurona o router. La interfaz la monta otro agente encima; aquí solo hay lógica y tipos. Todo se importa de
`@/lib/network/radios` (el `index.ts` reexporta todo).

## Reglas de honestidad (valen para quien pinte esto)

1. **Nada se inventa.** Sin lecturas del espectro, el detector usa valores conservadores y lo dice
   (`estado: "conservadora"`, `basadoEn: "defecto-conservador"`, aviso «Sin lecturas útiles…»). Que no haya
   lecturas **no** significa que el canal esté limpio: la interfaz no debe pintarlo como «libre».
2. **Una lectura vale solo con fuente y hora**, de hace menos de 5 minutos (`EDAD_MAX_LECTURA_MS`). Las
   simuladas se descartan salvo `permitirSimuladas`, y entonces el resultado lleva `simulada: true` y el aviso «SIMULACIÓN».
3. **Tasa nominal no es rendimiento.** `kbpsNominal` es la de capa física; `kbpsUtiles` descuenta el ciclo de
   trabajo legal de LoRa. Cada veredicto de uso dice si juzgó con tasa `medido` o `nominal`.
4. **Una radio usa UNA configuración** (canal, ancho, modulación). Lo que cambia por uso es la aptitud
   (`optima | apta | limitada | no-apta`) y el reparto (`repartoPorUso`).
5. **Cada número técnico lleva su fuente en un comentario** (estándar, hoja de datos o firmware). Los requisitos de
   `usos.ts` se marcan `estandar` o `criterio` (decisión de diseño de StarSeed, no una norma).
6. **Clases que no se controlan**: celular, UWB y NFC (solo lectura) y satélite (sin datos fiables: perfil vacío).
7. **Radioaficionado** (HF, VHF, UHF): exige indicativo y **no admite cifrado**, así que queda fuera de la capa privada.
8. Las frases de red y las claves **nunca** se escriben en los exportadores: Reticulum deja `<PON_AQUI_LA_FRASE_DE_RED>`
   salvo `incluirFrase: true`; Meshtastic solo lleva el largo de la PSK.

## Piezas

| Archivo | Qué hay |
|---|---|
| `tipos.ts` | `ClaseAntena` (13), `UsoDato` (voz, vídeo, archivos, control remoto, sincronía, mensajes, balizas), `CapaMalla`, `LecturaEspectro`, `MedidaEnlace`, `CanalRadio`, etiquetas en español. |
| `modulaciones.ts` | Wi-Fi: `tasaWifiMbps(est, mcs, ancho, flujos, guardaCorta)` desde la fórmula del estándar (HT/VHT/HE/EHT), `canalesDelBloque`, anchos por banda. LoRa: `bitrateLoraBps`, `sensibilidadLoraDbm`, `tiempoEnAireLoraMs`. BLE (`PHY_BLE`), HF/VHF/UHF, celular, UWB, NFC. |
| `perfiles-antena.ts` | `perfilAntena(clase, region)`, `canalesValidos(clase, region, anchoKhz?)`, `canalesLora`, `claseDeAntenaExistente(tipo, banda)` (puente con `TelecomAntenna` y el espectrómetro). Reutiliza `PERFILES_WIFI`, `REGION_BANDS` y `BANDAS_RADIOAFICIONADO`. |
| `usos.ts` | `REQUISITOS_USO`, `aptitudParaUso(uso, kbps, origen, latenciaMs?)`, `usosPorPrioridad`. |
| `meshtastic.ts` | Los 9 presets oficiales, roles, saltos (0–7), canales (máx. 8), PSK (0/1/16/32 bytes), `ranuraMeshtastic` (djb2, igual que el firmware: US LongFast = ranura 19 = 906,875 MHz), `exportarMeshtastic(...)` → ajustes y comandos `meshtastic --set`. |
| `reticulum.ts` | 12 tipos de interfaz, modos, IFAC, anuncios, `RNodeInterface`; `validarInterfazReticulum`, `exportarReticulum(...)` → texto del archivo de configuración. |
| `detector.ts` | `detectarYElegir({ antenas, lecturas, ahora })` → canal, modulación, ancho y potencia por antena, cada uno con `motivos[]` legibles, y `repartoPorUso`. |
| `cascada.ts` | Espectrograma: `crearCascada`, `añadirFila`, `aMatriz`, `detalleCasilla`, `lecturasDeSenales` (adaptador desde `SenalEspectro`), `lecturasSimuladas` (solo para demostración, etiquetadas). |
| `lecturas-fuentes.ts` | Escaneo de Wi-Fi del sistema (`/api/mando/radio-local`) y señales publicadas → `LecturaEspectro`; `juntarLecturas`. |
| `escaneo-nativo.ts` | **RAD1217B.** Escaneo PROPIO de la app nativa: `leerEscaneoNativo` (orden `radio_escaneo`), `lecturasDeEscaneoNativo` (Wi-Fi por canal/banda o frecuencia con su ancho; BLE en su canal o en los de anuncio 37/38/39 = 2402/2426/2480 MHz, 2 MHz), `lecturasDeVecinosBle` (lo que ya da `ble_estado`), `juntarLecturasConNativo` (nativa real > lo de hoy > nada; sin repetir el Wi-Fi del sistema) y `rotuloOrigenDatos` («escaneo nativo Wi-Fi · Mac», «sin escaneo nativo en este medio: abre la app de StarSeed OS»). |
| `fraccionado.ts` | `paresDeElecciones`, `planificarFraccionado`, `reensamblar`, `trozosQueLlegan` (simula pérdidas), `firmadorEcdsa`. |
| `modelo-starseed.ts` | Modelo unificado sin límite de antenas ni canales: `configPorDefecto`, `validarConfig`, `resolverConfig`, `exportarTodo` (Meshtastic + Reticulum + NetJSON/UCI de Wi-Fi). |

## Uso típico

```ts
import {
  configPorDefecto, validarConfig, resolverConfig, exportarTodo,
  lecturasDeSenales, crearCascada, añadirFila, aMatriz,
} from "@/lib/network/radios";

// 1. Configuración de la neurona: automática por defecto.
const cfg = { ...configPorDefecto("neurona-1", "EU_868", "EU"), antenas: [
  { id: "lr1", clase: "lora-subghz", etiqueta: "LoRa A", pila: "meshtastic", capas: ["publica", "privada"] },
  { id: "w5",  clase: "wifi-5g",     etiqueta: "Wi-Fi 5", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht"] } },
] };
const v = validarConfig(cfg);               // { ok, errores[], avisos[] }

// 2. Lecturas reales (espectrómetro, RNode, escaneo del sistema).
const lecturas = lecturasDeSenales(senalesDelEspectrometro);

// 3. Decidir: se vuelve a llamar cada vez que cambian las lecturas (eso es el modo automático).
const r = resolverConfig(cfg, lecturas, Date.now());
r.elecciones[0].motivos;                     // por qué ese canal, ese preset, esa potencia
r.repartoPorUso.voz;                         // antenas ordenadas para voz

// 4. Exportar.
const x = exportarTodo(cfg, r);              // x.meshtastic, x.reticulum.texto, x.wifi[].netjson / troncal

// 5. Espectrograma real (nunca mezcla con simulación).
let cascada = crearCascada({ modo: "real", desdeKhz: 2400000, hastaKhz: 2500000, resolucionKhz: 1000 })!;
cascada = añadirFila(cascada, lecturas, Date.now());
const matriz = aMatriz(cascada);             // valores null = nadie midió ahí
```

Modo simulación (para probar la interfaz): `crearCascada({ modo: "simulacion", ... })` y `lecturasSimuladas(...)`. La
cascada trae `etiqueta` («SIMULACIÓN: datos de ejemplo, no son mediciones») y la interfaz debe mostrarla siempre.

## Fraccionado multiantena

```ts
const pares = paresDeElecciones(r.elecciones, { lr1: 1.2, w5: 18000 });   // capacidad MEDIDA por antena (kbps)
const plan = await planificarFraccionado(bytes, pares,
  { idFlujo, capa: "privada", tamTrozo: 1024, fecK: 2 },
  { clave });                                // privada: clave de contenido; pública: { firmador }
// ...cada plan.trozos[i].bytes viaja por su plan.trozos[i].parId...
const salida = await reensamblar(plan.manifiesto!, recibidos /* Map<indice, bytes> */, { clave });
```

- **Pública**: contenido en claro, manifiesto con SHA-256 firmado (`firmadorEcdsa` con ECDSA P-256).
- **Privada**: cada trozo sellado con AES-256-GCM (`sellarTrozo` de `@/lib/malla/cifrado-archivo`, con id, índice y
  total en los datos autenticados); quien reenvía solo ve texto cifrado. La clave la reparte quien llama con
  `sellarOferta` (sobres por destinatario). Los pares de radioaficionado quedan fuera.
- **Reparto**: cada trozo va al par con menos bytes por kbps. Se estima el tiempo por par (`segundosPorPar`), que no es una promesa.
- **FEC (opcional)**: un trozo de paridad XOR por cada `fecK` trozos; los miembros de un grupo van **siempre a pares
  distintos**, así que perder un canal entero pierde como mucho un trozo por grupo y se recupera. Cuesta bytes extra y,
  si `fecK` es casi el número de pares, aplana el reparto (el plan lo avisa en `avisos`): con más pares, o `fecK` menor,
  se acerca a la fracción ideal (`repartoIdeal` frente a `repartoReal`).
- Pérdida de más trozos de los que cubre la paridad: `ok: false` con `motivo`. Un trozo manipulado, una firma ajena o un SHA distinto: `ok: false`.
- BLE no fija canal (salta de frecuencia): su par es `ble/salto-adaptativo`.

## Escaneo nativo (RAD1217B)

- Lado nativo: `native/src-tauri/src/radio_escaneo{,_logica,_macos}.rs` (orden `radio_escaneo`; macOS: CoreWLAN para
  Wi-Fi y todos los anuncios que oye CoreBluetooth para BLE; nunca MAC, BSSID ni nombres) y
  `native/src-tauri/android/EscaneoRadioStarSeed.kt` (escrito, sin cablear). **Necesita una compilación de prueba de las
  apps que solo aprueba Maggasukha.** Hasta entonces la web usa `ble_estado` (vecinos StarSeed con RSSI) y lo dice.
- La web lee `radio_escaneo` cada 20 s solo dentro de la app (`use-lecturas-espectro.ts`), sin bloquear; si la app no
  trae la orden, la fuente «Escaneo nativo de Wi-Fi» lo explica.

## Qué no hace (a propósito)

- No habla con el hardware: genera la configuración y los textos; aplicarla es cosa del adaptador de cada pila.
- No mide: recibe lecturas y medidas de enlace. Si el llamador no tiene medidas, el resultado lo dice.
- Satélite sin canales ni modulaciones (no hay fuente fiable); celular, UWB y NFC solo se leen.
- Un radio LoRa va con **una** pila a la vez (`pila: "starseed" | "meshtastic" | "reticulum"`).

## Pruebas

`NODE_ENV=test npx vitest run src/lib/network/radios` (136 pruebas: fórmulas contra valores publicados, regiones,
detector con y sin lecturas, cascada real y simulada, exportadores, fraccionado con pérdida de canal y manipulación,
y un recorrido de punta a punta). Ninguna toca red, GitHub, Supabase ni carpetas del usuario.
