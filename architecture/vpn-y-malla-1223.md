# VPN y malla (VPN1223)

Pedido de Maggasukha (23-12): opciones de VPN configurables sin perder nada de la malla. Diseño completo:
https://claude.ai/artifact/FyjFj8qWPE6GM1nBakMZYz

## Reglas

1. La malla (Bluetooth, red local, Wi-Fi directo, WebRTC) nunca depende de una VPN ni pasa por ella sin que la persona lo pida.
2. Nada en pantalla dice que hay VPN, Tor o cifrado si no hay un programa que lo haga.
3. «No se sabe» se dice; no se convierte en «no hay VPN».

## VPN1223A · Interruptores honestos y aviso de VPN activa

- **Quitado** del editor del tablero (Sistema): los interruptores de VPN, Tor y ZKP, los tres «servidores» y «Sincronizar y
  fusionar». Nadie leía su valor y el botón era una animación. En su sitio, «Red y VPN»: estado real y enlaces a lo que funciona.
- **Seguridad y Navegador** guardan preferencias que no aplica ningún programa. Los textos lo dicen así y llevan a la VPN de verdad.
- **Detección:** `vpnActiva()` en `native/servidor-local/puerta.cjs`, por `POST /__starseed/puerta/vpn` →
  `{ salida: true|false|null, privada: boolean }`. Mira por qué interfaz se llega a una dirección de fuera, no la ruta por
  defecto: WireGuard y OpenVPN la dejan como estaba. Android lo apunta en `red.json` (`vpn`).
- **Aviso:** `src/components/connectivity/aviso-vpn.tsx`, en el Hub de Conexiones, la red de dispositivos, Seguridad,
  el navegador y el tablero.
- **«En tu red»** (`sameNetworkDevices`) ya no se deduce por IP pública si uno de los dos aparatos sale por una VPN.
- La detección necesita una versión nueva de la app; con la anterior o en la web se dice que no se puede saber.

**Límites:** un túnel IPsec de Linux sin interfaz propia se ve como «no hay»; `ppp` (puede ser un módem) queda en «no se sabe».
Probado en Linux con túneles de verdad; en macOS, Windows y Android solo con las salidas de sus programas.

## VPN1223B · La VPN propia (opción 1, aprobada por Maggasukha el 23-12)

Aprobado: la VPN **dentro** de StarSeed OS. **No** aprobado: red privada entre nodos (opción 2). La VPN de todo el aparato (opción 3) la pidió Maggasukha el 24-12, además de esta y siempre opcional: VPN1224A.
Dónde está (pedido suyo): `/senales` › **VPN** (`?ver=vpn`) y Centro de Control (cortina derecha) › **VPN**. Un solo panel:
`src/components/connectivity/panel-vpn.tsx`.

### Piezas

| Pieza | Qué hace |
|---|---|
| `native/vpn-motor/` → `servidor-local/vpn-motor.wasm` | WireGuard (boringtun) y TCP/IP propio (smoltcp) en un `.wasm`, igual en todos los sistemas. Sin interfaz de red ni permisos. Se rehace con `construir.sh`; huella en `vpn-motor.wasm.sha256`. |
| `servidor-local/vpn-tunel.cjs` | Un túnel: relojes, UDP, conexiones como `Duplex`, DNS por dentro, doble salto. |
| `servidor-local/vpn.cjs` | Perfiles, reglas, automático, elección de servidor, nodo propio. Órdenes por `POST /__starseed/puerta/tunel` `{orden}`. |
| `puerta.cjs` › `abrirCamino` | Decide cada conexión del navegador; `abrirSalida`, la del internet prestado. |
| `src/lib/network/vpn-propia.ts` | Estado y órdenes desde la página. |
| `servicio.ts` › `sincronizarProxy` | Dice a la app el puerto del proxy: el mismo de la malla. |

### Cómo decide

Los sitios de StarSeed → la regla más concreta → lo local → lo general. Caminos: `vpn`, `directo`, `malla`, `bloquear`.

- Con la VPN apagada, `abrirCamino` hace lo de siempre: todo por la malla.
- Sin internet propio, lo de la VPN va por la malla o espera (`sinInternet`).
- La puerta de datos propia (A1) no lleva «starseed» en su nombre: la página pone una regla «directo» con su sitio exacto
  (`cuidarPuertaDatos`) y la quita si la persona elige StarSeed por la VPN. Nunca por patrón: cualquiera puede usar un nombre parecido.
- Si la VPN cae, `corte` corta solo lo que iba por ella (`vpn-caida`). StarSeed vuelve a directo **siempre**.
- Lo prestado sale directo de fábrica. Con `prestado: "vpn"`, los nombres también se preguntan por dentro; las concesiones y la
  red privada no cambian, y `resolverSeguro` sigue rechazando destinos internos.
