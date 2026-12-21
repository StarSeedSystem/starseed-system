# Laboratorio de pruebas de la malla en StarSeed OS (LAB1220)

Fecha: 20-12-2026, 23:58 UTC. Autor: Claude (hilo Mac). Base: main de la Mac (d65ad09fc6), app 0.6.1-prueba.88.

## 1. Lo que se probó hoy desde los backends

| Prueba | Resultado | Lectura |
|---|---|---|
| Mensaje Mac → Maggaphone (auto) | ok, con acuse | La malla eligió sola; Maggaphone ya tiene su id real (2f497ab2) en el banco. |
| Archivo Mac → Maggaphone (auto y cuenta) | parcial | Se envía, pero el aparato que recibe no devuelve la huella del archivo. |
| Mensaje Mac → Maggaphone (cuenta) | parcial | Llegó, pero por auto y no por la cuenta: el banco no puede forzar el carril. |
| Mensaje y archivo Mac → Maggabox / Maggaboard (auto) | ok | Ya estaban en verde. |
| 30 pruebas de carril fijo (lan-tcp, ble-gatt, ble-l2cap) | sin dato | La app solo acepta «auto» y «cuenta» en las órdenes (`carrilDisponible`, src/lib/banco-llamadas/app.ts:200). |
| 12 pruebas «rele» y «par» | piden pasos a mano | Piden quitar el camino directo o cambiar de red: hoy no hay forma de hacerlo por software. |

Lo que sí se ve vivo en los registros: la tabla de relevo de la tableta anuncia que llega a Maggaphone, a la Mac y a Maggabox («Maggaboard releva alcanza=Maggaphone(nativo), 62d50afc(nativo), Maggabox(nativo)…»), y Maggaphone mantiene a la vez un enlace Bluetooth con la Mac (b1) y otro con la tableta (b3). La topología para probar el multisalto ya existe; lo que falta es poder forzarla desde una prueba.

## 2. Qué ya existe en el código y se aprovecha

- `src/lib/malla/relevo/` (REL1111I): relevo de una neurona por otra de la misma cuenta, con sobre sellado de punta a punta, acuse sellado, reintento por otra ruta, trozos de archivo de 6 KiB por Bluetooth. Hoy: un solo relevo y `MAX_SALTOS = 2`.
- `src/lib/malla/cristal/` (rutas, recocido, salida-internet, ancho-banda): rutas por teselas y salida a internet.
- `src/lib/malla/puerta/` (servicio, túnel, política, cupo): internet compartido por una puerta, con permisos «permitir / denegar / siempre / nunca».
- `src/lib/malla/elector-caminos.ts`: fragmentación de vídeo por varios carriles a la vez.
- `src/lib/mensajeria/medios/`: preferencias por chat con modo «elegidos», que ya sabe limitar los medios de un envío.
- `src/lib/banco-llamadas/ordenes-malla.ts`: órdenes de prueba (mensaje, archivo, llamada) con vía, resultado y línea en `enlaces.log`.
- `src/lib/malla/__tests__/banco-simulacion-*` (SIM1220): topologías, medios, relevo por capas, tiempo real, todo simulado.
- `scripts/puente/pruebas_malla.py` y el catálogo de 767 pruebas: el conductor desde la Mac.

## 3. Lo que falta para probar todo sin pasos a mano

1. **Forzar el carril por orden.** Que cada orden lleve un plan de medios propio (sin tocar las preferencias del usuario) y que `carrilDisponible` diga la verdad según los enlaces vivos con ese destino, en vez de aceptar solo «auto» y «cuenta».
2. **Forzar la ruta por otra neurona.** Opción de prueba en el motor de relevo: vetar el camino directo y elegir el relevo («por Maggaboard», «por Maggabox»), con caducidad y solo para órdenes firmadas por la cuenta. Así «que no haya camino directo» deja de ser un paso a mano.
3. **Multisalto real.** Pasar de un relevo a N saltos (fase 2 del relevo) con tope y sin bucles, y que el resultado diga la ruta entera: saltos, carril de cada tramo, latencia por tramo.
4. **Acuse con métricas desde el destino.** El aparato que recibe devuelve la huella SHA-256 del archivo, la vía por la que llegó y los tiempos. Esto convierte en verde o rojo todas las F3 que hoy quedan «parcial».
5. **Fragmentación cifrada verificable.** Modo testigo en cada relevo: anota solo tamaño y huella de cada trozo sellado, nunca el contenido. La prueba comprueba tres cosas: que el relevo no pudo abrirlo (no tiene la clave), que el destino recompone la misma huella y que no hubo trozos repetidos ni perdidos.
6. **Internet compartido medido.** Una neurona sin internet pide una URL de prueba por la puerta de otra (por Bluetooth, Wi-Fi directo o LAN). Se mide caudal, latencia y bytes, y que la política y el cupo se respeten. También en cadena: A sin internet → B relevo → C con internet.
7. **Capas pública y privada.** La misma prueba en la capa privada (cuenta, cifrado obligatorio, SIM1217C) y en la pública (nodos públicos y aparatos de otras cuentas, siempre en contenedor aislado y con el permiso del dueño del aparato, regla del 14-11). Para la capa pública hace falta una segunda cuenta de prueba o un nodo público de prueba.
8. **La orden viaja por la malla.** Hoy el buzón de órdenes es un archivo en la Mac. La orden de prueba debe ser un mensaje de control firmado que cualquier neurona o nodo con permiso pueda lanzar y recibir, para que cualquier aparato pueda dirigir una prueba hacia cualquier otro.

