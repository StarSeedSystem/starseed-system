import { describe, it, expect } from "vitest";
import { decidirRefraccion, mapaDeBordes, type SenalesRefraccion } from "../cristal-refraccion";

const capaz: SenalesRefraccion = {
  activo: true,
  soportado: true,
  movimiento: "completo",
  transparenciaReducida: false,
  memoriaGb: 8,
};

const svgDe = (uri: string) => decodeURIComponent(uri.slice(uri.indexOf(",") + 1));

describe("decidirRefraccion", () => {
  it("refracta solo si la persona la enciende y el aparato puede", () => {
    expect(decidirRefraccion(capaz)).toBe(true);
    expect(decidirRefraccion({ ...capaz, activo: false })).toBe(false);
  });

  it("deja el cristal de siempre sin soporte", () => {
    expect(decidirRefraccion({ ...capaz, soportado: false })).toBe(false);
  });

  it("respeta «reducir movimiento», «reducir transparencia» y los equipos en modo ahorro", () => {
    expect(decidirRefraccion({ ...capaz, movimiento: "minimo" })).toBe(false);
    expect(decidirRefraccion({ ...capaz, movimiento: "suave" })).toBe(false);
    expect(decidirRefraccion({ ...capaz, transparenciaReducida: true })).toBe(false);
  });

  it("deja el cristal de siempre con 4 GB o menos", () => {
    expect(decidirRefraccion({ ...capaz, memoriaGb: 4 })).toBe(false);
    expect(decidirRefraccion({ ...capaz, memoriaGb: undefined })).toBe(true);
  });
});

describe("mapaDeBordes", () => {
  it("genera un mapa del tamaño del panel con el centro neutro", () => {
    const svg = svgDe(mapaDeBordes(300, 200, 20, 16));
    expect(svg).toContain('width="300" height="200"');
    expect(svg).toContain('x="20" y="20" width="260" height="160" rx="16" fill="#800080"');
  });

  it("no produce medidas negativas en un panel más pequeño que el borde", () => {
    const svg = svgDe(mapaDeBordes(30, 10, 20, 0));
    expect(svg).toContain('x="5" y="5" width="20" height="0"');
    expect(svg).not.toMatch(/="-/);
  });
});
