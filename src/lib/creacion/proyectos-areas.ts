"use client";

/**
 * Áreas de trabajo de un proyecto: cada una es un documento REAL del OS (pizarra, documento, tabla o escena),
 * creado al añadirla y compartido con quien participa en el proyecto.
 */
import { createSpace, inviteToSpace, removeSpaceEditor, updateSpaceMeta } from "@/lib/spaces/spaces";
import { crearVivoDocumento } from "@/lib/vivo/documento";
import { crearVivoEscena3d } from "@/lib/vivo/escena3d";
import { crearVivoTabla } from "@/lib/vivo/tabla";
import { aclDeProyecto, type AreaTrabajoProyecto, type Proyecto } from "./proyectos-puro";

export type TipoArea = Exclude<AreaTrabajoProyecto["tipo"], "otro">;

export const TIPOS_AREA: { tipo: TipoArea; nombre: string }[] = [
    { tipo: "pizarra", nombre: "Pizarra" },
    { tipo: "documento", nombre: "Documento" },
    { tipo: "tabla", nombre: "Tabla" },
    { tipo: "escena", nombre: "Escena 3D" },
];

/** Dónde se abre el área; null si no tiene documento. */
export function rutaArea(a: Pick<AreaTrabajoProyecto, "tipo" | "referenciaId">): string | null {
    if (!a.referenciaId) return null;
    const id = encodeURIComponent(a.referenciaId);
    switch (a.tipo) {
        case "pizarra": return `/pizarra?board-space=${id}`;
        case "documento": return `/documento/${id}`;
        case "tabla": return `/tabla/${id}`;
        case "escena": return `/escena/${id}`;
        default: return null;
    }
}

async function crearDocumento(tipo: TipoArea, titulo: string): Promise<string> {
    if (tipo === "documento") return (await crearVivoDocumento(titulo)).refId;
    if (tipo === "tabla") return (await crearVivoTabla(titulo)).refId;
    if (tipo === "escena") return (await crearVivoEscena3d(titulo)).refId;
    const espacio = await createSpace({ kind: "board", title: titulo, access: "invite", doc: { blocks: [], edges: [] } });
    if (!espacio) throw new Error("No se pudo crear la pizarra. Inicia sesión e inténtalo de nuevo.");
    return espacio.id;
}

/** Abre un documento a las personas del proyecto. Solo surte efecto en los que creó esta cuenta. */
async function compartirReferencia(refId: string, p: Proyecto, yo: string | null): Promise<void> {
    const acl = aclDeProyecto(p);
    const personas: [string, "editor" | "viewer"][] = acl.grants.map((g) => [g.granteeId, g.role === "view" ? "viewer" : "editor"]);
    if (p.ownerRef.kind === "user") personas.push([p.ownerRef.id, "editor"]);
    await Promise.all(personas.filter(([id]) => id !== yo).map(([id, rol]) => inviteToSpace(refId, id, rol)));
    if (p.visibilidad === "publica") await updateSpaceMeta(refId, { access: "public" });
}

export async function crearArea(p: Proyecto, tipo: TipoArea, nombre: string, yo: string | null): Promise<AreaTrabajoProyecto> {
    const referenciaId = await crearDocumento(tipo, `${p.nombre} · ${nombre}`);
    await compartirReferencia(referenciaId, p, yo);
    return { id: `area-${crypto.randomUUID()}`, nombre, tipo, referenciaId };
}

/** Da acceso a `personas` (recién invitadas) a las áreas que ya existían. */
export async function abrirAreasA(p: Proyecto, personas: string[], rol: "editor" | "viewer"): Promise<void> {
    const refs = (p.areasTrabajo ?? []).flatMap((a) => a.referenciaId ?? []);
    await Promise.all(refs.flatMap((r) => personas.map((u) => inviteToSpace(r, u, rol))));
}

/** Quien sale del proyecto pierde también sus áreas. */
export async function cerrarAreasA(p: Proyecto, persona: string): Promise<void> {
    await Promise.all((p.areasTrabajo ?? []).flatMap((a) => (a.referenciaId ? [removeSpaceEditor(a.referenciaId, persona)] : [])));
}
