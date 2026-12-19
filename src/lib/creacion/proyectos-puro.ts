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
    disenoVinculado?: string | null;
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
