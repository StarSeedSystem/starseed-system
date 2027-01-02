# Design System Master File

## Vigente (ADN Trinity, `starseed-os`)

Este bloque es normativo. La fuente es `memory/diseno/adn/starseed-os/dna.json`; ficha de contexto en `memory/diseno/identidades.md` y reglas de adaptación en `DESIGN_RULES.md`. Si algo choca con el apéndice histórico del final, gana este bloque.

Antes de construir una página, mira `design-system/starseed-system/pages/[pagina].md`: sus reglas amplían o concretan estas.

**Alma:** cristal líquido y Trinity cardinal. Translúcido, cardinal, soberano. Lectura a 1-3 m.

## Color por rol

Un papel por color. La fuente de verdad es el **token**; el hex solo sirve para reconocerlo.

| Rol | Token | Referencia | Cobertura | Función |
|-----|-------|------------|-----------|---------|
| Zenith | `--trinity-azure` | `#007FFF` | 25 % | Guía de IA, sabiduría |
| Horizonte | `--trinity-emerald` | `#10B981` | 25 % | Creación, génesis |
| Lógica | `--trinity-amber` | `#FFBF00` | 20 % | Control, ejecución |
| Anchor | `--trinity-crimson` | `#DC143C` | 10 % | Raíz, acceso al sistema |
| Neutro | `--foreground` / `--background` | nieve `#F8F9FA` | 20 % | Texto y superficie según el tema |

- La noche `#0A0F1D` es el fondo de referencia de Trinity; en código manda `--background` del tema activo.
- El acento ocupa entre el 20 y el 30 % de la pantalla; el gradiente radial de acento, un 15 %.
- Nunca escribas un hex en un componente. Si falta un color, define primero el token.

**Texto sobre cada color** (contraste medido, mínimo 4.5:1):

| Fondo | Texto | Contraste |
|-------|-------|-----------|
| Zenith | oscuro (noche) | 4.99:1 (blanco da 3.83: no) |
| Horizonte | oscuro | 7.53:1 (blanco da 2.54: no) |
| Lógica | oscuro | 11.56:1 (blanco da 1.65: no) |
| Anchor | blanco | 4.99:1 (oscuro da 3.83: no) |

## Tipografía

| Rol | Familia | Respaldo |
|-----|---------|----------|
| Cuerpo (`--font-body`) | Inter | system-ui, sans-serif |
| Titular | Rajdhani | Inter |
| Código | JetBrains Mono | monospace |
| Display editorial | Satoshi (ITF Free Font) | Rajdhani, Inter |
| Orgánico | Quicksand (OFL) | Inter |

Como máximo tres tamaños por pieza y cuerpo de hasta 65 caracteres por línea. En piezas de presentación (pósters, láminas), proporción titular/cuerpo de 6 o más y texto desde 28 px.

## Espacio, forma y sombra

- Espaciado en escala Fibonacci sobre base 4: 4, 8, 12, 20, 32, 52 px. Composición asimétrica en 1:1.618.
- Radios: `--radius` (20 px) en paneles y tarjetas; `--radius-full` (píldora) en acciones. Nunca 16 px o menos en una acción.
- Sombra de **interfaz** (listas, formularios, paneles, chats, tablas): una sola (`shadow-md` o `shadow-lg`).
- Brillo multicapa **solo en piezas protagonistas**.
- Material: cristal líquido con `--glass-blur` y `--glass-opacity`.

## Composición y movimiento

- Los paneles cardinales entran desde el perímetro; el centro queda libre de controles persistentes.
- **Jugada rara:** una línea de horizonte en 1:2 cruza Trinity sin tocar el centro. Es composición, no adorno de componente, y aparece una sola vez.
- Transiciones de 150-300 ms; anima `transform`, `opacity` y color, con `--ease-organic` o `--ease-glide`.

## Componentes

- **Botones:** píldora; detalle en `pages/buttons.md`.
- **Tarjetas y paneles:** `--radius` o mayor, cristal y sombra simple; el hover no desplaza el resto.
- **Campos:** etiqueta visible, foco con anillo `--ring`, texto de 16 px o más, error explicado con palabras.
- **Modales:** `--radius-lg`, velo con desenfoque, salida siempre visible y cierre con Escape.

Cada control explica su función por sí mismo: el botón principal dice la acción («Publicar propuesta»), no «Aceptar».

## Hacer / No hacer

