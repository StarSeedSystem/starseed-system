/**
 * Módulo de validación para el sistema capacidad-1002.
 */

export interface ResultadoValidacion {
    válido: boolean;
    errores: string[];
}

/**
 * Valida los datos del sistema capacidad-1002.
 */
export function validar(datos: unknown): ResultadoValidacion {
    const errores: string[] = [];

    if (!datos || typeof datos !== "object") {
        return {
            válido: false,
            errores: ["Los datos deben ser un objeto no nulo."],
        };
    }

    const d = datos as { id: unknown; capacidad: unknown };

    if (typeof d.id !== "number") {
        errores.push("El campo 'id' debe ser un número.");
    }
    if (typeof d.capacidad !== "number" || d.capacidad < 0 || d.capacidad > 1000) {
        errores.push("El campo 'capacidad' debe ser un número entre 0 y 1000.");
    }

    return {
        válido: errores.length === 0,
        errores,
    };
}
