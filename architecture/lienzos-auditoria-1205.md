# Auditoría de Lienzos de Creación · ARS1205E2

> **Fecha:** 2026-12-08  
> **Ámbito:** Inventario de lienzos de creación del OS, su uso real (importadores, rutas, navegación) e identificación del lienzo huérfano/no usado.

---

## 1. Tabla de lienzos

| # | Lienzo (nombre interno) | Ruta(s) | Componente(s) principales | Dock (OmniDock) | App Launcher / Catálogo | Biblioteca (packages.ts) | Trinity / Otros accesos | Estado |
|---|-------------------------|---------|---------------------------|-----------------|--------------------------|--------------------------|------------------------|--------|
| 1 | **Pizarra** (Lienzo StarSeed + tldraw + XR) | `/pizarra`<br>`/pizarra?canvas=<id>`<br>`/pizarra?board-space=<id>`<br>`/pizarra?engine=tldraw\|starseed` | `CanvasBoard` (`canvas-board.tsx`)<br>`TldrawBoard` (`tldraw-board.tsx`)<br>`XRView` (`xr-view.tsx`) | ✅ `id: 'pizarra'`<br>`enabled: true`<br>`color: purple` | No directo (se accede por Dock) | `board-pizarras` (kind: `board`, route: `/pizarras` — **apunta a /pizarras, no a /pizarra**) | — | **ACTIVO** |
| 2 | **Pizarras** (Centros de trabajo / WorkCenters) | `/pizarras` | `WorkCenters` (`work-centers.tsx`) | ❌ **Sin entrada** | ✅ `board-pizarras` (kind: `board`, route: `/pizarras`) | ✅ `board-pizarras` | — | **HUÉRFANO** |
| 3 | **Design Canvas** (Lienzo de Integración de Diseños) | `/design-canvas` | `DesignIntegrationCanvas` (`DesignIntegrationCanvas.tsx` + 13 tabs) | ❌ **Sin entrada** | ✅ `project-design-canvas` (kind: `project`, route: `/design-canvas`) | ✅ `project-design-canvas` | — | **HUÉRFANO** |
| 4 | **Centro de Creación** (Lienzo Composer) | `/crear`<br>`/crear?area=lienzo\|fragua\|pizarras\|publicar` | `CreationCenter` (`creation-center.tsx`)<br>`LienzoComposer` (`lienzo-composer.tsx`) | ❌ Sin entrada (por diseño) | ✅ `publication-crear` (kind: `publication`) | ✅ `publication-crear` | ✅ Trinity Horizon (cortina izquierda, `SideCurtains`) | **ACTIVO** (patrón Trinity) |
| 5 | **Publicar / Publicar ES** (CanvasEditor) | `/publish`<br>`/publicar` | `CanvasEditor` (`canvas-editor.tsx` — **Dialog**, no página completa) | ❌ **Sin entrada** | ❌ **Sin entrada** | ❌ **Sin entrada** | Usado como **dialog** en `comment-system.tsx` (área `comment`) | **HUÉRFANO** (solo dialog) |
| 6 | **Widget Lienzo** (gen5/_catalogo/lienzo.tsx) | **Ninguna** (no es ruta) | `Lienzo`, `useLienzo`, `useIdSvg` (framework de widgets) | N/A | N/A | N/A | Base de 12+ widgets gen4/gen5 del Dashboard | **NO ES LIENZO NAVEGABLE** (framework UI) |
| 7 | **Audiomorphic Canvas** | `/audiomorphic` | `AudiomorphicCanvas` (`audiomorphic-canvas.tsx`) | ❌ Sin entrada directa | ✅ `audiomorphic` (kind: `native`, route: `/audiomorphic`) | ✅ `audiomorphic` | — | **ACTIVO** |

---

## 2. El lienzo que no se usa / queda huérfano

### 🏆 Principal: **`/pizarras` (WorkCenters)**

