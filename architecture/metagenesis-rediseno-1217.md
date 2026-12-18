# Plan de Rediseño de MetaGenesis (MGX1217P)

> Análisis de la página actual (`src/components/mando/centro-mando.tsx`, `navegacion-pestanas-metagenesis.tsx`, `espacio/`, `flujos/`) y propuesta de arquitectura de información, agrupación de menús, diseño para pantallas chicas y cola de tareas de implementación.

---

## 1. Diagnóstico actual

### 1.1 Problemas identificados
- **47 pestañas** en 7 grupos → carga cognitiva alta, búsqueda difícil
- Nombres técnicos inconsistentes: "Novedades de modelos", "Capas", "Recursos de la red"
- Grupos desiguales: "Agentes" tiene 8 pestañas, "Infraestructura" 3, "Comunidad" 3
- Pestañas relacionadas dispersas: Contextos/Entornos/Memorias/Áreas están en "Agentes" pero son cosas distintas
- Falta de jerarquía visual entre pestañas principales y secundarias
- En móvil: 47 opciones en `MenuListaMovil` sin agrupación ni búsqueda útil
- "Oficina 3D", "Voces", "Canales StarSeed", "Astra", "Memorias" son pestañas pesadas (dynamic import) pero no se distinguen visualmente

### 1.2 Qué funciona bien
- Separación por familias (grupos) con botones de filtro en la navegación
- Búsqueda por nombre/grupo/id integrada
- "Plegar todo / Desplegar todo" para paneles
- Carga diferida (`next/dynamic`) para pestañas pesadas
- Pastillas del pulso agrupadas en 4 familias (Trabajo, Entrega, Modelos, Máquina)
- Identidad visual "Crystal Liquid Glass" (Genesis) consistente

---

## 2. Nueva Arquitectura de Información

### 2.1 Principios de diseño
1. **Menos familias, más claras**: 5 grupos principales en vez de 7
2. **Jerarquía de dos niveles**: Sección principal → Subsecciones (menú desplegable o acordeón)
3. **Nombres en español claro, estéticos y balanceados**: sin jerga técnica innecesaria
4. **Agrupación por propósito del usuario**, no por implementación técnica
5. **Ocultar lo secundario**: pestañas de configuración/avanzadas detrás de "Más"
6. **Móvil primero**: lista agrupada con búsqueda, sin textos cortados

### 2.2 Nueva estructura de 5 familias + "Más"

| Familia | Icono (Lucide) | Secciones principales (siempre visibles) | Subsecciones (en menú/acordeón) |
|---------|----------------|------------------------------------------|----------------------------------|
| **Trabajo** | `Workflow` | Procesos, Director, Olas | Imaginación profunda, Suenos |
| **Publicar** | `Send` | Commits, Publicar, Actualizaciones | Mejoras por neurona |
| **Medios** | `Cpu` | Flota, Novedades, Higgsfield | Neurona, Servidor 1.58, Voces, Aprendizaje |
| **Agentes** | `Bot` | Taller, Áreas, Chat | Contextos, Entornos, Memorias, Reportes |
| **Comunidad** | `Users` | Canales, MetaGeminis, Oficina 3D | Astra, Espacios y nodos |
| **Más** (menú) | `MoreHorizontal` | Ajustes, Accesos, Túnel, Capas de red, Recursos de la red | — |

> **Nota**: "Capas de red" y "Recursos de la red" pasan a "Más" porque son infraestructura avanzada. "Astra" se mueve a Comunidad (es un director que audita/propuesta hacia fuera). "Entornos" y "Contextos" se agrupan bajo Agentes porque configuran cómo piensan los agentes.

### 2.3 Renombrado de secciones (antes → después)

