export type LineaRegistro = { aparato: string; texto: string };

export function veredictoPruebaFin(
  lineas: LineaRegistro[],
  aparatoControlado: string,
  idPrueba: string
): { estado: 'bien' | 'mal' | 'sin-veredicto'; motivo: string } {
  const lineasAparato = lineas.filter((l) => l.aparato === aparatoControlado);
  if (lineasAparato.length === 0) {
    return { estado: 'sin-veredicto', motivo: 'No hay líneas para el aparato controlado' };
  }
  const ultima = lineasAparato[lineasAparato.length - 1];
  const match = ultima.texto.match(/^prueba-fin\s+(\S+)\s+(ok|fallo)\s*(.*)?$/);
  if (!match) {
    return { estado: 'sin-veredicto', motivo: `Línea mal formada: "${ultima.texto}"` };
  }
  const lineaId = match[1];
  const resultado = match[2];
  const detalle = match[3] || '';
  if (lineaId !== idPrueba) {
    return { estado: 'sin-veredicto', motivo: `ID de prueba diferente: se esperaba "${idPrueba}", obtuvo "${lineaId}"` };
  }
  if (resultado === 'ok') {
    return { estado: 'bien', motivo: `Prueba ${idPrueba} con resultado ok${detalle ? `: ${detalle}` : ''}` };
  }
  if (resultado === 'fallo') {
    return { estado: 'mal', motivo: `Prueba ${idPrueba} con fallo${detalle ? `: ${detalle}` : ''}` };
  }
  return { estado: 'sin-veredicto', motivo: `Resultado desconocido: ${resultado}` };
}