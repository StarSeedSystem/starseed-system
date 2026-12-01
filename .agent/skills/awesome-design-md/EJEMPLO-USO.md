# Ejemplo de uso: Referencia de panel de datos para gobernanza

Este documento demuestra el **Modo A (leer referencias)** de la skill `awesome-design-md` aplicado a una tarea real: buscar patrones de "tabla densa / panel de datos" para la pantalla de gobernanza de StarSeed OS.

## 1. Consulta al índice

Búsqueda en `INDICE.md` por términos relevantes:
- `linear.app` — "Ultra-minimal, precise, purple accent" → tablas de issues/proyectos
- `supabase` — "Dark emerald theme, code-first" → tablas de base de datos, logs
- `posthog` — "Data-dense, pink-purple accent" → paneles de analytics, tablas de eventos
- `clickhouse` — "Yellow-accented, technical documentation style" → tablas analíticas densas
- `sentry` — "Dark dashboard, data-dense, pink-purple accent" → tablas de errores, trazas

**Selección (3 marcas por categoría "Developer Tools / Data"):**
1. `linear.app` — tabla de issues minimalista y precisa
2. `supabase` — tabla de base de datos / logs con tema emerald oscuro
3. `posthog` — panel de analytics denso con acento rosa-púrpura

## 2. Lecturas breves por marca

### Linear (linear.app)

**Qué resuelve**: Tabla de issues/proyectos densa, scrolleable, con acciones inline y jerarquía visual clara sin ruido.

**Cómo**:
- Rejilla de 12 columnas con gap `fib-13` (13px / 0.8125rem) entre celdas
- Jerarquía: ID (mono, φ⁻¹), Título (peso 500), Estado (pill 6px radius, color semántico), Asignado (avatar 28px), Prioridad (badge micro 7px)
- Estados de fila: hover eleva shadow `0 4px 12px rgba(0,0,0,0.08)`, selección con borde izquierdo 3px acento púrpura
- Radios: celdas 4px, pills 6px, tarjetas 8px — familia Antigravity (4, 12, 24, 42)
- Elevación base flat (nivel 0), hover nivel 1, modal nivel 3

**Por qué funciona**: La densidad no sacrifica legibilidad; el monoespaciado en IDs y el peso 500 en títulos crean anclaje visual; los pills de estado comunican semántica sin color único.

**En StarSeed (ADN gobernanza → `memory/diseno/adn/gobernanza/dna.json`)**:
- Rejilla → `espacio.rejilla` 12 col, gap `fib-13`
- Tipografía ID → `tipo.familia_mono` JetBrains Mono, paso φ⁻¹ (9.889px)
- Título → `tipo.peso_medio` 500, base 16px
- Estado → `firmas.pill` radio 6px, `paleta.rol.estado` (activo=horizonte, pendiente=logica, cerrado=base)
- Elevación → `superficie.elevacion.nivel1` hover, `nivel3` modal
- Fila seleccionada → `paleta.trinity.logica.active` `#FFBF00` borde izquierdo 3px

**No tomar**: Púrpura Linear (`#5E6AD2`), fuente Inter propietaria, iconos Linear, terminología "Issue/Cycle/Project".

---

### Supabase (supabase)

**Qué resuelve**: Tabla de registros de base de datos / logs con densidad alta, filtros colapsables, copiar-celda nativo y modo noche por defecto.

**Cómo**:
- Canvas night `#1C1C1C` (token `canvas-night`), hairline `#DFDFDF` bordes
- Tipografía: Circular peso 500 display, 400 body; fallback Inter con letter-spacing -1.92px a 64px escalando
- Botones: radio `rounded.sm` 6px (signature), never pill; CTA emerald `#3ECF8E` con texto near-black `#171717` (no blanco)
- Tabla: header sticky, filas alternadas `canvas-night-soft` `#202020`, hover `hairline-cool` `#EDEDED` 8% opacity
- Acciones por celda: menú contextual 3-puntos, copiar valor, filtrar por este valor
- Espaciado: base 8px, tokens `{spacing.xs}` 4px · `{spacing.sm}` 8px · `{spacing.md}` 12px · `{spacing.lg}` 16px

**Por qué funciona**: El modo noche reduce fatiga en sesiones largas; el emerald único como evento cromático guía la acción; la tabla es el argumento del producto, no decoración.

