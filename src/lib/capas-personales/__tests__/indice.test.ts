// Pruebas puras de la capa personal «Producción StarSeed» (PRO1130E-d3).
// Sin red: la neurona de Drive y la Maggabox se simulan con funciones.
import { describe, it, expect } from "vitest";
import {
  AVISO_SIN_NEURONA,
  agruparPorCategoria,
  avance,
  etapaActual,
  limpiarCaso,
  resolverIndiceCapa,
  vacioPorCategoria,
} from "../indice";
import { CATEGORIAS, ETAPAS, type CasoIndice } from "../tipos";

function caso(extra: Partial<CasoIndice> = {}): CasoIndice {
  return {
    id: "3",
    nombre: "#3 · El símbolo",
    categoria: "peliculas",
    etapas: [],
    estado: "en-trabajo",
    fase: 1,
    hay: true,
    falta: ["storyboard"],
    historial: [],
    ...extra,
  };
}

describe("etapaActual y avance", () => {
  it("toma la última etapa registrada y devuelve null sin etapas", () => {
    expect(etapaActual(caso({ etapas: ["00-ficha", "01-guion"] }))).toBe("01-guion");
    expect(etapaActual(caso())).toBeNull();
  });

  it("calcula el avance sobre las 10 etapas y no pasa de 1", () => {
    expect(avance(caso())).toBe(0);
    expect(avance(caso({ etapas: ["00-ficha", "01-guion"] }))).toBeCloseTo(0.2);
    expect(avance(caso({ etapas: [...ETAPAS] }))).toBe(1);
  });
});

describe("limpiarCaso", () => {
  it("conserva solo lo público: ni rutas, ni hashes, ni propietario", () => {
    const resumen = limpiarCaso(
      caso({
        rutaMaggabox: "/home/maggabox/capas_privadas/maggasukha/produccion-starseed",
        sha256: "abc123",
        propietario: "maggasukha@ejemplo",
        maggaboxLink: "ssh://maggabox/privado",
        driveLink: "https://drive.google.com/carpeta",
        ficha: "https://drive.google.com/ficha",
      }),
    );
    const serializado = JSON.stringify(resumen);
    expect(serializado).not.toContain("capas_privadas");
    expect(serializado).not.toContain("abc123");
    expect(serializado).not.toContain("maggasukha@ejemplo");
    expect(serializado).not.toContain("ssh://");
    expect(resumen.enlaces.drive).toBe("https://drive.google.com/carpeta");
    expect(resumen.enlaces.ficha).toBe("https://drive.google.com/ficha");
    expect(resumen.etapaActual).toBeNull();
  });
});

describe("agruparPorCategoria", () => {
  it("deja todas las categorías presentes y reparte los casos", () => {
    const resumenes = [
      limpiarCaso(caso({ id: "1", categoria: "peliculas" })),
      limpiarCaso(caso({ id: "2", categoria: "redes" })),
    ];
    const grupos = agruparPorCategoria(resumenes);
    expect(Object.keys(grupos).sort()).toEqual([...CATEGORIAS].sort());
    expect(grupos.peliculas.map((c) => c.id)).toEqual(["1"]);
    expect(grupos.redes.map((c) => c.id)).toEqual(["2"]);
    expect(grupos.alcance).toEqual([]);
  });

  it("vacioPorCategoria devuelve listas vacías para todas", () => {
    const vacio = vacioPorCategoria();
    expect(Object.keys(vacio)).toHaveLength(CATEGORIAS.length);
    expect(Object.values(vacio).every((lista) => lista.length === 0)).toBe(true);
  });
});

describe("resolverIndiceCapa (local-first)", () => {
  it("si la neurona responde, usa su índice y no avisa", async () => {
    const indice = await resolverIndiceCapa({
      leerNeurona: async () => ({
        version: 2,
        actualizado: "2026-12-06T10:00:00.000Z",
        casos: [caso({ rutaMaggabox: "/privado", sha256: "secreto" })],
      }),
      enlacesDrive: { peliculas: "https://drive.google.com/peliculas" },
    });
    expect(indice.origen).toBe("neurona");
    expect(indice.aviso).toBeNull();
    expect(indice.actualizado).toBe("2026-12-06T10:00:00.000Z");
    expect(indice.casos).toHaveLength(1);
    expect(indice.porCategoria.peliculas).toHaveLength(1);
    expect(JSON.stringify(indice)).not.toContain("/privado");
    expect(JSON.stringify(indice)).not.toContain("secreto");
  });

  it("si la neurona no responde, deja solo los enlaces de Drive", async () => {
    const enlaces = { peliculas: "https://drive.google.com/peliculas" };
    const indice = await resolverIndiceCapa({
      leerNeurona: async () => {
        throw new Error("sin conexión");
      },
      enlacesDrive: enlaces,
    });
    expect(indice.origen).toBe("drive");
    expect(indice.casos).toEqual([]);
    expect(indice.actualizado).toBeNull();
    expect(indice.enlacesDrive).toEqual(enlaces);
    expect(indice.aviso).toBe(AVISO_SIN_NEURONA);
  });

  it("también cae a Drive si la neurona devuelve nada o una lista vacía", async () => {
    for (const respuesta of [null, { casos: [] }, { casos: "roto" }]) {
      const indice = await resolverIndiceCapa({ leerNeurona: async () => respuesta });
      expect(indice.origen).toBe("drive");
      expect(indice.aviso).toBe(AVISO_SIN_NEURONA);
    }
  });

  it("descarta casos malformados sin romper el resto", async () => {
    const indice = await resolverIndiceCapa({
      leerNeurona: async () => ({
        casos: [{ id: "sin-nombre" }, { id: "6", nombre: "#6 · Ensayo", categoria: "peliculas" }],
      }),
    });
    expect(indice.origen).toBe("neurona");
    expect(indice.casos.map((c) => c.id)).toEqual(["6"]);
  });
});
