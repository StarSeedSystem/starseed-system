# Investigación · Mallas abiertas frente a la malla pública de StarSeed (INV1201M)

> Encargo de Maggasukha (30-11-2026): investigar Meshtastic, MeshCore y Reticulum para que la capa
> pública de StarSeed hable con ellas por capas predeterminadas y para que la red gane capacidad con
> cada aparato y cada antena. **Este documento no implementa nada ni añade dependencias**: es la
> investigación que la dirección usa para decidir los encargos del §5.
>
> Fuentes consultadas el **2026-12-01** (documentación oficial, especificaciones y repositorios; cada
> afirmación lleva su enlace en §6). Lo que no se pudo confirmar en fuente primaria va marcado como
> «sin confirmar» y no se usa para decidir.

## 0. Resumen en seis frases

1. Los tres sistemas son mallas de radio con **identidad criptográfica propia** y **enrutado por
   saltos**, pero resuelven el enrutado de formas opuestas: Meshtastic **inunda gestionada** (cada
   nodo reemite), MeshCore **inunda una vez y luego aprende la ruta** (solo repiten los repetidores)
   y Reticulum **anuncia destinos y enruta salto a salto** (solo enrutan los nodos de transporte).
2. Ninguno de los tres transporta el "internet público" de StarSeed tal cual: son **medios de
   transporte de paquetes pequeños**; la puerta a internet la pone un nodo con otra interfaz (MQTT en
   Meshtastic, un gateway propio en MeshCore, cualquier interfaz TCP/UDP en Reticulum).
3. La compatibilidad realista es una **capa puente** que traduzca el sobre StarSeed a cada formato,
   con límites duros de tamaño (≈200 B LoRa) y pérdidas que hay que decir en voz alta.
4. Reticulum es el que mejor encaja como **columna de enrutado multi-salto** (MTU 500, anuncios,
   transporte, LXMF con nodos de propagación); Meshtastic y MeshCore encajan como **radio de último
   recurso y de bajo consumo**.
5. La decisión del 08-11 (conector propio sobre el protocolo público de Reticulum, sin copiar su
   implementación) **sigue siendo válida y además evita el riesgo de licencia** de su código.
6. Lo que más capacidad añade no es una radio nueva: es **repartir por varias antenas a la vez,
   relevar por neuronas intermedias, cachear por enjambre y medir/anunciar lo que cada aparato
   aporta** — justo lo que el código de StarSeed ya insinúa pero aún no cierra.

## 1. Los tres sistemas, uno por uno

### 1.1 Meshtastic

