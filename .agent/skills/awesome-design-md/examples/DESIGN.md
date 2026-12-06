# Design System: Sala de Trabajo de StarSeed

**Registro:** ADN del contexto Sala (salas.ts)  
**Fecha sincronización:** 2026-12-06  

## 1. Visual Theme & Atmosphere

Cristal líquido translúcido con fondo oscuro profundo. La atmósfera es **funcional y enfocada**: espacio para trabajo colaborativo con mínima distracción. Densidad media (5/10) con suficiente espacio en blanco para la respiración.

## 2. Color Palette & Roles

### Primario
- **Cian Neón** (`var(--cián)` — `#22D3EE`): Información activa y acentos
- **Violeta Neón** (`var(--violeta)` — `#A78BFA`): Acciones secundarias y hover
- **Ambar Neón** (`var(--ambar)` — `#FBBF24`): Estado de éxito o alerta positiva

### Fondo
- **Negro Cristal** (`var(--fondo)` — `#020617`): Fondo principal oscuro

## 3. Typography Rules

### Familias
- **Cuerpo:** Inter, fallback system-ui, peso 400, 16px base, interlineado 1.5
- **Titulares:** Rajdhani, peso 600-700, tracking ligero negativo

### Escala
| Uso | Tamaño | Peso |
|---|---|---|
| Título de vista | φ³ (67.8px) | 700 |
| Título sección | φ² (41.9px) | 600 |
| Subtítulo | φ¹ (25.9px) | 500 |
| Cuerpo | 16px | 400 |
| Etiqueta | 12px | 400 |

## 4. Component Stylings

### Tarjetas
- Fondo: cristal blur 10px, opacidad 0.85
- Radio: 20px (consistente con --radius)
- Borde: 1px solid rgba(255,255,255,0.1)

### Botones Primarios
- Fondo: var(--cián) `#22D3EE`
- Texto: var(--fondo) `#020617`
- Radio: 12px (pastilla)
- Hover: brillo sutil con transform scale(1.02)

### Entradas de Formulario
- Fondo: rgba(255,255,255,0.05)
- Borde: 1px solid rgba(255,255,255,0.1)
- Radio: 12px
- Focus: outline 2px solid var(--cián)

## 5. Layout Principles

- **Rejilla:** 12 columnas con gap 16px, márgenes 24px
- **Zonas seguras:** 44px para targets táctiles
- **Jerarquía:** el 61.8% de ancho para contenido principal, 38.2% para accesorios

## 6. Depth & Elevation

- **Nivel 0:** plano, sin sombra
- **Nivel 1:** whisper shadow `rgba(0,0,0,0.03) 0px 4px 24px`
- **Nivel 2:** card elevado con borde translúcido

## 7. Do's and Don'ts

### Do
- Usar cristal blur para diferenciar superficies
- Mantener radio 20px en tarjetas
- Usar cian para información activa

### Don't
- No añadir sombras complejas
- No romper la jerarquía de columnas
- No usar colores fuera de la paleta neón

## 8. Responsive Behavior

|breakpoint|Columnas|Gap|
|---|---|---|
|≥ 1280px|12|16px|
|768-1279px|8|12px|
|< 768px|4|8px|

## 9. Agent Prompt Guide

**Ejemplo de petición:**  
«Crea una vista de lista de participantes con avatar, nombre y estado. Usa la tarjeta de 20px de radio con cristal blur. El estado va con ícono de color ambar.»

**Tokens clave:** `--cián`, `--violeta`, `--ambar`, `--fondo`, `--radius`