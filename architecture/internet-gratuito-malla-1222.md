# Internet gratuito por la malla · una sola red para todas las neuronas y nodos (INT1222)

Encargo de Maggasukha (2026-12-22): toda neurona y todo nodo es router y relevo de una malla multicapa, y ofrece un
Wi-Fi abierto y gratuito que cualquier aparato puede usar, con o sin StarSeed OS. Amplía, sin sustituir,
`red-sin-dependencias.md` §5.3 (la puerta) y `malla-cristalina-sio2.md` §8 (routers, modo mesh y modo banco).

## 1. Las reglas

1. **Reciprocidad.** Usar el internet gratuito como neurona es aceptar ser router. En cada antena, el límite por
   segundo de lo que se usa de la malla y el de lo que se ofrece a la malla es **el mismo número**.
2. **Nada se enciende sin permiso.** Aceptar los términos enciende las dos cosas a la vez (ofrecer y usar). Se acepta
   aparato por aparato, o una vez para todos los de la cuenta con «Ajustes automáticos» (INT1222-J). Apagarlo apaga las
   dos y devuelve los ajustes que había.
3. **Datos móviles limitados: no se comparten.** Una conexión limitada no aporta internet salvo que la persona escriba
   a mano una velocidad y un límite de MB, al día o al mes («Datos móviles», abajo). Una conexión que el sistema no sabe clasificar **no se da por libre**: se
   pregunta una vez «¿esta conexión tiene límite de datos?». Un aparato así sigue siendo relevo, que no gasta saldo.
   «Conexión no de pago» vale para la red en la que se dijo: marcada en el Wi-Fi de casa, no cubre los datos móviles ni
   otra red que el sistema señale con límite (INT1222-Z). Quien tenga datos sin límite lo marca estando en ellos.
4. **Primero quien aporta.** Los sistemas instalados tienen más peso que los invitados cuando falta capacidad. Lo que
   uno no usa, lo aprovecha el otro.
5. **El invitado siempre puede entrar gratis.** Sin cuenta y sin instalar nada, con el Wi-Fi normal de su aparato.
6. **La puerta no lee el contenido.** Entre neuronas el túnel es TLS de punta a punta. Un Wi-Fi abierto clásico no va
   cifrado por el aire: el invitado tiene la protección de HTTPS y la ventana se lo dice.

### Datos móviles (INT1222-AB)

En Red Mesh, dentro de «Internet gratuito». El sistema los detecta solo y no los comparte sin un límite escrito a mano.

- **Detectar.** Android dice si internet sale por los datos móviles, también con una VPN por medio, y si el interruptor
  está encendido (`puerta/conexion` › `moviles`, INT1222-AA, pide app nueva). Con una app anterior solo se sabe lo que dice
  el navegador (`cellular`) o el sistema (conexión con límite).
- **Apagarlos.** Ninguna app puede. El botón abre el interruptor de Android. Se avisa una vez al día si se están usando.
- **Medidor** (`datos-moviles.ts`, `medidor-datos.ts`). Por horas, 32 días, guardado en el aparato. Tres cuentas, cada una
  dentro de la siguiente: lo compartido (lo cuenta la puerta, también lo que se presta a mis neuronas), StarSeed OS y el
  teléfono entero (los dice Android). La última se cuenta desde la primera lectura.
- **Límite.** MB al día o al mes (desde el día 1), sobre cualquiera de las tres cuentas. Al llegar se deja de compartir o se
  apaga el internet gratuito. Vale también para mis neuronas, aunque «Compartir también por datos móviles» diga que sí.
- Sin la medida de Android solo se cuenta lo compartido, y la tarjeta se llama «Datos con límite».

## 2. Límite por segundo de cada antena

`src/lib/malla/internet-gratuito/limites-antena.ts`

```
util   = capacidad medida × parte de la gama (baja 40 % · media 60 % · alta 80 %)
parte  = util / 2
propio = malla = min(parte, límite escrito a mano)
```

- La gama sale de la memoria y los núcleos. Con dato desconocido se toma la gama baja.
- Por debajo del 60 % de batería y sin cargar, la mitad. Por debajo del 30 %, no ofrece nada y tampoco se anuncia como
  salida, pero su dueño sigue usando la malla a esa mitad: es la única excepción a la regla del mismo número (INT1222-Y).
- Relevo que recibe y emite por la **misma radio**: cada byte ocupa el aire dos veces, así que su capacidad útil es la
  mitad (la app aún no detecta sola este caso).
- LoRa y NFC no llevan internet: transportan señalización, texto y localización. Su límite de internet es 0.
- `ritmo.ts` aplica el límite de verdad: una fila por antena y sentido, que hace esperar los bytes que sobran.

### El límite se mueve solo: primero la casa (INT1222-X)

`src/lib/malla/internet-gratuito/capacidad-viva.ts`

La capacidad de cada antena se aprende con lo que ya pasa por ella, sin pruebas de velocidad que gasten internet. Es la
misma idea que en el nodo que emite Wi-Fi (INT1222-T), ahora dentro de la app.

- **Mientras pasa internet de la malla** se mira cada 3 s cuánto tarda en contestar internet: tres conexiones al servidor
  de siempre y cuenta la más rápida. Sin tráfico no se mide nada.
- **Hay sitio:** el límite está lleno y todo contesta como de costumbre. La capacidad sube un 25 %.
- **Alguien necesita la conexión:** contesta 40 ms más tarde que de costumbre dos veces seguidas. Baja a la mitad, y otra
  vez si sigue. Nunca llega a cero.
- **El aparato va justo:** los relojes de la página llegan medio segundo tarde. También baja.
- **Una antena que lleva menos de 250 kb/s no llena una casa** (INT1222-AE): que internet conteste tarde no es por ella, así
  que solo la baja el aparato. Medido el 2-1-2027: en una casa que contesta a destiempo (213 ms de mediana y uno de cada
  diez por encima de 1,2 s), la regla de arriba hundió el Bluetooth de 60 a 3 kb/s mientras la radio daba 118.
- **No vuelve a llenar la conexión:** tras una bajada se queda un 20 % por debajo de ese punto durante 10 minutos.
- **«De costumbre»** es la respuesta más rápida de los últimos 10 minutos. Al cambiar de red se olvida todo.
- **Sin internet propio** no hay retraso que mirar: sube si la antena llena el límite, y la ventana del túnel ya frena
  cuando la cola crece.
- **Lo demás sigue mandando:** el mismo límite para lo propio y para la malla, el tope escrito a mano, la batería y los
  datos limitados.

### Mis neuronas no son visitas (INT1222-AE)

El límite por segundo es para el internet **público**. Lo que una persona se pasa entre sus propias neuronas va por «mías»:
sin ese límite y con sus propios topes. Para eso hay que saber que son suyas, y hace falta una prueba (`vecinaMia`, en
`puerta/politica.ts`):

1. la malla de la cuenta está abierta con ella, o
2. su saludo firmado por la red local o el Bluetooth traía la **prueba de mi cuenta**, comprobada aquí (`mismaCuenta` en el
   enlace, cada dos minutos), o
3. un vínculo que yo recordé siendo de mi cuenta.

Lo que ella diga de sí misma no vale. Antes solo contaban la 1 y la 3: con la malla de la cuenta cerrada a ratos, las
neuronas de una misma persona se trataban como ajenas y se frenaban entre sí.

**Con datos móviles vale la misma regla para todas.** Un túnel abierto por el Wi-Fi se corta en cuanto el teléfono pasa a
datos móviles, también si es para mis neuronas, salvo permiso escrito en «Compartir también por datos móviles». El cambio se
mira antes que la sonda de internet, que justo entonces puede tardar segundos, y se avisa a las vecinas en ese momento.

### Con la ventana oculta la malla sigue despierta (INT1222-AF)

La malla de la app vive en su página, y macOS frena las páginas que nadie mira. Medido en la Mac el 2-1-2027 con una página
de prueba (`WKWebView` sin enseñar, cinco minutos) y con la app tapada por otra ventana:

