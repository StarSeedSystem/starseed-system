import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(__dirname, "..", "..");
const CONFIG_PATH = join(RAIZ, "src", "config", "capacidad-1002.json");

export interface ParametrosPorDefecto {
    maxAgentes: number;
    memoriaMaximaMB: number;
    tiempoLatidoSegundos: number;
    habilitarHistorial: boolean;
    consumoSupabaseLIMITE_DIA: number;
}

export interface ReglaValidacion {
    maxAgentesDebeSerEnteroPositivo: string;
    memoriaMaximaDebeSerMultipleDe100: string;
    tiempoLatidoRangoValido: string;
    habilitarHistorialBooleano: string;
    consumoSupabaseLIMITE_DIAEnteroPositivo: string;
}

export interface ConfiguracionCapacidad1002 {
    nombre: string;
    version: string;
    parametrosPorDefecto: ParametrosPorDefecto;
    reglasValidacion: ReglaValidacion;
}

export function leerConfiguracion(): ConfiguracionCapacidad1002 {
    const contenido = readFileSync(CONFIG_PATH, "utf8");
    return JSON.parse(contenido);
}

export function obtenerParametrosPorDefecto(): ParametrosPorDefecto {
    const config = leerConfiguracion();
    return config.parametrosPorDefecto;
}

export function obtenerReglasValidacion(): ReglaValidacion {
    const config = leerConfiguracion();
    return config.reglasValidacion;
}

export function validarParametros(parametrosParciales: Partial<ParametrosPorDefecto>): string[] {
    const config = leerConfiguracion();
    const errores: string[] = [];

    if (parametrosParciales.maxAgentes !== undefined) {
        if (!Number.isInteger(parametrosParciales.maxAgentes) || parametrosParciales.maxAgentes < 1) {
            errores.push(config.reglasValidacion.maxAgentesDebeSerEnteroPositivo);
        }
    }

    if (parametrosParciales.memoriaMaximaMB !== undefined) {
        if (parametrosParciales.memoriaMaximaMB % 64 !== 0) {
            errores.push(config.reglasValidacion.memoriaMaximaDebeSerMultipleDe100);
        }
    }

    if (parametrosParciales.tiempoLatidoSegundos !== undefined) {
        if (parametrosParciales.tiempoLatidoSegundos < 60 || parametrosParciales.tiempoLatidoSegundos > 600) {
            errores.push(config.reglasValidacion.tiempoLatidoRangoValido);
        }
    }

    if (parametrosParciales.habilitarHistorial !== undefined) {
        if (typeof parametrosParciales.habilitarHistorial !== "boolean") {
            errores.push(config.reglasValidacion.habilitarHistorialBooleano);
        }
    }

    if (parametrosParciales.consumoSupabaseLIMITE_DIA !== undefined) {
        if (!Number.isInteger(parametrosParciales.consumoSupabaseLIMITE_DIA) || parametrosParciales.consumoSupabaseLIMITE_DIA < 1) {
            errores.push(config.reglasValidacion.consumoSupabaseLIMITE_DIAEnteroPositivo);
        }
    }

    return errores;
}

export function aplicarParametrosALocal(parametros: Partial<ParametrosPorDefecto>): void {
    const errores = validarParametros(parametros);
    if (errores.length > 0) {
        throw new Error(`Errores de validación: ${errores.join(", ")}`);
    }
    const configActual = leerConfiguracion();
    const configActualizada = {
        ...configActual,
        parametrosPorDefecto: {
            ...configActual.parametrosPorDefecto,
            ...parametros,
        },
    };
    // Solo inspecta, no escribe en disco (sin efectos secundarios)
    console.log("Parámetros aplicados inspección:", configActualizada.parametrosPorDefecto);
}