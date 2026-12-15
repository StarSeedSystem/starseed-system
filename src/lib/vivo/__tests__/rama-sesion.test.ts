import { describe, it, expect } from "vitest";
import { nombreDeCopia, puedeRamificar, ramificar, esRamaDe } from "../rama-sesion";
import { SesionBase } from "../rama-sesion";

describe("nombreDeCopia", () => {
  it("debe añadir (copia)", () => {
    expect(nombreDeCopia("Sesión A", [])).toBe("Sesión A (copia)");
  });

  it("debe añadir (copia 2) si (copia) existe", () => {
    expect(nombreDeCopia("Sesión A", ["Sesión A (copia)"])).toBe("Sesión A (copia 2)");
  });
});

describe("puedeRamificar", () => {
  const sesion: SesionBase = {
    id: "1",
    nombre: "S",
    anfitrion: "A",
    miembros: ["A"],
    contenido: {},
    version: 1,
  };

  it("debe rechazar si no hay lectura", () => {
    const res = puedeRamificar(sesion, "B", { lectura: false, copiar: true });
    expect(res.ok).toBe(false);
    expect(res.motivo).toBe("No tienes acceso a esta sesión.");
  });

  it("debe permitir si es miembro", () => {
    const res = puedeRamificar(sesion, "A", { lectura: true, copiar: false });
    expect(res.ok).toBe(true);
  });
});

describe("ramificar", () => {
  it("debe crear una copia correcta", () => {
    const original: SesionBase = {
      id: "orig",
      nombre: "O",
      anfitrion: "A",
      miembros: ["A", "B"],
      contenido: { data: 1 },
      version: 5,
    };
    const nueva = ramificar(original, "new", "C", "solo-yo");
    expect(nueva.id).toBe("new");
    expect(nueva.nombre).toBe("O (copia)");
    expect(nueva.anfitrion).toBe("C");
    expect(nueva.miembros).toEqual(["C"]);
    expect(nueva.contenido).toEqual({ data: 1 });
    expect(nueva.contenido).not.toBe(original.contenido);
    expect(nueva.version).toBe(1);
    expect(nueva.ramaDe).toEqual({ sesionId: "orig", versionOrigen: 5 });
  });

  it("debe verificar esRamaDe", () => {
    const original: SesionBase = { id: "orig", nombre: "O", anfitrion: "A", miembros: ["A"], contenido: {}, version: 1 };
    const rama = ramificar(original, "new", "A", "solo-yo");
    expect(esRamaDe(rama, original)).toBe(true);
  });
});
