# Guion de grabación y comprobación final (EJM1207)

**Viewport:** 1280 × 720 a 1.5× (1920 × 1080 efectivo) · **Reloj virtual:** 30 fps · **Cuenta de estudio:** `estudio@starseed.local` (perfil: Coordinador Fase Semilla) · **Entorno:** localhost:3000 (Next.js dev) · **Privacidad:** Sin nombre civil, correo, rutas de usuario ni IPs en pantalla.

---

## Cultura · Red Cultural

### 1. Red Cultural (`/network/culture`)
- **Ruta:** `/network/culture`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Feed cargado con 3 actividades de "Semilla Cooperativa"
- **Pasos:**
  1. `t=0.0s` Scroll 300 px abajo (lectura feed)
  2. `t=1.2s` Click en tarjeta "Montaje panel solar comunitario" → abre detalle
  3. `t=2.5s` Click pestaña "Participantes" → lista 4 perfiles ficticios
  4. `t=3.8s` Click "Volver" (breadcrumb) → feed
  5. `t=4.5s` Click filtro "Siguiendo" → feed filtrado
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/01-red-cultural.png`

### 2. Agenda Unificada
- **Ruta:** `/network/culture` → pestaña "Agenda"
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Vista mes con 4 eventos semanales
- **Pasos:**
  1. `t=0.0s` Click evento "Reunión de círculo" (mar 10 dic) → modal detalle
  2. `t=1.0s` Click "Unirse" → toast confirmación
  3. `t=1.8s` Click "×" cerrar modal → vista mes
  4. `t=2.5s` Click flecha "Semana" → vista semana
  5. `t=3.2s` Drag evento "Taller red mesh" 30 min adelante → auto-guardado
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/02-agenda-unificada.png`

### 3. «Para ti» y «Siguiendo» (Tendencias)
- **Ruta:** `/network/culture` → pestaña "Tendencias"
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 6 tarjetas con etiquetas `#EnergiaSolar`, `#AguaDeLluvia`, `#FabLab`
- **Pasos:**
  1. `t=0.0s` Click etiqueta `#EnergiaSolar` → filtra 3 resultados
  2. `t=1.0s` Click "Ver todos" → página búsqueda con tag
  3. `t=2.0s` Click "Siguiendo" (tab) → feed personalizado
  4. `t=3.0s` Scroll 200 px → carga infinita 3 más
- **Duración:** 4.5 s
- **Captura:** `docs/ejemplos/capturas/03-tendencias.png`

### 4. Buscador de páginas, grupos y comunidades
- **Ruta:** `/buscar`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Input vacío, sugerencias recientes vacías
- **Pasos:**
  1. `t=0.0s` Tecla "Comisión" → autocomplete muestra "Comisión de Infraestructura"
  2. `t=0.8s` Enter → resultados: 2 grupos, 1 página
  3. `t=1.5s` Click grupo "Comisión de Infraestructura" → vista grupo
  4. `t=2.5s` Click pestaña "Miembros" → 6 avatares ficticios
  5. `t=3.5s` Click "Volver a resultados" → lista
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/04-buscador.png`

### 5. Galería (`/galeria`)
- **Ruta:** `/galeria`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Grid 12 imágenes (permacultura, mobiliario abierto)
- **Pasos:**
  1. `t=0.0s` Hover 3.ª imagen → zoom sutil + tooltip "Huerto urbano fase 2"
  2. `t=1.0s` Click → lightbox a pantalla completa
  3. `t=1.8s` Tecla `→` (siguiente) ×3 → navegación fluida
  4. `t=3.5s` Tecla `Esc` → cierre lightbox
  5. `t=4.0s` Click filtro "Documental" → grid filtrado 7 items
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/05-galeria.png`

