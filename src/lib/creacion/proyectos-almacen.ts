import { createClient } from "@/utils/supabase/client";
import { deviceId, getEntityState, getEntityStateChecked, setEntityStateChecked, type EntityKind, type EntityRef } from "@/lib/sync/entity-state";
import { uidActual } from "@/lib/consumo/usuario";
import { senalEsencial } from "@/lib/consumo/guardian";
import {
    crearProyectoPuro,
    actualizarProyectoPuro,
    archivarProyectoPuro,
    agregarParticipantePuro,
    quitarParticipantePuro,
    puedeLeer,
    puedeEscribir,
    puedeAdministrar,
    aclDeProyecto,
    type AclProyecto,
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

/** Lo guardado: el proyecto y, dentro, quién puede leerlo y editarlo (lo comprueba la base). */
type ProyectoGuardado = Proyecto & { acl?: AclProyecto };

/** El dueño manda la fila, no el valor: así nadie se atribuye el proyecto de otra persona. */
function deFila(valor: unknown, dueno: EntityRef): Proyecto | null {
    if (typeof valor !== "object" || valor === null || typeof (valor as Proyecto).id !== "string") return null;
    const { acl: _acl, ...p } = valor as ProyectoGuardado;
    return { ...p, ownerRef: dueno };
}

async function writeProyecto(ref: EntityRef, id: string, value: Proyecto, nuevo = false): Promise<Proyecto> {
    const guardado: ProyectoGuardado = { ...value, acl: aclDeProyecto(value) };
    const key = keyProyecto(ref, id);
    if (nuevo || (ref.kind === "user" && ref.id === (await uidActual()))) {
        const res = await setEntityStateChecked(ref, key, guardado);
        if (res.error) throw new Error(res.error);
        return value;
    }
    // En un proyecto ajeno solo cabe ACTUALIZAR: la base no deja crear filas a nombre de otra cuenta.
    const { data, error } = await createClient()
        .from("entity_state")
        .update({ value: guardado as object, device_id: deviceId() })
        .eq("owner_kind", ref.kind).eq("owner_id", ref.id).eq("key", key)
        .select("key");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("No tienes permiso para editar este proyecto.");
    return value;
}

async function readProyecto(ref: EntityRef, id: string): Promise<Proyecto | null> {
    const res = await getEntityStateChecked<ProyectoGuardado>(ref, keyProyecto(ref, id), { esencial: true });
    if (res.error) throw new Error(res.error);
    return deFila(res.row?.value, ref);
}

const MAX_ACCESIBLES = 300;

async function leerAccesibles(patron: string, limite: number): Promise<Proyecto[]> {
    const { data, error } = await createClient()
        .from("entity_state").select("owner_kind, owner_id, value")
        .like("key", patron).order("updated_at", { ascending: false }).limit(limite)
        // La abre la persona: no espera detrás de las lecturas de fondo.
        .abortSignal(senalEsencial(20_000));
    if (error) throw new Error(error.message);
    return ((data ?? []) as { owner_kind: string; owner_id: string; value: unknown }[])
        .flatMap((f) => deFila(f.value, { kind: f.owner_kind as EntityKind, id: f.owner_id }) ?? []);
}

/** Todo proyecto que puedes ver: los tuyos, los que comparten contigo y los públicos. Filtra la base. */
export async function listarAccesibles(incluirArchivados = false): Promise<Proyecto[]> {
    const todos = await leerAccesibles(`${K_PROYECTO}%`, MAX_ACCESIBLES);
    return incluirArchivados ? todos : todos.filter((p) => !p.archivado);
}

/** Un proyecto por su id, sea de quien sea, si puedes verlo. */
export async function obtenerAccesible(id: string): Promise<Proyecto | null> {
    if (!/^[\w-]+$/.test(id)) return null;
    const [p] = await leerAccesibles(`${K_PROYECTO}${id.replace(/_/g, "\\_")}:%`, 1);
    return p ?? null;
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
    await writeProyecto(ref, p.id, p, true);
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