## 4. El diseño propuesto: una sola «orden de prueba universal»

Una prueba es un JSON que se ejecuta igual en el banco simulado (SIM1220) y en los aparatos reales:

```json
{
  "id": "LAB-…", "firma": "cuenta", "caduca": "2026-12-21T02:00Z",
  "origen": "neurona|nodo", "destino": "neurona|nodo|url",
  "ruta": { "via": "auto|lan-tcp|ble-gatt|ble-l2cap|wifi-direct|wifi-aware|cuenta|rele",
            "relevos": ["Maggaboard"], "vetar": ["directo"], "capa": "privada|publica|cuenta" },
  "carga": { "tipo": "mensaje|archivo|llamada|video|control|internet", "bytes": 1048576, "duracionS": 60,
             "fragmentos": "auto|N", "cifrado": "obligatorio" },
  "criterios": { "acuse": true, "huellaIgual": true, "latenciaMaxMs": 800, "kbpsMin": 100, "sinDuplicados": true },
  "condiciones": ["sin-internet-en:origen"]
}
```

El resultado vuelve por la malla con la ruta real (saltos y carril de cada tramo), las métricas y la huella. Las condiciones que solo puede cumplir una persona, como apagar el router, quedan marcadas como «paso a mano». Todas las demás las cumple la propia orden: vetar el directo, fijar el carril, elegir el relevo.

**Generador de pruebas.** Toma la topología real (el radar y la tabla de relevo) y crea la matriz de pruebas: cada pareja, por cada carril vivo y por cada relevo posible, con cada carga. Se lanza a mano («probar todo») o por tarea programada (por ejemplo, de madrugada y sin ronda abierta). Cada resultado alimenta el catálogo, el radar (calidad medida de cada enlace) y MetaGenesis, que encarga solo los fallos.

**Sección «Pruebas» en StarSeed OS** (MetaGenesis o Señales): elegir origen, destino, ruta y carga, o «probar todo». Ver el avance en vivo y el mapa de la ruta. Historial y comparación entre versiones. Permisos: las neuronas de la cuenta, sin preguntar; las de otras cuentas y los nodos públicos, solo con el consentimiento del dueño y en contenedor.

**Seguridad.** Las órdenes van firmadas por la cuenta, caducan, tienen tope de frecuencia y de bytes, y nunca abren la sesión personal de un aparato de otra cuenta. El modo testigo nunca guarda contenido.

## 5. Encargos a MetaGenesis (cola `cola-lab1220-pruebas.json`)

- **LAB1220A** · Forzar carril y ruta en las órdenes (plan de medios por orden, `carrilDisponible` real, vetar directo y relevo elegido).
- **LAB1220B** · Acuse con métricas desde el destino (huella, vía, tiempos) → cierra las F3 «parcial».
- **LAB1220C** · Multisalto de N saltos (fase 2 del relevo) con la ruta completa en el resultado.
- **LAB1220D** · Prueba de internet compartido por puerta, directa y en cadena, con métricas y política.
- **LAB1220E** · Fragmentación cifrada verificable (modo testigo en relevos y en el reparto multicarril).
- **LAB1220F** · Orden de prueba universal firmada que viaja por la malla y se ejecuta igual en el simulador y en los aparatos.
- **LAB1220G** · Generador de matriz desde la topología real, tarea programada y sección «Pruebas» en StarSeed OS.

Orden sugerido: A y B primero, porque con ellas el banco ya puede probar hoy los carriles fijos y el relevo por la tableta sin pasos a mano. Luego F y C, y después D, E y G.