### 6. Pizarra (`/pizarra`)
- **Ruta:** `/pizarra`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Canvas con diagrama red mesh + plano huerto (viewport centrado)
- **Pasos:**
  1. `t=0.0s` Click herramienta "Mano" → pan 200 px derecha
  2. `t=1.0s` Click herramienta "Nota" → click canvas → escribe "Revisar cableado Nodo 3"
  3. `t=3.0s` Click "Seleccionar" → drag selección múltiple 2 nodos
  4. `t=4.0s` Click "Agrupar" (toolbar) → grupo creado
  5. `t=4.8s` Click "Exportar PNG" → descarga automática
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/06-pizarra.png`

### 7. Documentos y presentaciones
- **Ruta:** `/documentos` → click "Guía compostaje comunitario"
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Lista 4 documentos, 1 presentación
- **Pasos:**
  1. `t=0.0s` Click documento → editor modo lectura
  2. `t=1.0s` Scroll 500 px → encabezados navegables (sidebar derecho)
  3. `t=2.0s` Click "Presentar" → modo presentación a pantalla completa
  4. `t=2.8s` Tecla `→` ×4 → avance diapositivas
  5. `t=4.5s` Tecla `Esc` → salida presentación
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/07-documentos.png`

### 8. Estudio (`/estudio`)
- **Ruta:** `/estudio`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Lista 3 grabaciones + 2 podcasts
- **Pasos:**
  1. `t=0.0s` Click "Asamblea 2026-11-15" → reproductor carga
  2. `t=1.2s` Click play → barra progreso avanza
  3. `t=2.5s` Click capítulo "Decisiones energía" (timestamp 12:30) → seek
  4. `t=3.5s` Click "×" → vuelta a lista
  5. `t=4.0s` Click podcast "Transición ecológica ep.3" → play 2 s
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/08-estudio.png`

### 9. Llamadas (`/llamadas`)
- **Ruta:** `/llamadas`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 3 salas persistentes (Círculo Infra, Círculo Edu, Círculo Gov)
- **Pasos:**
  1. `t=0.0s` Click "Unirse" en "Círculo Infra" → pre-join (mic/cam off)
  2. `t=1.5s` Click "Entrar" → sala WebRTC carga (señal local)
  3. `t=3.0s` Click icono "Compartir pantalla" → selector nativo
  4. `t=4.0s` Click "Detener compartir" → vuelta a video
  5. `t=5.0s` Click "Salir" → confirmación → lista salas
- **Duración:** 7.0 s
- **Captura:** `docs/ejemplos/capturas/09-llamadas.png`

### 10. Estudio de Voces (`/voces`)
- **Ruta:** `/voces`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 4 voces sintéticas neutrales listadas
- **Pasos:**
  1. `t=0.0s` Click "Probar" en voz "Comunitaria Neutra" → síntesis "Próxima asamblea el martes"
  2. `t=2.0s` Ajusta slider "Velocidad" a 1.2× → reproueba
  3. `t=3.0s` Click "Guardar como aviso" → modal nombre "Aviso asamblea"
  4. `t=4.0s` Click "Confirmar" → toast "Aviso creado"
  5. `t=4.5s` Click pestaña "Mis avisos" → lista con el nuevo
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/10-voces.png`

