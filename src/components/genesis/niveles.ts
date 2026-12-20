/*
 * niveles — los tres niveles de Genesis y cuál se abre al entrar (GEN1220A, 2026-12-20).
 * Contrato: architecture/genesis-niveles-malla-universal-estaciones.md §A.1b.
 * Módulo puro (sin React ni `node:*`): lo usan `/genesis` (selector) y `/metagenesis` (tira de pestañas).
 */

export type NivelGenesis = "mi" | "poli" | "meta";

export const CLAVE_NIVEL = "starseed.genesis.nivel.v1";

export const NIVELES_GENESIS: readonly { id: NivelGenesis; nombre: string; que: string }[] = [
    { id: "mi", nombre: "Genesis", que: "Tu cuenta: perfil, páginas, apariencia, dock, tableros y agentes." },
    { id: "poli", nombre: "PoliGenesis", que: "Los grupos y páginas que gestionas, con su rol y su modo de gobierno." },
    { id: "meta", nombre: "MetaGenesis", que: "El código del OS: olas, enjambre, publicación. Solo desarrolladores." },
];

/** Nivel pedido por la URL (los enlaces de la consola con ?pestana= o ?ambito= son de MetaGenesis). */
export function nivelDeLaUrl(params: URLSearchParams): NivelGenesis | null {
    const n = params.get("nivel");
    if (n === "mi" || n === "poli" || n === "meta") return n;
    if (params.get("pestana") || params.get("ambito")) return "meta";
    if (params.get("entidad")) return "poli";
    return null;
}

/**
 * Nivel con el que se abre Genesis. Manda lo que pide el enlace; si no pide nada, lo último elegido
 * SOLO si es Genesis o PoliGenesis (nunca se salta solo a MetaGenesis); y si no, Genesis.
 * Un enlace a MetaGenesis sin acceso abre Genesis (`sinAcceso: true` para explicarlo).
 */
export function nivelInicial(pedido: NivelGenesis | null, guardado: string | null, acceso: boolean): { nivel: NivelGenesis; sinAcceso: boolean } {
    if (pedido === "meta") return acceso ? { nivel: "meta", sinAcceso: false } : { nivel: "mi", sinAcceso: true };
    if (pedido) return { nivel: pedido, sinAcceso: false };
    if (guardado === "poli" || guardado === "mi") return { nivel: guardado, sinAcceso: false };
    return { nivel: "mi", sinAcceso: false };
}

/** Dirección de cada pestaña vista desde fuera de /genesis (la tira de /metagenesis). */
export function rutaDeNivel(n: NivelGenesis): string {
    return n === "meta" ? "/metagenesis" : `/genesis?nivel=${n}`;
}
