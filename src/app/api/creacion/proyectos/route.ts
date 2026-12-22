import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
    crearProyecto, obtenerProyecto, listarProyectos,
    actualizarProyecto, archivarProyecto, agregarParticipante, quitarParticipante,
    obtenerConexionesProyecto, conectarCanal, desconectarCanal, conectarEstacion, vincularCerebroNodo, evaluarAcceso,
    puedeLeer, puedeEscribir, puedeAdministrar,
    type Proyecto, type ProyectoInput, type ProyectoUpdate, type VisibilidadProyecto, type EntityRef, type RolParticipante,
    type CanalConexion, type EstacionConexion, type NeuronaNodoConexion,
} from "@/lib/creacion/proyectos-almacen";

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
            const id = sp.get("proyectoId"); if (!id) return err("Falta proyectoId", 400);
            const p = await obtenerProyecto(id, u ?? undefined); if (!p) return err("No encontrado", 404);
            if (u && !puedeLeer(p, u.id)) return err("Sin permiso", 403);
            return ok(await obtenerConexionesProyecto(id, u ?? undefined));
        }
        if (sp.get("accion") === "evaluar-acceso") {
            const id = sp.get("proyectoId"); if (!id) return err("Falta proyectoId", 400);
            const userId = sp.get("userId") ?? u?.id; if (!userId) return err("Falta userId", 400);
            const p = await obtenerProyecto(id, u ?? undefined); if (!p) return err("No encontrado", 404);
            if (u && !puedeLeer(p, u.id)) return err("Sin permiso", 403);
            return ok(await evaluarAcceso(id, userId, u ?? undefined));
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
        if (accion === "conectar-canal") {
            const { proyectoId, canal } = d as { proyectoId: string; canal: CanalConexion };
            if (!proyectoId || !canal) return err("Faltan datos", 400);
            const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
            if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
            return ok(await conectarCanal(proyectoId, u.id, canal, u));
        }
        if (accion === "conectar-estacion") {
            const { proyectoId, estacion } = d as { proyectoId: string; estacion: EstacionConexion };
            if (!proyectoId || !estacion) return err("Faltan datos", 400);
            const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
            if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
            return ok(await conectarEstacion(proyectoId, u.id, estacion, u));
        }
        if (accion === "vincular-cerebro-nodo") {
            const { proyectoId, elemento } = d as { proyectoId: string; elemento: NeuronaNodoConexion };
            if (!proyectoId || !elemento) return err("Faltan datos", 400);
            const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
            if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
            return ok(await vincularCerebroNodo(proyectoId, u.id, elemento, u));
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
            proyectoId: string; accion?: string; userId?: string; archivado?: boolean; canalId?: string;
        };
        const { proyectoId, accion, archivado, canalId } = body;
        if (!proyectoId) return err("Falta proyectoId", 400);
        const p = await obtenerProyecto(proyectoId, u); if (!p) return err("No encontrado", 404);
        if (accion === "quitar-participante") {
            const { userId } = body; if (!userId) return err("Falta userId", 400);
            if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
            return ok(await quitarParticipante(proyectoId, userId, u));
        }
        if (accion === "desconectar-canal") {
            if (!canalId) return err("Falta canalId", 400);
            if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
            return ok(await desconectarCanal(proyectoId, u.id, canalId, u));
        }
        if (!puedeEscribir(p, u.id)) return err("Sin permiso", 403);
        if (archivado === true) {
            if (!puedeAdministrar(p, u.id)) return err("Sin permiso", 403);
            return ok(await archivarProyecto(proyectoId, u));
        }
        // Extraer cambios excluyendo campos de control
        const { proyectoId: _, accion: __, userId: ___, archivado: ____, canalId: _____, ...cambios } = body;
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