### 11. En vivo (`/estaciones/vivo/[sesion]`)
- **Ruta:** `/estaciones/vivo/asamblea-semanal-001`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Página sesión programada (contador regresivo, chat lateral)
- **Pasos:**
  1. `t=0.0s` Scroll a chat → escribe "Prueba de streaming local"
  2. `t=1.5s` Enter → mensaje aparece con avatar ficticio
  3. `t=2.0s` Click "Iniciar stream" (solo organizador) → estado "En vivo"
  4. `t=3.0s` Click overlay "Compartir" → copia enlace
  5. `t=4.0s` Click "Finalizar" → confirmación → estado "Finalizada"
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/11-en-vivo.png`

### 12. Juegos en vivo (`/juego/gestion-hidrica-01`)
- **Ruta:** `/juego/gestion-hidrica-01`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Lobby 3/4 jugadores (avatares ficticios), botón "Iniciar"
- **Pasos:**
  1. `t=0.0s` Click "Iniciar" → tablero carga (mapa cuenca + recursos)
  2. `t=2.0s` Click hexágono "Nacimiento río" → panel acción "Captar agua"
  3. `t=3.0s` Click "Confirmar" → animación recurso +1
  4. `t=4.0s` Click "Pasar turno" → turno siguiente (IA)
  5. `t=5.0s` Click "Salir partida" → confirmación → lobby
- **Duración:** 7.0 s
- **Captura:** `docs/ejemplos/capturas/12-juegos-vivo.png`

### 13. Multiverso (`/multiverso`)
- **Ruta:** `/multiverso`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Perspectiva "Yo" con 3 cuerpos celestes (Conocimiento, Red, Gobernanza)
- **Pasos:**
  1. `t=0.0s` Click cuerpo "Conocimiento" → zoom órbita + panel lateral nodos
  2. `t=1.5s` Click nodo "Red mesh" → detalle técnico (fuente real)
  3. `t=2.5s` Click "Volver" → vista órbita
  4. `t=3.0s` Selector perspectiva "Nosotros" → 2 comunidades hermanas aparecen
  5. `t=4.0s` Click comunidad "Fruto Norte" → ficha resumen
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/13-multiverso.png`

### 14. Mundo de los avatares (`/mundo-avatares`)
- **Ruta:** `/mundo-avatares`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Plaza comunitaria 3D, 4 avatares en posiciones iniciales
- **Pasos:**
  1. `t=0.0s` WASD mover avatar 5 m hacia fuente central
  2. `t=2.0s` Click avatar "Facilitador FabLab" → burbuja chat "Bienvenido al FabLab"
  3. `t=3.0s` Tecla `E` interactuar → panel actividad "Taller soldadura"
  4. `t=4.0s` Click "Unirse" → teletransporte a zona FabLab
  5. `t=5.0s` Click menú hamburguesa → "Salir mundo" → confirmación
- **Duración:** 7.0 s
- **Captura:** `docs/ejemplos/capturas/14-mundo-avatares.png`

### 15. Sala XR (`/sala-xr/reunion-diseno-01`)
- **Ruta:** `/sala-xr/reunion-diseno-01`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Escena precargada (mesa circular, pizarra 3D, 3 avatares)
- **Pasos:**
  1. `t=0.0s` Click "Entrar en XR" → solicitud permisos WebXR (mock local)
  2. `t=2.0s` Controladores: agarra bolígrafo virtual → escribe en pizarra "Próximos pasos"
  3. `t=4.0s` Teletransporte (joystick) → junto a avatar "Diseñadora"
  4. `t=5.0s` Click menú muñeca → "Salir sala" → confirmación → vista 2D
- **Duración:** 7.0 s
- **Captura:** `docs/ejemplos/capturas/15-sala-xr.png`

