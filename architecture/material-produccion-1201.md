# Material de producción real para los talleres de diseño (MAT1201 · 01-12-2026)

Contrato de la dirección (Claude), por petición de Maggasukha (chat de producción, 01-12 17:52): aprobados 00–03 de #3
«Una solución para la paz :)» y sus recomendaciones; siguen 04–06; antes y junto a ellos, los agentes de diseño
**consiguen y generan material de producción profesional**: archivos, imágenes, documentos, investigaciones, informes y
noticias públicas actualizadas **con referencias literales**, bocetos de formato y estilo por escena y referencias de
diseño, y empiezan la **identidad gráfica audiovisual** de StarSeed (#14). 07 Higgsfield solo se prepara tras su
aprobación de 04–06, con créditos cotizados.

Los talleres ya corren en `scripts/puente/director_audiovisual.py` (planes PAZ1201 e IDA1201, commit 13716aa17f): lo que
falta es que el material sea **real** (web verificada, archivos descargados, renders), no solo texto de modelos.

## Tareas

### MAT1201C · Investigación web con citas literales verificadas (prioridad 98)
- `scripts/puente/investigacion_web.py`: para el INV de las etapas que un plan marca en `web` (PAZ1201 «05 Referencias»,
  IDA1201 «01 Auditoría y referencias»), investiga en la web con la flota gratuita (Hermes `hermes -z` con búsqueda
  web; la salida vacía de respuestas largas se lee de `~/.hermes/state.db`, lección de SDP1111) y devuelve el JSON
  estándar (`starseed-imaginacion-agentes/1`) en la misma `salida` del paso.
- Cada cita: texto literal (≤ 25 palabras), autor o medio, fecha de publicación, URL, fecha de consulta. **Verificación**
  en el A1: la URL responde 200 y la cita aparece en el texto de la página (comillas y espacios normalizados) →
  «verificada»; si no, «por verificar». Noticias de los últimos 12 meses. Sin inventar.
- En el director: `WEB_DISPONIBLE = True` y el INV de esas etapas pasa por aquí (no por el enjambre). Pruebas sin red.

### MAT1201A · Assets reales de Poly Haven y archivos con licencia (prioridad 96)
- `scripts/puente/assets_produccion.py`: al cerrarse «06 Assets» de un plan, lee el inventario, descarga de la API de
  Poly Haven (CC0) los HDRI, texturas y modelos nombrados (1k/2k) a la Maggabox
  (`<proyecto>/06 Assets…/polyhaven/<tipo>/<nombre>`) con `licencias.json`, y deja en Drive un índice con miniaturas
  ligeras. Lo que no es CC0 (tipografías, música) solo se lista con su licencia para que Maggasukha decida.
- Corre en un nodo con internet y la Maggabox a mano (la Mac, o la propia Maggabox). Pruebas sin red.

### MAT1201B · Bocetos de Blender reales (prioridad 96)
- Rehace el paso 3c del director (desactivado el 01-12): la aprobación sale de Maggasukha (historial de
  `expedientes.json` o la etapa «04 Bocetos Blender» de un plan que él aprobó, como PAZ1201), nunca del texto del modelo.
- Del FIN de «04 Bocetos Blender» (PAZ1201) y «04 Style frames y bocetos» (IDA1201) extrae los guiones bpy por escena.
  **Seguridad**: análisis estático antes de ejecutar (prohibidos `os`, `subprocess`, `socket`, `shutil`, `urllib`,
  `ctypes`, `importlib`, `exec`, `eval`, abrir rutas fuera de la carpeta de la escena), Blender 4.x con
  `--background --factory-startup --python-exit-code 1`, carpeta temporal propia, tiempo máximo, sin red si el sistema
  lo permite. Renders 960×540 (bocetos) o 1920×1080/1080×1920 (style frames) en la Mac; sin la Mac, en el A1.
- Entrega: PNG a la carpeta de Drive de la etapa (nueva orden `subir_archivo` del lado A1: `prd1201_a1.py` y
  `direccion_a1.py`; quita la ruta falsa `/mnt/gdrive`), `.blend` y renders a la Maggabox, manifiesto al contexto de
  MetaGenesis y un Doc índice con las imágenes. `direccion_a1.publicar` recibe también el plan (como `prd1201_a1.py`
  desde el 01-12) para no pisar Docs de otro plan. Higgsfield nunca.

### MAT1201D · Style frames de formato por escena con HyperFrames (prioridad 94)
- Del storyboard v3 de PAZ1201 (bocetos de formato y estilo por escena) y de las plantillas de IDA1201 «03», compone
  style frames en HyperFrames (CLI local) y los renderiza a PNG en 16:9, 9:16 y 4:5 con los tokens de la marca;
  entrega en Drive y la Maggabox como MAT1201B. Si el CLI no está, lo instala el nodo o lo dice; no lo finge.

## Reglas

Pruebas sin red de cada archivo; nada se publica fuera de la cuenta; Higgsfield y GPU de alquiler solo con la palabra de
Maggasukha y créditos cotizados; credenciales solo en su nodo; el nombre civil del fundador nunca aparece.
