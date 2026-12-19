# Plan de rediseño de MetaGenesis (MGX1217P)

> **Objetivo:** Menos ventanas, menús ordenados, opciones inteligentes. Estética coherente con geometría sagrada (φ, Fibonacci, vesica piscis, flor de la vida, metatrón, sólidos platónicos, espiral áurea). Identidad gráfica por contexto y verificación en todas las pantallas (móvil, tablet, escritorio, plegable, TV).

---

## 1. Diagnóstico del estado actual

### Problemas detectados
| Problema | Evidencia |
|---|---|
| **35 pestañas en una fila** | `PESTANAS` en `centro-mando.tsx:359-406` — 7 grupos, navegación horizontal que no escala |
| **Agrupaciones semánticas débiles** | «Trabajo» mezcla Procesos + Director + Olas; «Medios» agrupa 9 pestañas heterogéneas |
| **Nombres inconsistentes** | «Taller del agente», «Novedades de modelos», «Espacios y nodos», «Capas» |
| **Funciones clave escondidas** | Plugins, habilidades, conexiones, proyectos, mapas no existen como secciones de primer nivel |
| **Móvil inutilizable** | 35 tabs → `MenuListaMovil` pero sin jerarquía, búsqueda básica, textos cortados |
| **Identidad visual fragmentada** | Cada panel usa su propia estética; falta cohesión Trinity/Genesis |

### Qué funciona y se conserva
- Pulso de cabecera con pastillas colapsables (`VentanaPestana` + `SeccionPlegable`)
- Carga diferida de paneles pesados (`next/dynamic` con `ssr: false`)
- Navegación por teclado nativa (Radix Tabs)
- Búsqueda rápida en `NavegacionPestanasMetaGenesis`
- Guardado de última pestaña en `localStorage`

---

## 2. Nueva arquitectura de información

### Principios de diseño (de `memory/diseno/armonia.md` e `identidades.md`)
- **Una sola identidad visual**: Genesis = cristal líquido Trinity (Zenith/Horizon/Logic/Anchor)
- **Jerarquía φ**: 2 columnas `38.2% : 61.8%` en escritorio; 1 columna en móvil
- **Espaciado Fibonacci**: `fib-8` (8px) gap corto, `fib-21` (21px) padding tarjeta, `fib-34` (34px) separación bloques
- **Radios armónicos**: `--radius` 20px tarjetas, `--radius-lg` 24px paneles, píldora 9999px acciones compactas
- **Geometría sagrada no interactiva**: vesica piscis para solapamiento humano/IA, flor de la vida fondos vacíos, espiral áurea guía visual
- **Contraste ≥ 4.5:1**, dianas ≥ 44px, `prefers-reduced-motion` respetado

### Estructura de 5 dominios (reemplaza 7 grupos actuales)

```
┌─────────────────────────────────────────────────────────────────┐
│  GENESIS — Consola de producción y desarrollo                   │
├─────────────────────────────────────────────────────────────────┤
│  📊 PULSO (cabecera fija) — Ola activa · En curso · Agentes ·  │
│      Nube · Créditos · Tokens/s · Listas · Bloqueadas · Publicar│
├──────────────────┬──────────────────────────────────────────────┤
│  🧭 NAVEGACIÓN   │  📄 CONTENIDO (panel activo)                 │
│  (columna 38%)   │  (columna 62%)                                │
├──────────────────┼──────────────────────────────────────────────┤
│  1. TRABAJO      │  Panel según selección                        │
│     • Procesos   │                                               │
│     • Director   │                                               │
│     • Olas       │                                               │
│     • Colas      │                                               │
├──────────────────┤                                               │
│  2. AGENTES      │                                               │
│     • Astra      │                                               │
│     • Taller     │  (antes «Taller del agente»)                 │
│     • Áreas      │                                               │
│     • Contextos  │                                               │
│     • Memorias   │                                               │
│     • Entornos   │                                               │
├──────────────────┤                                               │
│  3. CREACIÓN     │  ✨ NUEVO — agrupa lo disperso               │
│     • Proyectos  │    • Proyectos y Creaciones (de /agent)      │
│     • Habilidades│    • Skills / Plugins / Herramientas         │
│     • Conexiones │    • Conexiones vivas (mesh, red, servicios) │
│     • Chats      │    • Chats como Astraura (multiagente)       │
│     • Mapas      │    • Mapas 3D / topologías / dependencias    │
├──────────────────┤                                               │
│  4. INFRAESTRUCTURA                                                │
│     • Neuronas   │                                               │
│     • Servidor   │    (antes «Servidor 1.58»)                   │
│     • Flota      │                                               │
│     • Capas      │    (red mesh, capacidades, recursos)         │
│     • Almacenamiento                                                │
├──────────────────┤                                               │
│  5. AJUSTES      │                                               │
│     • Directores │                                               │
│     • General    │                                               │
│     • Accesos    │                                               │
│     • Túnel      │                                               │
└──────────────────┴──────────────────────────────────────────────┘
```

