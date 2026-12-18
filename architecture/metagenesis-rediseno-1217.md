# Plan de rediseño de MetaGenesis (MGX1217P)

**Fecha:** 2026-12-17 · **Estado:** Borrador para revisión · **Autor:** Agente de diseño

---

## 1. Diagnóstico actual

### Problemas identificados
- **46 pestañas** en una sola barra, agrupadas en 7 familias pero sin jerarquía visual clara
- Nombres técnicos inconsistentes: «Taller del agente», «Novedades de modelos», «Capas», «Recursos de la red»
- «Ajustes» mezcla configuración de directores, general, accesos y túnel (4 pestañas para ajustes)
- «Comunidad» y «Infraestructura» son categorías débiles; sus contenidos no encajan bien
- En móvil: 46 opciones en un `MenuListaMovil` sin búsqueda ni agrupación → texto cortado, scroll infinito
- Falta de áreas solicitadas: **Plugins, Herramientas, Habilidades, Conexiones, Proyectos, Chats tipo Astraura, Contextos mejorados, Mapas**

### Queda bien
- Agrupación por familias (`grupo` en `PESTANAS`)
- Búsqueda por nombre/grupo/id en `NavegacionPestanasMetaGenesis`
- Pestañas pesadas con carga diferida (`next/dynamic`)
- Ventanas plegables por panel (`SeccionPlegable`)
- Modo lite automático (swap > 8 GB)

---

## 2. Nueva arquitectura de información

### Principios
- **Menos ventanas visibles**: agrupar lo relacionado, esconder lo avanzado tras menús
- **Nombres en español claro**: lo que hace, no cómo se implementa
- **Jerarquía de 3 niveles**: Familia → Sección → Panel (máx. 2 clics a cualquier panel)
- **Diseño mobile-first**: lista colapsable con grupos, búsqueda global, sin texto cortado

### Familias (nivel 1) — 6 en total (era 7)

| Familia | Icono | Qué agrupa | Cambios clave |
|---------|-------|------------|---------------|
| **Trabajo** | 📋 | Olas, tareas, agentes en curso, bloqueadas, cadena | Une «Procesos», «Director», «Olas e informes» en **Panel de Trabajo** |
| **Publicar** | 🚀 | Commits, lanzamiento, actualizaciones, versiones, pruebas | Une «Commits pendientes», «Publicar», «Actualizaciones», «Versiones», «Pruebas» |
| **Agentes** | 🤖 | Flota, Astra, Taller, Áreas, Contextos, Memorias, Entornos, Reportes, Chat | **Nueva**: Plugins, Habilidades, Conexiones como sub-secciones |
| **Medios** | 🎛️ | Neurona, Servidor, Higgsfield, Voces, Aprendizaje, Produccion audiovisual | Flota y Novedades de modelos se mueven a **Agentes** |
| **Proyectos** | 📁 | **NUEVA**: Espacios y nodos, Capas, Recursos de la red, Oficinas 3D | Une «Infraestructura» + «Oficina 3D» + «Canales StarSeed» + «MetaGeminis» |
| **Ajustes** | ⚙️ | Directores, General, Accesos, Túnel, **NUEVO**: Apariencia, Notificaciones, Datos | Consolida 4 → 7 con sub-menús |

---

### Detalle por familia (nivel 2 → nivel 3)

#### 1. TRABAJO
```
Trabajo
├── Panel de Trabajo          (fusiona Procesos + Director + Olas)
│   ├── Pulso en vivo
│   ├── Agentes escribiendo
│   ├── Bloqueadas / En cadena
│   └── Historial de olas
└── Colas y programación      (nuevo: vista de colas futuras, prioridades)
```

#### 2. PUBLICAR
```
Publicar
├── Lanzamiento               (fusiona Commits + Publicar + Versiones)
│   ├── Cambios por repo
│   ├── Estado del build
│   └── Historial de versiones
├── Actualizaciones por capas  (era pestaña «Actualizaciones»)
└── Pruebas                   (era pestaña «Pruebas»)
```

