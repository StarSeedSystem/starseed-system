// Pruebas de la ficha de consentimiento para instalar un modelo local (CNS1202).
// Módulo puro: sin red, sin disco, sin vi.mock. describe/it/expect de vitest
// porque `globals` está en false en este repo.
import { describe, expect, it } from "vitest";
import {
  MARGEN_DISCO_DEFECTO_BYTES,
  fichaConsentimiento,
  formatearTamano,
  huellaValida,
  type AparatoLocal,
  type ModeloOfrecido,
} from "../ficha-consentimiento-modelo";

const GIB = 1_073_741_824;

const modelo: ModeloOfrecido = {
  id: "bitnet-2b",
  nombre: "BitNet b1.58 2B",
  bytes: 5_990_000_000,
  huellaSha256: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
  ramMinimaBytes: 2 * GIB,
  licencia: "MIT",
};

const aparato: AparatoLocal = {
  discoLibreBytes: 120 * GIB,
  ramLibreBytes: 6 * GIB,
};

describe("formatearTamano", () => {
  it("en B sin decimales", () => {
    expect(formatearTamano(0)).toBe("0 B");
    expect(formatearTamano(512)).toBe("512 B");
    expect(formatearTamano(1023)).toBe("1023 B");
  });

  it("en KB y MB con coma decimal", () => {
    expect(formatearTamano(1024)).toBe("1,00 KB");
    expect(formatearTamano(1536)).toBe("1,50 KB");
    expect(formatearTamano(1_500_000)).toBe("1,43 MB");
    expect(formatearTamano(5 * 1024 * 1024)).toBe("5,00 MB");
  });

  it("en GB con dos decimales", () => {
    expect(formatearTamano(GIB)).toBe("1,00 GB");
    expect(formatearTamano(5_990_000_000)).toBe("5,58 GB");
  });

  it("lanza Error con negativos o valores no finitos", () => {
    expect(() => formatearTamano(-1)).toThrow(Error);
    expect(() => formatearTamano(Number.NaN)).toThrow(Error);
    expect(() => formatearTamano(Number.POSITIVE_INFINITY)).toThrow(Error);
  });
});

describe("huellaValida", () => {
  it("acepta 64 caracteres hexadecimales en minúscula", () => {
    expect(huellaValida("a".repeat(64))).toBe(true);
    expect(huellaValida("0123456789abcdef".repeat(4))).toBe(true);
    expect(huellaValida(modelo.huellaSha256)).toBe(true);
  });

  it("rechaza mayúsculas, longitudes mal y caracteres ajenos al hex", () => {
    expect(huellaValida("A".repeat(64))).toBe(false);
    expect(huellaValida("a".repeat(63))).toBe(false);
    expect(huellaValida("a".repeat(65))).toBe(false);
    expect(huellaValida("g".repeat(64))).toBe(false);
    expect(huellaValida("")).toBe(false);
    expect(huellaValida("a1b2c3d4e5f6…")).toBe(false);
  });
});

describe("fichaConsentimiento", () => {
  it("caso que cabe: sin motivos, con tamaño visible y huella corta", () => {
    const ficha = fichaConsentimiento(modelo, aparato);
    expect(ficha.puedeInstalar).toBe(true);
    expect(ficha.motivos).toEqual([]);
    expect(ficha.tamanoVisible).toBe("5,58 GB");
    expect(ficha.huellaCorta).toBe("a1b2c3d4e5f6…");
    expect(ficha.texto).toContain(modelo.nombre);
    expect(ficha.texto).toContain("5,58 GB");
    expect(ficha.texto).toContain("MIT");
  });

  it("sin disco: respeta el margen de seguridad", () => {
    const justo: AparatoLocal = {
      ...aparato,
      discoLibreBytes: modelo.bytes + MARGEN_DISCO_DEFECTO_BYTES,
    };
    expect(fichaConsentimiento(modelo, justo).motivos).toEqual([]);
    const corto: AparatoLocal = {
      ...aparato,
      discoLibreBytes: modelo.bytes + MARGEN_DISCO_DEFECTO_BYTES - 1,
    };
    const ficha = fichaConsentimiento(modelo, corto);
    expect(ficha.puedeInstalar).toBe(false);
    expect(ficha.motivos).toEqual(["no cabe en el disco"]);
  });

  it("margen personalizado: sin margen, cabe justo en el disco", () => {
    const justo: AparatoLocal = {
      discoLibreBytes: 6_000_000_000,
      ramLibreBytes: aparato.ramLibreBytes,
    };
    expect(fichaConsentimiento(modelo, justo, 0).motivos).toEqual([]);
    expect(fichaConsentimiento(modelo, justo).motivos).toEqual(["no cabe en el disco"]);
  });

  it("sin RAM: memoria insuficiente para ejecutarlo", () => {
    const corto: AparatoLocal = { ...aparato, ramLibreBytes: modelo.ramMinimaBytes - 1 };
    const ficha = fichaConsentimiento(modelo, corto);
    expect(ficha.puedeInstalar).toBe(false);
    expect(ficha.motivos).toEqual(["memoria insuficiente para ejecutarlo"]);
  });

  it("varios motivos a la vez, en el orden fijado", () => {
    const ficha = fichaConsentimiento(
      { ...modelo, huellaSha256: "NO-ES-UNA-HUELLA" },
      { discoLibreBytes: 0, ramLibreBytes: 0 },
    );
    expect(ficha.puedeInstalar).toBe(false);
    expect(ficha.motivos).toEqual([
      "huella no válida",
      "no cabe en el disco",
      "memoria insuficiente para ejecutarlo",
    ]);
  });

  it("el texto contiene el tamaño visible y el por qué", () => {
    const ficha = fichaConsentimiento(modelo, { discoLibreBytes: 0, ramLibreBytes: 0 });
    expect(ficha.texto).toContain("5,58 GB");
    expect(ficha.texto).toContain("no cabe en el disco");
    expect(ficha.texto).toContain("memoria insuficiente para ejecutarlo");
  });
});