| Antes | Después | Razón |
|-------|---------|-------|
| "Procesos" | **Procesos** | Claro, se queda |
| "Director" | **Director** | Se queda |
| "Olas e informes" | **Olas** | Más corto, "informes" implícito |
| "Commits pendientes" | **Commits** | Estándar git |
| "Publicar" | **Publicar** | Se queda |
| "Actualizaciones" | **Actualizaciones** | Se queda |
| "Flota" | **Flota** | Se queda (término del proyecto) |
| "Novedades de modelos" | **Novedades** | Suficiente en contexto "Medios" |
| "Higgsfield" | **Higgsfield** | Marca propia, se queda |
| "Neurona" | **Neurona** | Se queda |
| "Servidor 1.58" | **Servidor** | "1.58" en tooltip/detalle |
| "Producción audiovisual" | **Voces** | Unifica con pestaña Voces (ver 2.4) |
| "Voces" | **Voces** | Se queda |
| "Aprendizaje" | **Aprendizaje** | Se queda |
| "Taller del agente" | **Taller** | Más directo |
| "Áreas" | **Áreas** | Se queda |
| "Chat" | **Chat** | Se queda |
| "Contextos" | **Contextos** | Se queda |
| "Entornos" | **Entornos** | Se queda |
| "Memorias" | **Memorias** | Se queda |
| "Reportes" | **Reportes** | Se queda |
| "Canales StarSeed" | **Canales** | "StarSeed" implícito |
| "MetaGeminis" | **MetaGeminis** | Nombre propio |
| "Oficina 3D" | **Oficina** | "3D" en tooltip |
| "Astra" | **Astra** | Se queda |
| "Espacios y nodos" | **Espacios** | Más breve |
| "Directores" | **Directores** | En "Más → Ajustes" |
| "General" | **Ajustes** | Unifica configuración |
| "Accesos" | **Accesos** | En "Más" |
| "Túnel MetaGenesis" | **Túnel** | En "Más" |
| "Capas" | **Capas de red** | En "Más", nombre completo |
| "Recursos de la red" | **Recursos** | En "Más" |

### 2.4 Consolidaciones propuestas

1. **Voces + Producción audiovisual** → una sola pestaña **Voces** (el chat especializado "audiovisual" se abre desde ahí)
2. **Mejoras por neurona** → subsección de **Actualizaciones** (misma temática: capas/niveles)
3. **Imaginación profunda / Sueños** → subsección de **Procesos** (son procesos imaginativos)
4. **Contextos / Entornos / Memorias / Áreas / Reportes** → subsecciones bajo **Agentes** (configuran el comportamiento)

---

## 3. Diseño de Navegación

### 3.1 Escritorio (≥ 640px)