- **Junta los relojes de la página:** primero cada segundo, luego cada 2, 4… hasta cada 32 s. Los anuncios salen cada 10 s y
  caducan a los 35, así que las vecinas iban y venían y las descargas por ellas se quedaban esperando.
- **La para entera** a los 4 s de lo último que le dijo la parte nativa. Ni un Worker ni una respuesta del servidor local la
  despiertan; solo que la app le vuelva a hablar.

`nativa/reloj-fondo.ts` arregla las dos cosas sin app nueva: un Worker avisa a la página cuando le toca algo, y en la Mac la
página pide cada segundo que la app le conteste (un evento de Tauri a sí misma). Con la ventana a la vista no hace nada. Lo que
se repite va como mucho una vez por segundo, y lo de 15 s o más (latidos, sondeos a la nube) sigue al paso del sistema, para no
gastar más peticiones. En la misma prueba, con el arreglo, un reloj de 2 s no se retrasó más de 0,5 s. Solo se pone en la app
de la Mac; en Android está sin medir.

La línea `internet-gratuito` del registro dice `oculta=` y `retraso=`: los milisegundos que más se ha retrasado una espera
desde la última vez que se ocultó.

### Que cada quien reciba lo justo (INT1222-D)

- **Mismo trozo para cada neurona**, no para cada conexión: abrir veinte conexiones no da más que abrir una. Lo que nadie
  más está usando es para quien lo pide, y quien llega tarde entra a la par.
- **Quien aporta pesa el doble.** Cuenta como que aporta la vecina que ya me ha dado más de 1 MB en esta sesión, medido
  aquí. Lo que una neurona diga de sí misma no cuenta. Quien no puede aportar nunca se queda sin su parte.
- **Nadie llena la puerta:** hay 40 conexiones públicas a la vez y las propias cuentan doble al pedir otra. Una vecina sola
  llega a 20, dos iguales a 13 cada una, y siempre queda sitio para la siguiente.
- **Puerta llena no es puerta rota:** se prueba otra y, si todas lo están, se espera hasta 9 s a que se libere un hueco.
  Antes contaba como fallo y dejaba de usarse un rato.

### En un nodo que emite Wi-Fi: a partes iguales por aparato (INT1222-T)

`deploy/internet-gratuito/{reparto,ritmo}.mjs` y `nodo-linux.sh`

Pedido de Maggasukha (23-12): repartir la capacidad entre todo lo conectado, con un límite por aparato reconocido por su
IP y respetando a quien usa directamente el Wi-Fi de casa.

- **Un aparato, una parte.** El nodo reconoce a cada uno por la dirección que le dio (`10.83.x.x`). Abrir más conexiones
  no da más. Lo que uno no usa es de los demás en el acto. Vale para bajar y para subir.
- **Con StarSeed OS cuenta el doble** y su tope es mayor (8.000 kb/s frente a 4.000 de fábrica; se cambian con
  `kbpsInstalado` y `kbpsInvitado`). Quien entró por la ventana y la instala después también: la app lo ve en
  `starseed` de `/api/captivo` y firma aunque ya tenga paso.
- **Quien no ha aceptado** comparte un hueco mínimo, justo para ver la ventana.
- **Primero la casa.** El nodo mide cada pocos segundos cuánto tardan en contestar dos direcciones de internet. Si tardan
  40 ms más que de costumbre dos veces seguidas, alguien está llenando la conexión: lo ofrecido baja a la mitad, y otra
  vez si sigue. Cuando se despeja sube un 5 % por medición. Nunca baja a cero: queda un mínimo.
- **Todo sale de la misma cuenta.** Lo que el nodo da por el Wi-Fi, a los nodos vecinos y por la malla de la app se suma,
  y el total no pasa de lo ofrecido.

Medido en la red simulada con 4.000 kb/s ofrecidos: dos aparatos, uno con ocho conexiones y otro con una, se quedan con el
51 % y el 49 % al bajar y con la mitad cada uno al subir; uno solo usa 3.827 kb/s. Con la app gastando 2.469, al Wi-Fi le
quedan 1.552. Al empezar una descarga en la casa, el Wi-Fi gratuito pasa de 7.439 a 867 kb/s y la casa se lleva 8.278 de
sus 10.000; al acabar, vuelve.

## 2.5. Neuronas de cuentas distintas: se unen solas, solo para internet (INT1222-B)

`src/lib/malla/internet-gratuito/{identidad-efimera,aduana-publica,vinculo-publico,transporte-publico,bluetooth-publico,vinculo-publico-real}.ts`

Dos aparatos con los términos aceptados que se encuentran por la red local o por Bluetooth se unen sin preguntar. No se
reutiliza el vínculo de siempre, que lleva mensajes, archivos y llamadas: es otra clase de enlace, con su propio saludo.

- **Quién es:** cada arranque crea un par de claves nuevo, solo en memoria. El otro ve un nombre `pub-…` que mañana no
  existe; nunca la cuenta, el nombre ni el identificador del aparato.
- **Cifrado obligatorio:** un vecino cuenta solo cuando demuestra que tiene la clave de la sesión.
- **Aduana:** cada trama se rehace campo a campo. Hacia fuera sale únicamente el internet ofrecido a todos. Hacia dentro,
  un extraño no puede hacerse pasar por una neurona mía, anunciar capas privadas ni retirar una puerta mía.
- **Un aparato es mío o es público, nunca las dos cosas.** Por un enlace Bluetooth público el motor privado calla: su
  saludo firmado diría quién soy. Un aparato propio tiene 6 s para presentarse antes de que el enlace pase a público.
- **Bluetooth se abre solo si hace falta:** cuando esta neurona no tiene internet, o cuando el que contesta lo pide.
- **Límite:** el mismo por segundo de §2, por la antena de ese enlace.

## 2.6. Navegar por varias neuronas y antenas a la vez (INT1222-G)

`src/lib/malla/internet-gratuito/reparto-puertas.ts`

Con varias vecinas que ofrecen internet, cada sitio nuevo sale por la que más sitio libre tiene: lo menor entre lo que da
mi antena y lo que da ella, repartido entre los saltos, las conexiones que ya van por ahí y sus fallos recientes. Una
página abre conexiones a muchos sitios, así que se suman las conexiones de todas.

- **Un mismo sitio sigue por la misma vecina** mientras se use y hasta 15 minutos después. Si la dirección de salida
  cambiara a mitad, muchos sitios cerrarían la sesión.
- **Lo mío va por lo mío:** si una neurona de mi cuenta tiene internet, no se reparte.
- **Los datos contados de otra persona no se tocan** si hay otra puerta sin límite.
- **Si una vecina se va,** lo que iba por ella se corta y, al reabrirse, sale por las demás.

Lo que no hace, y por qué: **una sola conexión no se parte** (un archivo grande sí, con varias conexiones: siguiente
apartado). Va cifrada de punta a punta con la web de destino, que espera
todo desde una misma dirección; partirla pide un punto de salida común, elegido por la persona. Tampoco se suman Wi-Fi y
Bluetooth hacia la **misma** vecina: el Bluetooth añadiría un 1 o 2 % y retrasaría el resto; se usa cuando el Wi-Fi no llega.

### Un archivo grande, a trozos por varias a la vez (INT1222-K)

La primera petición sale como siempre. Si el sitio deja pedir partes (`accept-ranges`), dice con qué versión del archivo
contesta (`etag` o `last-modified`) y el archivo pasa de 4 MB, las demás neuronas van bajando lo que viene detrás. Quien
lo pidió recibe una respuesta normal, seguida y en orden (`descarga-trozos.ts`).

- **Hasta cuatro a la vez,** con trozos de unos 10 s (de 1 a 6 MB); lo último se reparte a partes iguales. Cada trozo va a
  la neurona más libre y no mueve por dónde sale el resto del sitio. También se reparte entre neuronas de mi cuenta.
