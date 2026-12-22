# Nodo de relevo Reticulum

Un programa que pasa mensajes cifrados entre aparatos que no se ven entre sí: unos entran por WebSocket (la
vía de los navegadores) y otros por TCP (la vía de otros nodos Reticulum). El nodo no puede leer lo que reenvía.

**Estos archivos no abren puertos ni instalan servicios.** Dónde se enciende y si se abre a la red lo decide
la dirección. Contrato: `architecture/dataslayer-internet-multicapa-1222.md`.

## Encenderlo a mano

Hace falta Node 20 o posterior. En el servidor, copia `nodo-relevo.mjs` y `prueba-nodo.mjs` a una carpeta
propia y, dentro de ella:

```bash
npm init -y && npm install --save-exact personal-rns@0.3.7   # el motor, solo en esta carpeta
node --test prueba-nodo.mjs                                  # debe decir «fail 0»
node nodo-relevo.mjs                                         # Ctrl+C lo apaga bien
```

El motor trae binarios para Linux, macOS y Windows, en ARM y x64. La prueba solo se ha corrido en Linux x64.

## Ajustes (variables de entorno)

| Variable | De fábrica | Qué es |
|---|---|---|
| `STARSEED_RETICULUM_DIRECCION` | `127.0.0.1` | Dónde escucha. De fábrica, solo este aparato |
| `STARSEED_RETICULUM_PUERTO_WS` | `4280` | Puerto WebSocket |
| `STARSEED_RETICULUM_PUERTO_TCP` | `4242` | Puerto TCP |
| `STARSEED_RETICULUM_CARPETA` | `~/.starseed/reticulum` | Identidad y estado |
| `STARSEED_RETICULUM_ESTADO_S` | `30` | Cada cuántos segundos se anota el estado |

## Qué guarda

- `identidad`: la clave privada del nodo, con permisos 600. No se copia, no se sube al repositorio y no se
  comparte entre servidores. Si se borra, el nodo vuelve con otra identidad.
- `estado.json`: si está encendido, conexiones por tipo, número de rutas y bytes. No lleva destinos,
  identidades ni direcciones IP. Las rutas viven solo en memoria y se vuelven a aprender al reiniciar.
  Si `actualizado` es más viejo que un par de intervalos, el nodo no está vivo aunque diga «encendido».

## Si la dirección decide dejarlo fijo

1. **Servicio:** que lo arranque systemd con un usuario sin privilegios, `Restart=on-failure` y `UMask=0077`.
   Si el motor cae, el programa sale con código 1 y el servicio lo vuelve a levantar.
2. **WebSocket hacia fuera:** dejarlo en `127.0.0.1` y publicarlo con el proxy del servidor (Caddy) en `wss://`.
   Una página `https` no puede conectarse a un `ws://` de otro aparato.
3. **TCP hacia fuera:** cambiar `STARSEED_RETICULUM_DIRECCION` abre también el WebSocket. Además hay que abrir
   el puerto en el cortafuegos del servidor y en el del proveedor.
4. **Antes de abrirlo:** el nodo no pide contraseña ni limita el tráfico; cualquiera que llegue al puerto puede
   usarlo de relevo. Conviene poner límites en el proxy o dejarlo dentro de una red privada.

## Límites conocidos

- La prueba usa dos extremos en el mismo aparato, sin antenas. No mide alcance ni velocidad real.
- La compatibilidad con las versiones nuevas de Reticulum oficial es otra tarea (DSM1222G).
