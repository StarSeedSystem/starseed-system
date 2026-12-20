# Plan de Rediseño de MetaGenesis 1217

**Propósito:** Menos ventanas, menús ordenados y opciones inteligentes.  
**Patrocinador:** Maggasukha.  
**Estado:** Propuestas por separado → cola en `starseed_memory_root/olas/cola-rediseno-metagenesis-1217.json`.

---

## 1. Arquitectura de Información

### 1.1. Secciones principales (7 familias)

| Familia | Sección | Pestañas actuales | Propuesta |
|---|---|---|---|
| **Trabajo** | Procesos, Director, Olas | 3 | MANTENER |
| **Publicación** | Commits pendientes, Publicar, Actualizaciones | 3 | MANTENER |
| **Medios** | Flota, Novedades, Higgsfield, Neurona, Servidor, Voces, Aprendizaje, Producción | 8 | Agrupar: **Herramientas** (Flota, Novedades, Higgsfield); **Entorno** (Neurona, Servidor, Voces, Aprendizaje); **IA** (Producción, Panel IA) |
| **Agentes** | Astra, Taller, Áreas, Contextos, Memorias, Entornos, Reportes, Chat | 8 | Agrupar: **Sistema** (Astra, Taller); **Contextos de trabajo** (Áreas, Contextos, Memorias, Entornos); **Colaboración** (Reportes, Chat) |
| **Comunidad** | Canales StarSeed, MetaGeminis, Oficina 3D, Espacios, Capas, Recursos | 6 | Agrupar: **Proyecto** (Canales, MetaGeminis); **Espacios** (Oficina 3D, Espacios, Capas, Recursos) |
| **Infraestructura** | Capas, Recursos, (nuevo) Conexiones avanzadas | 2+ | MERGER con Comunidad → **Espacios** |
| **Ajustes** | Directores, General, Accesos, Túnel | 4 | MANTENER → renombrar: **Orquestación** (Directores), **Sistema** (General), **Seguridad** (Accesos, Túnel) |

### 1.2. Menú de `/agent` (21 áreas + Gobernanza)

**Estado actual:** 23 pestañas con 45+ valores. Menú fragmentado con submenús ocultos.

**Propuesta:**
- **Fila superior:** 7 familias con botones de grupo
- **Barra lateral:** items por familia (móvil: hoja desplegable)
- **Colores Trinity:** Zenith (azul), Horizon (verde), Logic (ámbar), Anchor (rojo)

---

## 2. Organización de Componentes

### 2.1. Estructura propuesta (`src/components/mando/espacio/`)

```
espacio/
├── index.tsx              # Contenedor principal (nuevo)
├── barra-familias.tsx     # Navegación por familias (móvil)
├── contenido-familia.tsx  # Render por familia
├── flotas/                # Componentes existentes
├── memorias/              # Contextos, entornos
├── canal/                 # Canales StarSeed, MetaGeminis
├── agente/                # Taller, Astra
├── infra/                 # Espacios, capas
└── ajustes/               # Configuración
```

### 2.2. Nuevos nombres de pestañas (claros y estéticos)

| ID actual | Nombre visual | Familia | Comentario |
|---|---|---|---|
| `procesos` | Procesos | Trabajo | Mantener |
| `director` | Director | Trabajo | Mantener |
| `olas` | Olas | Trabajo | Mantener |
| `commits` | Pendientes | Publicación | Mejorar |
| `publicar` | Publicar | Publicación | Mantener |
| `actualizaciones` | Actualizaciones | Publicación | Mantener |
| `flota` | Flota | Herramientas | Agrupado |
| `novedades-modelos` | Modelos | Herramientas | Agrupado |
| `higgsfield` | Higgsfield | Herramientas | Agrupado |
| `neurona` | Neurona | Entorno | Agrupado |
| `servidor` | Servidor | Entorno | Agrupado |
| `voces` | Voces | Entorno | Agrupado |
| `aprendizaje` | Aprendizaje | Entorno | Agrupado |
| `produccion-audiovisual` | IA | Herramientas → IA | Nuevo |
| `astra` | Astra | Sistema | Agrupado |
| `taller` | Taller | Sistema | Agrupado |
| `areas` | Áreas | Contextos | Agrupado |
| `contextos` | Contextos | Contextos | Agrupado |
| `memorias` | Memorias | Contextos | Agrupado |
| `entornos` | Entornos | Contextos | Agrupado |
| `reportes` | Reportes | Colaboración | Agrupado |
| `chat` | Chat | Colaboración | Agrupado |
| `canales` | Canales | Proyecto | Agrupado |
| `metageminis` | MetaGeminis | Proyecto | Agrupado |
| `oficina` | Oficina 3D | Espacios | Agrupado |
| `espacios` | Espacios | Espacios | Mantener |
| `capas-red` | Capas | Espacios | Agrupado |
| `recursos-red` | Recursos | Espacios | Agrupado |
| `ajustes_director` | Orquestación | Seguridad | Renombrar |
| `ajustes` | Configuración | Seguridad | Renombrar |
| `accesos` | Accesos | Seguridad | Renombrar |
| `tunel-metagenesis` | Túnel | Seguridad | Renombrar |

---

## 3. Adaptación para pantallas pequeñas

### 3.1. Móvil (< 640px)

- **Familia activa:** barra superior con botones wrap
- **Pestañas:** lista con scroll horizontal oculto tras abrirse
- **Panel lateral:** deslizable desde la derecha
- **Acciones:** barra de acciones flotante al final del scroll

### 3.2. Tablet (640-1024px)

- **Dos columnas:** familia a la izquierda, contenido a la derecha
- **Ancho máximo:** `max-w-[1200px] mx-auto`

### 3.3. Desktop (> 1024px)

- **Tres columnas:** familia | pestañas | contenido
- **Ancho flexible:** `fr` áureo (`1 : 1.618`)

---

## 4. Pruebas por archivo

Ver detalles en `starseed_memory_root/olas/cola-rediseno-metagenesis-1217.json`.