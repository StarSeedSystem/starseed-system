# awesome-design-md · Skill para StarSeed OS

## Descripción
Esta skill permite estudiar patrones de diseño de interfaces reales (de marcas como Supabase, Kraken, Starbucks, etc.) y traducirlos al **ADN de StarSeed OS** (`memory/diseno/adn/starseed-os/dna.json`).

### Objetivo
- **Aprender patrones** de navegación, paneles, formularios, héroes y componentes clave de interfaces reales.
- **Escribir un `DESIGN.md`** para StarSeed OS en formato numerado o alfa, basado en el ADN del contexto.
- **Inspirar referencias** para el agente de diseño interno (`architecture/agente-referencias-diseno.md`).

## Arquitectura y Reglas

### 1. Lectura de Referencias
- **Fuentes:** `https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/<carpeta>/DESIGN.md`
- **Límite:** Máximo 3 marcas por consulta.
- **Formato:** Cada lectura sigue este esquema:
  ```
  - **Qué resuelve:** Problema resuelto por la interfaz (ej: "tabla densa sin ruido").
  - **Cómo:** 2-3 decisiones concretas (ej: rejilla, jerarquía, estados, radios, elevación).
  - **Por qué funciona:** Una frase explicativa.
  - **En StarSeed:** Traducción al ADN de StarSeed (usar tokens del ADN).
  - **No tomar:** Identidad de la marca (colores, fuentes, logotipos).
  ```

### 2. Escritura del `DESIGN.md`
- **Formato Numerado:** Usar el esquema oficial de StarSeed (`memory/diseno/adn/starseed-os/dna.json`):
  1. Visual Theme & Atmosphere
  2. Color Palette & Roles
  3. Typography Rules
  4. Component Stylings
  5. Layout Principles
  6. Depth & Elevation
  7. Do's and Don'ts
  8. Responsive Behavior
  9. Agent Prompt Guide

- **Formato Alfa:** Usar el formato de Supabase como referencia (`vendor/habilidades/awesome-design-md/ejemplo-formato/DESIGN-formato-alpha-supabase.md`).

- **Tokens:** Usar los definidos en el ADN de StarSeed (`memory/diseno/adn/starseed-os/dna.json`).

### 3. Ejemplo de Uso

#### Ejemplo 1: Lectura de Supabase
```
- **Qué resuelve:** Composición de producto UI en un fondo blanco.
- **Cómo:** Usar contenedores con `rounded.lg` (12px), rejilla de 16px y `box-shadow` para profundidad.
- **Por qué funciona:** Simplicidad y claridad visual.
- **En StarSeed:** Usar `espacio.rejilla` y `superficie.elevacion` con tokens del ADN.
- **No tomar:** Paleta de colores de Supabase (usar tokens de StarSeed).
```

#### Ejemplo 2: `DESIGN.md` para StarSeed OS
```markdown
## 1. Visual Theme & Atmosphere
StarSeed OS tiene una atmósfera cristal líquida y cardinal, con una línea de horizonte que cruza el centro sin intersectar.

## 2. Color Palette & Roles
- **Zenith:** Azul eléctrico (`#007FFF`), rol principal.
- **Horizonte:** Verde esmeralda (`#10B981`), para paneles.
- **Logica:** Ambar solar (`#FFBF00`), para acciones.
- **Anchor:** Carmesí sistema (`#DC143C`), para elementos clave.
- **Neutro:** Nieve (`#F8F9FA`), fondo principal.

## 3. Typography Rules
- **Cuerpo:** Inter, tamaño 16px, peso 400.
- **Titular:** Rajdhani, tamaño 28px, peso 700.
- **Código:** JetBrains Mono, tamaño 14px.

## 4. Component Stylings
- **Botones:** Radio > 16px, elevación suave.
- **Paneles:** `rounded.lg` (12px), `box-shadow` para profundidad.

