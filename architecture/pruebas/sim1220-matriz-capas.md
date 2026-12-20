# SIM1220-CAPAS · Matriz de capacidades de la malla por capa (simulación)

**Fecha:** 2026-12-20 · **Rama:** `pruebas/malla-1220` · **Banco:** `src/lib/malla/__tests__/banco-simulacion-matriz-capas.test.ts`
**Cómo correrlo:** `NODE_ENV=test npx vitest run src/lib/malla/__tests__/banco-simulacion-matriz-capas.test.ts`. Tarda unos 19 s.
Con `SIM_TABLA=1` imprime la tabla de abajo.

> **Honestidad.** Todo lo de este informe es **SIMULADO**. Las piezas que deciden y transportan son las de producción:
> planificador de vías, `elegirEnlaces`, cristal (política, viabilidad, rutas, teselas), elector de caminos, router
> sináptico, canal multivías, canal sellado, motor de relevo con WebCrypto, motor de archivos, transporte universal y las
> fusiones de la sincronía. El cable es de mentira (`banco-simulacion-arnes.ts`, `ayudas-relevo.ts`). Los RTT,
> anchos de banda y tamaños son **entradas** de la prueba, no medidas: ningún número de aquí vale como medido en un aparato.

## Resultado

| | Nº |
|---|---|
| Pruebas que pasan | **28** |
| `it.fails` (fallo real demostrado; en verde porque falla como se espera) | **5** |
| `it.todo` (no modelado) | **4** |
| Combinaciones de la matriz | **441** = 7 señales × 3 capas × 3 topologías × 7 medios |

Cada `it.fails` se comprobó aparte, quitándole el `.fails`, y falla por el motivo que dice su nombre (ver «Fallos reales»).

## Ejes

- **Señales:** archivo (300 KB) · mensaje (180 B) · voz en directo · vídeo en directo · pantalla compartida · control
  remoto (120 B, prioridad 0) · sincronía de cuenta (2 KB). En el cristal, voz, vídeo y pantalla se tratan como «llamada».
- **Capas:** pública · privada · interna.
- **Topologías:**
  - **directa:** planificador con una sola vía, más la política y la viabilidad del cristal.
  - **multisalto A→B→C:** `mejoresRutas` del cristal con el medio de la celda en el primer salto y Wi‑Fi LAN en el
    segundo (BLE en el segundo cuando la celda ya es Wi‑Fi LAN).
  - **multitrayecto:** planificador con dos vías a la vez, la de la celda más Wi‑Fi Directo (BLE si la celda ya es Wi‑Fi
    Directo). Después cae la primera vía elegida y se vuelve a planificar.
- **Medios:** BLE · Wi‑Fi LAN (TCP de la app por el router) · WebRTC (por la LAN) · Wi‑Fi Directo (AWDL) · LoRa/Meshtastic ·
  Reticulum · servidor/relé.

## Tabla resumen (capa privada; la capa no cambia la vía)

Cada celda es el escalón del planificador: `completo`, `video`, `audio`, `miniatura` o `parametrico`/`aviso`.
`cristal` quiere decir que la decisión la toma solo el cristal (ruta apta). «—» quiere decir que no sale, y la celda
dice por qué.

| Topología | Medio | archivo | mensaje | voz | vídeo | pantalla | control | sincronía |
|---|---|---|---|---|---|---|---|---|
| directa | BLE | miniatura | completo | audio | audio | audio | completo | completo |
| directa | Wi‑Fi LAN | completo | completo | audio | audio | audio | completo | completo |
| directa | WebRTC | completo | completo | audio | video | video | completo | completo |
| directa | Wi‑Fi Directo | completo | completo | audio | audio | audio | completo | completo |
| directa | LoRa/Meshtastic | — | completo | — ¹ | — ¹ | — ¹ | completo | — ² |
| directa | Reticulum | cristal ³ | cristal | cristal | cristal | cristal | cristal | cristal |
| directa | servidor/relé | — | completo | — | — | — | completo | completo |
| multisalto | BLE, Wi‑Fi LAN, WebRTC, Wi‑Fi Directo, Reticulum, servidor | cristal | cristal | cristal | cristal | cristal | cristal | cristal |
| multisalto | LoRa/Meshtastic | — | cristal | — | — | — | cristal | — |
| multitrayecto | todos menos Reticulum | completo | completo | audio | audio (WebRTC: video) | audio (WebRTC: video) | completo | completo |
| multitrayecto | Reticulum | cristal ³ | cristal | cristal | cristal | cristal | cristal | cristal |

