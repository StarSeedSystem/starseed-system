# Ejemplo Modo B: Escribir DESIGN.md — Contexto "mando"

**ADN fuente:** `memory/diseno/adn/mando/dna.json` (registro `ADN-MND-20261120`, fecha 2026-11-20)
**Formato elegido:** Numerado (9 secciones)
**Fecha generación:** 2026-11-25

---

# Design System — StarSeed Mando

## 1. Visual Theme & Atmosphere

El panel **Mando** es la consola de operaciones de StarSeed OS: una interfaz de alta densidad, técnica y serena, diseñada para sesiones largas de 감독 y control. Opera sobre canvas oscuro (`#0d0d12`) con acento **azul eléctrico** (`#00d4ff`) como única evento cromático — inspirado en paneles de control de misión y terminales modernos.

**Carácter:** Preciso, funcional, sin ruido decorativo. La jerarquía nace de peso tipográfico y espacio, no de color.
**Adjetivos ADN:** `técnico`, `sereno`, `denso`, `operativo`
**Linaje:** Terminal moderno + panel de control de misión + IDE oscuro

---

## 2. Color Palette & Roles

### Primario
- **Azul Eléctrico** (`#00d4ff`): Acento único — CTA primario, enlaces, indicadores de estado activo, focus rings. Cobertura: 3–5 % de la UI.
- **Azul Eléctrico Profundo** (`#009ac7`): Hover/pressed de CTA, bordes de outlined.
- **Azul Eléctrico Sutil** (`rgba(0,212,255,0.12)`): Fondos de badges activos, hover de rows, focus input.

### Superficie (Escala oscura)
- **Canvas Profundo** (`#0d0d12`): Fondo principal páginas.
- **Canvas Elevado** (`#14141e`): Cards, paneles, sidebar, modales.
- **Canvas Interactivo** (`#1a1a28`): Hover rows, inputs enfocados.

### Neutros / Texto
- **Tinta Pura** (`#f0f0f5`): Texto principal (headings, body).
- **Tinta Secundaria** (`#b8b8cc`): Texto secundario, labels, placeholders.
- **Tinta Mute** (`#787890`): Texto terciario, timestamps, ayudas.
- **Tinta Faint** (`#484858`): Deshabilitado, divisores muy sutiles.

### Semánticos
- **Verde Operativo** (`#10c47a`): Éxito, estado "online", métricas positivas. Fondo badge: `rgba(16,196,122,0.15)`.
- **Ámbar Alerta** (`#f5b800`): Advertencia, estado "pending", cola. Fondo badge: `rgba(245,184,0,0.15)`.
- **Rojo Crítico** (`#ff4444`): Error, estado "offline/fail", acción destructiva. Fondo badge: `rgba(255,68,68,0.15)`.
- **Violeta Sistema** (`#a855f7`): Tareas encoladas, agentes escribiendo, IA. Fondo badge: `rgba(168,85,247,0.15)`.

### Bordes
- **Hairline** (`rgba(255,255,255,0.06)`): Divisores por defecto, bordes cards.
- **Hairline Fuerte** (`rgba(255,255,255,0.12)`): Bordes enfocados, separadores de sección.

> **Nota:** Todos los nombres son descriptivos. Los hexadecimales son medidos del ADN; lo marcado "inferido" no está en el ADN original.

---

## 3. Typography Rules

### Familias
- **Display / UI Mono**: `JetBrains Mono`, fallback: `ui-monospace, Menlo, Monaco, Consolas, monospace`
- **UI / Body**: `IBM Plex Sans`, fallback: `system-ui, -apple-system, Helvetica, Arial, sans-serif`

> Sustitución ADN: fuentes propietarias reemplazadas por equivalentes open-source.

### Jerarquía

| Rol | Familia | Tamaño | Peso | Interlineado | Tracking | Uso |
|-----|---------|--------|------|--------------|----------|-----|
| Display Hero | IBM Plex Sans | 32px | 600 | 1.25 | -0.5px | Título página principal |
| Section Heading | IBM Plex Sans | 20px | 600 | 1.30 | -0.25px | Encabezados de sección/card |
| Sub-heading | IBM Plex Sans | 16px | 500 | 1.40 | normal | Sub-secciones, tabs |
| Body | IBM Plex Sans | 14px | 400 | 1.50 | normal | Texto por defecto |
| Body Medium | IBM Plex Sans | 14px | 500 | 1.50 | normal | Labels, leyendas |
| Caption | IBM Plex Sans | 12px | 400 | 1.45 | normal | Ayudas, timestamps |
| Micro | IBM Plex Sans | 11px | 500 | 1.00 | 0.5px uppercase | Badges, chips, contadores |
| Code / Mono | JetBrains Mono | 13px | 400 | 1.55 | normal | Código, logs, IDs, métricas |
| Code Sm | JetBrains Mono | 11px | 400 | 1.50 | normal | Inline code, paths |

---

## 4. Component Stylings

### Buttons