### 16. Biblioteca (`/library`)
- **Ruta:** `/library`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Catálogo 15 items (libros, manuales tecnologías apropiadas)
- **Pasos:**
  1. `t=0.0s` Filtro "Energía" → 4 resultados
  2. `t=0.8s` Click "Manual paneles solares comunitarios" → vista detalle + PDF embed
  3. `t=1.8s` Scroll PDF 2 páginas → zoom 150%
  4. `t=3.0s` Click "Descargar" → descarga inicia
  5. `t=3.8s` Click "Volver" → catálogo filtrado
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/16-biblioteca.png`

### 17. Traductor (`/navegador` → módulo traducción)
- **Ruta:** `/navegador` → click icono traducción (barra superior)
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Panel lateral, texto origen "Captación pluvial", destino "Quechua"
- **Pasos:**
  1. `t=0.0s` Click dropdown destino → selecciona "Aymara"
  2. `t=0.8s` Click "Traducir" → resultado "Uma qancha" + glosario técnico
  3. `t=1.5s` Click "Copiar" → toast "Copiado"
  4. `t=2.0s` Click "Historial" → lista 3 traducciones previas
  5. `t=2.8s` Click "×" cerrar panel → página navegar
- **Duración:** 4.0 s
- **Captura:** `docs/ejemplos/capturas/17-traductor.png`

---

## Educación · Ecosistema Educativo

### 18. Ecosistema Educativo (`/network/education`)
- **Ruta:** `/network/education`
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Dashboard con 3 rutas sugeridas, progreso 0%
- **Pasos:**
  1. `t=0.0s` Click "Ver todas las rutas" → grid 6 rutas
  2. `t=1.0s` Click "Permacultura aplicada" → detalle ruta (módulos, mentoras)
  3. `t=2.0s` Click "Inscribirme" → confirmación → badge "Inscrito"
  4. `t=3.0s` Click "Mi progreso" → vista personal con ruta activa
  5. `t=3.8s` Click módulo 1 "Diseño de zonas" → comienza lección
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/18-ecosistema-educativo.png`

### 19. Red de Conocimiento (`/conocimiento`)
- **Ruta:** `/conocimiento`
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Vista galaxia 3D (50 nodos), controles vista árbol/mapa/galaxia
- **Pasos:**
  1. `t=0.0s` Click selector "Árbol" → transición suave a jerarquía
  2. `t=1.5s` Click nodo "Gobernanza" → expandir hijos (3 niveles)
  3. `t=2.5s` Click "Mapa 2D" → vista fuerza-dirigida
  4. `t=3.5s` Drag canvas → pan + zoom rueda → foco clúster "Agua"
  5. `t=5.0s` Click "Galaxia" → vuelta 3D, auto-rotación lenta
- **Duración:** 6.5 s
- **Captura:** `docs/ejemplos/capturas/19-red-conocimiento.png`

### 20. Ruta Ciencias Computación + «Crear mi itinerario»
- **Ruta:** `/network/education` → pestaña "Ciencias Computación"
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Ruta base vacía, botón "Crear mi itinerario"
- **Pasos:**
  1. `t=0.0s` Click "Crear mi itinerario" → wizard 3 pasos
  2. `t=0.5s` Paso 1: Selecciona "Rust", "TS", "Sistemas distribuidos" → Siguiente
  3. `t=2.0s` Paso 2: Elige mentora "Ingeniera sistemas" (avatar ficticio) → Siguiente
  4. `t=3.0s` Paso 3: Confirma 12 semanas, 6 h/sem → "Generar"
  5. `t=4.0s` Vista itinerario generado con hitos semanales
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/20-ruta-computacion.png`

### 21. Wiki neuronal (`/wiki`)
- **Ruta:** `/wiki`
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Página principal con 5 entradas destacadas
- **Pasos:**
  1. `t=0.0s` Click "Protocolo red mesh comunitaria" → artículo con enlaces internos
  2. `t=1.0s` Click enlace "Topología híbrida" → navegación wiki
  3. `t=2.0s` Click "Editar" (solo estudio) → editor markdown carga
  4. `t=3.0s` Escribe "— Actualizado 2026-12" al final → "Guardar borrador"
  5. `t=4.0s` Click "Ver historial" → 2 revisiones listadas
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/21-wiki-neuronal.png`

### 22. Laboratorio (`/servicios` → `/app/bioconstruccion-01`)
- **Ruta:** `/servicios` → click "Bioconstrucción experimental"
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** App cargada con 2 experimentos activos
- **Pasos:**
  1. `t=0.0s` Click "Nuevo experimento" → formulario tipo "Bioconstrucción"
  2. `t=1.0s` Completa: "Ladrillo micelio v2", "Fase: secado", "Datos: humedad 45%" → Guardar
  3. `t=3.0s` Click experimento nuevo → panel seguimiento (gráfica humedad 7 días)
  4. `t=4.0s` Click "Añadir medición" → 42% → punto aparece en gráfica
  5. `t=5.0s` Click "Exportar CSV" → descarga
