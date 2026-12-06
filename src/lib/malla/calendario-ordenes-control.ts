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
  const separacionSeg = opciones?.separacionSeg ?? 65;
  const inicioSeg = opciones?.inicioSeg ?? 0;

  if (!Number.isFinite(separacionSeg)) {
    throw new Error("La separación debe ser un número finito");
  }
  if (separacionSeg < 65) {
    throw new Error("La separación no puede ser menor que 65 segundos");
  }
  if (inicioSeg < 0) {
    throw new Error("El inicio no puede ser negativo");
  }

  return direcciones.map((direccion, indice) => ({
    indice,
    origen: direccion.origen,
    destino: direccion.destino,
    inicioSeg: inicioSeg + indice * separacionSeg,
  }));
}

export function duracionTotalSeg(ordenes: readonly OrdenProgramada[]): number {
  if (ordenes.length <= 1) {
    return 0;
  }
  const primera = ordenes[0];
  const ultima = ordenes[ordenes.length - 1];
  return ultima.inicioSeg - primera.inicioSeg;
}

export function validarCalendario(
  ordenes: readonly OrdenProgramada[],
  separacionMinSeg = 65
): { valido: boolean; problemas: string[] } {
  const problemas: string[] = [];

  if (ordenes.length <= 1) {
    return { valido: true, problemas: [] };
  }

  const direccionesVistas = new Set<string>();

  for (let i = 0; i < ordenes.length; i++) {
    const orden = ordenes[i];

    if (orden.indice !== i) {
      problemas.push(`índice salta: esperado ${i}, encontrado ${orden.indice}`);
    }

    const claveDireccion = `${orden.origen}->${orden.destino}`;
    if (direccionesVistas.has(claveDireccion)) {
      problemas.push(`dirección repetida: ${claveDireccion}`);
    }
    direccionesVistas.add(claveDireccion);

    if (i > 0) {
      const anterior = ordenes[i - 1];
      const separacion = orden.inicioSeg - anterior.inicioSeg;
      if (separacion < separacionMinSeg) {
        problemas.push(
          `separación insuficiente entre órdenes ${i - 1} y ${i}: ${separacion}s (mínimo ${separacionMinSeg}s)`
        );
      }
    }
  }

  return { valido: problemas.length === 0, problemas };
}