¹ El planificador da `parametrico` (solo parámetros), pero el cristal veta «llamada» por LoRa. No sale audio y lo dice.
² El planificador da `aviso`, pero el cristal veta 2 KB por LoRa (el tope es 1600 B).
³ El planificador no tiene Reticulum: no está modelado.

**Por capa:** pública 133/147 salen · privada 133/147 · interna 133/147. La capa decide el **cifrado y a quién se le
permite**, nunca la vía. Lo comprueba la prueba «la capa NO cambia la vía elegida».

**Tras caer la mejor vía (multitrayecto):** las 49 celdas con plan terminan en otra vía o en una propuesta con motivo.
Por ejemplo, un archivo con AWDL+LoRa se queda sin vía y propone «abrir Wi‑Fi P2P o conectar a la misma red». Voz o
vídeo con AWDL+relé dicen «hace falta Wi‑Fi P2P». No hay ninguna espera sin motivo.

### Invariantes comprobados en las 441 celdas (pasan)

1. **E2E obligatorio para privado e interno** por todos los medios, LoRa incluido. Sin E2E disponible, la viabilidad
   veta la celda y el multisalto no da ruta.
2. **Lo interno nunca va a otra cuenta.** Directo a un aparato ajeno se veta con el motivo `interno`. En el multisalto
   no se pasa por un relevo de otra cuenta. En el motor de relevo, un tramo B–C de otra cuenta no se releva.
3. **Lo público va firmado** (y sin cifrar). Todo lo demás también va firmado.
4. **Nada espera sin motivo.** Cada vía aparece usada o rechazada con su motivo. Sin pasos hay propuesta.
5. **«Directo primero»** se cumple en el planificador y en el elector del control: el P2P directo va antes que el relé o
   la cuenta por internet, y AWDL va antes que la LAN para lo pesado. **No se cumple** en `elegirEnlaces` (fallo B).

## FALLOS REALES

| | Dónde | Qué pasa | Prueba que lo demuestra |
|---|---|---|---|
| **A · SIM1217C** | `src/lib/malla/conectores/planificador-vias.ts:256` + `src/lib/malla/transporte-universal.ts:917` (y `cristal/adaptador-elegidores.ts:14`, que nunca veta) | Una vía `cifrado: "sin-cifrar"` (app anterior) solo se rechaza con «Exigir cifrado». La clase del dato no cuenta. El reparto «Automático» de archivos llama al planificador con privacidad «privado» y sin ajustes, así que un archivo privado o interno, un mensaje o una orden pueden salir por la vía sin cifrar, y si es la más rápida va primero. | `2 · … FALLO REAL · por defecto (sin «Exigir cifrado»)…` y `… FALLO REAL · lo mismo para mensajes y órdenes privadas…` |
| **B · directo primero** | `src/lib/malla/eleccion-enlace.ts:119-136` (`rangoEnlace`) y `:180-183` (`ordenEnRango`). Lo usa `transporte-universal.ts:236` (mensajes), `:816` (archivos) y `:1199` | El TCP de la app por el router (`nativo:<ip>`, lana `lan-tcp`) y el WebRTC por la LAN van **siempre** antes que el BLE directo, sin medir si el router gana claramente. Con BLE a 30 ms y LAN a 25 ms, mensajes y órdenes salen por el router. Contradice `architecture/autoenrutamiento-directo-primero.md`, que el elector de caminos sí cumple con las mismas métricas. | `1b · … FALLO REAL · mensajes y órdenes por elegirEnlaces…` (contraste en verde: `el elector del control remoto cumple…`) |
| **C · router sináptico** | `src/ai/astraura/mesh/synaptic-router.ts:171-230` (`planTransmission`; `e2e` en `:52` nunca se lee) | Un dato privado con `e2e: false` se planifica igual, directo por radio o por relé, con el motivo «cifrado, sin nube». Solo está probado en la capa de plan: no se comprobó si la entrega cifra más arriba. | `2 · … FALLO REAL · router sináptico…` |
| **D · sincronía de vínculos** | `src/lib/malla/sincronizacion-neuronas.ts:544-551` (`fusionarVinculos`) | Con el mismo `ultimoEncuentro` y contenido distinto (por ejemplo, otro nombre), gana siempre lo local y no hay desempate determinista. Tres neuronas no convergen tras la partición. Es poco probable (empate al milisegundo), pero la fusión no es conmutativa. | `5 · … FALLO REAL · vínculos con EMPATE…` |

