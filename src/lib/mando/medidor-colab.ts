import type { MedioComputo } from "@/lib/mando/medios-computo";
import type { FilaMedidor } from "@/lib/mando/medidores";

type FilaMedidorCompatible = Pick<
    FilaMedidor,
    "id" | "titulo" | "estado" | "porque" | "porcentaje" | "acciones"
>;

function recortar(texto: string, max: number): string {
    if (texto.length <= max) return texto;
    return texto.slice(0, max - 1).trimEnd() + "…";
}

export function filaColab(medio: MedioComputo | null | undefined): FilaMedidorCompatible {
    const id = "colab";
    const titulo = "Colab";
    const acciones: FilaMedidor["acciones"] = [];

    if (!medio) {
        return {
            id,
            titulo,
            estado: "sin dato",
            porque: "Aún no se ha comprobado Colab.",
            porcentaje: undefined,
            acciones,
        };
    }

    switch (medio.estado) {
        case "listo": {
            const porque = `Disponible · ${medio.capacidad}`;
            return {
                id,
                titulo,
                estado: "Disponible",
                porque: recortar(porque, 120),
                porcentaje: undefined,
                acciones,
            };
        }
        case "usable": {
            const porque = `Disponible con límites · ${medio.detalle}`;
            return {
                id,
                titulo,
                estado: "Disponible con límites",
                porque: recortar(porque, 120),
                porcentaje: undefined,
                acciones,
            };
        }
        case "requiere_alex": {
            const porque = `Falta que Alex lo active · ${medio.siguiente_paso}`;
            return {
                id,
                titulo,
                estado: "Falta que Alex lo active",
                porque: recortar(porque, 120),
                porcentaje: undefined,
                acciones,
            };
        }
        case "no_disponible": {
            const porque = `No disponible · ${medio.detalle}`;
            return {
                id,
                titulo,
                estado: "No disponible",
                porque: recortar(porque, 120),
                porcentaje: undefined,
                acciones,
            };
        }
        default: {
            const porque = `Estado desconocido: ${medio.estado}`;
            return {
                id,
                titulo,
                estado: "sin dato",
                porque: recortar(porque, 120),
                porcentaje: undefined,
                acciones,
            };
        }
    }
}