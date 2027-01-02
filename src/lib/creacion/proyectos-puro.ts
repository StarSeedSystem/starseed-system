import type { EntityRef } from "@/lib/sync/entity-state";

export type VisibilidadProyecto = "privada" | "publica" | "compartida";
export type TipoProyecto = "personal" | "politica" | "educacion" | "cultura" | "otro";
export type RolParticipante = "owner" | "admin" | "editor" | "viewer";

export interface PermisoProyecto {
    lectura: string[];
    escritura: string[];
    admin: string[];
}

export interface ParticipanteProyecto {
    userId: string;
    rol: RolParticipante;
    agregadoEn: string;
}

export interface HitoProyecto {
    id: string;
    titulo: string;
    descripcion?: string;
    fecha: string;
    completado: boolean;
}

export interface AreaTrabajoProyecto {
    id: string;
    nombre: string;
    tipo: "pizarra" | "documento" | "tabla" | "escena" | "otro";
    referenciaId?: string;
}

/** Página, mensaje, app, archivo o web que el proyecto enlaza. */
export interface VinculoProyecto {
    id: string;
    titulo: string;
    url: string;
}

/** Copia del diseño elegido: quien participa no tiene en su cuenta los diseños de quien lo eligió. */
export interface DisenoProyecto {
    nombre: string;
    vars: Record<string, string>;
}

export interface ProyectoInput {
    nombre: string;
    descripcion: string;
    tipo: TipoProyecto;
    visibilidad: VisibilidadProyecto;
    ownerRef: EntityRef;
    entidadPadre?: EntityRef;
    areasTrabajo?: AreaTrabajoProyecto[];
    hitos?: HitoProyecto[];
    participantes?: ParticipanteProyecto[];
    permisos?: PermisoProyecto;
    vinculos?: VinculoProyecto[];
    disenoVinculado?: string | null;
    disenoDatos?: DisenoProyecto | null;
    ajustes?: {
        notificaciones: boolean;
        calendario: boolean;
    };
}

export interface Proyecto extends ProyectoInput {
    id: string;
    slug: string;
    version: number;
    creadoEn: string;
    actualizadoEn: string;
    archivado: boolean;
}

export type ProyectoUpdate = Omit<Proyecto, "id" | "version" | "creadoEn" | "slug" | "ownerRef">;

