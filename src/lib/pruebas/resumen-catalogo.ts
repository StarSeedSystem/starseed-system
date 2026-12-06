export interface PruebaCatalogo {
    id: string;
    familia: string;
    quienPuede: string[];
    requiereManos?: boolean;
}

export function agruparPorFamilia(pruebas: PruebaCatalogo[]): Record<string, number> {
    const familias: Record<string, number> = {};
    for (const prueba of pruebas) {
        familias[prueba.familia] = (familias[prueba.familia] ?? 0) + 1;
    }
    return familias;
}

export function pruebasDeNeurona(pruebas: PruebaCatalogo[], neurona: string): PruebaCatalogo[] {
    return pruebas.filter(p => p.quienPuede.includes(neurona));
}

export function pruebasSinManos(pruebas: PruebaCatalogo[]): PruebaCatalogo[] {
    return pruebas.filter(p => p.requiereManos !== true);
}

export function duplicadas(pruebas: PruebaCatalogo[]): string[] {
    const ids: Record<string, number> = {};
    for (const p of pruebas) {
        ids[p.id] = (ids[p.id] ?? 0) + 1;
    }
    return Object.entries(ids)
        .filter(([, count]) => count > 1)
        .map(([id]) => id)
        .sort();
}

export function huerfanas(pruebas: PruebaCatalogo[]): string[] {
    return pruebas
        .filter(p => p.quienPuede.length === 0)
        .map(p => p.id)
        .sort();
}

export function resumirCatalogo(pruebas: PruebaCatalogo[]): {
    total: number;
    familias: number;
    sinManos: number;
    huerfanas: string[];
    duplicadas: string[];
} {
    return {
        total: pruebas.length,
        familias: Object.keys(agruparPorFamilia(pruebas)).length,
        sinManos: pruebasSinManos(pruebas).length,
        huerfanas: huerfanas(pruebas),
        duplicadas: duplicadas(pruebas),
    };
}