#### 3. AGENTES  ← **Principal expansión**
```
Agentes
├── Flota                     (era pestaña «Flota» + «Novedades de modelos»)
│   ├── Modelos disponibles
│   ├── Estado por proveedor
│   └── Novedades diarias
├── Astra                     (sin cambios)
├── Taller del agente         (renombrar: «Taller»)
├── Áreas y permisos          (era «Áreas»)
├── Contextos                 (era «Contextos» → **mejorar: plantillas, versiones, herencia**)
├── Memorias                  (era «Memorias» → **mejorar: búsqueda semántica, grafos**)
├── Entornos                  (era «Entornos»)
├── Reportes                  (era «Reportes»)
├── Chat Director             (era «Chat» → renombrar)
├── 🔌 Plugins                (**NUEVO**: marketplace, instalados, desarrollo)
├── 🛠️ Herramientas            (**NUEVO**: skills, funciones, MCP servers)
├── 🧠 Habilidades             (**NUEVO**: catálogo, entrenamiento, métricas)
└── 🔗 Conexiones              (**NUEVO**: APIs, bases de datos, servicios externos)
```

#### 4. MEDIOS
```
Medios
├── Neurona                   (sin cambios)
├── Servidor 1.58             (renombrar: «Servidor BitNet»)
├── Higgsfield                (sin cambios)
├── Voces                     (sin cambios)
├── Aprendizaje               (sin cambios)
└── Producción audiovisual    (sin cambios)
```

#### 5. PROYECTOS  ← **Nueva familia principal**
```
Proyectos
├── Espacios y nodos          (era «Espacios y nodos» en Infraestructura)
├── Capas de red              (era «Capas» en Infraestructura)
├── Recursos de la red        (era «Recursos de la red» en Infraestructura)
├── Oficina 3D                (era «Oficina 3D» en Comunidad)
├── Canales StarSeed          (era «Canales StarSeed» en Comunidad)
└── MetaGeminis               (era «MetaGeminis» en Comunidad)
```

#### 6. AJUSTES
```
Ajustes
├── Directores                (sin cambios)
├── General                   (sin cambios)
├── Accesos                   (sin cambios)
├── Túnel MetaGenesis         (sin cambios)
├── Apariencia                (**NUEVO**: tema, densidad, animaciones, identidad)
├── Notificaciones            (**NUEVO**: eventos, sonidos, canales, umbrales)
└── Datos y privacidad        (**NUEVO**: exportar, borrar, telemetría, respaldos)
```

---

## 3. Navegación rediseñada

### Escritorio (≥ 640 px)
```
┌─────────────────────────────────────────────────────────────────┐
│  [Trabajo] [Publicar] [Agentes ▼] [Medios] [Proyectos] [Ajustes ▼]  ← Familias (TabsList)
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │  [Panel de Trabajo] [Colas]  ← Secciones de la familia activa  │  │
│  └─────────────────────────────────────────────────────────────┘  │
│  [🔍 Buscar…]                                    [⬜ Plegar todo]   │
└─────────────────────────────────────────────────────────────────┘
```
- **Familias** = `TabsTrigger` principales (siempre visibles, 6 máx.)
- **Secciones** = segunda fila de tabs, filtrada por familia activa
- **Menús desplegables** (▼) para familias con >5 secciones: **Agentes** y **Ajustes**
- Búsqueda global filtra secciones + paneles en todas las familias
- Botón «Plegar todo / Desplegar todo» mantiene posición

### Móvil / Plegable (< 640 px)
```
┌────────────────────────────────────────┐
│  [🔍 Buscar sección…]                  │
├────────────────────────────────────────┤
│  TRABAJO                    [▼]        │
│  ├─ Panel de Trabajo                 │
│  └─ Colas y programación             │
├────────────────────────────────────────┤
│  PUBLICAR                   [▼]        │
│  ├─ Lanzamiento                      │
│  ├─ Actualizaciones por capas        │
│  └─ Pruebas                          │
├────────────────────────────────────────┤
│  AGENTES                    [▼]        │
│  ├─ Flota                            │
│  ├─ Astra                            │
│  ├─ Taller                           │
│  ├─ Áreas y permisos                 │
│  ├─ Contextos                        │
│  ├─ Memorias                         │
│  ├─ Entornos                         │
│  ├─ Reportes                         │
│  ├─ Chat Director                    │
│  ├─ Plugins                          │
│  ├─ Herramientas                     │
│  ├─ Habilidades                      │
│  └─ Conexiones                       │
├────────────────────────────────────────┤
│  MEDIOS                       [▼]      │
│  ├─ Neurona                          │
│  ├─ Servidor BitNet                  │
│  ├─ Higgsfield                       │
│  ├─ Voces                            │
│  ├─ Aprendizaje                      │
│  └─ Producción audiovisual           │
├────────────────────────────────────────┤
│  PROYECTOS                    [▼]      │
│  ├─ Espacios y nodos                 │
│  ├─ Capas de red                     │
│  ├─ Recursos de la red               │
│  ├─ Oficina 3D                       │
│  ├─ Canales StarSeed                 │
│  └─ MetaGeminis                      │
├────────────────────────────────────────┤
│  AJUSTES                       [▼]     │
│  ├─ Directores                       │
│  ├─ General                          │
│  ├─ Accesos                          │
│  ├─ Túnel MetaGenesis                │
│  ├─ Apariencia                       │
│  ├─ Notificaciones                   │
│  └─ Datos y privacidad               │
│  ────────────────────────────────────  │
│  [⬜ Plegar todo / Desplegar todo]     │
└────────────────────────────────────────┘
```
- **Lista colapsable por familia** (acordeón nativo, un grupo abierto a la vez)
- **Título completo siempre visible** (sin truncado, `text-wrap: balance`)
- Búsqueda filtra en tiempo real y expande grupos con coincidencias
- Altura máxima con scroll interno (`max-h-[70vh] overflow-y-auto`)