| Hacer | No hacer |
|-------|----------|
| Nombrar colores por rol y token | Hex sueltos en componentes |
| Una función clara por color | Ruido decorativo |
| Controles en el perímetro | Controles en el centro |
| Animar `transform`, `opacity`, color | Animar dimensiones (`width`, `height`, márgenes) |
| Contraste de texto 4.5:1 o más | Texto claro sobre zenith, horizonte o lógica |
| Respetar `prefers-reduced-motion` | Movimiento que no se pueda apagar |
| Iconos SVG (Lucide, Heroicons) | Emojis como iconos |

## Antes de entregar

- [ ] Colores solo por token y con su rol
- [ ] Contraste 4.5:1 en tema claro y oscuro
- [ ] Dianas de 44 x 44 px o más y `cursor-pointer` en todo lo clicable
- [ ] Foco visible con teclado
- [ ] `prefers-reduced-motion` respetado
- [ ] Sin scroll horizontal a 375, 768, 1024 y 1440 px; nada oculto bajo barras fijas

---

# Apéndice histórico (no usar)

Sistema generado el 2026-02-16 (negro y oro, Satoshi + General Sans, botones de 8 px). Se conserva solo como registro: **no es normativo** y no debe copiarse a código ni a piezas nuevas.

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** StarSeed System
**Generated:** 2026-02-16 00:02:16
**Category:** Luxury/Premium Brand

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#1C1917` | `--color-primary` |
| Secondary | `#44403C` | `--color-secondary` |
| CTA/Accent | `#CA8A04` | `--color-cta` |
| Background | `#FAFAF9` | `--color-background` |
| Text | `#0C0A09` | `--color-text` |

**Color Notes:** Premium black + gold accent

### Typography

- **Heading Font:** Satoshi
- **Body Font:** General Sans
- **Mood:** premium, modern, clean, sophisticated, versatile, balanced
- **Google Fonts:** [Satoshi + General Sans](https://fonts.google.com/share?selection.family=DM+Sans:wght@400;500;700)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&display=swap');
```

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #CA8A04;
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #1C1917;
  border: 2px solid #1C1917;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #FAFAF9;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #1C1917;
  outline: none;
  box-shadow: 0 0 0 3px #1C191720;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Liquid Glass

**Keywords:** Flowing glass, morphing, smooth transitions, fluid effects, translucent, animated blur, iridescent, chromatic aberration

**Best For:** Premium SaaS, high-end e-commerce, creative platforms, branding experiences, luxury portfolios

**Key Effects:** Morphing elements (SVG/CSS), fluid animations (400-600ms curves), dynamic blur (backdrop-filter), color transitions

### Page Pattern

**Pattern Name:** Horizontal Scroll Journey

- **Conversion Strategy:** Immersive product discovery. High engagement. Keep navigation visible.
28,Bento Grid Showcase,bento,  grid,  features,  modular,  apple-style,  showcase", 1. Hero, 2. Bento Grid (Key Features), 3. Detail Cards, 4. Tech Specs, 5. CTA, Floating Action Button or Bottom of Grid, Card backgrounds: #F5F5F7 or Glass. Icons: Vibrant brand colors. Text: Dark., Hover card scale (1.02), video inside cards, tilt effect, staggered reveal, Scannable value props. High information density without clutter. Mobile stack.
29,Interactive 3D Configurator,3d,  configurator,  customizer,  interactive,  product", 1. Hero (Configurator), 2. Feature Highlight (synced), 3. Price/Specs, 4. Purchase, Inside Configurator UI + Sticky Bottom Bar, Neutral studio background. Product: Realistic materials. UI: Minimal overlay., Real-time rendering, material swap animation, camera rotate/zoom, light reflection, Increases ownership feeling. 360 view reduces return rates. Direct add-to-cart.
30,AI-Driven Dynamic Landing,ai,  dynamic,  personalized,  adaptive,  generative", 1. Prompt/Input Hero, 2. Generated Result Preview, 3. How it Works, 4. Value Prop, Input Field (Hero) + 'Try it' Buttons, Adaptive to user input. Dark mode for compute feel. Neon accents., Typing text effects, shimmering generation loaders, morphing layouts, Immediate value demonstration. 'Show, don't tell'. Low friction start.
- **CTA Placement:** Floating Sticky CTA or End of Horizontal Track
- **Section Order:** 1. Intro (Vertical), 2. The Journey (Horizontal Track), 3. Detail Reveal, 4. Vertical Footer

---

## Anti-Patterns (Do NOT Use)

- ❌ Cheap visuals
- ❌ Fast animations

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