- **Duración:** 6.5 s
- **Captura:** `docs/ejemplos/capturas/22-laboratorio.png`

### 23. Habilidades / Insignias (`/insignias`)
- **Ruta:** `/insignias`
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** 3 insignias desbloqueadas (Soldadura, Facilitación, Rust/TS), 5 por validar
- **Pasos:**
  1. `t=0.0s` Click insignia "Soldadura" → detalle: validador, fecha, evidencia (foto)
  2. `t=1.5s` Click "Ver evidencia" → lightbox imagen certificado
  3. `t=2.5s` Click "Solicitar validación" en "Programación Rust" → modal test
  4. `t=3.5s` Completa test 5 preguntas → "Enviar" → "En revisión"
  5. `t=5.0s` Click "Mi perfil público" → badges visibles
- **Duración:** 6.5 s
- **Captura:** `docs/ejemplos/capturas/23-insignias.png`

### 24. Mentoría híbrida
- **Ruta:** `/network/education` → pestaña "Mentoría"
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Horario semanal con 2 slots asignados (mentora sistemas)
- **Pasos:**
  1. `t=0.0s` Click slot "Mié 18:00" → detalle sesión + enlace llamada
  2. `t=1.0s` Click "Unirse a llamada" → pre-join (mock)
  3. `t=2.0s` Click "Chat tutoría" → historial 4 mensajes
  4. `t=3.0s` Escribe "Duda sobre ownership en Rust" → Enter
  5. `t=4.0s` Click "Volver" → horario
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/24-mentoria.png`

### 25. Notas / Bloc (`/recordatorios`)
- **Ruta:** `/recordatorios`
- **Perfil:** Aprendiz red mesh
- **Estado inicial:** Lista 4 notas (2 estudio, 2 campo permacultura)
- **Pasos:**
  1. `t=0.0s` Click "Nueva nota" → editor rápido
  2. `t=0.5s` Título "Observación zona 3", cuerpo "Humedad suelo óptima tras lluvia", tag #permacultura → Guardar
  3. `t=2.0s` Click nota nueva → vista completa
  4. `t=2.8s` Click "Adjuntar foto" → selector → confirma (mock)
  5. `t=4.0s` Click "×" → lista actualizada
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/25-notas.png`

---

## Política · Ecosistema Político

### 26. Legislativo, Ejecutivo, Judicial (`/network/politics`)
- **Ruta:** `/network/politics`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 3 tabs con estructuras base + 2 decretos vigentes
- **Pasos:**
  1. `t=0.0s` Click tab "Legislativo" → lista propuestas en tramitación
  2. `t=1.0s` Click "Decreto energía renovable" → texto completo + estado "Vigente"
  3. `t=2.0s` Click tab "Ejecutivo" → mandatos delegados rotativos (3 activos)
  4. `t=3.0s` Click delegado "Infraestructura" → ficha + contacto
  5. `t=4.0s` Click tab "Judicial" → registro mediación 1 caso resuelto
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/26-politica-tres-poderes.png`

### 27. «Nueva propuesta» y Propuestas del mapa
- **Ruta:** `/network/politics` → click "Nueva propuesta"
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Formulario vacío, catálogo tecnologías apropiadas cargado
- **Pasos:**
  1. `t=0.0s` Título "Sistema captación pluvial centro social"
  2. `t=1.0s` Descripción: "Instalación 5000L + filtrado, presupuesto participativo" (fuente: catálogo)
  3. `t=2.5s` Selector tecnología: "Agua de lluvia" → auto-rellena campos técnicos
  4. `t=3.5s` Click "Publicar borrador" → toast "Propuesta #47 creada"
  5. `t=4.0s` Click "Ver en mapa" → marcador aparece en plaza central
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/27-nueva-propuesta.png`

