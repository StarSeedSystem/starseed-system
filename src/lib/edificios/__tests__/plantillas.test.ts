import { describe, it, expect } from "vitest";
import { edificioDeEntidad } from "../plantillas";
import { validarEdificio } from "../modelo";
import { AMBITOS_ENTIDAD } from "../tipos";

describe("edificioDeEntidad", () => {
  it("crea edificios válidos para cada ámbito de entidad", () => {
    for (const ambito of AMBITOS_ENTIDAD) {
      const edificio = edificioDeEntidad(ambito, "123", "Mi Proyecto", "usuario-1");
      
      expect(edificio.ambito).toBe(ambito);
      expect(edificio.pisos.length).toBe(3);
      expect(edificio.pisos.map(p => p.nombre)).toEqual(["Lo público", "Quienes participan", "Lo interno"]);
      
      const errores = validarEdificio(edificio);
      expect(errores).toEqual([]);
    }
  });

  it("lanza error para ámbitos no soportados", () => {
    expect(() => edificioDeEntidad("libre" as any, "123", "Nombre", "dueno")).toThrow();
  });
});
