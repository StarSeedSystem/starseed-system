import { describe, expect, it } from "vitest";
import { claveComentarios, claveResena, estadisticas, filaAResena, filasAComentarios } from "../resenas-nube";

const fila = (owner_id: string, key: string, value: unknown) => ({ owner_id, key, value, updated_at: "2027-01-02T00:00:00Z" });

describe("reseñas públicas", () => {
  it("el autor sale de la fila, no de lo que diga el contenido", () => {
    const r = filaAResena(fila("beto", claveResena("app", "1.0"), { estrellas: 4, texto: " Bien ", autorId: "ana", autorLabel: "Ana" }), "app", { beto: "Beto" });
    expect(r).toMatchObject({ autorId: "beto", autorLabel: "Beto", estrellas: 4, texto: "Bien", version: "1.0" });
  });
  it("descarta otro paquete, estrellas imposibles y textos vacíos", () => {
    expect(filaAResena(fila("b", claveResena("app2", "1"), { estrellas: 4, texto: "x" }), "app")).toBeNull();
    for (const v of [{ estrellas: 9, texto: "x" }, { estrellas: 0, texto: "x" }, { estrellas: 3, texto: " " }, null, "x"]) {
      expect(filaAResena(fila("b", claveResena("app", "1"), v), "app")).toBeNull();
    }
  });
  it("media y distribución", () => {
    const l = [5, 4, 4].map((e, i) => filaAResena(fila(`u${i}`, claveResena("app", "1"), { estrellas: e, texto: "x" }), "app")!);
    expect(estadisticas(l, "1")).toMatchObject({ total: 3, media: 4.3, distribucion: { 4: 2, 5: 1 } });
    expect(estadisticas([], "1").media).toBe(0);
  });
  it("comentarios de varias personas, en orden y con ids que no chocan", () => {
    const k = claveComentarios("app", "1");
    const c = filasAComentarios([
      fila("ana", k, { comentarios: [{ id: "1", body: "segundo", createdAt: "2027-01-02T10:00:00Z" }, { id: "2", body: "" }] }),
      fila("beto", k, { comentarios: [{ id: "1", body: "primero", createdAt: "2027-01-02T09:00:00Z" }] }),
    ]);
    expect(c.map((x) => [x.id, x.body])).toEqual([["beto:1", "primero"], ["ana:1", "segundo"]]);
  });
});
