import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Claves en ajustes", () => {
  const accessibilityPanelPath = "src/components/settings/appearance/accessibility-settings.tsx";
  const typographyPanelPath = "src/components/settings/appearance/typography-settings.tsx";

  describe("accessibility-settings.tsx", () => {
    it("debe importar ConClave", () => {
      const content = readFileSync(resolve(process.cwd(), accessibilityPanelPath), "utf-8");
      expect(content).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    });

    it("debe importar claveDeAjuste", () => {
      const content = readFileSync(resolve(process.cwd(), accessibilityPanelPath), "utf-8");
      expect(content).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    });

    it('debe usar claveDeAjuste("accesibilidad")', () => {
      const content = readFileSync(resolve(process.cwd(), accessibilityPanelPath), "utf-8");
      expect(content).toContain('claveDeAjuste("accesibilidad")');
    });

    it("debe envolver el contenido raíz con ConClave", () => {
      const content = readFileSync(resolve(process.cwd(), accessibilityPanelPath), "utf-8");
      expect(content).toContain('<ConClave clave={claveDeAjuste("accesibilidad")');
    });
  });

  describe("typography-settings.tsx", () => {
    it("debe importar ConClave", () => {
      const content = readFileSync(resolve(process.cwd(), typographyPanelPath), "utf-8");
      expect(content).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    });

    it("debe importar claveDeAjuste", () => {
      const content = readFileSync(resolve(process.cwd(), typographyPanelPath), "utf-8");
      expect(content).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    });

    it('debe usar claveDeAjuste("tipografia")', () => {
      const content = readFileSync(resolve(process.cwd(), typographyPanelPath), "utf-8");
      expect(content).toContain('claveDeAjuste("tipografia")');
    });

    it("debe envolver el contenido raíz con ConClave", () => {
      const content = readFileSync(resolve(process.cwd(), typographyPanelPath), "utf-8");
      expect(content).toContain('<ConClave clave={claveDeAjuste("tipografia")');
    });
  });
});
