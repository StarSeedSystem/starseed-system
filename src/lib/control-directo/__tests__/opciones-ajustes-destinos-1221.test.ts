import { describe, it, expect } from "vitest";
import { opcionesDeAjustes } from "../control-ui";
import { ajustesPorDefecto } from "../perfil";

describe("opcionesDeAjustes", () => {
  it("debe aplicar el nivel máximo permitido por ajustes", async () => {
    const ajustes = ajustesPorDefecto();
    ajustes.destinos["esta-neurona"] = "ver";
    
    const opciones = await opcionesDeAjustes(ajustes, "os");
    expect(opciones.confirmacionPorDestino).toBe(true);
    expect(opciones.nivelDestino).toBe("ver");
  });

  it("con destino 'ninguno', nivelDestino no se define o modo es guía/motivo", async () => {
    const ajustes = ajustesPorDefecto();
    ajustes.destinos["esta-neurona"] = "ninguno";
    const opciones = await opcionesDeAjustes(ajustes, "os");
    expect(opciones.nivelDestino).toBeUndefined();
  });
});
