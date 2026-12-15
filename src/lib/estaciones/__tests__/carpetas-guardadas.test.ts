import { describe, it, expect } from "vitest";
import {
  bibliotecaVacia,
  crearCarpeta,
  renombrarCarpeta,
  moverCarpeta,
  eliminarCarpeta,
  guardarEstacion,
  moverEstacion,
  quitarEstacion,
  estacionesDe,
  rutaDeCarpeta,
  sanearBiblioteca,
  type Biblioteca,
  type Carpeta,
  type EstacionGuardada,
} from "../carpetas-guardadas";

const now = Date.now();

describe("bibliotecaVacia", () => {
  it("devuelve biblioteca vacía", () => {
    const b = bibliotecaVacia();
    expect(b.carpetas).toEqual([]);
    expect(b.estaciones).toEqual([]);
  });
});

describe("crearCarpeta", () => {
  it("crea carpeta raíz", () => {
    const b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    expect(b.carpetas).toHaveLength(1);
    expect(b.carpetas[0]).toEqual({ id: "c1", nombre: "Música", padreId: null });
  });

  it("recorta nombre a 60 chars", () => {
    const nombreLargo = "A".repeat(70);
    const b = crearCarpeta(bibliotecaVacia(), "c1", nombreLargo, null);
    expect(b.carpetas[0].nombre).toHaveLength(60);
  });

  it("rechaza nombre vacío tras recorte", () => {
    const b = crearCarpeta(bibliotecaVacia(), "c1", "   ", null);
    expect(b.carpetas).toHaveLength(0);
  });

  it("rechaza duplicado en mismo padre (case-insensitive)", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "música", null);
    expect(b.carpetas).toHaveLength(1);
  });

  it("permite mismo nombre en padres diferentes", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "Rock", "c1");
    b = crearCarpeta(b, "c3", "Música", "c2");
    expect(b.carpetas).toHaveLength(3);
  });

  it("rechaza profundidad > 4", () => {
    let b = bibliotecaVacia();
    b = crearCarpeta(b, "c1", "N1", null);
    b = crearCarpeta(b, "c2", "N2", "c1");
    b = crearCarpeta(b, "c3", "N3", "c2");
    b = crearCarpeta(b, "c4", "N4", "c3");
    b = crearCarpeta(b, "c5", "N5", "c4");
    expect(b.carpetas).toHaveLength(4);
  });

  it("rechaza más de 100 carpetas", () => {
    let b = bibliotecaVacia();
    for (let i = 0; i < 100; i++) {
      b = crearCarpeta(b, `c${i}`, `Carpeta ${i}`, null);
    }
    expect(b.carpetas).toHaveLength(100);
    b = crearCarpeta(b, "c100", "Extra", null);
    expect(b.carpetas).toHaveLength(100);
  });

  it("no muta biblioteca original", () => {
    const b0 = bibliotecaVacia();
    const b1 = crearCarpeta(b0, "c1", "Música", null);
    expect(b0.carpetas).toHaveLength(0);
    expect(b1.carpetas).toHaveLength(1);
  });
});

describe("renombrarCarpeta", () => {
  it("renombra carpeta existente", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = renombrarCarpeta(b, "c1", "Rock");
    expect(b.carpetas[0].nombre).toBe("Rock");
  });

  it("recorta nombre a 60 chars", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = renombrarCarpeta(b, "c1", "A".repeat(70));
    expect(b.carpetas[0].nombre).toHaveLength(60);
  });

  it("rechaza duplicado en mismo padre", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "Jazz", null);
    b = renombrarCarpeta(b, "c2", "música");
    expect(b.carpetas.find(c => c.id === "c2")?.nombre).toBe("Jazz");
  });

  it("no hace nada si carpeta no existe", () => {
    const b0 = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    const b1 = renombrarCarpeta(b0, "c99", "Rock");
    expect(b1).toBe(b0);
  });

  it("no muta biblioteca original", () => {
    const b0 = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    const b1 = renombrarCarpeta(b0, "c1", "Rock");
    expect(b0.carpetas[0].nombre).toBe("Música");
    expect(b1.carpetas[0].nombre).toBe("Rock");
  });
});

