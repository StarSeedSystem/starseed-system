# DataSlayerMedia → internet multicapa de StarSeed OS · contrato DSM1222

Petición de Maggasukha (22-12): investigar el canal [DataSlayerMedia](https://www.youtube.com/@DataSlayerMedia), sus
programas, repos y enlaces, y usar lo que sirva, mejorado y adaptado a la compatibilidad universal de StarSeed OS.

## 1. Qué propone el canal

Un internet que pertenece a quien lo usa: radios abiertas (HaLow y LoRa) sobre Raspberry Pi y OpenWrt, una capa común
cifrada (Reticulum) que pasa por cualquier medio, un portal para compartir la conexión propia y puentes de larga
distancia (onda corta, satélite, drones y cometas).

## 2. Decisiones

| Del canal | En StarSeed | Por qué |
|---|---|---|
| Reticulum por medio de Personal RNS (MIT o Apache-2.0) | **Usar** como motor del conector `reticulum` | Corre en navegador y en Node; medido abajo |
| RNode HaLow, microReticulum | **Usar** como nodos de relevo externos | Placas baratas; MIT y Apache-2.0 |
| Haven y OpenMANET | **Usar** como equipo externo | Dan internet normal; el OS los ve como red local. OpenMANET es GPL-3.0: solo su interfaz de red |
| Portal MeshLink con velocidad gratuita | **Adaptar**: ya lo cubre INT1222 | Sin pagos ni cuentas. Falta avisar de que la compañía puede prohibir compartir |
| Vista de relevos, puntos de estado y apagado de lo que falla (Crosstalk) | **Adaptar** en la Red Mesh | El apagado ya está en el conector |
| Una app y una dirección para entrar | **Adaptar** con QR de la dirección Reticulum | Quita la barrera de entrada |
| Voz por pulsación (Haven) | **Adaptar** como mensaje de voz corto | Funciona con enlaces que no aguantan una llamada |
| Onda corta e Iridium | **Adaptar** con permiso expreso | Norma y coste, §4 |
| Llamadas que siguen sin internet | **Ya está**, y mejor | El OS también las *inicia* sin internet (`emparejar-sin-internet.ts`) |
| `meshlink-wifi-gateway` | **Descartar** | Sin licencia y con contraseña de fábrica |
| Reventa por defecto, tokens, enfoque militar | **Descartar** | Contrarios a los principios de StarSeed |

Reticulum en Python no se copia ni se enlaza (su licencia no es libre; decisión del 08-11). Sigue el lector propio de
cabeceras (`reticulum-paquete.ts`) para diagnóstico y serie.

## 3. Lo hecho en esta rama

- `conectores/motor-reticulum.ts` · forma del motor (inyectado, sin dependencia nueva) y trama StarSeed.
- `conectores/conector-reticulum.ts` · `ConectorMedio` apagado de fábrica. El anuncio no lleva nombre, cuenta ni
  aparato; solo enseña como enlace a direcciones emparejadas; hasta 383 B en un paquete y lo demás como recurso (tope
  256 KiB); pregunta la ruta si no la conoce; un nodo que falla tres veces se apaga y dice por qué.
- La dirección de vuelta de una trama la declara quien envía: **no autentica**. Sirve para contestar, nunca para dar permisos.
- `conectores/norma-medio.ts` y fichas `halow`, `hf`, `satelite`.
- Biblioteca: `config/repos-libreria-1222.json` (8 fichas, ninguna preinstalada).

Medido el 22-12 con `personal-rns` 0.3.7, en un contenedor y **sin ninguna antena**:

| Prueba | Resultado |
|---|---|
| Dos conectores en Chrome → WebSocket → nodo de tránsito | Texto de ida y vuelta (51 ms) y 60 kB (201 ms), dos saltos |
| 383 B y 384 B en un paquete | Pasa el primero, el segundo se rechaza |
| A través de Reticulum oficial 1.5.4 | Paquete entregado, dos saltos |
| A través de Reticulum oficial 1.6.2 | **Sin confirmar**: no apareció la ruta y el control tampoco fue concluyente |

## 4. Reglas de radio

- **Radioaficionado:** licencia obligatoria y prohibido cifrar. Solo datos públicos, en claro y con permiso para ese envío.
- **Satélite:** cada mensaje se paga. Nunca sin permiso para ese envío, aunque sea la única vía.
- **HaLow y LoRa:** la banda depende del país. El OS no elige frecuencia sin saber la región.
- **Compartir internet:** la compañía puede prohibirlo; se avisa. StarSeed no revende.

## 5. Encargos (cola DSM1222)

| Id | Qué | Depende |
|---|---|---|
| DSM1222A | Instalar el motor Reticulum y cargarlo solo cuando se use | hecha |
| DSM1222B | Ajustes de la red Reticulum, apagada de fábrica | · |
| DSM1222C | Direcciones Reticulum emparejadas y código QR | · |
| DSM1222D | Arrancar el conector Reticulum cuando la persona lo encienda | B, C |
| DSM1222E | Tarjeta «Red Reticulum» en Conexiones | D |
| DSM1222F | Nodo de relevo Reticulum para los servidores propios | · |
| DSM1222G | Comprobar la compatibilidad con las versiones nuevas de Reticulum | F |
| DSM1222H | HaLow, onda corta y satélite en los protocolos universales | · |
| DSM1222I | Permiso de radioaficionado y satélite para un solo envío | H |
| DSM1222J | Ver qué nodos solo hacen de relevo y cómo está el camino | · |
| DSM1222K | Voz por pulsación para enlaces lentos | · |
| DSM1222L | Avisar antes de compartir internet | · |

**DSM1222A está hecha (22-12, la dirección):** `personal-rns` 0.3.7 exacto y `src/lib/malla/reticulum/cargar-motor.ts`, que trae
el motor a demanda. El cargador propio del paquete no funciona con webpack (calcula la dirección al ejecutarse), así que se
importa su `.wasm` por la ruta y se le entrega iniciado. Las demás tareas ya no dependen de ella.

**DSM1222I, dónde se pide el permiso:** en el chat de una neurona (`hilo-neurona.tsx`), cuando un mensaje que acaba de escribir
la persona se queda sin camino y hay un conector registrado con `norma`. Nunca en los reintentos. Un chat es privado: exige que
el enlace declare cifrado y que el mensaje quepa, así que la onda corta no se ofrece ahí. Hoy ningún conector registra `hf` ni
`satelite`: hasta que exista uno, el diálogo no aparece. Ese conector debe pasar lo que reciba a `despacharTextoTransporte`.

## 6. Límites de esta investigación

- El canal tiene 257 vídeos. Se leyeron las descripciones de los 50 largos más recientes y la transcripción de 6 (la de
  «This Hotspot Pays for Itself», a medias); los demás, solo por título.
- Alcances y velocidades de radio son los que cuenta el autor. Ninguno se midió aquí.
- Personal RNS es joven y su equipo no documenta cómo se escribió respecto al código de referencia: revisarlo antes de
  preinstalarlo.

Vídeos leídos enteros: [router de 240 $](https://www.youtube.com/watch?v=Klx1qc6Trac) ·
[internet abierto](https://www.youtube.com/watch?v=5vbl5FL-nsI) · [ser tu propia compañía](https://www.youtube.com/watch?v=V3kZwsysuqQ) ·
[FaceTime sin internet](https://www.youtube.com/watch?v=0b1XL91-q48) · [internet reinventado](https://www.youtube.com/watch?v=XTnYVh7K6xQ).
