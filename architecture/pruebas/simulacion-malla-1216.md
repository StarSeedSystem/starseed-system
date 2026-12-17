# Banco de simulación de transmisiones de la malla (SIM1216)

Rama `sim1216`. Seis archivos de prueba en `src/lib/malla/__tests__/banco-simulacion-*.test.ts` y un arnés común (`banco-simulacion-arnes.ts`).
Corre sin red, sin GitHub, sin Supabase ni Telegram y sin carpetas del usuario, en unos 48 s de reloj (los archivos corren en paralelo):
`NODE_ENV=test npx vitest run src/lib/malla/__tests__/banco-simulacion`.

**Qué es real y qué es simulado.** Se usan las funciones REALES del sistema: motor de archivos (`crearMotorArchivos`), canal multitrayecto, canal sellado
(AES-256-GCM por trozo, sobre ECDH P-256, firma), motor de relevo con claves y firmas de WebCrypto, planificador de vías, política y viabilidad del cristal,
k mejores rutas, trinquete AES-GCM, códec de tramas de radio con CRC, router sináptico, entrega con failover, guarda de repetición, antenas/presets, HDLC y
paquetes de Reticulum, búfer de jitter de la voz y reensamblador de vídeo. Lo único de mentira es el cable (pérdida, latencia, jitter, desorden, duplicados,
MTU, corte, salto malicioso). **Todos los números de pérdida, latencia y ancho de banda son de la simulación; ninguno es una medida de un aparato real.**
La voz y el vídeo se prueban con un cable discreto («llegadasPorCable»): dicen cómo se comporta el código ante esos fallos, no cuánto aguanta un enlace real.

Resultado: 172 pruebas pasan, 0 fallan, 6 quedan como «no modelado» (`it.todo`).

## Tabla de casos

Estado: **pasa** = el sistema hace lo esperado; **falla** = defecto real (se corrigió o va a «pendiente»); **límite** = comportamiento honesto y documentado que no es un defecto; **no modelado** = el código no lo representa.

### Formatos (cada uno por un cable sano y por los fallos)

| Formato | Medio / capa | Esperado | Real | Estado |
|---|---|---|---|---|
| Mensaje de texto | relevo A→B→C, capa privada | llega una vez, con acuse sellado, el relevo no ve el texto | igual | pasa |
| Imagen (45 KB), nota de audio (12 KB), documento (120 KB), archivo grande (700 KB) en trozos, 1 byte | cable directo | completo, íntegro (SHA-256), en trozos de 4 KiB | igual | pasa |
| Voz en directo | búfer de jitter, ADPCM, paquetes `voz.p`/b1 | orden, deduplicado, ocultación de pérdida, retardo 60–200 ms | igual; con 50 % de pérdida solo se oculta, no se inventa audio | pasa |
| Vídeo en directo y pantalla compartida | fragmentos (MTU 200–4000, máx. 64) | cuadros completos o descartados; clave tras cada hueco | igual; los fragmentos incompletos caducan a 1500 ms | pasa |
| Órdenes de control remoto, datos/sincronización de cuenta, avisos y balizas | planificador de vías y cristal | vía directa primero; avisos por difusión a vecinos; nada por medio sin cifrar si es privado | igual (tabla formato × medio, 330 combinaciones sin violaciones) | pasa |

### Medios y antenas

| Medio | Qué se prueba | Estado |
|---|---|---|
| Wi‑Fi LAN (WebRTC / TCP) | elegido primero para lo grande; multitrayecto con BLE | pasa |
| Bluetooth (GATT / L2CAP) | trozo de 6 KiB por trama; el planificador no distingue GATT de L2CAP | pasa (solo como tipo `ble`); la diferencia GATT/L2CAP: **no modelado** |
| Wi‑Fi Directo / Aware / AWDL | reconocidos por tipo `wifi-direct` o por el patrón del identificador nativo | pasa en lo que el código modela; el comportamiento de radio real: **no modelado** |
| LoRa / Meshtastic | tramas de ≤ 200 B con CRC-16, reensamblado, NACK por trozo, tope 24 trozos, preset recomendado, veto por tamaño y por llamada | pasa |
| Reticulum | HDLC con corte del cable en cualquier punto, KISS, cabecera de paquete, MTU 500, IFAC rechazado | pasa; pila de enlaces cifrados y anuncios: **no modelado** |
| Servidor (cuenta) | `server-public` para lo público, `server-relay` cifrado para lo privado lejano | pasa |
| TURN | solo existe como etiqueta de ruta | **no modelado** |
| Cristal: lora, ble, wifi-lan, webrtc, wifi-mesh, reticulum, serie, servidor, nfc | política y viabilidad por cada medio × clase × tipo | pasa |

### Capas (público, privado, interno)

| Caso | Esperado | Real | Estado |
|---|---|---|---|
| Política por medio × clase | privado e interno: E2E y firma por todos los medios; público: firma sin cifrar | igual | pasa |
| Privado/interno sin E2E | no viaja por ningún medio, ni por servidor | igual | pasa |
| Interno con una punta de otra cuenta | veto con motivo | igual | pasa |
| Relevo que lee lo privado | no puede (texto sellado) | el relevo B solo ve texto cifrado, también en archivos | pasa |
| Trama reetiquetada (privado → público, otro id, otra época) | no se abre | AAD autenticado: no se abre | pasa |
| Otro destinatario intenta abrir el sobre | no se abre | no se abre | pasa |
| El planificador de vías y la clase de privacidad | privado nunca por medio sin cifrar | el planificador NO lo hace él (privado == público); lo exige el cristal (`viabilidad`/`politicaDeTransporte`) | límite (ver pendiente 6) |