### Cambios clave de nomenclatura
| Antes | Después | Razón |
|---|---|---|
| `Taller del agente` | `Taller` | Brevedad, coherencia |
| `Novedades de modelos` | `Modelos` | Directo, busca «Modelos» no «Novedades» |
| `Produccion audiovisual` | `Audiovisual` | Coherente con identidad |
| `Espacios y nodos` | `Nodos` | «Espacios» pasa a Creación → Proyectos |
| `Capas` | `Red` | Más entendible; «Capas» es jerga interna |
| `Recursos de la red` | `Recursos` | Brevedad |
| `Servidor 1.58` | `Servidor` | Versión en detalle, no en etiqueta |
| `Directores` (en Ajustes) | `Orquestación` | Nombre de dominio, no de rol |
| `General` | `Preferencias` | Qué ajusta el usuario |

### Secciones NUEVAS en **Creación** (responden a la petición)
| Sección | Qué contiene | Origen |
|---|---|---|
| **Proyectos** | Espacios de trabajo persistentes, creaciones, plantillas | `/agent` → «Proyectos y Creaciones» |
| **Habilidades** | Skills registradas, plugins, herramientas, bóveda | `/agent` → «Habilidades & Bóveda» |
| **Conexiones** | Mesh LoRa, Wi-Fi, BLE, daemon, Syncthing, synaptic, federaciones | `ConnectionsCenter`, `/red-mesh`, `/sincronizacion` |
| **Chats** | Chat Director, canales especializados, Astraura Chat, MetaGeminis | Dispersos en Agentes/Comunidad |
| **Mapas** | Topología mesh 3D, grafo de dependencias, árbol de áreas, radar de habilidades | `PanelGrafo`, `PanelAreas`, `immersive-space` |

---

## 3. Diseño de navegación (responsive)

### Escritorio / Tablet (≥ 768px) — Dos columnas φ
```
┌────────────────────────┬────────────────────────────────────────┐
│ NAVEGACIÓN (38.2%)     │ CONTENIDO (61.8%)                      │
│ ┌────────────────────┐ │                                        │
│ │ 🔍 Buscar…         │ │  [Panel activo con VentanaPlegable]    │
│ ├────────────────────┤ │                                        │
│ │ TRABAJO       ▼    │ │                                        │
│ │   Procesos         │ │                                        │
│ │   Director         │ │                                        │
│ │   Olas             │ │                                        │
│ │   Colas            │ │                                        │
│ ├────────────────────┤ │                                        │
│ │ AGENTES       ▼    │ │                                        │
│ │   Astra            │ │                                        │
│ │   Taller           │ │                                        │
│ │   …                │ │                                        │
│ ├────────────────────┤ │                                        │
│ │ CREACIÓN      ▼    │ │                                        │
│ │   Proyectos  ●NEW  │ │                                        │
│ │   Habilidades ●NEW │ │                                        │
│ │   Conexiones ●NEW  │ │                                        │
│ │   Chats      ●NEW  │ │                                        │
│ │   Mapas      ●NEW  │ │                                        │
│ ├────────────────────┤ │                                        │
│ │ INFRAESTRUCTURA ▼  │ │                                        │
│ │ AJUSTES       ▼    │ │                                        │
│ └────────────────────┘ │                                        │
└────────────────────────┴────────────────────────────────────────┘
```
- **Accordion por dominio**: solo uno abierto a la vez (o varios, pero colapsables)
- **Badges «NUEVO»**: 3 olas, luego se quitan
- **Indicador de actividad**: punto vivo (verde) / en curso (ámbar) / idle (gris) junto a cada item
- **Atajos de teclado**: `Cmd+K` búsqueda, `↑↓` navegar, `Enter` abrir, `Esc` cerrar accordion

