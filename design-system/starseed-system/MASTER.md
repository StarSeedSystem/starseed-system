# Design System Master File

## Vigente (ADN Trinity v2026-10-06)

**Proyecto:** StarSeed System  
**Categoría:** Luxury/Premium Brand  
**Referencia ADN:** `memory/diseno/adn/starseed-os/dna.json`

---

### Paleta Trinity por Rol y Cobertura

| Rol | Nombre | Hex | CSS Variable | Cobertura |
|-----|--------|-----|--------------|-----------|
| zenith | azul eléctrico | `#007FFF` | `--color-zenith` | 25% |
| horizonte | verde esmeralda | `#10B981` | `--color-horizonte` | 25% |
| logica | ambar solar | `#FFBF00` | `--color-logica` | 20% |
| anchor | carmesí sistema | `#DC143C` | `--color-anchor` | 10% |
| neutro | nieve | `#F8F9FA` | `--color-neutro` | 20% |
| fondo-os | noche profunda | `#0A0F1D` | `--color-bg` | - |

**Notas de uso:**
- **Zenith (azul eléctrico):** primero, acciones principales, foco. Uso dominante en botones primarios y enlaces.
- **Horizonte (verde esmeralda):** segundo, estados positivos, confirmaciones, highlights.
- **Logica (ambar solar):** tercero, información contextual, warnings, acentos interactivos.
- **Anchor (carmesí sistema):** alertas, errores, elementos críticos.
- **Neutro (nieve):** fondos claros, contraste alto.
- **Fondo-OS:** base oscura del sistema, fondo de pantallas principales.

---

### Tipografía Trinity

| Rol | Familia | Fallback | Uso |
|-----|---------|----------|-----|
| cuerpo | Inter | system-ui, sans-serif | Texto corriente, UI |
| titular | Rajdhani | Inter | Títulos, cifras, técnico |
| cuerpo-editorial | Satoshi | Rajdhani, Inter | Premium, notas, UI especial |
| orgánico | Quicksand | Inter | Contextos naturales |
| codigo | JetBrains Mono | monospace | Código, hashes, IDs |

**Escala tipográfica base:** 16px = 1rem. Usar φ (1.618) para jerarquía o 1.25 para móvil.

---

### Espaciado Fibonacci

| Token conceptual | px | rem | Uso principal |
|-----------------|----|-----|---------------|
| fib-2 | 2 | 0.125 | Separación óptica |
| fib-3 | 3 | 0.1875 | Microajuste interno |
| fib-5 | 5 | 0.3125 | Icono–texto compacto |
| fib-8 | 8 | 0.5 | Gap corto |
| fib-13 | 13 | 0.8125 | Padding compacto |
| fib-21 | 21 | 1.3125 | Padding de tarjeta |
| fib-34 | 34 | 2.125 | Separación entre bloques |
| fib-55 | 55 | 3.4375 | Respiración de sección |

---

### Radios Armónicos

| Token | px | rem | Uso |
|-------|-----|-----|-----|
| `--radius-sm` | 14 | 0.875 | Elementos pequeños |
| `--radius` | 20 | 1.25 | Componentes estándar (píldora) |
| `--radius-lg` | 24 | 1.5 | Tarjetas, contenedores |
| `--radius-xl` | 30 | 1.875 | Hero, secciones destacadas |

**Píldora:** radio ≥ 20px (`--radius`) para acciones tipo píldora, según ADN.

---

### Sombras (Elevación)

| Nivel | Valor | Uso |
|-------|-------|-----|
| shadow-sm | `0 1px 2px rgba(0,0,0,0.05)` | Levitación sutil |
| shadow-md | `0 4px 6px rgba(0,0,0,0.1)` | Cards, inputs, paneles |
| shadow-lg | `0 10px 15px rgba(0,0,0,0.1)` | Modales, drawers, chats |

**Regla ADN:** sombra simple (`shadow-md` o `shadow-lg`) en interfaz de uso. Brillo multicapa solo en protagonista (ver `dna.json:25-26`).

