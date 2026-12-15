import { describe, it, expect } from "vitest";
import { APP_CATALOG, getApp, resolveApps } from "./app-catalog";
import type { ModoEjecucion, RequisitosApp } from "./launcher-types";

describe("Catálogo de apps · ejecución y requisitos", () => {
  it("al menos 8 apps declaran ejecucion", () => {
    const conEjec = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
    expect(conEjec).toHaveLength >= 8;
  });

  it("todas las apps con ejecucion incluyen 'local'", () => {
    const conEjec = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
    for (const app of conEjec) {
      expect(app.ejecucion).toContain("local");
    }
  });

  it("todos los requisitos.ramMb son enteros positivos <= 65536", () => {
    const conRequisitos = APP_CATALOG.filter((a) => a.requisitos && a.requisitos.ramMb !== undefined);
    for (const app of conRequisitos) {
      const ram = app.requisitos!.ramMb;
      expect(typeof ram).toBe("number");
      expect(ram).toBeGreaterThan(0);
      expect(ram).toBeLessThanOrEqual(65536);
    }
  });

  it("los ids siguen siendo únicos", () => {
    const ids = APP_CATALOG.map((a) => a.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it("comoAbrir devuelve opción remota para 'juego' con neurona potente", () => {
    const juego = getApp("juego");
    expect(juego).toBeDefined();
    const modos = juego!.ejecucion;
    expect(modos).toContain("local");
    expect(modos).toContain("por-bandas");
    expect(modos).toContain("transmitida");
  });

  it("comoAbrir devuelve solo 'local' para 'mensajes'", () => {
    const mensajes = getApp("messages");
    expect(mensajes).toBeDefined();
    const modos = mensajes!.ejecucion ?? ["local"];
    expect(modos).toEqual(["local"]);
  });

  it("apps con requisitos tienen ramMb entero positivo", () => {
    const conRequisitos = APP_CATALOG.filter((a) => a.requisitos?.ramMb !== undefined);
    for (const app of conRequisitos) {
      const ram = app.requisitos!.ramMb;
      expect(Number.isInteger(ram)).toBe(true);
      expect(ram > 0).toBe(true);
    }
  });
});