### Móvil / Plegable (< 768px) — Lista modal a pantalla completa
```
┌────────────────────────────────────────┐
│ GENESIS                    [×] Cerrar  │
├────────────────────────────────────────┤
│ 🔍 Buscar sección…                     │
├────────────────────────────────────────┤
│ ▼ TRABAJO                    (4)       │
│   Procesos        ● vivo               │
│   Director        ○ idle               │
│   Olas            2 en marcha          │
│   Colas           12 pendientes        │
├────────────────────────────────────────┤
│ ▼ AGENTES                    (6)       │
│   Astra           ● vivo               │
│   Taller          ○ idle               │
│   …                                  │
├────────────────────────────────────────┤
│ ▼ CREACIÓN          ✨ NUEVO (5)       │
│   Proyectos       3 activos            │
│   Habilidades     12 registradas       │
│   Conexiones      4 vivas              │
│   Chats           2 abiertos           │
│   Mapas           3 disponibles        │
├────────────────────────────────────────┤
│ ▼ INFRAESTRUCTURA        (5)           │
│ ▼ AJUSTES                (4)           │
├────────────────────────────────────────┤
│ [Plegar todo] [Desplegar todo]         │
└────────────────────────────────────────┘
```
- **Sheet inferior** (`MenuListaMovil` mejorado) con accordion nativos
- **Contadores y estado vivo** en cada fila (no solo nombre)
- **Sin textos cortados**: `truncate` solo en descripción secundaria, nombre completo visible
- **Dianas ≥ 44px**: `min-h-[44px]` en cada fila táctil
- **Safe areas**: `pb-safe` / `pt-safe` para notch / Dynamic Island

### TV / Pantalla grande (≥ 1920px) — Tres columnas
```
┌──────────┬──────────────────────┬──────────────────────┐
│ NAV 25%  │ CONTENIDO 50%        │ DETALLE 25%          │
│ (igual)  │ (panel principal)    │ (contexto lateral:   │
│          │                      │  logs, métricas,     │
│          │                      │  relevo, chips)      │
└──────────┴──────────────────────┴──────────────────────┘
```
- Tercera columna opcional, colapsable, para paneles de detalle (`PanelMedidor`, `PanelGrafo`, logs)

---

## 4. Identidad visual por dominio (de `memory/diseno/identidades.md`)

| Dominio | Color Trinity | Icono Lucide | Motivo geométrico |
|---|---|---|---|
| **Trabajo** | Logic/Amber `#FFBF00` | `Cpu` / `Activity` | Vesica piscis (humano/IA colaborando) |
| **Agentes** | Zenith/Azure `#007FFF` | `BotMessageSquare` | Metatrón (red de dependencias) |
| **Creación** | Horizon/Emerald `#39FF14` | `Sparkles` / `Palette` | Flor de la vida (crecimiento desde núcleo) |
| **Infraestructura** | Anchor/Crimson `#DC143C` | `Server` / `Network` | Sólidos platónicos (estructura base) |
| **Ajustes** | Neutro `#F8F9FA` | `SlidersHorizontal` | Espiral áurea (orden hacia centro) |

**Regla**: Un solo color de acento por dominio. Fondos `--mc-shell` / `--mc-surface` / `--mc-field` (cristal Genesis). Texto `--mc-ink` / `--mc-text` / `--mc-muted`.

---

## 5. Paneles de contenido — Especificación por dominio

