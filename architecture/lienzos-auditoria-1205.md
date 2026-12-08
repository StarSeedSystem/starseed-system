# Lienzos de Creación · Auditoría ARS1205

## 1. Tabla de Lienzos

| # | Lienzo | Ruta / Página | Integración | Estado |
|---|---|---|---|---|
| 1 | `/pizarra` (canvas-board + tldraw-board + xr-view) | `src/app/(app)/pizarra/page.tsx`; dock `id: 'pizarra'` | Registro en OmniDock, navegación por `?canvas=<id>`, `?board-space=<id>`, `?engine=tldraw|starseed` | ✅ Usado |
| 2 | `/pizarras` (work-centers) | `src/app/(app)/pizarras/page.tsx` | Integraciones: `PizarraDesignActions`, `BarraDisenoPizarraAbierta`, `WorkCenters` | ✅ Usado |
| 3 | `/design-canvas` (DesignIntegrationCanvas) | `src/app/(app)/design-canvas/page.tsx` | Usado en: `settings/appearance`, `personas/StrategicLayout`, `personas/AnalystLayout`, `personas/CreativeLayout`, `estudio/DesignStudio` | ✅ Usado |
| 4 | `creation/lienzo-composer` (creation-center) | `/crear?area=lienzo` ⊂ `src/app/(app)/crear/page.tsx` | `CreationCenter` → `lienzo-composer.tsx`; bloques LEGADO/RICO; `blockHasContent` en protomolécula | ✅ Usado |
| 5 | `publish/canvas-editor` | **Sin ruta dedicada**; incrustado en `publish/page.tsx` (línea 57, 1218) | También en `comment-system.tsx`; **no hay `src/app/(app)/canvas-editor/page.tsx`** | ⚠️ **HUÉRFANO** — sin página propia, solo componente embebido |
| 6 | `gen5/_catalogo/lienzo.tsx` | Sin ruta de página propia; catálogo dinámico de widgets gen5 | Usado por 11 widgets gen5 (flow-director, crypto-shield, merit-gallery, etc.) vía `import { Lienzo, useLienzo } from "./_catalogo/lienzo"` | ✅ Usado (catálogo) |
| 7 | `audiomorphic-canvas` | `/audiomorphic` page; `background-layer-stack`, `panel-en-vivo` | Integra visualizador de sonido con 20 geometrías nativas; `withBackground` modo app | ✅ Usado |

---

## 2. Lienzo Huérfano: `publish/canvas-editor`

### Por qué es huérfano

- **Sin ruta de página**: No existe `src/app/(app)/canvas-editor/page.tsx` ni ninguna ruta registrada en el sistema de rutas de Next.js.
- **Embedded-only**: El componente `CanvasEditor` se importa y usa dentro de `publish/page.tsx` (línea 57: `import { CanvasEditor } from "@/components/canvas-editor"`) y también en `comment-system.tsx`, pero nunca se publica como página independiente accesible por el usuario.
- **Falta de registro en medios**: No aparece en OmniDock, ni en App Catalog, ni como ruta `/canvas-editor`. El usuario no puede navegar a él directamente.
- **Comparación**: Los demás lienzos tienen sus propias páginas y rutas (`/pizarra`, `/pizarras`, `/design-canvas`, `/audiomorphic`) o forman parte de un catálogo dinámico (`gen5/_catalogo/lienzo.tsx`).

### Pruebas

- `grep -rn "CanvasEditor" src/app --include="*.tsx" | grep -v node_modules` → solo aparece en `publish/page.tsx` y `comment-system.tsx`, nunca como ruta de página.
- `find src/app -name "*canvas-editor*"` → no encuentra directorio de página.
- `grep -rn "path: '/canvas-editor'\|path: '/lienzo-editor'\|canvas-editor'\)` en dock-config y app-catalog → sin coincidencias.

---

## 3. Qué herramientas del Arsenal 1205 le darían sentido

Desde `architecture/arsenal-audiovisual-1205.md`, estas herramientas cobrarían sentido para `canvas-editor`:

| Herramienta | Aporte al canvas-editor |
|---|---|
| **Blender MCP** | Modelado 3D y exportación de escenas para incrustar en el lienzo como bloques `type: 'container'` o `type: 'image'`; permitirías "traer" objetos Blender al lienzo de publicación. |
| **React Three Rapier** | Físicas web (colisiones, gravedad) sobre elementos del lienzo (`type: 'shape'`); interacciones físicas en tiempo real sobre bloques arrastrados. |
| **manim** | Animaciones matemáticas y diagramas que se podrían serializar como bloques `type: 'code'` o `type: 'graph'` para enriquecer posts. |
| **pixelfx** | Efectos visuales (partículas, sombras, blur) aplicables a elementos del lienzo; enriquecería el renderizado de `type: 'image'` y `type: 'shape'`. |
| **librosa** | Análisis de ritmo y sección para generar "grillas de corte" automáticas que poblaran el lienzo con bloques alineados al pulso; útil para publicaciones con contenido multimedia sincronizado. |

---

## 4. Brief de Rediseño (cuando Maggasukha lo pida)

### Problema
El `CanvasEditor` es un componente potente (diseño tipo block canvas, capas, páginas, herramientas de creación/edición) pero queda aislado sin una presencia pública. El usuario no puede acceder a él como página independiente, solo dentro de un post de publicación o comentario.

### Solución propuesta

1. **Crear ruta dedicada** `src/app/(app)/canvas-editor/page.tsx` con patrón similar a `/pizarra`:
   - `<CanvasEditor isOpen={true} onOpenChange={() => {}} area="comment" />` como default abierto
   - Parámetros `?area=comment|politics|education|culture` para cambiar el contexto de herramientas
   - Soporte `?canvas=<id>` para abrir un lienzo existente

2. **Registrar en los medios**:
   - Añadir `id: 'canvas-editor'` al dock-config.ts (similar a `pizarra`)
   - Añadir entrada en `src/lib/library/packages.ts` con `kind: 'canvas'`, `route: '/canvas-editor'`
   - Agregar al `APP_CATALOG` como sección de "Creación Libre"

3. **Integración con arsenal 1205** (opcional, cuándo el director lo pida):
   - Botón "Importar Blender" → llamada al MCP Blender → exportar escena a bloque `type: 'container'` del canvas
   - Botón "Aplicar física Rapier" → habilitar interacciones físicas sobre bloques seleccionados
   - Generador de grillas automáticas con librosa → alinear bloques al ritmo de la publicación

4. **Mejoras UI**:
   - Panel lateral de capas ya existe; añadir vistas previas de bloques
   - Accesos directos (teclado): `T` = texto, `R` = rectángulo, `B` = botón, `C` = código, `I` = imagen
   - Guardado automático en `localStorage` `starseed.canvas.editor.v1` con versionado

### Resultado esperado
El usuario navega a `/canvas-editor`, tiene un lienzo de trabajo completo con todas las herramientas de creación, puede guardar como borrador, publicar en los destinos habituales (política, educación, cultura), y el componente deja de ser "huérfano" al tener ruta propia, registro en dock y presencia en el catálogo de aplicaciones.