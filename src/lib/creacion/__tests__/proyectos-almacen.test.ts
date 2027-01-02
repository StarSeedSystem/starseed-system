import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    generarId,
    generarSlug,
    crearProyectoPuro,
    actualizarProyectoPuro,
    archivarProyectoPuro,
    agregarParticipantePuro,
    quitarParticipantePuro,
    puedeLeer,
    puedeEscribir,
    puedeAdministrar,
    type Proyecto,
    type ProyectoInput,
    type ProyectoUpdate,
    type VisibilidadProyecto,
    type RolParticipante,
} from "../proyectos-puro";

describe("proyectos-puro.ts - lógica pura de proyectos", () => {
    const ownerRef = { kind: "user" as const, id: "user-123" };
    const entidadPadre = { kind: "profile" as const, id: "profile-456" };
    const ahora = "2026-12-18T23:00:00.000Z";

    const proyectoBase: ProyectoInput = {
        nombre: "Proyecto Test",
        descripcion: "Descripción de prueba",
        tipo: "personal",
        visibilidad: "privada",
        ownerRef,
        entidadPadre,
        areasTrabajo: [],
        hitos: [],
        participantes: [],
        permisos: { lectura: [], escritura: [], admin: ["user-123"] },
        disenoVinculado: null,
        ajustes: { notificaciones: true, calendario: true },
    };

    describe("generarId", () => {
        it("genera ID con prefijo proy-", () => {
            const id = generarId();
            expect(id).toMatch(/^proy-[a-z0-9-]+$/);
        });

        it("genera IDs únicos en llamadas sucesivas", () => {
            const ids = new Set(Array.from({ length: 100 }, () => generarId()));
            expect(ids.size).toBe(100);
        });
    });

    describe("generarSlug", () => {
        it("genera slug en minúsculas sin acentos", () => {
            const slug = generarSlug("Mi Proyecto Épico");
            expect(slug).toMatch(/^mi-proyecto-epico-[a-z0-9]{4}$/);
        });

        it("maneja caracteres especiales", () => {
            const slug = generarSlug("Proyecto @#$% Test!");
            expect(slug).toMatch(/^proyecto-test-[a-z0-9]{4}$/);
        });

        it("genera slugs únicos para el mismo nombre", () => {
            const slugs = new Set(Array.from({ length: 50 }, () => generarSlug("Mismo Nombre")));
            expect(slugs.size).toBe(50);
        });
    });

    describe("crearProyectoPuro", () => {
        it("crea proyecto con todos los campos requeridos", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(proyecto.id).toMatch(/^proy-/);
            expect(proyecto.slug).toMatch(/^proyecto-test-/);
            expect(proyecto.nombre).toBe("Proyecto Test");
            expect(proyecto.creadoEn).toBe(ahora);
            expect(proyecto.actualizadoEn).toBe(ahora);
            expect(proyecto.version).toBe(1);
            expect(proyecto.archivado).toBe(false);
            expect(proyecto.ownerRef).toBe(ownerRef);
        });

        it("usa visibilidad pública correctamente", () => {
            const publico = { ...proyectoBase, visibilidad: "publica" as VisibilidadProyecto };
            const proyecto = crearProyectoPuro(publico, ahora);
            expect(proyecto.visibilidad).toBe("publica");
        });

        it("incluye participantes si se proporcionan", () => {
            const conParticipantes = {
                ...proyectoBase,
                visibilidad: "compartida" as VisibilidadProyecto,
                participantes: [{ userId: "user-789", rol: "editor" as RolParticipante, agregadoEn: ahora }],
            };
            const proyecto = crearProyectoPuro(conParticipantes, ahora);
            expect(proyecto.participantes).toHaveLength(1);
            expect(proyecto.participantes![0].userId).toBe("user-789");
        });

        it("establece permisos por defecto con owner como admin", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(proyecto.permisos!.admin).toContain("user-123");
        });
    });

    describe("actualizarProyectoPuro", () => {
        it("actualiza campos y incrementa versión", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            const actualizado = actualizarProyectoPuro(proyecto, {
                nombre: "Nombre Actualizado",
                descripcion: "Nueva descripción",
            }, "2026-12-18T23:30:00.000Z");

            expect(actualizado.nombre).toBe("Nombre Actualizado");
            expect(actualizado.descripcion).toBe("Nueva descripción");
            expect(actualizado.version).toBe(2);
            expect(actualizado.actualizadoEn).toBe("2026-12-18T23:30:00.000Z");
            expect(actualizado.id).toBe(proyecto.id);
            expect(actualizado.slug).toBe(proyecto.slug);
            expect(actualizado.creadoEn).toBe(proyecto.creadoEn);
        });

        it("no permite cambiar id, slug, version, creadoEn, ownerRef, archivado", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            // Test con campos protegidos: se ignoran aunque se pasen.
            const actualizado = actualizarProyectoPuro(proyecto, {
                id: "proy-falso",
                slug: "slug-falso",
                version: 999,
                creadoEn: "2020-01-01T00:00:00.000Z",
                ownerRef: { kind: "user", id: "otro" },
                archivado: true,
            } as Partial<Proyecto>, ahora);

            expect(actualizado.id).toBe(proyecto.id);
            expect(actualizado.slug).toBe(proyecto.slug);
            expect(actualizado.version).toBe(2);
            expect(actualizado.creadoEn).toBe(proyecto.creadoEn);
            expect(actualizado.ownerRef).toBe(proyecto.ownerRef);
            expect(actualizado.archivado).toBe(false);
        });
    });

    describe("archivarProyectoPuro", () => {
        it("marca proyecto como archivado e incrementa versión", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            const archivado = archivarProyectoPuro(proyecto, "2026-12-18T23:45:00.000Z");

            expect(archivado.archivado).toBe(true);
            expect(archivado.version).toBe(2);
            expect(archivado.actualizadoEn).toBe("2026-12-18T23:45:00.000Z");
            expect(archivado.id).toBe(proyecto.id);
        });
    });

    describe("agregarParticipantePuro / quitarParticipantePuro", () => {
        it("agrega participante a proyecto", () => {
            const proyecto = crearProyectoPuro({ ...proyectoBase, visibilidad: "compartida", participantes: [] }, ahora);
            const actualizado = agregarParticipantePuro(proyecto, { userId: "user-999", rol: "viewer" }, "2026-12-18T23:10:00.000Z");

            expect(actualizado.participantes).toHaveLength(1);
            expect(actualizado.participantes![0].userId).toBe("user-999");
            expect(actualizado.participantes![0].rol).toBe("viewer");
            expect(actualizado.participantes![0].agregadoEn).toBe("2026-12-18T23:10:00.000Z");
            expect(actualizado.version).toBe(2);
        });

        it("usa la hora dada en actualizadoEn y no filtra un campo 'ahora'", () => {
            const proyecto = crearProyectoPuro({ ...proyectoBase, visibilidad: "compartida", participantes: [] }, ahora);
            const hora = "2026-12-18T23:10:00.000Z";
            const actualizado = agregarParticipantePuro(proyecto, { userId: "user-999", rol: "viewer" }, hora);
            expect(actualizado.actualizadoEn).toBe(hora);
            expect("ahora" in actualizado).toBe(false);
            const sin = quitarParticipantePuro(actualizado, "user-999", "2026-12-18T23:20:00.000Z");
            expect(sin.actualizadoEn).toBe("2026-12-18T23:20:00.000Z");
            expect("ahora" in sin).toBe(false);
        });

        it("no duplica participante existente", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "editor", agregadoEn: ahora }],
            }, ahora);
            const actualizado = agregarParticipantePuro(proyecto, { userId: "user-999", rol: "viewer" }, ahora);

            expect(actualizado.participantes).toHaveLength(1);
            expect(actualizado.participantes?.[0].rol).toBe("editor");
            expect(actualizado.version).toBe(1);
        });

        it("quita participante existente", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "editor", agregadoEn: ahora }],
            }, ahora);
            const actualizado = quitarParticipantePuro(proyecto, "user-999", "2026-12-18T23:20:00.000Z");

            expect(actualizado.participantes).toHaveLength(0);
            expect(actualizado.version).toBe(2);
        });

        it("no falla al quitar participante inexistente", () => {
            const proyecto = crearProyectoPuro({ ...proyectoBase, visibilidad: "compartida", participantes: [] }, ahora);
            const actualizado = quitarParticipantePuro(proyecto, "user-inexistente", ahora);

            expect(actualizado.participantes).toHaveLength(0);
            expect(actualizado.version).toBe(2);
        });
    });

    describe("permisos - puedeLeer", () => {
        it("proyecto público lo puede leer cualquiera", () => {
            const publico = crearProyectoPuro({ ...proyectoBase, visibilidad: "publica" }, ahora);
            expect(puedeLeer(publico, "user-otro")).toBe(true);
            expect(puedeLeer(publico, "user-123")).toBe(true);
        });

        it("proyecto privado solo lo lee owner y admins", () => {
            const privado = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeLeer(privado, "user-123")).toBe(true);
            expect(puedeLeer(privado, "user-otro")).toBe(false);
        });

        it("proyecto privado con permisos de lectura", () => {
            const privado = crearProyectoPuro({
                ...proyectoBase,
                permisos: { lectura: ["user-456"], escritura: [], admin: ["user-123"] },
            }, ahora);
            expect(puedeLeer(privado, "user-456")).toBe(true);
            expect(puedeLeer(privado, "user-789")).toBe(false);
        });

        it("participantes pueden leer proyecto compartido", () => {
            const compartido = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "viewer", agregadoEn: ahora }],
            }, ahora);
            expect(puedeLeer(compartido, "user-999")).toBe(true);
        });
    });

    describe("permisos - puedeEscribir", () => {
        it("owner puede escribir", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeEscribir(proyecto, "user-123")).toBe(true);
        });

        it("admin puede escribir", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeEscribir(proyecto, "user-123")).toBe(true);
        });

        it("usuario con permiso escritura puede escribir", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                permisos: { lectura: [], escritura: ["user-456"], admin: ["user-123"] },
            }, ahora);
            expect(puedeEscribir(proyecto, "user-456")).toBe(true);
        });

        it("participante editor puede escribir", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "editor", agregadoEn: ahora }],
            }, ahora);
            expect(puedeEscribir(proyecto, "user-999")).toBe(true);
        });

        it("participante viewer NO puede escribir", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "viewer", agregadoEn: ahora }],
            }, ahora);
            expect(puedeEscribir(proyecto, "user-999")).toBe(false);
        });

        it("usuario sin permisos no puede escribir", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeEscribir(proyecto, "user-otro")).toBe(false);
        });
    });

    describe("permisos - puedeAdministrar", () => {
        it("owner puede administrar", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeAdministrar(proyecto, "user-123")).toBe(true);
        });

        it("admin puede administrar", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeAdministrar(proyecto, "user-123")).toBe(true);
        });

        it("participante admin puede administrar", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "admin", agregadoEn: ahora }],
            }, ahora);
            expect(puedeAdministrar(proyecto, "user-999")).toBe(true);
        });

        it("participante editor NO puede administrar", () => {
            const proyecto = crearProyectoPuro({
                ...proyectoBase,
                visibilidad: "compartida",
                participantes: [{ userId: "user-999", rol: "editor", agregadoEn: ahora }],
            }, ahora);
            expect(puedeAdministrar(proyecto, "user-999")).toBe(false);
        });

        it("usuario sin permisos no puede administrar", () => {
            const proyecto = crearProyectoPuro(proyectoBase, ahora);
            expect(puedeAdministrar(proyecto, "user-otro")).toBe(false);
        });
    });
});

