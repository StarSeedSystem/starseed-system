# Reparto de modelos de IA entre procesadores, almacenes y nodos (SOP · REP1222A · 2026-12-22)

> Maggasukha (22-12): que Magnitude y llama.cpp estén en todas las neuronas, con la sugerencia de modelos locales
> para Astraura y cada agente y bot según almacenamiento y capacidad; que un modelo se pueda fraccionar entre
> procesadores y almacenes y también entre nodos por la malla, con capas públicas y privadas; que las solicitudes
> se repartan solas; y que se puedan combinar varios modelos según lo que haya.

Amplía `architecture/recursos-ia-neurona.md`. No crea otro sistema: usa su inventario, su catálogo y su panel.

## 1. Quién hace cada cosa

| Pieza | Qué reparte | Hasta dónde llega |
|---|---|---|
| **Magnitude** (magnitudedev, Apache-2.0) | un modelo entre VRAM, RAM y SSD, y entre varias GPU | **una sola máquina**. Es un motor propio en Rust, no llama.cpp, pero lee GGUF |
| **llama.cpp con RPC** (MIT) | las capas de un modelo entre máquinas | nodos **propios**, por túnel |
| **servidor-ia** (`servicios/servidor-ia`) | solicitudes **enteras** entre nodos, con relevo si uno cae, y varios modelos a la vez | propios, de un grupo o públicos |

Magnitude no reparte entre máquinas y llama.cpp no trae los expertos del disco tan bien: se complementan.

## 2. Cómo se decide (`src/lib/recursos-ia/reparto.ts`, puro)

Se prueba en este orden y se queda con lo primero que cabe y va a una velocidad útil:

1. **Entero** en un nodo. La red solo cuesta una ida y vuelta por solicitud, no por palabra.
2. **Memoria y disco** de un nodo con Magnitude: solo modelos de expertos (MoE) y con un SSD de 500 MB/s o más. Un
   modelo denso leería todo el archivo en cada palabra.
3. **Repartido** entre los menos nodos propios posibles (como mucho cuatro), contando la latencia de cada salto.
4. Si nada vale, se dice por qué en cada nodo. Nunca se promete lo que no cabe.

La memoria que presta un nodo es `libre × 0,9 − 0,3 GB`. Las sugerencias por entidad (`sugerirPorEntidad`) van en
orden Astraura, bots, agentes; reutilizan un modelo ya cargado y nunca cuentan dos veces la misma memoria.

## 3. Capas públicas y privadas

- **Privada:** solo nodos de la cuenta.
- **De grupo:** los de la cuenta y los que el grupo presta.
- **Pública:** cualquiera que se ofrezca, y solo con solicitudes que ya son públicas.
- **Los trozos de un modelo solo van a nodos propios**, en cualquier ámbito. El RPC de llama.cpp no tiene contraseña ni
  cifrado, y su propia documentación pide no abrirlo a una red. Por eso escucha en `127.0.0.1` y se llega por túnel.
- Un nodo ajeno que recibe una solicitud entera puede leerla: por eso no recibe nada privado.
- La antena (LoRa) no mueve modelos ni solicitudes de este tipo.

## 4. Cómo se usa

**Poner los motores** en un nodo (sin administrador, versiones fijadas con sha256):

```bash
bash deploy/reparto-ia/instalar-motores.sh              # llama.cpp (60 MB en disco)
bash deploy/reparto-ia/instalar-motores.sh --magnitude  # y Magnitude (165 MB de descarga, 350 MB en disco)
bash deploy/reparto-ia/instalar-motores.sh --estado
```

**Partir un modelo entre nodos propios:** mide la memoria de cada uno, decide las capas, enciende los ayudantes por SSH y
lo apaga todo al cerrar.

```bash
node servicios/servidor-ia/bin/repartir.mjs modelo.gguf --ayudante starseed-maggabox --ver   # solo enseña el reparto
node servicios/servidor-ia/bin/repartir.mjs modelo.gguf --ayudante starseed-maggabox         # lo sirve en 127.0.0.1:8796
```