export function generarId(): string {
    return `proy-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function generarSlug(nombre: string): string {
    const base = nombre
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

export function crearProyectoPuro(input: ProyectoInput, ahora: string = new Date().toISOString()): Proyecto {
    const ownerRef = input.ownerRef;
    return {
        ...input,
        id: generarId(),
        slug: generarSlug(input.nombre),
        version: 1,
        creadoEn: ahora,
        actualizadoEn: ahora,
        archivado: false,
        ownerRef,
        permisos: input.permisos ?? { lectura: [], escritura: [], admin: [ownerRef.id] },
        participantes: input.participantes ?? [],
        areasTrabajo: input.areasTrabajo ?? [],
        hitos: input.hitos ?? [],
        ajustes: input.ajustes ?? { notificaciones: true, calendario: true },
        disenoVinculado: input.disenoVinculado ?? null,
    };
}

export function actualizarProyectoPuro(
    proyecto: Proyecto,
    cambios: Partial<Proyecto>,
    ahora: string = new Date().toISOString()
): Proyecto {
    // Campos protegidos: se ignoran aunque lleguen en los cambios.
    const { id, slug, version, creadoEn, ownerRef, archivado, actualizadoEn, ...permitido } = cambios;
    return {
        ...proyecto,
        ...permitido,
        version: proyecto.version + 1,
        actualizadoEn: ahora,
    };
}

export function archivarProyectoPuro(proyecto: Proyecto, ahora: string = new Date().toISOString()): Proyecto {
    return {
        ...proyecto,
        archivado: true,
        version: proyecto.version + 1,
        actualizadoEn: ahora,
    };
}

export function agregarParticipantePuro(
    proyecto: Proyecto,
    participante: Omit<ParticipanteProyecto, "agregadoEn">,
    ahora: string = new Date().toISOString()
): Proyecto {
    const yaExiste = (proyecto.participantes ?? []).some((p) => p.userId === participante.userId);
    if (yaExiste) return proyecto;

    return actualizarProyectoPuro(proyecto, {
        participantes: [...(proyecto.participantes ?? []), { ...participante, agregadoEn: ahora }],
    }, ahora);
}

export function quitarParticipantePuro(proyecto: Proyecto, userId: string, ahora: string = new Date().toISOString()): Proyecto {
    return actualizarProyectoPuro(proyecto, {
        participantes: (proyecto.participantes ?? []).filter((p) => p.userId !== userId),
    }, ahora);
}

/** Permisos del proyecto en el formato que entienden las reglas de la base (`es_doc_acl_allows`). */
export interface AclProyecto {
    scope: "public" | "custom" | "private";
    grants: { granteeKind: "account"; granteeId: string; role: "view" | "edit" | "admin" }[];
}

/**
 * Traduce visibilidad, participantes y permisos a la lista de acceso que va DENTRO del valor guardado. Sin ella,
 * invitar a alguien no le abría nada: la base solo dejaba leer a quien creó el proyecto.
 */
export function aclDeProyecto(p: Pick<Proyecto, "visibilidad" | "participantes" | "permisos" | "ownerRef">): AclProyecto {
    const nivel = { view: 0, edit: 1, admin: 2 } as const;
    const roles = new Map<string, "view" | "edit" | "admin">();
    const poner = (id: string, rol: "view" | "edit" | "admin") => {
        const previo = roles.get(id);
        if (id && id !== p.ownerRef.id && (!previo || nivel[rol] > nivel[previo])) roles.set(id, rol);
    };
    for (const x of p.participantes ?? []) poner(x.userId, x.rol === "viewer" ? "view" : x.rol === "editor" ? "edit" : "admin");
    for (const id of p.permisos?.lectura ?? []) poner(id, "view");
    for (const id of p.permisos?.escritura ?? []) poner(id, "edit");
    for (const id of p.permisos?.admin ?? []) poner(id, "admin");
    const grants = [...roles].map(([granteeId, role]) => ({ granteeKind: "account" as const, granteeId, role }));
    return { scope: p.visibilidad === "publica" ? "public" : grants.length ? "custom" : "private", grants };
}

/** Dirección que se puede enlazar: una ruta del OS o una web https. Cualquier otra (`javascript:`…) da null. */
export function urlVinculo(texto: string): string | null {
    const t = texto.trim();
    if (t.startsWith("/") && !t.startsWith("//") && !t.includes("\\")) return t;
    try {
        const u = new URL(t);
        return u.protocol === "https:" ? u.href : null;
    } catch {
        return null;
    }
}

export function puedeLeer(proyecto: Proyecto, userId: string): boolean {
    if (proyecto.visibilidad === "publica") return true;
    if (proyecto.ownerRef.id === userId) return true;
    if (proyecto.permisos?.lectura?.includes(userId)) return true;
    if (proyecto.permisos?.escritura?.includes(userId)) return true;
    if (proyecto.permisos?.admin?.includes(userId)) return true;
    if (proyecto.participantes?.some((p) => p.userId === userId)) return true;
    return false;
}

export function puedeEscribir(proyecto: Proyecto, userId: string): boolean {
    if (proyecto.ownerRef.id === userId) return true;
    if (proyecto.permisos?.escritura?.includes(userId)) return true;
    if (proyecto.permisos?.admin?.includes(userId)) return true;
    const participante = proyecto.participantes?.find((p) => p.userId === userId);
    return participante?.rol === "editor" || participante?.rol === "admin";
}

export function puedeAdministrar(proyecto: Proyecto, userId: string): boolean {
    if (proyecto.ownerRef.id === userId) return true;
    if (proyecto.permisos?.admin?.includes(userId)) return true;
    const participante = proyecto.participantes?.find((p) => p.userId === userId);
    return participante?.rol === "admin";
}
