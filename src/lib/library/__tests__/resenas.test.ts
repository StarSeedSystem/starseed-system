import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mediaPorVersion, mediaTotal, resenasDe, miResena, type ResenaPlana } from "../resenas";
import { getResenas, setRating, AUTOR_LOCAL, RATINGS_KEY } from "../ratings";

const INSTALLED_KEY = "starseed.library.installed.v1";

function montarAlmacen(): Map<string, string> {
  const datos = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, v),
      removeItem: (k: string) => void datos.delete(k),
    },
    dispatchEvent: () => true,
  });
  return datos;
}

function instalar(datos: Map<string, string>, id: string, version: string): void {
  datos.set(INSTALLED_KEY, JSON.stringify({ [id]: { installedAt: 1, version, kind: "app" } }));
}

const mockResenas: ResenaPlana[] = [
  { paqueteId: "p1", version: "1.0.0", estrellas: 5, texto: "Genial", autor: "a1", fecha: 1000 },
  { paqueteId: "p1", version: "1.0.0", estrellas: 4, texto: "Bien", autor: "a2", fecha: 1001 },
  { paqueteId: "p1", version: "1.1.0", estrellas: 3, texto: "Ok", autor: "a1", fecha: 1002 },
];

describe("resenas.ts · funciones puras", () => {
  it("mediaPorVersion calcula la media y devuelve null sin reseñas", () => {
    expect(mediaPorVersion(mockResenas, "p1", "1.0.0")).toBe(4.5);
    expect(mediaPorVersion(mockResenas, "p1", "1.1.0")).toBe(3);
    expect(mediaPorVersion(mockResenas, "p1", "2.0.0")).toBeNull();
  });

  it("mediaTotal calcula la media global y null sin reseñas", () => {
    expect(mediaTotal(mockResenas, "p1")).toBe(4);
    expect(mediaTotal(mockResenas, "p2")).toBeNull();
  });

  it("resenasDe filtra por paquete y, si se pide, por versión", () => {
    expect(resenasDe(mockResenas, "p1", "1.0.0")).toHaveLength(2);
    expect(resenasDe(mockResenas, "p1")).toHaveLength(3);
    expect(resenasDe(mockResenas, "p2")).toHaveLength(0);
  });

  it("miResena encuentra la reseña del autor en esa versión", () => {
    expect(miResena(mockResenas, "p1", "1.0.0", "a1")?.estrellas).toBe(5);
    expect(miResena(mockResenas, "p1", "1.0.0", "a3")).toBeUndefined();
  });
});

describe("ratings.ts · la estrella local es la reseña de la versión instalada", () => {
  let datos: Map<string, string>;

  beforeEach(() => {
    datos = montarAlmacen();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("migra sin pérdida la valoración antigua a la versión instalada", () => {
    instalar(datos, "p1", "1.0.0");
    datos.set(RATINGS_KEY, JSON.stringify({ p1: { stars: 4, ratedAt: 1234 } }));

    const [resena] = getResenas();
    expect(resena).toMatchObject({
      paqueteId: "p1",
      version: "1.0.0",
      estrellas: 4,
      fecha: 1234,
      autor: AUTOR_LOCAL,
    });
    expect(JSON.parse(datos.get(RATINGS_KEY) as string).p1.version).toBe("1.0.0");
  });

  it("setRating guarda tu reseña de la versión instalada con su texto", () => {
    instalar(datos, "p2", "2.0.0");
    setRating("p2", 5, "Funciona muy bien");

    const [resena] = getResenas();
    expect(resena.version).toBe("2.0.0");
    expect(resena.estrellas).toBe(5);
    expect(resena.texto).toBe("Funciona muy bien");
  });
});
