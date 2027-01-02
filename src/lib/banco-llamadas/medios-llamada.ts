/**
 * PSP1224A · ¿llegan de verdad el sonido y la imagen de una llamada de prueba? Se cuentan los paquetes de voz y los
 * cuadros de vídeo recibidos en una ventana corta, por WebRTC y por el enlace de datos. Mide lo que LLEGA: no dice si
 * el altavoz suena ni si la persona lo oye. Puro.
 */

export interface RecibidoPar {
    /** Paquetes de voz. */
    voz: number;
    /** Cuadros de vídeo. */
    video: number;
    /** PSP0102D · por dónde manda esta neurona su imagen y, si no sale, por qué. */
    envio?: string;
}
export interface LecturaMedios {
    enLlamada: boolean;
    pares: number;
    voz: number;
    video: number;
    envio?: string;
}
export interface Recepcion {
    audio: boolean | null;
    video: boolean | null;
    /** Lo último que dijo esa neurona de SU envío de imagen (explica el «no» de la otra). */
    envio?: string;
}

/** Solo letras, números, guiones y dos puntos: va en la línea del registro y puede venir de otra neurona. */
function envioLimpio(x: unknown): { envio?: string } {
    const t = typeof x === "string" ? x.toLowerCase().replace(/[^a-z0-9:-]+/g, "-").slice(0, 40) : "";
    return t ? { envio: t } : {};
}

export const SIN_MEDIR: Recepcion = { audio: null, video: null };

export function sumarMedios(pares: RecibidoPar[] | null): LecturaMedios {
    const l = pares ?? [];
    return { enLlamada: pares !== null, pares: l.length, voz: l.reduce((t, p) => t + p.voz, 0), video: l.reduce((t, p) => t + p.video, 0), ...envioLimpio(l.find((p) => p.envio)?.envio) };
}

/** Lectura que vino de otra neurona: solo números válidos. */
export function leerLecturaMedios(x: unknown): LecturaMedios | null {
    const o = x as Partial<LecturaMedios> | null;
    const n = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
    if (!o || typeof o !== "object" || typeof o.enLlamada !== "boolean" || !n(o.pares) || !n(o.voz) || !n(o.video)) return null;
    return { enLlamada: o.enLlamada, pares: o.pares, voz: o.voz, video: o.video, ...envioLimpio(o.envio) };
}

/** Lo que llegó entre dos lecturas. Un contador que baja es una sesión nueva: no se puede comparar. */
export function recepcionEntre(a: LecturaMedios | null, b: LecturaMedios | null): Recepcion {
    if (!a?.enLlamada || !b?.enLlamada) return SIN_MEDIR;
    const crece = (x: number, y: number): boolean | null => (y < x ? null : y > x);
    return { audio: crece(a.voz, b.voz), video: crece(a.video, b.video), ...envioLimpio(b.envio) };
}

/** Lo mejor visto: si en alguna ventana llegó, llega. */
export function mejorRecepcion(a: Recepcion, b: Recepcion): Recepcion {
    const m = (x: boolean | null, y: boolean | null): boolean | null => (x === true || y === true ? true : (x ?? y));
    return { audio: m(a.audio, b.audio), video: m(a.video, b.video), ...envioLimpio(b.envio ?? a.envio) };
}

/** Todos los lados: «sí» solo si llegó a todos; «no» si a alguno no le llegó; si falta una medida, sin medir. */
export function enTodos(l: Array<boolean | null>): boolean | null {
    return l.includes(false) ? false : l.includes(null) ? null : true;
}

export const VENTANA_MEDIOS_MS = 5_000;
const VENTANAS = 4;

/**
 * Mide en ventanas de 5 s, cuatro como mucho (una llamada recién contestada tarda en traer la imagen). `leer` da una
 * lectura por lado. Se para en cuanto a todos les llegó todo o se acaba el tiempo.
 */
export async function medirMedios(io: { leer(): Promise<Array<LecturaMedios | null>>; ahora(): number; dormir(ms: number): Promise<void> }, hasta: number): Promise<Recepcion[]> {
    let antes = await io.leer();
    let r = antes.map(() => SIN_MEDIR);
    for (let i = 0; i < VENTANAS && io.ahora() + VENTANA_MEDIOS_MS <= hasta; i++) {
        await io.dormir(VENTANA_MEDIOS_MS);
        const ahora = await io.leer();
        r = r.map((x, k) => mejorRecepcion(x, recepcionEntre(antes[k] ?? null, ahora[k] ?? null)));
        if (r.every((x) => x.audio === true && x.video === true)) break;
        antes = ahora;
    }
    return r;
}
