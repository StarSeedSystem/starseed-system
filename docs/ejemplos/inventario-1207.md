# Inventario de funciones para grabación (EJM1207)

Fecha de inventario: 07-12-2026 / 08-12-2026
Objetivo: Registro de estado (vacía, rota, lenta, bien) y datos de ejemplo necesarios para cada función de la lista de grabación de la sesión EJM1207.

## 1. Cultura (`/network/culture`) y Red Cultural
- **Red Cultural (`/network/culture`)**:
  - *Estado actual*: Bien / Operativa.
  - *Datos de ejemplo necesarios*: Actividades y publicaciones de la comunidad ficticia "Semilla Cooperativa" en Fase Semilla (ej. montaje de panel solar comunitario, taller de cocina abierta con ingredientes locales).
  - *Arreglo probable*: Ninguno crítico.
- **Agenda Unificada**:
  - *Estado actual*: Lenta / Datos vacíos.
  - *Datos de ejemplo necesarios*: Eventos de calendario semanales (reunión de círculo, asamblea general, taller de red mesh).
- **«Para ti» y «Siguiendo» (Tendencias)**:
  - *Estado actual*: Vacía en cuenta nueva.
  - *Datos de ejemplo necesarios*: Publicaciones indexadas con etiquetas de tecnologías apropiadas (`#EnergiaSolar`, `#AguaDeLluvia`, `#FabLab`).
- **Buscador de páginas, grupos y comunidades**:
  - *Estado actual*: Funcional pero sin resultados enriquecidos.
  - *Datos de ejemplo necesarios*: Directorio de grupos de la comunidad (ej. "Comisión de Infraestructura", "Círculo de Educación").