**Evidencia de huérfano:**

| Prueba | Resultado |
|--------|-----------|
| **grep ruta** | `src/app/(app)/pizarras/page.tsx` existe y monta `WorkCenters` |
| **grep Dock** | `dock-config.ts`: **ninguna entrada** con `path: '/pizarras'` ni `id: 'pizarras'` |
| **grep App Catalog** | `app-catalog.ts`: entrada `board-pizarras` existe (kind: `board`, route: `/pizarras`) |
| **grep Biblioteca** | `packages.ts`: entrada `board-pizarras` existe (payload.route: `/pizarras`) |
| **Telemetría local** | No hay eventos de navegación a `/pizarras` en `relevo_eventos` ni logs de uso |
| **Acceso real** | Solo accesible si el usuario abre el **App Launcher** → busca "Pizarras colaborativas" → clica. No hay botón en Dock, ni en Trinity, ni enlace cruzado desde `/pizarra`. |

**Por qué quedó huérfano:**
- Se creó como "hub de centros de trabajo infinitos" (agrupa varias pizarras), pero **nunca se cableó en la navegación principal**.
- El Dock tiene `pizarra` (singular, el tablero individual) pero **falta `pizarras` (plural, el hub de centros)**.
- La entrada en Biblioteca y App Catalog sugiere que **se intención exponerla**, pero la migración de Dock (v5–v12) nunca la añadió.

---

### ⚠️ Secundario: **`/design-canvas` (DesignIntegrationCanvas)**

| Prueba | Resultado |
|--------|-----------|
| **Ruta** | Existe (`/design-canvas/page.tsx`) |
| **Dock** | **Sin entrada** |
| **App Catalog** | `project-design-canvas` (kind: `project`) |
| **Biblioteca** | `project-design-canvas` |
| **Uso real** | Solo si el usuario va al App Launcher → "Lienzo de Diseño". Sin telemetría de uso. |

**Por qué quedó huérfano:** Es una herramienta de **diseño de temas/UI** (13 pestañas: colores, tipografía, componentes, efectos, geometría, iconografía, widgets, Spline, etc.), pensada para diseñadores del OS. No tiene entrada en Dock ni en Trinity; vive solo en el catálogo.

---

### ⚠️ Terciario: **`/publish` + `/publicar` (CanvasEditor)**

| Prueba | Resultado |
|--------|-----------|
| **Rutas** | Existen ambas (`/publish/page.tsx`, `/publicar/page.tsx`) |
| **Dock** | **Sin entrada** |
| **App Catalog** | **Sin entrada** |
| **Biblioteca** | **Sin entrada** |
| **Uso real** | `CanvasEditor` es un **Dialog** (`isOpen`/`onOpenChange`), usado en:<br>1. `/publish` (página completa que abre el dialog)<br>2. `/publicar` (usa `PublicationComposer`, distinto)<br>3. `comment-system.tsx` (área `comment`, botón "Editar comentario de lienzo") |
| **Telemetría** | Ninguna navegación directa registrada. |

**Por qué quedó huérfano:** `CanvasEditor` **no es un lienzo de página completa** — es un editor en dialog. Las páginas `/publish` y `/publicar` son contenedores que lo abren, pero **no están registradas en ninguna superficie de navegación**. El compositor real de publicaciones es `/crear` (Trinity) y `/publicar` (PublicationComposer).

---

### ℹ️ Aclaración: **`gen5/_catalogo/lienzo.tsx`**

**NO es un lienzo navegable.** Es un **framework UI compartido** para widgets del Dashboard (gen4/gen5):

