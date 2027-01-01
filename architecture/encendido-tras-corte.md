# Encenderse solo tras un corte de luz (ENC1222A · 2026-12-22)

Petición de Maggasukha: que un nodo de cualquier sistema, al volver la corriente, se encienda sin pulsar el botón y
abra StarSeed OS con su configuración completa. Son **cuatro eslabones** y basta que falle uno: la **placa** arranca →
el **sistema** no se queda esperando (disco, menú) → la **sesión** entra sola → **StarSeed OS** se abre a la vista.

| Equipo | Placa | Sesión y app | Lo que hace la app |
|---|---|---|---|
| Mac con Intel y Linux (Maggabox, HM65; también HM77) | bit AFTERG3_EN | LightDM/GDM/SDDM + autostart | todo, con un diálogo de administrador |
| PC con Linux | BIOS «Restore on AC Power Loss» | igual | todo menos la BIOS, que es a mano |
| Mac de sobremesa | `pmset -a autorestart 1` | FileVault y entrada automática las decide la persona | la placa |
| Mac portátil | batería; los de chip Apple arrancan al conectarlos | con FileVault pide la contraseña | informa |
| PC con Windows | BIOS | Opciones de inicio de sesión | informa |
| Android | batería; ninguna app puede encenderlo | tras el PIN si lo hay | abre StarSeed OS al encender |

## De fábrica en todos los nodos (Maggasukha, 22-12)
Público o privado, todo aparato con StarSeed OS es un nodo y esto va **puesto por predeterminado y configurable**:
- **Abrirse a la vista al encender:** encendido de fábrica en todos los sistemas (`abrir` de `segundo-plano.json`).
- **Encenderse al volver la corriente:** entra como `encendido` en el registro de permisos (versión 4): el asistente lo
  pide solo en Linux y en los Mac de sobremesa, también una vez a quien actualiza. Cambia la placa y la entrada en la
  sesión, así que ningún sistema deja hacerlo sin la contraseña de administrador de esa persona; si dice que no, no se
  vuelve a preguntar solo.
- Los dos interruptores están en Permisos de tu neurona. Los servidores en la nube los enciende su proveedor.

## Reglas
- **La placa solo se toca en chipsets comprobados** (`8086:1c49`, `8086:1e57`, fabricante Apple) y **solo el bit 0** del
  registro `0xA4` del puente LPC `00:1f.0` (0 = encender). Se relee y, si no quedó, se dice «fallo». Se repite en cada
  arranque y al parar con `starseed-encendido.service`. Añadir un modelo exige haberlo probado desenchufándolo.
- **No se quita FileVault ni se guarda una contraseña** para conseguirlo: se explica y decide la persona.
- La entrada automática deja el equipo abierto a quien lo tenga delante: la app lo dice antes de activarlo.
- `--desactivar` deshace solo lo que puso el guion. Una elección previa de la persona (otra entrada automática) se respeta.
- `fsck.repair=yes` evita que un disco sin cerrar deje el arranque parado en una pregunta.

## Piezas
- `native/src-tauri/recursos/encendido-linux.sh` (`--activar | --desactivar | --estado`; estado en
  `/var/lib/starseed-encendido/estado`). Vale suelto con `sudo`, sin la app.
- `native/src-tauri/src/encendido.rs`; órdenes `encendido_estado`, `encendido_fijar {activo}` y `encendido_abrir {abrir}`, fuera del hilo de la ventana.
- Android: preferencia `abrir` de `segundo-plano.json` y `ArranqueAlEncender.kt`; necesita
  «Mostrar sobre otras apps».
- `src/lib/neurons/encendido.ts` + `src/components/neurona/panel-encendido.tsx`, en Permisos de tu neurona.
- Es **capa nativa**: llega a los aparatos con una compilación, que aprueba Maggasukha.

## Comprobar
`encendido-linux.sh --estado` dice lo configurado. La única prueba que vale es física: desenchufar 30 segundos, volver a
enchufar y no tocar nada. El router y el módem también tienen que volver solos.

Fuentes: [setpci en el Mac mini Server 2011](https://gist.github.com/MrTheFirst/1dab701b2afcf68fec198680d0fd59b4) ·
[Apple 120622](https://support.apple.com/120622) (portátiles con chip Apple) ·
[Apple 125517](https://support.apple.com/en-us/125517) (sobremesa).

## Entrar a un nodo desde cualquier red (RED0101A · 01-01-2027)

Maggasukha: la Maggabox debe funcionar aunque la Mac esté en otra red, igual que el A1; la malla es una vía más cuando
está disponible. Hasta hoy los scripts solo la buscaban por su nombre de red local (`starseed-nodo-1.local`): al
cambiar la Mac de red parecía apagada, aunque su señal seguía llegando al A1.

- **Antes de decir que un nodo está apagado**, mirar su última señal en la puerta de datos del A1 (`nodos_mg`).
- `deploy/nodo/entrar-desde-cualquier-red.sh <equipo ssh> <nombre en su red> <puerto 22xx>`: el nodo abre una conexión
  de salida hacia el A1 y la mantiene; no se abre nada en su router ni en internet. Se lanza una vez con el nodo
  alcanzable: `… starseed-maggabox starseed-nodo-1.local 2223`. `--quitar` lo deshace.
- `deploy/nodo/via-nodo.sh`: la Mac prueba la red local (2 s) y, si no contesta, va por el A1. Vale para todos los
  scripts que ya usan ese nombre, sin cambiarlos.
- La llave del nodo en el A1 solo sirve para ese puerto interno: sin consola, sin órdenes y sin salida a otros sitios.

## Reabrirse sola si se cae (VIG0101A · 2027-01-01)

Abrirse al encender no bastaba: el 27-12 la app de la Maggabox desapareció a las 19:50 y nadie la reabrió hasta el 01-01.
`deploy/nodo/vigia-app.py` ocupa el sitio de la app en el arranque automático y en el menú, y la reabre **solo si se cae**
(señal del sistema o salida distinta de 0). «Salir del todo» la deja cerrada; al actualizarse, sigue a la copia nueva. Si
cae 5 veces en 10 minutos, espera 10. Registro en el nodo: `~/.starseed/vigia-app.log`.
Poner o quitar, desde la Mac: `bash deploy/nodo/instalar-vigia-app.sh <nodo> [--quitar]`. No pide administrador.
