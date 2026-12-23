# Canal «Contactos y difusión» · que funcione de punta a punta (contrato CON1222)

Petición de Maggasukha (22-12): usar un contacto real como piloto para desarrollar la estructura del canal: agentes que
buscan medios de contacto, redactan el mensaje y lo envían **después** de que lo aprueben los desarrolladores del canal,
desde cualquier medio o chat vinculado. El mensaje definitivo se trabajará más adelante y para otro contacto.

Se apoya en `architecture/canal-contactos-difusion-1206.md`; sus reglas del §5 no cambian. El nombre del piloto y sus
datos viven solo en el almacén privado (`alcance_objetivos`), no aquí.

## 1. Qué falla hoy (leído en el código el 22-12)

1. Nadie recoge lo que producen los especialistas: los casos se quedan en «descubierto».
2. Sus salidas van a `starseed_memory_root/imaginacion/…`, que se copia a Drive: incumple el almacén privado.
3. `alcance_envio.enviar_aprobados()` no lo llama nadie. Correo y GitHub Discussions están sin hacer; solo existe el
   envío asistido (llega el texto y lo manda una persona).
4. `alcance_plan.canal_publicado` admite un solo medio de contacto; nada busca los demás.
5. Aprobar solo funciona en el bot de diseño, y hay dos sistemas de aprobación en paralelo.
6. El mensaje se genera con hasta 300 palabras; el contrato dice 220.

## 2. Cómo queda

`petición → investigar → medios públicos → borrador → verificador → espera aprobación → envío asistido → seguimiento`

- **Quién aprueba:** Maggasukha, o quien Maggasukha añada como desarrollador del canal. Lista vacía = solo Maggasukha.
- **Qué se aprueba:** ese texto, a ese destinatario, por ese medio (huella SHA-256). Si cambia una letra, se pide otra vez.
- **Medios:** solo los que la propia persona publica para contacto, con el enlace donde los publica. Nunca correos de
  commits ni *issues* que nadie pidió.
- **Envío:** asistido. El automático sigue en modo sombra y encenderlo es decisión aparte de Maggasukha.

## 3. Encargos (cola CON1222)

| Id | Qué | Depende |
|---|---|---|
| CON1222A | Resultados de los especialistas en el almacén privado | · |
| CON1222B | Recoger lo que hacen los especialistas y avanzar el caso | A |
| CON1222C | Buscar los medios de contacto que la persona publica | · |
| CON1222D | Borrador corto, honesto y con fuentes | B, C |
| CON1222E | Una sola aprobación, con huella | · |
| CON1222F | Aprobar desde cualquier chat del canal | D, E |
| CON1222G | Entregar lo aprobado con envío asistido | F |
| CON1222H | Prueba de punta a punta con un contacto inventado | G |

El piloto se abre cuando CON1222A–F estén en main, enviando la dirección de su canal al chat «Contactos y difusión».
Antes no: hoy sus fichas acabarían en Drive.

## 4. Estado (22-12, noche): por qué no llegaba nada y cómo quedó

Lo que lo tenía parado, comprobado en la Mac:

1. El director del canal estaba escrito, pero ningún servicio lo ejecutaba.
2. Solo reconocía mensajes con identificador `md-…`; los del canal son `con-…`.
3. Contestaba en el Chat Director, no en el canal.
4. Nadie leía el bot de Telegram del canal ni traía lo escrito en Hermes.
5. Los encargos iban al enjambre, cuyo analista rechaza toda ruta fuera del repositorio: habrían fallado siempre.

Cómo funciona ahora:

| Pieza | Archivo |
|---|---|
| Entrada y salida en todos los medios, con botones en Telegram | `contactos_canal.py` (el cartero llama a `latido` en cada vuelta) |
| Trabajo de los especialistas en esta máquina, sin correos ni teléfonos hacia los modelos | `contactos_especialista.py` |
| Borrador: comprobar, guardar y enseñar | `contactos_borrador.py` |
| Decidir desde el chat: `aprobar`, `editar`, `rechazar`, `enviado`, `baja` + 8 caracteres de la clave | `contactos_ordenes.py` |
| Entrega asistida y seguimiento | `contactos_entrega.py` |

- **Quién escribe lo certifica el medio**, en el campo `autor`: Telegram, o la página abierta en esta misma máquina.
  Desde Hermes, Antigravity o MCP se puede pedir y leer, pero no aprobar. Un programa con acceso a la cuenta de la Mac
  podría imitar a la consola: por eso aprobar solo prepara el mensaje y quien lo manda es una persona.
- **Un solo lector del bot**: `lector_telegram` en `canales-direccion.json` (`mac`, o `a1` cuando lo lea la síntesis).
- **Pendiente:** el envío automático sigue apagado y es decisión aparte de Maggasukha.
