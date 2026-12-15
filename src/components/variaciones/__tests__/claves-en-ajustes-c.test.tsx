import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Claves en paneles de ajustes", () => {
  const raiz = "/home/runner/work/_temp/starseed-wt/VAR1214C";

  it("accessibility-settings.tsx debe importar ConClave y claveDeAjuste y usar 'accesibilidad'", () => {
    const archivo = resolve(raiz, "src/components/settings/appearance/accessibility-settings.tsx");
    const contenido = readFileSync(archivo, "utf-8");

    expect(contenido).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    expect(contenido).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    expect(contenido).toContain('claveDeAjuste("accesibilidad")');
  });

  it("typography-settings.tsx debe importar ConClave y claveDeAjuste y usar 'tipografia'", () => {
    const archivo = resolve(raiz, "src/components/settings/appearance/typography-settings.tsx");
    const contenido = readFileSync(archivo, "utf-8");

    expect(contenido).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    expect(contenido).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    expect(contenido).toContain('claveDeAjuste("tipografia")');
  });
});