- **Si una se va, otra sigue justo donde se quedó.** Con una sola neurona también: ya no se empieza de cero.
- **Nunca mezcla dos versiones:** si el archivo cambia a mitad, falla y lo dice.
- **Pausar, reanudar o cancelar vale para todos los trozos,** y lo que la persona para no se retoma por otro lado.
- **Los datos contados de otra persona no se tocan** si hay otra puerta sin límite.
- **Al cancelar se deja de gastar el internet de la vecina.** Antes el túnel seguía abierto y ella bajaba el archivo
  hasta el final. Además, un archivo de más de 64 MB se cortaba: el tope contaba todo y ahora cuenta lo que está sin recoger.

Vale para lo que StarSeed OS baja por dentro cuando el aparato no tiene internet propio (los archivos de la cuenta, por
ejemplo). Lo que baja una web abierta en el navegador va cifrado entre el navegador y la web, y sigue por una sola neurona.
Cada antena mantiene su límite (§2): repartir suma cuando cada vecina da menos de lo que admite mi antena.

### Que la página llegue entera y rápido (INT1222-L)

Salió al probar con dos procesos de verdad en vez de con el simulador (§9, «sin la app»):

- **El aviso de cierre lleva la cuenta.** Un sitio que contesta y cierra en el acto cortaba la página: el aviso adelantaba
  a los últimos trozos, o llegaba antes de que nadie leyera. `fin` dice ahora cuántos trozos mandó ese lado (`n`) y el
  otro no cierra hasta tenerlos y entregarlos. Si alguno se pierde, se cierra a los 10 s. Una app anterior no manda `n`:
  se cierra al acabar lo que ya había llegado.
- **El proxy de la app espera a quien lee despacio** (`puerta.cjs`, 30 s como mucho). Pide una versión nueva de la app.
- **Varios lotes a la vez.** Se esperaba el acuse de cada lote antes de mandar el siguiente. Por la red local van tres de
  camino; por Bluetooth sigue uno. Los datos van numerados y pueden adelantarse; abrir, contestar y cerrar guardan el orden.
  Si fallan los tres juntos cuenta como un fallo y se sigue de uno en uno.
- **La ventana del túnel empieza a la medida del enlace** en vez de crecer desde 24 KB en cada página.
- **Dos acuerdos de cifrado que se cruzan.** Si las dos neuronas abrían la sesión a la vez, cada una podía quedarse con una
  clave distinta: el enlace constaba como hecho y nada llegaba. Los acuerdos con una misma neurona van ahora de uno en
  uno, y el que perdió no vale si llega tarde (12.000 órdenes de llegada probados). Es `sesion-cifrada.ts`: vale también para los enlaces privados por la red
  local y por Bluetooth. Al renovar la clave, en el enlace público quien contesta sigue con la de antes hasta que el otro
  estrena la nueva.
- **Unirse antes.** Sin internet y sin nadie, se mira cada 3 s durante el primer minuto; después, cada 12 s.
- **La conexión de la red local queda abierta (INT1222-N, `malla_local.rs`).** Antes se abría una por trama, y perder el
  saludo en un Wi-Fi flojo cuesta 1 s cada vez. Vale para todo lo que va por la red local, también archivos y mensajes
  privados. Con un 4 % de pérdidas, 4 MB pasan de 1.700 a 4.000 kb/s (el tope puesto) y sin envíos fallidos. Con una app
  anterior se sigue con una por trama. Pide una versión nueva de la app.

- **PSP0102F (02-01):** si una neurona va a menos de la mitad que la más rápida y tardaría más de 20 s en acabar su parte, suelta lo que le queda y lo baja la que esté libre. Mientras quede archivo por repartir solo se mira la parte que toca leer; al final, cualquiera.

## 3. Una sola red Wi-Fi

El mismo nombre de red en todos los nodos, el mismo rango y la **misma dirección de entrada en todos** (`10.83.0.1`),
con la misma dirección física virtual. El aparato cree que es siempre el mismo router y cambia de nodo él solo.

- **Misma IP en todos los nodos:** la dirección se calcula de la dirección física del aparato, así que todos le dan la
  misma sin hablar entre ellos. Si otro invitado ya la tiene en ese nodo, recibe otra.
- **Entre nodos se encamina, no se puentea.** Cada nodo es dueño de su tramo; el tráfico del invitado va por la interfaz
  de la malla (cable, 802.11s o batman-adv, que ya da los saltos) hasta un nodo con internet.
- **Se encuentran solos:** cada nodo se anuncia por la malla y dice si tiene salida. Uno sin internet, o con datos
  limitados sin permiso, saca a sus invitados por un vecino que sí tenga. No hay que configurar nada.
- **Caminar no corta nada:** lo que ya estaba abierto sigue saliendo por el nodo donde empezó y lo nuevo sale por el
  nodo donde está el aparato (siguiente apartado).

### La dirección que gestiona la malla y caminar sin cortes (INT1222-H)

Al cerrarse la ventana no queda ningún enlace que cuidar: el aparato conserva su dirección `10.83.x.x` y su único router,
`10.83.0.1`, que es el nodo que tenga cerca en cada momento.

Cómo funciona (`direcciones.mjs`, `itinerancia.mjs` y las reglas de `nodo-linux.sh`):

1. **Registro compartido de direcciones.** En su anuncio periódico cada nodo cuenta qué aparatos tiene, con qué dirección
   y desde cuándo. Si dos aparatos coinciden, la dirección es de quien la recibió antes. Los demás nodos la guardan
   reservada y caduca si nadie vuelve a ver al aparato.
2. **La llegada se nota al momento.** El nodo nuevo oye la primera trama del aparato y pregunta a sus vecinos. El que lo
   tenía lo suelta, le pasa la lista de lo que hay abierto (protocolo, puertos y destino) y encamina hacia el nodo nuevo
   lo que vaya para él. Ni ventana ni cambio de dirección.
3. **Nodo ancla.** Cada conexión abierta conserva su nodo de salida hasta terminar, aunque el aparato pase por varios. Lo
   nuevo usa la salida del nodo donde está.
4. **Si el ancla se apaga,** los demás dejan de oír sus anuncios y avisan al aparato de que esas conexiones se cortaron,
   para que cada aplicación las reabra por otro nodo sin quedarse esperando. Con los tiempos de fábrica son 12-15 s.
5. **Con StarSeed OS instalado,** la conexión se identifica por la clave del aparato y no por su dirección. Lo nuevo se
   reparte entre varias neuronas (§2.6); que una misma conexión hacia una web de fuera cambie de salida necesita un punto
   común, propio y elegido por la persona.

De quién se fía un nodo: solo de los vecinos que oye en la interfaz de la malla, y la respuesta se le pide a su propia
dirección. No hay firma entre nodos: quien consiga conectarse al cable o a la troncal de la malla puede hacerse pasar por
uno. Por eso la troncal es de quien pone los nodos y el Wi-Fi de invitados nunca llega a ella. Un invitado no puede pedir
el traslado de otro.

Medido en la red simulada, cuatro pasadas a la vez con tres nodos y una salida distinta en cada uno: una llamada de 50
paquetes por segundo aguanta cuatro cambios de nodo con un 3-4 % de pérdida y un corte de 0,2-0,3 s como mucho; una
descarga termina entera; y la caída del nodo se nota en 2 s (allí los anuncios van más seguidos). Una antena real añade lo
que tarde el propio teléfono en cambiar de punto de acceso.

Límites que no se pueden quitar: si se apaga el ancla se cortan las conexiones que salían por ella (las
nuevas salen por otro nodo); la IP pública es la de quien presta internet; y los iPhone cambian de dirección física cada
dos semanas en redes abiertas, así que estrenan dirección y vuelven a ver la ventana.

### Cómo se coloca cada nodo: antenas detectadas y sugerencias (INT1222-I)

Decisión de Maggasukha (22-12): el cable no es obligatorio. Cable y antenas son dos opciones configurables y el sistema
se gestiona solo.

- **Cada nodo mira lo que tiene** (`deploy/internet-gratuito/antenas.mjs`; en las neuronas, la acción `antenas` de
  `puerta.cjs`): qué antenas hay, si pueden emitir, si pueden recibir y emitir a la vez, y por dónde le llega internet.
