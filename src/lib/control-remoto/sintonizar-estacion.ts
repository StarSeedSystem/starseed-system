/**
 * EST1222A · orden «sintonizar-estacion» del control entre neuronas: que otra neurona de la cuenta sintonice una
 * estación EN VIVO por su enlace (para las pruebas ES del banco, sin las manos de nadie).
 *
 * «abrir-ruta» no sirve: su ruta no admite «?» ni «#», y el enlace de una sesión lleva la ficha en `?f=` (pública) o
 * en el fragmento `#f=…&k=…` (privada, con el token que cifra su canal). Aquí se acepta SOLO eso:
 *   · ruta `/estaciones/vivo/<id>` (id de 22 caracteres base64url);
 *   · pública: `?f=<ficha>` y nada más (sin fragmento);
 *   · privada: sin query, fragmento con `f` y `k` exactamente;
 *   · nunca `c=` (la llave de control de la estación no viaja por aquí) ni claves desconocidas. `n` (nodo propio y
 *     su pase, ES-04) se acepta como fragmento adicional.
 * Pura, sin `node:*`, nunca lanza. El enlace de una privada lleva su clave: no se escribe en ningún registro.
 */

export const PREFIJO_ESTACION_VIVO = "/estaciones/vivo/";
export const MAX_ENLACE_ESTACION = 8_192;
const RE_ID = /^[A-Za-z0-9_-]{22}$/;
const RE_B64URL = /^[A-Za-z0-9_-]+$/;
const CLAVES_FRAGMENTO = ["f", "k", "n"] as const;

export interface EnlaceLeidoConNodo {
    u: string;
    p: string;
    m: "nodo" | "solo-nodo";
}

export interface EnlaceEstacionValido {
    href: string;
    id: string;
    privada: boolean;
    nodo?: EnlaceLeidoConNodo;
}

function partir(texto: string): Map<string, string> | null {
    const m = new Map<string, string>();
    if (!texto) return m;
    for (const parte of texto.split("&")) {
        const i = parte.indexOf("=");
        if (i <= 0) return null;
        const k = parte.slice(0, i);
        const v = parte.slice(i + 1);
        if (m.has(k) || !v || !RE_B64URL.test(v)) return null;
        m.set(k, v);
    }
    return m;
}

function leerNodo(b64: string): EnlaceLeidoConNodo | null {
    try {
        const decoded = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
        const obj = JSON.parse(decoded) as { u?: unknown; p?: unknown; m?: unknown };
        if (
            typeof obj.u === "string" &&
            typeof obj.p === "string" &&
            (obj.m === "nodo" || obj.m === "solo-nodo")
        ) {
            return { u: obj.u, p: obj.p, m: obj.m as "nodo" | "solo-nodo" };
        }
        return null;
    } catch {
        return null;
    }
}

/** Valida el enlace de una sesión en vivo para la orden. Null si no es exactamente lo que se admite. */
export function validarEnlaceEstacion(x: unknown): EnlaceEstacionValido | null {
    if (typeof x !== "string" || x.length < PREFIJO_ESTACION_VIVO.length + 22 || x.length > MAX_ENLACE_ESTACION) return null;
    if (!x.startsWith(PREFIJO_ESTACION_VIVO) || /[\s\\]/.test(x)) return null;
    const iHash = x.indexOf("#");
    const sinHash = iHash >= 0 ? x.slice(0, iHash) : x;
    const hash = iHash >= 0 ? x.slice(iHash + 1) : "";
    if (hash.includes("#")) return null;
    const iQ = sinHash.indexOf("?");
    const ruta = iQ >= 0 ? sinHash.slice(0, iQ) : sinHash;
    const query = iQ >= 0 ? sinHash.slice(iQ + 1) : "";
    const id = ruta.slice(PREFIJO_ESTACION_VIVO.length);
    if (!RE_ID.test(id)) return null;
    const q = partir(query);
    const f = partir(hash);
    if (!q || !f) return null;
    if (q.size) {
        // Pública: solo `?f=` con opcionalmente `#n=...`
        if (q.size !== 1 || !q.has("f")) return null;
        const clavesFragmento = new Set(["n"]);
        for (const k of f.keys()) if (!clavesFragmento.has(k)) return null;
        if (f.has("n")) {
            const nodo = leerNodo(f.get("n")!);
            if (!nodo) return null;
            return { href: `${ruta}?f=${q.get("f")}&n=${f.get("n")}`, id, privada: false, nodo };
        }
        if (f.size) return null;
        return { href: `${ruta}?f=${q.get("f")}`, id, privada: false };
    }
    // Privada: fragmento con `f` y `k`, opcionalmente `n` (ES-04); sin claves desconocidas.
    if (iQ >= 0) return null;
    const clavesValidas = new Set(["f", "k", "n"]);
    for (const k of f.keys()) if (!clavesValidas.has(k)) return null;
    if (f.size < 2) return null;
    if (!f.has("f") || !f.has("k")) return null;
    // Si hay `n`, debe ser un objeto válido
    if (f.has("n")) {
        const nodo = leerNodo(f.get("n")!);
        if (!nodo) return null;
        return { href: `${ruta}#f=${f.get("f")}&k=${f.get("k")}&n=${f.get("n")}`, id, privada: true, nodo };
    }
    return { href: `${ruta}#f=${f.get("f")}&k=${f.get("k")}`, id, privada: true };
}

/** Lo que contestan «sintonizar-estacion» y «leer-estacion»: qué estación y por qué canales, nunca su enlace. Pura. */
export function fotoEstacionRemota(f: FotoSesionMinima | null): Record<string, unknown> {
    if (!f) return { sintonizada: false };
    return {
        sintonizada: true,
        sesion: f.ficha.id,
        privada: f.ficha.privada,
        canales: f.canales.map((c) => ({ tipo: c.tipo, abierto: c.abierto })),
        oyentes: f.oyentes,
        anfitrionVisto: f.anfitrionVisto !== null,
        descartados: f.descartados,
    };
}

/** Validador de argumentos de la orden: `{ enlace }` y nada más. */
export function validarArgsSintonizarEstacion(a: Record<string, unknown>): Record<string, unknown> | null {
    if (!a || typeof a !== "object" || Object.keys(a).some((k) => k !== "enlace")) return null;
    const v = validarEnlaceEstacion(a.enlace);
    return v ? { enlace: v.href } : null;
}