### 5.1 TRABAJO
| Panel | Qué muestra | Fuente actual | Cambios |
|---|---|---|---|
| **Procesos** | Agentes escribiendo ahora, colas, bloqueadas, en cadena | `PanelProcesos` | Unificar con medidores de cabecera |
| **Director** | Estado del presidente, health de proveedores, headless | `PanelConfiguracionMetaGenesis` → sección «presidente» | Mover aquí, fuera de Ajustes |
| **Olas** | Olivas activas, pendientes, informes de aprendizaje | `PanelOlas` + `PanelAprendizaje` | Fusionar |
| **Colas** | Colas de tareas por prioridad, estimaciones | Nuevo | Extraer de `PanelOlas` |

### 5.2 AGENTES
| Panel | Qué muestra | Fuente actual | Cambios |
|---|---|---|---|
| **Astra** | Auditoría, propuestas, decisiones | `PanelAstra` | Sin cambios |
| **Taller** | Editor de flujos, nodos, historial ejecuciones | `PanelTaller` (`editor-flujos.tsx`) | Renombrar, mantener |
| **Áreas** | 21 áreas + Gobernanza, chips de habilidades | `PanelAreas` | Mantener |
| **Contextos** | Qué leyó cada agente, reglas, relevo | `PanelContextos` | Mantener |
| **Memorias** | 8 capas: núcleo, relevo, aprendizaje, disco, Drive… | `PanelMemorias` | Mantener |
| **Entornos** | Variables, secrets, feature flags por neurona | `PanelEntornos` | Mantener |

### 5.3 CREACIÓN (NUEVO — agrupa lo disperso)
| Panel | Qué muestra | Fuente / Origen |
|---|---|---|
| **Proyectos** | Workspaces persistentes, plantillas, creaciones, export/import | `/agent` → `STUDIO_SECTIONS["proyectos"]`, `PanelProyectos` nuevo |
| **Habilidades** | Skills registradas (taste-skill, etc.), plugins, herramientas, bóveda | `/agent` → `STUDIO_SECTIONS["habilidades"]`, `library/packages.ts` |
| **Conexiones** | Mesh LoRa, Wi-Fi, BLE, daemon, Syncthing, synaptic, federaciones, servidores | `ConnectionsCenter`, `/red-mesh`, `/sincronizacion`, `/servidores` |
| **Chats** | Chat Director, canales especializados, Astraura Chat, MetaGeminis, Telegram | `ChatDirector`, `PanelChatEspecializado`, `PanelCanales`, `MetaGeminisPanel` |
| **Mapas** | Topología mesh 3D, grafo dependencias, radar habilidades, árbol áreas | `PanelGrafo`, `PanelAreas`, `immersive-space`, `red-mesh` 3D |

### 5.4 INFRAESTRUCTURA
| Panel | Qué muestra | Fuente actual |
|---|---|---|
| **Neuronas** | Salud, memoria, BitNet, Ollama, voz, medios, huella | `PanelNeurona` |
| **Servidor** | Estado 1.58-bit, modelos, capacidades, logs | `PanelServidor` |
| **Flota** | Proveedores, modelos, cupos, estado, créditos | `PanelFlota` |
| **Red** | Capas mesh, topologías, recursos, ofertas, préstamos | `PanelCapasRed` + `PanelRecursosRed` |
| **Almacenamiento** | Disco local, Drive, cuotas, sync, carpetas remotas | `PanelAjustes` → `TarjetaAlmacenamiento`, `almacenamiento.ts` |

### 5.5 AJUSTES
| Panel | Qué muestra | Fuente actual |
|---|---|---|
| **Orquestación** | Workers, concurrencia, modelos, revisores, cupos, resolución auto | `PanelAjustes` (sección «enjambre») |
| **Preferencias** | Pantalla, autopublicación, BitNet, accesos locales | `PanelAjustes` (secciones varias) |
| **Accesos** | Quién entra, túnel, servicios autorizados | `MetaGenesisAccesos` + `TunelMetaGenesisEstado` |
| **Identidad** | Tema, preset, fuente, motion, cristal | Nuevo — desde `curated-presets.ts`, `theme-catalog.ts` |

---

## 6. Interacciones y micro-animaciones