Sin GPU en el principal, sus capas son las que **no** se descargan: `--tensor-split` solo nombra a los ayudantes y
`--gpu-layers` es la suma de sus capas. Con `--gpu-layers 99` todo el modelo se iría a los ayudantes (medido).

**Repartir solicitudes:** el servidor-ia encuentra solo a los demás nodos y no hay que escribir nada.

```bash
bash scripts/puente/servidor_ia_servicio.sh encender   # macOS y Linux; también «apagar» y «estado»
```

- **Descubrimiento** (`src/vecinos.mjs`): cada `Host starseed-…` de `~/.ssh/config` es un nodo propio, porque se entra con
  su llave. Abre un túnel al `127.0.0.1:4480` de cada uno (y al
  4483, donde se pone solo si el 4480 es de otro programa, como Colibri en el A1); si contesta un servidor-ia entra en el reparto, si se cae sale y
  se reintenta entre 30 s y 10 min. `STARSEED_SERVIDOR_IA_VECINOS=0` lo apaga. `~/.starseed/servidor-ia-pares.json` sigue
  valiendo para nodos que no van por SSH.
- **Modelos de cada nodo** (`src/motor-propio.mjs`): los `.gguf` de `~/.starseed/motores-ia/modelos` se sirven solos en
  `127.0.0.1:8798`, si ocupan como mucho el 60 % de la memoria total. Uno cargado a la vez, y a los cinco minutos sin uso
  suelta la memoria.
- **Teléfonos y demás neuronas:** en cuanto el servidor-ia contesta, esa neurona lo ofrece a las otras de la cuenta por la
  malla del navegador (`ia-por-malla.ts`).

Astraura los usa con la fuente «Tus nodos (reparto StarSeed)»: `starseed/auto` manda cada solicitud al nodo libre más
capaz y `starseed/conjunto` pregunta a dos o tres modelos de familias distintas y el más capaz une las respuestas.

Con `auto`, si un nodo no empieza a contestar en 30 s la solicitud pasa a otro, y ese nodo queda para el final durante 15
minutos.

**Llamarlo desde el navegador:** solo la app de StarSeed OS (esta máquina, la app instalada y la web oficial) y los
orígenes de `STARSEED_SERVIDOR_IA_ORIGENES`. A cualquier otra página se le contesta 403 antes de tocar un modelo.

**Capa pública** (decisión de Maggasukha, 22-12: personas con cuenta de StarSeed). Ofrecer está apagado de fábrica.

1. El interruptor de la pantalla escribe `~/.starseed/servidor-ia-publico.json`; el servidor lo relee cada 3 s y abre o
   cierra otra puerta en `127.0.0.1:4482` (`src/publica.mjs`). Límites: `solicitudesDia` (200), `maxTokens` (512) y
   `maxEntradaKb` (32). Solo conversa con los modelos de ESE nodo, una solicitud a la vez, cede si el dueño está usando la
   IA, no acepta herramientas ni elegir modelo y no guarda lo que se pregunta.
2. `src/lib/network/ia-publica.ts` presenta a las dos personas con las funciones `ia_publica_*` de Supabase
   (`20261224010000_ia_publica.sql`): exigen sesión, ponen el tope de 40 preguntas por persona y día y no enseñan a nadie la
   cuenta del otro. Las tablas están cerradas; solo guardan de paso los datos de conexión, que se vacían al usarse.
3. La pregunta y la respuesta van por WebRTC, directas y cifradas entre los dos aparatos. **Nunca pasan por la base de
   datos.** Quien atiende puede leer la pregunta y cada parte puede ver la dirección de internet de la otra: se avisa a las
   dos en la pantalla.

No entra sola en el enrutador de Astraura: una conversación privada no debe acabar en el nodo de otra persona sin que se
elija. El nodo se ofrece mientras StarSeed OS esté abierto en él, fuera de `/genesis`, donde la malla no se monta.

