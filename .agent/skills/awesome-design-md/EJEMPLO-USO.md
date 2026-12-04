# Ejemplo de uso: awesome-design-md en una ola del enjambre

---

## Escenario

**Ola:** DSN1025 — Diseño del panel de gobernanza  
**Tarea:** DSN1025B — Referencias para "tabla densa de propuestas con acciones contextuales"  
**Agente:** `diseñador-referencias` (rol: `design-reference`)

---

## Paso 1: El agente consulta el índice

```bash
cat vendor/habilidades/awesome-design-md/INDICE.md | grep -A2 -B2 -i "data\|table\|dense\|dashboard"
```

Elige por **categoría y descripción**:
- `linear.app` — "Ultra-minimal, precise, purple accent" (Productivity & SaaS)
- `kraken` — "Purple-accented dark UI, data-dense dashboards" (Fintech & Crypto)
- `sentry` — "Dark dashboard, data-dense, pink-purple accent" (Backend, Database & DevOps)

---

## Paso 2: Descarga los 3 DESIGN.md

```bash
curl -s https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/linear.app/DESIGN.md > /tmp/linear.md
curl -s https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/kraken/DESIGN.md > /tmp/kraken.md
curl -s https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/sentry/DESIGN.md > /tmp/sentry.md
```

---

## Paso 3: Escribe las lecturas (una por marca)

### Linear

> **Qué resuelve**: lista de issues densa, scrolleable, sin ruido visual.
> **Cómo**: rejilla 8px, tipografía mono 13px (JetBrains Mono), hover de fila eleva 1px + sombra `0 1px 3px rgba(0,0,0,0.1)`, acciones en menú contextual (clic derecho / tecla), estado vacío con ilustración SVG + CTA único "Create issue".
> **Por qué funciona**: la densidad no satura porque la jerarquía está en el espaciado y la tipografía mono, no en color.
> **En StarSeed (ADN Trinity)**: `espacio.rejilla = 8px`, `tipo.mono = "JetBrains Mono"`, `superficie.elevacion.hover = 1`, `firmas.tabla.acciones = "contextual"`, `firmas.empty.ilustracion = true`.
> **No tomar**: el púrpura `#5E6AD2` de marca, la fuente Inter propietaria, el tono "engineer-first" en microcopys.

### Kraken

> **Qué resuelve**: dashboard de trading con múltiples tablas, gráficos y paneles simultáneos.
> **Cómo**: sistema de contenedores con bordes `1px solid rgba(255,255,255,0.08)`, encabezados de tabla fijos (sticky), filas alternadas con `rgba(255,255,255,0.02)`, tooltip en celdas truncadas, ordenamiento por clic en cabecera, densidad configurable (compact/normal/comfortable).
> **Por qué funciona**: los contenedores delimitan zonas sin cajas pesadas; el sticky header mantiene contexto en scroll largo.
> **En StarSeed (ADN Trinity)**: `superficie.borde = "1px solid rgba(255,255,255,0.08)"`, `firmas.tabla.headerSticky = true`, `firmas.tabla.rowAlternada = "rgba(255,255,255,0.02)"`, `firmas.tabla.tooltipTruncado = true`, `espacio.densidad = ["compact","normal","comfortable"]`.
> **No tomar**: el púrpura `#6C47E8` de marca, la tipografía "Kraken Sans" propietaria, terminología de trading (bid/ask/spread).

### Sentry

> **Qué resuelve**: tabla de eventos/errors con alta densidad y múltiples columnas accionables.
> **Cómo**: columnas redimensionables (drag), pin/fija columnas a la izquierda, fila expandible (detalle inline), badges de estado con semántica de color (rojo=error, ámbar=warning, verde=resuelto), barra de filtros flotante arriba, paginación virtual (no carga todo).
> **Por qué funciona**: el usuario controla la densidad (resize, pin, expand) y los badges comunican estado sin leer texto.
> **En StarSeed (ADN Trinity)**: `firmas.tabla.columnasRedimensionables = true`, `firmas.tabla.pinIzquierda = true`, `firmas.tabla.filaExpandible = true`, `firmas.badge.estado = {error:"crimson", warning:"amber", resuelto:"emerald"}`, `firmas.tabla.filtrosFlotantes = true`, `firmas.tabla.paginacionVirtual = true`.
> **No tomar**: el rosa/púrpura `#E03E7E` de marca, la fuente "Sentry Sans" propietaria, el tono "debug-first".

---

## Paso 4: Síntesis para el agente que diseña

