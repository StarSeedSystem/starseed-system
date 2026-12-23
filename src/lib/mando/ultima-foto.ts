/**
 * La última foto de Genesis guardada en ESTE aparato (2026-12-22, VEL1222A).
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ: cada lectura buena de la cabecera (estado, neurona, medidores, sin publicar) deja una copia en
 * el navegador. Al abrir MetaGenesis se pinta esa copia al instante, con su antigüedad a la vista,
 * mientras llega la de verdad; y si la Mac está apagada se ve lo último que se supo.
 *
 * POR QUÉ: Maggasukha: «que sea más instantáneo… desde cualquier medio». La página abría en blanco
 * hasta que el servidor contestaba (de 10 a 80 s con la Mac sin memoria).
 *
 * LÍMITES: solo datos de lectura, nunca la URL del túnel ni un token; caduca a los 7 días; se borra
 * al cerrar sesión o si la cuenta deja de tener acceso. No se sincroniza con la cuenta.
 */

const PREFIJO = "starseed.mando.foto.v1.";
const CADUCA_MS = 7 * 24 * 3_600_000;
const MAXIMO_LETRAS = 600_000;
/** Escribir 160 KB en `localStorage` bloquea la página un instante: no más de una vez por minuto. */
const CADA_MS = 60_000;

export type ClaveFoto = "estado" | "neurona" | "medidores" | "sin-publicar" | "potencia-claude";

export interface Foto<T> {
    /** Momento (ms) en que llegó del servidor. */
    t: number;
    datos: T;
}

const ultimaEscritura = new Map<ClaveFoto, number>();

/** `yaMismo`: para fotos pequeñas que cambia la persona (una elección), que no pueden esperar al minuto. */
export function guardarFoto(clave: ClaveFoto, datos: unknown, ahora = Date.now(), yaMismo = false): void {
    if (typeof window === "undefined") return;
    if (!yaMismo && ahora - (ultimaEscritura.get(clave) ?? -Infinity) < CADA_MS) return;
    ultimaEscritura.set(clave, ahora);
    try {
        const texto = JSON.stringify({ t: ahora, datos });
        if (texto.length <= MAXIMO_LETRAS) window.localStorage.setItem(PREFIJO + clave, texto);
    } catch {
        // Sin sitio o sin almacenamiento: se abre como antes, esperando al servidor.
    }
}

export function leerFoto<T>(clave: ClaveFoto, ahora = Date.now()): Foto<T> | null {
    if (typeof window === "undefined") return null;
    try {
        const foto = JSON.parse(window.localStorage.getItem(PREFIJO + clave) ?? "null") as Foto<T> | null;
        if (!foto || typeof foto.t !== "number" || !foto.datos || typeof foto.datos !== "object") return null;
        return ahora - foto.t < CADUCA_MS ? foto : null;
    } catch {
        return null;
    }
}

export function borrarFotos(): void {
    ultimaEscritura.clear();
    if (typeof window === "undefined") return;
    try {
        for (const clave of Object.keys(window.localStorage)) {
            if (clave.startsWith(PREFIJO)) window.localStorage.removeItem(clave);
        }
    } catch {
        // Sin almacenamiento no hay nada que borrar.
    }
}
