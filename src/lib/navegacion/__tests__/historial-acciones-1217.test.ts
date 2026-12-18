import { describe, it, expect } from "vitest";
import { crearHistorialAcciones } from "../historial-acciones";

describe("historial-acciones 1217", () => {
  it("debe registrar acciones y permitir atras, deshacer y rehacer", () => {
    const h = crearHistorialAcciones({ maxTam: 10 });
    
    h.registrar({ tipo: "ruta", etiqueta: "/inicio" });
    h.registrar({ tipo: "ruta", etiqueta: "/ajustes" });
    
    expect(h.actual()?.etiqueta).toBe("/ajustes");
    
    const resAtras = h.atras();
    expect(resAtras?.etiqueta).toBe("/inicio");
    expect(h.actual()?.etiqueta).toBe("/inicio");

    // Registro con deshacer reversible
    let deshecho = false;
    let rehecho = false;
    h.registrar({
      tipo: "accion",
      etiqueta: "Borrar nota",
      deshacer: () => { deshecho = true; },
      rehacer: () => { rehecho = true; }
    });

    expect(h.actual()?.etiqueta).toBe("Borrar nota");
    
    h.deshacer();
    expect(deshecho).toBe(true);

    h.rehacer();
    expect(rehecho).toBe(true);
  });
});