- WebRTC, Bluetooth, red local, faros, `fetch` de la malla y sincronización no pasan por aquí.
- Al apagarse, el proxy sigue 20 s en directo para que el navegador tenga tiempo de soltarlo.

### Si el corte deja sin fondo 3D

Una escena de Spline que no se descarga lanzaba su error al pintar y tumbaba el OS entero (pasa sin internet y con la VPN
cortada). `src/components/ui/limite-spline.tsx` la deja sin escena y reintenta cada minuto.

### Claves

En `~/.starseed/vpn.json` (Android `~/starseed/vpn.json`), permisos 600, solo en ese aparato: no se sincronizan ni vuelven a la
página. El guion del nodo propio lleva la clave **del nodo**, se enseña una vez y no se guarda. `PostUp` y similares se ignoran.

### Un nodo StarSeed con VPN opcional (VPN1223E)

Maggasukha (23-12): el A1 es por ahora un nodo que ofrece VPN opcional. `deploy/oracle/nodo-vpn.sh` lo instala en cualquier
Linux y da de alta o de baja una neurona cada vez (`alta <nombre> <host>`, `baja <nombre>`, `estado`).

- Lo usan las neuronas de Maggasukha y las personas a las que invite (decisión del 23-12). Abrirlo sin invitación no está aprobado:
  lo que hagan sale con la IP de su cuenta de Oracle.
- Quien entra sale a internet y a nada más: ni red privada del nodo, ni servicios internos, ni metadatos de la nube, ni otras
  neuronas, ni correo (puerto 25). Tiene un tope de 40 Mb/s para no quitarle la línea a la puerta de datos: la línea real
  del A1 da unos 50 (medido el 24-12). Se cambia con `STARSEED_VPN_TOPE` y `STARSEED_VPN_TOPE_INVITADOS`, y `nodo-vpn.sh topes` lo
  aplica sin cortar a nadie.
- Usa el WireGuard del núcleo y reglas que se ponen y se quitan con el servicio (`wg-quick@starseed-vpn`). En Oracle hay que
  abrir además el puerto UDP 51820 en `starseed-nsg-a1`.
- La clave de cada neurona se escribe una vez por la salida: va directa al aparato, nunca a un chat, un registro o el repo.
- El A1 está en México: cambia la IP y la ciudad, no el país si se usa desde México.

Medido el 23-12 con el motor de la app .92 de la Mac: 55 ms, 50 Mb/s, IP y ciudad distintas, y cerrado todo lo interno.

### Invitaciones (VPN1223F)

Señales › VPN › «StarSeed A1 · México». Quien lleva el nodo añade cada aparato suyo de un toque, crea invitaciones, aprueba y quita.
Una invitación es un código de un solo uso que caduca a los 7 días y vale para un aparato; solo deja **pedir**: nadie entra sin el sí.

- `servicios/salida-vpn`: proceso aparte de la puerta de datos (si cae, la otra sigue), en 127.0.0.1:8793, publicado por Caddy en
  `datos.<host>/vpn/*` delante de su ruta. Comprueba la sesión de Supabase sin preguntar a nadie, como la puerta.
- No tiene permisos de administración: escribe `altas.txt` y `nodo-vpn.sh sincronizar` (root, al cambiar la lista y cada minuto) la
  vuelve a comprobar línea a línea y aplica solo eso. Quitar a alguien corta en menos de 3 s, también lo que tenía abierto.
- La clave privada nace en el aparato y no sale de él. El código no lleva ninguna dirección: la sesión solo se manda a la puerta oficial.
- Redes: `10.84.0.x` altas a mano, `.1.x` personas invitadas (30 Mb/s entre todas, y ceden ante las neuronas propias), `.2.x`
  aparatos propios añadidos desde la app. Como mucho 20 personas y 20 aparatos propios.
- Quien lleva el nodo ve nombre, correo, tipo de aparato, último uso y cantidad de datos; no los sitios. La persona lo lee antes de pedir.
- Instalar: `sudo nodo-vpn.sh instalar` y `sudo VPN_DUENO=<cuenta> VPN_NOMBRE=… bash servicios/salida-vpn/deploy/instalar.sh`.

Probado el 24-12 en el A1 con cuentas inventadas y el motor de la app .92 (`servicios/salida-vpn/prueba-real`): sin el sí no entra;
con él, conectado en medio segundo, 78 ms y 16 Mb/s, lo interno cerrado; al quitarla deja de salir.

### VPN de todo el aparato (VPN1224A, opción 3)