```
┌─────────────────────────────────────────────────────────────────────┐
│  [Trabajo] [Publicar] [Medios] [Agentes] [Comunidad] [≡ Más]  [🔍]  │  ← Fila 1: Familias (botones toggle)
│  ──────────────────────────────────────────────────────────────────  │
│  [Procesos] [Director] [Olas]        [Plegar todo ▲]                │  ← Fila 2: Pestañas de la familia activa
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │  Pulso (4 familias de pastillas)                              │  │
│  └───────────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │  Contenido de la pestaña activa (VentanaPestana + SeccionPlegable) │
│  └───────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

- **Fila 1**: 6 botones de familia (5 principales + "Más" como menú desplegable). Botón activo con acento Trinity (Sky-400). Contador de secciones en cada botón.
- **Fila 2**: `TabsList` horizontal con las secciones de la familia activa. Scroll horizontal si hay muchas. Buscador a la derecha filtra dentro de TODAS las secciones (cruza familias).
- **Menú "Más"**: `DropdownMenu` (Radix) con las 5 secciones de ajustes/infraestructura. Cada ítem navega directo.
- **Búsqueda**: input con `Search` icon, limpia con `X`. Filtra en tiempo real por etiqueta, grupo, id. Si hay resultados, muestra TODOS (ignora familia activa) con badge del grupo.

### 3.2 Móvil (< 640px)

```
┌─────────────────────────────────────┐
│  Genesis                    [≡]     │  ← Header fijo: título + menú hamburguesa
├─────────────────────────────────────┤
│  🔍 Buscar sección…                 │  ← Buscador siempre visible
├─────────────────────────────────────┤
│  ▼ TRABAJO (3)                      │  ← Acordeones por familia
│     Procesos    Director    Olas    │
│  ▼ PUBLICAR (3)                     │
│     Commits   Publicar   Actualiz.  │
│  ▶ MEDIOS (7)                       │  ← Colapsados por defecto
│  ▶ AGENTES (6)                      │
│  ▶ COMUNIDAD (4)                    │
│  ▶ MÁS (5)                          │
├─────────────────────────────────────┤
│  [Plegar todo]                      │  ← Botón global de pliegue
├─────────────────────────────────────┤
│  Pulso (scroll vertical)            │
├─────────────────────────────────────┤
│  Contenido de pestaña activa        │
└─────────────────────────────────────┘
```

- **Acordeones** (`Accordion` de Radix/shadcn) por familia: uno abierto a la vez (el de la pestaña activa). Animación 200ms.
- **Badges** con cuenta de secciones por familia.
- **Buscador** expande todos los acordeones y filtra items; muestra "X resultados en Y familias".
- **Pestaña activa** resaltada dentro del acordeón (fondo Sky-500/20, borde Sky-400/50).
- **Sin textos cortados**: etiquetas completas, `text-wrap: balance` en móviles.
- **Dianas ≥ 44px**: botones de familia y items de acordeón con `min-h-[44px]`.

### 3.3 Tablet / Plegable (640–1024px)

- Igual que escritorio pero fila 1 puede envolver (`flex-wrap`).
- Fila 2 `TabsList` con `scroll-x-auto` y `scrollbar-thin`.
- Acordeón móvil disponible como fallback si `TabsList` tiene > 8 items.

---

## 4. Mejoras de UX Inteligentes (Plugins, Habilidades, Conexiones, Proyectos, Chats, Contextos, Mapas)

### 4.1 Nueva pestaña: **Proyectos** (en familia "Trabajo" o "Publicar")
- Lista de proyectos activos (desde `starseed_memory_root/tasks/` o Supabase `os_projects`)
- Cada proyecto: nombre, estado, última ola, agentes asignados, enlaces a commits/PR
- Acción: "Abrir en Genesis" → filtra pulso y pestañas por ese proyecto

### 4.2 Nueva pestaña: **Plugins / Habilidades** (en familia "Medios")
- Catálogo de skills disponibles (`.agent/skills/`, `~/.hermes/skills/`, `src/lib/library/packages.ts` kind: `skill`)
- Estado: instalado/actualizable/nuevo, versión, origen (local/remoto)
- Acción: instalar, actualizar, ver documentación, ejecutar prueba

### 4.3 Nueva pestaña: **Conexiones** (en familia "Comunidad" o "Más")
- Unifica: Malla de neuronas, Mesh LoRa, Syncthing, Supabase Realtime, Google Drive, Servidores
- Vista tipo "Control Center" compacta: estado (conectado/sincronizando/error), último sync, acciones
- Acceso rápido a `/red-mesh`, `/senales`, `/sincronizacion`, `/servidores`

### 4.4 Chats tipo **Astraura** (mejora de pestaña **Chat** + nueva **Canales**)
- Chat actual (`ChatOrquestacion`) → renombrar a **Chat Director**
- Nueva pestaña **Chats** (o subsección en Canales): lista de canales activos (audiovisual, diseño, general, etc.) con preview del último mensaje, contador no leídos
- Cada canal abre `PanelChatEspecializado` en modal/drawer lateral (no pestaña completa)
- Integración con bus de eventos `relevo_eventos` para notificaciones en tiempo real

### 4.5 **Contextos** (mejora de pestaña **Contextos**)
- Vista de tarjetas: cada contexto = nombre, descripción, agentes que lo usan, última actualización
- Acciones: editar, duplicar, exportar/importar JSON, asignar a agente
- Búsqueda semántica (si hay embeddings) / textual

### 4.6 **Mapas** (nueva pestaña en "Comunidad" o "Medios")
- Mapa 3D de la red mesh (`/red-mesh` embebido o enlace)
- Mapa de neuronas (dispositivos online, latencia, capacidades)
- Mapa de proyectos (dependencias, agentes, olas)
- Selector de vista: 3D / Grafo / Lista

---

## 5. Especificación Técnica de Componentes

### 5.1 `NavegacionPestanasMetaGenesis` (refactor)
**Props nuevas**:
```ts
interface DefinicionSeccion {
  id: string;
  etiqueta: string;
  familia: "trabajo" | "publicar" | "medios" | "agentes" | "comunidad" | "mas";
  pesada?: boolean;           // dynamic import
  icono?: LucideIcon;         // opcional, para móviles
  descripcion?: string;       // tooltip / accesibilidad
  alias?: string[];           // para búsqueda
}
interface Familia {
  id: "trabajo" | "publicar" | "medios" | "agentes" | "comunidad" | "mas";
  titulo: string;
  icono: LucideIcon;
  orden: number;
}
```
**Estados**:
- `familiaActiva: Familia['id']`
- `busqueda: string`
- `acordeonesAbiertos: Set<Familia['id']>` (móvil)
- `modo: 'escritorio' | 'movil' | 'tableta'` (derivado de breakpoint)

### 5.2 `SelectorFamilia` (nuevo, escritorio)
- Row de botones `Button` variant="ghost" con `icono + titulo + badge(count)`
- `aria-pressed` en activo
- Keyboard navigation: `ArrowLeft/Right` entre familias, `Enter` selecciona

### 5.3 `ListaSeccionesMovil` (nuevo, móvil)
- `Accordion` con `AccordionItem` por familia
- `AccordionTrigger`: `icono + titulo + badge + ChevronDown`
- `AccordionContent`: `Grid` 2 columnas de `TabsTrigger` estilo `Button` variant="outline"
- Pestaña activa: `data-[state=active]` styles + `aria-current="true"`

### 5.4 `BuscadorSecciones` (compartido)
- `Command` pattern (shadcn `Command` / `cmdk`) o input simple + filtrado local
- Resultados agrupados por familia con `CommandGroup` / separadores
- Shortcut: `Cmd/Ctrl + K` abre/enfoca

### 5.5 `MenuMas` (nuevo, escritorio)
- `DropdownMenu` (Radix) trigger: `MoreHorizontal` icon + "Más"
- Items: cada sección de familia "mas" con `icono + etiqueta + atajo` (ej. "Ajustes ⌘,")

---

## 6. Accesibilidad y Responsive

| Requisito | Implementación |
|-----------|----------------|
| Contraste 4.5:1 | Tokens Trinity + `mando-cristal.css`; validar en Storybook |
| Foco visible | `focus-visible:ring-2 focus-visible:ring-sky-400` en todos los interactivos |
| Diana 44px | `min-h-[44px] min-w-[44px]` en botones móviles, `touch-target` class |
| Teclado completo | `Tabs` nativo (Radix) + `Accordion` + `DropdownMenu` + `Command` |
| Lectores de pantalla | `aria-label`, `aria-controls`, `aria-expanded`, `role="tablist"` |
| `prefers-reduced-motion` | Desactivar animaciones de acordeón, dropdown, tabs (`transition-none`) |
| Safe areas | `env(safe-area-inset-*)` en header móvil y bottom sheets |
| Plegable 280px | Breakpoint `@media (max-width: 280px)` → 1 columna, texto `text-[10px]` |

---

## 7. Tokens de Diseño (Genesis / Crystal Liquid Glass)

| Token | Valor | Uso |
|-------|-------|-----|
| `--mc-neon-cian` | `rgb(34, 211, 238)` | Acento principal, foco, activo |
| `--mc-neon-violeta` | `rgb(167, 139, 250)` | Secundario, hover |
| `--mc-neon-ambar` | `rgb(251, 191, 36)` | Advertencia, "Te toca a ti" |
| `--mc-cristal-bg` | `rgba(10, 15, 29, 0.85)` | Fondos de paneles |
| `--mc-cristal-borde` | `rgba(255, 255, 255, 0.1)` | Bordes |
| `--mc-radio` | `0.85rem` (13.6px) | Radios armónicos |
| `--mc-blur` | `10px` | Backdrop-filter |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Transiciones 140-240ms |

**Tipografía** (escala φ escritorio, 1.25 móvil):
- Base: 16px (Inter / system-ui)
- Etiqueta: 11px (0.6875rem) uppercase tracking-wide
- Valor: 14px (0.875rem) semibold
- Título sección: 13px (0.8125rem) semibold uppercase

**Espaciado Fibonacci**: `fib-8` (8px) gap items, `fib-13` (13px) padding panel, `fib-21` (21px) gap secciones.

---

## 8. Plan de Migración (sin romper existente)

1. **Fase 1**: Nuevo componente `NavegacionPestanasMetaGenesisV2` junto al actual, feature flag `NEXT_PUBLIC_GENESIS_NAV_V2`
2. **Fase 2**: Migración de `PESTANAS` array a nueva estructura `SECCIONES` + `FAMILIAS` en `centro-mando.tsx`
3. **Fase 3**: Tests de paridad (mismo comportamiento, nueva UI)
4. **Fase 4**: Rollout gradual → 100% → eliminar código viejo
5. **Fase 5**: Nuevas pestañas (Proyectos, Plugins, Conexiones, Mapas) en tareas separadas

---

## 9. Pruebas Requeridas

| Qué | Cómo |
|-----|------|
| Navegación teclado completa | `vitest` + `@testing-library/user-event` (Tab, Arrows, Enter, Esc, Cmd+K) |
| Filtro por familia | Render → click familia → verificar `TabsList` items |
| Búsqueda cruza familias | Input "astra" → muestra Astra (Comunidad) + badge "Comunidad" |
| Móvil: acordeones | Resize 375px → `Accordion` renderizado → click expande/colapsa |
| Móvil: buscador expande todo | Input texto → todos `AccordionContent` abiertos |
| Pestaña pesada: dynamic import | `next/dynamic` chunk no carga hasta click pestaña |
| Accesibilidad | `axe-core` en CI: 0 violaciones AA |
| Visual regression | Storybook + Chromatic (escritorio, móvil, tablet, plegable) |

---

## 10. Referencias

- `memory/diseno/identidades.md` §Genesis — identidad visual y tokens
- `memory/diseno/armonia.md` — escala φ, Fibonacci, rejilla áurea, radios
- `memory/diseno/referencias.md` — fuentes internas, galerías, skills
- `src/components/mando/mando-cristal.css` — patrón cristal bajo coste
- `design-system/starseed-system/DESIGN_RULES.md` — checklist obligatorio
- `architecture/director-diseno.md` — matriz de comprobación (280–3840px)