// La API (route.ts) lee cada proyecto con obtenerProyecto del almacén de entidades.
const memoria = vi.hoisted(() => ({ filas: new Map<string, unknown>(), uid: null as string | null }));
vi.mock("@/lib/sync/entity-state", () => ({
    getEntityState: async (r: { kind: string; id: string }, k: string) => {
        const v = memoria.filas.get(`${r.kind}:${r.id}|${k}`);
        return v === undefined ? null : { value: v };
    },
    getEntityStateChecked: async (r: { kind: string; id: string }, k: string) => {
        const v = memoria.filas.get(`${r.kind}:${r.id}|${k}`);
        return { row: v === undefined ? null : { value: v }, error: null };
    },
    deviceId: () => "prueba",
    setEntityStateChecked: async (r: { kind: string; id: string }, k: string, v: unknown) => {
        memoria.filas.set(`${r.kind}:${r.id}|${k}`, v);
        return { error: null };
    },
}));
const cal = vi.hoisted(() => ({ agendar: vi.fn(), quitar: vi.fn() }));
vi.mock("@/lib/calendario/agendar", () => ({ agendar: cal.agendar, desagendarConEvento: cal.quitar }));
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => memoria.uid }));
vi.mock("@/utils/supabase/server", () => ({
    createClient: async () => ({
        auth: { getUser: async () => ({ data: { user: memoria.uid ? { id: memoria.uid } : null } }) },
    }),
}));

