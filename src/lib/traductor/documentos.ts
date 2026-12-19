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
  const loteSize = opciones?.lote ?? 20;

  if (formato === "txt") {
    const finDeLinea = contenido.includes("\r\n") ? "\r\n" : "\n";
    const separadorParrafo = finDeLinea + finDeLinea;
    const parrafos = contenido.split(separadorParrafo);
    
    const traducidos: string[] = [];
    for (let i = 0; i < parrafos.length; i += loteSize) {
      const lote = parrafos.slice(i, i + loteSize);
      const res = await traducir(lote, de, a);
      if (res.length !== lote.length) {
        throw new Error("La traducción devolvió un número distinto de segmentos");
      }
      traducidos.push(...res);
    }

    return {
      contenido: traducidos.join(separadorParrafo),
      segmentos: traducidos.length,
    };
  }

  if (formato === "md") {
    const lineas = contenido.split(/\r?\n/);
    const lineasTraducibles: { indice: number; texto: string }[] = [];
    let enBloqueCodigo = false;

    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      if (linea.trim().startsWith("```")) {
        enBloqueCodigo = !enBloqueCodigo;
        continue;
      }
      if (enBloqueCodigo) continue;
      if (!linea.trim()) continue;
      if (linea.trim().startsWith("![")) continue; // líneas con solo ![](...)
      
      lineasTraducibles.push({ indice: i, texto: linea });
    }

    const traducidas: string[] = [];
    for (let i = 0; i < lineasTraducibles.length; i += loteSize) {
      const lote = lineasTraducibles.slice(i, i + loteSize);
      const textosLote = lote.map(l => l.texto);
      const res = await traducir(textosLote, de, a);
      if (res.length !== lote.length) {
        throw new Error("La traducción devolvió un número distinto de segmentos");
      }
      traducidas.push(...res);
    }

    const nuevasLineas = [...lineas];
    for (let i = 0; i < lineasTraducibles.length; i++) {
      nuevasLineas[lineasTraducibles[i].indice] = traducidas[i];
    }

    return {
      contenido: nuevasLineas.join("\n"),
      segmentos: lineasTraducibles.length,
    };
  }

  if (formato === "srt") {
    const bloques = contenido.split(/\r?\n\r?\n/);
    const segmentosTexto: { bloqueIndex: number; texto: string }[] = [];
    const bloquesProcesados: string[][] = [];

    for (let b = 0; b < bloques.length; b++) {
      const lineasBloque = bloques[b].split(/\r?\n/);
      bloquesProcesados.push(lineasBloque);
      if (lineasBloque.length >= 3) {
        // Formato SRT típico: [num, tiempo, texto...]
        for (let l = 2; l < lineasBloque.length; l++) {
          segmentosTexto.push({ bloqueIndex: b, texto: lineasBloque[l] });
        }
      }
    }

    const textos = segmentosTexto.map(s => s.texto);
    const traducidos: string[] = [];
    for (let i = 0; i < textos.length; i += loteSize) {
      const lote = textos.slice(i, i + loteSize);
      const res = await traducir(lote, de, a);
      if (res.length !== lote.length) {
        throw new Error("La traducción devolvió un número distinto de segmentos");
      }
      traducidos.push(...res);
    }

    // Reinsertar
    let tIdx = 0;
    for (let s = 0; s < segmentosTexto.length; s++) {
      const bIdx = segmentosTexto[s].bloqueIndex;
      // encontrar la línea correspondiente dentro del bloque
      // Las líneas de texto empiezan desde el índice 2
      const lineasBloque = bloquesProcesados[bIdx];
      // Para simplificar, mapeamos uno a uno en orden
    }

    // Mejor enfoque para SRT: procesar bloque por bloque
    const nuevosBloques: string[] = [];
    let totalSegmentos = 0;

    for (const bloque of bloques) {
      const lineas = bloque.split(/\r?\n/);
      if (lineas.length >= 3) {
        const cabecera = lineas.slice(0, 2);
        const textosBloque = lineas.slice(2);
        totalSegmentos += textosBloque.length;
        const res = await traducir(textosBloque, de, a);
        if (res.length !== textosBloque.length) {
          throw new Error("La traducción devolvió un número distinto de segmentos");
        }
        nuevosBloques.push([...cabecera, ...res].join("\n"));
      } else {
        nuevosBloques.push(bloque);
      }
    }

    return {
      contenido: nuevosBloques.join("\n\n"),
      segmentos: totalSegmentos,
    };
  }

  return { contenido, segmentos: 0 };
}