**Almacén de modelos:** los que no caben o no se usan en un nodo se guardan en la Maggabox, en
`~/StarSeed-almacen/modelos-ia/`, con su huella sha256 al lado (Maggasukha, 22-12). Es almacén, no motor: por internet no se
puede ejecutar un modelo desde otro disco a una velocidad útil.

**En la pantalla:** `/agent?tab=recursos-ia` → «Reparto entre nodos». Donde el OS corre en el propio nodo, ahí mismo se
enciende y apaga el servidor-ia, se ve qué nodos contestan y se parte un modelo entre nodos (`/api/mando/reparto-ia`).

## 5. Qué corre dónde

| Aparato | llama.cpp | Magnitude |
|---|---|---|
| Linux x86-64 y ARM64 | sí | glibc 2.35 o posterior; en x86, procesador v2 |
| Mac con chip de Apple | sí | macOS 15 o posterior |
| Windows x64 | con su paquete oficial (el guion aún no lo cubre) | sí, con su instalador |
| Teléfonos y tabletas | no como nodo de reparto | no |

Los teléfonos usan la IA de los demás nodos por la malla (`src/lib/network/ia-por-malla.ts`).

## 6. Medido

22 de diciembre de 2026, con Qwen3-1.7B Q4_K_M (1,03 GiB) y llama.cpp b13597.

| Prueba | Resultado |
|---|---|
| Modelo entero en la Maggabox (solo CPU, 2 hilos) | 21,6 tokens/s de lectura y **9,17 tokens/s de escritura** |
| `repartir.mjs` con un ayudante simulado en el mismo ordenador | mide, reparte 3 de 14 capas, contesta por `/v1/chat/completions` y lo apaga todo al cerrar; listo en 3 s |
| Maggabox y A1 (10 capas en el A1, por túnel SSH a través de la Mac y de internet) | funciona: 7,60 tokens/s de lectura y **0,99 tokens/s de escritura**; la primera carga tardó unos 14 minutos (~0,5 GB a 0,6 MB/s) |

**Lo que enseña:** por internet, repartido va unas nueve veces más despacio que entero: cada palabra cruza la red y las capas tardan en llegar. Sirve para abrir un modelo que
no cabe en un solo nodo, no para ir más deprisa, y conviene en la red local. Con más de 20 GB libres en el ayudante se
enciende su caché (`-c`) y el segundo arranque no vuelve a enviar las capas.

Magnitude 0.3.48 arranca y mide el equipo en un contenedor limpio de Linux. En la Maggabox está instalado, pero su
servicio no llegó a contestar en 100 s con 300 a 800 MB de RAM libres: ahí conviene llama.cpp con un modelo pequeño.

**Reparto de solicitudes desde la Mac**, con el servidor encendido en los tres nodos: encontró sola la Maggabox y el A1. La
Maggabox contestó en 44,5 s partiendo de apagada. El modelo de 7B del A1 no contestó en 150 s; por eso `auto` tiene límite de
espera y relevo.

Con el límite en 30 s, la primera respuesta de `auto` tardó 31,3 s (relevo incluido) y la segunda 1,9 s, las dos con
`qwen2.5:0.5b` de la Mac.

**Migración `20261224010000_ia_publica.sql`:** aplicada en producción el 22-12 con el sí de Maggasukha. Comprobada allí con dos
cuentas en una transacción deshecha; sin sesión no se puede llamar a las funciones ni leer las tablas.

**Capa pública**, en un contenedor con dos navegadores Chromium, dos cuentas, PostgreSQL 16 y un motor de mentira: la
pregunta llegó y volvió por WebRTC en 5,2 s y la base de datos no la vio. El cupo del nodo, no preguntarse a sí misma y
apagar funcionan. Entre dos casas distintas no está probado.

## 7. Versiones liberadas y capas ligeras (REP1222F)

Decidido por Maggasukha el 22-12: junto a cada modelo descargado se sugiere su última versión liberada («abliterated»),
preferida en sus nodos, capas privadas y agentes, siempre configurable. **La IA pública usa solo modelos oficiales.** Sus
modelos fusionados propios, libres pero seguros, se diseñarán más adelante.

