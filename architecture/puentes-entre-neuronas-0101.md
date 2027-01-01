# Puentes entre neuronas: cualquier nodo sirve, el A1 es uno más (PUE0101)

Pedido de Maggasukha (2027-01-01): usar todas las neuronas como servidor aunque cambien de red, de forma automática y sin
depender del A1. «Cualquier nodo con conexión fija podría servir como el A1 (como la Maggabox, aunque si es menos estable se
podrían preferir quizá otras, relativamente)».

Se apoya en el relevo de `red-sin-dependencias.md` §14 y en `servicios/nodo-encuentro`. No crea otro sistema de puentes.

## 1 · Orden de los caminos

1. **Directo** (misma red, Bluetooth, o internet de aparato a aparato). Gana siempre.
2. **Otra neurona o nodo que alcance a los dos.** Lleva datos sellados que no puede leer.
3. **El A1**, como un nodo más. Si se apaga, se sigue por los otros.

| Qué viaja | Hoy | Falta |
|---|---|---|
| Mensajes y archivos entre neuronas de una cuenta | Relevo por cualquiera de ellas, sin el A1 | Verlo entre redes distintas en aparatos reales |
| Llamadas, vídeo y control remoto | Solo directo: producción responde `fuente: stun`, sin puente | Parte 2 (§4) |
| Encontrarse al cambiar de red | Supabase hace de punto de encuentro | Nodos de encuentro propios como segunda vía |

## 2 · Parte 1: elegir el puente por su estabilidad (PUE0101A · hecho en código)

`src/lib/malla/relevo/estabilidad.ts` (puro), usado por `ruta.ts`, `motor.ts` y `real.ts`.

- Cada neurona apunta cuánto tiempo estuvo conectada cada vecina de la cuenta y cuándo se cortó. Se guarda en el aparato.
- **Peso**: 1 si lleva más de una hora conectada en total y sin cortes; 1,15 si aún no está probada; +0,25 por corte reciente,
  con tope de 3. Un corte pierde la mitad de su peso cada 6 horas.
- Entre puentes se compara `coste × peso`, con la histéresis del 25 % de siempre. Es una preferencia: un puente inestable pero
  mucho más rápido, o el único, se usa. `costeMs` sigue siendo el tiempo real.
- **No cuenta como corte** lo que seguramente es mío: caen varias a la vez, me quedo sin ninguna, estuve suspendida, o la vecina
  vuelve antes de 10 s.
- Registro: `corte <vecina> estabilidad=x…` y `estabilidad=x…` al final de las líneas `ruta`.

Límites: en una cadena de varios relevos solo pesa el primero, el único que este aparato mide. Con una sola vecina no se
distingue quién se cortó, así que no se le achaca.

## 3 · ¿Puede este aparato ser puente para otras redes?

`node servicios/nodo-encuentro/alcance.mjs`: una línea JSON, sin direcciones completas. Solo mira; no abre puertos.

| `puente` | Significa |
|---|---|
| `no` | Hay otro router por encima, o no hay internet: no se puede entrar desde fuera |
| `abriendo-puerto` | El router tiene dirección pública: se podría, abriendo un puerto |
| `probable` | El aparato tiene dirección pública |
| `por-comprobar` | El router no contesta: hay que probarlo desde fuera |

Medido el 2027-01-01: Mac (fuera de casa) `abriendo-puerto`; Maggabox `no`; A1 `por-comprobar` (Oracle da la dirección pública
por fuera del aparato). Las tres dan `directa: facil`. La Maggabox sí vale de relevo (§2), porque abre ella los enlaces.

## 4 · Parte 2: puente para llamadas, vídeo y control remoto (pendiente de la palabra de Maggasukha)

- Un TURN de `servicios/nodo-encuentro` en cada nodo al que se pueda entrar desde fuera. El tráfico va cifrado de punta a punta
  (DTLS): el puente no lo lee.
- La app recibe varios puentes a la vez y WebRTC usa el que funcione; directo primero. Así ninguno es imprescindible.
- Exige abrir puertos en ese nodo. Hoy el único candidato comprobado a medias es el A1.