- **`nodo-linux.sh --auto` elige y cambia solo:** `libre` (internet por cable u otra antena, y una antena emite),
  `misma` (una sola antena hace las dos cosas, si su controlador lo permite, a la mitad de velocidad) o `esperar`. Un
  plan distinto tiene que repetirse tres veces antes de cambiar, para que un parpadeo no tire la red.
- **Sugerencias** (`sugerencias-antenas.ts`): con las antenas de todas las neuronas de la cuenta dice qué conviene en
  cada una (cable, antena USB, la misma antena, o nada). Son reglas, no IA: funcionan sin internet.
- **Astraura** ayuda a aplicarlas con los modelos que la persona tenga puestos, locales o externos. Recibe las antenas y
  la pregunta; nunca el nombre de la red ni claves.
- **Cortes que vienen del router** (INT1222-AD): muchos routers empujan al aparato de 5 a 2,4 GHz y, si él vuelve solo, no
  para. Después de un corte, y como mucho cada media hora, la app cuenta esos cambios en el registro del sistema (acción
  `cambios-wifi` de `puerta.cjs`). Con cinco o más en 15 minutos avisa en el momento y dice qué apagar en el router; a las
  24 horas sin repetirse, la sugerencia se va. Mirar la banda cada rato no sirve: el cambio dura un segundo. Solo en macOS
  con una cuenta de administrador; Windows, Linux y Android no lo miran todavía.
- **Avisos:** un aviso por situación y solo del propio aparato, en Notificaciones. Se apaga en la tarjeta. Los chats de
  grupos y páginas no reciben nada hasta que la persona marca cuáles; se publica en su nombre y sin el nombre del nodo.

### Emitir hoy sin comprar nada: un teléfono (INT1222-S y T)

Un nodo con una sola antena no puede recibir y emitir a la vez. Un teléfono puede recibir el Wi-Fi de casa y pasárselo
por otra antena, y la del nodo queda libre para emitir. No todos los teléfonos comparten su Wi-Fi: algunos solo comparten
los datos móviles, y entonces el nodo no emite.

- **Sin cable, por Bluetooth.** `nodo-linux.sh --vincular` busca el teléfono y a la vez se deja ver hasta tres minutos: en
  el teléfono, «Vincular dispositivo nuevo» y tocar el nombre del nodo. Dice su dirección. Después, `--activar --auto --telefono-bluetooth <dirección>` y «Anclaje de Bluetooth» en
  el teléfono. En la Maggabox caben de 130 a 290 kb/s: vale para mensajes y páginas sencillas, no para video. Con el
  teléfono a uno o dos metros pasa más.
- **Por USB.** `--activar --auto --telefono-wifi` y «Anclaje de USB». Más rápido.
- `--minutos N` lo apaga solo y no vuelve al reiniciar. Mientras emite, un nodo de una sola antena no está en la red de casa.

**Nunca se usan los datos móviles del teléfono:**

- Al activar, con la antena todavía en el Wi-Fi de casa, el nodo aprende su camino a internet: el router y el siguiente
  que contesta detrás. Las dos cosas, porque `192.168.0.1` es también la dirección de otras muchas redes.
- El teléfono vale mientras su camino sea ese mismo. El portal lo mira en cada vuelta (3 s). Una respuesta distinta corta a
  los invitados en el acto. **Callar no es contestar otra cosa:** si nadie contesta, sigue lo que ya se compartía hasta
  20 s y después se pausa, sin apagar la red. Para empezar a compartir sí hace falta una respuesta buena.
- El nodo suelta el teléfono y vuelve al Wi-Fi de siempre solo si la respuesta dice que está en datos móviles, o tras unos
  cinco minutos sin saber nada de él.
- Sin ese permiso, un teléfono cuenta siempre como datos limitados, aunque el sistema no lo diga.

Una antena que no declara Wi-Fi 4 (la de la Maggabox) emite como Wi-Fi g.

**El Bluetooth no se deja llenar (INT1222-U, `enlace.mjs`).** El 22-12 la red aparecía y desaparecía: lo que bajaban los
invitados y el propio nodo llenaba la radio, las comprobaciones se perdían y el nodo creía que el teléfono había salido del
Wi-Fi. Ahora:

- El nodo mide cuánto tarda el teléfono en contestar y deja pasar un poco menos de lo que cabe. Baja si las respuestas se
  retrasan dos veces seguidas y sube despacio cerca de donde se llenó.
- Pasan primero las cosas pequeñas (comprobaciones, nombres, abrir una página, voz). El resto va a medias entre el nodo y
  los invitados, y lo que uno no usa es del otro. Es la única conexión en que también se frena lo del propio nodo.

### Encenderlo al instalar la neurona (INT1222-V)

Emitir ya no pide una terminal. Lo que cada sistema deja hacer está en la lista de permisos que se abre al instalar la app,
y después en Ajustes › Neurona y en la tarjeta de Red Mesh.

| Sistema | Qué ofrece |
|---|---|
| Linux con Wi-Fi | «Emitir el Wi-Fi gratis»: enseña los términos si aún no se aceptaron, pide la contraseña de administrador en el diálogo del sistema, instala lo que falte y enciende el modo automático. «Vincular un teléfono» sale solo si su única antena trae el internet |
| Android | «Compartir tu Wi-Fi por Bluetooth»: abre las pantallas de Bluetooth y de anclaje a red. Es opcional: solo hace falta con un nodo Linux sin cable cerca |
| macOS, Windows, iOS | Nada: el sistema no deja que una app abra un Wi-Fi sin clave (§5) |

- **Android no deja a una app encender «Anclaje de Bluetooth»**: el interruptor lo pulsa la persona.
- **Si está encendido, la app lo lee sola (INT1222-W)** con `BluetoothPan.isTetheringOn`, que Android deja usar por
  reflexión y pide «Dispositivos cercanos». Las versiones hasta 0.6.1-prueba.92 no lo leen: ponen «Concedido» solo cuando
  un nodo ya lo usa y se vuelve a la app (lo vio Maggasukha el 23-12); la lista lo dice y no pide repetirlo.
- La app lleva dentro `deploy/internet-gratuito/` y ejecuta ese mismo guion (`wifi_gratis.rs`). La página web solo manda sí
  o no y una dirección Bluetooth, que Rust comprueba. El administrador copia los archivos a una carpeta suya y compara su
  huella con la que trae la app antes de ejecutar nada.
- Si la app trae un nodo más nuevo que el instalado, el panel ofrece «Actualizar el nodo».
- Una app anterior no enseña nada de esto. Los nodos sin la app siguen con la terminal.

### La elección en la guía de introducción (INT1222-J)

Pedido de Maggasukha (22-12): quien llega nuevo entiende la malla en la guía y ahí mismo elige.

- **Paso «Internet gratuito para todos»** (`paso-interactivo.tsx`), con dos opciones y nada marcado de antemano:
  - *Ajustes automáticos*: se leen los términos, se marca la casilla y vale para todos los aparatos de la cuenta
    (`eleccion-cuenta.ts`, marca `internet-gratuito.auto.v1` sincronizada).
  - *Configurar cada nodo y neurona*: la tarjeta de siempre más las sugerencias de antenas.
- **Manda lo que la persona decidió en ese aparato.** Si lo encendió o apagó a mano, la elección de la cuenta no lo toca.
- **La elección de la cuenta nunca da permiso para los datos limitados.** Eso se escribe a mano en cada aparato.
- En un navegador solo se guarda la elección: actúa en la app instalada, que es la que puede ser router.
- Retirarla apaga el internet gratuito en los aparatos que se encendieron por ella.
- **Paso «Los términos de la red»**, justo antes de crear la cuenta: ver §10.

## 4. La ventana de bienvenida

`deploy/internet-gratuito/portal.mjs` · sin dependencias, Node ≥ 18.

