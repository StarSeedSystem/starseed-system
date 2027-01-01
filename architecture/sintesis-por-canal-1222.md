# Síntesis diarias por canal (SIN1222 · 2026-12-22)

Pedido de Maggasukha: separar los contactos de la síntesis de diseño, tener una síntesis diaria de contactos y otra en el
canal Principal con lo avanzado y los próximos pasos, todas con opciones que mejoran solas y que se puedan pausar o modificar.

## Las tres

| Canal | Síntesis | Hora de fábrica (Ciudad de México) | De qué trata |
|---|---|---|---|
| Audiovisual y diseño | Síntesis de diseño | 07:50 | Diseño de todo tipo. Sin contactos ni difusión |
| Contactos | Síntesis de contactos | 08:10 | Seguimiento de las listas de Google Drive y búsqueda de contactos nuevos |
| Principal | Síntesis de avances | 08:30 | Lo avanzado en 24 horas, bloqueos, decisiones y próximos pasos |

## Piezas

- `scripts/puente/sintesis_canales.py`: ajustes, botones, órdenes y aprendizaje. Sin red.
- `scripts/puente/sintesis_canales_fuentes.py`: de dónde salen los datos.
- `scripts/puente/herramientas_1224.py`: trae last30days, que da a la síntesis de diseño lo más comentado del mes en Reddit,
  Hacker News y YouTube, sin claves ni sesión (HRV1224, `architecture/herramientas-video-1224.md`).
- `scripts/puente/sintesis_canales_motor.py`: redacta, sube el documento, entrega y hace los formatos de NotebookLM. **Corre en
  el A1**, que está siempre encendido (`starseed-sintesis-canales.timer`, cada 10 minutos; `starseed-sintesis-formatos.timer`, aparte, porque un vídeo puede tardar una hora; `starseed-sintesis-contactos.service`,
  lector del bot de Contactos).
- `scripts/puente/sintesis_canales_enlace.py`: en la Mac. Cada 3 minutos lo lanza el cartero: manda datos y se lleva recados.
- MetaGenesis › Canales: estado y ajustes de las tres (`/api/mando/sintesis`).

Los datos viven en `~/.starseed/sintesis-canales/` (600), fuera del repositorio: ajustes, textos, elecciones y recados.

## Reglas

1. **Una por canal y día.** Si algo falla se reintenta sin volver a redactar ni a subir lo ya hecho. Tras 6 fallos, un aviso y hasta mañana.
2. **Si la Mac está apagada, salen igual**, con los datos que haya, y la síntesis dice qué no pudo consultar.
3. **Solo se citan enlaces que estaban en los datos.** Los demás se quitan antes de entregar.
4. **Contactos:** solo información pública y sin sesión; una persona sin apellido en la lista no se investiga; lo de
   `no-investigar.json` tampoco. Sin correos ni teléfonos en la síntesis. Nada se envía a nadie: los encargos preparan
   borradores que Maggasukha aprueba (contrato de CON1222).
5. **Los nombres de contactos no se escriben en el repositorio**, que es público.
6. **El motor manda mientras late** (`latido.json`). Los entregadores anteriores (`agente_sintesis.py` y el respaldo de las
   08:30 del bot de diseño) callan para no duplicar y vuelven solos si el motor lleva 36 horas sin latir.

## Opciones que aprenden

Cada síntesis termina con hasta 4 opciones, una por categoría. Pulsar una la encarga en el hilo de su canal como palabra de
Maggasukha. Cada opción mostrada y elegida se anota; la categoría que más se elige sube (lo reciente pesa más, a la mitad cada
21 días), la que casi nunca se elige solo vuelve si hay algo excepcional, y 👎 pide qué cambiar. Tras una semana de uso, la
síntesis puede proponer un ajuste propio, como hacerla más corta. Nunca se cambia sola: lo propone con un botón.

## Pausar y modificar

En el chat: botones «Pausar» y «Modificar», o `/sintesis` seguido de lo que se quiera (`/sintesis pausa una semana`,
`/sintesis a las 7:30`, `/sintesis más corta`, `/sintesis ahora`, `/sintesis céntrate en tipografía`). Lo que no es un ajuste
conocido queda como indicación permanente para el redactor, y se puede olvidar con un botón.

## Un solo lector por bot

Telegram solo admite un lector. Diseño: `starseed-peticiones-telegram` (A1). Principal: el cartero (Mac), que pasa los botones al
motor. Contactos: el motor (A1), con `"lector_telegram": "a1"` en la entrada `contactos` de `~/.starseed/canales-direccion.json`
de la Mac; lo que no es de la síntesis llega al hilo con el mismo formato que `contactos_canal.registro_de`.

### Relevo con la Mac dormida (RES0101D, aprobado el 01-01-2027)

Principal y General los lee la Mac. `starseed-relevo-canales.service` (A1, `relevo_canales.py escuchar` desde su copia `/home/starseed/relevo-canales`, que se renueva del main cada 6 h; unidad en `servicios/relevo-canales/deploy/`) mira sin molestar cuántos
mensajes hay sin leer (`getWebhookInfo`) y solo los recoge si la Mac lleva 270 s sin hablar con el A1 y el mensaje 45 s sin lector,
o si lleva 20 min sin leer aunque la Mac hable. Contesta con los modelos gratuitos del A1 y el último hilo que mandó la Mac. No
ejecuta ni aprueba nada: las órdenes, los «sí» y los trabajos quedan pendientes y los atiende el director del canal al despertar.
Cada mensaje y respuesta vuelve al hilo como recado `relevo`. Estado: `python3 scripts/puente/relevo_canales.py estado` en el A1.

## Comprobar

```
python3 scripts/puente/sintesis_canales_motor.py estado                       # en el A1
python3 scripts/puente/sintesis_canales_motor.py ciclo --canal contactos --forzar --seco
python3 scripts/puente/sintesis_canales_enlace.py --ver                       # en la Mac: qué datos manda
python3 -m pytest -q scripts/puente/test_sintesis_canales_1222.py
```
