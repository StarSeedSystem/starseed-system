import { describe, it, expect, vi } from "vitest";
import { 
  leerPestanas, 
  guardarPestanas, 
  PestanaCreacion, 
  AlmacenPestanasCreacion,
  CLAVE_PESTANAS_CREACION
} from "@/lib/creacion/pestanas";

describe("Logica de pestañas del Centro de Creación", () => {
  it("debe leer las pestañas guardadas en el almacenamiento", () => {
    const mockStorage: Record<string, string> = {};
    const almacen: AlmacenPestanasCreacion = {
      getItem: (key) => mockStorage[key] || null,
      setItem: (key, value) => { mockStorage[key] = value; },
      removeItem: (key) => { delete mockStorage[key]; }
    };

    const nuevas: PestanaCreacion[] = [{
      id: "test",
      nombre: "Test",
      icono: "Sparkles",
      area: "test",
      ruta: "/test",
      visible: true,
      orden: 0,
      origen: "cuenta",
      esPersonalizada: true
    }];
    
    guardarPestanas(nuevas, almacen);
    expect(JSON.parse(mockStorage[CLAVE_PESTANAS_CREACION])).toEqual(nuevas);
    
    const leidas = leerPestanas(almacen);
    expect(leidas).toEqual(nuevas);
  });
});
