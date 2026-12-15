// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { pintarResaltados, borrarResaltados } from "../pintar-resaltados";
import type { Resaltado } from "../resaltados";

interface MockHighlight {
  ranges: Range[];
  add: (range: Range) => void;
  clear: () => void;
  [Symbol.iterator]: () => Iterator<Range>;
}

function crearMockCSSHighlights(): Map<string, MockHighlight> {
  const mapa = new Map<string, MockHighlight>();
  return mapa;
}

function configurarCSSHighlights(mapa: Map<string, MockHighlight>) {
  const OriginalCSS = global.CSS;
  global.CSS = {
    ...OriginalCSS,
    highlights: mapa,
  } as any;
  global.Highlight = class Highlight {
    ranges: Range[] = [];
    add(range: Range) {
      this.ranges.push(range);
    }
    clear() {
      this.ranges = [];
    }
    *[Symbol.iterator]() {
      yield* this.ranges;
    }
  } as any;
  return () => {
    global.CSS = OriginalCSS;
    delete (global as any).Highlight;
  };
}

function crearDocumento(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, "text/html");
}

describe("pintarResaltados", () => {
  let restaurarCSS: () => void;
  let mockHighlights: Map<string, MockHighlight>;

  beforeEach(() => {
    mockHighlights = crearMockCSSHighlights();
    restaurarCSS = configurarCSSHighlights(mockHighlights);
  });

  afterEach(() => {
    restaurarCSS();
    vi.restoreAllMocks();
  });

  it("devuelve 1 y registra el Range cuando el texto existe en la página", () => {
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "mundo", antes: "Hola ", despues: "", color: "amarillo", t: 1000 },
    ];

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight).toBeDefined();
    expect(highlight?.ranges).toHaveLength(1);
    expect(highlight?.ranges[0]?.toString()).toBe("mundo");
  });

  it("devuelve 0 cuando el texto no está en la página", () => {
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "noexiste", antes: "", despues: "", color: "amarillo", t: 1000 },
    ];

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(0);
    expect(mockHighlights.size).toBe(0);
  });

  it("devuelve 0 sin lanzar error cuando CSS.highlights no existe", () => {
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "mundo", antes: "Hola ", despues: "", color: "amarillo", t: 1000 },
    ];

    delete (global as any).CSS;
    delete (global as any).Highlight;

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(0);
  });

  it("ignora nodos dentro de SCRIPT, STYLE, TEXTAREA e INPUT", () => {
    const doc = crearDocumento(
      "<body>" +
        "<script>var texto = 'secreto';</script>" +
        "<style>.clase { contenido: 'oculto'; }</style>" +
        "<textarea>texto en textarea</textarea>" +
        "<input value='texto en input' />" +
        "<p>texto visible</p>" +
        "</body>",
    );
    const resaltados: Resaltado[] = [
      { id: "1", texto: "secreto", antes: "", despues: "", color: "amarillo", t: 1000 },
      { id: "2", texto: "oculto", antes: "", despues: "", color: "verde", t: 1001 },
      { id: "3", texto: "texto en textarea", antes: "", despues: "", color: "azul", t: 1002 },
      { id: "4", texto: "texto en input", antes: "", despues: "", color: "rosa", t: 1003 },
      { id: "5", texto: "visible", antes: "texto ", despues: "", color: "amarillo", t: 1004 },
    ];

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-amarillo");
    expect(highlight?.ranges[0]?.toString()).toBe("visible");
  });

  it("ignora elementos con data-aurora-exclude", () => {
    const doc = crearDocumento(
      "<body>" +
        "<div data-aurora-exclude>texto excluido</div>" +
        "<p>texto normal</p>" +
        "</body>",
    );
    const resaltados: Resaltado[] = [
      { id: "1", texto: "excluido", antes: "texto ", despues: "", color: "amarillo", t: 1000 },
      { id: "2", texto: "normal", antes: "texto ", despues: "", color: "verde", t: 1001 },
    ];

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(1);
    const highlight = mockHighlights.get("starseed-resaltado-verde");
    expect(highlight?.ranges[0]?.toString()).toBe("normal");
  });

  it("usa antes/despues para desempatar cuando el texto aparece varias veces", () => {
    const doc = crearDocumento("<body><p>Hola mundo, adiós mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "mundo", antes: "Hola ", despues: ",", color: "amarillo", t: 1000 },
      { id: "2", texto: "mundo", antes: "adiós ", despues: "", color: "verde", t: 1001 },
    ];

    const resultado = pintarResaltados(doc, resaltados);

    expect(resultado).toBe(2);
    const amarillo = mockHighlights.get("starseed-resaltado-amarillo");
    const verde = mockHighlights.get("starseed-resaltado-verde");
    expect(amarillo?.ranges[0]?.toString()).toBe("mundo");
    expect(verde?.ranges[0]?.toString()).toBe("mundo");
  });

  it("inyecta el <style> una sola vez al llamar dos veces", () => {
    const doc = crearDocumento("<body><p>Primero</p><p>Segundo</p></body>");
    const resaltados1: Resaltado[] = [{ id: "1", texto: "Primero", antes: "", despues: "", color: "amarillo", t: 1000 }];
    const resaltados2: Resaltado[] = [{ id: "2", texto: "Segundo", antes: "", despues: "", color: "verde", t: 1001 }];

    pintarResaltados(doc, resaltados1);
    pintarResaltados(doc, resaltados2);

    const estilos = doc.querySelectorAll("style#starseed-resaltados-css");
    expect(estilos.length).toBe(1);
    const estilo = estilos[0]?.textContent ?? "";
    expect(estilo).toContain("::highlight(starseed-resaltado-amarillo)");
    expect(estilo).toContain("::highlight(starseed-resaltado-verde)");
  });

  it("pinta varios colores distintos", () => {
    const doc = crearDocumento("<body><p>Amarillo verde azul rosa</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Amarillo", antes: "", despues: " ", color: "amarillo", t: 1000 },
      { id: "2", texto: "verde", antes: "Amarillo ", despues: " ", color: "verde", t: 1001 },
      { id: "3", texto: "azul", antes: "verde ", despues: " ", color: "azul", t: 1002 },
      { id: "4", texto: "rosa", antes: "azul ", despues: "", color: "rosa", t: 1003 },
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
  let restaurarCSS: () => void;
  let mockHighlights: Map<string, MockHighlight>;

  beforeEach(() => {
    mockHighlights = crearMockCSSHighlights();
    restaurarCSS = configurarCSSHighlights(mockHighlights);
  });

  afterEach(() => {
    restaurarCSS();
    vi.restoreAllMocks();
  });

  it("vacía las entradas de highlights y quita el <style>", () => {
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "mundo", antes: "Hola ", despues: "", color: "amarillo", t: 1000 },
    ];

    pintarResaltados(doc, resaltados);
    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(1);
    expect(doc.querySelector("style#starseed-resaltados-css")).toBeTruthy();

    borrarResaltados(doc);

    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(0);
    expect(doc.querySelector("style#starseed-resaltados-css")).toBeFalsy();
  });

  it("no falla si no hay highlights ni style", () => {
    const doc = crearDocumento("<body><p>Hola mundo</p></body>");

    expect(() => borrarResaltados(doc)).not.toThrow();
  });

  it("limpia todos los colores", () => {
    const doc = crearDocumento("<body><p>Amarillo verde azul rosa</p></body>");
    const resaltados: Resaltado[] = [
      { id: "1", texto: "Amarillo", antes: "", despues: " ", color: "amarillo", t: 1000 },
      { id: "2", texto: "verde", antes: "Amarillo ", despues: " ", color: "verde", t: 1001 },
      { id: "3", texto: "azul", antes: "verde ", despues: " ", color: "azul", t: 1002 },
      { id: "4", texto: "rosa", antes: "azul ", despues: "", color: "rosa", t: 1003 },
    ];

    pintarResaltados(doc, resaltados);
    borrarResaltados(doc);

    expect(mockHighlights.get("starseed-resaltado-amarillo")?.ranges).toHaveLength(0);
    expect(mockHighlights.get("starseed-resaltado-verde")?.ranges).toHaveLength(0);
    expect(mockHighlights.get("starseed-resaltado-azul")?.ranges).toHaveLength(0);
    expect(mockHighlights.get("starseed-resaltado-rosa")?.ranges).toHaveLength(0);
  });
});