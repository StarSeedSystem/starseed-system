import { describe, expect, it } from "vitest";
import { elegirFondoUnico } from "../fondo-inicial";

describe("elegirFondoUnico", () => {
  it("siempre devuelve el id del fondo seleccionado, actuando como radio", () => {
    expect(elegirFondoUnico("a", "b")).toBe("b");
    expect(elegirFondoUnico("b", "b")).toBe("b");
    expect(elegirFondoUnico(null, "a")).toBe("a");
  });
});