## 5. Layout Principles
- Paneles cardinales entran desde el perímetro con proporción 1:1.618.
- Espacio inteligente por aparato, con rejilla y márgenes del 10-20%.

## 6. Depth & Elevation
- Sombras simples para listas y paneles.
- Brillo multicapa para piezas protagonistas.

## 7. Do's and Don'ts
- **Do:** Usar paneles cardinales y acciones tipo píldora.
- **Don't:** Ruido decorativo, controles en el centro.

## 8. Responsive Behavior
- Adaptación por aparato, manteniendo la jerarquía.

## 9. Agent Prompt Guide
Usar tokens del ADN de StarSeed para generar interfaces coherentes.
```

## Integración en StarSeed
- **Director de diseño:** Usar `scripts/puente/diseno_brief.py` para añadir referencias.
- **Agente de referencias de diseño:** Añadir temas a `referencias.json`.
- **Astraura:** Usar capacidad `design-md` para generar referencias y documentos.
- **Prototipos:** Usar el `DESIGN.md` en Stitch para generar interfaces.

## Notas
- **Regla de marca:** Solo se estudian patrones, nunca identidades de marcas.
- **Fuentes:** Solo se usan referencias públicas y accesibles por HTTPS.
- **Licencia:** MIT (VoltAgent).

## Ejemplos de Referencias
- **Supabase:** Composición de producto UI en fondo blanco.
- **Kraken:** Uso de rejillas y radios para paneles.
- **Starbucks:** Jerarquía visual con degradados.

## Archivos Generados
- `vendor/habilidades/awesome-design-md/README.md` (actualizado)
- `vendor/habilidades/awesome-design-md/SKILL.md` (actualizado)
- `vendor/habilidades/awesome-design-md/ejemplo-formato/DESIGN-formato-numerado-kraken.md` (ejemplo)
- `vendor/habilidades/awesome-design-md/ejemplo-formato/DESIGN-formato-alpha-supabase.md` (ejemplo)
- `memory/diseno/adn/starseed-os/DESIGN.md` (nuevo archivo generado)

## Ejemplo de Uso en el Enjambre
```
# Ejemplo de uso de la skill awesome-design-md

## Lectura de Referencias
```
- **Qué resuelve:** Navegación clara en pantallas densas.
- **Cómo:** Usar menús laterales con `rounded-lg` y `shadow-md`.
- **Por qué funciona:** Jerarquía visual y accesibilidad.
- **En StarSeed:** Usar `espacio.margenes` y `superficie.elevacion` con tokens del ADN.
- **No tomar:** Paleta de colores de la marca.
```

## Generación de DESIGN.md
```
# DESIGN.md para StarSeed OS

## 1. Visual Theme & Atmosphere
StarSeed OS usa una atmósfera cristalina con paneles cardinales.

## 2. Color Palette & Roles
- **Zenith:** `#007FFF` (Azul eléctrico)
- **Horizonte:** `#10B981` (Verde esmeralda)
- **Logica:** `#FFBF00` (Ambar solar)
- **Anchor:** `#DC143C` (Carmesí sistema)

## 3. Typography Rules
- **Cuerpo:** Inter, 16px, peso 400.
- **Titular:** Rajdhani, 28px, peso 700.

## 4. Component Stylings
- **Botones:** Radio > 16px, `shadow-md`.
- **Paneles:** `rounded-lg`, `box-shadow`.

## 5. Layout Principles
- Paneles cardinales con proporción 1:1.618.
- Espacio inteligente por aparato.

## 6. Depth & Elevation
- Sombras simples para paneles.
- Brillo multicapa para piezas protagonistas.

## 7. Do's and Don'ts
- **Do:** Usar paneles cardinales y acciones tipo píldora.
- **Don't:** Ruido decorativo, controles en el centro.

## 8. Responsive Behavior
- Adaptación por aparato.

## 9. Agent Prompt Guide
Usar tokens del ADN de StarSeed para generar interfaces coherentes.
```