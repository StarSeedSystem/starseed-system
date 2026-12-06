import { describe, it, expect } from "vitest";
import {
  generarDirecciones,
  programarOrdenes,
  duracionTotalSeg,
  validarCalendario,
  type DireccionControl,
  type OrdenProgramada,
} from "../calendario-ordenes-control";

describe("calendario-ordenes-control", () => {
  describe("generarDirecciones", () => {
    it("devuelve 12 direcciones para 4 neuronas sin origen igual a destino", () => {
      const neuronas = ["A", "B", "C", "D"];
      const direcciones = generarDirecciones(neuronas);
      expect(direcciones).toHaveLength(12);
      for (const d of direcciones) {
        expect(d.origen).not.toBe(d.destino);
      }
    });

    it("ignora nombres repetidos y vacíos después de trim", () => {
      const neuronas = ["A", "  ", "B", "A", "C", "", "D"];
      const direcciones = generarDirecciones(neuronas);
      expect(direcciones).toHaveLength(12);
    });

    it("ordena por origen y luego por destino según posición en la entrada", () => {
      const neuronas = ["C", "A", "B"];
      const direcciones = generarDirecciones(neuronas);
      expect(direcciones.map((d) => `${d.origen}->${d.destino}`)).toEqual([
        "C->A",
        "C->B",
        "A->C",
        "A->B",
        "B->C",
        "B->A",
      ]);
    });

    it("devuelve array vacío para lista vacía o con solo vacíos", () => {
      expect(generarDirecciones([])).toEqual([]);
      expect(generarDirecciones(["", "  "])).toEqual([]);
    });

    it("devuelve array vacío para una sola neurona", () => {
      expect(generarDirecciones(["A"])).toEqual([]);
    });
  });

  describe("programarOrdenes", () => {
    it("programa 12 órdenes con separación por defecto de 65s e inicio 0", () => {
      const direcciones: DireccionControl[] = [
        { origen: "A", destino: "B" },
        { origen: "A", destino: "C" },
        { origen: "A", destino: "D" },
        { origen: "B", destino: "A" },
        { origen: "B", destino: "C" },
        { origen: "B", destino: "D" },
        { origen: "C", destino: "A" },
        { origen: "C", destino: "B" },
        { origen: "C", destino: "D" },
        { origen: "D", destino: "A" },
        { origen: "D", destino: "B" },
        { origen: "D", destino: "C" },
      ];
      const ordenes = programarOrdenes(direcciones);
      expect(ordenes).toHaveLength(12);
      expect(ordenes[0].inicioSeg).toBe(0);
      expect(ordenes[11].inicioSeg).toBe(715);
      for (let i = 0; i < 12; i++) {
        expect(ordenes[i].indice).toBe(i);
        expect(ordenes[i].inicioSeg).toBe(i * 65);
      }
    });

    it("respeta separación y inicio personalizados", () => {
      const direcciones: DireccionControl[] = [
        { origen: "A", destino: "B" },
        { origen: "B", destino: "A" },
      ];
      const ordenes = programarOrdenes(direcciones, { separacionSeg: 100, inicioSeg: 10 });
      expect(ordenes[0].inicioSeg).toBe(10);
      expect(ordenes[1].inicioSeg).toBe(110);
    });

    it("lanza error si separación es menor que 65", () => {
      const direcciones: DireccionControl[] = [{ origen: "A", destino: "B" }];
      expect(() => programarOrdenes(direcciones, { separacionSeg: 30 })).toThrow(
        /separación.*menor.*65/i
      );
    });

    it("lanza error si separación no es un número finito", () => {
      const direcciones: DireccionControl[] = [{ origen: "A", destino: "B" }];
      expect(() => programarOrdenes(direcciones, { separacionSeg: NaN })).toThrow(
        /separación.*número finito/i
      );
      expect(() => programarOrdenes(direcciones, { separacionSeg: Infinity })).toThrow(
        /separación.*número finito/i
      );
    });

    it("lanza error si inicio es negativo", () => {
      const direcciones: DireccionControl[] = [{ origen: "A", destino: "B" }];
      expect(() => programarOrdenes(direcciones, { inicioSeg: -1 })).toThrow(
        /inicio.*negativo/i
      );
    });

    it("devuelve array vacío para direcciones vacías", () => {
      expect(programarOrdenes([])).toEqual([]);
    });
  });

  describe("duracionTotalSeg", () => {
    it("devuelve 715 para 12 órdenes con separación por defecto", () => {
      const direcciones: DireccionControl[] = [
        { origen: "A", destino: "B" },
        { origen: "A", destino: "C" },
        { origen: "A", destino: "D" },
        { origen: "B", destino: "A" },
        { origen: "B", destino: "C" },
        { origen: "B", destino: "D" },
        { origen: "C", destino: "A" },
        { origen: "C", destino: "B" },
        { origen: "C", destino: "D" },
        { origen: "D", destino: "A" },
        { origen: "D", destino: "B" },
        { origen: "D", destino: "C" },
      ];
      const ordenes = programarOrdenes(direcciones);
      expect(duracionTotalSeg(ordenes)).toBe(715);
    });

    it("devuelve 0 para lista vacía", () => {
      expect(duracionTotalSeg([])).toBe(0);
    });

    it("devuelve 0 para una sola orden", () => {
      const ordenes: OrdenProgramada[] = [
        { indice: 0, origen: "A", destino: "B", inicioSeg: 100 },
      ];
      expect(duracionTotalSeg(ordenes)).toBe(0);
    });
  });

  describe("validarCalendario", () => {
    it("valida un calendario correcto", () => {
      const direcciones: DireccionControl[] = [
        { origen: "A", destino: "B" },
        { origen: "B", destino: "A" },
      ];
      const ordenes = programarOrdenes(direcciones);
      const resultado = validarCalendario(ordenes);
      expect(resultado.valido).toBe(true);
      expect(resultado.problemas).toHaveLength(0);
    });

    it("detecta separación menor que el mínimo", () => {
      const ordenes: OrdenProgramada[] = [
        { indice: 0, origen: "A", destino: "B", inicioSeg: 0 },
        { indice: 1, origen: "B", destino: "A", inicioSeg: 10 },
      ];
      const resultado = validarCalendario(ordenes, 65);
      expect(resultado.valido).toBe(false);
      expect(resultado.problemas.some((p) => p.includes("separación"))).toBe(true);
    });

    it("detecta índice que salta", () => {
      const ordenes: OrdenProgramada[] = [
        { indice: 0, origen: "A", destino: "B", inicioSeg: 0 },
        { indice: 2, origen: "B", destino: "A", inicioSeg: 65 },
      ];
      const resultado = validarCalendario(ordenes);
      expect(resultado.valido).toBe(false);
      expect(resultado.problemas.some((p) => p.includes("índice"))).toBe(true);
    });

    it("detecta dirección repetida (mismo origen y destino)", () => {
      const ordenes: OrdenProgramada[] = [
        { indice: 0, origen: "A", destino: "B", inicioSeg: 0 },
        { indice: 1, origen: "A", destino: "B", inicioSeg: 65 },
      ];
      const resultado = validarCalendario(ordenes);
      expect(resultado.valido).toBe(false);
      expect(resultado.problemas.some((p) => p.includes("dirección repetida") || p.includes("repetida"))).toBe(
        true
      );
    });

    it("devuelve válido para lista vacía", () => {
      const resultado = validarCalendario([]);
      expect(resultado.valido).toBe(true);
      expect(resultado.problemas).toHaveLength(0);
    });
  });
});