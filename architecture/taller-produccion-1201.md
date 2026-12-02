# Taller de producción de MetaGenesis (TPR1201 · 01-12-2026)

Contrato de la dirección (Claude). Pedido de Maggasukha (chat de producción, 01-12 22:42): los próximos pasos de #3
quedaron como documentos; se aprueba desarrollar el **contenido** de cada paso, en la carpeta de cada paso de la biblioteca
del proyecto, con **múltiples formatos de archivo** para producción: bocetos animados con Blender, referencias literales con
su formato para el vídeo, assets conseguidos y desarrollados con Blender, y la preparación profesional de Higgsfield por
partes; mejorar la dirección, los agentes y los bots de diseño con más herramientas (Librería de StarSeed OS, Astraura,
la Protomolécula, MetaGenesis y las capacidades de cómputo vinculadas). Los vídeos finales con Higgsfield vienen DESPUÉS,
cuando los pasos anteriores estén completos y aprobados.

## 1. Lo que ya está (commits `cd447ebafc` y siguientes; `scripts/puente/taller_produccion.py`, `bocetos_motor.py`)

- Un agente (Gemini 4 por Antigravity) convierte el Doc aprobado de la etapa en un **manifiesto JSON** (datos, no código).
- Motores deterministas en los medios de MetaGenesis:
  - **05 Referencias** (Mac): tarjetas de cita 16:9, 9:16 y 4:5 y rótulos con transparencia (Chrome sin pantalla, marca
    Trinity: Inter, Rajdhani, degradado zenith-horizonte-lógica, símbolo), capturas de cada fuente, obras libres de
    Wikimedia Commons con licencia, `referencias.csv/json`.
  - **06 Assets** (Maggabox, que tiene red y 364 GB libres): HDRI 2k, texturas y modelos 1k de Poly Haven (CC0) con
    licencias, inventario y miniaturas; tipografías con licencia; `pendientes.md` honesto (audio, capturas, voces).
  - **04 Bocetos** (Mac, Blender 5.2.3 LTS, Eevee): `bocetos_motor.py` construye cada escena desde su especificación
    (cámara, lente, movimiento, luz en Kelvin, HDRI, elementos y materiales de vidrio, metal y emisión, animación),
    renderiza la animática; el taller monta MP4 por escena, 3 fotogramas clave, hoja de contactos, montaje 16:9 y `.blend`.
  - **07 Higgsfield** (Mac): un paquete por toma (prompt, parámetros, entradas de 04 y 05) y **cotización exacta** con
    `higgsfield generate cost` (no crea trabajos ni sube imágenes). Nada se genera.
- Entrega: «Material de producción» en la carpeta del paso en Drive (lo ligero, por `prd1201_a1.py subir_archivos`) y en
  la Maggabox (todo); Doc índice y tarjeta 📦 en el canal. El director lo lanza solo al cerrarse cada etapa (2 a la vez).

## 2. Tareas del enjambre

### TPR1201A · Voces de referencia con Astraura (prioridad 96)
Del `manifiesto` de 06 (`voces`) y del guion aprobado, genera las voces de referencia (temp track) con los motores de voz
del OS (`src/lib/voces`, personalidades de Astraura con su voz y carácter constantes; biblia de voces del proyecto) en WAV
y MP3 por escena, en «06 Assets/Material de producción/voces», con su licencia (OmniVoice CC-BY-NC solo en canal sin
monetizar; si no, un motor comercial: se dice). Pruebas sin red.

### TPR1201B · Capturas reales de StarSeed OS (prioridad 96)
De `capturas_os` de 06: graba con Playwright (Chromium ya instalado en la Mac) cada pantalla y acción de
https://starseed-os.vercel.app (vídeo WebM/MP4 1920×1080 y PNG), sin datos privados de la cuenta (sesión de prueba o
pantallas públicas). En «06 Assets/Material de producción/capturas-os». Pruebas sin red.

### TPR1201C · Primer montaje por bloques (prioridad 95)
Con las animáticas de 04, las tarjetas y rótulos de 05 y la línea de tiempo del guion aprobado (01), arma con ffmpeg (o
HyperFrames si está) un **montaje de referencia** por bloque y las tres cápsulas 9:16, con la intro canónica «Génesis del
símbolo» delante en las piezas de ≥ 60 s. En «08 Montaje y finales/Material de producción». Sin Higgsfield.

### TPR1201D · Render repartido entre medios (prioridad 94)
Cuando la Mac está ocupada o apagada, `bocetos_motor.py` corre en el A1 (o en la Maggabox, tras instalar Blender con
`apt`): mismo motor, mismas salidas; elegir el medio por disponibilidad, CPU y disco (los medidores de capacidades).

### TPR1201E · El material en la Biblioteca y la Protomolécula (prioridad 93)
Cada entrega del taller se registra como objeto de la Biblioteca de la cuenta (capa «Producción StarSeed», BIB1201) y
queda editable con la Protomolécula (ProtoGenesis: propone, una persona acepta), sin ejecutar nada ajeno en el núcleo.

## 3. Reglas

Datos, nunca código de un modelo ejecutado tal cual; licencias registradas; nada de rostros de personas reales; Higgsfield
solo con la aprobación de Maggasukha toma por toma (la cotización sí se hace); la Mac va justa de disco: lo pesado vive en la
Maggabox; pruebas sin red.
