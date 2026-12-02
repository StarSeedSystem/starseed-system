import { describe, it, expect } from "vitest";

// Función pura extraída para pruebas
export function obtenerModeloBonsai(ramMb: number, esServidor: boolean, esWeb: boolean): string {
  if (esWeb) return "ternary-bonsai-1.7b-onnx";
  if (esServidor && ramMb >= 10 * 1024) return "ternary-bonsai2.5-27b";
  if (ramMb >= 4 * 1024) return "ternary-bonsai2-9b";
  return "ternary-bonsai2-2b";
}

describe("bonsai-predeterminado", () => {
  it("debería sugerir Ternary Bonsai 2.5 27B para servidores con >= 10GB de RAM", () => {
    expect(obtenerModeloBonsai(12 * 1024, true, false)).toBe("ternary-bonsai2.5-27b");
  });

  it("debería sugerir Bonsai 2 9B para computadoras con 4-10GB", () => {
    expect(obtenerModeloBonsai(8 * 1024, false, false)).toBe("ternary-bonsai2-9b");
  });
  
  it("debería sugerir 2B para dispositivos pequeños (<4GB)", () => {
    expect(obtenerModeloBonsai(2 * 1024, false, false)).toBe("ternary-bonsai2-2b");
  });

  it("debería sugerir 1.7B ONNX para web", () => {
    expect(obtenerModeloBonsai(8 * 1024, false, true)).toBe("ternary-bonsai-1.7b-onnx");
  });
});
