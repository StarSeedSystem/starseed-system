/**
 * Informes HID para teclado y ratón/trackpad (Bluetooth HID).
 * Módulo puro, sin dependencias de Node ni efectos secundarios.
 */

export const MODIFICADORES = {
    ctrl: 0x01,
    mayus: 0x02,
    alt: 0x04,
    meta: 0x08,
} as const;

const MAPA_TECLAS: ReadonlyMap<string, number> = new Map([
    ["a", 0x04],
    ["b", 0x05],
    ["c", 0x06],
    ["d", 0x07],
    ["e", 0x08],
    ["f", 0x09],
    ["g", 0x0a],
    ["h", 0x0b],
    ["i", 0x0c],
    ["j", 0x0d],
    ["k", 0x0e],
    ["l", 0x0f],
    ["m", 0x10],
    ["n", 0x11],
    ["o", 0x12],
    ["p", 0x13],
    ["q", 0x14],
    ["r", 0x15],
    ["s", 0x16],
    ["t", 0x17],
    ["u", 0x18],
    ["v", 0x19],
    ["w", 0x1a],
    ["x", 0x1b],
    ["y", 0x1c],
    ["z", 0x1d],
    ["1", 0x1e],
    ["2", 0x1f],
    ["3", 0x20],
    ["4", 0x21],
    ["5", 0x22],
    ["6", 0x23],
    ["7", 0x24],
    ["8", 0x25],
    ["9", 0x26],
    ["0", 0x27],
    ["Enter", 0x28],
    ["Escape", 0x29],
    ["Backspace", 0x2a],
    ["Tab", 0x2b],
    [" ", 0x2c],
    ["ArrowRight", 0x4f],
    ["ArrowLeft", 0x50],
    ["ArrowDown", 0x51],
    ["ArrowUp", 0x52],
]);

export function codigoHidDeTecla(tecla: string): number | null {
    const normalizada = tecla.length === 1 ? tecla.toLowerCase() : tecla;
    return MAPA_TECLAS.get(normalizada) ?? null;
}

export function informeTeclado(teclas: readonly string[], mods: number): Uint8Array {
    const informe = new Uint8Array(8);
    informe[0] = mods & 0xff;
    informe[1] = 0;

    const codigos: number[] = [];
    for (const t of teclas) {
        const c = codigoHidDeTecla(t);
        if (c !== null) codigos.push(c);
    }

    if (codigos.length > 6) {
        for (let i = 2; i < 8; i++) informe[i] = 0x01;
    } else {
        for (let i = 0; i < codigos.length; i++) informe[i + 2] = codigos[i];
    }

    return informe;
}

export function informeSoltar(): Uint8Array {
    return new Uint8Array(8);
}

function recortar127(v: number): number {
    if (v > 127) return 127;
    if (v < -127) return -127;
    return v;
}

function aU8(v: number): number {
    const r = recortar127(v);
    return r < 0 ? r + 256 : r;
}

export function informeRaton(dx: number, dy: number, botones: number, rueda = 0): Uint8Array {
    return new Uint8Array([
        botones & 0x07,
        aU8(dx),
        aU8(dy),
        aU8(rueda),
    ]);
}

export function trocearMovimiento(dx: number, dy: number): { dx: number; dy: number }[] {
    const pasos: { dx: number; dy: number }[] = [];
    let restoX = dx;
    let restoY = dy;

    while (restoX !== 0 || restoY !== 0) {
        const pasoX = recortar127(restoX);
        const pasoY = recortar127(restoY);
        pasos.push({ dx: pasoX, dy: pasoY });
        restoX -= pasoX;
        restoY -= pasoY;
    }

    return pasos;
}
