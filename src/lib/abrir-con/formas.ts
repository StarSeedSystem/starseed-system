// ════════════════════════════════════════════════════════════════════════════
// Otras formas de abrir un archivo · enganche (ABR1223)
// De fábrica responde src/lib/compat (programas de otros sistemas, ./programas.ts), cargado a demanda. Quien decida
// mejor se registra en su lugar. Sin formas, la ventana sigue ofreciendo convertir y los programas sugeridos.
// ════════════════════════════════════════════════════════════════════════════

export type EstadoForma = "listo" | "instalable" | "en-otra-neurona" | "no-posible";

export interface FormaDeAbrir {
    motor: string;
    titulo: string;
    estado: EstadoForma;
    motivo: string;
    // Lo que añade quien decide dónde se ejecuta. Todo opcional: una forma sin estos campos sigue valiendo.
    appId?: string;
    varianteId?: string;
    medio?: "web" | "nativa" | "contenedor" | "transmision";
    lugar?: { tipo: "aqui" | "neurona" | "nodo" | "nube"; id: string; nombre: string };
    capa?: "privada-local" | "privada-remota" | "grupo" | "publica";
    saleDelAparato?: boolean;
    recomendada?: boolean;
    /** Si es «instalable»: página oficial y orden exacta de terminal. */
    enlace?: string;
    orden?: string;
}

/** ¿El archivo tiene que salir de este aparato para abrirse así? Ante la duda, sí: entonces se pregunta. */
export function saleDelAparato(f: FormaDeAbrir): boolean {
    return f.saleDelAparato === true || f.estado === "en-otra-neurona" || (!!f.lugar && f.lugar.tipo !== "aqui");
}

export interface ArchivoParaForma {
    nombre: string;
    mime?: string;
    tamano?: number;
    ruta?: string;
    /** Lee el archivo entero. Solo se llama si la forma lo necesita: un sistema entero no cabe en memoria. */
    leer?: () => Promise<Blob>;
}

export interface ArchivoCambiado {
    ruta?: string;
    blob?: Blob;
    nombre: string;
}

export interface ResultadoForma {
    ok: boolean;
    /** Por qué no salió o, si salió, lo que escribió el programa. */
    motivo?: string;
    /** El archivo tal como quedó tras editarlo en ese programa. */
    cambiado?: ArchivoCambiado;
    /** Todos los que cambió o creó, si fueron varios. */
    cambiados?: ArchivoCambiado[];
}

export interface ProveedorFormas {
    formas(a: ArchivoParaForma): Promise<FormaDeAbrir[]> | FormaDeAbrir[];
    abrir(f: FormaDeAbrir, a: ArchivoParaForma): Promise<ResultadoForma>;
}

const programas: ProveedorFormas = {
    formas: async (a) => (await import("./programas")).formas(a),
    abrir: async (f, a) => (await import("./programas")).abrir(f, a),
};
let proveedor: ProveedorFormas | null = programas;

export function registrarFormasDeAbrir(p: ProveedorFormas | null): void {
    proveedor = p;
}

export async function formasPara(a: ArchivoParaForma): Promise<FormaDeAbrir[]> {
    try {
        return (await proveedor?.formas(a)) ?? [];
    } catch {
        return [];
    }
}

/** Si el archivo sale del aparato, hace falta el sí de la persona (`confirmado`): sin él no se envía nada. */
export async function abrirConForma(f: FormaDeAbrir, a: ArchivoParaForma, confirmado = false): Promise<ResultadoForma> {
    if (saleDelAparato(f) && !confirmado) return { ok: false, motivo: "Falta tu permiso para enviar el archivo fuera de este aparato." };
    if (!proveedor) return { ok: false, motivo: "Esa forma de abrirlo ya no está disponible." };
    try {
        return await proveedor.abrir(f, a);
    } catch (e) {
        return { ok: false, motivo: e instanceof Error ? e.message : "No se pudo abrir." };
    }
}
