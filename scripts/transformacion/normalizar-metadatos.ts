const OMITIR = Symbol("omitir");

export type ValorNormalizado =
    | string
    | number
    | null
    | ValorNormalizado[]
    | { [campo: string]: ValorNormalizado };

export type MetadatosNormalizados = Record<string, ValorNormalizado>;

type Resultado = ValorNormalizado | typeof OMITIR;

export function normalizarMetadatos(metadatos: Record<string, unknown>): MetadatosNormalizados {
    return normalizarObjeto(metadatos);
}

function normalizarValor(valor: unknown): Resultado {
    if (typeof valor === "string") return valor.trim();
    if (typeof valor === "boolean") return valor ? "true" : "false";
    if (typeof valor === "number") return valor;
    if (valor === null) return null;
    if (valor === undefined) return OMITIR;
    if (Array.isArray(valor)) return aplanar(valor);
    if (valor instanceof Date) return valor.toISOString();
    if (esObjetoPlano(valor)) return normalizarObjeto(valor);
    return OMITIR;
}

function normalizarObjeto(objeto: Record<string, unknown>): { [campo: string]: ValorNormalizado } {
    const salida: { [campo: string]: ValorNormalizado } = {};
    for (const [campo, valor] of Object.entries(objeto)) {
        const normalizado = normalizarValor(valor);
        if (normalizado === OMITIR) continue;
        salida[campo.trim().toLowerCase()] = normalizado;
    }
    return salida;
}

function aplanar(valores: unknown[]): ValorNormalizado[] {
    const salida: ValorNormalizado[] = [];
    for (const valor of valores) {
        if (Array.isArray(valor)) {
            salida.push(...aplanar(valor));
            continue;
        }
        const normalizado = normalizarValor(valor);
        if (normalizado !== OMITIR) salida.push(normalizado);
    }
    return salida;
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
    if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return false;
    const prototipo = Object.getPrototypeOf(valor);
    return prototipo === Object.prototype || prototipo === null;
}
