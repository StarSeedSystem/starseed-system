# 📐 Rediseño de MetaGenesis (Adenda 1217)

## Contexto

MetaGenesis presenta actualmente una interfaz sobrecargada con numerosas ventanas y pestañas en primer plano, lo que dificulta la navegación y sobrecarga la pantalla, especialmente en dispositivos móiles. La dirección Maggasukha solicita reducir el número de ventanas visibles, mejorar el acomodo de menús y opciones, y dotar de nombres y títulos más estéticos, entendibles, balanceados e intuitivos, con opciones más inteligentes para plugins, herramientas, habilidades, conexiones, proyectos, chats (como Astraura), contextos y mapas.

## Arquitectura de la Información

La información se reorganiza en **8 áreas principales** con agrupación lógica, sustituyendo la barra anterior de ~40 pestañas sueltas. Cada área agrupa funcionalidades afines y oculta opciones secundarias detrás de submenús o accesos rápidos.

### 1. Dirección (`/genesis` / `pestana=procesos`)
**Propósito:** Pulso operativo en tiempo real — qué está pasando ahora, entregas en curso, estado de la Mac.

- **Procesos** — trabajo en curso, agentes activos, tareas en curso
- **Director** — supervisión de directores, proveedores, créditos, Jev
- **Tareas** — tareas pendientes, por publicar, integraciones

### 2. Agentes (`pestana=astra`)
**Propósito:** Gestión y observación de agentes e IA.

- **Astra** — panel principal de Astraura, modelos, orquestación
- **Taller del agente** — configuración de habilidades, tools, MCPs, bóveda
- **Áreas** — áreas de responsabilidad del agente
- **Contextos** — contextos activos, perfiles, configuraciones por contexto
- **Memorias** — recuerdos, historiales, grafo sináptico
- **Entornos** — entornos de ejecución, nodos, espacios de trabajo

### 3. Herramientas (`pestana=habilidades`)
**Propósito:** Plugins, habilidades, conexiones y recursos instalables.

- **Habilidades** — skills registradas, tools activas, capacidades del agente
- **Conexiones** — conexiones de red, mesh, neuronas, enlaces externos
- **Bóveda** — bóveda soberana, credenciales, secrets gestionados
- **Instalador** — instalador universal, scan de dispositivos, despliegue

### 4. Proyectos (`pestana=proyectos`)
**Propósito:** Proyectos creativos, producciones y catálogo.

- **Proyectos** — lista de proyectos, estado, progreso
- **Espacios de trabajo** — workspaces activos, colaboraciones
- **Publicaciones** — publicaciones, audiencias, canales de distribución

### 5. Canales (`pestana=canales`)
**Propósito:** Chats y comunicación tipo Astraura.

- **Astraura** — chats de Astraura, orbe, avisos dirigidos
- **Chats** — hilo de conversación principal, historial
- **Comunicaciones** — notificaciones, logs de eventos, sistema de avisos

### 6. Contextos (`pestana=contextos`)
**Propósito:** Configuración y gestión de contextos de usuario/grupo.

- **Contextos** — contextos guardados, preferencias por usuario
- **Preferencias** — ajustes de interfaz, tema, comportamiento
- **Usuarios** — lista de usuarios conectados, roles y permisos

### 7. Mapas (`pestana=mapas`)
**Propósito:** Visualización de topologías, redes y estructuras.

- **Mapas** — mapa dered, topología de neuronas, grafo de conexiones
- **Espacios** — espacios dedicados, nodos, estado de hardware
- **Redes** — malla LoRa, malla de neuronas, topologías P2P

### 8. Ajustes (`pestana=ajustes`)
**Propósito:** Configuración general del sistema.

- **General** — tema, idioma, comportamiento general
- **IA y Proveedores** — proveedores de IA, configuración de modelos
- **Neuronas** — configuración de neuronas, hardware, modelos
- **Seguridad y Privacidad** — permisos, RLS, políticas de datos

## Diseño para Pantallas Pequeñas (Mobile-first)

- **Menús como listas:** En móviles (< 640px), las 8 áreas se muestran como una sola lista navegable, no como pestañas en fila. Cada ítem muestra el nombre del área y un ícono identificador.
- **Selector de pestaña:** Al seleccionar un área, se despliega una hoja inferior (bottom sheet) con las sub-secciones de esa área, con búsqueda rápida integrada.
- **Sin textos cortados:** Los nombres son concisos pero descriptivos. Si un nombre es largo, se truncate con `truncate` y tooltip completo al pasar el mouse/foco.
- **Atajo por URL:** `?pestana=área` permite acceso directo; el recuerdo local (`starseed.mando.pestana`) persiste entre sesiones.
- **Modo lite:** Cuando el swap supera 8 GB, se ocultan las áreas "pesadas" (Procesos, Director) pero el acceso directo por URL sigue funcionando.