> **Para el panel de propuestas de gobernanza**: usa rejilla 8px, mono 13px, hover elevación 1, acciones en menú contextual, contenedores con borde sutil `rgba(255,255,255,0.08)`, header sticky, filas alternadas, tooltip en truncado, densidad configurable, columnas redimensionables, pin a la izquierda, fila expandible para detalle de propuesta, badges de estado con semántica Trinity (crimson/amber/emerald), filtros flotantes, paginación virtual. **Colores, tipografía base y voz vienen del ADN Trinity** (`paleta[]`, `tipo.base`, `alma.adjetivos`).

---

## Paso 5: El agente diseñador recibe la síntesis y produce UiSpec

```json
{
  "componente": "ProposalsTable",
  "tokens": {
    "rejilla": 8,
    "tipoMono": "JetBrains Mono",
    "tipoBase": "Inter",
    "elevacionHover": 1,
    "bordeContenedor": "rgba(255,255,255,0.08)",
    "rowAlternada": "rgba(255,255,255,0.02)",
    "badgeEstado": { "pendiente": "amber", "votando": "azure", "aprobada": "emerald", "rechazada": "crimson" }
  },
  "comportamiento": {
    "headerSticky": true,
    "columnasRedimensionables": true,
    "pinIzquierda": ["titulo", "estado"],
    "filaExpandible": true,
    "accionesContextuales": true,
    "filtrosFlotantes": true,
    "paginacionVirtual": true,
    "densidad": ["compact", "normal", "comfortable"]
  }
}
```

---

## Variante: Modo B — Escribir DESIGN.md de un contexto

**Tarea:** DSN1025C — `DESIGN.md` de la entidad "Partido Verde"  
**ADN:** `memory/diseno/adn/partido-verde/dna.json` (ya existe)  
**Formato:** numerado

### Resultado esperado (esqueleto)

```markdown
# DESIGN.md — Partido Verde (Entidad StarSeed)

> Generado desde ADN `memory/diseno/adn/partido-verde/dna.json` (registro 2026-10-15, v3.2)

## 1. Visual Theme & Atmosphere
**Alma**: "Ecología radical, participación directa, transparencia viva".  
**Adjetivos**: orgánico, transparente, asambleario, vivo.  
**Linaje**: Trinity Horizon (creación) + Anchor (estabilidad).

## 2. Color Palette & Roles
| Rol | Hex | Nombre descriptivo | Cobertura | Prohibido |
|---|---|---|---|---|
| primary | #1B5E20 | verde bosque profundo | CTAs principales, enlaces, bordes de foco | fondos grandes |
| secondary | #A5D6A7 | verde musgo claro | hover, chips, badges secundarios | texto sobre blanco |
| surface | #FAFAFA | blanco hueso cálido | fondos de tarjetas, modales | — |
| onSurface | #1C1C1C | negro suave | texto principal | — |
| accent | #FFB300 | ámbar sol | alertas, destacados, progreso | CTAs principales |
| error | #C62828 | carmín tierra | errores, destructivos | — |
| success | #2E7D32 | verde hoja | éxito, confirmaciones | — |

> Nota: `primary` y `secondary` son **inferidos** del ADN (no medidos en contraste AAA completo).

## 3. Typography Rules
- **Display**: `Inter` / `system-ui`, peso 700, tamaño clamp(2.5rem, 5vw, 4rem), interlineado 1.1
- **Heading**: `Inter` / `system-ui`, peso 600, pasos 1.5rem → 2.25rem → 3rem, interlineado 1.25
- **Body**: `Inter` / `system-ui`, peso 400, 1rem, interlineado 1.6, medida 65ch
- **Mono**: `JetBrains Mono` / `ui-monospace`, peso 400, 0.875rem, interlineado 1.5

## 4. Component Stylings
- **Botón primario**: `primary` fill, `onPrimary` texto, radio 12px, padding 12px 24px, elevación 1, hover elevación 2
- **Botón secundario**: `surface` fill, `primary` borde 1px, `primary` texto, radio 12px
- **Tarjeta**: `surface` fill, `bordeContenedor` 1px, radio 16px, padding 24px, elevación 1
- **Input**: `surface` fill, `bordeContenedor` 1px, `primary` foco (anillo 2px), radio 8px
- **Badge**: `secondary` fill, `primary` texto, radio 9999px, padding 4px 12px
- **Tabla**: header sticky, fila hover `elevacionHover`, `rowAlternada`, columnas redimensionables

## 5. Layout Principles
- **Rejilla base**: 8px (espacio.rejilla)
- **Márgenes página**: 24px móvil, 32px tablet, 48px desktop
- **Ritmo vertical**: 16px entre elementos, 32px entre secciones
- **Zonas seguras**: notch móvil (env-safe-area-inset-*), keyboard evasión

## 6. Depth & Elevation
| Nivel | Sombra | Uso |
|---|---|---|
| 0 | none | fondo página |
| 1 | `0 1px 3px rgba(0,0,0,0.08)` | tarjetas, dropdowns |
| 2 | `0 4px 12px rgba(0,0,0,0.12)` | modales, tooltips, hover tarjeta |
| 3 | `0 8px 24px rgba(0,0,0,0.16)` | drawers, sheets |

## 7. Do's and Don'ts
**Do's**
- Usar `primary` solo en CTAs de máxima prioridad (una por vista)
- `secondary` para chips, badges, hover states
- Mono en cualquier dato numérico, direcciones, hashes, código
- Espacio inteligente: 24px móvil → 48px desktop automático
- Badges de estado con semántica de color (ámbar=pendiente, azul=votando, verde=aprobada, carmín=rechazada)

**Don'ts**
- No usar `accent` (ámbar) en texto de párrafo
- No poner `primary` en fondos grandes (usa `surface` + borde `primary`)
- No mezclar `Inter` display con `JetBrains Mono` en el mismo elemento
- No usar sombras > nivel 2 sin aprobación del director de diseño
- No hardcodear breakpoints: usar `espacio.inteligente(aparatо)`

## 8. Responsive Behavior
- **Móvil (<640px)**: columna única, tarjetas apiladas, tabla → lista con accordion, dock inferior fijo
- **Tablet (640–1024px)**: 2 columnas, tabla con scroll horizontal, sidebar colapsable
- **Desktop (>1024px)**: 3+ columnas, tabla completa, sidebar fija, hover states activos
- **Regla**: `espacio.inteligente(aparatо)` calcula márgenes, rejilla y densidad automáticamente

## 9. Agent Prompt Guide
**Ejemplos de petición para un agente que implemente esta entidad:**

> "Crea la página de propuestas del Partido Verde: tabla densa con header sticky, fila expandible para detalle, badges de estado con semántica Trinity, filtros flotantes, paginación virtual. Usa tokens del DESIGN.md sección 4 y 5."

> "Diseña el modal de nueva propuesta: formulario en pasos, validación inline, botón primario solo en último paso, mono en campo 'hash de IPFS'. Tokens: sección 2, 3, 4."

> "Componente Card de evento: imagen 16:9, título heading, cuerpo body, badge estado, botón secundario 'Ver más'. Radio 16px, elevación 1. Tokens: sección 4, 6."
```

