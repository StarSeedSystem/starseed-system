export const TOPE_PESTANAS = 8;

export interface Pestana {
    ruta: string;
    nombre: string;
}

export interface EstadoPestanas {
    abiertas: Pestana[];
    activa: string | null;
}

export const VACIO: EstadoPestanas = { abiertas: [], activa: null };

function rutaValida(ruta: string): boolean {
    return typeof ruta === "string" && ruta.length > 0 && ruta.length <= 600 && !ruta.includes("..") && !ruta.startsWith("/");
}

function nombreDe(ruta: string): string {
    return ruta.split("/").pop() ?? ruta;
}

export function abrir(e: EstadoPestanas, ruta: string): EstadoPestanas {
    if (!rutaValida(ruta)) return e;
    if (e.abiertas.some((pestana) => pestana.ruta === ruta)) {
        return { abiertas: e.abiertas.map((pestana) => ({ ...pestana })), activa: ruta };
    }
    const abierta: Pestana = { ruta, nombre: nombreDe(ruta) };
    const abiertas = [...e.abiertas.map((pestana) => ({ ...pestana })), abierta];
    if (abiertas.length > TOPE_PESTANAS) {
        const antiguaNoActiva = abiertas.findIndex((pestana) => pestana.ruta !== ruta);
        abiertas.splice(antiguaNoActiva, 1);
    }
    return { abiertas, activa: ruta };
}

export function cerrar(e: EstadoPestanas, ruta: string): EstadoPestanas {
    const indice = e.abiertas.findIndex((pestana) => pestana.ruta === ruta);
    if (indice < 0) return e;
    const abiertas = e.abiertas.filter((_, posicion) => posicion !== indice);
    let activa = e.activa;
    if (activa === ruta) {
        if (abiertas.length === 0) activa = null;
        else activa = (indice < abiertas.length ? abiertas[indice] : abiertas[indice - 1]).ruta;
    }
    return { abiertas: abiertas.map((pestana) => ({ ...pestana })), activa };
}

export function activar(e: EstadoPestanas, ruta: string): EstadoPestanas {
    if (!e.abiertas.some((pestana) => pestana.ruta === ruta)) return e;
    return { abiertas: e.abiertas.map((pestana) => ({ ...pestana })), activa: ruta };
}

export function reordenar(e: EstadoPestanas, desde: number, hasta: number): EstadoPestanas {
    if (!Number.isInteger(desde) || !Number.isInteger(hasta)) return e;
    if (desde < 0 || hasta < 0 || desde >= e.abiertas.length || hasta >= e.abiertas.length) return e;
    if (desde === hasta) return e;
    const abiertas = e.abiertas.map((pestana) => ({ ...pestana }));
    const movida = abiertas[desde];
    if (!movida) return e;
    abiertas.splice(desde, 1);
    abiertas.splice(hasta, 0, movida);
    return { abiertas, activa: e.activa };
}

export function serializar(e: EstadoPestanas): string {
    return JSON.stringify({ v: 1, abiertas: e.abiertas, activa: e.activa });
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esLista(valor: unknown): valor is unknown[] {
    return Array.isArray(valor);
}

export function leer(texto: unknown): EstadoPestanas {
    if (typeof texto !== "string") return VACIO;

    let datos: unknown;
    try {
        datos = JSON.parse(texto);
    } catch {
        return VACIO;
    }
    if (!esRegistro(datos) || datos.v !== 1) return VACIO;
    const lista = datos.abiertas;
    if (!esLista(lista)) return VACIO;

    const rutas = new Set<string>();
    const abiertas: Pestana[] = [];
    for (const entrada of lista) {
        if (
            !esRegistro(entrada)
            || typeof entrada.ruta !== "string"
            || !rutaValida(entrada.ruta)
            || rutas.has(entrada.ruta)
        ) continue;
        rutas.add(entrada.ruta);
        abiertas.push({ ruta: entrada.ruta, nombre: nombreDe(entrada.ruta) });
    }

    const activaSerialized = datos.activa;
    const activa = typeof activaSerialized === "string" && abiertas.some((pestana) => pestana.ruta === activaSerialized)
        ? activaSerialized
        : abiertas.length > 0 ? abiertas[abiertas.length - 1].ruta : null;
    return { abiertas, activa };
}