- **Descubrimiento de vecinos.** Pasivo: cada nodo emite `NodeInfo` y telemetría cada cierto tiempo y
  el firmware mantiene su **NodeDB**. Escuchar ya construye el mapa; no hace falta sondear. La
  posición, la batería y el rol llegan en esos mismos paquetes
  ([Overview](https://meshtastic.org/docs/overview/)).
- **Enrutado.** **Inundación gestionada** (*managed flooding*): todo nodo que oye un paquete con
  `HopLimit > 0` lo reemite, pero antes escucha un instante para no repetir si otro ya lo hizo. El
  límite de saltos va de 1 a 7 (por defecto **3**). Los roles `ROUTER` y `ROUTER_LATE` reemiten
  siempre; `CLIENT_BASE` lo hace para sus nodos favoritos. Desde 2.6, los mensajes directos
  **aprenden el siguiente salto**: si el acuse vuelve por el mismo repetidor, las siguientes
  retransmisiones van solo por él y se cae a inundación si ese salto deja de oírse
  ([Mesh Broadcast Algorithm](https://meshtastic.org/docs/overview/mesh-algo/)).
- **Identidad y cifrado.** Cabecera de **16 B siempre en claro** (destino, origen, id de paquete,
  flags, hash de canal, siguiente salto, nodo repetidor). Canales con **AES-CTR** y PSK compartida
  (16 B → AES-128; 32 B → AES-256); desde 2.8.1 se puede activar **AES-CCM** (AEAD, etiqueta de 12 B).
  Los mensajes directos usan **X25519 + AES-256-CCM** con la clave pública del otro; los *broadcast*
  pueden ir firmados desde 2.8. La cabecera nunca se cifra para que un nodo pueda reenviar lo que no
  puede leer ([Encryption](https://meshtastic.org/docs/overview/encryption/)).
- **Tamaño de paquete y caudal.** Payload útil **hasta 239 B** (los clientes suelen limitarlo a
  ~200 B para no pasarse con la cabecera). Caudal real por preset: `LONG_FAST` (SF11, 250 kHz,
  CR4/5) **1,07 kbps**; `SHORT_TURBO` (SF7, 500 kHz) hasta **21,88 kbps**. El de fábrica es
  `LONG_FAST` ([Radio Settings](https://meshtastic.org/docs/overview/radio-settings/)).
- **Antenas y medios.** Radio **LoRa sub-GHz** (EU_868, US_915, EU_433…). El enlace al teléfono u
  ordenador va por **USB serie, BLE, Wi-Fi/HTTP** o `meshtasticd`; eso es host, no malla. Una sola
  radio por nodo en la práctica.
- **Cruce a internet.** No es una función del firmware de malla: lo hace un nodo puente con **MQTT**
  (la cabecera lleva el flag `ViaMQTT`), o un `meshtasticd`/nodo Wi-Fi que reenvía. Es una puerta que
  alguien monta, no una propiedad del protocolo
  ([Mesh Broadcast Algorithm](https://meshtastic.org/docs/overview/mesh-algo/)).
- **Duty cycle y legalidad.** EU_868 y EU_433 = **10 %**; EU_866 = 2,5 % (10 % para `ROUTER`); US =
  100 %. El firmware lleva la cuenta en una hora móvil y **deja de transmitir** al llegar al límite.
  El límite de potencia es el del firmware, no el nacional: cada país manda
  ([LoRa Configuration](https://meshtastic.org/docs/configuration/radio/lora/)).
- **Licencia exacta y qué permite.** Firmware y librerías oficiales (incluida la SDK en Kotlin/JS)
  van con **GPL-3.0-or-later** ([firmware](https://github.com/meshtastic/firmware),
  [SDK](https://github.com/meshtastic/meshtastic-sdk)). GPL-3.0 permite usar, estudiar, modificar y
  redistribuir, pero **obliga a publicar con la misma licencia** las obras derivadas que se
  distribuyan y a no imponer restricciones adicionales. **El protocolo en sí no es código con
  copyright**: se puede implementar un conector propio que hable el cable; lo que contamina es
  **copiar** su firmware, sus `.proto` o sus librerías. Para StarSeed: hablar el protocolo, no
  enlazar la GPL.

### 1.2 MeshCore

- **Descubrimiento de vecinos.** Cada nodo emite un **anuncio firmado (`ADVERT`)** con su clave
  pública Ed25519 (32 B), marca de tiempo, firma (64 B), flags de rol (chat, repetidor, servidor de
  sala, sensor), y opcionalmente posición y nombre. El **hash de nodo es el primer byte de la clave
  pública**: la identidad no se inventa, se deriva de la clave
  ([Payloads](https://docs.meshcore.io/payloads/)).
- **Enrutado.** **Inunda primero, aprende la ruta después.** El primer mensaje a un destino
  desconocido va en **FLOOD**; el destino responde con un **informe de entrega** que devuelve la ruta
  de repetidores por la que pasó; los mensajes siguientes llevan esa ruta incrustada (**DIRECT**). Un
  **repetidor** solo reenvía paquetes MeshCore hacia el destino, **no reemite todo**; los
  *companions* (la radio personal) **nunca** repiten. Los **servidores de sala** guardan historial
  (tipo BBS/correo) y pueden repetir, aunque no se recomienda
  ([FAQ](https://docs.meshcore.io/faq/), [Packet Format](https://docs.meshcore.io/packet_format/)).
- **Identidad y cifrado.** Identidad **Ed25519**; el par de claves se genera en el primer arranque.
  Mensajes privados y de canal: **ECDH → AES-128 + HMAC de 2 B**; los canales usan un secreto
  compartido y un **hash de canal de 1 B**. Los anuncios van firmados, sin cifrar. Limitación
  conocida: usa **AES en modo ECB** (sin IV/nonce) en la práctica de algunos firmware, lo que no es
  un modo moderno; para StarSeed, lo sensible viaja **además** cifrado de punta a punta en nuestra
  capa ([Companion Protocol](https://docs.meshcore.io/companion_protocol/),
  [EastMesh](https://wiki.eastmesh.au/meshcore/overview/)).
- **Tamaño de paquete y caudal.** Cabecera 1 B + códigos de transporte opcionales (4 B) + longitud de
  ruta (1 B) + ruta (hasta 64 B) + **payload hasta 184 B**; paquete total **≤255 B**. Hasta **64
  saltos** con hashes de 1 B (32 y 21 con hashes de 2 y 3 B en firmware 1.14+). Caudal según perfil
  **compilado**: por defecto SF7/62,5 kHz **≈11 kbps**; largo alcance SF11/125 **≈1,5 kbps**; medio
  rápido SF9/250 **≈5 kbps**; corto rápido SF7/500 **≈21 kbps** (cifras de documentación comunitaria,
  sin confirmar en fuente oficial)
  ([PRMSH](https://prmsh.com/en/protocols/), [Mesh America](https://wiki.meshamerica.com/books/meshcore/page/supported-hardware-for-meshcore/export/pdf)).
- **Antenas y medios.** **LoRa** con chips SX1262/SX1268, SX1276/SX1278, LLCC68, LR1110 o STM32WLx.
  El enlace al teléfono va por **BLE (servicio UART GATT)** o USB serie; algunos nodos tienen Wi-Fi
  solo para administración. La radio es la malla.
- **Cruce a internet.** El núcleo **no trae** puerta a internet: es una malla de radio. El cruce lo
  pone un nodo/gateway de la comunidad o nuestra capa puente. Los **códigos de transporte** solo
  acotan la región del tráfico, no enrutan a internet.
- **Duty cycle y legalidad.** Igual que toda LoRa: depende de la banda y el país; MeshCore fija
  parámetros **en compilación**, así que dos nodos con distinto SF/BW/CR **no se oyen**. Esa rigidez
  evita mala configuración pero impide "negociar" la radio en caliente.
- **Licencia exacta y qué permite.** **MIT** ([MeshCore](https://github.com/meshcore-dev/MeshCore)):
  permite usar, copiar, modificar, fusionar, publicar, distribuir, sublicenciar y vender, con solo
  conservar el aviso de copyright y la licencia. Es la más permisiva de las tres y la que menos
  fricción da para un conector propio, incluso reutilizando código si hiciera falta.

### 1.3 Reticulum

- **Descubrimiento de vecinos.** Por **anuncios (`ANNOUNCE`)** firmados con Ed25519 que llevan el
  hash de destino (16 B), las claves X25519 y Ed25519, el hash del nombre, material de frescura,
  ratchet opcional y datos de aplicación. Los **nodos de transporte** los recuerdan, incrementan el
  salto y los reemiten; filtran duplicados, dan prioridad a los de menos saltos y limitan el
  mantenimiento al **2 %** del ancho de la interfaz por defecto. Tope de anuncios: **128 saltos**
  ([Understanding Reticulum](https://reticulum.network/manual/understanding),
  [Building Networks](https://reticulum.network/manual/networks.html)).
- **Enrutado.** **Salto a salto construido desde los anuncios**, no inundación: cada nodo de
  transporte solo sabe cuál es el **siguiente salto** hacia un destino, nunca la ruta completa. Si no
  hay ruta, se pide (`path request`). Para sesiones largas o muchos paquetes hay **Link API** con
  ECDH y prueba de identidad, que además da acuse de recibo. Distingue **Instance** (cualquier nodo)
  de **Transport Node** (el que enruta, mantiene tablas y propaga anuncios): no todos deben enrutar,
  porque consume memoria/CPU y en medios lentos gasta aire
  ([Understanding Reticulum](https://reticulum.network/manual/understanding)).
- **Identidad y cifrado.** Destinos por **hash de 16 B** (`SHA-256(nombre + identidad)`), claves
  **X25519 + Ed25519**, ratchets; los destinos `Single` y `Link` cruzan varios saltos, los `Group` y
  `Plain` son solo locales/directos. Los nodos de transporte reenvían cuerpos cifrados **sin
  descifrarlos**; ven metadatos (interfaz, tiempos, tamaños, saltos, hash de destino), no el
  contenido ([Ratspeak](https://docs.ratspeak.org/docs/concepts/protocol-architecture)).
- **Tamaño de paquete y caudal.** **MTU fijo de 500 B** (cambiarlo rompe compatibilidad); cabecera
  19 B (una dirección) o 35 B (dos), **MDU 464 B**, MDU cifrado **383 B**. Caudal **según interfaz**:
  desde **5 bps** mínimos hasta Mbps por TCP; en LoRa depende de SF/BW/CR (RNode). Hay límites de
  aire configurables (`airtime_limit_long` / `airtime_limit_short`)
  ([API Reference](https://reticulum.network/manual/reference.html),
  [Interfaces](https://reticulum.network/manual/interfaces.html)).
- **Antenas y medios.** Interfaz **RNode** (LoRa por serie, BLE o TCP), radio de paquetes,
  **TCP/UDP**, I2P, serie, etc. Una instancia puede tener **varias interfaces a la vez** y Reticulum
  gestiona el flujo entre segmentos lentos y rápidos priorizando lo local.
- **Cruce a internet.** Cualquier interfaz TCP/UDP es una puerta; los nodos de transporte unen
  islas y **LXMF** añade **nodos de propagación** (almacén y reenvío distribuido): el mensaje se
  entrega directo si el destino está, y si no, se deja en un nodo de propagación con *stamps*
  antispam, negociación antes de transferir y **nunca se manda el mismo mensaje dos veces al mismo
  nodo** ([LXMF · Discussion #968](https://github.com/markqvist/Reticulum/discussions/968)).
- **Licencia exacta y qué permite.** El **protocolo se dedicó al dominio público en 2016**; la
  **implementación de referencia** usa la **«Reticulum License»**: MIT **con dos prohibiciones** — no
  usarla en sistemas cuya función incluya dañar a personas, y **no usarla directa o indirectamente
  para crear datos de entrenamiento de IA/ML**. Esto último choca de frente con un proyecto que
  aprende de sus experiencias y con agentes que leen código, así que **no se copia ni se enlaza** su
  código; se implementa el protocolo público por documentación
  ([Licencia](https://reticulum.network/manual/license.html),
  [What is Reticulum](https://reticulum.network/manual/whatis.html)). Es exactamente la decisión del
  08-11 (conector propio), y este documento la confirma.

## 2. StarSeed tal como está hoy (según el código, no según los deseos)

Lo que de verdad existe en `main` a fecha de este documento:

- **Seis carriles directos** entre dos aparatos, en orden fijo: `awdl` (solo Apple ↔ Apple),
  `wifi-aware` (Android ↔ Android), `wifi-direct` (Android/Windows/Linux), `ble-l2cap` (canal rápido),
  `ble-gatt` y `lan-tcp` (misma red). La elección es **simétrica**: las dos puntas calculan lo mismo
  sin hablarse y descartan con motivo. Ver `src/lib/malla/matriz-enlaces.ts`.
- **Orden de enlaces del transporte universal** (`src/lib/malla/eleccion-enlace.ts`): rango 0 =
  local/nativo/Bluetooth; 1 = P2P por red local; 2 = P2P por internet; 3 = TURN; 4 = relé del
  servidor; **5 = LoRa**, con `LORA_MAX_BYTES = 200`. Gana, dentro de un rango, la menor latencia
  medida y luego la mayor capacidad medida; sin medida, va detrás.
- **Reparto multitrayecto de archivos** (`src/lib/malla/canal-multitrayecto.ts`): un archivo se
  trocea entre **varios enlaces P2P al mismo aparato**, en proporción a la capacidad medida
  (selector ponderado intercalado). **Nunca** por relé ni por LoRa; el Bluetooth queda fuera del
  reparto salvo que sea el único camino. Esto ya es "repartir por varias antenas a la vez", pero
  **solo para archivos y solo hacia el mismo aparato**.
- **Relevo (multisalto)**: la fase 1 (un salto, solo neuronas de la misma cuenta) **está hecha en
  código** con anuncio `tu.rva` cada 10 s, caducidad de 35 s, histéresis del 25 % y sobre cifrado
  E2E. La fase 2 (varios saltos con `via` y `MAX_SALTOS = 3`, como la puerta) **no está**; hoy la
  ruta más larga es A → B → C. Ver `architecture/red-sin-dependencias.md` §14.
- **Identidad y cifrado propios**: ECDH **P-256**, firmas **ECDSA**, **AES-256-GCM**, **HKDF-SHA256**
  para el sobre de relevo. No dependemos de la identidad de ninguna malla externa.
- **Reticulum**: **solo se detecta y se etiqueta**; no hay conector de cable. En
  `src/lib/malla/conectores/protocolos-universales.ts` está **declarado** como protocolo configurable
  (MTU 500, `rns://localhost:37428`), y en `fichas.ts` tiene ficha (10 kbps de diseño), pero **no hay
  transporte**.
- **MeshCore**: **no existe conector**. Solo aparece como familia declarada en la configuración y en
  la ficha (MTU 255, 4 kbps de diseño) y como etiqueta en señales. Cero código de cable.
- **Meshtastic**: **a medias**. Funciona en Chrome/Edge con Web Serial, Web BLE o HTTP; el puente
  serie nativo está sin cablear. El `codec` propio trocea a ≤200 B, pero el enrutado lo hace el
  firmware. Ver `architecture/astraura-mesh-meshtastic.md` y `red-sin-dependencias.md` §2.

### 2.1 Tabla comparativa (StarSeed según el código de hoy)

| Criterio | Meshtastic | MeshCore | Reticulum | StarSeed hoy |
|---|---|---|---|---|
| Descubrimiento | `NodeInfo` + telemetría, NodeDB pasivo | `ADVERT` firmado, hash = 1.er byte de la clave | `ANNOUNCE` firmado, tablas en nodos de transporte | Saludo firmado + registros locales; NodeDB de Meshtastic si hay radio |
| Enrutado | Inundación gestionada; directo aprende next-hop (2.6+) | Flood una vez → ruta aprendida (DIRECT); solo repetidores | Salto a salto desde anuncios; Link API | Directo por 6 carriles; relevo de 1 salto (misma cuenta); multisalto pendiente |
| Identidad | NodeNum + clave pública; canal PSK | Ed25519; hash = prefijo de clave | Destino = hash 16 B; X25519 + Ed25519 | ECDH P-256 + ECDSA (propia) |
| Cifrado | AES-CTR/CCM canal; X25519+CCM directo | ECDH + AES-128 + HMAC 2 B (ECB) | X25519 + ratchets; Link ECDH | AES-256-GCM + HKDF-SHA256 (propia) |
| Payload útil | ≤239 B (~200 recomendado) | ≤184 B (paquete ≤255 B) | MTU 500 / MDU 464 (cifrado 383) | ≤200 B por LoRa; trozos de archivo 46–63 KiB |
| Caudal | 1,07 kbps `LONG_FAST` a 21,88 kbps `SHORT_TURBO` | ≈1,5–21 kbps según perfil compilado | 5 bps a Mbps según interfaz | Medido por enlace; sin medida, orden de diseño |
| Saltos | 1–7 (por defecto 3) | hasta 64 (1 B), 32/21 (2/3 B) | hasta 128 en anuncios | 1 salto hoy; `MAX_SALTOS = 3` previsto |
| Medios | LoRa sub-GHz; host por USB/BLE/Wi-Fi | LoRa; host por BLE/serie | RNode/LoRa, TCP/UDP, serie, I2P… | AWDL, Aware, Wi-Fi Direct, BLE L2CAP/GATT, LAN, WebRTC, LoRa |
| Puerta a internet | MQTT (flag `ViaMQTT`) / `meshtasticd` | No en el núcleo (gateway externo) | Cualquier interfaz TCP/UDP + LXMF | Relé del servidor, WebRTC/TURN, puerta propia |
| Licencia | GPL-3.0-or-later | MIT | Protocolo público; impl. «Reticulum License» | Propia (AGPL en la capa) |
| Qué se puede reutilizar | Hablar el protocolo; no copiar firmware/`.proto` | Código y protocolo (MIT) | Implementar el protocolo público, **no** su código | — |

> Lectura honesta: StarSeed **ya gana en diversidad de medios directos y en cifrado propio**, y
> **pierde en radio de largo alcance y en multisalto real**. Las tres mallas abiertas no compiten con
> nuestra capa: **la alimentan** como radios y como ideas de enrutado.

## 3. Compatibilidad por capas predeterminadas: la capa «puente»

La idea es una **capa puente por sistema**, enchufada como un `ConectorMedio` más (el contrato ya
existe en `src/lib/malla/conectores/`), que:

1. **Traduce** el sobre StarSeed (magic `0xA7`, versión, id, clase, CRC, cifrado propio) al formato de
   cada malla y de vuelta, sin que las capas de arriba se enteren.
2. **Declara sus límites** en la ficha de capacidades (MTU real, caudal, tiempo de aire, cifrado,
   permisos) para que el planificador decida con datos, no con deseos.
3. **Está activada por defecto** cuando el hardware está presente y la persona dio el permiso, y es
   **configurable** por neurona (encender/apagar, región, canal, rol, topes) — igual que las antenas
   de `defectos-antenas.ts`.
4. **Nunca ensancha la confianza**: lo que entra por una malla externa se trata como tráfico de
   otra red hasta que la firma y el ámbito de la puerta lo demuestren.

### 3.1 Puente Meshtastic

- **Qué traduce.** El sobre StarSeed va por `PortNum PRIVATE_APP = 256` dentro del payload del
  paquete Meshtastic; el `codec` propio ya trocea a ≤200 B y comprime con `deflate-raw`. En sentido
  inverso, se leen `NodeInfo`/`Telemetry` para la topología y los paquetes `PRIVATE_APP` para
  reensamblar. El `msgId` de 16 bits de StarSeed se mapea al id de paquete de 32 bits; la deduplicación
  la hace el firmware por su id y nosotros por el nuestro.
- **Qué se pierde.** Todo lo que no cabe en ≤200 B (audio, vídeo, archivos grandes); el **ACK de
  extremo a extremo** no es el de Meshtastic (su `wantAck` es de malla); la identidad es la del nodo
  Meshtastic (NodeNum + clave), no la de StarSeed, así que la firma E2E va **dentro** del payload; y
  el cifrado de canal AES-CTR **no autentica**, así que la integridad la pone nuestro CRC + firma.
- **Hardware y permisos.** Una radio LoRa (T-Beam, T-Echo, Heltec…), o `meshtasticd` local. En
  navegador: **Web Serial / Web Bluetooth** (Chrome/Edge) o HTTP al daemon; en app nativa, el puente
  serie que hoy falta. Permisos: puerto serie/BLE y, si se usa, ubicación (para región).
- **Código de terceros y licencia.** Se puede usar la librería oficial (`@meshtastic/core` + sus
  transportes) con `import()` dinámico, pero es **GPL-3.0**: distribuir la app enlazándola obliga a
  publicar el conjunto con GPL. **Alternativa limpia para StarSeed**: conector propio que hable el
  cable (cabecera de 16 B + protobuf + AES) sin copiar su firmware ni sus `.proto`; si se usan los
  `.proto`, revisar su licencia antes. **Recomendación**: conector propio, librería oficial solo como
  herramienta de desarrollo, nunca enlazada en producción.
- **Por defecto y configurable.** Activada si hay radio y la persona acepta; región obligatoria
  (sin región el firmware no transmite); preset `LONG_FAST` por defecto; canal StarSeed con PSK
  propia; rol `CLIENT` salvo que la persona lo ponga a `ROUTER`. Todo en la configuración por neurona.

### 3.2 Puente MeshCore

- **Qué traduce.** El sobre StarSeed va como **payload `RAW_CUSTOM` (0x0F)** o como **datagrama de
  canal** (≤163 B en el protocolo de compañero), respetando el límite de **184 B** del paquete.
  El `path` aprendido se usa para mandar en `DIRECT`; el primer envío va en `FLOOD`. Los `ADVERT`
  alimentan la tabla de vecinos; los informes de entrega alimentan la ruta.
- **Qué se pierde.** Más que en Meshtastic: **184 B** de payload y una **identidad Ed25519** que no es
  la de StarSeed; el cifrado de canal es **AES-128 + HMAC de 2 B** (y en la práctica ECB), así que
  otra vez el cifrado fuerte va dentro de nuestro sobre. Los *companions* no repiten: si queremos que
  una neurona haga de repetidor, hace falta firmware de **repetidor** o **servidor de sala**.
- **Hardware y permisos.** Placas con SX1262/SX1276/LR1110/LLCC68/STM32WLx (RAK4631, T-Beam, Heltec,
  T114…). El host habla por **BLE (GATT)** o serie; permisos de Bluetooth/serie. La radio se configura
  **en compilación** (frecuencia, SF, BW, CR), así que la persona tiene que flashear el firmware
  correcto para su región.
- **Código de terceros y licencia.** **MIT**: se puede reutilizar, adaptar y distribuir conservando el
  aviso. Es la vía con menos fricción legal de las tres; aun así, el conector debe ser **nuestro**
  para no atar la app a un firmware concreto.
- **Por defecto y configurable.** Activada si hay radio MeshCore; región y perfil vienen del firmware;
  el puente solo elige canal y rol. Configurable por neurona (encender/apagar, topes de aire, si
  acepta ser repetidor o servidor de sala).

### 3.3 Puente Reticulum (el más importante)

- **Qué traduce.** Es el que mejor encaja como **columna de enrutado**: su MTU de 500 B (MDU 464,
  cifrado 383) da para **más del doble** que LoRa; sus anuncios construyen rutas multi-salto sin
  inundar; su Link API da sesiones con acuse; y LXMF da **almacén y reenvío** con nodos de
  propagación. El sobre StarSeed cabe en un paquete Reticulum y, si no, se parte en **Resources**
  (transferencia multipaquete). El conector propio implementa: cabecera de 19/35 B, `ANNOUNCE`,
  `LINKREQUEST`, `PROOF`, `DATA` y el modo transporte.
- **Qué se pierde.** Nada de tamaño frente a LoRa (500 > 200), pero sí hay que **respetar el MTU fijo
  de 500** (cambiarlo rompe la red) y **elegir bien las interfaces**: mandar todos los anuncios de
  una interfaz gigabit a un LoRa desperdicia aire y ahoga la malla. La identidad de destino es un
  hash de 16 B, no nuestra clave P-256; la traducción de identidad va en el sobre, no en la cabecera.
- **Hardware y permisos.** **RNode** (LoRa por serie/BLE/TCP), o cualquier interfaz TCP/UDP/serie
  para cruzar a internet o a otra isla. Permisos: antena LoRa, red local, puerto serie. Un **Transport
  Node** estable (Raspberry Pi o un servidor propio) es lo que da cobertura multi-salto; las neuronas
  móviles deberían ser **Instance**, no Transport, para no gastar batería ni aire.
- **Código de terceros y licencia.** **Protocolo público (2016); implementación de referencia con la
  «Reticulum License»** (MIT + no dañar + **no crear datos de entrenamiento de IA**). Decisión del
  08-11: **conector propio sobre el protocolo público**, sin copiar ni enlazar su código, y sin
  meter su código en el corpus de entrenamiento de ningún agente. Esto **no es un detalle**: es la
  diferencia entre poder usar Reticulum y no poder.
- **Por defecto y configurable.** Activada si hay RNode o interfaz; **modo `access_point`** para una
  radio de área que solo despierta cuando alguien la usa; `announce_cap` y `announce_rate_target` para
  no inundar; la persona decide si su neurona es Transport Node o solo Instance. Todo configurable por
  neurona y por interfaz.

### 3.4 Reglas comunes de la capa puente

1. **El puente no es la red**: es un `ConectorMedio` que aporta una ficha de capacidades. Si falla, se
   cae a la siguiente vía; nunca bloquea el arranque (como ya hace el adaptador Meshtastic).
2. **El cifrado fuerte va dentro**: ninguna malla externa sustituye nuestro AES-256-GCM + firma; el
   cifrado de la malla es transporte, no garantía.
3. **La identidad se traduce, no se suplanta**: el sobre lleva la identidad StarSeed firmada; la
   identidad de la malla externa solo sirve para enrutar.
4. **Se mide, no se supone**: la ficha dice MTU y caudal reales; si no hay medida, se ordena por el
   valor de diseño pero se marca `medida: false`.
5. **Permiso explícito para radio**: transmitir por LoRa gasta aire y puede ser ilegal sin región; la
   persona lo enciende y elige región. Sin región, no se transmite.
6. **Activada por defecto, apagable**: cuando el hardware está y hay permiso, entra sola; cualquier
   neurona puede apagarla o cambiar su rol sin tocar las demás.

## 4. Más capacidad y eficiencia: ideas concretas

El principio de Maggasukha es que **cuantos más aparatos y antenas, más capaz es la red**. Eso no
sale solo de tener más radios: sale de **repartir, relevar, cachear, priorizar y medir**. Ideas, de
la más barata a la más ambiciosa.

### 4.1 Fragmentar por varias antenas a la vez

- **Hoy**: `canal-multitrayecto.ts` reparte un archivo entre varios enlaces P2P **al mismo aparato**,
  en proporción a la capacidad medida. Funciona y está probado.
- **Siguiente paso**: extender el reparto a **medios distintos hacia el mismo destino** (Wi-Fi Direct
  + LAN + Bluetooth + LoRa) con trozos del tamaño que cada uno aguanta, y **no solo archivos**: voz
  Opus troceada, vídeo por segmentos, deltas de memoria. Lo que no cabe por LoRa va por Wi-Fi; LoRa
  lleva el aviso y el índice.
- **Regla de oro**: un trozo sale por **un** enlace (nunca duplicado); el receptor reensambla por
  índice y verifica el SHA-256 al final. El trozo debe ser el **menor** que aguanten todos los
  enlaces que participan (ya se hace: 46 KiB con TCP, 63 KiB solo directos).
- **Cuidado**: el Bluetooth a 10–60 KB/s **frena** a un Wi-Fi de decenas de Mbps; por eso hoy queda
  fuera del reparto salvo que sea el único camino. La regla debe mantenerse: **solo suma quien no
  resta**.

### 4.2 Relevos por neuronas intermedias (multisalto)

- **Hoy**: relevo de **1 salto** para neuronas de la misma cuenta, con anuncio `tu.rva`, caducidad de
  35 s, histéresis del 25 % y sobre cifrado E2E; el relevo **no puede leer** el contenido.
- **Siguiente paso (fase 2)**: vector de distancias con `via` y `MAX_SALTOS = 3` (como la puerta),
  coste acumulado y *split horizon* para evitar bucles. Un mensaje A → B → C → D sin que nadie vea el
  texto.
- **Custodia (fase 3)**: el relevo guarda cifrado lo que va a un destino ausente, con tope y
  caducidad, y lo entrega cuando vuelve. Es el mismo patrón que los **nodos de propagación de LXMF**:
  almacén distribuido, negociación antes de transferir, nunca el mismo mensaje dos veces al mismo
  nodo.
- **Quién releva**: por ámbitos de la puerta (`mias` > `grupo` > `otras` > `publica`), con topes de
  batería y datos. Por defecto, mis neuronas; para otras cuentas, preguntar; para la pública, apagado
  con tope diario.
- **Cada neurona es un nodo**: una neurona fija (Raspberry Pi, router OpenWrt, nodo base) con buena
  antena y corriente es el mejor Transport Node; un móvil debe ser Instance para no gastar batería.

### 4.3 Caché y reparto tipo enjambre de datos

- **Teselas y deltas, no estados enteros**: ya se hace para memoria (`hash(base) + parche`); llevarlo
  a publicaciones, páginas y catálogos para que la malla lleve **cambios**, no copias.
- **Caché por vecindad**: cada neurona guarda lo que oye y lo re-sirve a quien llega tarde, como un
  **servidor de sala** de MeshCore o un nodo de propagación de LXMF, pero con nuestro cifrado. Quien
  pide un dato que no tiene, lo pide a la neurona más cercana que lo tenga, no al origen.
- **Reparto por enjambre**: un archivo o una página se parte en bloques y cada neurona que lo tiene
  puede servir bloques; el receptor pide a varios a la vez (tipo BitTorrent, pero sobre nuestros
  enlaces). Esto multiplica la capacidad **sin añadir ancho de origen**.
- **Prioridad a lo directo**: si hay un enlace directo con el destino, **nunca** se relee (la regla
  ya está en `relevo/ruta`); el relevo es para cuando no hay directo. La caché es para cuando no hay
  nadie en línea.

### 4.4 Que cada aparato nuevo sume capacidad

- **Anunciar lo que se aporta, no lo que se desea**: en el saludo, cada neurona publica su **ficha
  medida** (ancho, latencia, MTU, tiempo de aire, batería, si lleva flujos) y sus carriles. La matriz
  de enlaces ya anuncia `lanas`; falta anunciar **capacidad medida** de forma compacta.
- **Capacidad agregada**: si una neurona tiene Wi-Fi Direct + LAN + LoRa, su capacidad para la red es
  la **suma ponderada** de lo que puede llevar a la vez, no la del enlace más rápido. El planificador
  debe poder usar varias a la vez (multitrayecto) en vez de elegir una.
- **Nodo = neurona**: un aparato conectado no solo consume; puede **enrutar, cachear y re-servir**.
  Cuantos más nodos, más rutas y más caché. El límite es el **aire** (LoRa) y la **batería**, no la
  topología.
- **Simetría**: las dos puntas calculan lo mismo sin hablarse (ya pasa en `matriz-enlaces.ts`); eso
  ahorra tráfico de control y evita bucles de negociación.

### 4.5 Medir y anunciar sin gastar batería ni datos

- **Medir es escuchar**: SNR/RSSI, `channelUtilization`, `airUtilTx` y `lastHeard` llegan gratis en
  la telemetría de Meshtastic; en Reticulum, el anuncio trae saltos y la interfaz trae su caudal. No
  hace falta sondear.
- **Anuncios espaciados y con tope**: como Reticulum (`announce_cap` 2 %, `announce_rate_target`) y
  como nuestro `tu.rva` cada 10 s solo cuando cambia algo. Nada de latidos por minuto.
- **Un solo temporizador perezoso**: el barrido de estados de Meshtastic (30 s) y los timers largos
  con `requestIdleCallback` son el patrón; no abrir un bucle por enlace.
- **Lo medido manda**: `fichaDeTipo` ya mezcla lo medido del enlace vivo sobre el valor de diseño;
  mantener esa regla y marcar `medida: false` cuando no hay cifras.
- **Presupuesto de aire**: token bucket por región (2 % conservador en EU_868) con reserva para
  alertas P0; las clases P2/P3 esperan. Es la única forma de que la malla siga viva con mucha gente.

### 4.6 Riesgos (y cómo se acotan)

- **Abuso de la red pública.** Una red libre e ilimitada atrae spam y freeloading. Medidas: *stamps*
  antispam (como LXMF), cuotas por neurona, prioridad a lo local, y que el relevo público esté
  **apagado por defecto** con tope diario. Lo que es de todos se protege entre todos.
- **Privacidad.** Un relevo ve **metadatos** (origen, destino, tamaño, hora), no el contenido; hay que
  decirlo en la interfaz. Los nodos de transporte de Reticulum también ven metadatos. Nada de
  posición por defecto (opt-in), y los nombres solo si la persona quiere.
- **Consumo.** LoRa gasta poco por paquete pero mucho si se abusa; el Wi-Fi Direct y el Bluetooth
  drenan batería. Topes por batería (mínimo 20 % salvo cargando) y por datos del día, ya previstos en
  el relevo. Un móvil no debe ser Transport Node.
- **Legalidad de radio por país.** La banda, la potencia y el **duty cycle** cambian por país: EU_868
  al 10 %, EU_866 al 2,5 %, US al 100 %, y hay países que no asignan la banda. Sin región declarada,
  **no se transmite**; el firmware de Meshtastic ya lo impone y nuestro puente debe respetarlo. Es
  responsabilidad de la persona que enciende la radio, y la interfaz debe decirlo.
- **Licencias.** Copiar firmware GPL (Meshtastic) contamina; copiar la implementación de Reticulum
  choca con su prohibición de entrenamiento de IA. MeshCore (MIT) es el más limpio. Regla: **hablar
  protocolos, no copiar implementaciones**, y no meter código de terceros en el corpus de los agentes.

## 5. Encargos propuestos (para que decida la dirección)

Lista corta, en el orden en que tiene más sentido. Cada uno cabe en la regla del enjambre (≤3
archivos, ≤120 líneas por escritura, módulo puro cuando se pueda) y **ninguno se ejecuta desde esta
tarea**. La columna «orden» es la dependencia: 1 antes que 2, etc.

| # | Título | Archivos previstos | Por qué | Orden |
|---|---|---|---|---|
| 1 | **Anuncio de capacidad medida** | `src/lib/malla/anuncio-capacidad.ts` + prueba | Que cada neurona publique su ficha medida y sus carriles; base para que «cada aparato sume» | 1 |
| 2 | **Multisalto fase 2 (vector de distancias)** | `src/lib/malla/relevo/tabla.ts`, `ruta.ts` + prueba | Hoy solo hay 1 salto; `MAX_SALTOS = 3` ya está previsto en la puerta | 2 |
| 3 | **Conector MeshCore propio (MIT)** | `src/lib/malla/conectores/meshcore/{paquete.ts, ruta.ts}` + prueba | Licencia más limpia; da radio multi-salto de bajo consumo | 3 |
| 4 | **Conector Reticulum propio (protocolo público)** | `src/lib/malla/conectores/reticulum/{paquete.ts, anuncio.ts, enlace.ts}` + prueba | Columna de enrutado multi-salto; decisión del 08-11, sin tocar su código | 4 |
| 5 | **Puente Meshtastic propio (sin GPL enlazada)** | `src/lib/malla/conectores/meshtastic/{trama.ts, puente.ts}` + prueba | Completar el puente nativo y quitar la dependencia GPL de producción | 5 |
| 6 | **Reparto multi-antena más allá de archivos** | `src/lib/malla/canal-multitrayecto.ts`, `eleccion-enlace.ts` + prueba | Voz/deltas por varias antenas; hoy solo archivos al mismo aparato | 6 |
| 7 | **Caché por vecindad y bloques tipo enjambre** | `src/lib/malla/cache-vecindad.ts` + prueba | Multiplica capacidad sin ancho de origen; inspirado en LXMF y room servers | 7 |
| 8 | **Guarda de legalidad y región de radio** | `src/lib/malla/radio-legal.ts` + prueba | Sin región no se transmite; topes por país y duty cycle | 1 (transversal) |

Notas para la dirección:

- **El 8 es transversal**: conviene hacerlo antes de encender cualquier radio nueva, no después.
- **El 3 antes que el 4** solo por facilidad (MIT y menos superficie); si se quiere Reticulum antes,
  el orden 4↔3 no rompe nada.
- **Ninguno copia código de terceros**: los tres puentes hablan el protocolo; las librerías oficiales
  se usan, como mucho, para contrastar en desarrollo.
- **No se propone** tocar `metagenesis.md` ni los contratos existentes: esta investigación los
  alimenta, no los sustituye.

## 6. Fuentes (consultadas el 2026-12-01)

**Meshtastic**

- Overview — https://meshtastic.org/docs/overview/
- Mesh Broadcast Algorithm — https://meshtastic.org/docs/overview/mesh-algo/
- Encryption — https://meshtastic.org/docs/overview/encryption/
- Radio Settings (presets y caudales) — https://meshtastic.org/docs/overview/radio-settings/
- LoRa Configuration (regiones y duty cycle) — https://meshtastic.org/docs/configuration/radio/lora/
- Por qué inundación gestionada — https://meshtastic.org/blog/why-meshtastic-uses-managed-flood-routing/
- Firmware (GPL-3.0) — https://github.com/meshtastic/firmware
- SDK (GPL-3.0-or-later) — https://github.com/meshtastic/meshtastic-sdk

**MeshCore**

- Repositorio (MIT) — https://github.com/meshcore-dev/MeshCore
- FAQ — https://docs.meshcore.io/faq/
- Packet Format — https://docs.meshcore.io/packet_format/
- Payloads — https://docs.meshcore.io/payloads/
- Companion Protocol (BLE) — https://docs.meshcore.io/companion_protocol/
- Hardware soportado — https://wiki.meshamerica.com/books/meshcore/page/supported-hardware-for-meshcore/export/pdf
- Resumen de protocolo y cifrado (comunidad) — https://wiki.eastmesh.au/meshcore/overview/
- Comparativa Meshtastic/MeshCore — https://prmsh.com/en/protocols/

**Reticulum**

- What is Reticulum (protocolo al dominio público en 2016) — https://reticulum.network/manual/whatis.html
- Licencia de la implementación — https://reticulum.network/manual/license.html
- Understanding Reticulum (anuncios y transporte) — https://reticulum.network/manual/understanding
- Building Networks (Instance vs Transport Node) — https://reticulum.network/manual/networks.html
- Configuring Interfaces (RNode, modos, announce_cap) — https://reticulum.network/manual/interfaces.html
- API Reference (MTU 500, MDU, bitrate mínimo) — https://reticulum.network/manual/reference.html
- Formato de paquete (referencia comunitaria) — https://leviculum.network/docs/appendix/reticulum/04-packet.html
- LXMF: propagación y escalado — https://github.com/markqvist/Reticulum/discussions/968

**StarSeed (código y contratos internos)**

- `src/lib/malla/matriz-enlaces.ts` — seis carriles directos y decisión simétrica.
- `src/lib/malla/eleccion-enlace.ts` — orden de enlaces, `LORA_MAX_BYTES = 200`, reparto por capacidad.
- `src/lib/malla/canal-multitrayecto.ts` — archivo por varios enlaces al mismo aparato.
- `src/lib/malla/conectores/{protocolos-universales,fichas}.ts` — protocolos declarados y fichas de capacidad.
- `architecture/red-sin-dependencias.md` — estado medido, decisión de Reticulum (§11) y relevo (§14).
- `architecture/astraura-mesh-meshtastic.md` — integración Meshtastic y límites de la v1/v2.
- `architecture/transporte-universal-sin-internet.md` — transporte universal y multitrayecto.

> **Lo que no se pudo confirmar**: las cifras de caudal de MeshCore por perfil vienen de documentación
> comunitaria, no de una tabla oficial; se usan solo como orden de magnitud. La afirmación de que
> MeshCore usa AES-ECB en la práctica también es de fuente comunitaria y debe verificarse contra el
> código MIT antes de escribir el conector. Todo lo demás sale de documentación oficial o del propio
> repositorio.