Señales › VPN › «VPN de todo el aparato» prepara un archivo de WireGuard para la VPN **propia de cada sistema**. Lo enciende y
lo apaga el sistema, no StarSeed OS; por eso funciona desde la web y sin app nueva. `src/lib/network/vpn-sistema.ts` escribe el
archivo (solo claves conocidas: `PostUp` y parecidas no pasan) y `components/connectivity/vpn-sistema.tsx` es la pantalla.

| Sistema | Cómo se enciende | Qué queda fuera de la VPN | Límite del sistema |
|---|---|---|---|
| Android | App WireGuard, por QR; «VPN siempre activada» | StarSeed OS entera, si se elige | Una VPN a la vez. «Bloquear conexiones sin VPN» también corta lo excluido. Si la app excluida no está instalada, no arranca |
| iPhone, iPad | App WireGuard, por QR; luego en Ajustes | Red local y direcciones elegidas | No se puede excluir una app |
| Mac | App WireGuard, por archivo | Red local y direcciones elegidas | Igual que iPhone |
| Windows | App WireGuard, como administrador | Red local y direcciones elegidas | Con la ruta `/0` WireGuard bloquea todo lo demás, también la red local: solo se usa en «Bloqueo total» |
| Linux | NetworkManager, por la orden que da la pantalla | La red local, que tiene su propia ruta, y direcciones elegidas | Sin aplicación aparte |

La exclusión es **por destino**: red local, enlace local, 100.64/10, multidifusión y el propio servidor. Bluetooth y LoRa no usan
IP y no se enteran. Lo que StarSeed OS haga por internet (llamadas lejanas, sincronización) sale por la VPN, salvo en Android.

- Un DNS que vive en una red excluida vuelve a entrar con su dirección exacta.
- Si el servidor no da IPv6, se le pone una dirección muerta y se enruta por el túnel: se corta en vez de escaparse.
- Con el nodo propio se pide un acceso nuevo por aparato. La clave privada nace en la pantalla, se enseña una vez y no se guarda.
- Probado: `wg-quick strip` y la importación en NetworkManager 1.46. Sin probar en un aparato real con ninguno de los sistemas.

En la web y en una app anterior, la persona añade ese archivo a mano en el programa que use. Con la app nueva no hace falta: VPN1224B.

**En la pantalla van juntas (VPN0101A):** primero la de dentro, que dice «Solo dentro de StarSeed OS», y justo debajo «VPN de
todo el aparato». Estaba al final del panel y, con la de dentro encendida, se daba por puesta la de todo el aparato (1-1-2027).
Ya puesta conserva ese mismo nombre a la vista, y «Falta ponerla al día» cuando la app trae un servicio más nuevo (VPN0102A): antes se
titulaba «Todo el aparato por …» y quien buscaba «VPN de todo el aparato» no la encontraba (2-1-2027).

### Integrada en cada sistema, sin apps externas (VPN1224B)

Maggasukha (24-12): «no debería ser necesario instalar apps externas». La VPN de todo el aparato viene **preinstalada** en StarSeed OS y se
pone, enciende, apaga y quita desde Señales › VPN. Necesita una versión nueva de la app, que solo compila con su aprobación.

| Sistema | Quién abre el túnel | Permiso | Va en la app |
|---|---|---|---|
| Android 8+ | `com.wireguard.android:tunnel` (Apache-2.0) dentro de la app, con la VPN propia de Android | El aviso de Android, una vez | `android/VpnAparatoStarSeed.kt`, que añade `vpn_aparato_parche.rs`; trae un botón para los ajustes rápidos |
| Linux | NetworkManager, que ya sabe WireGuard; sale en el menú de red | El que pida el equipo | Nada: órdenes a `nmcli` |
| Windows | El servicio oficial de WireGuard (`tunnel.dll` de wireguard-windows, MIT, y `wireguard.dll`) | Administrador, una vez | `starseed-vpn.exe` y las dos bibliotecas |
| Mac | Un servicio del sistema con `utun` y boringtun (BSD-3) | Contraseña de administrador, una vez | `starseed-vpn` |
| iPhone, iPad | No se puede: Apple solo lo permite con cuenta de desarrollador de pago | | La pantalla lo dice y deja el archivo o el QR |

En Mac **no** hace falta la firma de pago: esa la pide Network Extension, no un servicio con `utun`.

**Piezas**

- `native/src-tauri/src/vpn_aparato.rs`: siete órdenes `vpn_aparato_*`. Poner una VPN decide por dónde sale todo el internet del aparato, así
  que se confirma en un diálogo de la app que la página no puede contestar. Ninguna respuesta lleva claves.
- `vpn_aparato_logica.rs`: lee el archivo y lo **escribe de nuevo desde cero** con los campos conocidos. Un `PostUp`, que correría como
  administrador, no llega al otro lado. Lo comparten la app y el motor.
