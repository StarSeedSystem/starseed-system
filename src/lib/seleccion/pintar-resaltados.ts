import type { Resaltado } from "./resaltados";

const COLORES = ["amarillo", "verde", "azul", "rosa"] as const;
const STYLE_ID = "starseed-resaltados-css";
const HIGHLIGHT_PREFIX = "starseed-resaltado-";

const ELEMENTOS_EXCLUIDOS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT"]);

function crearEstilos(): string {
  const reglas = COLORES.map(
    (color) => `::highlight(${HIGHLIGHT_PREFIX}${color}) { background-color: var(--ss-resaltado-${color}, ${colorSemitransparente(color)}); }`,
  );
  return reglas.join("\n");
}

function colorSemitransparente(color: string): string {
  const mapa: Record<string, string> = {
    amarillo: "rgba(255, 235, 59, 0.4)",
    verde: "rgba(76, 175, 80, 0.4)",
    azul: "rgba(33, 150, 243, 0.4)",
    rosa: "rgba(233, 30, 99, 0.4)",
  };
  return mapa[color] ?? "rgba(255, 235, 59, 0.4)";
}

function inyectarEstilos(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = crearEstilos();
  (doc.head ?? doc.documentElement).appendChild(style);
}

function obtenerHighlights(): ResaltadoHighlightRegistry | null {
  if (typeof CSS === "undefined" || !CSS.highlights) return null;
  if (typeof Highlight === "undefined") return null;
  return CSS.highlights as unknown as ResaltadoHighlightRegistry;
}

function obtenerONewHighlight(): ResaltadoHighlight | null {
  if (typeof Highlight === "undefined") return null;
  return new Highlight() as unknown as ResaltadoHighlight;
}

function limpiarHighlights(registry: ResaltadoHighlightRegistry): void {
  for (const color of COLORES) {
    const key = `${HIGHLIGHT_PREFIX}${color}`;
    const highlight = registry.get(key);
    if (highlight) {
      highlight.clear();
    }
  }
}

function quitarEstilos(doc: Document): void {
  const style = doc.getElementById(STYLE_ID);
  if (style) style.remove();
}

function esElementoExcluido(nodo: Node): boolean {
  if (nodo.nodeType !== Node.ELEMENT_NODE) return false;
  const el = nodo as Element;
  if (ELEMENTOS_EXCLUIDOS.has(el.tagName)) return true;
  if (el.hasAttribute("data-aurora-exclude")) return true;
  return false;
}

function buscarTextoEnNodos(doc: Document, texto: string, antes: string, despues: string): Range | null {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (nodo) => {
      if (esElementoExcluido(nodo.parentElement!)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const coincidencias: Range[] = [];
  let nodo: Node | null;
  while ((nodo = walker.nextNode())) {
    const contenido = nodo.textContent ?? "";
    let indice = contenido.indexOf(texto);
    while (indice !== -1) {
      const range = doc.createRange();
      range.setStart(nodo, indice);
      range.setEnd(nodo, indice + texto.length);
      coincidencias.push(range);
      indice = contenido.indexOf(texto, indice + 1);
    }
  }

  if (coincidencias.length === 0) return null;
  if (coincidencias.length === 1) return coincidencias[0];

  const conContexto = coincidencias.filter((range) => {
    const inicio = range.startOffset;
    const nodoTexto = range.startContainer;
    const contenido = nodoTexto.textContent ?? "";
    const antesReal = contenido.slice(Math.max(0, inicio - antes.length), inicio);
    const despuesReal = contenido.slice(inicio + texto.length, inicio + texto.length + despues.length);
    return antesReal === antes && despuesReal === despues;
  });

  if (conContexto.length > 0) return conContexto[0];
  return coincidencias[0];
}

export function pintarResaltados(doc: Document, lista: Resaltado[]): number {
  const registry = obtenerHighlights();
  if (!registry) return 0;

  inyectarEstilos(doc);

  let pintados = 0;
  for (const resaltado of lista) {
    const range = buscarTextoEnNodos(doc, resaltado.texto, resaltado.antes, resaltado.despues);
    if (!range) continue;

    const key = `${HIGHLIGHT_PREFIX}${resaltado.color}`;
    let highlight = registry.get(key);
    if (!highlight) {
      const nuevo = obtenerONewHighlight();
      if (!nuevo) continue;
      highlight = nuevo;
      registry.set(key, highlight);
    }
    highlight.add(range);
    pintados++;
  }

  return pintados;
}

export function borrarResaltados(doc: Document): void {
  const registry = obtenerHighlights();
  if (registry) {
    limpiarHighlights(registry);
  }
  quitarEstilos(doc);
}

interface ResaltadoHighlight {
  ranges: Range[];
  add(range: Range): void;
  clear(): void;
  [Symbol.iterator](): Iterator<Range>;
}

interface ResaltadoHighlightRegistry {
  get(key: string): ResaltadoHighlight | undefined;
  set(key: string, value: ResaltadoHighlight): this;
  has(key: string): boolean;
  delete(key: string): boolean;
  clear(): void;
  forEach(callback: (value: ResaltadoHighlight, key: string, map: ResaltadoHighlightRegistry) => void): void;
  [Symbol.iterator](): Iterator<[string, ResaltadoHighlight]>;
}