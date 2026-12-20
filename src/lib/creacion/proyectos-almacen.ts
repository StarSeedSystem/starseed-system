import { getEntityState, setEntityStateChecked, type EntityRef } from "@/lib/sync/entity-state";
import { uidActual } from "@/lib/consumo/usuario";
import {
    crearProyectoPuro,
    actualizarProyectoPuro,
    archivarProyectoPuro,
    agregarParticipantePuro,
    quitarParticipantePuro,
    puedeLeer,
    puedeEscribir,
    puedeAdministrar,
    type VisibilidadProyecto,
    type TipoProyecto,
    type RolParticipante,
    type PermisoProyecto,
    type ParticipanteProyecto,
    type HitoProyecto,
    type AreaTrabajoProyecto,
    type ProyectoInput,
    type Proyecto,
    type ProyectoUpdate,
} from "./proyectos-puro";
import { agendar, desagendarConEvento } from "@/lib/calendario/agendar";
import {
    planearCalendarioProyecto,
    diferenciarCalendario,
    datosWidgetProyecto,
    eventoDeProyecto,
    fechaDia,
    type EntradaCalendarioProyecto,
    type DatosWidgetProyecto,
} from "./proyectos-calendario";

export {
    type VisibilidadProyecto, type TipoProyecto, type RolParticipante,
    type PermisoProyecto, type ParticipanteProyecto, type HitoProyecto,
    type AreaTrabajoProyecto, type ProyectoInput, type Proyecto, type ProyectoUpdate, type EntityRef,
    puedeLeer, puedeEscribir, puedeAdministrar,
};

const K_PROYECTOS = "proyectos";
const K_PROYECTO = "proyecto:";

const keyProyectos = (r: EntityRef) => `${K_PROYECTOS}:${r.kind}:${r.id}`;
const keyProyecto = (r: EntityRef, id: string) => `${K_PROYECTO}${id}:${r.kind}:${r.id}`;

async function getOwnerRef(input?: EntityRef): Promise<EntityRef | null> {
    if (input) return input;
    const uid = await uidActual();
    return uid ? { kind: "user", id: uid } : null;
}

async function writeProyecto(ref: EntityRef, id: string, value: Proyecto): Promise<Proyecto> {
    const res = await setEntityStateChecked(ref, keyProyecto(ref, id), value);
    if (res.error) throw new Error(res.error);
    return value;
}

async function readProyecto(ref: EntityRef, id: string): Promise<Proyecto | null> {
    const row = await getEntityState<Proyecto>(ref, keyProyecto(ref, id));
    return row?.value ?? null;
}

// Capa «proyectos» del calendario: agenda, actualiza o quita según lo que el proyecto pide ahora.
function agendarEntrada(e: EntradaCalendarioProyecto): void {
    agendar({ ...e.item, reminders: e.avisos }, "proyectos");
}

function sincronizarCalendario(antes: Proyecto | null, despues: Proyecto): void {
    const c = diferenciarCalendario(antes ? planearCalendarioProyecto(antes) : [], planearCalendarioProyecto(despues));
    [...c.agendar, ...c.actualizar].forEach(agendarEntrada);
    c.quitar.forEach((id) => desagendarConEvento(id));
}

/** Un evento del proyecto crea su evento del OS (con avisos por defecto). Devuelve false si la fecha no vale. */
export function agendarEventoProyecto(
    p: Pick<Proyecto, "id" | "nombre" | "visibilidad">,
    ev: { id: string; titulo: string; fecha: string; hora?: string; lugar?: string },
): boolean {
    const e = eventoDeProyecto(p, ev);
    if (e) agendarEntrada(e);
    return e !== null;
}

/** Datos listos para el widget «Proyecto»: próximo hito y avance. `hoy` es YYYY-MM-DD (por defecto, hoy). */
export async function datosWidget(id: string, ownerRef?: EntityRef, hoy?: string): Promise<DatosWidgetProyecto | null> {
    const p = await obtenerProyecto(id, ownerRef);
    return p ? datosWidgetProyecto(p, hoy ?? fechaDia(new Date().toISOString()) ?? "") : null;
}

async function updateIndex(ref: EntityRef, id: string, add: boolean): Promise<void> {
    const row = await getEntityState<string[]>(ref, keyProyectos(ref));
    let ids = row?.value ?? [];
    ids = add ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id);
    await setEntityStateChecked(ref, keyProyectos(ref), ids);
}

export async function crearProyecto(input: ProyectoInput): Promise<Proyecto> {
    const ref = await getOwnerRef(input.ownerRef);
    if (!ref) throw new Error("Sin sesión");
    const p = crearProyectoPuro({ ...input, ownerRef: ref });
    await writeProyecto(ref, p.id, p);
    await updateIndex(ref, p.id, true);
    sincronizarCalendario(null, p);
    return p;
}

export async function obtenerProyecto(id: string, ownerRef?: EntityRef): Promise<Proyecto | null> {
    const ref = await getOwnerRef(ownerRef);
    return ref ? readProyecto(ref, id) : null;
}

export interface FiltrosListado {
    ownerRef?: EntityRef;
    visibilidad?: VisibilidadProyecto;
    entidadPadre?: EntityRef;
    incluirArchivados?: boolean;
}

export async function listarProyectos(f: FiltrosListado = {}): Promise<Proyecto[]> {
    const ref = await getOwnerRef(f.ownerRef);
    if (!ref) return [];
    const ids = (await getEntityState<string[]>(ref, keyProyectos(ref)))?.value ?? [];
    const out: Proyecto[] = [];
    for (const id of ids) {
        const p = await readProyecto(ref, id);
        if (!p) continue;
        if (!f.incluirArchivados && p.archivado) continue;
        if (f.visibilidad && p.visibilidad !== f.visibilidad) continue;
        if (f.entidadPadre && p.entidadPadre?.id !== f.entidadPadre.id) continue;
        out.push(p);
    }
    out.sort((a, b) => +new Date(b.actualizadoEn) - +new Date(a.actualizadoEn));
    return out;
}

async function modify(id: string, ownerRef: EntityRef | undefined, fn: (p: Proyecto) => Proyecto): Promise<Proyecto | null> {
    const ref = await getOwnerRef(ownerRef);
    if (!ref) return null;
    const p = await readProyecto(ref, id);
    if (!p) return null;
    const updated = fn(p);
    const guardado = await writeProyecto(ref, id, updated);
    sincronizarCalendario(p, guardado);
    return guardado;
}

// Acepta el cuerpo crudo: actualizarProyectoPuro descarta los campos protegidos.
export const actualizarProyecto = (id: string, c: Partial<Proyecto>, r?: EntityRef) =>
    modify(id, r, (p) => actualizarProyectoPuro(p, c));

export const archivarProyecto = (id: string, r?: EntityRef) =>
    modify(id, r, archivarProyectoPuro);

export const agregarParticipante = (id: string, pt: Omit<ParticipanteProyecto, "agregadoEn">, r?: EntityRef) =>
    modify(id, r, (p) => agregarParticipantePuro(p, pt));

export const quitarParticipante = (id: string, uid: string, r?: EntityRef) =>
    modify(id, r, (p) => quitarParticipantePuro(p, uid));