---

### Botones Trinity

```css
/* Botón Primario (Zenith) */
.btn-primary {
  background: var(--color-zenith);
  color: var(--color-neutro);
  padding: 12px 24px;
  border-radius: var(--radius);
  font-weight: 600;
  font-family: var(--font-body);
  transition: all 200ms ease;
  cursor: pointer;
  min-height: 44px;
  border: none;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

.btn-primary:focus {
  outline: 2px solid var(--color-horizonte);
  outline-offset: 2px;
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Botón Secundario (Horizonte) */
.btn-secondary {
  background: transparent;
  color: var(--color-horizonte);
  border: 2px solid var(--color-horizonte);
  padding: 12px 24px;
  border-radius: var(--radius);
  font-weight: 600;
  font-family: var(--font-body);
  transition: all 200ms ease;
  cursor: pointer;
  min-height: 44px;
}

.btn-secondary:hover {
  background: var(--color-horizonte);
  color: var(--color-neutro);
}

.btn-secondary:focus {
  outline: 2px solid var(--color-horizonte);
  outline-offset: 2px;
}

.btn-secondary:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

/* Botón de texto (Logica) */
.btn-text {
  background: transparent;
  color: var(--color-logica);
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  font-weight: 500;
  font-family: var(--font-body);
  transition: opacity 150ms ease;
  cursor: pointer;
  min-height: 44px;
}

.btn-text:hover {
  opacity: 0.8;
}

.btn-text:focus {
  outline: 1px solid var(--color-logica);
  outline-offset: 1px;
}

.btn-text:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
```

---

## Hacer / No Hacer

### ✔️ Hacer

- **Paleta:** usar exclusivamente tokens CSS (`--color-zenith`, `--color-horizonte`, etc.). Hex sueltos como fuente de verdad.
- **Botones:** radio ≥ 20px para píldora, diana ≥ 44px, estados hover/focus visibles, contraste ≥ 4.5:1.
- **Tipografía:** jerarquía clara con escala φ; cuerpo 16px base; Satoshi solo para contenido premium.
- **Sombras:** una sola en interfaz de uso; brillo multicapa solo en protagonista.
- **Accesibilidad:** `prefers-reduced-motion` respetado, foco visible, contraste mínimo 4.5:1.
- **Espaciado:** tokens Fibonacci; no inventar valores intermedios sin justificación.

### ❌ No Hacer

- **Hex sueltos:** prohibido salvo en swatches ilustrativos.
- **Animar dimensiones:** transform y opacity sí, width/height no.
- **Ruido decorativo:** sombras innecesarias, bordes redundantes, efectos que no comunican información.
- **Controles en el centro:** zona sagrada del Trinity. Acceder desde perímetro.
- **Contraste bajo:** siempre verificar 4.5:1; usar velo adaptativo si es necesario.
- **Botones pequeños:** diana activa ≥ 44px (WCAG 2.5.5).

---

## Histórico (No usar)

El contenido anterior define una identidad obsoleta (`color-primary: #1C1917`, `color-cta: #CA8A04`, `color-background: #FAFAF9`, tipografía Satoshi/General Sans, radio 8px). Esa paleta negra y oro fue reemplazada por Trinity (2026-10-06). Los botones con `border-radius: 8px` y sombras "Liquid Glass" están deprecados.

---

## Pre-Delivery Checklist

Antes de integrar código UI:

- [ ] No emojis como iconos (usar Lucide/SVG)
- [ ] `cursor-pointer` en todos los elementos clicables
- [ ] Contraste ≥ 4.5:1 en modo claro
- [ ] Dianas ≥ 44px
- [ ] Estados hover/focus visibles
- [ ] `prefers-reduced-motion` respetado
- [ ] Responsivo: 375px, 768px, 1024px, 1440px
- [ ] Sin overflow horizontal en móvil
- [ ] Sin contenido oculto detrás de navbar fijo