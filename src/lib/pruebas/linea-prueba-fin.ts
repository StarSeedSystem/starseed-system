export interface PruebaFin {
  id: string;
  aparato: string;
  resultado: 'bien' | 'mal' | 'parcial';
  ms: number;
  nota: string | null;
}

function parsearEnteroPositivo(valor: string): number | null {
  if (!/^\d+$/.test(valor)) return null;
  const n = parseInt(valor, 10);
  return n >= 0 ? n : null;
}

function extraerValor(linea: string, clave: string): string | null {
  const regex = new RegExp(`(^|\\s)${clave}=([^\\s]+)`, 'i');
  const match = linea.match(regex);
  return match ? match[2] : null;
}

function extraerNota(linea: string): string | null {
  const regex = /nota="([^"]*(?:\\.[^"]*)*)"/;
  const match = linea.match(regex);
  return match ? match[1] : null;
}

export function analizarLineaPruebaFin(linea: string): PruebaFin | null {
  if (!linea.startsWith('prueba-fin')) return null;

  const id = extraerValor(linea, 'id');
  const aparato = extraerValor(linea, 'aparato');
  const resultado = extraerValor(linea, 'resultado');
  const ms = extraerValor(linea, 'ms');

  if (!id || !aparato || !resultado || ms === null) return null;

  const resultadoValido: 'bien' | 'mal' | 'parcial' = (() => {
    switch (resultado.toLowerCase()) {
      case 'bien': return 'bien';
      case 'mal': return 'mal';
      case 'parcial': return 'parcial';
      default: return null;
    }
  })();

  if (!resultadoValido) return null;

  const msEntero = parseInt(ms, 10);
  if (isNaN(msEntero) || !/^\d+$/.test(ms)) return null;

  const nota = extraerNota(linea);

  return {
    id,
    aparato,
    resultado: resultadoValido,
    ms: msEntero,
    nota: nota || null,
  };
}

export function veredictoDesdeRegistro(texto: string, aparatoControlado: string): PruebaFin | null {
  const lineas = texto.split('\n');
  let ultimo: PruebaFin | null = null;

  for (const linea of lineas) {
    const parsed = analizarLineaPruebaFin(linea);
    if (parsed && parsed.aparato === aparatoControlado) {
      ultimo = parsed;
    }
  }

  return ultimo;
}