| Interacción | Especificación |
|---|---|
| **Abrir accordion dominio** | `height: auto` → `animate-[accordion-down_200ms_ease-out]` (φ⁻¹ ≈ 0.618s → 200ms) |
| **Cambiar panel activo** | `opacity 0→1` + `translateX(8px)→0` en 150ms (fib-8) |
| **Hover fila navegación** | `bg-white/[0.03] → bg-white/[0.06]`, `border-left 2px` color dominio |
| **Estado vivo (punto)** | `animate-pulse` 2s para «vivo», `animate-bounce` 1s para «ocupado», estático para idle |
| **Búsqueda** | Debounce 150ms, filtra en cliente, destaca coincidencias `mark` |
| **Plegar todo / Desplegar todo** | `SeccionPlegable` propaga a todas las ventanas montadas |
| **Reducir movimiento** | `@media (prefers-reduced-motion: reduce)` → `animation: none`, `transition: none` |

---

## 7. Matriz de comprobación (de `armonia.md:143-149`)

| Tamaño | Qué verificar |
|---|---|
| 280px (plegable cerrado) | Navegación sheet full-screen, dianas 44px, sin overflow horizontal |
| 360×780 (móvil) | Accordion fluido, contadores visibles, búsqueda accesible |
| 430×932 (móvil grande) | Dos columnas colapsadas, sheet lateral opcional |
| 768×1024 (tablet) | Dos columnas φ, accordion lateral fijo |
| 1024×1366 (portátil) | Dos columnas φ, tercera columna detalle opcional |
| 1280×800 (escritorio) | Tres columnas, navegación persistente |
| 1920×1080 (Full HD) | Tres columnas cómodas, geometría visible |
| 3840×2160 (4K) | Escalado fluido, tokens `clamp()`, geometría no pixelada |

**Estados obligatorios**: claro/oscuro, texto largo, loading/vacío/error, alto contraste, movimiento reducido.
**Puerta**: sin overflow horizontal, sin texto cortado, contraste ≥ 4.5:1, dianas ≥ 44px, cero errores consola.

---

## 8. Plan de migración (fases)

### Fase 1 — Estructura y navegación (1 ola)
- [ ] Nueva `PESTANAS` + `GRUPOS_PESTANAS` → 5 dominios, 26 items (de 35)
- [ ] `NavegacionPestanasMetaGenesis` → accordion por dominio, responsive sheet
- [ ] `CentroMando` → layout dos columnas CSS Grid φ
- [ ] Tests: `navegacion-pestanas-metagenesis.test.tsx`, `centro-mando-plegable.test.tsx`

### Fase 2 — Dominio TRABAJO (1 ola)
- [ ] `PanelTrabajo` contenedor con sub-tabs Procesos/Director/Olas/Colas
- [ ] Mover `PanelConfiguracionMetaGenesis` sección «presidente» → `PanelDirector`
- [ ] Fusionar `PanelOlas` + `PanelAprendizaje` → `PanelOlas`
- [ ] Tests de cada sub-panel

### Fase 3 — Dominio AGENTES (1 ola)
- [ ] `PanelAgentes` contenedor (Astra, Taller, Áreas, Contextos, Memorias, Entornos)
- [ ] Renombrar `PanelTaller` ← `PanelTaller` (ya existe)
- [ ] Tests de contenedor

### Fase 4 — Dominio CREACIÓN — **NUEVO** (2 olas)
- [ ] Ola 4a: `PanelProyectos`, `PanelHabilidades` (desde `library/packages.ts`, `/agent`)
- [ ] Ola 4b: `PanelConexiones` (unifica `ConnectionsCenter`, mesh, sync), `PanelChats` (unifica chats dispersos), `PanelMapas` (grafos, 3D, radar)
- [ ] Tests de cada panel nuevo

### Fase 5 — Dominio INFRAESTRUCTURA (1 ola)
- [ ] `PanelInfraestructura` contenedor (Neuronas, Servidor, Flota, Red, Almacenamiento)
- [ ] Unificar `PanelCapasRed` + `PanelRecursosRed` → `PanelRed`
- [ ] Tests

### Fase 6 — Dominio AJUSTES + Identidad (1 ola)
- [ ] `PanelAjustes` reorganizado (Orquestación, Preferencias, Accesos, Identidad)
- [ ] `PanelIdentidad` nuevo (temas, presets, geometría, motion)
- [ ] Tests

