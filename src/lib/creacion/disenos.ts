/**
 * Diseno — temas, estilos e identidades gráficas como proyectos propios o vinculados.
 * Contrato §4.4: Diseno {id, nombre, tipo: tema|estilo|identidad,
 *   tokens {colores, tipografias, radios, espaciado, sombras, movimiento},
 *   referencias[] y recursos[] (archivo de la Biblioteca, URL, archivo de canal),
 *   vinculos[] (proyecto, perfil, página, grupo, agente, bot, cerebro),
 *   visibilidad, version, autor}.
 *
 * Módulo puro: entrada → salida, sin red, sin disco, sin procesos lanzados.
 * No usa vi.mock ni importa route.ts desde tests.
 */

export type CanalRecurso = "biblioteca" | "url" | "archivo";

export interface Recurso {
    id: string;
    tipo: CanalRecurso;
    url?: string;
    nombre?: string;
}

export type VinculoTipo = "proyecto" | "perfil" | "pagina" | "grupo" | "agente" | "bot" | "cerebro";

export interface Vinculo {
    tipo: VinculoTipo;
    id?: string;
    objetivo?: string;
}

export interface TokensDiseno {
    colores: Record<string, string>;
    tipografias: Record<string, string>;
    radios: Record<string, string>;
    espaciado: Record<string, string>;
    sombras: Record<string, string>;
    movimiento: Record<string, string>;
}

export type TipoDiseno = "tema" | "estilo" | "identidad";

export interface Diseno {
    id: string;
    nombre: string;
    tipo: TipoDiseno;
    tokens: TokensDiseno;
    referencias: Recurso[];
    vinculos: Vinculo[];
    visibilidad: "privada" | "publica" | "malla";
    version: number;
    autor: string;
}

export function crearDiseno(
    nombre: string,
    tipo: TipoDiseno,
    tokens: TokensDiseno,
    autor: string
): Diseno {
    const id = `${tipo}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const diseno: Diseno = {
        id,
        nombre,
        tipo,
        tokens,
        referencias: [],
        vinculos: [],
        visibilidad: "privada",
        version: 1,
        autor,
    };
    return diseno;
}

export function editarDiseno(
    diseno: Diseno,
    updates: Partial<Omit<Diseno, "id">>
): Diseno {
    const actualizado: Diseno = {
        ...diseno,
        ...updates,
        version: diseno.version + 1,
    };
    return actualizado;
}

export function versionarDiseno(diseno: Diseno): Diseno {
    return {
        ...diseno,
        version: diseno.version + 1,
    };
}

export function validarContraste(texto: string, fondo: string): { razon: number; aprobadoAA: true | false } {
    const luminosidad = (hex: string): number => {
        const hexClean = hex.replace("#", "");
        const bigint = parseInt(hexClean, 16);
        const r = (bigint >> 16) & 255;
        const g = (bigint >> 8) & 255;
        const b = bigint & 255;
        const toLumin = (c: number) => {
            const cNorm = c / 255;
            return cNorm <= 0.03928 ? cNorm / 12.92 : Math.pow((cNorm + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * toLumin(r) + 0.7152 * toLumin(g) + 0.0722 * toLumin(b);
    };

    const L1 = luminosidad(texto);
    const L2 = luminosidad(fondo);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const aprobadoAA = ratio >= 4.5;
    return { razon: Number(ratio.toFixed(2)), aprobadoAA };
}

export function tokensACSS(tokens: TokensDiseno): Record<string, string> {
    const resultado: Record<string, string> = {};

    for (const [key, value] of Object.entries(tokens.colores)) {
        resultado[`--color-${key}`] = value;
    }
    for (const [key, value] of Object.entries(tokens.tipografias)) {
        resultado[`--font-${key}`] = value;
    }
    for (const [key, value] of Object.entries(tokens.radios)) {
        resultado[`--radius-${key}`] = value;
    }
    for (const [key, value] of Object.entries(tokens.espaciado)) {
        resultado[`--space-${key}`] = value;
    }
    for (const [key, value] of Object.entries(tokens.sombras)) {
        resultado[`--shadow-${key}`] = value;
    }
    for (const [key, value] of Object.entries(tokens.movimiento)) {
        resultado[`--motion-${key}`] = value;
    }

    return resultado;
}

export function aplicarDisenoA(diseno: Diseno, ambito: "OS" | "pagina" | "proyecto"): Record<string, string> {
    return tokensACSS(diseno.tokens);
}

export function esMismoDiseno(a: Diseno, b: Diseno): boolean {
    return a.id === b.id && a.version === b.version;
}