El sistema del invitado la abre solo: al conectarse pide una página de prueba y el nodo contesta con la bienvenida.
Desde ahí salta a la ventana completa, `https://starseed-os.vercel.app/internet` (`src/app/internet/`): símbolo, fondo
animado y, en este orden, **guía de introducción** · abrir StarSeed OS · iniciar sesión · instalar · **seguir gratis con
el Wi-Fi normal**. La guía termina en instalar o crear cuenta.

- **Respaldo:** el nodo solo salta si la página está publicada y el propio aparato alcanza la web (2,5 s como mucho). Si
  no, se queda su copia local (`pagina.mjs`), con el mismo símbolo, fondo y opciones.
- **Con internet por Bluetooth no salta (INT1222-U):** la completa tardaría minutos. La copia local se abre en el acto, dice que
  el internet es lento y tiene los mismos botones.
- **Se abre aunque el nodo esté sin internet (INT1222-U, `nombres.mjs`).** Para abrir la ventana el sistema del aparato
  necesita que su página de prueba tenga dirección. A quien no ha aceptado le contesta el nodo: si internet tarda o falta,
  le da una dirección que no es de nadie (`192.0.2.1`), válida solo para esa vez, y la petición acaba en la ventana.
- **Vuelta al nodo:** una página con candado no puede enviarle un formulario al nodo sin aviso del navegador. Vuelve con
  un enlace a `http://10.83.0.1/aceptar` y una **ficha** de un solo uso ligada a ese aparato, que viaja en el fragmento
  de la dirección y no llega al servidor web.
- **Fondo:** el ligero de CSS si se llega desde un nodo, para no gastar internet prestado; por internet normal se pone
  encima el fondo del OS cuando carga.
- Lo que se abre antes de aceptar es solo la web de StarSeed y sus cuentas. Por eso la descarga abre antes internet.
- **Responde al primer toque (INT1222-O, `ventana-arranque.ts`).** La página se ve enseguida, pero StarSeed OS son varios MB
  más y por un Wi-Fi lento tardan. Un guion pequeño dentro del HTML enseña «Conectarme gratis» y atiende todos los botones
  desde el principio. Solo la guía espera al sistema: dice «Abriendo la guía…» y se abre al cargar, aunque la página se
  recargue por el camino.

### Cierre automático

Ninguna página puede obligar a un sistema a cerrar su ventana; la cierra él cuando su prueba de conexión pasa. El nodo
abre el paso **antes** de cargar la última página, para que esa prueba acierte a la primera, y además pide `close()`.

| Al terminar | Qué ocurre |
|---|---|
| Conectarme gratis | Internet abierto; la ventana se cierra |
| Iniciar sesión o crear cuenta | Se hace dentro de la ventana; al volver, internet abierto y se cierra |
| Abrir StarSeed OS | Internet abierto, intenta abrir la app y se cierra |
| Instalar | Internet abierto y botón para seguir; si el sistema cierra la ventana, se sigue en el navegador |

| Sistema | Cierre |
|---|---|
| Android | Se cierra sola al detectar internet, según el fabricante |
| iPhone y iPad | Cambia «Cancelar» por «OK»; en varias versiones hay que tocarlo |
| Mac | Ventana del sistema; depende de la versión |
| Windows y Linux | Suele ser una pestaña del navegador normal; el navegador puede negarse a cerrarla |

| Situación | Qué pasa |
|---|---|
| Primera conexión | Ventana. Sin aceptar solo se alcanza el portal, el DNS y las páginas de StarSeed para instalar o entrar |
| Acepta | Navega. Se recuerda mientras siga conectado |
| Pasa a otro nodo de la malla | Sin ventana: el nodo nuevo pregunta a sus vecinos |
| Se desconecta o pierde la señal más de 60 s | Se olvida. Al volver se abre la ventana |
| Tiene StarSeed OS con los términos aceptados | La app firma un reto del nodo y entra sin ventana, con prioridad (INT1222-C). Cada 10 s comprueba que sigue dentro |

El API de RFC 8908 (`/api/captivo`) existe, pero la norma exige HTTPS con certificado válido: se anuncia por DHCP 114
solo si se configura una dirección `https://`. Sin ella funciona la redirección de siempre.

### «Ya lo tengo: abrir StarSeed OS» (INT1222-M)

El enlace es `starseed://malla/internet-gratuito`. La app abre `/red-mesh?vista=internet`, con «Internet gratuito» lo primero.

- **Solo una lista cerrada de enlaces** (`native/src-tauri/src/enlaces_app.rs`). Cualquier web puede abrir un enlace así: por
  eso solo lleva a una pantalla, nunca acepta términos ni enciende nada.
- **Linux y Windows:** el sistema arranca un segundo proceso; le pasa el encargo a la app que ya estaba abierta y se cierra.
- **Android:** la ventanita del Wi-Fi no puede abrir otras apps. Ahí se quita el botón y se dice que se abra desde su icono.
- **Dentro de la app,** la página `/internet` enlaza directamente con esa pantalla.
- StarSeed Nexus y StarSeed Café usan sus propios enlaces, así que no se quedan con los de StarSeed OS.

Pide una versión nueva de la app. Con la de hoy el enlace abre la app, si el sistema lo permite, sin cambiar de pantalla.

### La app entra sola (INT1222-C)

- **Cuándo:** solo con los términos del internet gratuito aceptados y solo si el aparato tiene una dirección `10.83.x.x`.
  En cualquier otra red no pregunta nada a nadie.
- **Con qué:** una clave nueva en cada entrada. El nodo comprueba que hay una app; no puede seguir a nadie entre sitios.
- **Linux, Windows y Mac:** lo hace `entrarWifiGratuito` de `native/servidor-local/puerta.cjs`.
- **Android:** lo hace `WifiGratuito` (`ArranqueStarSeed.kt`), que habla por la red del Wi-Fi. Con datos móviles puestos,
  un Wi-Fi que aún no da paso no es la red de salida de la app, y desde Node no se llegaría al nodo.
- **Conectarse al Wi-Fi sin elegirlo:** Android (desde la 10) y Linux con NetworkManager guardan «StarSeed Internet Libre»
  por detrás de cualquier otra red conocida. Android pregunta una vez si StarSeed puede sugerir redes. En Windows, Mac e
  iPhone hay que elegir el Wi-Fi la primera vez; después el sistema lo recuerda.
- **Riesgo que no se puede quitar:** cualquiera puede abrir un Wi-Fi con ese mismo nombre. Lo que protege es el candado de
  cada web (HTTPS) y el cifrado de StarSeed OS, igual que en todo Wi-Fi abierto.

La firma demuestra que el aparato tiene una clave, no que contribuya. Entre neuronas el peso extra sale de lo medido (§2);
en el nodo Linux la prioridad por firma sigue siendo el doble para todas las apps.

## 5. Qué puede cada sistema

| Sistema | Wi-Fi abierto para cualquiera | Relevo de la malla | Por qué |
|---|---|---|---|
| Router doméstico | Sí, como antena de un nodo por cable (`--cable`) | Con OpenWrt | Modo punto de acceso y red sin clave |
| Nodo Linux | Sí, si su Wi-Fi admite modo AP | Sí | hostapd, dnsmasq, nftables, tc |
| Android | No desde una app normal; desde Android 16, sí en un teléfono dedicado (gestionado desde fábrica) | Sí: Wi-Fi Direct, Aware, Bluetooth | `startTethering` pide un permiso de sistema; el punto local de una app sale con clave al azar y sin internet |
| Windows | Solo con clave | Sí | La API de zona con cobertura no ofrece red sin clave |
| macOS | Solo si la persona enciende «Compartir Internet» | Sí | Apple no ofrece forma admitida para que lo haga una app |
| iPhone y iPad | No | Con la app abierta | Sin API pública |
| Navegador | No | No | Sin sockets ni antenas |

Por eso **el Wi-Fi abierto lo levantan nodos y routers**, y los teléfonos y ordenadores suman como relevos y puertas.

## 6. Qué aporta cada antena

