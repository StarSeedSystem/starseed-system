export type TareaCola = {
  id: string;
  ola: string;
  titulo: string;
  archivos: string[];
};

export type ResultadoDeduplicado = {
  tareasUnicas: TareaCola[];
  duplicados: {
    id: string;
    motivo: 'id-repetido' | 'archivo-compartido' | 'titulo-equivalente';
    conId: string;
  }[];
  conflictosArchivo: {
    archivo: string;
    ids: string[];
  }[];
  ok: boolean;
};

function quitarAcentos(t: string): string {
  const mapa: Record<string, string> = {
    á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u',
    á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u',
    Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U',
    ñ: 'n', Ñ: 'N',
  };
  return t.replace(/[áéíóúÁÉÍÓÚñÑ]/g, (c) => mapa[c] || c);
}

export function normalizarTitulo(titulo: string): string {
  const sinAcentos = quitarAcentos(titulo);
  return sinAcentos
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function deduplicarCola(tareas: TareaCola[]): ResultadoDeduplicado {
  return {
    tareasUnicas: [],
    duplicados: [],
    conflictosArchivo: [],
    ok: true,
  };
}
