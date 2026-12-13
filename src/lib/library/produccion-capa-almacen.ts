/**
 * Lector del manifiesto de la capa «Producción StarSeed» desde Supabase Storage privado.
 * Solo servidor: usa la clave de servicio y nunca la expone al navegador.
 */

export interface EntradaManifiesto {
    nombre: string;
    tipo: "folder" | "file";
    ruta: string;
    extension?: string | null;
    bytes?: number;
    driveId?: string | null;
    driveLink?: string | null;
    modificado?: string | null;
    en_drive?: boolean;
    en_maggabox?: boolean;
    en_mac?: boolean;
}

export interface ManifiestoCapa {
    actualizado?: string;
    nodos?: { drive?: boolean; maggabox?: boolean; mac?: boolean; a1?: boolean };
    items?: EntradaManifiesto[];
}

export interface OpcionesLeerManifiestoAlmacen {
    fetchFn?: typeof fetch;
    ahora?: () => number;
}

const CACHE_VALIDO_MS = 60_000;
const CACHE_NULO_MS = 15_000;
const TOPE_MS = 8_000;
const BUCKET_POR_DEFECTO = "capas-privadas";
const OBJETO_POR_DEFECTO = "maggasukha/produccion-starseed/manifiesto.json";

let cache: { valor: ManifiestoCapa | null; hasta: number } | null = null;

/** Reinicia la caché en memoria (pensado para las pruebas). */
export function __reiniciarCacheAlmacen(): void {
    cache = null;
}

export async function leerManifiestoAlmacen(
    opc?: OpcionesLeerManifiestoAlmacen,
): Promise<ManifiestoCapa | null> {
    const ahora = opc?.ahora ?? Date.now;
    if (cache && ahora() < cache.hasta) return cache.valor;

    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.replace(/\/+$/, "");
    const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!base || !clave) {
        cache = { valor: null, hasta: ahora() + CACHE_NULO_MS };
        return null;
    }

    const bucket = process.env.STARSEED_CAPA_PRODUCCION_BUCKET || BUCKET_POR_DEFECTO;
    const objeto = process.env.STARSEED_CAPA_PRODUCCION_OBJETO || OBJETO_POR_DEFECTO;
    const objetoCodificado = objeto.split("/").map(encodeURIComponent).join("/");
    const url = `${base}/storage/v1/object/${bucket}/${objetoCodificado}`;
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), TOPE_MS);
    const fetchFn = opc?.fetchFn ?? fetch;

    try {
        const respuesta = await fetchFn(url, {
            method: "GET",
            headers: { apikey: clave, Authorization: `Bearer ${clave}` },
            cache: "no-store",
            signal: controlador.signal,
        });
        if (!respuesta.ok) {
            cache = { valor: null, hasta: ahora() + CACHE_NULO_MS };
            return null;
        }
        const datos: unknown = await respuesta.json();
        const items = (datos as { items?: unknown } | null)?.items;
        if (!Array.isArray(items)) {
            cache = { valor: null, hasta: ahora() + CACHE_NULO_MS };
            return null;
        }
        const manifiesto = datos as ManifiestoCapa;
        cache = { valor: manifiesto, hasta: ahora() + CACHE_VALIDO_MS };
        return manifiesto;
    } catch {
        cache = { valor: null, hasta: ahora() + CACHE_NULO_MS };
        return null;
    } finally {
        clearTimeout(temporizador);
    }
}