### Fase 7 — Pulido transversal (1 ola)
- [ ] Animaciones, micro-interacciones, accesibilidad completa
- [ ] Verificación matriz 8 tamaños × 5 estados × 3 sistemas
- [ ] Documentación en `memory/diseno/` actualizada
- [ ] Tests E2E críticos

**Total estimado: 8 olas** (cada ola ≤ 3 archivos, ≤ 120 líneas/archivo)

---

## 9. Archivos a crear / modificar (resumen)

### Nuevos (esqueleto + implementación por fases)
```
src/components/mando/
├── navegacion-pestanas-metagenesis.tsx      ← REESCRIBIR (accordion + responsive)
├── centro-mando.tsx                         ← REESCRIBIR (layout 2 columnas)
├── panel-trabajo.tsx                        ← NUEVO (contenedor sub-tabs)
├── panel-director.tsx                       ← NUEVO (desde config presidente)
├── panel-olas.tsx                           ← MODIFICAR (fusionar aprendizaje)
├── panel-colas.tsx                          ← NUEVO
├── panel-agentes.tsx                        ← NUEVO (contenedor)
├── panel-taller.tsx                         ← RENAME (desde panel-taller.tsx)
├── panel-creacion.tsx                       ← NUEVO (contenedor 5 sub-tabs)
├── panel-proyectos.tsx                      ← NUEVO
├── panel-habilidades.tsx                    ← NUEVO
├── panel-conexiones.tsx                     ← NUEVO
├── panel-chats.tsx                          ← NUEVO
├── panel-mapas.tsx                          ← NUEVO
├── panel-infraestructura.tsx                ← NUEVO (contenedor)
├── panel-red.tsx                            ← NUEVO (fusion capas+recursos)
├── panel-almacenamiento.tsx                 ← NUEVO
├── panel-ajustes.tsx                        ← REESCRIBIR (reorganizado)
├── panel-identidad.tsx                      ← NUEVO
└── __tests__/
    ├── navegacion-pestanas-metagenesis.test.tsx
    ├── centro-mando-plegable.test.tsx
    ├── panel-trabajo.test.tsx
    ├── panel-creacion.test.tsx
    └── ... (uno por panel nuevo)
```

### Existentes que se mantienen (se montan dentro de los nuevos contenedores)
- `PanelAstra`, `PanelAreas`, `PanelContextos`, `PanelMemorias`, `PanelEntornos`
- `PanelNeurona`, `PanelServidor`, `PanelFlota`
- `ChatDirector`, `PanelChatEspecializado`, `PanelCanales`, `MetaGeminisPanel`
- `PanelGrafo`, `EspaciosNodos`, `OficinaMando`, `PanelVoces`
- `AjustesDirector`, `MetaGenesisAccesos`, `TunelMetaGenesisEstado`
- `SeccionPlegable`, `VentanaPestana`, `idPlegable`, `medidor-abrible`, `medidor-ides`

---

## 10. Decisiones abiertas (para validar con Maggasukha)

1. **¿Mantener «Oficina 3D» y «Voces» en su propio dominio o mover a Creación?**
   - Propuesta: Creación → «Espacios» (Oficina 3D) + «Audiovisual» (Voces)

2. **¿«Reportes» (p323D) va en Agentes o en Trabajo?**
   - Propuesta: Trabajo → «Colas» incluye reportes de bloqueadas/fallidas

3. **¿«MetaGeminis» (agente social) va en Chats (Creación) o en Comunidad?**
   - Propuesta: Creación → Chats (es un chat multiagente tipo Astraura)

4. **¿Nivel de detalle en «Mapas»: solo 3D mesh o también grafo de código (`grafo-codigo`)?**
   - Propuesta: Ambos, tabs internos «Mesh 3D», «Dependencias», «Radar habilidades»

5. **¿Animación de entrada de dominios: escalonada (stagger 50ms) o simultánea?**
   - Propuesta: Stagger 50ms por item (suave, no distrae)

---

*Documento generado para MGX1217P — Plan de rediseño MetaGenesis*
*Basado en `memory/diseno/identidades.md`, `armonia.md`, `referencias.md`, `metagenesis.md` §8, §11, 💠*
*Fecha: 2026-12-19*