- **Buscar** (`src/lib/astraura/modelos/liberados.ts`): Hugging Face, una vez al día. Solo pasa lo que declara UNA base que
  es exactamente el mismo modelo, seguida hasta la cuenta oficial del editor; con licencia, sin puerta de acceso y con
  sha256. Un destilado o una mezcla no pasan. Quien libera y quien empaqueta están en listas cerradas.
- **Sugerir** (`panel-liberados.tsx`): nunca se descarga nada solo. Se copia la orden y la persona la ejecuta.
- **Preferir:** en `starseed/auto` una liberada cuenta como el doble de capaz, así que gana a las oficiales parecidas. Se
  apaga con la casilla de la tarjeta (`~/.starseed/servidor-ia-preferencias.json`). Si no sabe usar herramientas,
  contesta la siguiente.
- **Solo oficiales:** la puerta pública (siempre, sin interruptor) y toda solicitud con `x-starseed-ambito: publica` o
  `compartida`. Un nodo que solo tenga liberadas dice que no está libre.
- **Límite honesto:** quitar los rechazos no hace más seguro a un modelo y puede empeorarlo; nadie ha medido estas
  versiones. Los permisos y las confirmaciones de los agentes no cambian.
- **Capas ligeras:** `starseed/ligero` empieza por el más pequeño que conversa (BitNet, Bonsai…) y lo usan las respuestas
  rápidas. `capasLigeras` dice qué cabe en cada nodo: Needle elige la herramienta, Bonsai contesta lo sencillo y BitNet
  piensa un poco más. Needle no conversa: no pasa por `/v1/chat/completions`, sigue en su puerta de decisiones.

## 8. Decisiones rápidas: qué herramienta pide la persona (REP1222G)

`src/lib/astraura/herramientas/elegir.ts` decide antes de llamar al modelo grande, por capas:

1. **Regla** (0 ms): la frase nombra una sola herramienta, o una con bastante más claridad que las demás.
2. **Needle y Laya a la vez**, como mucho 1,5 s: vale si coinciden; si discrepan, manda Laya con confianza de 0,6 o más.
3. **El modelo grande**, con una lista de cinco como mucho en vez de todo el catálogo.

- Entran las secciones del OS, el control remoto, los envíos y antenas de la malla, toda la Librería y las secciones de
  MetaGenesis. Lo nuevo que se registre en esas listas entra solo.
- **Solo sugiere.** La acción la emite Astraura y conserva sus permisos. `controlar_neurona` abre el control del aparato
  que se nombra; el otro aparato decide si lo permite.
- Astraura no elige antena: eso es del elector de caminos (`architecture/autoenrutamiento-directo-primero.md`).
- **Laya desde cualquier nodo propio:** `/v1/systemone` pregunta a la Laya de la neurona y, si no está o no tiene memoria, a
  la de otro nodo de la persona. Nunca a un nodo ajeno. El navegador entra por aquí: el puerto 4470 no admite páginas.
- Se apaga con «Selección automática de herramientas», en los ajustes de inteligencia.

Medido el 22-12: Laya tarda de 1,6 a 2,4 s en la Mac y en el A1 con carga, así que a veces no llega a los 1,5 s y decide la
lista corta. `starseed/ligero` contesta en 5 a 8 s con el modelo ya cargado en el A1 y en 70 a 90 s la primera vez.

## 9. Lo que falta

- Que la Maggabox llegue a los demás nodos: no tiene llave SSH hacia ellos, así que hoy no puede usar su Laya ni sus modelos.
- El BitNet del A1 pide una clave que este servidor no tiene: se lista, pero la solicitud pasa al siguiente modelo.
- Probar la IA pública entre dos aparatos reales de cuentas y redes distintas.
- Que un nodo sin pantalla (la Maggabox, el A1) pueda ofrecerse sin tener StarSeed OS abierto.
- Las dos USB 3.2 de 128 GB, cuando lleguen: sumarlas como almacén de modelos.
- El guion para Windows.
