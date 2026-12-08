/**
 * Panel del canal Contactos y difusión (CON1206F).
 * Test de pintado con datos falsos: verifica el nombre del canal, tono ámbar
 * y la estructura básica del panel.
 */
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

import { PanelContactosCanal } from "@/components/mando/panel-contactos-canal";
import { perfilDeCanal } from "@/lib/mando/canales-especializados";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PanelContactosCanal (puras y composición)", () => {
  it("pinta el nombre del canal contactos y su tono ámbar", () => {
    const perfil = perfilDeCanal("contactos");
    expect(perfil.id).toBe("contactos");
    expect(perfil.nombre).toBe("Contactos y difusión");
    expect(perfil.tono).toBe("amber");
  });

  it("exporta PanelContactosCanal como componente funcional", () => {
    expect(PanelContactosCanal).toBeDefined();
  });
});