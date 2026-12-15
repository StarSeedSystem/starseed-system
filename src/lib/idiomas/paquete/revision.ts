import { PaqueteIdioma } from "./formato";

export function pendientes(p: PaqueteIdioma): string[] {
    const pendientes: string[] = [];
    for (const clave of Object.keys(p.entradas)) {
        const revisado = p.entradasRevisadas?.[clave];
        if (!revisado || revisado.estado !== "revisado") {
            pendientes.push(clave);
        }
    }
    return pendientes.sort();
}

export function marcarRevisada(p: PaqueteIdioma, clave: string, por: string, ahora: number): PaqueteIdioma {
    if (!p.entradas[clave]) {
        return p;
    }

    const nuevo: PaqueteIdioma = {
        ...p,
        entradasRevisadas: {
            ...p.entradasRevisadas,
            [clave]: { estado: "revisado", por, fecha: ahora.toString() },
        },
    };

    return nuevo;
}

export function marcarVariasRevisadas(
    p: PaqueteIdioma,
    claves: readonly string[],
    por: string,
    ahora: number,
): PaqueteIdioma {
    const nuevo: PaqueteIdioma = {
        ...p,
        entradasRevisadas: {
            ...p.entradasRevisadas,
        },
    };

    for (const clave of claves) {
        if (nuevo.entradas[clave]) {
            nuevo.entradasRevisadas![clave] = { estado: "revisado", por, fecha: ahora.toString() };
        }
    }

    return nuevo;
}

export function marcadoresDe(texto: string): string[] {
    const marcadores: Set<string> = new Set();
    const matches = texto.match(/{[\w]*}|%s|{{[\w]*}}/g);
    if (matches) {
        for (const match of matches) {
            marcadores.add(match);
        }
    }
    return [...marcadores].sort();
}

export function editarYRevisar(
    p: PaqueteIdioma,
    clave: string,
    nuevoTexto: string,
    por: string,
    ahora: number,
): PaqueteIdioma {
    if (!p.entradas[clave]) {
        throw new Error("Clave inexistente");
    }

    const textoOriginal = p.entradas[clave];

    if (nuevoTexto === textoOriginal) {
        return {
            ...p,
            entradas: {
                ...p.entradas,
                [clave]: nuevoTexto,
            },
        };
    }

    const originalMarcadores = marcadoresDe(textoOriginal);
    const nuevosMarcadores = marcadoresDe(nuevoTexto);

    if (
        originalMarcadores.length !== nuevosMarcadores.length ||
        originalMarcadores.some((m, i) => m !== nuevosMarcadores[i])
    ) {
        throw new Error("Los marcadores no coinciden");
    }

    const nuevo: PaqueteIdioma = {
        ...p,
        entradas: {
            ...p.entradas,
            [clave]: nuevoTexto,
        },
        entradasRevisadas: {
            ...p.entradasRevisadas,
            [clave]: { estado: "revisado", por, fecha: ahora.toString() },
        },
    };

    return nuevo;
}

export function avance(p: PaqueteIdioma): { total: number; revisadas: number; porcentaje: number } {
    const total = Object.keys(p.entradas).length;
    if (total === 0) {
        return { total: 0, revisadas: 0, porcentaje: 0 };
    }

    let revisadas = 0;
    for (const clave of Object.keys(p.entradas)) {
        if (p.entradasRevisadas?.[clave]?.estado === "revisado") {
            revisadas++;
        }
    }

    const porcentaje = Math.round(revisadas / total * 100);

    return { total, revisadas, porcentaje };
}

export function puedeCompartirComoRevisado(p: PaqueteIdioma, umbral = 100): boolean {
    const { porcentaje } = avance(p);
    return porcentaje >= umbral;
}