# Buttons Page Overrides

## Vigente (ADN Trinity v2026-10-06)

**Proyecto:** StarSeed System  
**Referencia ADN:** `memory/diseno/adn/starseed-os/dna.json`

---

## 1. Reglas de Componentes (Botones)

Los botones en StarSeed siguen la firma de **píldora** y están atados a los tokens Trinity.

### Anatomía

- **Radio:** `--radius` (20px) o superior (píldora si radio > 16px según ADN).
- **Altura (Diana):** mínimo 44px (WCAG 2.5.5).
- **Estados:** hover, focus, disabled.
- **Transición:** `200ms` (o `150ms` si `prefers-reduced-motion`).
- **Interaction:** desactivado con estado de carga; no permitir clics duplicados.

### Variantes Trinity

1. **Primario (`.btn-primary`):** Zenith (`#007FFF`) sobre Neutro (`#F8F9FA`).
2. **Secundario (`.btn-secondary`):** Horizonte (`#10B981`) outline o fondo.
3. **Texto (`.btn-text`):** Logica (`#FFBF00`) para acciones sutiles.

---

### Efectos de interacción

- **Press deformation:** usar transformación sutil (`scale(0.98)` + pequeña traslación Y).
- **Feedback:** haptic-like (visual), primavera `cubic-bezier`.
- **Loading:** desactivar botón, mostrar indicador de carga (spinner).

---

## Hacer / No Hacer

### ✔️ Hacer

- **Diana:** 44px x 44px mínimo.
- **Radio:** píldora radio ≥ 20px.
- **Contraste:** botones con contraste mínimo 4.5:1.
- **Focus:** estados claros, no solo `outline: none`.

### ❌ No Hacer

- **Tiny clickable areas:** nunca menos de 44px de altura/anchura táctil.
- **Multi-click:** permitir procesamiento paralelo.
- **Hardcode hex:** usar los tokens `var(--color-*)`.

---

## Histórico (No usar)

Los patrones anteriores definían "Press deformation" (scale + squish) sin tokens específicos y sugerían radios de 8px (anticuado). Esos patrones no deben usarse; atenerse a la configuración Trinity vigente definida arriba.

---

## Verificación de Integración

- [ ] ¿Es radio ≥ 20px?
- [ ] ¿Es diana ≥ 44px?
- [ ] ¿Usa `var(--color-zenith)` (Primario) o `var(--color-horizonte)` (Secundario)?
- [ ] ¿Tiene estado hover/focus visible?
- [ ] ¿Respeta `prefers-reduced-motion` (máx. 150ms si reduce)?