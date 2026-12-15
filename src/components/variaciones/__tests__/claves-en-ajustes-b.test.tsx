import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe('Claves en ajustes', () => {
  const privacyPanelPath = "src/components/settings/privacy/privacy-panel.tsx";
  const notificationsPanelPath = "src/components/settings/notifications/app-notifications-panel.tsx";

  describe('privacy-panel.tsx', () => {
    it('debe importar ConClave', () => {
      const content = readFileSync(resolve(process.cwd(), privacyPanelPath), "utf-8");
      expect(content).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    });

    it('debe importar claveDeAjuste', () => {
      const content = readFileSync(resolve(process.cwd(), privacyPanelPath), "utf-8");
      expect(content).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    });

    it('debe usar claveDeAjuste("privacidad")', () => {
      const content = readFileSync(resolve(process.cwd(), privacyPanelPath), "utf-8");
      expect(content).toContain('claveDeAjuste("privacidad")');
    });

    it('debe envolver el contenido raíz con ConClave', () => {
      const content = readFileSync(resolve(process.cwd(), privacyPanelPath), "utf-8");
      expect(content).toContain('<ConClave clave={claveDeAjuste("privacidad")');
    });
  });

  describe('app-notifications-panel.tsx', () => {
    it('debe importar ConClave', () => {
      const content = readFileSync(resolve(process.cwd(), notificationsPanelPath), "utf-8");
      expect(content).toContain('import { ConClave } from "@/components/variaciones/con-clave"');
    });

    it('debe importar claveDeAjuste', () => {
      const content = readFileSync(resolve(process.cwd(), notificationsPanelPath), "utf-8");
      expect(content).toContain('import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"');
    });

    it('debe usar claveDeAjuste("notificaciones")', () => {
      const content = readFileSync(resolve(process.cwd(), notificationsPanelPath), "utf-8");
      expect(content).toContain('claveDeAjuste("notificaciones")');
    });

    it('debe envolver el contenido raíz con ConClave', () => {
      const content = readFileSync(resolve(process.cwd(), notificationsPanelPath), "utf-8");
      expect(content).toContain('<ConClave clave={claveDeAjuste("notificaciones")');
    });
  });
});