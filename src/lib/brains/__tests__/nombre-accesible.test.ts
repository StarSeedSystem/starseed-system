import { describe, expect, it } from "vitest";
import { nombreBotonEliminarCerebro } from "../nombre-accesible";

describe("nombre accesible del botón que elimina un cerebro", () => {
  it("dice la acción y qué cerebro se elimina", () => {
    expect(nombreBotonEliminarCerebro("Trabajo")).toBe("Eliminar cerebro «Trabajo»");
  });

  it("no deja comillas vacías si el cerebro no tiene nombre", () => {
    expect(nombreBotonEliminarCerebro("   ")).toBe("Eliminar cerebro sin nombre");
  });
});