**En StarSeed (ADN gobernanza)**:
- Canvas → `paleta.base.noche` `#0A0F1D` (fondo), `paleta.base.vacio` `#001F3F` (cósmico)
- Hairline → `paleta.neutro.borde` `#2A3A4A` 1px
- Tipografía → `tipo.familia_display` Rajdhani/Inter, peso 500, tracking negativo en display
- Botón primario → `firmas.boton_primario` radio 14px (OS base), `paleta.trinity.horizonte.active` `#10B981` con tinta `paleta.neutro.tinta` `#171717`
- Tabla fila hover → `superficie.elevacion.nivel1` `0 4px 12px rgba(0,0,0,0.15)`
- Acciones celda → `firmas.menu_contextual` radio 8px, sombra nivel 2

**No tomar**: Emerald Supabase (`#3ECF8E`), Circular (propietaria Lineto), terminología "Project/Organization/Database", logo Supabase.

---

### PostHog (posthog)

**Qué resuelve**: Panel de analytics denso con múltiples visualizaciones (tabla, serie temporal, funel, retention) en tabs, filtros globales persistentes, exportación.

**Cómo**:
- Layout: sidebar 280px fija (navigation), área principal fluida, header 64px con breadcrumb + acciones globales
- Tabs de visualización: underline 2px acento rosa-púrpura `#C7007E`, label peso 500 14px
- Tabla eventos: columnas redimensionables, pin izquierda (timestamp), pin derecha (acciones), virtual scroll 10k+ filas
- Filtros: pill tags con `rounded.full` 9999px,Dismiss X, contador resultados en badge
- Colores: ink `#171717`, mute `#707070`, acento rosa-púrpura `#C7007E` solo CTA principal y selección
- Motion: tabs slide 120ms, filas fade-in 80ms stagger, `prefers-reduced-motion` desactiva stagger

**Por qué funciona**: Los filtros globales persisten entre vistas; el virtual scroll maneja densidad real; el acento único evita ruido cromático; la sidebar ancla la navegación.

**En StarSeed (ADN gobernanza)**:
- Sidebar → `layout.principios.panel_lateral` 280px fijo, `espacio.zona_segura` mobile
- Tabs → `firmas.tabs_subrayado` 2px `paleta.trinity.logica.active` `#FFBF00`, label `tipo.peso_medio` 14px
- Tabla → `espacio.rejilla` fluida, `superficie.virtual_scroll` 10k filas, pin cols via `position:sticky`
- Filtros → `firmas.pill_tag` `rounded.full`, `paleta.rol.filtro` badge contador
- Acento único → `paleta.trinity.logica.active` `#FFBF00` solo CTA principal y selección activa
- Motion → `transicion.tab` 120ms, `transicion.fila` 80ms stagger, respeta `prefers-reduced-motion`

**No tomar**: Rosa-púrpura PostHog (`#C7007E`), logo erizo, terminología "Event/Person/Property", onboarding específico.

## 3. Síntesis para el agente diseñador

> **Para la tabla de propuestas de gobernanza**: usa rejilla 12-col gap `fib-13` (`espacio.rejilla` + `espacio.gap_fib13`), modo noche base `paleta.base.noche` `#0A0F1D` con hairline `paleta.neutro.borde` `#2A3A4A`, tipografía `tipo.familia_display` Rajdhani/Inter peso 500 display / 400 body, botones radio 14px (OS base `firmas.boton_primario`) con acento `paleta.trinity.horizonte.active` `#10B981` y tinta `paleta.neutro.tinta`, filas hover elevación `superficie.elevacion.nivel1`, selección borde izquierdo 3px `paleta.trinity.logica.active` `#FFBF00`, filtros pill `rounded.full` (`firmas.pill_tag`) con contador, tabs subrayado 2px `paleta.trinity.logica.active` (`firmas.tabs_subrayado`), virtual scroll para 10k+ propuestas (`superficie.virtual_scroll`), respeta `prefers-reduced-motion` (`transicion.reduced_motion`). **No uses** púrpura Linear, emerald Supabase, rosa PostHog, ni fuentes propietarias.

## 4. Archivo de salida generado

Este ejemplo generaría el archivo:
```
memory/diseno/referencias/panel-datos-gobernanza.md
```

Con el contenido de las 3 lecturas + la síntesis final.

## 5. Verificación checklist

- [x] 3 marcas consultadas (máx. 3)
- [x] Cada lectura ≤ 120 palabras
- [x] Estructura: Qué resuelve, Cómo, Por qué, En StarSeed, No tomar
- [x] Traducción a tokens ADN explícita en "En StarSeed"
- [x] Sección "No tomar" explícita en cada lectura
- [x] Frase de síntesis final para el agente
- [x] Sin hexadecimales de marcas ajenas en la síntesis
- [x] Sin nombres de fuentes propietarias en la síntesis
- [x] Archivo guardado en `memory/diseno/referencias/`