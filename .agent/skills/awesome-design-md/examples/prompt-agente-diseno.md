# Prompt listo para agente diseñador — Usando awesome-design-md

## Contexto
Estás diseñando la pantalla **"Colas de tareas"** del panel **Mando** (StarSeed OS).
El ADN del contexto está en `memory/diseno/adn/mando/dna.json` (registro `ADN-MND-20261120`).

---

## Paso 1: Leer patrones de referencia (Modo A)

> **Ejecuta esto primero** para obtener patrones reales de "panel de colas / tabla densa con estados".

```text
Usa la skill awesome-design-md (Modo A) para encontrar 2–3 referencias de
"tabla densa de tareas con estados y acciones" en las categorías:
- "Backend, Database & DevOps" (p. ej. sentry, posthog, clickhouse)
- "Productivity & SaaS" (p. ej. linear.app, cal, notion)

Entrega lecturas breves (máx. 120 palabras cada una) con esta estructura:
- Qué resuelve
- Cómo (2–3 decisiones concretas: rejilla, jerarquía, estados, radios, elevación)
- Por qué funciona
- En StarSeed (qué token ADN mando usar)
- No tomar (color, fuente, tono de la marca)

Termina con una frase de síntesis para mí.
```

**Resultado esperado (ejemplo):**
- **Sentry** — tabla de issues con badge estado, acciones colapsadas, mono para IDs...
- **Linear** — vista de issues agrupada por ciclo, columnas redimensionables, keyboard-first...
- **PostHog** — tabla de eventos con filtros arriba, virtualización, copy-to-clipboard en celdas...

**Síntesis:** "Usa tabla virtualizada con badge semántico estado, mono para IDs/timestamps, acciones ghost en columna fija derecha, filtros sticky arriba, focus ring visible, row hover sutil."

---

## Paso 2: Escribir DESIGN.md del componente (Modo B)

> **Después de la lectura**, usa el resultado para escribir el DESIGN.md específico de esta pantalla.

```text
Usa la skill awesome-design-md (Modo B) para escribir el DESIGN.md de la
pantalla "Colas de tareas" del contexto mando, en formato numerado (9 secciones).

Fuentes:
- ADN mando: memory/diseno/adn/mando/dna.json (registro ADN-MND-20261120)
- Lecturas de referencia del Paso 1 (Sentry, Linear, PostHog)
- Patrones propios del ADN: tabla densa, mono técnico, badge semántico, azul eléctrico único

Reglas:
- Colores con nombre descriptivo (nunca accent-500)
- Lo no medido en ADN → marcar como inferido
- Declarar registro y fecha del ADN al final
- Máx. 120 líneas por sección, archivo total ≤ 500 líneas
```

---

## Paso 3: Generar UiSpec para implementación

> **Con el DESIGN.md aprobado**, genera la especificación de implementación.

```text
A partir del DESIGN.md de "Colas de tareas" (formato numerado), genera una
UiSpec JSON para el agente implementador (React 19 + TypeScript estricto +
Tailwind/shadcn + Supabase).

Incluye:
- Estructura de componentes (Tabla, Toolbar, Filtros, Row, Badge, Actions)
- Tokens Tailwind mapeados desde ADN (css variables en globals.css)
- Props TypeScript de cada componente
- Estados: loading, empty, error, virtualized
- Accesibilidad: keyboard nav, ARIA, focus management
- Responsive: breakpoint 768px/1024px, scroll horizontal mobile
- Tests: vitest puro (sin vi.mock de Node, sin importar route.ts)
```

---

## Checklist de verificación (antes de entregar)

- [ ] Lecturas Modo A: máx. 3 marcas, ≤ 120 palabras cada una, traducción a tokens ADN mando
- [ ] DESIGN.md Modo B: 9 secciones, formato numerado, nombres descriptivos, registro ADN declarado
- [ ] No hay hex hardcoded en DESIGN.md (solo en tabla de referencia rápida §9)
- [ ] No hay tipografía ni colores de marcas ajenas en lo entregado al implementador
- [ ] UiSpec usa tokens CSS variables (ej. `var(--color-accent-primary)`), no valores literales
- [ ] Componentes ≤ 120 líneas, puros, sin lógica de negocio
- [ ] Tests vitest cubren comportamiento público (render, interacción, estados)

---

## Referencias rápidas (copiar-pegar)

