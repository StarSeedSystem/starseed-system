import type { PaqueteIdioma, Revisado } from "./formato";

interface PaqueteConRevisiones extends PaqueteIdioma {
    revisiones?: Record<string, Revisado>;
}

function esPaqueteConRevisiones(p: PaqueteIdioma): p is PaqueteConRevisiones {
    return "revisiones" in p;
}

export function marcadoresDe(texto: string): string[] {
    const regex = /(\{\{[^}]+\}\}|\{[^}]+\}|%s)/g;
    const encontrados = texto.match(regex) ?? [];
    const unicos = [...new Set(encontrados)];
    return unicos.sort((a, b) => {
        if (a === "%s") return -1;
        if (b === "%s") return 1;
        const aDoble = a.startsWith("{{");
        const bDoble = b.startsWith("{{");
        if (aDoble && !bDoble) return -1;
        if (!aDoble && bDoble) return 1;
        return a.localeCompare(b);
    });
}

function obtenerRevisionEntrada(p: PaqueteIdioma, clave: string): Revisado | undefined {
    if (esPaqueteConRevisiones(p) && p.revisiones?.[clave]) {
        return p.revisiones[clave];
    }
    return undefined;
}

function establecerRevisionEntrada(p: PaqueteConRevisiones, clave: string, revisado: Revisado): void {
    if (!p.revisiones) p.revisiones = {};
    p.revisiones[clave] = revisado;
}

export function pendientes(p: PaqueteIdioma): string[] {
    const claves = Object.keys(p.entradas);
    const tieneRevisiones = esPaqueteConRevisiones(p) && p.revisiones && Object.keys(p.revisiones).length > 0;
    return claves.filter((clave) => {
        const revEntrada = obtenerRevisionEntrada(p, clave);
        if (revEntrada) return revEntrada.estado === "automatico";
        if (tieneRevisiones) return true;
        return p.revisado.estado === "automatico" || !p.revisado.estado;
    }).sort();
}

function validarPor(por: string): void {
    if (por.length < 1 || por.length > 60) {
        throw new Error("El campo 'por' debe tener entre 1 y 60 caracteres");
    }
}

function fechaDesdeAhora(ahora: number): string {
    return new Date(ahora).toISOString();
}

function clonarPaquete(p: PaqueteIdioma): PaqueteConRevisiones {
    const clonado: PaqueteConRevisiones = {
        ...p,
        entradas: { ...p.entradas },
        revisado: { ...p.revisado },
    };
    if (esPaqueteConRevisiones(p) && p.revisiones) {
        clonado.revisiones = { ...p.revisiones };
    }
    return clonado;
}

function actualizarRevisadoPaquete(nuevo: PaqueteConRevisiones, por: string, ahora: number, estado: "revisado" | "automatico" = "revisado"): void {
    nuevo.revisado = { estado, por, fecha: fechaDesdeAhora(ahora) };
}

export function marcarRevisada(p: PaqueteIdioma, clave: string, por: string, ahora: number): PaqueteIdioma {
    validarPor(por);
    if (!p.entradas[clave]) return p;
    const nuevo = clonarPaquete(p);
    establecerRevisionEntrada(nuevo, clave, { estado: "revisado", por, fecha: fechaDesdeAhora(ahora) });
    actualizarRevisadoPaquete(nuevo, por, ahora, "revisado");
    return nuevo;
}

export function marcarVariasRevisadas(p: PaqueteIdioma, claves: readonly string[], por: string, ahora: number): PaqueteIdioma {
    validarPor(por);
    const nuevo = clonarPaquete(p);
    let alguna = false;
    for (const clave of claves) {
        if (nuevo.entradas[clave]) {
            establecerRevisionEntrada(nuevo, clave, { estado: "revisado", por, fecha: fechaDesdeAhora(ahora) });
            alguna = true;
        }
    }
    if (alguna) {
        actualizarRevisadoPaquete(nuevo, por, ahora, "revisado");
    }
    return nuevo;
}

function compararMarcadores(original: string, nuevo: string): void {
    const orig = marcadoresDe(original);
    const nuev = marcadoresDe(nuevo);
    if (orig.length !== nuev.length || orig.some((m, i) => m !== nuev[i])) {
        const faltan = orig.filter((m) => !nuev.includes(m));
        const sobran = nuev.filter((m) => !orig.includes(m));
        const partes: string[] = [];
        if (faltan.length) partes.push(`se esperaba ${faltan.join(", ")}`);
        if (sobran.length) partes.push(`sobran ${sobran.join(", ")}`);
        throw new Error(`Los marcadores no coinciden: ${partes.join("; ")}`);
    }
}

export function editarYRevisar(p: PaqueteIdioma, clave: string, nuevoTexto: string, por: string, ahora: number): PaqueteIdioma {
    validarPor(por);
    if (!p.entradas[clave]) return p;
    const original = p.entradas[clave];
    if (original !== nuevoTexto) {
        compararMarcadores(original, nuevoTexto);
    }
    const nuevo = clonarPaquete(p);
    nuevo.entradas[clave] = nuevoTexto;
    const revEntrada = obtenerRevisionEntrada(p, clave);
    const eraRevisado = revEntrada?.estado === "revisado" || (!revEntrada && p.revisado.estado === "revisado");
    const mismoTexto = original === nuevoTexto;
    const porOriginal = revEntrada?.por ?? p.revisado.por;
    if (eraRevisado && !mismoTexto) {
        establecerRevisionEntrada(nuevo, clave, { estado: "automatico" });
        actualizarRevisadoPaquete(nuevo, por, ahora, "automatico");
    } else {
        const porFinal = mismoTexto && porOriginal ? porOriginal : por;
        establecerRevisionEntrada(nuevo, clave, { estado: "revisado", por: porFinal, fecha: fechaDesdeAhora(ahora) });
        actualizarRevisadoPaquete(nuevo, porFinal, ahora, "revisado");
    }
    return nuevo;
}

export function avance(p: PaqueteIdioma): { total: number; revisadas: number; porcentaje: number } {
    const total = Object.keys(p.entradas).length;
    if (total === 0) return { total: 0, revisadas: 0, porcentaje: 0 };
    const pend = pendientes(p).length;
    const revisadas = total - pend;
    const porcentaje = Math.round((revisadas / total) * 100);
    return { total, revisadas, porcentaje };
}

export function puedeCompartirComoRevisado(p: PaqueteIdioma, umbral = 100): boolean {
    const { porcentaje } = avance(p);
    return porcentaje >= umbral;
}