---

## 4. Mejoras específicas solicitadas

### Plugins, Herramientas, Habilidades, Conexiones (bajo Agentes)
| Sección | Qué muestra | Acciones principales |
|---------|-------------|----------------------|
| **Plugins** | Marketplace (nombre, autor, versión, rating), instalados (activar/desactivar/actualizar), desarrollo (crear, probar, publicar) | Instalar, configurar, ver logs, desinstalar |
| **Herramientas** | Skills registradas (tipo, entrada/salida, uso), funciones MCP, servers MCP (estado, latencia) | Probar, ver traza, habilitar/deshabilitar, añadir server |
| **Habilidades** | Catálogo por categoría (razón, código, voz, visión, datos), métricas de uso, entrenamiento (datos, evaluación) | Entrenar, evaluar, versionar, clonar |
| **Conexiones** | APIs (REST, GraphQL, gRPC), bases de datos (Postgres, SQLite, vectoriales), servicios (Supabase, S3, Redis, n8n) | Conectar, probar, ver esquema, rotar credenciales (solo nombres de env vars) |

### Chats tipo Astraura (bajo Agentes → Chat Director)
- **Chat Director** renombrado, con hilos por tema, búsqueda semántica, exportar
- **NUEVO**: «Chats de proyecto» — un chat por proyecto/espacio, con contexto automático (archivos, tareas, agentes)
- **NUEVO**: «Chat de agente» — conversación directa con un agente específico (historial, instrucciones, herramientas)

### Contextos mejorados (bajo Agentes → Contextos)
- **Plantillas** (inicio rápido: «Revisión de código», «Diseño de API», «Investigación», «Redacción»)
- **Versiones** (historial, diff, restaurar, ramificar)
- **Herencia** (contexto base → contexto de proyecto → contexto de tarea)
- **Búsqueda semántica** en todo el grafo de contextos

### Mapas mejorados (nuevo panel transversal, accesible desde cabecera)
- **Mapa de agentes** (grafo vivo: quién escribe, qué usa, dependencias)
- **Mapa de proyectos** (espacios, nodos, recursos, flujos)
- **Mapa de conocimientos** (memorias, contextos, habilidades, conexiones)
- **Mapa temporal** (línea de tiempo de olas, lanzamientos, eventos)
- Implementación: reutilizar `PanelGrafo` + `PanelCapasRed` + nuevo `PanelMapaConocimiento`

---

## 5. Tokens y estilo (coherencia con `memory/diseno/`)

- **Familia tipográfica**: Inter (cuerpo), Rajdhani (cifras/títulos técnicos), Satoshi (editorial)
- **Escala φ** (escritorio/tablet/TV) / **1.25** (móvil/plegable) — `memory/diseno/armonia.md`
- **Espaciado Fibonacci** (fib-8, fib-13, fib-21, fib-34) — `memory/diseno/armonia.md`
- **Radios**: `--radius` 20 px (tarjetas), `--radius-lg` 24 px (paneles), píldora 9999 px (acciones)
- **Cristal líquido**: `--mc-neon-cian`, `--mc-neon-violeta`, `--mc-neon-ambar` — `mando-cristal.css`
- **Iconos**: Lucide (nunca emojis en UI), `cursor-pointer` en todo lo clicable
- **Estados**: loading (esqueleto), vacío (ilustración + acción), error (toast + reintento)
- **Accesibilidad**: contraste ≥ 4.5:1, foco visible, dianas ≥ 44 px, `prefers-reduced-motion`

