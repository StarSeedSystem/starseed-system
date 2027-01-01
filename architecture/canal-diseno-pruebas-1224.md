# Pruebas y mejoras del canal de diseño (CAL1224)

Qué se probó el 2026-12-24, qué quedó arreglado y qué falta. Ninguna prueba gastó créditos ni generó con Higgsfield.

## Estado de las herramientas

| Herramienta | Resultado | Nota |
|---|---|---|
| ffmpeg, librosa, manim, pixelfx, React Three Rapier, Robust Video Matting | funciona | manim sin LaTeX |
| Blender en segundo plano | funciona | en la Mac y en la Maggabox (5.2.3) |
| Free B-Roll | funciona | Pixabay y Unsplash; Pexels sin clave |
| Transcripción local | reparada | whisper.cpp 1.9.6 dentro del arsenal y modelo `small` |
| Video ShotCraft, Lemo-Opuscar | reparadas | faltaban las dependencias y el navegador de render; las demos de Lemo piden además sus tipografías (`build.sh`) |
| HyperFrames, Diagram Design, Frontend Slides, Algorithmic Art | funciona | probadas con piezas de muestra |
| Shaders | a medias | sin tarjeta gráfica no da imagen |
| MCP for Blender | a medias | el complemento instalado es de otra versión |
| ACE-Step, OpenScreen | sin probar | la Mac no tenía memoria libre; OpenScreen necesita su ventana |
| MMAudio | no disponible | ningún nodo con memoria suficiente |

Servicios: Higgsfield 51,15 créditos; vidIQ 60 créditos y ningún canal de YouTube conectado; Canva sin kit de marca; Figma con
asiento de solo lectura; Mobbin pide plan de pago; Miro sin acceso a los espacios; ElevenLabs responde, pero su consumo pide
volver a conectar; Icons8 solo PNG gratis.

## Reglas nuevas en el código

1. **La revisión visual no se fía de la palabra «aprobado».** `equipo_claude.veredicto_firme` exige nota numérica de 7 a 10,
   ningún motivo grave y menos de dos señales genéricas. Solo cuenta el veredicto del archivo que se pidió mirar.
2. **Solo juzga quien ve.** Si Claude descansa, el panel queda en revisión: los motores de relevo reciben texto, no imágenes.
3. **Un render viejo no se da por nuevo**, y cada panel se compara con el último aprobado (continuidad).
4. **Cada aprobación de Higgsfield vale una vez**, por el precio aprobado y con saldo real suficiente. Lo miran
   `higgsfield_aprobado.py` y la guardia de los nodos. Aprobar por Telegram no genera, y ahora lo dice.
5. **Los directores solo ven herramientas que funcionan.** «Instalada» no basta: `exige` en `arsenal_audiovisual.py` nombra lo que
   una herramienta necesita. Una nueva que dependa de un modelo o un navegador lo declara ahí.
6. **Las notas de Maggasukha llegan a todos los pasos**, enlazadas por el número del caso.
7. **La limpieza automática no borra el navegador de render** (`ms-playwright`).
8. **Una prueba no aparta trabajo sin guardar.** Correr la suite con cambios de más de 15 minutos sin commit los sacaba del
   repositorio a `~/.starseed/cuarentena` y `~/.starseed/huerfanos-wt` (de ahí se recuperan).

## Para que nada parezca hecho a máquina

La lista que aplica la revisión está en `equipo_claude.SENALES_GENERICO`. Al componer, además (son criterios de partida, no
medidas probadas con público): nada sin presentar en el primer fotograma; contraste 4,5:1 en el fotograma final; márgenes de 80 px y
zona segura en vertical; un solo acento de color por plano y con significado; cada animación con una causa; final sin más de 1,5 s
muertos; el símbolo oficial siempre desde su archivo.

## Pendiente

- `render_remoto.py --nodo mac`: la copia de archivos corre dentro del nodo y la orden sale mal formada.
- `taller_multiformato_paz.py` y `_crear_propuesta_higgsfield` crean órdenes sin prompt: no sirven para generar.
- Aprobar desde Telegram deja la pieza pendiente: falta que un director lance lo aprobado.
- El director publica antes de recibir el veredicto de su propia revisión.
- `/opt/homebrew/opt/python@3.15/bin/python3.15` está sustituido por un guion: yt-dlp falla desde Python.
- El formato exacto del saldo que da el CLI de Higgsfield está sin comprobar: si no se entiende, no se gasta.
