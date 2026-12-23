# Estilos de iconos, menús y material (EST1222B)

Encargo de Maggasukha (22-12): iconos variados para las apps y el dock, un estilo para cada menú del Menú StarSeed sin
perder funciones, y transparencias y tonos oscuros y claros para los elementos. Todo se configura, se personaliza, se
instala y se comparte. Sin elegir nada, el OS se ve como siempre.

## Dónde se guarda
| Qué | Dónde | Forma |
|---|---|---|
| Menús | `AppearanceConfig.estilos.menus` | `{ todos?, porOrilla? }`, solo ids |
| Material | `AppearanceConfig.estilos.material` | `transparencia:tonoOscuro:tonoClaro` |
| Iconos | `starseed.dock.iconos.v1` | plantilla de iconos de siempre |
| Menús propios | `starseed.estilos.menus.v1` (viaja con la cuenta) | lista de `EstiloMenu` |

`updateConfig` mezcla en profundidad: para quitar algo se pasa `undefined` explícito (`cambioDeMenu`). Un id que no se
conoce se pinta como el diseño de siempre. Los ids de serie **no se renombran**: los usan los temas de bienvenida.

## Piezas
- `src/lib/estilos/menus/`: `modelo` (vocabulario cerrado y saneado), `catalogo` (12 estilos), `motivos`, `pintar`
  (variables y hoja común) y `propios` (`empaquetar(ids)` / `instalar(piezas)` para los temas completos).
- `src/lib/estilos/material/material.ts`: catálogo y `cssMaterial`. Con todo «de serie» devuelve cadena vacía.
- `src/components/estilos/capa-menu.tsx`: `useEstiloMenu(orilla)` y `CapaMenu`; los cuatro menús solo añaden eso. El
  estilo llega por `EstilosContext`, no por la apariencia entera.
- `src/lib/estilos/paquete.ts`: archivo `starseed.estilo` v1 para exportar, guardar en la Biblioteca y publicar.
- `src/lib/estilos/ia.ts`: propuestas de Astraura, solo con modelos locales o gratuitos.
- `abrirEstilos("iconos" | "menus" | "transparencia" | "tonos")` abre la ventana desde cualquier sitio.

## Reglas
- Un estilo es un **dato**: colores `#rrggbb`, números acotados y valores de listas cerradas. Nunca CSS ni código.
- La tinta se corrige si no contrasta con el fondo; los acentos usados como texto llegan a 4,5:1.
- Lo que flota sobre otra cosa no baja de 0,84 de opacidad, y en claro una tarjeta no baja de 0,58.
- En modo de ahorro se quita el desenfoque y sube la opacidad.
- La hoja de los menús solo contiene selectores `data-menu-*`: un menú sin estilo no cambia (lo vigila una prueba).
- Un menú nuevo con clases de color propias se ve bien si usa las familias de su orilla (`IDENTIDAD` en `pintar.ts`); los
  colores escritos a mano (`text-[#…]`) hay que añadirlos a `SUELTOS_EN_CLARO`.
