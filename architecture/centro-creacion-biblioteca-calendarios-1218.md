# Centro de Creación único, calendarios, Biblioteca y tabla de pruebas · contrato 1218

Petición de Maggasukha del 18-12. Contrato de la dirección (Claude) para las colas `cola-direccion-1218a…d`.
Convención: rutas de `main` de la Mac (e91e708062). «Medido» = comprobado en el navegador o en el código hoy.

## 0. Diagnóstico medido (18-12)

1. **Ningún calendario abre (causa raíz única).** `CalendarProvider` solo se monta en `src/app/(app)/app-providers.tsx`,
   y ese archivo NO se monta (Adenda 129: el layout de `(app)` monta `app-globals.tsx`, un conjunto curado). Sin
   proveedor, `useCalendar()` devuelve el valor de reserva con `sincrometroMode: 'off'`, `items: []` y
   `visibleLayers: {}`; `UnifiedCalendar` solo dibuja la rejilla con `gregoriano | astrologico | lunar`, así que no
   dibuja nada. Afecta a las 7 superficies que usan `UnifiedCalendar` (Hub, perfil, página, grupo, evento, cultura…)
   y al motor de alarmas (`AlarmScheduler`, `ActiveAlertModal`, también sin montar: los recordatorios nunca suenan).
   Medido en `starseed-os.vercel.app/hub?tab=calendar`: la pestaña abre, sin rejilla, y el selector de modo sin
   ninguno activo.
2. **Misma causa, otras víctimas.** `GlobalEntityCreator` (crear proyecto, grupo, página, partido, E.F., asamblea,
   comunidad, evento con `?createEntity=…`) y `StoriesProvider` (Historias) tampoco se montan. Medido:
   `/crear?createEntity=proyecto` no abre ningún diálogo y el parámetro se queda en la URL.
3. **La copia local de la Mac (puerto 9002) tarda más de 2,5 min en hidratar** con la memoria agotada (8,7 de 9,2 GB
   de intercambio). No es un fallo del código; en la Mac «nada abre» también por esto. Lo trata la dirección de
   capacidad (menos agentes locales, más nube/Cloudroom).
4. **Creación dispersa.** `/crear` (Lienzo, Editor, Fragua, Pizarras, Publicación), `/estudio` (DesignStudio),
   `/design-canvas`, `/pizarra`, `/pizarras`, `/protomolecula`, `/escena`, `/tabla`, `/documento/[id]`,
   `/presentacion/[id]`, `/convertir`, `/publicar`, `/publish`, los hosts globales `GlobalForgeHost` y
   `GlobalEditorHost`, `lienzo-composer`, `quick-publisher`, `social-crosspost`, y el catálogo de herramientas
   creativas `src/lib/library/puente-herramientas-creativas.ts` (Inkscape, Penpot, Krita, Blender, Kdenlive, Olive,
   Natron, OpenTimelineIO, HyperFrames, FFmpeg, Audacity, tldraw, Excalidraw). Ya existen piezas de colaboración en
   vivo (`src/lib/vivo/`: documento, tabla, presentación, escena 3D, pizarra, salas) y ventanas de escritorio
   (`src/components/desktop/desktop-store.ts`).
5. **Biblioteca.** Valoración solo local (`src/lib/library/ratings.ts`), comentarios por entidad
   (`item-comments.ts`), canal alpha/beta/estable en `versiones-os.tsx` y `os-release.ts`. No hay valoración por
   versión, ni reportes privados, ni visor de ramas no oficiales.
6. **Pruebas.** Mando › Pruebas tiene compilaciones, aparatos y comprobaciones con «Aprobar»
   (`pruebas-comprobaciones.json`, `scripts/puente/comprobaciones_prueba.py`). Falta una tabla única de pruebas de todo
   tipo con registro, aprobación, notas y filtros.

## 1. Calendarios (cola 1218a, urgente)

