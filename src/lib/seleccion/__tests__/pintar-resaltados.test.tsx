import { describe, expect, it, beforeEach, vi } from "vitest";
import { pintarResaltados, borrarResaltados } from "../pintar-resaltados";
import type { Resaltado } from "../resaltados";

interface MockHighlight {
  ranges: Range[];
  add(range: Range): void;
  delete(range: Range): void;
  clear(): void;
  [Symbol.iterator](): Iterator<Range>;
}

class MockCSSHighlights extends Map<string, MockHighlight> {
  set(key: string, value: MockHighlight): this {
    return super.set(key, value);
  }
}

function crearMockHighlight(): MockHighlight {
  const ranges: Range[] = [];
  return {
    ranges,
    add(range: Range) {
      ranges.push(range);
    },
    delete(range: Range) {
      const idx = ranges.indexOf(range);
      if (idx >= 0) ranges.splice(idx, 1);
    },
    clear() {
      ranges.length = 0;
    },
    *[Symbol.iterator]() {
      for (const r of ranges) yield r;
    },
  };
}

function configurarCSSHighlightsMock(): MockCSSHighlights {
  const mockHighlights = new MockCSSHighlights();
  (globalThis as any).CSS = {
    highlights: mockHighlights,
  };
  (globalThis as any).Highlight = class Highlight {
    ranges: Range[] = [];
    add(range: Range) { this.ranges.push(range); }
    delete(range: Range) { const i = this.ranges.indexOf(range); if (i >= 0) this.ranges.splice(i, 1); }
    clear() { this.ranges.length = 0; }
    *[Symbol.iterator]() { for (const r of this.ranges) yield r; }
  };
  return mockHighlights;
}

function limpiarCSSHighlightsMock(): void {
  delete (globalThis as any).CSS;
  delete (globalThis as any).Highlight;
}

function crearDocumento(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, "text/html");
}

function crearResaltado(overrides: Partial<Resaltado> = {}): Resaltado {
  return {
    id: "test-1",
    texto: "texto resaltado",
    antes: "contexto antes",
    despues: "contexto despues",
    color: "amarillo",
    t: Date.now(),
    ...overrides,
  };
}

describe("pintarResaltados", () => {
  beforeEach(() => {
    limpiarCSSHighlightsMock();
    vi.useFakeTimers();
  });

  it("devuelve 0 si CSS.highlights no existe", () => {
    const doc = crearDocumento("<body><p>texto resaltado</p></body>");
    const resaltados = [crearResaltado()];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
  });

  it("devuelve 0 si Highlight no existe", () => {
    (globalThis as any).CSS = { highlights: new Map() };
    delete (globalThis as any).Highlight;
    const doc = crearDocumento("<body><p>texto resaltado</p></body>");
    const resaltados = [crearResaltado()];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
  });

  it("devuelve 1 y registra el rango si el texto existe", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>texto resaltado aquí</p></body>");
    const resaltados = [crearResaltado({ texto: "resaltado" })];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight).toBeDefined();
    expect(highlight?.ranges).toHaveLength(1);
    expect(highlight?.ranges[0]?.toString()).toBe("resaltado");
  });

  it("devuelve 0 si el texto no está en la página", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>otro texto</p></body>");
    const resaltados = [crearResaltado({ texto: "inexistente" })];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight?.ranges).toHaveLength(0);
  });

  it("usa antes/despues para desempatar si el texto aparece varias veces", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>antes uno texto despues uno antes dos texto despues dos</p></body>");
    const resaltados = [crearResaltado({ texto: "texto", antes: "antes dos", despues: "despues dos" })];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight?.ranges[0]?.toString()).toBe("texto");
  });

  it("ignora nodos SCRIPT, STYLE, TEXTAREA e INPUT", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento(`
      <body>
        <script>texto resaltado</script>
        <style>texto resaltado</style>
        <textarea>texto resaltado</textarea>
        <input value="texto resaltado">
        <p>texto resaltado visible</p>
      </body>
    `);
    const resaltados = [crearResaltado({ texto: "texto resaltado" })];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight?.ranges[0]?.toString()).toBe("texto resaltado");
  });

  it("ignora elementos con data-aurora-exclude", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento(`
      <body>
        <div data-aurora-exclude><p>texto resaltado</p></div>
        <p>texto resaltado visible</p>
      </body>
    `);
    const resaltados = [crearResaltado({ texto: "texto resaltado" })];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
  });

  it("inyecta <style id=\"starseed-resaltados-css\"> una sola vez al llamar dos veces", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>texto resaltado</p></body>");
    const resaltados = [crearResaltado({ texto: "resaltado" })];
    
    pintarResaltados(doc, resaltados);
    pintarResaltados(doc, resaltados);
    
    const estilos = doc.querySelectorAll("#starseed-resaltados-css");
    expect(estilos).toHaveLength(1);
    const css = estilos[0]?.textContent ?? "";
    expect(css).toContain("::highlight(starseed-resaltado-amarillo)");
    expect(css).toContain("background");
  });

  it("maneja múltiples colores distintos", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>amarillo verde azul rosa</p></body>");
    const resaltados: Resaltado[] = [
      crearResaltado({ id: "1", texto: "amarillo", color: "amarillo" }),
      crearResaltado({ id: "2", texto: "verde", color: "verde" }),
      crearResaltado({ id: "3", texto: "azul", color: "azul" }),
      crearResaltado({ id: "4", texto: "rosa", color: "rosa" }),
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(4);
    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(1);
    expect(mockHighlights.get("starseed-resaltado-verde")?.ranges).toHaveLength(1);
    expect(mockHighlights.get("starseed-resaltado-azul")?.ranges).toHaveLength(1);
    expect(mockHighlights.get("starseed-resaltado-rosa")?.ranges).toHaveLength(1);
  });
});

describe("borrarResaltados", () => {
  beforeEach(() => {
    limpiarCSSHighlightsMock();
  });

  it("vacía las entradas de highlights y quita el <style>", () => {
    const mockHighlights = configurarCSSHighlightsMock();
    const doc = crearDocumento("<body><p>texto resaltado</p></body>");
    const resaltados = [crearResaltado({ texto: "resaltado" })];
    
    pintarResaltados(doc, resaltados);
    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(1);
    expect(doc.querySelector("#starseed-resaltados-css")).toBeTruthy();
    
    borrarResaltados(doc);
    
    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(0);
    expect(doc.querySelector("#starseed-resaltados-css")).toBeNull();
  });

  it("no falla si no hay highlights ni style", () => {
    const doc = crearDocumento("<body><p>texto</p></body>");
    expect(() => borrarResaltados(doc)).not.toThrow();
  });
});