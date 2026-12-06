export type DireccionControl = {
  origen: string;
  destino: string;
};

export type OrdenProgramada = {
  indice: number;
  origen: string;
  destino: string;
  inicioSeg: number;
};

export function generarDirecciones(neuronas: readonly string[]): DireccionControl[] {
  const limpias = neuronas
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
  const unicas: string[] = [];
  for (const n of limpias) {
    if (!unicas.includes(n)) {
      unicas.push(n);
    }
  }
  const resultado: DireccionControl[] = [];
  for (let i = 0; i < unicas.length; i++) {
    for (let j = 0; j < unicas.length; j++) {
      if (i !== j) {
        resultado.push({ origen: unicas[i], destino: unicas[j] });
      }
    }
  }
  return resultado;
}

export function programarOrdenes(
  direcciones: readonly DireccionControl[],
  opciones?: { separacionSeg?: number; inicioSeg?: number }
): OrdenProgramada[] {
  return [];
}

export function duracionTotalSeg(ordenes: readonly OrdenProgramada[]): number {
  return 0;
}

export function validarCalendario(
  ordenes: readonly OrdenProgramada[],
  separacionMinSeg?: number
): { valido: boolean; problemas: string[] } {
  return { valido: true, problemas: [] };
}