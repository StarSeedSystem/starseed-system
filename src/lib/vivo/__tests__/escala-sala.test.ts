import { describe, it, expect } from "vitest";
import { modoDeSala, asignarRoles, darLaPalabra, levantarMano, manosLevantadas, textoModo } from "../escala-sala";

describe("modoDeSala", () => {
  it("debe retornar reunion para n <= 8", () => {
    expect(modoDeSala(8)).toBe("reunion");
    expect(modoDeSala(1)).toBe("reunion");
  });

  it("debe retornar evento para n > 8", () => {
    expect(modoDeSala(9)).toBe("evento");
  });
});

describe("asignarRoles en modo evento", () => {
  it("asigna al anfitrión y hasta 4 hablantes en evento", () => {
    const ps = Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, rol: "mira" as const, conVideo: false }));
    const result = asignarRoles(ps, "0");
    const hablantes = result.filter(p => p.rol === "habla");
    expect(hablantes.length).toBe(4);
    expect(hablantes.find(p => p.id === "0")).toBeDefined();
  });
});

describe("darLaPalabra", () => {
  it("desplaza al hablante más antiguo si ya hay 4", () => {
    const ps = [
      { id: "anfi", rol: "habla" as const, conVideo: true },
      { id: "1", rol: "habla" as const, conVideo: true },
      { id: "2", rol: "habla" as const, conVideo: true },
      { id: "3", rol: "habla" as const, conVideo: true },
      { id: "4", rol: "mira" as const, conVideo: false },
    ];
    const { ps: result, cedeA } = darLaPalabra(ps, "4", "anfi");
    expect(cedeA).toBe("1"); // El primero en la lista tras anfi
    expect(result.find(p => p.id === "1")?.rol).toBe("mira");
    expect(result.find(p => p.id === "4")?.rol).toBe("habla");
  });
});

describe("levantarMano", () => {
  it("registra el tiempo de levantar la mano", () => {
    const ps = [{ id: "1", rol: "mira" as const, conVideo: false }];
    const now = Date.now();
    const result = levantarMano(ps, "1", now);
    expect(result[0].levantoMano).toBe(now);
  });
});

describe("manosLevantadas", () => {
  it("ordena por tiempo", () => {
    const ps = [
      { id: "1", rol: "mira" as const, conVideo: false, levantoMano: 100 },
      { id: "2", rol: "mira" as const, conVideo: false, levantoMano: 50 },
    ];
    expect(manosLevantadas(ps)).toEqual(["2", "1"]);
  });
});

describe("textoModo", () => {
  it("genera texto correcto", () => {
    expect(textoModo(6)).toBe("Reunión de 6.");
    expect(textoModo(10)).toBe("Evento: hablan 4, el resto mira.");
  });
});