describe("moverCarpeta", () => {
  it("mueve carpeta a nuevo padre", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Raíz", null);
    b = crearCarpeta(b, "c2", "Hija", "c1");
    b = moverCarpeta(b, "c2", null);
    expect(b.carpetas.find(c => c.id === "c2")?.padreId).toBeNull();
  });

  it("rechaza mover dentro de sí misma", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Raíz", null);
    b = crearCarpeta(b, "c2", "Hija", "c1");
    b = moverCarpeta(b, "c1", "c2");
    expect(b.carpetas.find(c => c.id === "c1")?.padreId).toBeNull();
  });

  it("rechaza mover dentro de descendiente", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Raíz", null);
    b = crearCarpeta(b, "c2", "Hija", "c1");
    b = crearCarpeta(b, "c3", "Nieta", "c2");
    b = moverCarpeta(b, "c1", "c3");
    expect(b.carpetas.find(c => c.id === "c1")?.padreId).toBeNull();
  });

  it("rechaza padre inexistente", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Raíz", null);
    b = moverCarpeta(b, "c1", "c99");
    expect(b.carpetas.find(c => c.id === "c1")?.padreId).toBeNull();
  });

  it("no muta biblioteca original", () => {
    let b0 = crearCarpeta(bibliotecaVacia(), "c1", "Raíz", null);
    b0 = crearCarpeta(b0, "c2", "Hija", "c1");
    const b1 = moverCarpeta(b0, "c2", null);
    expect(b0.carpetas.find(c => c.id === "c2")?.padreId).toBe("c1");
    expect(b1.carpetas.find(c => c.id === "c2")?.padreId).toBeNull();
  });
});

describe("eliminarCarpeta", () => {
  it("elimina carpeta y mueve estaciones a null", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    b = eliminarCarpeta(b, "c1");
    expect(b.carpetas).toHaveLength(0);
    expect(b.estaciones.find(e => e.id === "s1")?.carpetaId).toBeNull();
  });

  it("elimina carpeta y mueve estaciones de descendientes a null", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "Rock", "c1");
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    b = guardarEstacion(b, { id: "s2", nombre: "Estación 2", carpetaId: "c2", guardadaEn: now });
    b = eliminarCarpeta(b, "c1");
    expect(b.carpetas).toHaveLength(0);
    expect(b.estaciones.find(e => e.id === "s1")?.carpetaId).toBeNull();
    expect(b.estaciones.find(e => e.id === "s2")?.carpetaId).toBeNull();
  });

  it("elimina descendientes de la carpeta", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "Rock", "c1");
    b = crearCarpeta(b, "c3", "Metal", "c2");
    b = eliminarCarpeta(b, "c1");
    expect(b.carpetas).toHaveLength(0);
  });

  it("no hace nada si carpeta no existe", () => {
    const b0 = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    const b1 = eliminarCarpeta(b0, "c99");
    expect(b1).toBe(b0);
  });

  it("no muta biblioteca original", () => {
    let b0 = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b0 = guardarEstacion(b0, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    const b1 = eliminarCarpeta(b0, "c1");
    expect(b0.carpetas).toHaveLength(1);
    expect(b1.carpetas).toHaveLength(0);
  });
});