## Agrupación y qué se esconde detrás de menús

- **Oculto por defecto:** Configuraciones avanzadas de cada área aparecen en sub-menús desplegables dentro del área seleccionada, no en la barra principal.
- **Menú global (⋮):** Acceso a configuración, ayuda, sobre, y cierre de sesión desde cualquier área.
- **Búsqueda universal:** Campo de búsqueda en la hoja inferior que filtra todas las áreas simultáneamente.
- **Accesos rápidos:** Los ítems más usados (tipo "pin") pueden fijarse en la parte superior de cada área.

## Mapeo de pestañas antiguas → nuevas áreas

| Antiguo | Nueva área | Subárea | Comentario |
|---------|-----------|---------|------------|
| Procesos | Dirección | — | Primero en la lista |
| Director | Dirección | — | Supervisión de directores |
| Olas e informes | Dirección | — | Estado del enjambre |
| Commits pendientes | Proyectos | — | Trabajo sin publicar |
| Publicar | Proyectos | — | Diálogo de publicación |
| Actualizaciones | Proyectos | Publicaciones | Cómo llegan capas a neuronas |
| Flota | Herramientas | — | Modelos y recursos instalados |
| Novedades de modelos | Herramientas | — | Vigía diario de modelos |
| Higgsfield | Herramientas | — | Créditos, propuestas, paquetes |
| Neurona | Agentes | Entornos | Salud de la neurona local |
| Servidor 1.58 | Agentes | Entornos | Estado del motor local |
| Producción audiovisual | Proyectos | — | Canales multimedia |
| Voces | Agentes | Contextos | Configuración de voz |
| Aprendizaje | Agentes | Contextos | Memoria histórica |
| Astra | Agentes | — | Panel principal, orquestación |
| Taller del agente | Agentes | — | Habilidades, tools, MCPs |
| Áreas | Agentes | — | Responsabilidades por área |
| Contextos | Agentes | — | Perfiles activos |
| Memorias | Agentes | — | Grafo sináptico, historiales |
| Entornos | Agentes | — | Nodos, espacios de trabajo |
| Reportes | Dirección | — | Informes del enjambre |
| Chat | Canales | — | Hilo principal conversación |
| Canales StarSeed | Canales | Astraura | Comunicación tipo chat director |
| MetaGeminis | Proyectos | — | Agente social, cola de tareas |
| Oficina 3D | Mapas | Espacios | Visualización 3D |
| Espacios y nodos | Mapas | Espacios | Estado hardware nodos |
| Capas | Mapas | — | Estructura de actualizaciones |
| Recursos de red | Mapas | — | Ofertas, préstamos, réplicas |
| Directores | Ajustes | General | Configuración de directores |
| General | Ajustes | — | Tema, idioma, comportamiento |
| Accesos | Ajustes | General | Control de acceso, tokens |
| Túnel MetaGenesis | Ajustes | General | Estado del túnel de sincronización |

## Paleta y tokens visuales

- **Colores por área** (usando tokens Trinity):
  - Dirección: `--mc-neon-ambar` (ámbar 251/191/36)
  - Agentes: `--mc-neon-cian` (cian 34/211/238)
  - Herramientas: `--mc-neon-violeta` (violeta 167/139/250)
  - Proyectos: verde esmeralda (Horizon)
  - Canales: cian-azul
  - Contextos: ámbar-ocre
  - Mapas: azul-lógica
  - Ajustes: crimson-ancla

- **Tipografía:** Inter para cuerpo, Rajdhani para títulos, siguiendo la escala φ para tablet/desktop y 1.25 para móvil.

## Próximos pasos

1. Renombrar/reasignar todas las pestañas en `src/components/mando/centro-mando.tsx` `PESTANAS` array
2. Actualizar `NavegacionPestanasMetaGenesis` para usar las nuevas áreas y sub-secciones
3. Implementar selector de áreas en móvil como hoja inferior
4. Migrar paneles individuales a sus nuevas ubicaciones dentro de las áreas
5. Probar en todos los tamaños de viewport (280px a 3840px)