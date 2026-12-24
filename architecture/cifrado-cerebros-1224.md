# Cifrado opcional de cerebros y capas (CIF1224A)

Petición de Maggasukha (2026-12-24): «que se pueda utilizar ese tipo de cifrado opcional para los almacenamientos de
los cerebros públicos y privados de todo tipo y de las capas». Es **opcional** y viene apagado.

## Un solo formato, dos herramientas

| Qué | Cómo | Código |
|---|---|---|
| Contenido de un cerebro (entero o por capas) | Pantalla: Cerebro › Ajustes › Seguridad y privacidad | `src/lib/cifrado/` |
| Una capa o carpeta en un disco, una USB o un nodo | `node scripts/cifrar-capa.mjs cifrar\|comprobar\|abrir` | usa el mismo `nucleo.mjs` |
| Un disco entero de la Mac (USB viva) | APFS cifrado del sistema | `architecture/usb-viva.md` (otro contrato) |

El disco entero y el contenido se cifran con **contraseñas distintas**: no se reutiliza la del llavero de la USB.

## Llaves

- Cada cerebro o capa cifrada tiene una llave al azar de 256 bits (AES-256-GCM). La llave se guarda envuelta en dos
  **sobres**: uno se abre con la contraseña (PBKDF2-SHA256, 600.000 vueltas) y otro con el **código de recuperación**
  (160 bits al azar), que se enseña una sola vez.
- Los sobres viajan **dentro de cada archivo cifrado**: una copia suelta en Drive, en un servidor o en una USB se abre
  sola con la contraseña. Perder la configuración del cerebro no pierde la llave.
- **Si se pierden la contraseña y el código, lo cifrado no se puede recuperar.** StarSeed no tiene otra llave.
- La contraseña no sale del aparato. «Recordar en esta neurona» guarda la clave no extraíble en IndexedDB; no se
  sincroniza y se borra al cerrar sesión.
- Cambiar la contraseña cambia los sobres y saca un código nuevo, no la llave: las copias antiguas siguen abriéndose
  con lo antiguo. Para quitar el acceso a alguien se quita el cifrado y se pone otra vez (llave nueva).

## Qué protege en cada tipo de cerebro

- **Privado:** el contenido queda cerrado para quien llegue a la base de datos, a Drive, a un servidor externo o a una copia.
- **De grupo o público, «solo quien tenga la contraseña»:** otras personas ven nombres, fechas y tamaños, no el
  contenido. La contraseña se reparte a mano y quien la tiene puede compartirla.
- **De grupo o público, «quien pueda leer el cerebro»:** la llave se publica en `config.cifrado.clavePublica`. Solo
  protege las **copias de fuera**; no oculta nada a quien pueda leerlo ni a StarSeed. No viaja en las copias.

## Qué NO protege

- Nombres, fechas, tamaños y etiquetas (`meta`) de las memorias; nombres de archivo en las capas de disco.
- Copias hechas antes de cifrar, y el historial de versiones de Google Drive.
- Las notas del Hub (tabla `memories`) y los archivos de cuenta sin cerebro (`brain_id` nulo).
- Un cerebro abierto: Astraura y las pantallas usan su contenido mientras está abierto, y puede ir al modelo de IA elegido.
- Que alguien con permiso de escritura cambie un archivo cifrado por otro cifrado del mismo cerebro (el contenido
  alterado sí se detecta y se marca «dañado»).

## Reglas que el código no puede romper

1. Todo entra y sale por `src/lib/cerebro/memory-files.ts`. Quien copie fuera pide `forma: "guardada"`; las pantallas, la abierta.
2. Un archivo cerrado o dañado **nunca se sobrescribe**. Si no se sabe si el cerebro está cifrado, no se escribe en la nube.
3. Con el cifrado a medias (`prepararSalida` > 0) no sale ninguna copia fuera de StarSeed.
4. Las copias locales (espejo, cola sin conexión, conflictos) se guardan en su forma cifrada. Los conflictos además se
   sincronizan con la cuenta: en claro sería una fuga.
5. Se cifra solo después de guardar los sobres, releerlos y abrirlos con la contraseña y con el código. Cada archivo se
   comprueba antes de escribirlo y solo se escribe si nadie lo cambió entretanto. Si se corta, «Terminar» sigue.
6. Fusionar cerebros cifrados se rechaza; Telepatía no copia una memoria cifrada a un sitio donde quedaría en claro.
7. La cápsula de búsqueda y el servidor (`telecomunicadores.ts`) se saltan lo cifrado: no pueden leerlo.
8. Ninguna contraseña, llave ni código en el repo, chats o registros.

No necesita migración: la configuración vive en `brains.config.cifrado` y el contenido en la columna de siempre.

## Capas en disco

Copia cifrada archivo a archivo (`nombre.cifrado`) con su ficha en `.starseed/capa-cifrada.json`. No borra ni cambia los
originales. La segunda vez solo cifra lo cambiado, y dice lo que ya no está en el original. La primera vez exige una
terminal, para que el código de recuperación no se pierda ni acabe en un registro. Cambiar la contraseña de una capa de
disco se hace creando otra copia cifrada. Conectarla a las tareas automáticas de los nodos queda pendiente.

Pruebas: `src/lib/cifrado/__tests__/`, `src/components/cerebro/__tests__/cifrado-cerebro.test.tsx`.
