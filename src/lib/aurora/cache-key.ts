import type { Timbre } from "./timbres-catalogo";

export function claveCacheTimbre(texto: string, t: Timbre): string {
    const clonStr = t.local.clon === true ? "clon" : t.local.clon === false ? "no-clon" : "sin-clon";
    const partes: string[] = [
        t.id,
        t.local.voz,
        String(t.local.speed),
        t.local.instruct ?? "sin-instruct",
        t.local.ref ?? "sin-ref",
        clonStr,
        t.local.seed !== undefined ? String(t.local.seed) : "sin-seed",
        t.local.pitch !== undefined ? String(t.local.pitch) : "sin-pitch",
        texto.trim(),
    ];
    return partes.join("|");
}
