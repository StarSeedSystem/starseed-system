import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe('Claves en ajustes', () => {
  const raiz = resolve(process.cwd());

  describe('accessibility-settings.tsx', () => {
    it('debe importar ConClave', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/accessibility-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain("from \"@/components/variaciones/con-clave\"");
    });

    it('debe importar claveDeAjuste', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/accessibility-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain("from \"@/lib/variaciones/claves-ajustes\"");
    });

    it('debe usar claveDeAjuste("accesibilidad")', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/accessibility-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain('claveDeAjuste("accesibilidad")');
    });
  });

  describe('typography-settings.tsx', () => {
    it('debe importar ConClave', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/typography-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain("from \"@/components/variaciones/con-clave\"");
    });

    it('debe importar claveDeAjuste', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/typography-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain("from \"@/lib/variaciones/claves-ajustes\"");
    });

    it('debe usar claveDeAjuste("tipografia")', () => {
      const contenido = readFileSync(
        resolve(raiz, 'src/components/settings/appearance/typography-settings.tsx'),
        'utf-8'
      );
      expect(contenido).toContain('claveDeAjuste("tipografia")');
    });
  });
});