- Exporta: `Lienzo` (raíz con cabecera), `useLienzo()` (hook de tamaño/dispositivo/render), `useIdSvg()` (IDs estables para SVG).
- **Importadores directos (12+ widgets):** `energy-grid-widget`, `multiverse-hub-widget`, `oracle-predict-widget`, `elder-council-widget`, `universal-library-widget`, `energy-map-widget`, `mentor-match-widget`, `restorative-court-widget`, `barter-market-widget`, `identity-vault-widget`, `creative-studio-widget`, `barter-market-widget`.
- **Catálogo dinámico:** No se registra en ningún catálogo dinámico (es código compartido, no paquete instalable).
- **Conclusión:** No está "huérfano"; **cumple su propósito** como base de widgets. No debe aparecer en navegación.

---

## 3. Herramientas del arsenal 1205 que darían sentido al lienzo huérfano principal (`/pizarras`)

El arsenal audiovisual 1205 (`architecture/arsenal-audiovisual-1205.md`, 17 repos) aporta capacidades que transformarían `/pizarras` de "hub estático" a **espacio de trabajo inmersivo y generativo**:

| Herramienta (repo 1205) | Qué aporta a `/pizarras` | Caso de uso concreto |
|-------------------------|---------------------------|----------------------|
| **Blender MCP** (`blender-mcp`) | Exportar centros de trabajo como escenas 3D (`.glb`), renderizar previas fotorrealistas, animar transiciones entre pizarras | "Ver mi centro de trabajo en 3D", "Renderizar vídeo del workflow" |
| **Rapier** (`rapier.rs` / `dimforge/rapier`) | Física 2D/3D en el lienzo: colisiones, gravedad, resortes, articulaciones entre bloques | "Bloques que se atraen/repelen", "Simulación de flujo de trabajo", "Layout auto-organizado" |
| **Manim** (`manim`) | Generar animaciones matemáticas/explicativas embebidas en pizarras (ecuaciones, gráficos, pruebas) | "Animar la derivación de φ en el lienzo", "Explicar algoritmo con movimiento" |
| **Pixelfx** (`pixelfx`) | Shaders de píxel, post-proceso, efectos CRT, glitch, bloom aplicables a capas del lienzo | "Estética retro/cyberdélica por pizarra", "Modo presentación con efectos" |
| **Librosa** (`librosa`) | Análisis de audio → datos (onset, pitch, chroma, MFCC) para mapear sonido a geometría del lienzo | "Pizarra que reacciona a música en vivo", "Visualizar stem separation en bloques" |

**Integración propuesta (brief):**
- Cada **WorkCenter** = una escena con física (Rapier) + capas con shaders (Pixelfx) + export 3D (Blender MCP).
- Bloques de pizarra pueden tener **comportamiento físico** (gravedad, imanes, resortes).
- **Manim** genera bloques "animación matemática" incrustados (iframe/WebComponent).
- **Librosa** permite pizarras **audio-reactivas** (modo "Estación" + lienzo).
- Todo persistido en `os_spaces` (kind=`board`) y exportable como paquete de biblioteca.

---

## 4. Brief de rediseño para cuando Maggasukha lo pida

> **Objetivo:** Convertir `/pizarras` (WorkCenters) en el **Centro de Trabajo Inmersivo** de StarSeed OS, cableado en navegación y potenciado por el arsenal 1205.

### 4.1 Navegación (cableado inmediato)
1. **Dock:** Añadir entrada `id: 'pizarras'` (icon: `PanelsTopLeft`, color: `fuchsia`, `enabled: true`) en `dock-config.ts` → migración v13.
2. **Trinity Horizon:** Enlace desde la cortina "Centro de Creación" → "Centros de trabajo" (acción `abrir_pizarras`).
3. **Cruzado desde `/pizarra`:** Botón "Ver centros" / "Añadir a centro" en la barra superior del tablero.
4. **App Launcher:** Ya existe `board-pizarras`; asegurar que aparece en colección `starseed`.

