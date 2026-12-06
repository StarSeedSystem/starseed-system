// Detector puro de modelo Ternary Bonsai por espacio de almacenamiento (CAP1201).
// Sin importaciones externas ni side effects: quien llama aporta los GB medidos
// en el dispositivo y el módulo decide de forma determinista por rangos.

export type FormatoTernaryBonsai = "GGUF" | "ONNX" | "MLX";

export interface ModeloTernaryBonsai {
    /** Identificador estable del modelo. */
    readonly id: string;
    /** Nombre legible en español. */
    readonly nombre: string;
    /** Tamaño del archivo de pesos en GB. */
    readonly tamanoGB: number;
    /** Espacio mínimo en GB para instalarlo con margen de funcionamiento. */
    readonly minimoGB: number;
    /** Formato de los pesos del modelo. */
    readonly formato: FormatoTernaryBonsai;
}

/**
 * Catálogo de Ternary Bonsai 1,58 bits ordenado por umbral creciente.
 * Los `tamanoGB` salen de config/capas-astraura.json (disco_mb / 1024) y el
 * `minimoGB` redondea hacia arriba para dejar margen de pesos temporales y caché.
 */
export const MODELOS_TERNARY_BONSAI: readonly ModeloTernaryBonsai[] = [
    {
        id: "ternary-bonsai-1.7b",
        nombre: "Ternary Bonsai 1.7B",
        tamanoGB: 0.37,
        minimoGB: 0.5,
        formato: "GGUF",
    },
    {
        id: "ternary-bonsai-4b",
        nombre: "Ternary Bonsai 4B",
        tamanoGB: 0.86,
        minimoGB: 1,
        formato: "GGUF",
    },
    {
        id: "ternary-bonsai-8b",
        nombre: "Ternary Bonsai 8B",
        tamanoGB: 1.75,
        minimoGB: 2,
        formato: "GGUF",
    },
    {
        id: "ternary-bonsai2.5-27b",
        nombre: "Ternary Bonsai 2.5 27B",
        tamanoGB: 5.93,
        minimoGB: 6,
        formato: "GGUF",
    },
];

export interface CapacidadDetectada {
    /** Espacio de almacenamiento consultado, en GB. */
    readonly disponibleGB: number;
    /** Modelo mayor que cabe; `null` si ninguno alcanza el mínimo. */
    readonly modelo: ModeloTernaryBonsai | null;
    /** Explicación corta en español de la decisión. */
    readonly motivo: string;
}

/** Tolerancia para comparar GB de coma flotante en los umbrales. */
const TOLERANCIA_GB = 1e-9;

/**
 * Detecta el mayor modelo Ternary Bonsai que cabe en `espacioDisponibleGB`.
 * Rangos deterministas: [0;0,5) ninguno, [0,5;1) 1.7B, [1;2) 4B, [2;6) 8B y
 * [6;∞) Ternary Bonsai 2.5 27B. Lanza `Error` si el espacio no es un número
 * finito no negativo.
 */
export function detectar_capacidad_actual(
    espacioDisponibleGB: number,
): CapacidadDetectada {
    if (!Number.isFinite(espacioDisponibleGB) || espacioDisponibleGB < 0) {
        throw new Error(
            "El espacio disponible debe ser un número finito no negativo en GB.",
        );
    }

    let elegido: ModeloTernaryBonsai | null = null;
    for (const modelo of MODELOS_TERNARY_BONSAI) {
        if (espacioDisponibleGB + TOLERANCIA_GB >= modelo.minimoGB) {
            elegido = modelo;
        }
    }

    if (!elegido) {
        const minimo = MODELOS_TERNARY_BONSAI[0].minimoGB;
        return {
            disponibleGB: espacioDisponibleGB,
            modelo: null,
            motivo: `Espacio insuficiente: ${espacioDisponibleGB} GB no alcanzan el mínimo de ${minimo} GB para Ternary Bonsai.`,
        };
    }

    return {
        disponibleGB: espacioDisponibleGB,
        modelo: elegido,
        motivo: `Con ${espacioDisponibleGB} GB se usa ${elegido.nombre} (${elegido.tamanoGB} GB, formato ${elegido.formato}).`,
    };
}