### Topologías

| Topología | Esperado | Real | Estado |
|---|---|---|---|
| Directa | un salto | igual | pasa |
| Varios saltos A→B→C por medios distintos | ruta con el medio de cada salto | igual | pasa |
| Varios caminos a la vez (Wi‑Fi + LoRa; Wi‑Fi + BLE) | k rutas distintas, la mejor primero; si cae el rápido sigue el otro | igual | pasa |
| Nodo que entra / sale | mensaje en espera sale solo al entrar; mientras no está se dice que no | igual | pasa |
| Retícula: fusión de teselas y caducidad | gana el reloj más nuevo; converge igual en cualquier orden; lo viejo caduca | igual | pasa |

### Fallos inyectados

| Fallo | Archivos | Mensajes por relevo | Real |
|---|---|---|---|
| Pérdida 5 % y 20 % | completo e íntegro, el receptor pide los huecos | trama perdida → se reintenta y se entrega una vez | pasa |
| Pérdida 50 % | — | — | **límite**: tras 2 reanudaciones automáticas falla con «llegaron 44 de 49 trozos»; nunca entrega un archivo incompleto |
| Latencia / jitter / desorden 30 % | íntegro | llega una vez | pasa |
| Duplicados 40–100 % | ningún trozo se cuenta dos veces | entrega una sola vez | pasa |
| MTU pequeña | 8 KiB: pasa; 3 KiB menor que el trozo: error con motivo claro | trozo del relevo cabe en BLE | pasa |
| Medio cortado a mitad (Wi‑Fi 400 ms, equivalente reducido de «20 s») | el BLE sigue y termina íntegro | — | pasa |
| Salto malicioso que altera datos | trozo alterado: error con motivo «integridad» en ambos lados, sin archivo; sellado: detectado | el destino rechaza (firma/sobre), no entrega, no confirma | pasa |
| Salto que se traga todo | — | A lo dice, sin confirmación inventada | pasa |
| Ningún medio | **falla corregida**: antes la oferta quedaba esperando para siempre sin motivo | A dice «no hay ruta» sin éxito falso | pasa tras el arreglo |
| Alteración de bytes dentro del fragmento de vídeo | — | no se detecta a esa altura | **límite** (ver pendiente 5) |
| Alteración dentro de una trama HDLC de Reticulum | — | no se detecta a esa altura | **límite**: la integridad va en la capa de arriba |
| CRC malo en una trama de radio | — | se descarta; la ventana se borra, sin NACK | **límite** (ver pendiente 4) |
| Sin medio en la entrega (router sináptico) | recibo «en cola» | no finge entrega | pasa |

## Defectos reales corregidos (cada uno con prueba roja → verde)

1. **Oferta de archivo sin medio** (`src/lib/network/archivos-malla.ts`): en canales sin acuse, `enviar()` devolvía `false` y el remitente se quedaba para siempre en
   «esperando aceptación» sin motivo. Ahora reintenta con la política de reintento y, agotada, acaba en error `canal-no-recupera` con el motivo
   «el canal no aceptó la oferta (no hay medio disponible)».
2. **Veto de 12 s al único relevo** (`src/lib/malla/relevo/motor.ts`): una sola trama sin acuse (una pérdida del cable) vetaba al único relevo y el mensaje se quedaba sin ruta
   12 s aunque el relevo siguiera ahí. Ahora ese veto «blando» solo vale mientras haya otra ruta; si es la única, se reintenta por ella. Los vetos duros (el
   relevo dijo que no, el carril rechazó la trama) siguen como antes.
3. **Reanudación automática que se queda esperando** (`archivos-malla.ts`): si la oferta con la que el remitente reanuda tras «faltan trozos» se pierde, se quedaba en
   «reintentando» para siempre. Ahora la vigila: repite la oferta (cuenta como una de las dos reanudaciones) y, agotadas, termina en error con motivo.

## Qué falta por modelar o resolver (pendiente)

1. TURN: latencia y cifrado de medios del camino relevado (hoy solo una etiqueta).
2. Wi‑Fi Aware / AWDL: el comportamiento de radio (descubrimiento, cambio de canal) vive en la app nativa.
3. Reticulum: anuncios, enlaces cifrados y rutas de la red real; Meshtastic: duty cycle y tiempo en el aire reales de un nodo.
4. Trozo de radio con CRC malo: se descarta y la ventana se borra, así que no se pide reenvío de lo corrupto (solo de lo que falta). Mejora posible: conservar la ventana y pedir ese trozo.
5. Fragmentos de vídeo en directo sin hash propio: la integridad depende del cifrado del enlace.
6. El planificador de vías (`planificarVias`) no aplica la clase de privacidad; solo la rechaza `exigirCifrado`. Hoy la privacidad la impone el cristal. Conviene que la elección real pase por `politicaDeTransporte`.
7. Un trozo corrupto hace fallar toda la transferencia: se detecta, pero no se vuelve a pedir ese trozo.
8. Con pérdida del 50 % en todos los mensajes (control incluido) A termina en error «no confirmó la verificación a tiempo» mientras B puede seguir en «transfiriendo»: honesto en A, pero los estados finales no coinciden.
9. Pérdida 50 % de trozos: el tope de dos reanudaciones automáticas se agota; con un tope mayor o reintento manual terminaría. Decisión de producto.
10. La voz y el vídeo se prueban con un cable discreto simulado: falta medirlos sobre enlaces reales (la ronda de aparatos del catálogo `catalogo-malla-1130`).
11. Distinguir BLE GATT de L2CAP como tipos propios del planificador.
