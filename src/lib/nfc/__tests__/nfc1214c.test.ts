import { describe, it, expect } from "vitest";
import { 
  puntoDeEncuentro, 
  puntosVisibles, 
  fusionarPuntos,
  type PosicionExacta,
  type PuntoEncuentro
} from "../ubicacion-encuentro";
import type { RegistroEncuentro } from "../encuentros";

describe("ubicacion-encuentro", () => {
  const registroBase: RegistroEncuentro = {
    id: "test-id",
    neuronaId: "n1",
    relacion: "cuenta_nueva",
    via: "nfc",
    en: 1000000,
    automaticas: [],
    ofrecidas: [],
    hechas: [],
    ubicacion: "publica",
  };

  const posBase: PosicionExacta = { lat: 10, lon: 20, en: 1000000 };

  it("debe crear punto de encuentro", () => {
    const res = puntoDeEncuentro(registroBase, posBase, "recibido");
    expect(res).toBeDefined();
    expect(res?.id).toBe("test-id:recibido");
    expect(res?.lat).toBe(10);
  });

  it("debe devolver null si ubicacion es no", () => {
    const r = { ...registroBase, ubicacion: "no" } as RegistroEncuentro;
    expect(puntoDeEncuentro(r, posBase, "recibido")).toBeNull();
  });

  it("debe devolver null si posicion antigua (>120s)", () => {
    const p = { ...posBase, en: 1000000 - 130000 };
    expect(puntoDeEncuentro(registroBase, p, "recibido")).toBeNull();
  });

  it("debe devolver null si coordenadas inválidas", () => {
    expect(puntoDeEncuentro(registroBase, { lat: 91, lon: 0, en: 1000000 }, "recibido")).toBeNull();
    expect(puntoDeEncuentro(registroBase, { lat: 0, lon: 181, en: 1000000 }, "recibido")).toBeNull();
  });

  it("puntosVisibles filtra correctamente", () => {
    const p1: PuntoEncuentro = { id: "1", visibilidad: "privada", neuronaId: "n1", lat: 0, lon: 0, en: 0, via: "nfc", origen: "medida" };
    const p2: PuntoEncuentro = { id: "2", visibilidad: "publica", neuronaId: "n2", lat: 0, lon: 0, en: 0, via: "nfc", origen: "medida" };
    const pts = [p1, p2];
    expect(puntosVisibles(pts, "yo")).toHaveLength(2);
    expect(puntosVisibles(pts, "otro")).toHaveLength(1);
    expect(puntosVisibles(pts, "otro")[0].id).toBe("2");
  });

  it("fusionarPuntos mantiene orden y recorta", () => {
    const p1: PuntoEncuentro = { id: "1", en: 100, neuronaId: "", lat: 0, lon: 0, via: "nfc", visibilidad: "publica", origen: "medida" };
    const p2: PuntoEncuentro = { id: "2", en: 200, neuronaId: "", lat: 0, lon: 0, via: "nfc", visibilidad: "publica", origen: "medida" };
    const p3: PuntoEncuentro = { id: "1", en: 150, neuronaId: "", lat: 0, lon: 0, via: "nfc", visibilidad: "publica", origen: "medida" };
    
    const res = fusionarPuntos([p1], [p2, p3], 1);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("2");
  });
});
