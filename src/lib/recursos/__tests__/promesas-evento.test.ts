import { describe, it, expect } from "vitest";
import {
  type Promesa,
  capacidadEfectiva,
  oyentesCubiertos,
  veredictoEvento,
  bitrateSugerido,
  resumenPromesas,
} from "../promesas-evento";

const ahora = 1_700_000_000_000;

const promesa = (
  neuronaId: string,
  subidaKbps: number,
  hasta: number,
  fiable = 1,
): Promesa => ({ neuronaId, subidaKbps, hasta, fiable });

describe("promesas-evento", () => {
  describe("capacidadEfectiva", () => {
    it("suma subidaKbps × fiable de promesas vigentes", () => {
      const ps = [
        promesa("n1", 1000, ahora + 1000, 1),
        promesa("n2", 2000, ahora + 1000, 0.5),
        promesa("n3", 3000, ahora - 1000, 1),
      ];
      const r = capacidadEfectiva(ps, ahora);
      expect(r.totalKbps).toBe(2000);
      expect(r.promesasVigentes).toBe(2);
    });

    it("recorta cada subidaKbps a 50_000", () => {
      const ps = [promesa("n1", 100_000, ahora + 1000, 1)];
      const r = capacidadEfectiva(ps, ahora);
      expect(r.totalKbps).toBe(50_000);
    });

    it("descarta subidaKbps no finitos y negativos", () => {
      const ps = [
        promesa("n1", NaN, ahora + 1000, 1),
        promesa("n2", Infinity, ahora + 1000, 1),
        promesa("n3", -500, ahora + 1000, 1),
        promesa("n4", 1000, ahora + 1000, 1),
      ];
      const r = capacidadEfectiva(ps, ahora);
      expect(r.totalKbps).toBe(1000);
      expect(r.promesasVigentes).toBe(1);
    });

    it("promesas vencidas no cuentan", () => {
      const ps = [promesa("n1", 1000, ahora - 1000, 1)];
      const r = capacidadEfectiva(ps, ahora);
      expect(r.totalKbps).toBe(0);
      expect(r.promesasVigentes).toBe(0);
    });

    it("fiable 0.5 reduce a la mitad", () => {
      const ps = [promesa("n1", 1000, ahora + 1000, 0.5)];
      const r = capacidadEfectiva(ps, ahora);
      expect(r.totalKbps).toBe(500);
    });
  });

  describe("oyentesCubiertos", () => {
    it("calcula floor(totalKbps * margen / bitrateKbps)", () => {
      expect(oyentesCubiertos(1000, 100, 0.7)).toBe(7);
      expect(oyentesCubiertos(1000, 300, 0.7)).toBe(2);
    });

    it("devuelve 0 si bitrate ≤ 0", () => {
      expect(oyentesCubiertos(1000, 0, 0.7)).toBe(0);
      expect(oyentesCubiertos(1000, -100, 0.7)).toBe(0);
    });

    it("devuelve 0 si totalKbps es 0", () => {
      expect(oyentesCubiertos(0, 100, 0.7)).toBe(0);
    });

    it("margen por defecto 0.7", () => {
      expect(oyentesCubiertos(1000, 100)).toBe(7);
    });
  });

  describe("veredictoEvento", () => {
    it("suficiente true cuando alcanza", () => {
      const ps = [promesa("n1", 1000, ahora + 1000, 1)];
      const v = veredictoEvento(ps, ahora, 5, 100);
      expect(v.suficiente).toBe(true);
      expect(v.cubiertos).toBe(7);
      expect(v.faltan).toBe(0);
      expect(v.mensaje).toBe("Alcanza.");
    });

    it("suficiente false cuando no alcanza", () => {
      const ps = [promesa("n1", 1000, ahora + 1000, 1)];
      const v = veredictoEvento(ps, ahora, 10, 100);
      expect(v.suficiente).toBe(false);
      expect(v.cubiertos).toBe(7);
      expect(v.faltan).toBe(3);
      expect(v.mensaje).toBe("Alcanza para 7 oyentes; faltan 3. Pide a más neuronas que prometan subida.");
    });

    it("cero promesas → suficiente false y cubiertos 0", () => {
      const v = veredictoEvento([], ahora, 10, 100);
      expect(v.suficiente).toBe(false);
      expect(v.cubiertos).toBe(0);
      expect(v.faltan).toBe(10);
      expect(v.mensaje).toBe("Alcanza para 0 oyentes; faltan 10. Pide a más neuronas que prometan subida.");
    });

    it("usa fiable para reducir capacidad", () => {
      const ps = [promesa("n1", 1000, ahora + 1000, 0.5)];
      const v = veredictoEvento(ps, ahora, 4, 100);
      expect(v.suficiente).toBe(false);
      expect(v.cubiertos).toBe(3);
    });
  });

  describe("bitrateSugerido", () => {
    it("elige el mayor bitrate que permite cubrir esperados", () => {
      const ps = [
        promesa("n1", 50_000, ahora + 1000, 1),
        promesa("n2", 50_000, ahora + 1000, 1),
        promesa("n3", 50_000, ahora + 1000, 1),
      ];
      expect(bitrateSugerido(ps, ahora, 50, [300, 800, 1500, 3000])).toBe(1500);
    });

    it("null si ninguno permite cubrir esperados", () => {
      const ps = [promesa("n1", 1000, ahora + 1000, 1)];
      expect(bitrateSugerido(ps, ahora, 50, [300, 800, 1500, 3000])).toBeNull();
    });

    it("opciones por defecto [300, 800, 1500, 3000]", () => {
      const ps = [
        promesa("n1", 50_000, ahora + 1000, 1),
        promesa("n2", 50_000, ahora + 1000, 1),
        promesa("n3", 50_000, ahora + 1000, 1),
      ];
      expect(bitrateSugerido(ps, ahora, 50)).toBe(1500);
    });
  });

  describe("resumenPromesas", () => {
    it("cuenta neuronas y mayor subidaKbps entre vigentes", () => {
      const ps = [
        promesa("n1", 1000, ahora + 1000, 1),
        promesa("n2", 5000, ahora + 1000, 1),
        promesa("n3", 2000, ahora - 1000, 1),
      ];
      const r = resumenPromesas(ps, ahora);
      expect(r.neuronas).toBe(2);
      expect(r.mayorKbps).toBe(5000);
    });

    it("vacios si no hay promesas vigentes", () => {
      const r = resumenPromesas([], ahora);
      expect(r.neuronas).toBe(0);
      expect(r.mayorKbps).toBe(0);
    });
  });
});