- **Galería (`/galeria`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Fotografías documentales de prototipos de permacultura y mobiliario abierto.
- **Pizarra (`/pizarra`)**:
  - *Estado actual*: Bien con datos locales.
  - *Datos de ejemplo necesarios*: Diagramas de arquitectura de red mesh comunitaria y plano de huerto urbano.
- **Documentos y presentaciones (`/documentos`, `/presentacion/[id]`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Guías operativas de compostaje y manual del FabLab.
- **Estudio (`/estudio`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Grabaciones de asambleas pasadas y podcasts comunitarios sobre transición ecológica.
- **Llamadas (`/llamadas`)**:
  - *Estado actual*: Lenta / Requiere señal WebRTC de prueba.
  - *Datos de ejemplo necesarios*: Salas de videoconferencia persistentes de los círculos de trabajo.
- **Estudio de Voces (`/voces`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Modelos de voz sintética neutrales para síntesis de avisos comunitarios.
- **En vivo (`/estaciones/vivo/[sesion]`)**:
  - *Estado actual*: Vacía / En desarrollo de stream local.
  - *Datos de ejemplo necesarios*: Sesiones programadas de streaming de asamblea comunitaria.
- **Juegos en vivo (`/juego/[id]`, `/juego`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Simulaciones de gestión de recursos hídricos en comunidad descentralizada.
- **Multiverso (`/multiverso`)**:
  - *Estado actual*: Rota / Muestra 0 cuerpos en perspectiva «Yo».
  - *Datos de ejemplo necesarios*: Entidades espaciales vinculadas al perfil de usuario (cuerpos celestes de conocimiento, nodos de red personal).
  - *Arreglo probable*: `src/app/(app)/multiverso/page.tsx` o proveedor de cuerpos espaciales en `src/lib/multiverso/`.
- **Mundo de los avatares (`/mundo-avatares`)**:
  - *Estado actual*: Lenta («Poblando el mundo…»).
  - *Datos de ejemplo necesarios*: Posiciones iniciales de avatares en el espacio 3D de la plaza comunitaria virtual.
  - *Arreglo probable*: `src/app/(app)/mundo-avatares/page.tsx` optimización de carga de mallas y sincronización de avatares.
- **Sala XR (`/sala-xr`, `/sala-xr/[id]`)**:
  - *Estado actual*: Rota («Cargando…» constante en «Mis salas y escenas»).
  - *Datos de ejemplo necesarios*: Escenas XR precargadas para reuniones inmersivas del círculo de diseño.
  - *Arreglo probable*: `src/app/(app)/sala-xr/page.tsx` y cliente de escenas WebXR.
- **Biblioteca (`/library`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Catálogo de libros y manuales técnicos de tecnologías apropiadas en formato digital.
- **Traductor (`/navegador` o módulo de traducción)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Glosario multilingüe de términos técnicos locales y lenguas originarias.

## 2. Educación (`/network/education`) y Ecosistema Educativo
- **Ecosistema Educativo (`/network/education`)**:
  - *Estado actual*: Vacía de progreso personal.
  - *Datos de ejemplo necesarios*: Matriz de cursos y rutas formativas de la comunidad.
- **Red de Conocimiento (árbol, mapa 2D, galaxia 3D - `/conocimiento`)**:
  - *Estado actual*: Lenta en renderizado de galaxia 3D.
  - *Datos de ejemplo necesarios*: Nodos de conocimiento interconectados sobre permacultura, software libre y gobernanza.
- **Ruta de Ciencias de la Computación con «Crear mi itinerario» (`/network/education`, `/course/[id]`)**:
  - *Estado actual*: Sin camino elegido ni mentoras asignadas.
  - *Datos de ejemplo necesarios*: Itinerarios preconfigurados de aprendizaje autónomo y perfiles de mentoras de la comunidad.
  - *Arreglo probable*: `src/app/(app)/network/education/page.tsx` y gestor de itinerarios de usuario.
- **Wiki neuronal (`/wiki`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Entradas de wiki sobre protocolo de red mesh y gestión de agua.
- **Laboratorio (`/servicios`, `/app/[id]`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Experimentos activos de bioconstrucción y electrónica abierta.
- **Habilidades (`/insignias`)**:
  - *Estado actual*: Vacía.
  - *Datos de ejemplo necesarios*: Insignias de competencia validada por pares en soldadura, facilitación de asambleas y programación en Rust/TS.
  - *Arreglo probable*: `src/app/(app)/insignias/page.tsx` e inicializador de insignias de estudio.
- **Mentoría híbrida**:
  - *Estado actual*: No inicializada para cuenta de estudio.
  - *Datos de ejemplo necesarios*: Horarios de mentoría y canales de tutoría asignados.
- **Notas (`/recordatorios`, bloc de notas)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Anotaciones de estudio y apuntes de campo de permacultura.

## 3. Política (`/network/politics`) y Ecosistema Político
- **Legislativo, Ejecutivo, Judicial (`/network/politics`)**:
  - *Estado actual*: Funcional con estructuras base.
  - *Datos de ejemplo necesarios*: Decretos comunitarios vigentes, mandatos de delegados rotativos y registro de mediación de conflictos.
- **«Nueva propuesta» y Propuestas del mapa (`/network/politics`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Propuestas sobre instalación de sistema de captación pluvial en el centro social y presupuesto participativo.
- **Decisiones · Ontocracia y Delegación Líquida (`/decisiones`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Votaciones abiertas con delegación de voto en materia de energía renovable.
- **Programas en vivo (encuesta, lista, kanban, contador de votos, inscripción, reunión, acuerdos y tareas - `/programa`)**:
  - *Estado actual*: Funcional con vistas parciales.
  - *Datos de ejemplo necesarios*: Tableros Kanban de proyectos comunitarios, listas de asistencia a asamblea y actas de acuerdos.
- **Tabla de datos (`/tabla`, `/tabla/[id]`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Tablas estructuradas de inventario de herramientas del FabLab y consumo energético del centro social.

## 4. Común e Infraestructura
- **Cuenta con varios perfiles (`/cuenta`, `/profile`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Perfiles de prueba con roles diversificados (coordinador, facilitador de FabLab, aprendiz de red mesh).
- **Inicio y paneles de cada pilar (`/dashboard`, `/`)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Widgets personalizados con resumen de actividad de la Fase Semilla.
- **Astraura y su voz Aurora (`/aurora`, `/agent/astraura/...`)**:
  - *Estado actual*: Funcional conectada a backend o modo local.
  - *Datos de ejemplo necesarios*: Prompts de sistema y memorias contextuales del asistente comunitario Aurora.
- **Agenda (`/recordatorios`, eventos)**:
  - *Estado actual*: Bien.
  - *Datos de ejemplo necesarios*: Cita de asamblea quincenal, turno de cocina abierta y mantenimiento del FabLab.
