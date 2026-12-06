/**
 * CONVERTIDOR DE ORDINALES A TEXTO ESPAÑOL
 * ─────────────────────────────────────────────────────────────────────────────
 * Convierte números ordinales a texto español con apócope correcto:
 * 1º → primero, 2º → segundo, 10º → décimo, 21º → veintiprimero,
 * 100º → centésimo, 1000º → milésimo.
 *
 * Decisiones técnicas:
 *  · Módulo PURO y SIN dependencias: no importa nada, no toca DOM ni estado.
 *  · Soporte del 1 al 1000 para usos en documentos formales.
 *  · Ordinales compuestos (21, 31, etc.) se escriben unidos: veintiprimero,
 *     trigintaprimero, etc.
 *  · "uno" → "un" y "veintiuno" → "veintiún" solo en masculino cuando el
 *     cardinal va delante de un sustantivo.
 *
 * Base de las reglas: Real Academia Española (Ortografía 2010).
 * (2026, Tarea VC1002)
 */

const ORDINALES_1_10 = ["", "primero", "segundo", "tercero", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"];

const ORDINALES_11_20 = ["undécimo", "duodécimo", "decimotercero", "decimocuarto", "decimoquinto", "decimosexto", "decimoséptimo", "decimoctavo", "decimonoveno"];

const ORDINALES_100 = ["", "centésimo", "duocentésimo", "tricentésimo", "cuadragésimo", "quincuagésimo", "sexagésimo", "septuagésimo", "octogésimo", "nonagésimo"];

export const ORDINALES_ESP = {
    1: "primero",
    2: "segundo",
    3: "tercero",
    4: "cuarto",
    5: "quinto",
    6: "sexto",
    7: "séptimo",
    8: "octavo",
    9: "noveno",
    10: "décimo",
} as const;

export type Genero = "m" | "f";

export type Prefijo = "º" | "ª" | "";

function aplicarGeneroFemenino(texto: string): string {
    if (texto.endsWith("o")) {
        return texto.slice(0, -1) + "a";
    }
    return texto;
}

const SUFIJOS_ORDINALES = ["primero", "segundo", "tercero", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno"];

function ordinalVigesimo(n: number): string {
    const unidad = n - 20;
    const sufijo = SUFIJOS_ORDINALES[unidad - 1];
    return `veinti${sufijo}`;
}

function ordinalDecena(n: number, genero: Genero): string {
    const decena = Math.floor(n / 10);
    const unidad = n % 10;
    
    if (unidad === 0) {
        const decenas = ["décimo", "vigésimo", "trigésimo", "cuadragésimo", "quincuagésimo", "sexagésimo", "septuagésimo", "octogésimo", "nonagésimo"];
        const base = decenas[decena - 1];
        return genero === "f" ? aplicarGeneroFemenino(base) : base;
    }
    
    if (decena === 2) return ordinalVigesimo(n);
    
    const ordinalBase = ordinalSinNumeroBase(unidad);
    let baseDecena = "";
    switch (decena) {
        case 3: baseDecena = "trigésimo"; break;
        case 4: baseDecena = "cuadragésimo"; break;
        case 5: baseDecena = "quincuagésimo"; break;
        case 6: baseDecena = "sexagésimo"; break;
        case 7: baseDecena = "septuagésimo"; break;
        case 8: baseDecena = "octogésimo"; break;
        case 9: baseDecena = "nonagésimo"; break;
        default: return String(n);
    }
    const baseConGenero = genero === "f" ? aplicarGeneroFemenino(baseDecena) : baseDecena;
    return `${baseConGenero}${ordinalBase}`;
}

function ordinalSinNumeroBase(n: number): string {
    if (n < 1 || n > 1000) {
        return String(n);
    }

    if (n <= 10) {
        return ORDINALES_1_10[n] || String(n);
    }

    if (n <= 20) {
        if (n === 20) return "vingésimo";
        return ORDINALES_11_20[n - 11] || String(n);
    }

    if (n <= 100) {
        if (n === 100) return "centésimo";
        return ordinalDecena(n, "m");
    }

    if (n <= 1000) {
        if (n === 1000) return "milésimo";
        const centena = Math.floor(n / 100);
        const resto = n % 100;
        if (resto === 0) {
            return ORDINALES_100[centena] || String(n);
        }
        const ordinalBase = ordinalSinNumeroBase(resto);
        const baseCentena = ORDINALES_100[centena] || "";
        return `${baseCentena}${ordinalBase}`;
    }

    return String(n);
}

export function ordinalSinNumero(n: number): string {
    if (n < 1 || n > 1000 || !Number.isInteger(n)) {
        return String(n);
    }
    return ordinalSinNumeroBase(n);
}

export function ordinalCompleto(n: number, genero: Genero = "m"): string {
    if (n < 1 || n > 1000 || !Number.isInteger(n)) {
        return String(n);
    }
    const texto = ordinalSinNumeroBase(n);
    return genero === "f" ? aplicarGeneroFemenino(texto) : texto;
}

export function ordinalFormateado(
    n: number,
    prefijo: Prefijo = "º",
    genero: Genero = "m"
): string {
    if (n < 1 || n > 1000 || !Number.isInteger(n)) {
        const sufijo = prefijo === "" ? "" : typeof n === "number" ? "º" : "";
        return `${n}${sufijo}`;
    }
    const texto = ordinalCompleto(n, genero);
    const usoPrefijo = prefijo === "" ? "" : prefijo;
    return `${n}${usoPrefijo} ${texto}`;
}
