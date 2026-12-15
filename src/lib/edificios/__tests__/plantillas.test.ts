import { describe, it, expect } from "vitest";
import { edificioDeEntidad } from "../plantillas";
import { AMBITOS_ENTIDAD } from "../tipos";
import { validarEdificio } from "../modelo";
import { serializarEdificio, deserializarEdificio } from "../guardado";

describe("edificioDeEntidad", () => {
  it("debe crear un edificio válido para cada ámbito de entidad", () => {
    for (const ambito of AMBITOS_ENTIDAD) {
      const edificio = edificioDeEntidad(ambito, "123", "Mi Entidad", "usuario-1");
      expect(edificio.ambito).toBe(ambito);
      expect(edificio.pisos.length).toBe(3);
      expect(edificio.id).toBe(`edf-${ambito}-123`);
    }
  });

  it("debe lanzar un error si el ámbito no es soportado (libre)", () => {
    expect(() => edificioDeEntidad("libre" as any, "123", "Entidad", "usuario-1")).toThrow("Ámbito no soportado");
  });

  it("debe lanzar un error si el ámbito es genesis", () => {
    expect(() => edificioDeEntidad("genesis" as any, "123", "Entidad", "usuario-1")).toThrow("Ámbito no soportado");
  });

  it("cada edificio debe pasar validarEdificio", () => {
    for (const ambito of AMBITOS_ENTIDAD) {
      const edificio = edificioDeEntidad(ambito, "123", "Mi Entidad", "usuario-1");
      const errores = validarEdificio(edificio);
      expect(errores).toEqual([]);
    }
  });

  it("la serialización y deserialización conserva el ámbito", () => {
    for (const ambito of AMBITOS_ENTIDAD) {
      const edificioOriginal = edificioDeEntidad(ambito, "456", "Test Entidad", "dueño-test");
      const serializado = serializarEdificio(edificioOriginal);
      const edificioRecuperado = deserializarEdificio(serializado);
      
      expect(edificioRecuperado).not.toBeNull();
      expect(edificioRecuperado!.ambito).toBe(ambito);
      expect(edificioRecuperado!.id).toBe(`edf-${ambito}-456`);
      expect(edificioRecuperado!.nombre).toBe("Test Entidad");
      expect(edificioRecuperado!.dueno).toBe("dueño-test");
      expect(edificioRecuperado!.pisos.length).toBe(3);
    }
  });

  it("los tres pisos tienen los permisos correctos", () => {
    const edificio = edificioDeEntidad("pagina", "test", "Página Test", "user-1");
    
    expect(edificio.pisos[0].nombre).toBe("Lo público");
    expect(edificio.pisos[0].permisos.ver).toBe("publico");
    expect(edificio.pisos[0].permisos.editar).toBe("grupo");
    
    expect(edificio.pisos[1].nombre).toBe("Quienes participan");
    expect(edificio.pisos[1].permisos.ver).toBe("publico");
    expect(edificio.pisos[1].permisos.editar).toBe("grupo");
    
    expect(edificio.pisos[2].nombre).toBe("Lo interno");
    expect(edificio.pisos[2].permisos.ver).toBe("privado");
    expect(edificio.pisos[2].permisos.editar).toBe("privado");
    expect(edificio.pisos[2].permisos.ejecutar).toBe("privado");
  });
});