**Primario (CTA único por vista)**
- Fondo: `Azul Eléctrico` | Texto: `Canvas Profundo` (`#0d0d12`)
- Padding: 10px 20px | Radio: 8px | Peso: 500
- Hover: `Azul Eléctrico Profundo` | Focus: ring 2px `Azul Eléctrico Sutil`

**Secundario (Outline)**
- Fondo: `transparent` | Texto: `Azul Eléctrico` | Borde: 1px `Azul Eléctrico`
- Padding: 10px 20px | Radio: 8px
- Hover: `Azul Eléctrico Sutil` | Focus: ring 2px `Azul Eléctrico Sutil`

**Ghost (Toolbar)**
- Fondo: `transparent` | Texto: `Tinta Secundaria` | Padding: 8px 12px | Radio: 6px
- Hover: `Canvas Interactivo` | Texto: `Tinta Pura`

**Destructivo**
- Fondo: `transparent` | Texto: `Rojo Crítico` | Borde: 1px `Rojo Crítico`
- Hover: `rgba(255,68,68,0.12)` | Texto: `Rojo Crítico`

### Badges / Chips

**Estado (online/pending/offline/queue)**
- Padding: 3px 8px | Radio: 9999px | Tipo: Micro (11px/500/uppercase)
- Online: Fondo `rgba(16,196,122,0.15)` | Texto `Verde Operativo`
- Pending: Fondo `rgba(245,184,0,0.15)` | Texto `Ámbar Alerta`
- Offline: Fondo `rgba(255,68,68,0.15)` | Texto `Rojo Crítico`
- Queue: Fondo `rgba(168,85,247,0.15)` | Texto `Violeta Sistema`

**Contador (sidebar, tabs)**
- Padding: 2px 6px | Radio: 9999px | Tipo: Micro | Fondo `Azul Eléctrico Sutil` | Texto `Azul Eléctrico`

### Inputs / Selects

- Fondo: `Canvas Elevado` | Texto: `Tinta Pura` | Placeholder: `Tinta Mute`
- Borde: 1px `Hairline` | Radio: 8px | Padding: 10px 14px | Tipo: Body (14px/400)
- Focus: Borde `Azul Eléctrico` | Ring 2px `Azul Eléctrico Sutil`
- Error: Borde `Rojo Crítico` | Ring 2px `rgba(255,68,68,0.2)`

### Cards / Panels

**Default**
- Fondo: `Canvas Elevado` | Borde: 1px `Hairline` | Radio: 12px
- Padding interno: 20px (desktop) / 16px (mobile)

**Elevada (Modal, Dropdown, Tooltip)**
- Fondo: `Canvas Elevado` | Sombra: `0 8px 32px rgba(0,0,0,0.4)` | Radio: 12px
- Borde: 1px `Hairline Fuerte`

**Sidebar Panel**
- Fondo: `Canvas Elevado` | Borde derecho: 1px `Hairline` | Sin radio (edge-to-edge)

### Tablas (Data Grid)

- Header: Fondo `Canvas Profundo` | Texto `Tinta Secundaria` | Tipo Body Medium | Padding 12px 16px | Borde inferior 1px `Hairline`
- Row: Fondo `Canvas Elevado` (alt: `Canvas Profundo`) | Hover: `Canvas Interactivo` | Padding 10px 16px | Borde inferior 1px `Hairline`
- Cell mono: Tipo Code Sm (11px) para IDs, hashes, métricas

---

## 5. Layout Principles

### Espaciado (Base 4px, escala Fibonacci: 4, 8, 12, 16, 20, 24, 32, 48, 64)
- `espacio.xs` 4px | `espacio.sm` 8px | `espacio.md` 12px | `espacio.lg` 16px | `espacio.xl` 20px | `espacio.2xl` 24px | `espacio.3xl` 32px | `espacio.4xl` 48px | `espacio.5xl` 64px

### Rejilla
- Container máx. 1440px, centrado, padding lateral `espacio.xl` (20px)
- Sidebar fija: 256px expandida / 56px colapsada (solo iconos)
- Header fija: 56px alto | `z-index: 100`
- Área de trabajo: `calc(100vw - 256px)` / `calc(100vh - 56px)`

### Ritmo vertical
- Sección → sección: `espacio.3xl` (32px)
- Card → card: `espacio.lg` (16px)
- Elemento → elemento dentro de card: `espacio.md` (12px)

### Zonas seguras
- Mobile: `env(safe-area-inset-*)` respetados en header y bottom sheet
- Foldable: breakpoint 840px para layout dual-pane

---

## 6. Depth & Elevation

| Nivel | Sombra | Uso |
|-------|--------|-----|
| 0 | `none` | Canvas, cards flush |
| 1 | `0 1px 3px rgba(0,0,0,0.3)` | Hover rows, tooltips |
| 2 | `0 4px 12px rgba(0,0,0,0.35)` | Dropdowns, popovers, sidebar colapsada |
| 3 | `0 8px 32px rgba(0,0,0,0.4)` | Modales, drawers, bottom sheets |
| 4 | `0 16px 48px rgba(0,0,0,0.5)` | Full-screen overlay (onboarding, crisis) |

