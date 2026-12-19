import { describe, expect, it } from "vitest";
import { ColaSubtitulos, partirSubtitulo } from "../subtitulos-vivos";

describe("subtitulos vivos", () => {
  it("parte subtítulos correctamente", () => {
    expect(partirSubtitulo("Hola mundo", 42)).toEqual(["Hola mundo"]);
  });

  it("parte texto largo en 2 líneas con ...", () => {
    const texto = "Hola mundo esta es una prueba muy larga que debe ser cortada en dos partes maximo";
    const lineas = partirSubtitulo(texto, 20);
    expect(lineas.length).toBeLessThanOrEqual(2);
    if (lineas.length === 2) {
      expect(lineas[1].includes("…")).toBe(true);
    }
  });

  it("acepta fragmentos y muestra parciales", () => {
    const cola = new ColaSubtitulos(async (t) => `Trad: ${t}`);
    cola.alFragmento({ id: 1, texto: "Hola", final: false, t: 100 });
    expect(cola.visibles()[0].estado).toBe("parcial");
    expect(cola.visibles()[0].original).toBe("Hola");
  });

  it("muestra subtítulos ordenados por id ascendente", () => {
    const cola = new ColaSubtitulos(async (t) => `Trad: ${t}`);
    cola.alFragmento({ id: 10, texto: "Décimo", final: true, t: 10 });
    cola.alFragmento({ id: 5, texto: "Quinto", final: true, t: 20 });
    cola.alFragmento({ id: 15, texto: "Quince", final: true, t: 30 });
    const visibles = cola.visibles();
    expect(visibles[0].id).toBe(5);
    expect(visibles[1].id).toBe(10);
    expect(visibles[2].id).toBe(15);
  });
});