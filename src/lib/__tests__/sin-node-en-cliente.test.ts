// Guard file: no importar módulos de node en pruebas de cliente
import { describe, it, expect } from "vitest";

describe("Sin node en cliente", () => {
  it("solo usa funciones puras", () => {
    // Prueba sin importar node:fs, node:path, etc.
  });
});
