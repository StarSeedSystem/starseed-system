// src/lib/mando/medidor-colab.ts
// Módulo puro: fila de Colab para el medidor de Génesis.

import type { MedioComputo } from "@/lib/mando/medios-computo";
import type { FilaMedidor } from "@/lib/mando/medidores";

export type FilaMedidorCompatible = Pick<
    FilaMedidor,
    "id" | "titulo" | "estado" | "porcentaje" | "porque" | "acciones"
>;

export function filaColab(medio: MedioComputo | null | undefined): FilaMedidorCompatible {
    const base: FilaMedidorCompatible = {
        id: "colab",
        titulo: "Colab",
        estado: "sin dato",
        porcentaje: undefined,
        porque: "Aún no se ha comprobado Colab.",
        acciones: [],
    };

    if (!medio) return base;

    const recortar = (texto: string): string => (texto.length > 120 ? texto.slice(0, 117) + "…" : texto);

    switch (medio.estado) {
        case "listo":
            return {
                ...base,
                estado: "Disponible",
                porque: recortar(medio.capacidad),
            };
        case "usable":
            return {
                ...base,
                estado: "Disponible con límites",
                porque: recortar(medio.detalle),
            };
        case "requiere_alex":
            return {
                ...base,
                estado: "Falta que Alex lo active",
                porque: recortar(medio.siguiente_paso),
            };
        case "no_disponible":
            return {
                ...base,
                estado: "No disponible",
                porque: recortar(medio.detalle),
            };
        default:
            return base;
    }
}