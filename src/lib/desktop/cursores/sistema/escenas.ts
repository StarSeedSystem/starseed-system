// ════════════════════════════════════════════════════════════════
// StarSeed OS — El cursor StarSeed fuera de StarSeed (CUR1221D)
// ----------------------------------------------------------------
// Las «escenas» son los cursores del sistema operativo (flecha, texto,
// espera…) dibujados con el mismo SVG del cursor vivo: una hoja <style>
// enciende solo las piezas de cada papel y fija el cuadro de la animación.
// Módulo puro: el dibujo a píxeles lo hace paquete.ts con un rasterizador.
// ════════════════════════════════════════════════════════════════

import { puntoCaliente, svgCursorStarseed } from "@/lib/desktop/cursor-starseed";

export type PapelCursor =
    | "normal" | "ayuda" | "trabajando" | "espera" | "precision" | "texto" | "no" | "enlace";

export const PAPELES: readonly PapelCursor[] = ["normal", "ayuda", "trabajando", "espera", "precision", "texto", "no", "enlace"];

/** Nombre legible (para la ayuda del paquete). */
export const NOMBRE_PAPEL: Record<PapelCursor, string> = {
    normal: "Normal (flecha)",
    ayuda: "Ayuda",
    trabajando: "Trabajando en segundo plano",
    espera: "Ocupado",
    precision: "Precisión y escritura a mano",
    texto: "Texto",
    no: "No disponible",
    enlace: "Enlace",
};

/** Cuadros de la animación: solo «trabajando» y «espera» se mueven. */
export const CUADROS_PAPEL: Record<PapelCursor, number> = {
    normal: 1, ayuda: 1, trabajando: 12, espera: 12, precision: 1, texto: 1, no: 1, enlace: 1,
};
export const MS_POR_CUADRO = 100;

export function esAnimado(papel: PapelCursor): boolean {
    return CUADROS_PAPEL[papel] > 1;
}

const OCULTAS = ".c-psup,.c-pinf,.c-pest,.c-tachado,.c-orbita,.c-flecha,.c-chispa,.c-mira,.c-texto,.c-barrido,.t-psup,.t-pinf{display:none}";

/**
 * Insignias abajo a la derecha: la chispa y la mira del cursor vivo nacen en la punta
 * y en un cursor del sistema quedarían cortadas en la esquina, así que van aquí.
 */
const INSIGNIA: Partial<Record<PapelCursor, string>> = {
    ayuda: '<g class="s-insignia"><circle cx="1330" cy="1170" r="210" fill="#00F0FF" stroke="#0A0F1D" stroke-width="34"/>'
        + '<path d="M1250 1090Q1250 1000 1330 1000Q1410 1000 1410 1080Q1410 1130 1360 1160Q1330 1180 1330 1220" fill="none" stroke="#0A0F1D" stroke-width="56" stroke-linecap="round"/>'
        + '<circle cx="1330" cy="1300" r="34" fill="#0A0F1D"/></g>',
    precision: '<g class="s-insignia"><circle cx="1330" cy="1170" r="210" fill="#0A0F1D" stroke="#00F0FF" stroke-width="34"/>'
        + '<path d="M1330 1000V1110M1330 1230V1340M1160 1170H1270M1390 1170H1500" stroke="#00F0FF" stroke-width="40" stroke-linecap="round"/>'
        + '<circle cx="1330" cy="1170" r="26" fill="#FFFFFF"/></g>',
};

/** Párpados: 0 = abierto, 1 = cerrado. El parpadeo cae en los cuadros 5 a 7 de 12. */
export function cierreDeParpado(cuadro: number, total: number): number {
    if (total < 12) return 0;
    const c = cuadro % total;
    return c === 5 ? 0.55 : c === 6 ? 1 : c === 7 ? 0.45 : 0;
}

function estiloDe(papel: PapelCursor, cuadro: number): string {
    const total = CUADROS_PAPEL[papel];
    let css = OCULTAS;
    switch (papel) {
        case "enlace":
            css += ".c-aura{opacity:.85}";
            break;
        case "no":
            css += ".c-tachado{display:inline}";
            break;
        case "texto":
            css += ".c-flecha-cuerpo{display:none}.c-texto{display:inline}";
            break;
        case "trabajando":
        case "espera": {
            const giro = Math.round((360 / total) * (cuadro % total));
            css += `.c-orbita{display:inline;transform:rotate(${giro}deg);transform-origin:500px 997px}`;
            const k = cierreDeParpado(cuadro, total);
            if (k > 0) {
                css += `.c-psup{display:inline;transform:scaleY(${k});transform-origin:500px 494px}`;
                css += `.c-pinf{display:inline;transform:scaleY(${k});transform-origin:500px 1003px}`;
            }
            if (papel === "espera") css += ".c-aura{opacity:.5}";
            break;
        }
        default:
            break;
    }
    return css;
}

/** SVG listo para pintar: un papel en un cuadro, a un alto en px. Sin datos del usuario. */
export function svgEscena(papel: PapelCursor, cuadro: number, alto: number): string {
    const base = svgCursorStarseed({ alto, conAnimacion: true, xmlns: true });
    const corte = base.indexOf(">") + 1;
    const fin = base.lastIndexOf("</svg>");
    return `${base.slice(0, corte)}<style>${estiloDe(papel, cuadro)}</style>${base.slice(corte, fin)}${INSIGNIA[papel] ?? ""}</svg>`;
}

/** Punto caliente en px enteros, dentro del lienzo cuadrado `lado × lado`. */
export function puntaDe(papel: PapelCursor, lado: number): { x: number; y: number } {
    const p = puntoCaliente(lado, papel === "texto");
    const x = Math.min(lado - 1, Math.max(0, Math.round(p.x)));
    const y = Math.min(lado - 1, Math.max(0, Math.round(p.y)));
    return { x, y };
}
