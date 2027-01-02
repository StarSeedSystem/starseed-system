# Buttons Page Overrides

## Vigente (ADN Trinity, `starseed-os`)

Concreta para botones el bloque vigente de `../MASTER.md`; todo lo que no se dice aquí se rige por él. Fuente: `memory/diseno/adn/starseed-os/dna.json`.

## Forma y tamaño

- Siempre píldora: `--radius-full` (`rounded-full`). Nunca un radio menor de 20 px.
- Diana mínima de 44 x 44 px, también en botones de solo icono.
- Separación de 8 px o más entre botones vecinos.

## Color por intención

| Intención | Fondo (token) | Texto |
|-----------|---------------|-------|
| Acción de guía o IA | `--trinity-azure` | oscuro |
| Crear | `--trinity-emerald` | oscuro |
| Ejecutar o configurar | `--trinity-amber` | oscuro |
| Raíz del sistema o destructiva | `--trinity-crimson` | blanco |
| Principal genérica | `--primary` | `--primary-foreground` |
| Secundaria | transparente o cristal, con borde | `--foreground` |

- Un solo botón principal por vista o bloque.
- El color no es la única señal: una acción destructiva lo dice en su texto y pide confirmación.

## Estados

| Estado | Regla |
|--------|-------|
| Reposo | Sombra simple como mucho |
| Hover | Cambio de color o de sombra en 150-300 ms; sin mover lo de alrededor |
| Focus | `focus-visible` con anillo de 2 px `--ring` y separación de 2 px |
| Pulsado | `transform: scale(0.97)` con `--ease-organic` |
| Disabled | Opacidad 50 %, sin eventos ni escala; di por qué no se puede, junto al botón |
| Cargando | Deshabilitado, con indicador y texto de la acción en curso; un solo envío |

Con `prefers-reduced-motion: reduce` no hay escala ni rebote: solo cambia el color.

## Texto

El botón dice la acción: verbo y objeto («Guardar cambios», «Crear sala»), no «Aceptar» ni «OK». Un botón de solo icono lleva `aria-label`.

## Hacer / No hacer

| Hacer | No hacer |
|-------|----------|
| Píldora y diana de 44 px | Esquinas de 8 px o dianas diminutas |
| Token por intención | Hex sueltos |
| Animar `transform`, `opacity`, color | Animar ancho, alto o padding |
| Sombra simple en interfaz | Brillo multicapa fuera de una pieza protagonista |

## Implementación

`src/components/ui/button.tsx` ya aporta píldora, foco, disabled y pulsado. Sus tamaños `default`, `lg` e `icon` cumplen los 44 px; `sm` mide 36 px: úsalo solo si su zona táctil se amplía hasta 44 px.

---

## Apéndice histórico (no usar)

Versión del 2026-02-16, heredada del sistema negro y oro. No es normativa: proponía una narración de página («Horizontal Scroll Journey»), barra de progreso `#000000`, paleta continua por capítulos, CTA flotante y deformación con rebote físico sin atarla a tokens.