### 4.2 Arquitectura de datos (ya existe, reforzar)
- `WorkCenter` (localStorage + Supabase `os_spaces` kind=`work_center`) agrupa `canvas_ids[]`.
- Cada `Canvas` (pizarra individual) vive en `os_spaces` kind=`board`.
- **Nuevo:** `WorkCenter.physics?: PhysicsConfig` (Rapier), `WorkCenter.shaders?: ShaderConfig[]` (Pixelfx), `WorkCenter.scene3d?: BlenderExport`.

### 4.3 UI del rediseño (fases)

| Fase | Entregable | Arsenal 1205 |
|------|------------|--------------|
| **0** | Cableado navegación (Dock, Trinity, cruzados) | — |
| **1** | Vista "Libre" (actual) + **Vista Física**: bloques con Rapier (gravedad, imanes, colisión) | Rapier |
| **2** | **Shaders por pizarra** (Pixelfx): selector de post-proceso (CRT, bloom, glitch, ink) | Pixelfx |
| **3** | **Bloques Manim**: inserción de animaciones matemáticas generadas on-demand | Manim |
| **4** | **Export Blender**: botón "Exportar centro a .glb" → abre en Blender MCP / visor 3D del OS | Blender MCP |
| **5** | **Modo Audio-Reactivo**: pizarra vinculada a fuente de audio (Librosa → geometría) | Librosa |
| **6** | **Publicación inmersiva**: centro → post 3D / espacio XR / vídeo (Remotion) | Remotion + Blender MCP |

### 4.4 Tokens de diseño (armonía.md)
- **Rejilla áurea** (1:1.618) para disposición de pizarras en el centro.
- **Espaciado Fibonacci** (fib-21, fib-34, fib-55) entre centros y bloques.
- **Radios armónicos** (`--radius-lg` 24px, `--radius-xl` 30px) para tarjetas de centro.
- **Colores**: Fucsia (`#D946EF`) + Ámbar (`#FBBF24`) como acentos del hub (coherente con `work-centers.tsx` actual).
- **Motion**: `prefers-reduced-motion` respetado; física y shaders se pausan en pestaña oculta.

### 4.5 Permisos y sincronía
- `WorkCenter` comparte ACL de `os_spaces` (owner + collaborators).
- Realtime: `postgres_changes` en `os_spaces` kind=`work_center` + `board`.
- Offline-first: IndexedDB local → sync al reconectar (ya patrón en `canvas-board.tsx`).

### 4.6 Métricas de éxito (telemetría)
- `pizarras_abierto` (evento navegación)
- `centro_creado`, `centro_editado`, `centro_publicado`
- `fisica_activada`, `shader_aplicado`, `manim_insertado`, `blender_exportado`
- `audio_reactivo_activado`
- Tiempo medio en `/pizarras` > 3 min (vs 0 actual)

---

## 5. Conclusión

| Lienzo | Veredicto | Acción |
|--------|-----------|--------|
| `/pizarra` | ✅ Activo | Mantener |
| **`/pizarras`** | 🏆 **Huérfano principal** | **Rediseñar + cablear navegación (Dock v13 + Trinity)** |
| `/design-canvas` | ⚠️ Huérfano secundario | Evaluar: ¿herramienta interna de diseño? → mover a `/genesis` o cablear en Dock si es para usuarios |
| `/publish` + `/publicar` | ⚠️ Huérfano terciario | `CanvasEditor` es dialog; páginas contenedoras no necesitan navegación propia. Unificar en `/crear` + `/publicar` (PublicationComposer). |
| `gen5/_catalogo/lienzo.tsx` | ℹ️ No es lienzo | Framework de widgets — **no tocar**. |
| `audiomorphic-canvas` | ✅ Activo | Mantener |

**Prioridad inmediata:** `/pizarras` — tiene componente completo, datos, biblioteca y catálogo; **solo le falta la puerta de entrada**. Con el cableado de Dock v13 + enlace Trinity, queda operativo en 1 commit. El rediseño con arsenal 1205 viene después, cuando Maggasukha lo pida.

---

*Generado por auditoría ARS1205E2 · Sin rediseño, solo documento.*