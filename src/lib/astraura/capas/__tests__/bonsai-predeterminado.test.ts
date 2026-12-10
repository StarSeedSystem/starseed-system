import { describe, it, expect } from "vitest";
import { leerCatalogo, candidatosDe, usable, type EntradaCapa } from "../catalogo";
import catalogoCrudo from "../../../../../config/capas-astraura.json";

// Bonsai como modelo local principal (BON1201B parte 2): el 27B queda solo
// SUGERIDO para el servidor con ≥10 GB libres; lo instalable por defecto es
// lo «recomendado»/«respaldo» con SHA verificado (consentimiento y tamaño:
// nadie descarga 7,67 GB en silencio). Nada toca red ni disco.
type EntradaConNotas = EntradaCapa & {
  archivo?: string;
  nota?: string;
  sustituida_por?: string;
  verificado?: string | null;
};

const catalogo = leerCatalogo(catalogoCrudo);
const buscar = (id: string): EntradaConNotas =>
  catalogo.capas.find((e) => e.id === id) as EntradaConNotas;

describe("Ternary Bonsai 2.5 27B: solo sugerido, nunca instalable por defecto", () => {
  it("la variante GGUF existe como sugerida para servidor y no es usable", () => {
    const e = buscar("ternary-bonsai2.5-27b");
    expect(e.capa).toBe("profunda");
    expect(e.version).toContain("2.5");
    expect(e.estado).toBe("sugerido");
    expect(e.sha256).toBe("por-verificar");
    expect(e.medios).toEqual(["servidor"]);
    expect(usable(e)).toBe(false);
    expect(e.ram_min_mb).toBeGreaterThanOrEqual(8192);
    expect(e.disco_mb).toBeGreaterThan(5000);
  });

  it("la nota declara los dos tamaños: Q2_0 7,67 GB (CPU) y PTQ1_0 5,99 GB (Metal/CUDA)", () => {
    const e = buscar("ternary-bonsai2.5-27b");
    expect(e.nota).toContain("Q2_0 7,67 GB");
    expect(e.nota).toContain("PTQ1_0 5,99 GB");
    expect(e.nota).toContain("SUGERIDO");
  });

  it("la variante MLX 2-bit también es sugerida y no usable", () => {
    const e = buscar("ternary-bonsai2.5-27b-mlx");
    expect(e.estado).toBe("sugerido");
    expect(e.formato).toBe("mlx");
    expect(e.runtime).toBe("mlx");
    expect(e.medios).toEqual(["servidor"]);
    expect(usable(e)).toBe(false);
  });

  it("la 2-27B antigua quedó sustituida por la 2.5 y fuera de uso", () => {
    const e = buscar("ternary-bonsai2-27b");
    expect(e.estado).toBe("sustituida");
    expect(e.sustituida_por).toBe("ternary-bonsai2.5-27b");
    expect(usable(e)).toBe(false);
  });
});

describe("Bonsai instalada por defecto: solo lo recomendado con SHA", () => {
  it("el predeterminado palabra es Ternary Bonsai 4B (recomendado, usable)", () => {
    const e = buscar("ternary-bonsai-4b");
    expect(e.capa).toBe("palabra");
    expect(e.estado).toBe("recomendado");
    expect(e.disco_mb).toBeLessThanOrEqual(1024);
    expect(usable(e)).toBe(true);
    expect(e.medios).toContain("nativo");
  });

  it("razón por defecto: Ternary Bonsai 8B recomendado; BitNet queda como opción", () => {
    expect(buscar("ternary-bonsai-8b").estado).toBe("recomendado");
    expect(usable(buscar("ternary-bonsai-8b"))).toBe(true);
    // BitNet y Laya/Needle siguen en el catálogo como opciones, no como sustitutos.
    const bitnet = buscar("bitnet-b1.58-2b-4t");
    expect(bitnet.capa).toBe("razon");
    expect(usable(bitnet)).toBe(true);
    const reflejo = buscar("needle3-reflejo");
    expect(reflejo.capa).toBe("reflejo");
    expect(reflejo.medios).toEqual(expect.arrayContaining(["web", "pwa"]));
  });

  it("ninguna Bonsai sugerida o en banco aparece como instalable por defecto", () => {
    for (const id of ["ternary-bonsai2.5-27b", "ternary-bonsai2.5-27b-mlx"]) {
      expect(buscar(id).estado).toBe("sugerido");
      expect(usable(buscar(id))).toBe(false);
    }
    for (const id of ["ternary-bonsai2-2b", "ternary-bonsai2-4b", "ternary-bonsai2-9b"]) {
      expect(buscar(id).estado).toBe("en-banco");
      expect(usable(buscar(id))).toBe(false);
      expect(buscar(id).verificado).toBe("2026-10-25");
    }
  });

  it("web/PWA: la Bonsai 1.7B ONNX es recomendado usable; el 27B no corre en web", () => {
    const onnx = buscar("ternary-bonsai-1.7b-onnx");
    expect(onnx.formato).toBe("onnx");
    expect(onnx.estado).toBe("recomendado");
    expect(usable(onnx)).toBe(true);
    expect(onnx.medios).toEqual(expect.arrayContaining(["web", "pwa"]));
    expect(buscar("ternary-bonsai2.5-27b").medios).not.toContain("web");
    expect(buscar("ternary-bonsai2.5-27b").medios).not.toContain("pwa");
  });
});

describe("candidatosDe por medio: 27B fuera de palabra/razón y solo en servidor", () => {
  it("palabra en nativo ordena la 4B primera y deja la 1.7B como ligera", () => {
    const ids = candidatosDe(catalogo, "palabra", "nativo").map((e) => e.id);
    expect(ids[0]).toBe("ternary-bonsai-4b");
    expect(ids).toContain("ternary-bonsai-1.7b");
    expect(ids).not.toContain("ternary-bonsai2.5-27b");
  });

  it("profunda en servidor: lo instalable por defecto es solo lo usable (la 1-bit), nunca la sugerida", () => {
    const lista = candidatosDe(catalogo, "profunda", "servidor");
    // candidatosDe no filtra por estado; instalable por defecto = usable() sobre esos candidatos.
    const instalables = lista.filter((e) => usable(e)).map((e) => e.id);
    expect(instalables).toContain("bonsai-1bit-27b");
    expect(instalables).not.toContain("ternary-bonsai2.5-27b");
    expect(instalables).not.toContain("ternary-bonsai2.5-27b-mlx");
    expect(instalables).not.toContain("ternary-bonsai2-27b");
    expect(usable(buscar("bonsai-1bit-27b"))).toBe(true);
  });

  it("en web no hay profunda instalable: el servidor es el único sitio del 27B", () => {
    expect(candidatosDe(catalogo, "profunda", "web")).toEqual([]);
    expect(candidatosDe(catalogo, "profunda", "pwa")).toEqual([]);
  });
});
