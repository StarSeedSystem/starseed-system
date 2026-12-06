export type LineaRegistro = {
  aparato: string;
  texto: string;
};

export type Veredicto = {
  estado: 'bien' | 'mal' | 'sin-veredicto';
  motivo: string;
};

export function veredictoPruebaFin(
  lineas: LineaRegistro[],
  aparatoControlado: string,
  idPrueba: string
): Veredicto {
  const lineasAparato = lineas.filter((l) => l.aparato === aparatoControlado);
  const linea = lineasAparato
    .reverse()
    .find((l) => l.texto.startsWith(`prueba-fin ${idPrueba} `));

  if (!linea) {
    return { estado: 'sin-veredicto', motivo: 'No encontrado' };
  }

  const partes = linea.texto.split(' ');
  if (partes.length < 3) {
    return { estado: 'sin-veredicto', motivo: 'Formato inválido' };
  }

  const resultado = partes[2];
  if (resultado === 'ok') {
    return { estado: 'bien', motivo: 'Prueba exitosa' };
  } else if (resultado === 'fallo') {
    return { estado: 'mal', motivo: partes.slice(3).join(' ') || 'Fallo detectado' };
  }

  return { estado: 'sin-veredicto', motivo: 'Formato desconocido' };
}