### Tokens ADN mando (CSS variables — globals.css)
```css
:root {
  --color-accent-primary: #00d4ff;
  --color-accent-primary-deep: #009ac7;
  --color-accent-primary-subtle: rgba(0,212,255,0.12);
  --color-canvas-deep: #0d0d12;
  --color-canvas-elevated: #14141e;
  --color-canvas-interactive: #1a1a28;
  --color-text-primary: #f0f0f5;
  --color-text-secondary: #b8b8cc;
  --color-text-muted: #787890;
  --color-text-faint: #484858;
  --color-semantic-success: #10c47a;
  --color-semantic-warning: #f5b800;
  --color-semantic-error: #ff4444;
  --color-semantic-queue: #a855f7;
  --color-border-hairline: rgba(255,255,255,0.06);
  --color-border-strong: rgba(255,255,255,0.12);
  --font-mono: 'JetBrains Mono', ui-monospace, Menlo, Monaco, Consolas, monospace;
  --font-ui: 'IBM Plex Sans', system-ui, -apple-system, Helvetica, Arial, sans-serif;
  --radius-btn: 8px;
  --radius-card: 12px;
  --radius-badge: 9999px;
  --space-base: 12px;      /* espacio.md */
  --space-section: 32px;   /* espacio.3xl */
  --shadow-modal: 0 8px 32px rgba(0,0,0,0.4);
  --sidebar-width: 256px;
  --sidebar-collapsed: 56px;
  --header-height: 56px;
}
```

### Mapeo Tailwind (tailwind.config.ts)
```ts
theme: {
  extend: {
    colors: {
      accent: {
        primary: 'var(--color-accent-primary)',
        deep: 'var(--color-accent-primary-deep)',
        subtle: 'var(--color-accent-primary-subtle)',
      },
      canvas: {
        deep: 'var(--color-canvas-deep)',
        elevated: 'var(--color-canvas-elevated)',
        interactive: 'var(--color-canvas-interactive)',
      },
      text: {
        primary: 'var(--color-text-primary)',
        secondary: 'var(--color-text-secondary)',
        muted: 'var(--color-text-muted)',
        faint: 'var(--color-text-faint)',
      },
      semantic: {
        success: 'var(--color-semantic-success)',
        warning: 'var(--color-semantic-warning)',
        error: 'var(--color-semantic-error)',
        queue: 'var(--color-semantic-queue)',
      },
      border: {
        hairline: 'var(--color-border-hairline)',
        strong: 'var(--color-border-strong)',
      },
    },
    fontFamily: {
      mono: ['var(--font-mono)'],
      ui: ['var(--font-ui)'],
    },
    borderRadius: {
      btn: 'var(--radius-btn)',
      card: 'var(--radius-card)',
      badge: 'var(--radius-badge)',
    },
    spacing: {
      base: 'var(--space-base)',
      section: 'var(--space-section)',
    },
    boxShadow: {
      modal: 'var(--shadow-modal)',
    },
  },
}
```

### Estructura de componentes sugerida
```
src/components/mando/queues/
├── QueuesTable.tsx           — Tabla virtualizada (tanstack/virtual)
├── QueuesToolbar.tsx         — Filtros, búsqueda, acciones globales
├── QueueRow.tsx              — Fila individual con badge + acciones
├── QueueBadge.tsx            — Badge semántico (estado, prioridad)
├── QueueActions.tsx          — Ghost btns: ver, reasignar, soltar, logs
├── QueueFilters.tsx          — Selects multi-filtro (estado, agente, cola)
└── index.ts                  — Exports públicos
```

---

## Notas para el agente

1. **No inventes tokens** — Si no está en el ADN mando, márcalo como "inferido" y avísame.
2. **Una pieza por archivo** — Cada componente ≤ 120 líneas, test propio.
3. **Virtualización obligatoria** — La tabla puede tener 10k+ rows; usa `@tanstack/react-virtual`.
4. **Keyboard-first** — Navegación por filas con ↑/↓, Enter abre detalle, Esc cierra, Tab orden lógico.
5. **Focus visible siempre** — Ring 2px `accent.subtle` + borde `accent.primary`.
6. **Sin `any`** — TypeScript estricto en todo.
7. **Textos en español con acentos** — UI y comentarios.
8. **cursor-pointer** en todo lo clicable.

---

**¿Dudas?** Consulta `SKILL.md` §17-32 (reglas), §33-43 (Modo A), §45-78 (Modo B).