| Antena | Uso | Límite real |
|---|---|---|
| Wi-Fi 2,4 / 5 / 6 GHz | Invitados y troncal | Potencia y canales según el país |
| Wi-Fi HaLow | Troncal de largo alcance entre nodos | Necesita módulo; los teléfonos no lo traen |
| Bluetooth | Relevo cercano, arranque del vínculo | Cientos de kb/s |
| Cable | Troncal y salida | El mejor si existe |
| 4G / 5G | Salida a internet | Limitada: solo con límite manual. Una antena propia de telefonía pide licencia |
| LoRa | Descubrir nodos, texto, avisos, estado | No lleva navegación; ciclo de emisión por país |
| NFC | Emparejar al tocar, ancla exacta de posición para el radar | Centímetros |
| Onda corta (ionosfera) | Recibir; emitir solo con licencia | Las bandas de aficionado no admiten mensajes cifrados: no sirve para internet público |

## 7. Seguridad

- El invitado no alcanza la red de casa, otras redes privadas, ni a los demás invitados.
- Del propio nodo solo ve DHCP, DNS y el portal; nunca SSH.
- Puertos de abuso cerrados (correo saliente, SMB, RDP, telnet).
- El portal no guarda por dónde navega nadie. Recuerda la sesión solo en memoria.
- Un vecino puede decir «este aparato ya aceptó», nunca «este aparato tiene prioridad».
- Entre nodos solo se cuentan la dirección del aparato y, al trasladarse, sus conexiones abiertas. No se guardan.
- Quien pone el internet sigue siendo titular del contrato: conviene mirar si su operador permite compartirlo.

## 8. Estado

| Pieza | Estado |
|---|---|
| Límites, términos, reparto y ritmo por antena | Hecho, con pruebas |
| Límite aplicado a los túneles públicos de la app | Hecho; medido en tres aparatos con la app (§9) |
| Reparto justo entre neuronas y peso por lo aportado (INT1222-D, §2) | Hecho; medido en tres aparatos con la app (§9): entre un 2 y un 14 % de diferencia |
| Navegar por varias neuronas a la vez (INT1222-G, §2.6) | Hecho; medido con dos aparatos con la app a la vez y, sin ella: páginas enteras por dos neuronas y, al apagar una, las siguientes salen por la otra |
| Un archivo grande a trozos por varias neuronas (INT1222-K, §2.6) | Hecho, con pruebas; medido sin la app entre la Mac y la Maggabox por el Wi-Fi de casa (§9), **sin medir con la app instalada**. No pide versión nueva: `puerta.cjs` llega con la capa del servidor local |
| El límite de cada antena se mueve solo y cede ante la casa (INT1222-X, §2) | Hecho, con pruebas; medido sin la app entre la Mac y la Maggabox (§9), **sin medir con la app instalada**. Solo web |
| «No de pago» solo vale en la red en la que se dijo (INT1222-Z, §1.3) | Hecho, con pruebas; **sin ver en un aparato**. Solo web |
| Datos móviles: se detectan solos, medidor por horas, límite y aviso (INT1222-AA y AB, §1) | Hecho, con pruebas; **sin ver en un teléfono**. Los MB de StarSeed OS y del teléfono piden app nueva |
| Una conexión lenta o un aparato cargado ya no se toman por «sin internet» (INT1222-AC, `red-sin-dependencias.md` §5.3) | Hecho, con pruebas; **sin ver en un aparato**. Va en la capa del servidor local: no pide app nueva |
| Detecta que el router corta al aparato al cambiarlo de banda y dice cómo arreglarlo (INT1222-AD, §2) | Hecho, con pruebas; la lectura del registro, probada en la Mac; **sin ver el aviso en un aparato**. Solo macOS. Va en la capa del servidor local y la web: no pide app nueva |
| Mis neuronas se reconocen por la prueba de cuenta, el Bluetooth no se frena por la casa y los datos móviles cortan al instante (INT1222-AE, §2) | Hecho, con pruebas; **sin repetir la descarga en los aparatos**. Web y capa del servidor local: no pide app nueva |
| La malla sigue despierta con la ventana de la app oculta (INT1222-AF, §2) | Hecho, con pruebas, y medido en la Mac con una página de prueba; **sin ver en la app**. Solo web |
| Con la batería baja no se anuncia ni ofrece, y sigue usando la malla (INT1222-Y, §2) | Hecho, con pruebas; **sin ver en un aparato**. Solo web |
| Tarjeta «Internet gratuito» en Conexiones › Internet | Hecha |
| Portal y nodo Linux | Hecho; probado en red simulada con dos nodos y dos aparatos (`prueba-red-simulada.sh`) y, el 22-12, con la antena de la Maggabox y una tableta |
| Caminar entre nodos sin cortes: misma dirección, llamadas y descargas siguen (INT1222-H, §3) | Hecho; probado en red simulada con tres nodos, cada uno con su salida, **sin probar con antenas reales** |
| Router doméstico como antena (`--cable`) | Hecho; mismo camino que la prueba simulada, **sin probar con un router** |
| Botones de `/internet` antes de que cargue el sistema (INT1222-O, §4) | Hecho, con pruebas y en Chromium con el resto del código bloqueado. Solo web |
| Botón «abrir StarSeed OS» de la ventana (INT1222-M, §4) | Hecho, con pruebas; **sin probar en un aparato**. Pide una versión nueva de la app |
| Elección para toda la cuenta desde la guía (INT1222-J) | Hecha, con pruebas; cambia algo solo en la app instalada |
| Términos por áreas en la guía, el registro, `/terminos` y `/privacidad` | Hechos; sin revisión de un profesional del derecho (§10) |
| Unión sola entre cuentas distintas, solo para internet (INT1222-B, §2.5) | Hecha; probada con enlaces simulados de red local y Bluetooth, **sin probar entre dos aparatos** |
| Límite de datos leído del sistema (INT1222-E) | Hecho; comprobado con lo que contestan la Mac y la Maggabox. Pide una versión nueva de la app |
| Si el sistema tarda o deja de decir si hay límite (INT1222-P) | Hecho. La app pregunta otra vez en segundos; el nodo Linux no presta mientras lo último que supo sea «con límite». La parte de la app pide una versión nueva |
| Compartir con la pantalla apagada en Android (INT1222-R) | Hecho, con pruebas de la regla: no se duerme mientras esté enchufado o alguien lo use; con batería y sin nadie, duerme. **Sin probar en un aparato**. Pide una versión nueva de la app |
| La app entra sola en el Wi-Fi gratuito (INT1222-C) | Hecho; la app de escritorio entra en el nodo de verdad en la red simulada. En Android compila y el nodo admite su firma, **sin probar en un teléfono**. Pide una versión nueva |
| Emitir con internet de un teléfono, sin tocar sus datos móviles (INT1222-S, §3) | Hecho; en red simulada, al pasar a datos corta en 0,3 s (allí con vueltas de 0,5 s). Por cable, la Maggabox emitió 73 s el 22-12 y se paró por una lectura perdida, ya corregido. Por Bluetooth, una tableta navegó el 22-12 con cortes cada pocos minutos; corregidos en INT1222-U, **falta repetirlo** |
| El enlace por Bluetooth no se llena y un silencio no apaga la red (INT1222-U, §3 y §4) | Hecho; en red simulada con 300 kb/s, nodo y aparato descargando a la vez: ningún corte y una página pequeña en unos 2 s |
| Reparto por aparato en el nodo, la casa primero y una sola cuenta (INT1222-T, §2) | Hecho; medido en red simulada, **sin medir con una antena real**. Que la app firme después de aceptar en la ventana pide una versión nueva |
| Encenderlo desde la lista de permisos de cada neurona (INT1222-V, §3) | Hecho, con pruebas; el diálogo de administrador y las pantallas de Android están **sin probar en un aparato**. Pide una versión nueva de la app |
| Leer si «Anclaje de Bluetooth» está encendido (INT1222-W, §3) | Hecho; el 24-12, con la 0.6.1-prueba.93, la Maggaphone lo lee encendido sin ningún nodo conectado. Para verlo desde la Mac: último campo (`bt`) de la línea `permisos-diag` de enlaces.log |
| Antenas detectadas, modo automático y sugerencias (INT1222-I) | Hecho; el modo automático se probó con antenas simuladas. Leer las antenas en una neurona pide una versión nueva de la app |

