# Nodo de encuentro: llamadas y estaciones por un servidor propio (NEN1222 · 2026-12-22)

Pedido de Maggasukha (22-12): probar las llamadas de grupo de todo tipo y las sesiones de los canales y estaciones
«usando nodos propios como servidores privados y públicos y cualquiera de las capas de transmisiones de la malla mesh p2p
multiantena y externas con servidores globales de starseed encriptados». Cubre GR-01…12 y ES-01…12 de la lista de pruebas;
las que hoy no se pueden correr porque falta código son **GR-10** (nodo propio como servidor privado de la llamada) y
**ES-04** (Maggabox como servidor privado de la estación).

## 1. Orden de los medios (no cambia)

Directo entre aparatos primero (Wi-Fi directo, LAN, Bluetooth), luego el nodo elegido, luego el servidor global. Elegir un
nodo **añade** un camino; no quita los directos. Solo «Únicamente mi nodo» quita el servidor global.

| Ajuste «Servidor de la sesión» | Señales | Audio y vídeo |
|---|---|---|
| `auto` (de fábrica) | directos + global StarSeed | P2P; TURN del OS si hace falta |
| `global` | global StarSeed | P2P; TURN del OS |
| `nodo` | directos + nodo + global de respaldo | P2P; TURN del nodo |
| `solo-nodo` | directos + nodo, sin Supabase | P2P; TURN del nodo |

Un nodo es **privado** (hace falta un pase) o **público** (cualquiera, con límites). La ventana dice siempre cuál se usa de
verdad, medido: «por tu nodo Maggabox», no «por tu nodo» si al final viajó por otro sitio.

No hay mezcla ni reenvío de medios en el servidor (SFU): cada par lleva su conexión. Topes de grupo de siempre
(`grupo-malla.ts`: 6 aparatos, 4 con vídeo). No se promete más.

## 2. El servicio `servicios/nodo-encuentro/` (Node ≥ 20, ESM, única dependencia `ws`)

Corre como servicio de usuario, sin administrador, puerto 8788 por defecto. Archivos: `pases.mjs`, `salas-llamada.mjs`,
`servidor.mjs`, `systemd/`.

Entorno (`~/.starseed/nodo-encuentro.env`, permisos 600; en el repo solo los nombres): `NODO_HOST`, `NODO_PUERTO`,
`NODO_MODO` (`privado`|`publico`), `NODO_TOKEN` (≥ 32 caracteres, obligatorio en privado), `NODO_TURN_SECRETO`,
`NODO_TURN_URLS` (separadas por coma), `NODO_NOMBRE`. Privado sin token: no arranca y dice por qué.

HTTP (CORS abierto sin credenciales; nunca `Allow-Credentials`):
- `GET /salud` → `{ ok, nombre, modo, version: 1, llamadas: true, estaciones: true, turn: boolean }`. Sin cuentas de uso ni temas.
- `POST /v1/pase` cuerpo `{ sala, segundos }` con `Authorization: Bearer <token>` → `{ pase, caduca }`. Tope 12 h. En público no
  pide token y el tope es 2 h.
- `POST /v1/turn` cuerpo `{ sala, pase }` → `{ iceServers, caduca }`; 404 si el nodo no tiene TURN. Credencial REST de coturn
  (`usuario = <caduca>:<aleatorio>`, `clave = base64(HMAC-SHA1(secreto, usuario))`), una hora como mucho.

**Pase**: `<caduca>.<base64url(HMAC-SHA256(clave, "nen1|" + sala + "|" + caduca))>`. Vale para UNA sala y caduca. La clave es el
token (privado) o un secreto aleatorio del arranque (público). Se compara en tiempo constante. El token del dueño nunca viaja
en una invitación: viaja el pase.

WebSocket: `/v1/llamada` y `/v1/estacion`. **Ni tokens ni temas en la URL.** Primer mensaje, antes de 5 s:
`{"t":"hola","v":1,"sala":"…","pase":"…"}`. Respuesta `{"t":"listo","n":N}` o cierre 1008.
- Salas de llamada: `^ll-[a-f0-9]{32,64}$`. El nodo reparte a los demás solo textos `{"t":"sob","c":"…"}` de hasta 64 000
  caracteres. No lee ni registra `c`. Tope: 12 por sala, 200 salas, 60 mensajes por segundo y conexión.
- Salas de estación: los temas de `salas.mjs` de `servicios/estaciones-rele`, con sus mismos sobres `{"t":"est"…}` y avisos
  `{"t":"rele","n":N}`. Se reutiliza `crearSalas`; no se copia.
- Latido cada 30 s; 1009 trama grande; 1013 saturado; nunca se registra contenido, sala, pase ni IP.

## 3. Cliente

`src/lib/nodos-encuentro/`:
- `nodos.ts`: `NodoEncuentro { id, nombre, url, modo, token? }`, CRUD en `starseed.nodos-encuentro.v1`, `urlNodoValida` (acepta
  `https:`, y `http:` solo a localhost o a direcciones privadas 10/8, 172.16/12, 192.168/16, 169.254/16, `*.local`), `urlWs`,
  ajuste `servidorSesion` por tipo (llamada, estación), `probarNodo(url)`, `pedirPase`, `pedirTurn`. El **token se queda en esta
  neurona** y no entra en ninguna lista de claves sincronizadas. En una página `https:` un nodo `http:` no se puede usar
  (contenido mixto): se dice «desde la web hace falta https; ábrelo en la app», no se intenta.
- `sobre.ts`: sella y abre con AES-256-GCM (WebCrypto), IV de 12 bytes aleatorio, datos asociados = sala. Un sobre que no abre se
  descarta en silencio.
- `canal-llamada-nodo.ts`: implementa `ConexionCanal` (`senalizacion.ts`) sobre el WebSocket del nodo, con los mismos mensajes
  `llc.*` y el mismo saneado que `canal-enlace-local.ts`, pero para N participantes (presencia por id, caducidad 30 s).
  Reconexión 1, 2, 4… 30 s.

**Invitación**: `{ u: url, s: sala, k: clave base64url de 32 bytes, p: pase, m: "nodo"|"solo-nodo", n: nombre }`. Va dentro del timbre
(por enlace local, transporte de neurona o mensaje del chat). Quien la recibe la valida con `urlNodoValida` y **no** guarda el
nodo en su lista.

Honestidad: el nodo nunca puede leer las señales ni los medios (DTLS). Si la invitación se manda por el chat del servidor
global, la clave de señales pasa por él; los medios siguen cifrados entre aparatos. No se escribe «nadie puede saber que
llamas».

**Estaciones**: el enlace de la sesión puede llevar en el fragmento `n=` (base64url de `{u,p,m}`). La firma, y el cifrado en
las privadas, son los de siempre: el nodo es un canal más y no es de confianza.

## 4. Fuera de casa

`turn:` hacia la LAN funciona desde cualquier página; `ws://` hacia la LAN, solo en la app con servidor local. Para llegar desde
internet, el nodo se publica con TLS a través del A1 (Caddy y túnel inverso). Es un paso de operación posterior, no una tarea de código.

## 5. Reparto

- Cola `cola-direccion-1222-nodo-encuentro.json` (NEN1222A…L): `src/lib/llamadas`, `src/lib/estaciones`, `src/lib/nodos-encuentro`, `servicios/`.
- Banco de pruebas y órdenes a los aparatos (`src/lib/banco-llamadas`, `src/lib/control-remoto`, `scripts/puente/banco_*`): el hilo que integra en la Mac.
- Instalar en la Maggabox, coturn y encender el relé del A1 (ES-03, GR-11): dirección, cuando las piezas estén en main.
