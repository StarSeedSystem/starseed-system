// src/lib/creacion/centro-creacion-puro.ts
// Lógica pura del Centro de Creación para testing.
// Sin red, sin disco, sin node:*.

export type AreaId = "lienzo" | "editor" | "fragua" | "pizarras" | "publicar" | "entidades";

export function mapearAreaAId(area: string): AreaId {
    const mapping: Record<string, AreaId> = {
        lienzo: "lienzo",
        editor: "editor",
        fragua: "fragua",
        pizarras: "pizarras",
        publicar: "publicar",
        entidades: "entidades",
    };
    return mapping[area] ?? "lienzo";
}

export interface PestanaConArea {
    area: string;
    nombre: string;
    id: string;
}

export function areaIdDePestana(p: PestanaConArea): AreaId {
    return p.area as AreaId;
}