describe("API de proyectos · usa obtenerProyecto", () => {
    const pedir = (q: string) => new Request(`http://localhost/api/creacion/proyectos?${q}`) as never;

    beforeEach(() => { memoria.filas.clear(); memoria.uid = "dueno-1"; });

    it("participantes: lee el proyecto guardado y devuelve su lista", async () => {
        const { crearProyecto, obtenerProyecto } = await import("../proyectos-almacen");
        const { GET } = await import("@/app/api/creacion/proyectos/route");
        const p = await crearProyecto({
            nombre: "Huerto", descripcion: "Común", tipo: "otro", visibilidad: "privada",
            ownerRef: { kind: "user", id: "dueno-1" },
            participantes: [{ userId: "ana", rol: "editor", agregadoEn: "2026-12-18T00:00:00.000Z" }],
        });
        expect((await obtenerProyecto(p.id))?.nombre).toBe("Huerto");

        const res = await GET(pedir(`accion=participantes&proyectoId=${p.id}`));
        expect(res.status).toBe(200);
        expect((await res.json()).data.map((x: { userId: string }) => x.userId)).toEqual(["ana"]);
    });

    it("participantes: 404 si el proyecto no existe", async () => {
        const { GET } = await import("@/app/api/creacion/proyectos/route");
        const res = await GET(pedir("accion=participantes&proyectoId=no-existe"));
        expect(res.status).toBe(404);
    });

    it("DELETE: solo el dueño archiva su proyecto", async () => {
        const { crearProyecto, obtenerProyecto } = await import("../proyectos-almacen");
        const { DELETE } = await import("@/app/api/creacion/proyectos/route");
        const p = await crearProyecto({
            nombre: "Taller", descripcion: "Grupo", tipo: "educacion", visibilidad: "compartida",
            ownerRef: { kind: "user", id: "dueno-1" },
        });
        const del = () => DELETE(new Request(`http://localhost/x?proyectoId=${p.id}`, { method: "DELETE" }) as never);
        memoria.uid = "intrusa";
        // Sin el dueño como referencia, la intrusa no encuentra el proyecto en su propio almacén.
        expect((await del()).status).toBe(404);
        memoria.uid = "dueno-1";
        expect((await del()).status).toBe(200);
        expect((await obtenerProyecto(p.id))?.archivado).toBe(true);
    });

    it("hitos con fecha → capa proyectos con avisos; al actualizar se reagenda y al archivar se quita", async () => {
        cal.agendar.mockClear(); cal.quitar.mockClear();
        const { crearProyecto, actualizarProyecto, archivarProyecto, datosWidget, agendarEventoProyecto } = await import("../proyectos-almacen");
        const p = await crearProyecto({
            nombre: "Huerto", descripcion: "", tipo: "personal", visibilidad: "privada",
            ownerRef: { kind: "user", id: "dueno-1" },
            hitos: [{ id: "h1", titulo: "Sembrar", fecha: "2027-03-10", completado: false }],
        } as never);
        expect(cal.agendar).toHaveBeenCalledTimes(1);
        const [item, origen] = cal.agendar.mock.calls[0];
        expect(origen).toBe("proyectos");
        expect(item.sourceRef).toBe(`proyecto:${p.id}:hito:h1`);
        expect(item.reminders.map((r: { leadMinutes: number }) => r.leadMinutes)).toEqual([1440, 60]);
        await actualizarProyecto(p.id, { hitos: [{ id: "h1", titulo: "Sembrar", fecha: "2027-03-12", completado: false }] });
        expect(cal.agendar).toHaveBeenCalledTimes(2);
        expect((await datosWidget(p.id, undefined, "2027-03-01"))?.proximoHito?.fecha).toBe("2027-03-12");
        expect(agendarEventoProyecto(p, { id: "e1", titulo: "Reunión", fecha: "2027-04-02" })).toBe(true);
        await archivarProyecto(p.id);
        expect(cal.quitar).toHaveBeenCalledWith(`proyecto:${p.id}:hito:h1`);
    });
});