> **Regla ADN:** Sin sombras decorativas. La elevación indica interactividad y jerarquía temporal.

---

## 7. Do's and Don'ts

### Do
- Usar `Azul Eléctrico` **solo** para CTA primario, focus, estado activo — máx. 1 CTA lleno por viewport
- Tipografía mono (`JetBrains Mono`) para **todo** dato técnico: IDs, hashes, métricas, código, paths, timestamps
- `espacio.md` (12px) como ritmo base interno; `espacio.3xl` (32px) entre secciones
- Badges de estado con `Micro` uppercase + radio full + fondo semántico 15% opacity
- Sidebar colapsable a 56px (iconos) con tooltip 300ms delay
- Focus visible **siempre**: ring 2px `Azul Eléctrico Sutil` + borde `Azul Eléctrico`

### Don't
- No usar `Azul Eléctrico` en fondos grandes, gradientes, ni textos de cuerpo
- No usar peso > 600 en display (el ADN fija 600 máx.)
- No usar radio > 12px (botones 8px, cards 12px, badges full) — nunca pill > 9999px salvo badges
- No añadir sombras a cards estáticas (nivel 0 por defecto)
- No mezclar `IBM Plex Sans` y `JetBrains Mono` en misma línea salvo label+valor técnico
- No usar colores semánticos (verde/ámbar/rojo/violeta) fuera de badges/estados/alertas
- No hardcodear hex: siempre tokens ADN (`paleta.acento.primario`, `semantico.exito`, etc.)

---

## 8. Responsive Behavior

### Breakpoints
| Nombre | Ancho | Cambios clave |
|--------|-------|---------------|
| Desktop | ≥ 1024px | Sidebar 256px fija, header 56px, grid 12 col |
| Tablet | 768–1023px | Sidebar colapsable → drawer (hamburger), header 56px, grid 8 col |
| Mobile | < 768px | Sidebar → bottom sheet, header 56px (logo + acciones), grid 4 col, display hero 24px |

### Touch Targets
- Botones/links: mín. 44×44px (mobile) / 36×36px (tablet)
- Inputs: altura mín. 44px (mobile) / 40px (desktop)
- Rows tabla: altura mín. 48px (mobile) / 40px (desktop)

### Colapso estrategia
- Display: 32 → 24 → 20px
- Sidebar: 256 → 56 (iconos) → bottom sheet
- Tablas: horizontal scroll en mobile, columnas prioritarias (estado, nombre, acción) fijas
- Cards: padding 20 → 16px, grid 3 → 2 → 1 col

---

## 9. Agent Prompt Guide

### Quick Token Reference
- **Acento**: `paleta.acento.primario` (`#00d4ff`)
- **Canvas**: `superficie.canvas.profundo` (`#0d0d12`)
- **Card**: `superficie.canvas.elevado` (`#14141e`)
- **Texto**: `tipo.texto.principal` (`#f0f0f5`)
- **Mono**: `tipo.mono` (`JetBrains Mono` 13px)
- **Radio btn**: 8px | **Radio card**: 12px | **Radio badge**: 9999px
- **Espacio base**: 12px | **Sección**: 32px
- **Sombra modal**: `0 8px 32px rgba(0,0,0,0.4)`

### Example Prompts

```text
"Crea header Mando: 56px alto, fondo `superficie.canvas.elevado`, borde inferior `borde.hairline`. Izq: logo + 'Mando' (Display Hero). Der: avatar (32px) + badge estado agente (Micro, Violeta Sistema). Focus visible en todo."
```

```text
"Crea sidebar Mando: 256px / 56px colapsable. Grupos: 'Sistema' (fijo), 'Agentes' (dinámico), 'Colas' (temporal). Items: icono 18px + label 13px/500, padding 8px 12px, radio 6px. Active: borde izq 2px `paleta.acento.primario` + fondo `paleta.acento.sutil`. Badge contador en `firmas.badge.contador`. Breakpoint 768px → hamburger + drawer."
```

```text
"Crea tabla de agentes: columnas Estado (badge semántico), Nombre (mono 13px), Rol, Último latido (mono 11px), Acciones (ghost btn). Header `superficie.canvas.profundo`. Row hover `superficie.canvas.interactivo`. Scroll horizontal < 1024px. Focus ring en filas navegables por teclado."
```

```text
"Crea modal confirmación acción destructiva: 480px máx., fondo `superficie.canvas.elevado`, sombra nivel 3, radio 12px. Título Section Heading. Body Body. Dos btns: Secundario (Cancelar) + Destructivo (Confirmar). Focus trap, Esc cierra, click overlay cierra."
```

---

**Generado desde:** ADN Mando `ADN-MND-20261120` (2026-11-20) | **Skill:** awesome-design-md Modo B | **Formato:** Numerado (9 secciones) | **Verificación:** `check.py` del contexto mando comparará contra este registro.