### 28. Decisiones · Ontocracia y Delegación Líquida (`/decisiones`)
- **Ruta:** `/decisiones`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 2 votaciones abiertas (Energía, Agua), delegación configurable
- **Pasos:**
  1. `t=0.0s` Click "Energía renovable: Sí/No/Abstención" → panel voto
  2. `t=1.0s` Click "Delegar en: Ingeniera sistemas" → avatar seleccionado
  3. `t=2.0s` Click "Confirmar delegación" → toast "Voto delegado"
  4. `t=2.8s` Click votación "Agua" → ve opción "Delegación en cadena" activa
  5. `t=3.8s` Click "Resultados en tiempo real" → gráfica barras animada
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/28-decisiones.png`

### 29. Programas en vivo (`/programa/asamblea-quincenal-12`)
- **Ruta:** `/programa/asamblea-quincenal-12`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Vista kanban (Por hacer, En curso, Hecho), contador votos, inscripción
- **Pasos:**
  1. `t=0.0s` Click tab "Kanban" → arrastra tarjeta "Revisión presupuesto" a "En curso"
  2. `t=1.5s` Click tab "Votos" → gráfico 12/15 a favor
  3. `t=2.5s` Click tab "Inscripción" → lista 18 confirmados + 3 lista espera
  4. `t=3.5s` Click "Reunión" → orden del día 5 puntos + timer
  5. `t=4.5s` Click "Acuerdos" → 3 acuerdos previos con tareas asignadas
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/29-programas-vivo.png`

