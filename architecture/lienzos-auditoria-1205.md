# Auditoría de Lienzos (ARS1205)

## 1. Tabla de lienzos en StarSeed OS

| Lienzo | Ubicación | Tipo | Uso / Estado |
| :--- | :--- | :--- | :--- |
| **CanvasBoard** | `src/components/canvas/canvas-board.tsx` | Componente | Activo (`/pizarra`) |
| **DesignIntegrationCanvas** | `src/components/design-canvas/DesignIntegrationCanvas.tsx` | Componente | Huérfano |
| **CreationCenter** | `src/components/creation/creation-center.tsx` | Componente | Activo |
| **LienzoComposer** | `src/components/creation/lienzo-composer.tsx` | Componente | Activo |
| **CanvasEditor** | `src/components/canvas-editor.tsx` | Componente | Activo (`/publish`) |
| **Lienzo Widget** | `src/components/dashboard/widgets/gen5/_catalogo/lienzo.tsx` | Componente | Activo (Gen5/6) |
| **AudiomorphicCanvas** | `src/components/audiomorphic/audiomorphic-canvas.tsx` | Componente | Activo |
| **XR Pizarra** | `src/components/xr/shell/pizarra-3d.tsx` | Componente | Activo (XR) |

## 2. Análisis del Lienzo Huérfano

*   **Identificación:** `src/components/design-canvas/DesignIntegrationCanvas.tsx` y su ruta asociada `/design-canvas` (`src/app/(app)/design-canvas/page.tsx`).
*   **Diagnóstico:** El sistema ha migrado hacia `/estudio` (`src/components/estudio/DesignStudio.tsx`). Casi todas las referencias en el OS (Dock, Paleta de Comandos, Widgets de Temas, Biblioteca, Perfil) han sido actualizadas para apuntar a `/estudio`. Las únicas excepciones son referencias antiguas en `appearance-editor.tsx` y `theme-gallery.tsx`.
*   **Estado:** Huérfano. Es una implementación antigua acoplada a una versión previa de `appearance-context`.

## 3. Arsenal de herramientas 1205 para rediseño

Para modernizar el ecosistema de lienzos hacia una visión unificada, se recomienda integrar las herramientas del arsenal 1205:

*   **Blender MCP:** Para crear componentes 3D y escenas inmersivas.
*   **Rapier:** Para integrar física (p. ej., lienzos con gravedad o colisiones).
*   **Manim:** Para animaciones matemáticas/geométricas programáticas.
*   **PixelFX / Librosa:** Para procesar texturas y audio en tiempo real dentro de los lienzos.

## 4. Brief de rediseño (Pendiente de Maggasukha)

El objetivo es consolidar `/estudio` como el centro de diseño único.
1.  **Migración:** Redirigir `/design-canvas` a `/estudio`.
2.  **Limpieza:** Eliminar `src/components/design-canvas/` tras verificar que no queden referencias.
3.  **Unificación:** Integrar `DesignIntegrationCanvas` en la estructura de `DesignStudio`.
4.  **Modernización:** Utilizar el nuevo arsenal para dotar al lienzo de propiedades físicas y reactivas superiores.