---

## 6. Migración y compatibilidad

| Pestaña actual | Nueva ubicación | Nota |
|----------------|-----------------|------|
| Procesos | Trabajo → Panel de Trabajo | Fusionada |
| Director | Trabajo → Panel de Trabajo | Fusionada |
| Olas e informes | Trabajo → Panel de Trabajo | Fusionada |
| Commits pendientes | Publicar → Lanzamiento | Fusionada |
| Publicar | Publicar → Lanzamiento | Fusionada |
| Actualizaciones | Publicar → Actualizaciones por capas | Renombrada |
| Versiones | Publicar → Lanzamiento | Fusionada |
| Pruebas | Publicar → Pruebas | Sin cambios |
| Flota | Agentes → Flota | + Novedades de modelos |
| Novedades de modelos | Agentes → Flota | Fusionada |
| Higgsfield | Medios → Higgsfield | Sin cambios |
| Neurona | Medios → Neurona | Sin cambios |
| Servidor 1.58 | Medios → Servidor BitNet | Renombrada |
| Producción audiovisual | Medios → Producción audiovisual | Sin cambios |
| Voces | Medios → Voces | Sin cambios |
| Aprendizaje | Medios → Aprendizaje | Sin cambios |
| Astra | Agentes → Astra | Sin cambios |
| Taller del agente | Agentes → Taller | Renombrada |
| Áreas | Agentes → Áreas y permisos | Renombrada |
| Contextos | Agentes → Contextos | Mejorada |
| Memorias | Agentes → Memorias | Mejorada |
| Entornos | Agentes → Entornos | Sin cambios |
| Reportes | Agentes → Reportes | Sin cambios |
| Chat | Agentes → Chat Director | Renombrada + hilos |
| Canales StarSeed | Proyectos → Canales StarSeed | Movida |
| MetaGeminis | Proyectos → MetaGeminis | Movida |
| Oficina 3D | Proyectos → Oficina 3D | Movida |
| Espacios y nodos | Proyectos → Espacios y nodos | Movida |
| Capas | Proyectos → Capas de red | Renombrada |
| Recursos de la red | Proyectos → Recursos de la red | Renombrada |
| Directores | Ajustes → Directores | Sin cambios |
| General | Ajustes → General | Sin cambios |
| Accesos | Ajustes → Accesos | Sin cambios |
| Túnel MetaGenesis | Ajustes → Túnel MetaGenesis | Sin cambios |

**Nuevas secciones (sin migración):**
- Agentes → Plugins, Herramientas, Habilidades, Conexiones
- Agentes → Chats de proyecto, Chat de agente
- Ajustes → Apariencia, Notificaciones, Datos y privacidad
- Proyectos → (familia nueva completa)
- Trabajo → Colas y programación
- Mapas → (panel transversal en cabecera)

---

## 7. Próximos pasos (cola de seguimiento)

Ver `starseed_memory_root/olas/cola-rediseno-metagenesis-1217.json` para tareas pequeñas (≤ 3 archivos, ≤ 120 líneas c/u) en orden de ejecución.

---

## 8. Decisiones abiertas (para validar con Maggasukha)

1. **¿Fusionar «Procesos» + «Director» + «Olas» en un solo panel?** Sí propuesto, pero «Director» tiene chat propio y controles de enjambre. Alternativa: mantener «Director» como sección separada dentro de Trabajo.
2. **¿«Plugins», «Herramientas», «Habilidades», «Conexiones» van como pestañas o como sub-paneles dentro de una sección «Extensiones»?** Propuesto como secciones de primer nivel bajo Agentes para visibilidad.
3. **¿«Mapas» merece familia propia o panel transversal?** Propuesto transversal (botón en cabecera), accesible desde cualquier familia.
4. **¿Mantener «MetaGeminis» en Proyectos o mover a Agentes/Comunidad?** Es un agente social → podría ir en Agentes. Propuesto en Proyectos por ser «proyecto comunitario».
5. **Nombres en español: ¿«Flota» se entiende o mejor «Modelos y proveedores»?** «Flota» es término interno; «Modelos y proveedores» más claro. Validar.