Maggabox (mirada el 2026-12-22, sin cambiar nada): su Wi-Fi (BCM4331, controlador `b43`) puede emitir, pero no a la vez
que recibe, y es su única conexión. Tal como está sirve de relevo y de salida para aparatos con StarSeed OS. Para que
ella misma emita el Wi-Fi abierto le hace falta un cable hasta el router o una antena USB; con `--activar --auto` lo
detecta y empieza sola. También sirve un teléfono, por Bluetooth o por cable (§3).

En el nodo Linux el límite de lo ofrecido se aplica al Wi-Fi gratuito; lo que el propio nodo usa no se frena.
Con internet de un teléfono por Bluetooth sí se frena, porque comparten su radio (§3).
El primer segundo de cada descarga puede pasar del tope por aparato, nunca del total del nodo.

El cortafuegos de un nodo Linux (ufw o firewalld) deja fuera a las demás neuronas de la misma red. `--activar` abre los dos
puertos de la malla (47070/udp y 47071/tcp) solo a direcciones locales y `--desactivar` los cierra. En un nodo que no emite
Wi-Fi: `sudo nodo-linux.sh --puertos`. `--estado` avisa si hace falta. **La Maggabox lo necesita.**

Siguiente, por orden:

- **INT1222-A** · encender el Wi-Fi abierto en un nodo real y pasar el guion del §9.
- **INT1222-F** · portal dentro del propio router OpenWrt, sin nodo al lado.

## 9. Guion de prueba en aparatos

1. En el nodo: `sudo bash deploy/internet-gratuito/nodo-linux.sh --estado`. Dice si la antena puede.
2. `--activar --radio <antena> --capacidad <kb/s de tu conexión>`, o `--cable <puerto>` si la antena es otro router. Con un teléfono sin StarSeed OS, conectar a «StarSeed Internet Libre»: se abre la ventana sola.
3. Sin aceptar, abrir una web: no carga. Aceptar: carga.
4. Medir la velocidad: no pasa del límite por invitado.
5. Abrir `http://192.168.0.1` (el router de casa): no debe cargar.
6. Apagar el Wi-Fi del teléfono dos minutos y volver: la ventana aparece otra vez.
7. Con dos nodos: caminar de uno a otro con una llamada y una descarga. Ni ventana, ni cambio de IP, ni corte de más de
   un segundo. Apagar el primero: lo que salía por él se corta y se reabre en unos 15 s.
8. Con internet de un teléfono (Bluetooth o cable): la red sigue visible diez minutos aunque se descargue algo grande. Apagar el Wi-Fi del teléfono. El Wi-Fi gratuito se pausa solo y el
   teléfono no gasta datos.
9. Dos aparatos en el Wi-Fi gratuito bajando a la vez: reciben parecido (±10 %). Uno instala StarSeed OS: pasa al doble.
   Alguien ve un video en el Wi-Fi de casa: el registro del portal dice «ofrece X de Y kb/s» con X más bajo.
10. `--desactivar`: la red desaparece y el nodo queda como estaba.

Con la app instalada y los términos aceptados (familia F17 del catálogo de pruebas). Cada aparato deja en `enlaces.log` una
línea `internet-gratuito activo=… con-limite=… wifi=… ofrece=… otras-cuentas=… usadas-a-la-vez=…
atendidas-a-la-vez=…` cada vez que algo cambia:

11. En cada aparato, `con-limite` coincide con lo que dice su sistema. Con datos móviles limitados sale `si` y no ofrece nada. También si en
    casa se marcó «conexión no de pago» (INT1222-Z).
12. Dos aparatos de cuentas distintas, cerca y en el mismo Wi-Fi: en menos de un minuto `otras-cuentas=1` en los dos, sin
    preguntar. Se quita el Wi-Fi de uno: vuelve a salir por Bluetooth.
13. El que se quedó sin internet abre una web por el otro. No ve su nombre, sus archivos ni sus otras neuronas.
14. Dos aparatos de otras cuentas ofrecen internet y un tercero no tiene: al abrir una página con muchas imágenes, el
    tercero anota `usadas-a-la-vez=2` y cada uno de los otros `atendidas-a-la-vez=1`.
15. Un aparato ofrece y dos descargan a la vez: los dos bajan a una velocidad parecida (±20 %) aunque uno abra más descargas.
16. Cerca de un nodo, un teléfono con la app: se conecta y navega sin ventana (`wifi=dentro`), también con datos móviles.
17. Un teléfono con la app nueva pasa del Wi-Fi a datos móviles: la línea añade `moviles=en-uso`, sale `ofrece=limitada` y
    llega un aviso. Los MB de Red Mesh › Datos móviles se parecen a los que da Android en su uso de datos (±10 %).
18. Con un límite de 5 MB escrito a mano, al llegar sale `ofrece=tope-dia` y quien descargaba por él se corta.
19. Dos neuronas de la misma cuenta se pasan internet: `usadas-a-la-vez` y `atendidas-a-la-vez` no suben (no es público) y
    `kbps=bluetooth:` no baja de 60 mientras dura. La que da internet pasa a datos móviles a media descarga: se corta.
20. La app de la Mac tapada del todo por otra ventana durante 10 minutos: la línea dice `oculta=si`, `retraso=` no
    pasa de 3000 y las vecinas de la casa no salen como `anuncio-caducado`.

### Sin la app (`scripts/malla/neurona-sin-app.ts`)

Una neurona en la terminal con el mismo código que la app para saludar, cifrar, abrir túneles y repartir; solo cambia quién
mueve los bytes (Node en vez de la capa nativa). Con `esbuild` queda en un archivo que corre en cualquier nodo con Node.

- `--papel puerta` ofrece internet; `--papel cliente --plan "paginas|URL|URL"` navega por ella y mide.
- `--plan "bajar|URL"` pide un archivo como lo pide la app por dentro, a trozos si se puede, y dice su huella.
- `--ida-vuelta`, `--picos` y `--kbps` imitan un Wi-Fi peor en una sola máquina; `--sitio-local` evita salir a internet.
- `--plan "esperar|2;…"` espera segundos; `esperar|<hora unix>` hace que dos clientes empiecen a la vez.
- `--una-por-mensaje` se comporta como una app anterior, que abre una conexión por trama.
- No prueba lo que es de la app: permisos del sistema, Bluetooth, que siga en segundo plano ni el proxy del aparato.
- `--app IP,IP --ip MÍA` habla con apps instaladas, como una neurona de otra cuenta: prueba el reparto sin una segunda cuenta.
  Pide una dirección solo para ella en esa red (en macOS, un alias de `en0`, con contraseña de administrador), porque la app
  reconoce a sus vecinas por la IP y siempre les contesta al 47071. Su faro va solo a esas apps.

Medido el 2026-12-22 por el Wi-Fi de casa entre la Mac y la Maggabox (enlace en bruto: de 5,3 a 9,2 Mb/s):

| Ronda | Resultado |
|---|---|
| Una puerta (Mac) y dos clientes (Maggabox), 8 MB cada uno a la vez | 1.660 y 1.655 kb/s |
| Dos puertas (Maggabox) y un cliente (Mac); se apaga una | Lo nota en 4 s; las cuatro páginas siguientes cargan por la otra |
| Dos puertas y un cliente, 5 MB, primera vez | Cuatro páginas bien; la descarga de 4 MB cayó a 300 kb/s y se cortó |
| Lo mismo, segunda vez | 1.508 kb/s; una de cuatro páginas falló en un corte del Wi-Fi de unos segundos |

Las dos rondas flojas salen de la Maggabox hacia la Mac, donde el Wi-Fi se quedaba parado a ratos (tramas de más de 3 s).
Cada trama abría su propia conexión TCP, y con pérdidas eso cuesta más que tener una abierta (INT1222-N, §4).

