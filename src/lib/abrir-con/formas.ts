// ════════════════════════════════════════════════════════════════════════════
// Otras formas de abrir un archivo · enganche (ABR1223)
// Aquí solo está el hueco: quien sabe ejecutar programas de otros sistemas (src/lib/compat) se registra al cargar.
// Sin nadie registrado, la ventana sigue ofreciendo convertir y los programas sugeridos.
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
    blob?: Blob;
}

export interface ResultadoForma {
    ok: boolean;
    motivo?: string;
    /** El archivo tal como quedó tras editarlo en ese programa. */
    cambiado?: { ruta?: string; blob?: Blob; nombre: string };
}

export interface ProveedorFormas {
    formas(a: ArchivoParaForma): Promise<FormaDeAbrir[]> | FormaDeAbrir[];
    abrir(f: FormaDeAbrir, a: ArchivoParaForma): Promise<ResultadoForma>;
}

let proveedor: ProveedorFormas | null = null;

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
