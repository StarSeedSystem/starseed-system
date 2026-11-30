// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * (2026-11-30, MND1130) La ventana de arranque de Astraura (StartupUpdatesModal)
 * se montaba en el layout raiz con un overlay `z-[120]` que cubria la barra de
 * pestanas del Mando y bloqueaba los clics: en la primera visita el Mando era
 * inusable. Ya no se monta en las rutas de consola (/genesis, /metagenesis, /mando).
 *
 * Es un test de fuente (no de render) porque el layout raiz arrastra providers y
 * side-effects de Supabase que no se pueden montar en un test unitario.
 */
describe("ventana de arranque no tapa la consola", () => {
  const raiz = process.cwd();
  const layout = readFileSync(join(raiz, "src", "app", "layout.tsx"), "utf8");

  it("el StartupUpdatesModal esta envuelto en SoloFueraDeConsola", () => {
    expect(layout).toMatch(
      /<SoloFueraDeConsola>\s*<SoloFueraDeMinima>\s*<StartupUpdatesModal \/>\s*<\/SoloFueraDeMinima>\s*<\/SoloFueraDeConsola>/
    );
  });

  it("no queda un StartupUpdatesModal suelto fuera del guard", () => {
    const ocurrencias = layout.match(/<StartupUpdatesModal \/>/g) ?? [];
    expect(ocurrencias.length).toBe(1);
  });

  it("SoloFueraDeConsola cubre las tres rutas de la consola", () => {
    const guard = readFileSync(
      join(raiz, "src", "components", "layout", "solo-fuera-de-consola.tsx"),
      "utf8"
    );
    expect(guard).toContain("/genesis");
    expect(guard).toContain("/metagenesis");
    expect(guard).toContain("/mando");
  });
});
