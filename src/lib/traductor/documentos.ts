export type TraducirTexto = (textos: string[], de: string, a: string) => Promise<string[]>;

export type FormatoDoc = "txt" | "md" | "srt";

export function formatoDe(nombre: string): FormatoDoc | null {
  if (nombre.endsWith(".txt")) return "txt";
  if (nombre.endsWith(".md")) return "md";
  if (nombre.endsWith(".srt")) return "srt";
  return null;
}

export async function traducirDocumento(
  contenido: string,
  formato: FormatoDoc,
  de: string,
  a: string,
  traducir: TraducirTexto,
  opciones?: { lote?: number }
): Promise<{ contenido: string; segmentos: number }> {
  const lote = opciones?.lote || 20;

  if (formato === "txt") {
    const parrafos = contenido.split(/(?:\r?\n){2,}/);
    const traducidos = await traducirEnLotes(parrafos, de, a, traducir, lote);
    // Preservar \r\n original si existe
    const separador = contenido.includes("\r\n") ? "\r\n\r\n" : "\n\n";
    return { contenido: traducidos.join(separador), segmentos: traducidos.length };
  } else if (formato === "md") {
    return traducirMarkdown(contenido, de, a, traducir, lote);
  } else if (formato === "srt") {
    return traducirSrt(contenido, de, a, traducir, lote);
  }

  throw new Error("Formato no soportado");
}

async function traducirMarkdown(
  contenido: string,
  de: string,
  a: string,
  traducir: TraducirTexto,
  lote: number
): Promise<{ contenido: string; segmentos: number }> {
  const lineas = contenido.split(/\r?\n/);
  const traducidas: string[] = [];
  const paraTraducir: { texto: string; index: number }[] = [];
  let enBloqueCodigo = false;

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    if (linea.startsWith("```")) {
      enBloqueCodigo = !enBloqueCodigo;
      traducidas[i] = linea;
      continue;
    }
    if (enBloqueCodigo || linea.startsWith("    ") || linea.trim() === "" || linea.startsWith("![")) {
      traducidas[i] = linea;
    } else {
      paraTraducir.push({ texto: linea, index: i });
    }
  }

  const textos = paraTraducir.map((p) => p.texto);
  const traducidos = await traducirEnLotes(textos, de, a, traducir, lote);

  for (let i = 0; i < paraTraducir.length; i++) {
    traducidas[paraTraducir[i].index] = traducidos[i];
  }

  return { contenido: traducidas.join("\n"), segmentos: traducidos.length };
}

async function traducirSrt(
  contenido: string,
  de: string,
  a: string,
  traducir: TraducirTexto,
  lote: number
): Promise<{ contenido: string; segmentos: number }> {
  const bloques = contenido.split(/\n\s*\n/);
  const traducidos: string[] = [];
  const textos: string[] = [];

  const bloquesProcesados = bloques.map((bloque) => {
    const lineas = bloque.split(/\r?\n/);
    if (lineas.length < 3) return bloque;
    textos.push(lineas.slice(2).join("\n"));
    return { lineas, index: textos.length - 1 };
  });

  const resultados = await traducirEnLotes(textos, de, a, traducir, lote);

  const contenidoFinal = bloquesProcesados.map((b) => {
    if (typeof b === "string") return b;
    const nuevasLineas = [...b.lineas.slice(0, 2), ...resultados[b.index].split("\n")];
    return nuevasLineas.join("\n");
  });

  return { contenido: contenidoFinal.join("\n\n"), segmentos: resultados.length };
}

async function traducirEnLotes(
  segmentos: string[],
  de: string,
  a: string,
  traducir: TraducirTexto,
  lote: number
): Promise<string[]> {
  const resultado: string[] = [];
  for (let i = 0; i < segmentos.length; i += lote) {
    const chunk = segmentos.slice(i, i + lote);
    const traducidos = await traducir(chunk, de, a);
    if (traducidos.length !== chunk.length) {
      throw new Error("La traducción devolvió un número distinto de segmentos");
    }
    resultado.push(...traducidos);
  }
  return resultado;
}
