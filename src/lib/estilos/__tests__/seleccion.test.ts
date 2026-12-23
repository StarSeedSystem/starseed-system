import { describe, expect, it } from "vitest";
import { estiloDeMenu, estiloDeWidget, normalizarSeleccion } from "../seleccion";

describe("selección de estilos", () => {
  it("lo más concreto gana: widget › tipo › todos › de siempre", () => {
    const s = { widgets: { porDefecto: "papel", porTipo: { CLOCK_DATE: "neon" } } };
    expect(estiloDeWidget(s, "CLOCK_DATE", { estiloId: "oro" })).toBe("oro");
    expect(estiloDeWidget(s, "CLOCK_DATE")).toBe("neon");
    expect(estiloDeWidget(s, "MY_EVENTS")).toBe("papel");
    expect(estiloDeWidget(undefined, "MY_EVENTS")).toBeNull();
  });

  it("cada orilla puede llevar su propio menú", () => {
    const s = { menus: { todos: "bruma", porOrilla: { anchor: "terminal" } } };
    expect(estiloDeMenu(s, "anchor")).toBe("terminal");
    expect(estiloDeMenu(s, "zenith")).toBe("bruma");
    expect(estiloDeMenu({}, "zenith")).toBeNull();
  });

  it("descarta lo que no sea un id y las orillas que no existen", () => {
    expect(normalizarSeleccion({
      widgets: { porDefecto: "<script>", porTipo: { CLOCK_DATE: "neon", MY_EVENTS: 3 } },
      menus: { porOrilla: { norte: "x", logic: "bruma" } },
      material: "cristal-claro", otra: "x",
    })).toEqual({ widgets: { porTipo: { CLOCK_DATE: "neon" } }, menus: { porOrilla: { logic: "bruma" } }, material: "cristal-claro" });
    expect(normalizarSeleccion("nada")).toEqual({});
    expect(normalizarSeleccion(null)).toEqual({});
  });
});
