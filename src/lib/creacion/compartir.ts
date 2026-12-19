"use client";

import type { LibraryPackage } from "@/lib/library/packages";

export interface HerramientaCreacionInput {
    id: string;
    nombre: string;
    descripcion: string;
    icono: string;
    area: string;
    version: string;
    autor: string;
    visibilidad?: "publica" | "privada" | "malla";
    ruta?: string;
    configuracion?: Record<string, unknown>;
}

export function empaquetarHerramientaCreacion(
    input: HerramientaCreacionInput
): LibraryPackage {
    const visibilidad = input.visibilidad ?? "privada";
    const ruta = input.ruta ?? `/crear?area=${input.area}`;

    return {
        id: input.id,
        kind: "tool",
        name: input.nombre,
        description: input.descripcion,
        icon: input.icono,
        tags: ["herramienta-creacion", input.area],
        version: input.version,
        author: input.autor,
        sourceRepoId: "starseed-creacion",
        free: true,
        payload: {
            area: input.area,
            ruta,
            configuracion: input.configuracion ?? {},
            visibilidad,
        },
    };
}

export function crearEnlaceDirecto(id: string): string {
    return `/crear/h/${encodeURIComponent(id)}`;
}

export type HerramientaAcceso = "concedido" | "denegado";

export interface HerramientaResuelta {
    encontrada: boolean;
    acceso: HerramientaAcceso;
    paquete?: LibraryPackage;
    mensaje?: string;
}

export async function resolverHerramientaCompartida(
    id: string
): Promise<HerramientaResuelta> {
    const { findPackage, isInstalled } = await import("@/lib/library/packages");

    const paquete = findPackage(id);

    if (!paquete) {
        return {
            encontrada: false,
            acceso: "denegado",
            mensaje: "Esta herramienta no existe o no está disponible.",
        };
    }

    if (paquete.kind !== "tool") {
        return {
            encontrada: false,
            acceso: "denegado",
            mensaje: "Esta herramienta no existe o no está disponible.",
        };
    }

    const visibilidad = (paquete.payload?.visibilidad as string) ?? "privada";

    if (visibilidad === "publica" || visibilidad === "malla") {
        return {
            encontrada: true,
            acceso: "concedido",
            paquete,
        };
    }

    if (visibilidad === "privada") {
        const instalada = isInstalled(id);
        if (instalada) {
            return {
                encontrada: true,
                acceso: "concedido",
                paquete,
            };
        }
        return {
            encontrada: true,
            acceso: "denegado",
            mensaje: "Esta herramienta es privada.",
        };
    }

    return {
        encontrada: true,
        acceso: "denegado",
        mensaje: "Visibilidad desconocida.",
    };
}