describe("guardarEstacion", () => {
  it("guarda estación nueva", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    expect(b.estaciones).toHaveLength(1);
    expect(b.estaciones[0]).toEqual({ id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
  });

  it("rechaza id duplicado", () => {
    let b = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 2", carpetaId: null, guardadaEn: now });
    expect(b.estaciones).toHaveLength(1);
  });

  it("rechaza más de 500 estaciones", () => {
    let b = bibliotecaVacia();
    for (let i = 0; i < 500; i++) {
      b = guardarEstacion(b, { id: `s${i}`, nombre: `Estación ${i}`, carpetaId: null, guardadaEn: now + i });
    }
    expect(b.estaciones).toHaveLength(500);
    b = guardarEstacion(b, { id: "s500", nombre: "Extra", carpetaId: null, guardadaEn: now });
    expect(b.estaciones).toHaveLength(500);
  });

  it("carpetaId null es válido", () => {
    const b = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    expect(b.estaciones[0].carpetaId).toBeNull();
  });

  it("no muta biblioteca original", () => {
    const b0 = bibliotecaVacia();
    const b1 = guardarEstacion(b0, { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    expect(b0.estaciones).toHaveLength(0);
    expect(b1.estaciones).toHaveLength(1);
  });
});

describe("moverEstacion", () => {
  it("mueve estación a carpeta", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    b = moverEstacion(b, "s1", "c1");
    expect(b.estaciones.find(e => e.id === "s1")?.carpetaId).toBe("c1");
  });

  it("mueve estación a null (raíz)", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    b = moverEstacion(b, "s1", null);
    expect(b.estaciones.find(e => e.id === "s1")?.carpetaId).toBeNull();
  });

  it("rechaza carpetaId inexistente", () => {
    let b = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    b = moverEstacion(b, "s1", "c99");
    expect(b.estaciones.find(e => e.id === "s1")?.carpetaId).toBeNull();
  });

  it("no hace nada si estación no existe", () => {
    const b0 = bibliotecaVacia();
    const b1 = moverEstacion(b0, "s99", "c1");
    expect(b1).toBe(b0);
  });

  it("no muta biblioteca original", () => {
    let b0 = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b0 = guardarEstacion(b0, { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    const b1 = moverEstacion(b0, "s1", "c1");
    expect(b0.estaciones.find(e => e.id === "s1")?.carpetaId).toBeNull();
    expect(b1.estaciones.find(e => e.id === "s1")?.carpetaId).toBe("c1");
  });
});

describe("quitarEstacion", () => {
  it("elimina estación", () => {
    let b = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    b = quitarEstacion(b, "s1");
    expect(b.estaciones).toHaveLength(0);
  });

  it("no hace nada si estación no existe", () => {
    const b0 = bibliotecaVacia();
    const b1 = quitarEstacion(b0, "s99");
    expect(b1).toBe(b0);
  });

  it("no muta biblioteca original", () => {
    const b0 = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    const b1 = quitarEstacion(b0, "s1");
    expect(b0.estaciones).toHaveLength(1);
    expect(b1.estaciones).toHaveLength(0);
  });
});

describe("estacionesDe", () => {
  it("devuelve estaciones de carpeta ordenadas por guardadaEn desc", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = guardarEstacion(b, { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now });
    b = guardarEstacion(b, { id: "s2", nombre: "Estación 2", carpetaId: "c1", guardadaEn: now + 100 });
    b = guardarEstacion(b, { id: "s3", nombre: "Estación 3", carpetaId: null, guardadaEn: now + 200 });
    const res = estacionesDe(b, "c1");
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe("s2");
    expect(res[1].id).toBe("s1");
  });

  it("devuelve estaciones raíz con carpetaId null", () => {
    let b = guardarEstacion(bibliotecaVacia(), { id: "s1", nombre: "Estación 1", carpetaId: null, guardadaEn: now });
    b = guardarEstacion(b, { id: "s2", nombre: "Estación 2", carpetaId: null, guardadaEn: now + 100 });
    const res = estacionesDe(b, null);
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe("s2");
  });

  it("devuelve array vacío si carpeta no existe", () => {
    const res = estacionesDe(bibliotecaVacia(), "c99");
    expect(res).toEqual([]);
  });
});

describe("rutaDeCarpeta", () => {
  it("devuelve ruta de nombres de raíz a hoja", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    b = crearCarpeta(b, "c2", "Rock", "c1");
    b = crearCarpeta(b, "c3", "Metal", "c2");
    const ruta = rutaDeCarpeta(b, "c3");
    expect(ruta).toEqual(["Música", "Rock", "Metal"]);
  });

  it("devuelve array con uno solo para raíz", () => {
    let b = crearCarpeta(bibliotecaVacia(), "c1", "Música", null);
    const ruta = rutaDeCarpeta(b, "c1");
    expect(ruta).toEqual(["Música"]);
  });

  it("devuelve array vacío si carpeta no existe", () => {
    const ruta = rutaDeCarpeta(bibliotecaVacia(), "c99");
    expect(ruta).toEqual([]);
  });
});

describe("sanearBiblioteca", () => {
  it("descarta basura y normaliza", () => {
    const basura = {
      carpetas: [
        { id: "c1", nombre: "Música", padreId: null },
        { id: "c2", nombre: "Rock", padreId: "c99" }, // padre inexistente
        "no es objeto",
        { id: "c3" }, // sin nombre
      ],
      estaciones: [
        { id: "s1", nombre: "Estación 1", carpetaId: "c1", guardadaEn: now },
        { id: "s2", nombre: "Estación 2", carpetaId: "c99", guardadaEn: now }, // carpeta inexistente
        { id: "s1", nombre: "Duplicada", carpetaId: null, guardadaEn: now }, // id duplicado
        "no es objeto",
        { id: "s3" }, // incompleta
      ],
      extra: "campo extra",
    };
    const b = sanearBiblioteca(basura);
    expect(b.carpetas).toHaveLength(2); // c2 padre null, c3 descartada
    expect(b.carpetas.find(c => c.id === "c2")?.padreId).toBeNull();
    expect(b.estaciones).toHaveLength(2); // s2 carpetaId null, s3 descartada, s1 dedup
    expect(b.estaciones.find(e => e.id === "s2")?.carpetaId).toBeNull();
  });

  it("rompe ciclos en carpetas", () => {
    const conCiclo = {
      carpetas: [
        { id: "c1", nombre: "A", padreId: "c2" },
        { id: "c2", nombre: "B", padreId: "c1" },
      ],
      estaciones: [],
    };
    const b = sanearBiblioteca(conCiclo);
    // Al romper ciclos, los padreId deben ser null
    expect(b.carpetas.every(c => c.padreId === null)).toBe(true);
  });

  it("devuelve biblioteca vacía para null/undefined", () => {
    expect(sanearBiblioteca(null)).toEqual(bibliotecaVacia());
    expect(sanearBiblioteca(undefined)).toEqual(bibliotecaVacia());
    expect(sanearBiblioteca("string")).toEqual(bibliotecaVacia());
    expect(sanearBiblioteca(123)).toEqual(bibliotecaVacia());
  });
});
