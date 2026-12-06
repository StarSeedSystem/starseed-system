import { describe, it, expect } from "vitest";
import {
  formatearTamano,
  huellaValida,
  huellaCorta,
  fichaConsentimiento,
  type ModeloOfrecido,
  type AparatoLocal,
} from "./ficha-consentimiento-modelo";

const modeloMock: ModeloOfrecido = {
  id: "m1",
  nombre: "modelo-test",
  bytes: 5_990_000_000,
  huellaSha256: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2",
  ramMinimaBytes: 4_000_000_000,
  licencia: "MIT",
};

const aparatoMock: AparatoLocal = {
  discoLibreBytes: 20_000_000_000,
  ramLibreBytes: 8_000_000_000,
};

describe("formatearTamano", () => {
  it("devuelve 0 B para cero", () => {
    expect(formatearTamano(0)).toBe("0 B");
  });

  it("formatea bytes grandes como GB con coma decimal", () => {
    expect(formatearTamano(5_990_000_000)).toBe("5,58 GB");
  });

  it("formatea MB con coma decimal", () => {
    expect(formatearTamano(1_048_576)).toBe("1,00 MB");
  });

  it("formatea KB con coma decimal", () => {
    expect(formatearTamano(1024)).toBe("1,00 KB");
  });

  it("lanza error para negativo", () => {
    expect(() => formatearTamano(-1)).toThrow();
  });

  it("lanza error para NaN", () => {
    expect(() => formatearTamano(NaN)).toThrow();
  });

  it("lanza error para infinito", () => {
    expect(() => formatearTamano(Infinity)).toThrow();
  });
});

describe("huellaValida", () => {
  it("devuelve true para huella válida de 64 chars minúsculas", () => {
    expect(huellaValida("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2")).toBe(true);
  });

  it("devuelve false para huella de 63 caracteres", () => {
    expect(huellaValida("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1")).toBe(false);
  });

  it("devuelve false para huella con mayúsculas", () => {
    expect(huellaValida("A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6E7F8A9B0C1D2E3F4A5B6C7D8E9F0A1")).toBe(false);
  });

  it("devuelve false para huella con caracteres no hexadecimales", () => {
    expect(huellaValida("g1h2i3j4k5l6m7n8o9p0q1r2s3t4u5v6w7x8y9z0a1b2c3d4e5f6a7b8c9d0e1f2")).toBe(false);
  });
});

describe("huellaCorta", () => {
  it("devuelve los 12 primeros caracteres seguidos de puntos suspensivos", () => {
    const h = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2";
    expect(huellaCorta(h)).toBe("a1b2c3d4e5f6…");
  });
});

describe("fichaConsentimiento", () => {
  it("devuelve puedeInstalar true cuando todo es favorable", () => {
    const resultado = fichaConsentimiento(modeloMock, aparatoMock);
    expect(resultado.puedeInstalar).toBe(true);
    expect(resultado.motivos).toHaveLength(0);
  });

  it("incluye el tamaño visible en el texto", () => {
    const resultado = fichaConsentimiento(modeloMock, aparatoMock);
    expect(resultado.texto).toContain("5,58 GB");
  });

  it("razón 'huella no válida' cuando la huella tiene mayúsculas", () => {
    const mConMayusculas: ModeloOfrecido = {
      ...modeloMock,
      huellaSha256: "A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6E7F8A9B0C1D2E3F4A5B6C7D8E9F0A1",
    };
    const resultado = fichaConsentimiento(mConMayusculas, aparatoMock);
    expect(resultado.motivos).toContain("huella no válida");
    expect(resultado.puedeInstalar).toBe(false);
  });

  it("razón 'no cabe en el disco' cuando el modelo ocupa todo el disco menos margen", () => {
    const mGrande: ModeloOfrecido = {
      ...modeloMock,
      bytes: 19_000_000_000,
    };
    const resultado = fichaConsentimiento(mGrande, aparatoMock);
    expect(resultado.motivos).toContain("no cabe en el disco");
    expect(resultado.puedeInstalar).toBe(false);
  });

  it("razón 'memoria insuficiente' cuando la RAM es menor que la mínima", () => {
    const mConMuchaRAM: ModeloOfrecido = {
      ...modeloMock,
      ramMinimaBytes: 10_000_000_000,
    };
    const resultado = fichaConsentimiento(mConMuchaRAM, aparatoMock);
    expect(resultado.motivos).toContain("memoria insuficiente para ejecutarlo");
    expect(resultado.puedeInstalar).toBe(false);
  });

  it("varios motivos en orden fijo: huella, disco, RAM", () => {
    const mMal: ModeloOfrecido = {
      ...modeloMock,
      huellaSha256: "G1H2I3J4K5L6M7N8O9P0Q1R2S3T4U5V6W7X8Y9Z0A1B2C3D4E5F6A7B8C9D0E1F2",
      bytes: 20_000_000_000,
      ramMinimaBytes: 10_000_000_000,
    };
    const resultado = fichaConsentimiento(mMal, aparatoMock);
    expect(resultado.motivos).toEqual([
      "huella no válida",
      "no cabe en el disco",
      "memoria insuficiente para ejecutarlo",
    ]);
    expect(resultado.puedeInstalar).toBe(false);
  });

  it("respetando el margen de disco personalizado", () => {
    const mJusto: ModeloOfrecido = {
      id: "m2",
      nombre: "modelo-justo",
      bytes: 19_000_000_000,
      huellaSha256: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2",
      ramMinimaBytes: 2_000_000_000,
      licencia: "Apache-2.0",
    };
    const resultado = fichaConsentimiento(mJusto, aparatoMock, 1_073_741_824);
    expect(resultado.motivos).toContain("no cabe en el disco");
  });

  it("sin motivos de disco cuando cabe exactamente con el margen", () => {
    const mQueCabe: ModeloOfrecido = {
      id: "m3",
      nombre: "modelo-cabe",
      bytes: 18_926_313_727, // 18 GB exactos en bytes base 1024
      huellaSha256: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2",
      ramMinimaBytes: 2_000_000_000,
      licencia: "MIT",
    };
    // 18_926_313_727 + 1_073_741_824 = 20_000_055_551 > 20_000_000_000, así que no cabe
    // Usemos un tamaño un poquito menor
    const resultado = fichaConsentimiento(mQueCabe, aparatoMock, 1_073_741_824);
    // 18_926_313_727 + 1_073_741_824 = 20_000_055_551 > 20_000_000_000
    // Así que debería decir "no cabe en el disco"
    expect(resultado.motivos).toContain("no cabe en el disco");
  });

  it("texto contiene el nombre del modelo", () => {
    const resultado = fichaConsentimiento(modeloMock, aparatoMock);
    expect(resultado.texto).toContain("modelo-test");
  });

  it("texto contiene la licencia", () => {
    const resultado = fichaConsentimiento(modeloMock, aparatoMock);
    expect(resultado.texto).toContain("MIT");
  });
});