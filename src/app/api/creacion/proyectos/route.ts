import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
    crearProyecto, obtenerProyecto, listarProyectos,
    actualizarProyecto, archivarProyecto, agregarParticipante, quitarParticipante,
    puedeLeer, puedeEscribir, puedeAdministrar,
    type Proyecto, type ProyectoInput, type ProyectoUpdate, type VisibilidadProyecto, type EntityRef, type RolParticipante,
} from "@/lib/creacion/proyectos-almacen";
import { conectar, desconectar, loQueSeComparte, type Conexion } from "@/lib/creacion/proyectos-conexiones";

// Las conexiones viajan dentro de los ajustes del proyecto.
type Ajustes = NonNullable<Proyecto["ajustes"]> & { conexiones?: Conexion[] };
const conexionesDe = (p: Proyecto): Conexion[] => (p.ajustes as Ajustes | undefined)?.conexiones ?? [];

async function userRef(): Promise<EntityRef | null> {
    const { data: { user } } = await (await createClient()).auth.getUser();
    return user ? { kind: "user", id: user.id } : null;
}
const err = (m: string, s: number) => NextResponse.json({ ok: false, error: m }, { status: s });
const ok = <T,>(d: T, s = 200) => NextResponse.json({ ok: true, data: d }, { status: s });

export async function GET(req: NextRequest) {
    try {
        const u = await userRef();
        const sp = new URL(req.url).searchParams;
        if (sp.get("accion") === "participantes") {
            const id = sp.get("proyectoId"); if (!id) return err("Falta proyectoId", 400);
            const p = await obtenerProyecto(id, u ?? undefined); if (!p) return err("No encontrado", 404);
            if (u && !puedeLeer(p, u.id)) return err("Sin permiso", 403);
            return ok(p.participantes);
        }
        if (sp.get("accion") === "conexiones") {
            if (!u) return err("Sesión requerida", 401);
            const id = sp.get("proyectoId"); if (!id) return err("Falta proyectoId", 400);
            const p = await obtenerProyecto(id, u); if (!p) return err("No encontrado", 404);
            if (!puedeLeer(p, u.id)) return err("Sin permiso", 403);
            return ok(conexionesDe(p).map((c) => ({ ...c, comparte: loQueSeComparte(p, c) })));
        }
        const f: { ownerRef?: EntityRef; visibilidad?: VisibilidadProyecto; entidadPadre?: EntityRef; incluirArchivados?: boolean } = {};
        if (sp.get("soloMios") === "true" || !u) f.ownerRef = u ?? undefined;
        const vis = sp.get("visibilidad"); if (vis) f.visibilidad = vis as VisibilidadProyecto;
        const ek = sp.get("entidadPadreKind"), ei = sp.get("entidadPadreId"); if (ek && ei) f.entidadPadre = { kind: ek as EntityRef["kind"], id: ei };
        if (sp.get("incluirArchivados") === "true") f.incluirArchivados = true;
        const ps = await listarProyectos(f);
        return ok(u ? ps.filter(p => puedeLeer(p, u.id)) : ps.filter(p => p.visibilidad === "publica"));
    } catch (e) { return err((e as Error).message || "Error listar", 500); }
}

export async function POST(req: NextRequest) {
    try {
        const u = await userRef(); if (!u) return err("Sesión requerida", 401);
        const { accion, ...d } = await req.json();
        if (accion === "agregar-participante") {
            const { proyectoId, userId, rol } = d as { proyectoId: string; userId: string; rol: RolParticipante };
            if (!proyectoId || !userId || !rol) return err("Faltan datos", 400);
            const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
            if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
            return ok(await agregarParticipante(proyectoId, { userId, rol }, u));
        }
        if (accion === "conectar" || accion === "desconectar") {
            const { proyectoId, conexion, destino } = d as { proyectoId: string; conexion?: Conexion; destino?: Conexion["destino"] };
            const meta = accion === "conectar" ? conexion?.destino : destino;
            if (!proyectoId || !meta?.tipo || !meta.id || (accion === "conectar" && !Array.isArray(conexion?.comparte))) {
                return err("Faltan datos", 400);
            }
            const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
            if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
            const r = accion === "conectar"
                ? conectar(p, u.id, conexion!, conexionesDe(p))
                : desconectar(p, u.id, meta, conexionesDe(p));
            if (!r.ok) return err(r.error, 400);
            const ajustes: Ajustes = { ...(p.ajustes as Ajustes), conexiones: r.conexiones };
            await actualizarProyecto(proyectoId, { ajustes }, u);
            return ok(r.conexiones);
        }
        const { nombre, descripcion, tipo, visibilidad, entidadPadre, areasTrabajo, hitos, participantes, permisos, disenoVinculado, ajustes } = d as Partial<ProyectoInput> & { entidadPadre?: EntityRef };
        if (!nombre || !descripcion || !tipo || !visibilidad) return err("Campos obligatorios faltantes", 400);
        return ok(await crearProyecto({ nombre, descripcion, tipo, visibilidad, ownerRef: u, entidadPadre, areasTrabajo, hitos, participantes, permisos, disenoVinculado, ajustes }), 201);
    } catch (e) { return err((e as Error).message || "Error crear", 500); }
}

export async function PATCH(req: NextRequest) {
    try {
        const u = await userRef(); if (!u) return err("Sesión requerida", 401);
        // Los campos protegidos (id, slug, versión, fechas, duenio, archivado) los descarta actualizarProyectoPuro.
        const body = await req.json() as {
            proyectoId: string; accion?: string; userId?: string; archivado?: boolean;
        };
        const { proyectoId, accion, archivado } = body;
        if (!proyectoId) return err("Falta proyectoId", 400);
        const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
        if (accion === "quitar-participante") {
            const { userId } = body; if (!userId) return err("Falta userId", 400);
            if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
            return ok(await quitarParticipante(proyectoId, userId, u));
        }
        if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
        if (archivado === true) {
            if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
            return ok(await archivarProyecto(proyectoId, u));
        }
        // Extraer cambios excluyendo campos de control
        const { proyectoId: _, accion: __, userId: ___, archivado: ____, ...cambios } = body;
        return ok(await actualizarProyecto(proyectoId, cambios as Partial<ProyectoUpdate>, u));
    } catch (e) { return err((e as Error).message || "Error actualizar", 500); }
}

export async function DELETE(req: NextRequest) {
    try {
        const u = await userRef(); if (!u) return err("Sesión requerida", 401);
        const id = new URL(req.url).searchParams.get("proyectoId"); if (!id) return err("Falta proyectoId", 400);
        const p = await obtenerProyecto(id, u); if (!p) return err("No encontrado", 404);
        if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
        return ok(await archivarProyecto(id, u));
    } catch (e) { return err((e as Error).message || "Error archivar", 500); }
}
