import { describe, it, expect } from "vitest";
import {
  fichaConsentimiento,
  formatearTamano,
  huellaValida,
  type AparatoLocal,
  type ModeloOfrecido,
} from "@/lib/astraura/ficha-consentimiento-modelo";

// Huella SHA-256 de ejemplo: 64 caracteres hexadecimales en minúscula.
const HUELLA = "0123456789abcdef".repeat(4);

const modelo = (cambios: Partial<ModeloOfrecido> = {}): ModeloOfrecido => ({
  id: "bitnet-b1.58-2b",
  nombre: "BitNet b1.58 2B",
  bytes: 5_990_000_000,
  huellaSha256: HUELLA,
  ramMinimaBytes: 2_147_483_648,
  licencia: "MIT",
  ...cambios,
});

const aparato = (cambios: Partial<AparatoLocal> = {}): AparatoLocal => ({
  discoLibreBytes: 100_000_000_000,
  ramLibreBytes: 8_589_934_592,
  ...cambios,
});

describe("formatearTamano", () => {
  it("muestra los bytes sin decimales", () => {
    expect(formatearTamano(0)).toBe("0 B");
    expect(formatearTamano(1023)).toBe("1023 B");
  });

  it("usa coma decimal en KB y MB", () => {
    expect(formatearTamano(1024)).toBe("1,00 KB");
    expect(formatearTamano(1_500_000)).toBe("1,43 MB");
  });

  it("da los gigabytes con dos decimales", () => {
    expect(formatearTamano(5_990_000_000)).toBe("5,58 GB");
    expect(formatearTamano(1_073_741_824)).toBe("1,00 GB");
  });

  it("rechaza valores negativos o no finitos", () => {
    expect(() => formatearTamano(-1)).toThrow(Error);
    expect(() => formatearTamano(Number.NaN)).toThrow(Error);
    expect(() => formatearTamano(Number.POSITIVE_INFINITY)).toThrow(Error);
  });
});

describe("huellaValida", () => {
  it("acepta 64 caracteres hexadecimales en minúscula", () => {
    expect(huellaValida(HUELLA)).toBe(true);
    expect(huellaValida("a".repeat(64))).toBe(true);
  });

  it("rechaza mayúsculas, 63 caracteres y lo que no es hexadecimal", () => {
    expect(huellaValida(HUELLA.toUpperCase())).toBe(false);
    expect(huellaValida(HUELLA.slice(1))).toBe(false);
    expect(huellaValida(`g${"a".repeat(63)}`)).toBe(false);
    expect(huellaValida("")).toBe(false);
  });
});

describe("fichaConsentimiento", () => {
  it("permite instalar cuando todo cabe", () => {
    const f = fichaConsentimiento(modelo(), aparato());
    expect(f.puedeInstalar).toBe(true);
    expect(f.motivos).toEqual([]);
    expect(f.huellaCorta).toBe(`${HUELLA.slice(0, 12)}…`);
    expect(f.tamanoVisible).toBe("5,58 GB");
  });

  it("no cabe en el disco y respeta el margen", () => {
    const justo = fichaConsentimiento(
      modelo(),
      aparato({ discoLibreBytes: 5_990_000_000 + 1_073_741_824 }),
    );
    expect(justo.puedeInstalar).toBe(true);
    const fallo = fichaConsentimiento(
      modelo(),
      aparato({ discoLibreBytes: 5_990_000_000 + 1_073_741_824 - 1 }),
    );
    expect(fallo.puedeInstalar).toBe(false);
    expect(fallo.motivos).toEqual(["no cabe en el disco"]);
  });

  it("avisa de memoria insuficiente para ejecutarlo", () => {
    const f = fichaConsentimiento(
      modelo({ ramMinimaBytes: 9_000_000_000 }),
      aparato(),
    );
    expect(f.puedeInstalar).toBe(false);
    expect(f.motivos).toEqual(["memoria insuficiente para ejecutarlo"]);
  });

  it("reúne varios motivos en el orden fijado", () => {
    const f = fichaConsentimiento(
      modelo({ huellaSha256: "XYZ", ramMinimaBytes: 99_000_000_000 }),
      aparato({ discoLibreBytes: 1_000_000 }),
    );
    expect(f.motivos).toEqual([
      "huella no válida",
      "no cabe en el disco",
      "memoria insuficiente para ejecutarlo",
    ]);
  });

  it("el texto nombra el tamaño visible, el modelo y la licencia", () => {
    const f = fichaConsentimiento(modelo(), aparato());
    expect(f.texto).toContain("5,58 GB");
    expect(f.texto).toContain("BitNet b1.58 2B");
    expect(f.texto).toContain("MIT");
  });

  it("el texto explica por qué no se puede instalar", () => {
    const f = fichaConsentimiento(modelo(), aparato({ discoLibreBytes: 1_000_000 }));
    expect(f.puedeInstalar).toBe(false);
    expect(f.texto).toContain("no cabe en el disco");
  });
});
