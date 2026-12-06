export interface PruebaCatalogo {
  id: string;
  familia: string;
  quienPuede: string[];
  requiereManos?: boolean;
}

export function agruparPorFamilia(pruebas: PruebaCatalogo[]): Record<string, number> {
  const familias: Record<string, number> = {};
  for (const p of pruebas) {
    if (!familias[p.familia]) familias[p.familia] = 0;
    familias[p.familia] += 1;
  }
  return familias;
}

export function pruebasDeNeurona(pruebas: PruebaCatalogo[], neurona: string): PruebaCatalogo[] {
  return pruebas.filter((p) => p.quienPuede.includes(neurona));
}

export function pruebasSinManos(pruebas: PruebaCatalogo[]): PruebaCatalogo[] {
  return pruebas.filter((p) => p.requiereManos !== true);
}

export function resumirCatalogo(pruebas: PruebaCatalogo[]): {
  total: number;
  familias: number;
  sinManos: number;
  huerfanas: string[];
  duplicadas: string[];
} {
  const idsVistos = new Set<string>();
  const idsDuplicados = new Set<string>();
  const familias = new Set<string>();
  const huerfanas: string[] = [];

  for (const p of pruebas) {
    familias.add(p.familia);
    if (p.quienPuede.length === 0) {
      huerfanas.push(p.id);
    }
    if (idsVistos.has(p.id)) {
      idsDuplicados.add(p.id);
    } else {
      idsVistos.add(p.id);
    }
  }

  const sinManos = pruebas.filter((p) => p.requiereManos !== true).length;

  return {
    total: pruebas.length,
    familias: familias.size,
    sinManos,
    huerfanas: huerfanas,
    duplicadas: Array.from(idsDuplicados).sort(),
  };
}