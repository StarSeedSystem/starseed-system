/**
 * MGX1220P2 · Pulso compacto de MetaGenesis (aprobado por Maggasukha el 20-12).
 * ─────────────────────────────────────────────────────────────────────────────
 * Las cuatro familias de medidores enseñan por defecto solo lo que pide atención (aviso o
 * peligro) y lo que está abierto; del resto se dice cuántas van bien (y cuántas siguen
 * midiendo, sin inventar que van bien). «Ver los N medidores» despliega la vista entera.
 * PURO: sin React ni Node. Plan: architecture/metagenesis-rediseno-1220.md §4.
 */
export const CLAVE_PULSO_COMPACTO = "starseed.metagenesis.pulso-compacto";

export interface PastillaResumible {
    readonly tono?: string;
    readonly abierto?: boolean;
    readonly cargando?: boolean;
    /** Valor que enseña; «—» es que aún no hay lectura (cuenta como «midiendo», no como «va bien»). */
    readonly valor?: string;
}

export function esAlerta(tono: string | undefined): boolean {
    return tono === "aviso" || tono === "peligro";
}

/** Qué se ve de una familia y qué se cuenta de lo que no se ve. */
export function repartirFamilia<T extends PastillaResumible>(
    items: readonly T[],
    compacto: boolean,
): { visibles: T[]; bien: number; midiendo: number } {
    if (!compacto) return { visibles: [...items], bien: 0, midiendo: 0 };
    const visibles = items.filter((m) => esAlerta(m.tono) || Boolean(m.abierto));
    const ocultas = items.filter((m) => !visibles.includes(m));
    const midiendo = ocultas.filter((m) => Boolean(m.cargando) || m.valor === "—").length;
    return { visibles, bien: ocultas.length - midiendo, midiendo };
}

/** «3 van bien · 1 midiendo»; vacío si no se ocultó nada. */
export function textoResumenFamilia(bien: number, midiendo: number): string {
    const partes: string[] = [];
    if (bien > 0) partes.push(bien === 1 ? "1 va bien" : `${bien} van bien`);
    if (midiendo > 0) partes.push(`${midiendo} midiendo`);
    return partes.join(" · ");
}

/** Texto del botón con el número real de medidores. */
export function textoVerTodos(total: number): string {
    return total === 1 ? "Ver el medidor" : `Ver los ${total} medidores`;
}