## Lo que sí aguanta (pasan)

- **Relevo honesto A→B→C** (BLE → app nativa por LAN):
  - llega una vez y el acuse va sellado de punta a punta;
  - el relevo no ve el texto y su registro dice `entra=ble sale=nativo`;
  - un relevo que se traga el mensaje y falsifica el acuse no consigue confirmación.
- **Acuse de trama de archivo «fa»** (LÍMITE): no va sellado y el relevo puede falsificarlo. Aun así el archivo **no** se
  da por entregado, porque la verificación SHA-256 de punta a punta no llega.
- **Multitrayecto con corte a mitad:**
  - un archivo privado de 300 KB, sellado sobre Wi‑Fi Directo + LAN, sigue íntegro cuando la directa se corta y no
    vuelve;
  - una orden de control por `crearEnviador` se entrega por una vía que luego cae, se repite por la otra con el mismo id
    y se ejecuta **una vez**;
  - una orden por el relevo con LAN + BLE: la LAN entrega y cae, el primer acuse se pierde, A la repite por BLE y B la
    entrega una vez;
  - el elector cambia al instante si cae el carril de las órdenes.
- **Mitigación de A:** con el canal sellado encima y un par que cifra, por la vía sin cifrar solo pasa texto cifrado.
  **LÍMITE:** con un par antiguo que no sella, el archivo privado va en claro, aunque marcado «sin cifrado de archivo».
- **Sincronía de 3 neuronas con partición y vuelta:** `fusionarAvisos` y `fusionarTesela` convergen igual en las 6
  órdenes de mezcla y en 5 gossips con semilla (`fusionarTesela`, también con empate de reloj).

## No modelado (`it.todo` y límites)

- Reticulum no existe como vía del planificador: solo lo evalúa el cristal.
- El cristal no tiene un medio «Wi‑Fi Directo»: se aproxima con `wifi-mesh`.
- El relevo solo lleva mensajes y tramas de archivo: voz, vídeo y pantalla en vivo por multisalto no se pueden probar.
- `crearEnviador` (mensajes del transporte universal) no recibe la capa de privacidad.
- Relevo: `MAX_SALTOS = 2`. A→B→C→D no llega, y lo dice sin inventar una entrega.
- Interferencias de radio reales, consumo, MTU de BLE en aparatos, el coste real de la histéresis y el cifrado de
  WebRTC (DTLS) no se modelan. El enlace WebRTC de la matriz no declara `cifrado`.

## Qué medir en aparatos

Todo lo de arriba debe confirmarse con la línea `prueba-fin` del aparato. Ver `starseed_memory_root/pruebas/catalogo-malla-1130.json`.

| Aparato | Medir |
|---|---|
| **Maggabox** (Linux) | **Fallo B en vivo:** con BLE y LAN a la vez, ¿por qué carril salen mensajes y órdenes (`CTL1201V`)? Medir el RTT real de los dos. Corte de la LAN a mitad de un archivo sellado: tiempo hasta reanudar por BLE o Wi‑Fi Direct y SHA en destino. Wi‑Fi Direct real frente a la aproximación `wifi-mesh` del cristal. |
| **Maggaphone** | Relevo A→B→C con BLE en un salto y la app nativa en el otro: latencia por salto y acuse sellado; que el registro del relevo diga `entra=ble sale=nativo`. Orden de control con la vía cortada justo después de entregar: ¿se ejecuta una sola vez? Fallo A: emparejar con una app anterior sin cifrar y ver si un archivo privado sale por ella. |
| **Tableta Android** | Wi‑Fi Aware y Wi‑Fi Direct frente a la LAN del router, para vídeo y pantalla (el escalón real frente al planificado `audio`/`video`). Sincronía de cuenta en 3 neuronas con la tableta aislada y vuelta: convergencia de avisos, teselas y vínculos (el empate de D no se provoca a mano; anotar si aparece). |
| **LoRa (Meshtastic)** | Mensaje y control dentro de 200 B, confirmación honesta (sin acuse falso) y el veto de 2 KB de sincronía. |