- **Montaje:** `CalendarProvider` envuelve `{children}` en el layout RAÍZ (`src/app/layout.tsx`, junto a los demás
  proveedores cliente; allí no aplica el React #310 del layout de `(app)`). `AlarmScheduler` y `ActiveAlertModal` se
  montan UNA vez como hermanos. Lo mismo, en tareas aparte: `GlobalEntityCreator` (con `Suspense` si lee la URL) y
  `StoriesProvider` (sin datos de demostración). `AuthGate` sigue SIN montarse (taparía contenido público).
- **Robustez:** el modo de reserva es `gregoriano`, nunca `off`; un modo desconocido dibuja la rejilla convencional.
  El modo guardado se lee en un efecto (sin diferencia entre servidor y cliente).
- **Tipos de calendario:** convencional (mes, semana, día, agenda), astrológico, lunar, gobernanza (plazos de votación),
  eventos del OS, recordatorios y alarmas, edificios (`piso-tablero`), órdenes de control de la malla, proyectos
  (§4.5) y externos (§1.1). Todos son capas del MISMO proveedor.
- **App propia (petición del 18-12):** app «Calendario» aparte del Hub Social en `/calendario`: es el MISMO calendario
  (mismo proveedor y mismas entradas) en una página independiente, que se abre desde el calendario del Hub («Abrir como
  app»), desde los widgets y desde cualquier enlace (`?fecha=`, `?vista=`). Va en el dock por defecto, igual que la app
  «Centro de Creación» (`/crear`), también en los docks ya guardados (migración que las añade una sola vez). El Hub, el
  perfil, las páginas, los grupos y los eventos siguen enseñando su agenda.
- **Persistencia:** las entradas propias sobreviven a recargar y viajan con la cuenta (claves sincronizadas). Las
  externas son de solo lectura salvo las de CalDAV con escritura.
- **Una entrada para todo el OS:** `agendar(item, origen)` en `src/lib/calendario/agendar.ts` para proyectos, eventos,
  asambleas, votaciones, recordatorios, widgets y Astraura.

### 1.1 Calendarios externos
- **iCalendar (.ics):** importar archivo, suscribirse por URL (`webcal://`/`https://`, por una ruta del servidor con
  límite de tamaño y tiempo) y exportar el propio. Analizador puro `src/lib/calendario/ics.ts` (VEVENT, RRULE
  diaria/semanal/mensual/anual, VALARM → recordatorios, UTC y TZID).
- **CalDAV en los dos sentidos** (Nextcloud, iCloud, Fastmail, Proton con Bridge): la persona escribe su usuario y
  contraseña de aplicación en StarSeed; se guardan en su bóveda de cuenta, nunca en código ni en registros.
- **Google y Microsoft:** OAuth solo cuando el dueño configure sus credenciales de cliente en variables de entorno.
  Sin ellas, la interfaz dice qué falta y no finge conexión. Ningún agente crea ni escribe esas credenciales.

## 2. Tabla de pruebas profesional en MetaGenesis (cola 1218b)

- **Modelo** `src/lib/pruebas/tabla-pruebas.ts`: `Prueba {id, titulo, tipo, area, plataforma, version, capa?, estado,
  resultado, aprobacion|null, notas[], observacionesFuturas, evidencia[], registradaPor, fecha}`.
  Tipos: unitaria, integración, extremo a extremo, malla por capa, aparato, rendimiento, seguridad, accesibilidad,
  visual, manual, nativa, IA. Estados: pendiente, en curso, superada, fallida, bloqueada.
- **Almacén:** `~/.starseed/produccion/pruebas-tabla.jsonl`, solo se añade (cada cambio es una línea). Escriben la
  API `/api/mando/pruebas/tabla` (con `guardianMando`) y la orden `scripts/puente/tabla_pruebas.py registrar`
  (directores, enjambre, director de pruebas).
- **Aprobar el funcionamiento** es SOLO del dueño desde su sesión. Ningún agente, director ni orden marca una prueba
  como aprobada (misma regla que `aprobada_por_dueno`).
- **Interfaz:** pestaña «Tabla» en Mando › Pruebas: columnas ordenables, filtros (estado, tipo, área, plataforma,
  versión, aprobadas, con notas, completadas), búsqueda, «Registrar prueba», «Aprobar», cajón de notas y observaciones
  para pruebas futuras, exportar CSV.
- **Se llena sola** con lo que ya existe: comprobaciones de prueba, rondas de aparatos, puertas del enjambre (tsc,
  vitest, pytest) y el catálogo de la malla (`claude/pruebas/catalogo-malla-completo-1130.md`).

## 3. Biblioteca: valoraciones, comentarios, reportes y versiones (cola 1218b)

- **Reseñas por versión** `src/lib/library/resenas.ts`: `{paqueteId, version, estrellas 1–5, texto, autor, fecha}`,
  media por versión y total. Compatible con `ratings.ts` (la estrella local pasa a ser tu reseña de la versión
  instalada). Lo público viaja por el mismo canal de comentarios de entidad (`item-comments.ts`).
- **Reportes privados** (fallo o mal uso) `src/lib/library/reportes.ts` + `/api/biblioteca/reportes`: NUNCA salen en
  los comentarios; van a quien mantiene ESA versión (manifiesto del paquete; para StarSeed OS, la cola de errores de
  MetaGenesis y el Chat Director). Llevan versión, plataforma, pasos y, solo si la persona acepta, registros.
- **Visor de versiones:** oficiales, pruebas públicas (`latest-prueba.json`), réplicas públicas (variaciones) y ramas,
  cada una con su etiqueta; instalar la elegida pasa por el flujo de instalación de siempre.
- **StarSeed OS:** la ficha incluye la última versión de prueba pública, y la oficial se etiqueta «beta» por ahora
  (`OS_CANAL = "beta"`). Cambiar la etiqueta no compila nada; una compilación nueva sigue necesitando el visto bueno.

## 4. Centro de Creación único (colas 1218c y 1218d)

### 4.1 Registro y pestañas
- `src/lib/creacion/registro.ts`: `HerramientaCreacion {id, nombre, icono, area, ruta?, cargar() (perezosa), ventana:
  boolean, origen: os|biblioteca|cuenta|nodo-publico, visibilidad: privada|publica|malla, permisos, ajustes}`. Reúne
  TODO lo de §0.4 sin perder nada: las rutas viejas siguen abriendo (envoltorio o redirección a la pestaña).
- `src/lib/creacion/pestanas.ts`: pestañas por cuenta (añadir, quitar, ordenar, renombrar, propias), guardadas en una
  clave sincronizada. Por defecto: Lienzo y Editor universales · Creadores (páginas, nodos públicos, entidades
  federativas, comunidades, eventos, asambleas, partidos, grupos, proyectos) · Fragua de widgets · Pizarras ·
  Publicación (política, educación, cultura; destino y etiquetas) · Estudio de diseño multiformato · Escenas 3D ·
  Documentos · Tablas de datos · Conversor · Diseños · Proyectos.
- **Ajustes por tipo de cuenta y de nodo**: herramientas públicas de un nodo público, privadas por cuenta, compartidas
  por la malla o cualquier capa (`visibilidad`).

### 4.2 Ventanas y control
- Cada herramienta abre como pestaña del centro o como ventana movible desde cualquier parte:
  `abrirHerramientaCreacion(id, {ventana})` (evento `starseed:creacion:abrir`), ventanas del escritorio
  (`desktop-store`, tipo de contenido `creacion`), host global montado una vez.
- Astraura y la Protomolécula las controlan en pantalla (el mismo bus) o por detrás con `/api/creacion/orden`
  (abrir, cerrar, listar, ejecutar acción) desde cualquier canal, con los niveles de `control-remoto/niveles.ts`
  (ver, controlar, modificar, administrar) y la compuerta de confirmación del control directo para lo destructivo.

### 4.3 Clic derecho
- Sobre cualquier elemento: «Editar» si es tuyo; si no, «Crear versión alternativa» privada o pública (sistema de
  variaciones públicas existente). Propiedad pura en `src/lib/creacion/propiedad.ts`.

### 4.4 Diseños
- `src/lib/creacion/disenos.ts`: temas, estilos e identidades gráficas como proyectos propios o vinculados: tokens
  (colores, tipografías, radios, espaciado, movimiento), referencias y recursos en cualquier formato (Biblioteca, URL,
  canal). Se aplican como tema del OS o de una página/proyecto; se publican en la Biblioteca.

### 4.5 Proyectos
- `src/lib/creacion/proyectos.ts` (integra `src/lib/proyectos/openproject.ts`): privado o público; de un perfil, página,
  grupo, entidad federativa o área (política, educación, cultura); personal o compartido. Vínculos a páginas,
  mensajes, publicaciones, apps, archivos, bibliotecas, carpetas, canales, estaciones, cerebros, nodos y neuronas.
  Permisos, participantes, fechas e hitos, tipo, ajustes, diseños vinculados, presentación (página propia, app o el
  formato por defecto de su tipo), áreas de trabajo con pizarras.
- Fechas e hitos → capa «proyectos» del calendario (`agendar`), recordatorios, widgets y eventos.
- **Colaboración en tiempo real** sobre `src/lib/vivo/`: varias personas en el mismo archivo, presencia por área y
  registro de acciones en vivo.
- Astraura y la Protomolécula los gestionan (crear, resumir, añadir áreas o tareas, vincular).

### 4.6 Herramientas nativas desde la Biblioteca
- Análisis de los repos de la Biblioteca para editores profesionales de foto, vídeo y audio (licencia, plataformas,
  modo de integración: web incrustada, lanzador nativo o CLI). Cada una se vincula a su área del centro y es
  configurable por persona, Protomolécula, Astraura, agentes y bots. Instalar una app nativa que requiera compilar o
  reinstalar StarSeed OS necesita el visto bueno de Maggasukha.

## 5. Criterios de aceptación (lo que la dirección comprueba en el navegador)
1. `/hub?tab=calendar`, `/calendario`, perfil, página, grupo y evento enseñan la rejilla del mes; añadir una entrada
   la deja tras recargar; un recordatorio a 1 min suena.
2. Un `.ics` importado y uno suscrito aparecen como capa propia; exportar devuelve un `.ics` válido.
3. `/crear?createEntity=proyecto` abre el creador de proyectos.
4. Mando › Pruebas › Tabla: registrar, filtrar «completadas», añadir nota; «Aprobar» solo desde la sesión del dueño.
5. Ficha de una app: reseña de la versión instalada, reporte privado que no aparece en comentarios, visor con ramas;
   StarSeed OS dice «Oficial · beta» y enseña la última prueba pública.
6. `/crear`: pestañas editables; cada herramienta abre en pestaña y en ventana; Astraura abre una por orden; clic
   derecho edita o crea versión; Diseños y Proyectos crean, vinculan y sincronizan con el calendario; dos sesiones
   ven la presencia y el registro de acciones de la otra.

## 6. Lo que falló al probarlo de verdad y cómo queda (PRB0102A · 2-01-2027)
Probado en Chromium con una base local y cuentas inventadas. Lo que no cumplía el §5 estaba en el código, no en el banco.

- **Calendario.** Repeticiones, avisos y fusión entre aparatos viven en `src/lib/calendario/{recurrencia,avisos,fusion}.ts`
  (módulos puros). Toda pantalla que pinte entradas de un día pasa por `recurrencia`: comparar `date` a secas escondía
  las repetidas. Un aviso se apunta al sonar para no repetirse al recargar, y su ventana es opaca.
- **Desplegables dentro de diálogos.** `select`, `popover`, `dropdown-menu`, `menubar` y `tooltip` van en `z-[130]`, por
  encima de los diálogos. Con menos, el menú se abre detrás. Guardia: `ui/__tests__/capas-sobre-dialogo.test.ts`.
- **Proyectos.** Un proyecto compartido vive en la fila de quien lo creó; las demás personas lo leen y escriben allí, nunca
  en una copia suya. Las áreas (`proyectos-areas.ts`) abren el mismo espacio para todas.
- **Diseños.** «Aplicar como tema» pasa por `disenos-tema.ts` y usa el formato común de tema completo.
- **Reseñas.** La nube (`resenas-nube.ts`) es la fuente; lo local es respaldo sin conexión. Cada quien borra solo lo suyo.
- **Ventanas.** Un solo anfitrión, perezoso, en `app-globals.tsx`. Con dos, cada orden abría dos ventanas.
- **Temas.** Se guardan, instalan, comparten y borran en Cuenta › Personalización (`SeccionTemas`).
- **Lecturas que una persona espera.** El freno de consumo (`lib/consumo/guardian.ts`) pone en cola las lecturas pasadas las
  30 primeras, y abrir un proyecto esperaba de 12 a 23 s detrás de lecturas de fondo. Lo que se abre con un clic se marca
  con `senalEsencial(20_000)` o `{ esencial: true }`; los sondeos de fondo, nunca.
  Además, lo pedido hasta 4 s después de un toque o una tecla no hace cola (12 por minuto como mucho, y gasta ficha igual).
- `POST/GET /api/creacion/proyectos` usa el cliente del navegador en el servidor y ninguna pantalla la llama: no sirve aún.

**Abrir algo y quitar el cifrado (2-01).** Al abrir un documento, tabla, escena o sala de juego compartidos, TODAS las lecturas de
la apertura son esenciales: la fila, el permiso y la primera lectura del motor. Bastaba una sin marcar para quedarse en «Abriendo…».
Quitar el cifrado también va entero como esencial. `listMemoryFiles(…, { estricta: true })` lanza si no pudo leer: «falló» no es «no
hay ninguna». Sin ello, un corte al quitar borraba la configuración con memorias aún cifradas, y una copia podía salir en claro.
