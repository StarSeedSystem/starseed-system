/**
 * fetch-con-tope — fetch con tope de 15 s que cubre también la lectura del cuerpo.
 *
 * Evita que copiar/abrir un archivo se quede esperando para siempre.
 * Si se agota el tiempo, lanza un AbortError con mensaje claro.
 */

export const FETCH_TOPE_MS = 15_000;

export interface FetchConTopeResult {
    ok: boolean;
    data?: string | ArrayBuffer;
    error?: string;
}

function canFetch(): boolean {
    return typeof globalThis !== "undefined" && typeof globalThis.fetch === "function";
}

function esErrorDeTiempo(e: unknown): boolean {
    return (
        e instanceof DOMException && e.name === "AbortError"
    );
}

function mensajeTiempoAgotado(): string {
    return "Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).";
}

/**
 * Crea una AbortSignal con timeout. Usa AbortSignal.timeout() si está disponible
 * (navegadores modernos, Node 18+), si no, fallback con AbortController + setTimeout.
 * Para tests se puede inyectar un signal propio.
 */
function crearSignalConTimeout(ms: number): AbortSignal {
    if (typeof AbortSignal.timeout === "function") {
        return AbortSignal.timeout(ms);
    }
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms);
    return controller.signal;
}

/**
 * Fetch con tope de tiempo que cubre la petición y la lectura del cuerpo.
 * Devuelve el texto o ArrayBuffer según `como`.
 * @param timeoutMs Solo para tests: permite usar un timeout menor.
 */
export async function fetchConTope(
    url: string,
    init: RequestInit = {},
    como: "texto" | "arrayBuffer" = "texto",
    timeoutMs: number = FETCH_TOPE_MS,
): Promise<FetchConTopeResult> {
    if (!canFetch()) {
        return { ok: false, error: "fetch no disponible en este entorno." };
    }

    const signal = crearSignalConTimeout(timeoutMs);

    try {
        const res = await fetch(url, { ...init, signal });
        if (!res.ok) {
            return { ok: false, error: `El servidor respondió ${res.status}.` };
        }
        const data = como === "texto" ? await res.text() : await res.arrayBuffer();
        return { ok: true, data };
    } catch (e) {
        if (esErrorDeTiempo(e)) {
            return { ok: false, error: mensajeTiempoAgotado() };
        }
        return { ok: false, error: "No se pudo completar la petición." };
    }
}

/**
 * Versión simple que solo devuelve el texto o lanza con mensaje claro.
 * Para uso en callbacks donde se prefiere try/catch.
 */
export async function fetchTextoConTope(url: string, init?: RequestInit): Promise<string> {
    const res = await fetchConTope(url, init, "texto");
    if (!res.ok) throw new Error(res.error);
    return res.data as string;
}

/**
 * Versión simple que solo devuelve ArrayBuffer o lanza con mensaje claro.
 */
export async function fetchArrayBufferConTope(url: string, init?: RequestInit): Promise<ArrayBuffer> {
    const res = await fetchConTope(url, init, "arrayBuffer");
    if (!res.ok) throw new Error(res.error);
    return res.data as ArrayBuffer;
}
