function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function aplanarUnNivel(array: unknown[]): unknown[] {
    const resultado: unknown[] = [];
    for (const elemento of array) {
        if (Array.isArray(elemento)) {
            resultado.push(...elemento);
        } else {
            resultado.push(elemento);
        }
    }
    return resultado;
}

function normalizarValor(valor: unknown): unknown {
    if (typeof valor === "string") {
        return valor.trim();
    }
    if (typeof valor === "number") {
        return Math.round(valor * 100) / 100;
    }
    if (typeof valor === "boolean") {
        return valor ? "true" : "false";
    }
    if (Array.isArray(valor)) {
        return aplanarUnNivel(valor).map(normalizarValor);
    }
    if (esObjetoPlano(valor)) {
        const resultado: Record<string, unknown> = {};
        for (const [clave, val] of Object.entries(valor)) {
            resultado[clave] = normalizarValor(val);
        }
        return resultado;
    }
    return valor;
}

export function normalizarValores(objeto: Record<string, unknown>): Record<string, unknown> {
    if (!esObjetoPlano(objeto)) {
        return {};
    }
    return normalizarValor(objeto) as Record<string, unknown>;
}