- `native/vpn-sistema/`: el ejecutable de Mac y Windows. `preparar.mjs` lo compila y lo mete en el instalador (paso de `native-build.yml`; si
  falla, la app sale sin la VPN del aparato y lo dice, no se cae la compilación).
- `src/lib/network/vpn-aparato.ts` y `components/connectivity/vpn-sistema.tsx`: la pantalla. Sin app nueva, sigue la vía del archivo.

**Qué puede hacer cada quien.** El permiso de administrador se da al poner, actualizar y quitar. Entonces el motor se copia a una carpeta que
solo cambia un administrador (`/Library/PrivilegedHelperTools`, `%ProgramFiles%\StarSeed OS VPN`) y la clave queda en un archivo que solo lee
el sistema. Después, quien usa el equipo enciende y apaga sin contraseña, pero no puede cambiar ni el servidor ni lo que se ejecuta. En Mac
esa orden es un archivo en `orden/`: el servicio solo mira si existe. En Windows, el permiso de arrancar y parar ese servicio.

**Cómo se comporta**

- En Mac el internet sigue como estaba hasta que el servidor contesta por primera vez. En los demás, mientras no contesta no sale nada
  por fuera. Una vez dentro, si el servidor calla, se corta en todos en vez de escaparse, y la pantalla lo dice.
- Se queda apagada al reiniciar salvo que se elija «Encenderla sola». En Android es «VPN siempre activada», del sistema.
- Cambiar de red (de Wi-Fi a cable) la sigue sin tocar nada en Mac; en los demás lo hace el sistema.
- En Mac, antes de mandarlo todo por el túnel se pone un camino propio hasta el servidor por la puerta de enlace de la red de verdad, se
  rehace al cambiar de red y se quita al apagarla (VPN0101B, 01-01-2027). Sin él, la versión .94 saludaba y no pasaba nada: lo cifrado sale
  atado a la interfaz física (`IP_BOUND_IF`) y las rutas de la VPN le quitaban la suya («Network is unreachable»). Como en cualquier VPN,
  lo que otro programa mande a la dirección del servidor va por fuera. Si el equipo se queda sin camino, la pantalla lo dice a los 4 s.
- La malla: red local, Bluetooth y LoRa quedan fuera, como arriba. En Android, StarSeed OS entera si se elige.

**Límites**

- El nombre del servidor se busca al encenderla. Si cambia de dirección con la VPN encendida, hay que apagarla y encenderla.
- Un servidor, y una VPN a la vez en cada aparato.
- Desinstalar: en Windows, el desinstalador `.exe` la quita y el `.msi` no; en Mac se quita con «Quitar» antes de borrar la app; en Linux la
  conexión sigue en el menú de red y se borra desde ahí.
- `wireguard.dll` se descarga de wireguard.com al compilar, con su huella fijada; su licencia permite repartirla sin cambios.
  Todas las licencias: `public/vpn-aparato/LICENCIAS.txt`. De la biblioteca de Android se dejan fuera las dos piezas GPL, que solo sirven con root.

**Pruebas.** `cargo test` en `native/vpn-sistema` abre un túnel de verdad en Linux. `.github/workflows/vpn-sistema.yml` lo hace en Mac,
Windows, Linux y un Android emulado: pone, enciende, comprueba que el tráfico pasa por el túnel, apaga y quita. No compila la app ni usa secretos.
Su servidor está en la misma máquina, así que no ve si se llega a uno de fuera: en Mac lo mira aparte
`con_todo_por_la_vpn_se_llega_al_servidor_de_fuera`, que pregunta a un servidor de internet con todas las rutas puestas.

### Límites

- Necesita una versión nueva de la app (cambia el servidor local). En la web y en apps anteriores, el panel lo dice.
- Solo WireGuard. Lleva el navegador de StarSeed OS y lo prestado, no los demás programas del aparato.
- Los primeros segundos al abrir la app salen directos (la página aún no ha dicho el puerto). En una llamada directa, y en un
  sitio que use WebRTC, se puede ver la IP real.
- Un servidor que muere de golpe tarda hasta 20 s en darse por caído.
- Android no deja saber qué red es: el automático la trata como desconocida.
- Un perfil no se puede usar en dos aparatos a la vez: uno por neurona.

**Probado** en Linux: contra un WireGuard de verdad (wireguard-go), con Chrome saliendo por el proxy, y la caída del servidor.
**Sin probar:** la VPN de todo el aparato en un aparato real, y las pantallas de las invitaciones en la app instalada.
Pruebas: `servidor-local/__tests__/vpn.test.cjs`, `panel-vpn.test.tsx`, `vpn-propia.test.ts`, `servicio-vpn.test.ts`.
