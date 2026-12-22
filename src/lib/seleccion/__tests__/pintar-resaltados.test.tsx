import { describe, expect, it, beforeEach, vi } from "vitest";
import { Resaltado } from "../resaltados";

interface MockHighlight {
  ranges: Range[];
  add: (range: Range) => void;
  clear: () => void;
  delete: (range: Range) => void;
  has: (range: Range) => boolean;
  forEach: (callback: (range: Range) => void) => void;
  [Symbol.iterator]: () => Iterator<Range>;
}

class MockHighlightImpl implements MockHighlight {
  ranges: Range[] = [];
  add(range: Range): void {
    this.ranges.push(range);
  }
  clear(): void {
    this.ranges = [];
  }
  delete(range: Range): boolean {
    const idx = this.ranges.indexOf(range);
    if (idx >= 0) {
      this.ranges.splice(idx, 1);
      return true;
    }
    return false;
  }
  has(range: Range): boolean {
    return this.ranges.includes(range);
  }
  forEach(callback: (range: Range) => void): void {
    this.ranges.forEach(callback);
  }
  *[Symbol.iterator](): Iterator<Range> {
    for (const r of this.ranges) yield r;
  }
}

const originalCSS = globalThis.CSS;

function setupMockCSS(): Map<string, MockHighlight> {
  const highlights = new Map<string, MockHighlight>();
  const Highlight = vi.fn(() => new MockHighlightImpl());
  (globalThis as any).CSS = {
    highlights,
    Highlight,
  };
  return highlights;
}

function restoreCSS(): void {
  globalThis.CSS = originalCSS;
}

function crearDocumento(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, "text/html");
}

describe("pintarResaltados", () => {
  beforeEach(() => {
    restoreCSS();
    vi.resetModules();
  });

  it("devuelve 0 si CSS.highlights no existe", async () => {
    delete (globalThis as any).CSS;
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
  });

  it("devuelve 0 si el texto no está en la página", async () => {
    setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "texto inexistente", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
  });

  it("pinta un resaltado cuando el texto existe y devuelve 1", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = highlights.get("starseed-resaltado-amarillo");
    expect(highlight).toBeDefined();
    expect(highlight!.ranges).toHaveLength(1);
    expect(highlight!.ranges[0]?.toString()).toBe("Hola");
  });

  it("no toca textarea ni input", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><textarea>Hola</textarea><input value=\"Hola\" /><p>Hola</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = highlights.get("starseed-resaltado-amarillo");
    expect(highlight!.ranges[0]?.toString()).toBe("Hola");
  });

  it("ignora elementos con data-aurora-exclude", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><div data-aurora-exclude>Hola</div><p>Hola</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = highlights.get("starseed-resaltado-amarillo");
    expect(highlight!.ranges[0]?.toString()).toBe("Hola");
  });

  it("ignora texto dentro de descendiente de data-aurora-exclude", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><div data-aurora-exclude><span>Hola</span></div></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(0);
  });

  it("usa antes/despues para desempatar cuando el texto aparece varias veces", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo Hola</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "mundo ", despues: "", color: "amarillo", t: 1 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(1);
    const highlight = highlights.get("starseed-resaltado-amarillo");
    expect(highlight!.ranges[0]?.toString()).toBe("Hola");
  });

  it("inyecta un solo <style id=\"starseed-resaltados-css\"> al llamar dos veces", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    pintarResaltados(doc, resaltados);
    pintarResaltados(doc, resaltados);
    const styles = doc.querySelectorAll('style[id="starseed-resaltados-css"]');
    expect(styles.length).toBe(1);
  });

  it("pinta múltiples colores en sus respectivas entradas", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola verde azul</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
      { id: "2", texto: "verde", antes: "", despues: "", color: "verde", t: 2 },
      { id: "3", texto: "azul", antes: "", despues: "", color: "azul", t: 3 },
    ];
    const resultado = pintarResaltados(doc, resaltados);
    expect(resultado).toBe(3);
    expect(highlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(1);
    expect(highlights.get("starseed-resaltado-verde")?.ranges).toHaveLength(1);
    expect(highlights.get("starseed-resaltado-azul")?.ranges).toHaveLength(1);
  });

  it("el style contiene reglas ::highlight para cada color", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
    ];
    pintarResaltados(doc, resaltados);
    const style = doc.querySelector('style[id="starseed-resaltados-css"]');
    expect(style).toBeDefined();
    expect(style?.textContent).toContain("::highlight(starseed-resaltado-amarillo)");
    expect(style?.textContent).toContain("background-color");
  });
});

describe("borrarResaltados", () => {
  beforeEach(() => {
    restoreCSS();
    vi.resetModules();
  });

  it("limpia las entradas de CSS.highlights y quita el style", async () => {
    const highlights = setupMockCSS();
    const { pintarResaltados, borrarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Hola", antes: "", despues: "", color: "amarillo", t: 1 },
      { id: "2", texto: "mundo", antes: "", despues: "", color: "verde", t: 2 },
    ];
    pintarResaltados(doc, resaltados);
    expect(highlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(1);
    expect(highlights.get("starseed-resaltado-verde")?.ranges).toHaveLength(1);
    const styleAntes = doc.querySelector('style[id="starseed-resaltados-css"]');
    expect(styleAntes).toBeDefined();

    borrarResaltados(doc);

    expect(highlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(0);
    expect(highlights.get("starseed-resaltado-verde")?.ranges).toHaveLength(0);
    const styleDespues = doc.querySelector('style[id="starseed-resaltados-css"]');
    expect(styleDespues).toBeNull();
  });

  it("no falla si CSS.highlights no existe", async () => {
    delete (globalThis as any).CSS;
    const { borrarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola</p></body>");
    expect(() => borrarResaltados(doc)).not.toThrow();
  });

  it("no falla si no hay style ni highlights", async () => {
    setupMockCSS();
    const { borrarResaltados } = await import("../pintar-resaltados");
    const doc = crearDocumento("<body><p>Hola</p></body>");
    expect(() => borrarResaltados(doc)).not.toThrow();
  });
});