Con la conexión abierta (INT1222-N), dos puertas en la Maggabox y un cliente en la Mac, mismo día y mismo Wi-Fi:

| Ronda | Empieza en | Cuatro páginas | 5 MB | Envíos fallidos |
|---|---|---|---|---|
| Antes, una conexión por trama | 8,3 s | tres bien, 11,7 s | 1.508 kb/s | 3 |
| Conexión abierta, Maggabox con la memoria llena | 69 s | cuatro bien, 6,4 s | 1.402 kb/s | 2 |
| Lo mismo con INT1222-P | 8,3 s | cuatro bien, 4,5 s | 2.606 kb/s | 0 |

El arranque de 69 s era `nmcli`: no contestaba en los 4 s que se le esperaban y, sin saber si su conexión tenía límite, la
Maggabox no ofrecía internet. Las rondas son pocas y el Wi-Fi varía de una a otra (en bruto, de 4,8 a 6,6 Mb/s): valen para
ver que funciona, no para comparar velocidades al detalle.

Un archivo a trozos (INT1222-K), el 24-12, todo en una sola máquina, con 6 ms añadidos y un sitio propio con TLS. Cada
vecina ofrecía un máximo fijo, y la huella del archivo coincidió siempre:

| Vecinas | Máximo de cada una | Archivo | Velocidad |
|---|---|---|---|
| 1 | 1.500 kb/s | 8 MB | 1.501 kb/s |
| 2 | 1.500 kb/s | 5 y 14 MB | 2.861 y 2.790 kb/s |
| 3 | 1.200 kb/s | 12 MB | 3.280 kb/s |
| 2, y una se apaga a mitad | 1.500 kb/s | 8 MB | 1.825 kb/s; la otra siguió en el byte donde se quedó |

Lo mismo por el Wi-Fi de casa, también el 24-12: quien baja en la Mac, una vecina en la Maggabox y otra en la propia Mac, y
un archivo público de 10 MB. El Wi-Fi entre las dos daba en bruto unos 4 Mb/s, y la huella coincidió siempre:

| Vecinas | Máximo de cada una | Velocidad |
|---|---|---|
| 1 (la Maggabox) | 1.500 kb/s | 1.105 kb/s |
| 2 | 1.500 kb/s | 2.283 kb/s |
| 2, y la Maggabox se apaga a mitad | 1.500 kb/s | 1.566 kb/s; el archivo llegó entero |

El límite vivo (INT1222-X), el 24-12, sin tope a mano. En una sola máquina, una vecina dio 60 MB a 15 Mb/s de media (con
el límite fijo de antes, 4). Por el Wi-Fi de casa, la Maggabox da internet a la Mac sin parar y «la casa» (otra descarga en
la propia Maggabox) baja a turnos de 20 s, con la malla en marcha y parada:

| Límite de la Maggabox | La casa con la malla | La casa sola | Cómo se movió |
|---|---|---|---|
| Vivo | 5,8 Mb/s | 6,6 Mb/s | De 4.000 a 2.000, 1.000 y 500 kb/s mientras la casa bajaba |
| Fijo, como antes | 6,8 Mb/s | 8,5 Mb/s | Siempre 4.000 kb/s |

Son medias de tres turnos, con otra prueba usando el mismo Wi-Fi y turnos de 4,5 a 9,4 Mb/s: enseñan que el límite cede, no
cuánto gana la casa. En otra ronda, con la casa bajando solo 40 s, cayó a la mitad a los 12 s y volvió a subir hasta 3.125.
La malla pesa más de lo que dice su límite porque la Maggabox recibe y reenvía por la misma antena.

- El retraso de partida se mide de verdad. Con uno inventado de 20 ms, la primera ronda no pasó de 500 kb/s.

### En las apps instaladas (22-12, versión 0.6.1-prueba.91)

Con `--app`, desde la Mac y por el Wi-Fi de casa, como una o dos neuronas de otra cuenta. Cada aparato con sus ajustes
automáticos:

| Neurona que da internet | Páginas | 4 MB, una sola | Dos a la vez (una abre una descarga y la otra tres) |
|---|---|---|---|
| Maggabox (Linux) | 2 de 2 | 1.185 kb/s | 870 y 988 kb/s |
| Maggaboard (Android) | 2 de 2 | 3.567 kb/s | 3.719 y 3.644 kb/s |
| Maggaphone (Android), dormida | 0 de 2 | nada: 15 minutos sin contestar | no se midió |
| Maggaphone, despierta | 2 de 2 | 3.831 kb/s | 2.317 y 2.570 kb/s |

| Varias a la vez | Páginas | Descargas |
|---|---|---|
| Dos neuronas a la vista (`usadas-a-la-vez=2`) | 4 de 4 | 3 de 3 a 3.707 kb/s |
| Las tres a la vista | 4 de 4 | 3 de 3 a 2.132 kb/s |

- El reparto entre las dos invitadas sale parejo (diferencias del 2 al 14 %) aunque una abra tres descargas.
- La app contó dos atendidas a la vez (`atendidas-a-la-vez=2`) sin preguntar nada.
- Un Android con la pantalla apagada deja de contestar: lo arregla INT1222-R en la próxima versión de la app.
- Es una medida por aparato: vale para ver que funciona y reparte, no para comparar aparatos entre sí.
- **Sin medir:** la Mac (la neurona de prueba corre en ella y no puede hablar con su propia dirección), Bluetooth, una
  conexión con límite de datos y dos cuentas reales con la app a los dos lados.

## 10. Términos de la red

Una sola fuente, `src/lib/legal/terminos-red.ts`, con doce apartados: uso, cuenta y perfiles, privacidad, Política,
Educación, Cultura, grupos y páginas, Librería, Astraura, malla e internet gratuito, convivencia, cambios y salida. Los
leen la guía, el formulario de registro, `/terminos` y `/privacidad`.

- Crear una cuenta pide marcar la casilla. Se guardan la versión y la fecha en los datos de la cuenta y la marca
  `terminos.red.v1`. Subir `VERSION_TERMINOS_RED` vuelve a pedirla.
- Explorar sin cuenta no la pide. Las cuentas de antes no quedan bloqueadas: la ven en la guía.
- Solo dicen lo que el sistema hace hoy: los votos son públicos, los mensajes por la nube no van cifrados de punta a
  punta y borrar la cuenta se pide por correo.

**Decidido por Maggasukha (22-12):** los términos piden respetar las leyes locales de cada persona y por la red responde
la red misma. No se fija entidad, país ni edad mínima: la edad es la que marque la ley de cada lugar.

El texto sale de los principios del proyecto y no lo ha revisado un profesional del derecho. Queda pendiente un botón para
borrar la cuenta.

## Fuentes

- Portal: RFC 8908 y 8910; Android 11 <https://developer.android.com/about/versions/11/features/captive-portal>; Apple
  <https://developer.apple.com/news/?id=q78sq5rv>
- Red única: Gluon <https://gluon.readthedocs.io/en/main/user/site.html>
- Windows: <https://learn.microsoft.com/en-us/uwp/api/windows.networking.networkoperators.tetheringwifiauthenticationkind>
- Android: <https://learn.microsoft.com/en-us/dotnet/api/android.net.tetheringmanager.starttethering>
- macOS: <https://developer.apple.com/forums/thread/759297>
- HaLow en teléfonos: <https://octet-stream.net/b/scb/2026-08-09-wifi-halow-on-phones.html>
- Cierre de la ventana por sistema: https://captivebehavior.wballiance.com/ y https://www.cisco.com/c/en/us/td/docs/wireless/spaces/captive-portal/b_cisco-spaces-captive-portal-app-guide/m-captive-portal-behavior.html
- Ruta que sigue al aparato: https://github.com/freifunk-gluon/l3roamd
- Conexión que sobrevive al cambio de IP (QUIC): https://blog.apnic.net/2023/10/02/how-quic-helps-you-seamlessly-connect-to-different-networks/
- Direcciones Wi-Fi privadas de Apple: https://support.apple.com/en-mk/102509