---

## Cómo invocar desde el orquestador

```json
{
  "id": "DSN1025B",
  "ola": "DSN1025",
  "titulo": "Referencias para panel de gobernanza",
  "archivos": [".agent/skills/awesome-design-md/README.md"],
  "depende": [],
  "prompt": "Usa skill awesome-design-md modo A. Objetivo: 'tabla densa de propuestas con acciones contextuales'. Referencias sugeridas: linear.app, kraken, sentry. Entrega: lectura breve por marca (≤120 palabras) + síntesis para traducir al ADN Trinity. No copies identidades de marca."
}
```

```json
{
  "id": "DSN1025C",
  "ola": "DSN1025",
  "titulo": "DESIGN.md de entidad Partido Verde",
  "archivos": [".agent/skills/awesome-design-md/README.md", "memory/diseno/adn/partido-verde/dna.json"],
  "depende": ["DSN1025B"],
  "prompt": "Usa skill awesome-design-md modo B. Contexto: 'Partido Verde'. ADN: memory/diseno/adn/partido-verde/dna.json. Formato: numerado. Entrega: DESIGN.md completo listo para Stitch, con colores en nombre descriptivo, lo no medido marcado como inferido, registro/fecha del ADN declarado."
}
```

---

## Verificación de puertas

| Puerta | Comando |
|---|---|
| tsc | `bash scripts/enjambre/tsc-turno.sh` |
| vitest | `npx vitest run src/lib/__tests__/design-md-references.test.ts` |
| build | (solo al integrar en main, nunca con enjambre vivo) |

---

## Notas para el enjambre

- **Nunca** descargues más de 3 `DESIGN.md` por tarea.
- **Nunca** uses `getdesign.md` ni envíes nada a VoltAgent.
- **Siempre** traduce a tokens del ADN — el `DESIGN.md` resultante es *para Stitch*, la verdad de StarSeed es el ADN.
- **Si dudas** entre formato numerado y alfa: usa **numerado** (es el mayoritario y el que tiene el OS en raíz).
- **El archivo `ORIGEN.md`** en la carpeta de la skill documenta la procedencia y licencia (MIT) — consúltalo si hay pregunta legal.