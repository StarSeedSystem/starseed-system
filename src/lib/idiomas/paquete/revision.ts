import { PaqueteIdioma } from "./formato";

export interface InfoRevision {
    estado: "automatico" | "revisado";
    por?: string;
    fecha?: number;
}

export interface PaqueteIdiomaRevisable extends PaqueteIdioma {
    revisiones?: Record<string, InfoRevision>;
}

export function pendientes(p: PaqueteIdiomaRevisable): string[] {
    const todas = Object.keys(p.entradas);
    return todas.filter(clave => {
        const rev = p.revisiones?.[clave];
        return !rev || rev.estado === "automatico";
    }).sort();
}

export function marcarRevisada(p: PaqueteIdiomaRevisable, clave: string, por: string, ahora: number): PaqueteIdiomaRevisable {
    if (!(clave in p.entradas)) return p;
    
    const nuevasRevisiones = { ...p.revisiones, [clave]: { estado: "revisado" as const, por, fecha: ahora } };
    return { ...p, revisiones: nuevasRevisiones };
}

export function marcarVariasRevisadas(
    p: PaqueteIdiomaRevisable,
    claves: readonly string[],
    por: string,
    ahora: number
): PaqueteIdiomaRevisable {
    let resultado = p;
    for (const clave of claves) {
        resultado = marcarRevisada(resultado, clave, por, ahora);
    }
    return resultado;
}

export function marcadoresDe(texto: string): string[] {
    const regex = /\{[^{}]+\}|%[a-zA-Z]/g;
    const matches = texto.match(regex) || [];
    return Array.from(new Set(matches)).sort();
}

function marcadoresCoinciden(original: string, nuevo: string): boolean {
    const mOriginal = marcadoresDe(original);
    const mNuevo = marcadoresDe(nuevo);
    return mOriginal.length === mNuevo.length && 
           mOriginal.every((m, i) => m === mNuevo[i]);
}

export function editarYRevisar(
    p: PaqueteIdiomaRevisable,
    clave: string,
    nuevoTexto: string,
    por: string,
    ahora: number
): PaqueteIdiomaRevisable {
    if (!(clave in p.entradas)) return p;
    
    const textoOriginal = p.entradas[clave];
    if (!marcadoresCoinciden(textoOriginal, nuevoTexto)) {
        throw new Error(`Los marcadores no coinciden: ${clave}`);
    }
    
    const nuevaEntrada = nuevoTexto;
    const entradasActualizadas = { ...p.entradas, [clave]: nuevaEntrada };
    
    let nuevasRevisiones = { ...p.revisiones, [clave]: { estado: "revisado" as const, por, fecha: ahora } };
    
    const revisionPrevia = p.revisiones?.[clave];
    if (revisionPrevia?.por !== por && revisionPrevia?.estado === "revisado") {
        nuevasRevisiones[clave] = { estado: "automatico" as const };
    }
    
    return { ...p, entradas: entradasActualizadas, revisiones: nuevasRevisiones };
}

export function avance(p: PaqueteIdiomaRevisable): { total: number; revisadas: number; porcentaje: number } {
    const entradas = Object.keys(p.entradas);
    const total = entradas.length;
    if (total === 0) return { total: 0, revisadas: 0, porcentaje: 0 };
    
    const revisadas = entradas.filter(clave => {
        const rev = p.revisiones?.[clave];
        return rev?.estado === "revisado";
    }).length;
    
    const porcentaje = Math.round((revisadas / total) * 100);
    return { total, revisadas, porcentaje };
}

export function puedeCompartirComoRevisado(p: PaqueteIdiomaRevisable, umbral = 100): boolean {
    const a = avance(p);
    return a.porcentaje >= umbral;
}