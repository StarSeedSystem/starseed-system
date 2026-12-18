import { describe, expect, it } from "vitest";
import { regionesPorPais } from "../persistencia-ui";

describe("regionesPorPais — deducción de país y regiones", () => {
  it("deduce MX a partir de zona horaria America/Mexico_City", () => {
  const r = regionesPorPais("America/Mexico_City");
  expect(r.regionLora).toBe("US");
  expect(r.regionWifi).toBe("US");
  expect(r.conocida).toBe(true);
});

  it("deduce US a partir de America/New_York", () => {
  const r = regionesPorPais("America/New_York");
  expect(r.regionLora).toBe("US");
  expect(r.regionWifi).toBe("US");
  expect(r.conocida).toBe(true);
});

  it("deduce EU a partir de Europe/Madrid", () => {
  const r = regionesPorPais("Europe/Madrid");
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
  expect(r.conocida).toBe(true);
});

  it("deduce EU a partir de Europe/Berlin", () => {
  const r = regionesPorPais("Europe/Berlin");
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
  expect(r.conocida).toBe(true);
});

  it("deduce JP a partir de Asia/Tokyo", () => {
  const r = regionesPorPais("Asia/Tokyo");
  expect(r.regionLora).toBe("JP");
  expect(r.regionWifi).toBe("JP");
  expect(r.conocida).toBe(true);
});

  it("sin zona horaria conocida: Europa con aviso", () => {
  const r = regionesPorPais(undefined);
  expect(r.conocida).toBe(false);
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
});

  it("zona horaria desconocida: Europa con aviso", () => {
  const r = regionesPorPais("Mars/Olympus");
  expect(r.conocida).toBe(false);
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
});

  it("CA (Canadá) → US", () => {
  const r = regionesPorPais("America/Toronto");
  expect(r.regionLora).toBe("US");
  expect(r.regionWifi).toBe("US");
  expect(r.conocida).toBe(true);
});

  it("país ISO-3166 directo: MX → US, ES → EU, JP → JP", () => {
  expect(regionesPorPais("MX")).toEqual({ regionLora: "US", regionWifi: "US", conocida: true });
  expect(regionesPorPais("ES")).toEqual({ regionLora: "EU_868", regionWifi: "EU", conocida: true });
  expect(regionesPorPais("JP")).toEqual({ regionLora: "JP", regionWifi: "JP", conocida: true });
});

  it("país UE por ISO-3166: DE → EU", () => {
  const r = regionesPorPais("DE");
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
  expect(r.conocida).toBe(true);
});

  it("país no UE ni US/JP/MX/JP: queda sin país", () => {
  const r = regionesPorPais("BR");
  expect(r.conocida).toBe(false);
  expect(r.regionLora).toBe("EU_868");
  expect(r.regionWifi).toBe("EU");
});
});
