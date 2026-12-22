import type { Resaltado } from "./resaltados";

const COLORES = ["amarillo", "verde", "azul", "rosa"] as const;
const EXCLUDE_SELECTOR = "script, style, textarea, input, [data-aurora-exclude]";
const STYLE_ID = "starseed-resaltados-css";

function obtenerHighlightAPI(): { highlights: Map<string, Highlight>; Highlight: typeof Highlight } | null {
  const CSS = globalThis.CSS as { highlights?: Map<string, Highlight>; Highlight?: typeof Highlight } | undefined;
  if (!CSS?.highlights || !CSS?.Highlight) return null;
  return { highlights: CSS.highlights, Highlight: CSS.Highlight };
}

function crearEstiloResaltados(doc: Document): HTMLStyleElement {
  let estilo = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (estilo) return estilo;
  estilo = doc.createElement("style");
  estilo.id = STYLE_ID;
  const reglas = COLORES.map(
    (color) => `::highlight(starseed-resaltado-${color}) { background-color: color-mix(in srgb, var(--ss-highlight-${color}, ${colorHex(color)}), transparent 70%); }`,
  ).join("\n");
  estilo.textContent = reglas;
  (doc.head ?? doc.documentElement).appendChild(estilo);
  return estilo;
}

function colorHex(color: string): string {
  switch (color) {
    case "amarillo": return "#ffeb3b";
    case "verde": return "#4caf50";
    case "azul": return "#2196f3";
    case "rosa": return "#f06292";
    default: return "#ffeb3b";
  }
}

function buscarNodoTexto(
  doc: Document,
  texto: string,
  antes: string,
  despues: string,
): Range | null {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let ancestor: Element | null = node.parentElement as Element | null;
      if (!ancestor) return NodeFilter.FILTER_REJECT;
      while (ancestor) {
        if (ancestor.matches(EXCLUDE_SELECTOR)) return NodeFilter.FILTER_REJECT;
        ancestor = ancestor.parentElement as Element | null;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const candidatos: Range[] = [];
  let nodo: Node | null;
  while ((nodo = walker.nextNode())) {
    const contenido = nodo.textContent ?? "";
    let idx = contenido.indexOf(texto);
    while (idx >= 0) {
      const rango = doc.createRange();
      rango.setStart(nodo, idx);
      rango.setEnd(nodo, idx + texto.length);
      candidatos.push(rango);
      idx = contenido.indexOf(texto, idx + 1);
    }
  }

  if (candidatos.length === 0) return null;
  if (candidatos.length === 1) return candidatos[0];

  for (const rango of candidatos) {
    const nodoTexto = rango.startContainer as Text;
    const textoCompleto = nodoTexto.textContent ?? "";
    const inicio = rango.startOffset;
    const contextoAntes = textoCompleto.slice(Math.max(0, inicio - antes.length), inicio);
    const fin = rango.endOffset;
    const contextoDespues = textoCompleto.slice(fin, fin + despues.length);
    if (contextoAntes.endsWith(antes) && contextoDespues.startsWith(despues)) {
      return rango;
    }
  }

  return candidatos[0];
}

export function pintarResaltados(doc: Document, lista: Resaltado[]): number {
  const api = obtenerHighlightAPI();
  if (!api) return 0;

  const { highlights, Highlight } = api;
  crearEstiloResaltados(doc);

  let pintados = 0;
  for (const resaltado of lista) {
    const rango = buscarNodoTexto(doc, resaltado.texto, resaltado.antes, resaltado.despues);
    if (!rango) continue;

    const clave = `starseed-resaltado-${resaltado.color}`;
    let highlight = highlights.get(clave);
    if (!highlight) {
      highlight = new Highlight();
      highlights.set(clave, highlight);
    }
    highlight.add(rango);
    pintados++;
  }

  return pintados;
}

export function borrarResaltados(doc: Document): void {
  const api = obtenerHighlightAPI();
  if (api) {
    const { highlights } = api;
    for (const color of COLORES) {
      const clave = `starseed-resaltado-${color}`;
      const highlight = highlights.get(clave);
      if (highlight) highlight.clear();
    }
  }
  const estilo = doc.getElementById(STYLE_ID);
  if (estilo) estilo.remove();
}