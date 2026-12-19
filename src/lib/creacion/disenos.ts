"use client";

/**
 * Modelo de Diseños — Centro de Creación (DIS1218A)
 * Temas, estilos e identidades gráficas con tokens, referencias y recursos.
 * Contrato §4.4: architecture/centro-creacion-biblioteca-calendarios-1218.md
 */

export type DisenoTipo = "tema" | "estilo" | "identidad";

export interface DisenoTokens {
    colores: Record<string, string>;
    tipografias: Record<string, string>;
    radios: Record<string, string>;
    espaciado: Record<string, string>;
    sombras: Record<string, string>;
    movimiento: Record<string, string>;
}

export type ReferenciaFormato = "biblioteca" | "url" | "canal";

export interface DisenoReferencia {
    id: string;
    formato: ReferenciaFormato;
    valor: string;
    descripcion?: string;
}

export type VinculoTipo = "proyecto" | "perfil" | "pagina" | "grupo" | "agente" | "bot" | "cerebro";

export interface DisenoVinculo {
    tipo: VinculoTipo;
    id: string;
    etiqueta?: string;
}

export type Visibilidad = "privada" | "publica" | "malla";

export interface Diseno {
    id: string;
    nombre: string;
    tipo: DisenoTipo;
    tokens: DisenoTokens;
    referencias: DisenoReferencia[];
    recursos: DisenoReferencia[];
    vinculos: DisenoVinculo[];
    visibilidad: Visibilidad;
    version: number;
    autor: string;
    creadoEn: number;
    actualizadoEn: number;
}

export interface CrearDisenoInput {
    nombre: string;
    tipo: DisenoTipo;
    tokens: Partial<DisenoTokens>;
    referencias?: DisenoReferencia[];
    recursos?: DisenoReferencia[];
    vinculos?: DisenoVinculo[];
    visibilidad?: Visibilidad;
    autor: string;
}

export interface EditarDisenoInput {
    nombre?: string;
    tipo?: DisenoTipo;
    tokens?: Partial<DisenoTokens>;
    referencias?: DisenoReferencia[];
    recursos?: DisenoReferencia[];
    vinculos?: DisenoVinculo[];
    visibilidad?: Visibilidad;
}

export interface ContrasteResultado {
    pares: Array<{
        texto: string;
        fondo: string;
        ratio: number;
        pasaAA: boolean;
        pasaAALarge: boolean;
    }>;
    todosPasanAA: boolean;
}

export type AmbitoAplicacion = "os" | "pagina" | "proyecto";

export interface AplicarDisenoInput {
    diseno: Diseno;
    ambito: AmbitoAplicacion;
    objetivoId?: string;
}

function generarId(): string {
    return `dsg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function ahora(): number {
    return Date.now();
}

function tokensPorDefecto(): DisenoTokens {
    return {
        colores: {},
        tipografias: {},
        radios: {},
        espaciado: {},
        sombras: {},
        movimiento: {},
    };
}

export function crearDiseno(input: CrearDisenoInput): Diseno {
    const id = generarId();
    const timestamp = ahora();
    return {
        id,
        nombre: input.nombre,
        tipo: input.tipo,
        tokens: { ...tokensPorDefecto(), ...input.tokens },
        referencias: input.referencias ?? [],
        recursos: input.recursos ?? [],
        vinculos: input.vinculos ?? [],
        visibilidad: input.visibilidad ?? "privada",
        version: 1,
        autor: input.autor,
        creadoEn: timestamp,
        actualizadoEn: timestamp,
    };
}

function deepMergeTokens(
    base: DisenoTokens,
    overlay: Partial<DisenoTokens>
): DisenoTokens {
    const resultado = { ...base };
    for (const [categoria, valores] of Object.entries(overlay)) {
        if (valores && typeof valores === "object") {
            resultado[categoria as keyof DisenoTokens] = {
                ...(base[categoria as keyof DisenoTokens] ?? {}),
                ...valores,
            } as DisenoTokens[keyof DisenoTokens];
        }
    }
    return resultado;
}

export function editarDiseno(diseno: Diseno, input: EditarDisenoInput): Diseno {
    return {
        ...diseno,
        nombre: input.nombre ?? diseno.nombre,
        tipo: input.tipo ?? diseno.tipo,
        tokens: input.tokens ? deepMergeTokens(diseno.tokens, input.tokens) : diseno.tokens,
        referencias: input.referencias ?? diseno.referencias,
        recursos: input.recursos ?? diseno.recursos,
        vinculos: input.vinculos ?? diseno.vinculos,
        visibilidad: input.visibilidad ?? diseno.visibilidad,
        actualizadoEn: ahora(),
    };
}

export function versionarDiseno(diseno: Diseno): Diseno {
    return {
        ...diseno,
        version: diseno.version + 1,
        actualizadoEn: ahora(),
    };
}

function luminanceHex(hex: string): number {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const R = toLinear(r);
    const G = toLinear(g);
    const B = toLinear(b);
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrasteRatio(hex1: string, hex2: string): number {
    const l1 = luminanceHex(hex1);
    const l2 = luminanceHex(hex2);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

export function validarContrasteAA(
    pares: Array<{ texto: string; fondo: string }>
): ContrasteResultado {
    const resultados = pares.map(({ texto, fondo }) => {
        const ratio = contrasteRatio(texto, fondo);
        return {
            texto,
            fondo,
            ratio: Math.round(ratio * 100) / 100,
            pasaAA: ratio >= 4.5,
            pasaAALarge: ratio >= 3,
        };
    });
    return {
        pares: resultados,
        todosPasanAA: resultados.every((r) => r.pasaAA),
    };
}

function aplanarTokens(tokens: DisenoTokens, prefijo = ""): Record<string, string> {
    const resultado: Record<string, string> = {};
    for (const [categoria, valores] of Object.entries(tokens) as [string, Record<string, string>][]) {
        for (const [clave, valor] of Object.entries(valores)) {
            const nombreCompleto = prefijo
                ? `--${prefijo}-${categoria}-${clave}`
                : `--${categoria}-${clave}`;
            resultado[nombreCompleto] = valor;
        }
    }
    return resultado;
}

export function tokensACssVariables(
    tokens: DisenoTokens,
    opciones?: { prefijo?: string; alcance?: AmbitoAplicacion }
): Record<string, string> {
    const prefijo = opciones?.prefijo ?? "";
    const variables = aplanarTokens(tokens, prefijo);

    const alcance = opciones?.alcance;
    if (alcance === "os") {
        return variables;
    }
    if (alcance === "pagina") {
        const scoped: Record<string, string> = {};
        for (const [k, v] of Object.entries(variables)) {
            scoped[`${k}-page`] = v;
        }
        return scoped;
    }
    if (alcance === "proyecto") {
        const scoped: Record<string, string> = {};
        for (const [k, v] of Object.entries(variables)) {
            scoped[`${k}-project`] = v;
        }
        return scoped;
    }
    return variables;
}

export function aplicarDiseno(input: AplicarDisenoInput): Record<string, string> {
    const { diseno, ambito, objetivoId } = input;
    const variables = tokensACssVariables(diseno.tokens, { alcance: ambito });

    if (typeof document !== "undefined") {
        const root = document.documentElement;
        for (const [prop, valor] of Object.entries(variables)) {
            root.style.setProperty(prop, valor);
        }
        if (objetivoId && ambito !== "os") {
            const elemento = document.getElementById(objetivoId);
            if (elemento) {
                for (const [prop, valor] of Object.entries(variables)) {
                    elemento.style.setProperty(prop, valor);
                }
            }
        }
    }
    return variables;
}