# Ejemplo Modo A: Lectura de patrón — Navegación lateral colapsable

**Contexto:** mando (panel de administración StarSeed)
**Categoría consultada:** Developer Tools & IDEs
**Marcas seleccionadas:** `raycast`, `warp`, `linear.app`
**Fecha:** 2026-11-25

---

## 1. Raycast — Navegación tipo launcher (carpeta `raycast`)

**Qué resuelve:** Acceso rápido a comandos y extensiones desde una barra central que no ocupa espacio permanente.

**Cómo:**
- Barra flotante centrada (640px máx.) con fondo `rgba(0,0,0,0.85)` + `backdrop-filter: blur(20px)`
- Lista única con navegación por teclado (↑/↓, Enter, ⌘+K para abrir)
- Estados: idle, hover (fondo `rgba(255,255,255,0.08)`), selected (fondo accent + texto blanco)
- Iconos 20px a la izquierda, texto 14px peso 500, atajo derecha 12px peso 400 color mute

**Por qué funciona:** Elimina chrome permanente; el usuario invoca, elige, desaparece — cero ruido visual.

**En StarSeed (ADN mando):**
- Token `superficie.elevacion.modal` para el fondo con blur
- Token `espacio.ritmo.compacto` (8px) para padding interno items
- Token `tipo.ui.pequeño` (14px/500) para labels
- Token `paleta.acento.primario` para estado selected

**No tomar:** Fondo negro puro, tipografía SF Pro, atajos tipo macOS, branding Raycast.

---

## 2. Warp — Panel lateral de blocks/terminals (carpeta `warp`)

**Qué resuelve:** Navegación entre bloques de terminal, workflows y AI en una columna fija 280px.

**Cómo:**
- Columna fija izquierda 280px, fondo `rgb(28,28,30)` (near-black)
- Grupos colapsables: "Terminals", "Workflows", "Drive", "Settings"
- Items: icono 16px + label 13px peso 400, padding 8px 12px, radio 6px
- Hover: fondo `rgba(255,255,255,0.05)`; Active: fondo `rgba(120,120,255,0.15)` + borde izquierdo 2px accent
- Colapsado: solo iconos 24px, tooltip al hover (300ms delay)

**Por qué funciona:** Jerarquía clara (grupo → item), densidad ajustable, estado activo visible sin recargar.

**En StarSeed (ADN mando):**
- Token `espacio.zona.lateral` (280px expandido / 56px colapsado)
- Token `superficie.elevacion.nivel1` para hover, `nivel2` para active
- Token `tipo.ui.caption` (13px/400) para labels
- Token `paleta.acento.primario` para borde activo
- Token `espacio.ritmo.normal` (12px) padding items

**No tomar:** Near-black fijo, iconos específicos de terminal, naming "Workflows/Drive".

---

## 3. Linear — Navegación de proyecto con secciones inteligentes (carpeta `linear.app`)

**Qué resuelve:** Navegación contextual que muestra solo lo relevante al proyecto actual (Issues, Cycles, Views, Docs).

**Cómo:**
- Sidebar 256px, fondo `rgb(19,19,19)` con bordes sutiles `rgba(255,255,255,0.06)`
- Secciones: "Project" (fijo), "Views" (dinámico), "Cycles" (temporal), "More" (colapsable)
- Items: icono 18px + label 13px peso 500, padding 6px 10px, radio 4px
- Badge contador a la derecha (fondo `rgba(138, 103, 255, 0.15)`, texto accent, radio 9999px)
- Active: fondo `rgba(138, 103, 255, 0.1)` + subrayado izquierdo 2px accent
- Colapsado automático en móvil (< 768px) → bottom sheet

**Por qué funciona:** Agrupa por relevancia temporal, badges informativos sin ruido, colapso responsive nativo.

**En StarSeed (ADN mando):**
- Token `espacio.zona.lateral` (256px / 56px)
- Token `superficie.borde.sutil` para divisores
- Token `tipo.ui.caption` (13px/500) para labels
- Token `firmas.badge.contador` para badges (radio full, padding 2px 6px)
- Token `paleta.acento.primario` para active y badges
- Token `espacio.responsive.breakpoint.tablet` (768px) para colapso

**No tomar:** Fondo negro puro, purple Linear, tipografía Inter, naming "Cycles/Views".

---

## Síntesis para agente diseñador

> **Patrón recomendado para mando:** Sidebar colapsable 256px/56px con grupos semánticos fijos + dinámicos, items 13px/500 con icono 18px, estado active con borde izquierdo 2px `paleta.acento.primario` + fondo sutil 10%, badges contadores en `firmas.badge.contador`, hover `superficie.elevacion.nivel1`, breakpoint tablet 768px → bottom sheet. Usar tokens ADN mando en todo; nada de hardcoded hex.