### 30. Tabla de datos (`/tabla/inventario-fablab`)
- **Ruta:** `/tabla/inventario-fablab`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Tabla 25 filas (herramienta, estado, ubicación, responsable), filtros arriba
- **Pasos:**
  1. `t=0.0s` Click filtro "Estado" → selecciona "En mantenimiento" → 3 filas
  2. `t=1.0s` Click columna "Responsable" → ordena A-Z
  3. `t=1.8s` Click fila "Soldadora TIG" → modal edición → cambia a "Disponible"
  4. `t=3.0s` Click "Guardar" → fila actualizada, filtro se limpia
  5. `t=3.8s` Click "Exportar" → menú → "CSV" → descarga
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/30-tabla-datos.png`

---

## Común e Infraestructura

### 31. Cuenta con varios perfiles (`/cuenta`)
- **Ruta:** `/cuenta`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Perfil actual + 2 alternativos (Facilitador FabLab, Aprendiz red mesh)
- **Pasos:**
  1. `t=0.0s` Click avatar esquina superior → menú perfiles
  2. `t=0.5s` Click "Facilitador FabLab" → transición suave (spinner 300 ms)
  3. `t=1.5s` Dashboard actualizado: widgets FabLab, sin widgets Cultura
  4. `t=2.5s` Click menú → "Aprendiz red mesh" → transición
  5. `t=3.5s` Dashboard: widgets Educación, progreso ruta visible
- **Duración:** 5.0 s
- **Captura:** `docs/ejemplos/capturas/31-cuenta-perfiles.png`

### 32. Inicio y paneles de cada pilar (`/dashboard`)
- **Ruta:** `/dashboard`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** 4 paneles cardinales (Cultura, Educación, Política, Común) + centro actividad
- **Pasos:**
  1. `t=0.0s` Hover panel Cultura → brillo borde + tooltip "3 actividades nuevas"
  2. `t=1.0s` Click panel Cultura → expande a vista detalle (slide desde izquierda)
  3. `t=2.0s` Click "×" contrae → dashboard
  4. `t=2.8s` Click panel Educación → expande (slide derecha)
  5. `t=3.8s` Click centro actividad "Asamblea en 2h" → navega a programa
- **Duración:** 5.5 s
- **Captura:** `docs/ejemplos/capturas/32-dashboard-pilares.png`

### 33. Astraura y voz Aurora (`/aurora`)
- **Ruta:** `/aurora`
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Chat con 3 mensajes previos (contexto comunidad), input activo
- **Pasos:**
  1. `t=0.0s` Escribe "Resumen decisiones energía esta semana" → Enter
  2. `t=1.5s` Streaming respuesta (simulado 2 s) → markdown renderizado
  3. `t=4.0s` Click "Voz Aurora" (icono altavoz) → síntesis voz "Resumen: tres decisiones..."
  4. `t=6.0s` Click "Nueva conversación" → limpia historial
  5. `t=6.5s` Escribe "Próximos pasos FabLab" → Enter → respuesta contextual
- **Duración:** 8.0 s
- **Captura:** `docs/ejemplos/capturas/33-astraura-aurora.png`

### 34. Agenda / Eventos (`/recordatorios` → vista calendario)
- **Ruta:** `/recordatorios` → tab "Calendario"
- **Perfil:** Coordinador Fase Semilla
- **Estado inicial:** Vista mes con 3 eventos recurrentes (asamblea, cocina, FabLab)
- **Pasos:**
  1. `t=0.0s` Click evento "Asamblea quincenal" (día 14) → modal detalle
  2. `t=1.0s` Click "Editar" → cambia hora 19:00 → 18:30 → Guardar
  3. `t=2.5s` Click "Nuevo evento" → "Mantenimiento FabLab", día 20, 10:00, recurrente mensual
  4. `t=4.0s` Click "Guardar" → evento aparece en calendario
  5. `t=4.5s` Click vista "Semana" → semana actual con todos los eventos
- **Duración:** 6.0 s
- **Captura:** `docs/ejemplos/capturas/34-agenda-eventos.png`

---

## Comprobación de privacidad (checklist post-captura)

Para cada captura en `docs/ejemplos/capturas/` verificar:
- [ ] No aparece "Maggasukha" ni nombre civil
- [ ] No aparece correo electrónico real
- [ ] No aparecen rutas `/Users/alex/` ni equivalentes
- [ ] No aparecen IPs (127.0.0.1, 192.168.x.x, etc.)
- [ ] No aparecen claves de API ni tokens
- [ ] Avatares y nombres son ficticios ("Semilla Cooperativa", "Coordinador Fase Semilla", etc.)

---

## Inventario de capturas (34 archivos)

```
docs/ejemplos/capturas/
├── 01-red-cultural.png
├── 02-agenda-unificada.png
├── 03-tendencias.png
├── 04-buscador.png
├── 05-galeria.png
├── 06-pizarra.png
├── 07-documentos.png
├── 08-estudio.png
├── 09-llamadas.png
├── 10-voces.png
├── 11-en-vivo.png
├── 12-juegos-vivo.png
├── 13-multiverso.png
├── 14-mundo-avatares.png
├── 15-sala-xr.png
├── 16-biblioteca.png
├── 17-traductor.png
├── 18-ecosistema-educativo.png
├── 19-red-conocimiento.png
├── 20-ruta-computacion.png
├── 21-wiki-neuronal.png
├── 22-laboratorio.png
├── 23-insignias.png
├── 24-mentoria.png
├── 25-notas.png
├── 26-politica-tres-poderes.png
├── 27-nueva-propuesta.png
├── 28-decisiones.png
├── 29-programas-vivo.png
├── 30-tabla-datos.png
├── 31-cuenta-perfiles.png
├── 32-dashboard-pilares.png
├── 33-astraura-aurora.png
└── 34-agenda-eventos.png
```

---

## Aviso a dirección (canal diseño #12)

📝 **EJM1207 parte 1 completa**: 34 funciones documentadas con guion de grabación (rutas, perfiles, estados, pasos cronometrados a 30 fps, viewport 1280×720@1.5×). Inventario y 34 capturas de comprobación en `docs/ejemplos/capturas/`. Privacidad verificada: sin datos reales en pantalla. Lista para grabador determinista bíblia técnica §7.