import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { conectar, desconectar, loQueSeComparte, type Conexion } from "../proyectos-conexiones";
import { crearProyectoPuro, type Proyecto, type VisibilidadProyecto } from "../proyectos-puro";
import { GET, POST } from "@/app/api/creacion/proyectos/route";

const memoria = vi.hoisted(() => ({ p: null as unknown }));
vi.mock("@/utils/supabase/server", () => ({
    createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "ana" } } }) } }),
}));
vi.mock("@/lib/creacion/proyectos-almacen", async () => ({
    ...(await vi.importActual<object>("@/lib/creacion/proyectos-puro")),
    obtenerProyecto: async () => memoria.p,
    actualizarProyecto: async (_id: string, cambios: object) => (memoria.p = { ...(memoria.p as object), ...cambios }),
}));

const proyecto = (visibilidad: VisibilidadProyecto = "privada") =>
    crearProyectoPuro({
        nombre: "Huerto",
        descripcion: "Huerto común",
        tipo: "cultura",
        visibilidad,
        ownerRef: { kind: "user", id: "ana" },
        participantes: [
            { userId: "eva", rol: "editor", agregadoEn: "2026-12-22" },
            { userId: "leo", rol: "viewer", agregadoEn: "2026-12-22" },
        ],
    });

const cerebro: Conexion = {
    destino: { tipo: "cerebro", id: "c1" },
    comparte: ["ficha", "participantes"],
    permiso: "write",
    capa: "local",
};
const canalPublico: Conexion = {
    destino: { tipo: "canal", id: "k1", publico: true },
    comparte: ["ficha", "hitos", "participantes"],
    permiso: "read",
    capa: "nube",
};

describe("conectar", () => {
    it("guarda qué se comparte, con qué permiso y por qué capa", () => {
        expect(conectar(proyecto(), "eva", cerebro, [])).toEqual({ ok: true, conexiones: [cerebro] });
    });

    it("sustituye la conexión del mismo destino en vez de duplicarla", () => {
        const nueva: Conexion = { ...cerebro, permiso: "read", capa: "mesh" };
        expect(conectar(proyecto(), "ana", nueva, [cerebro])).toEqual({ ok: true, conexiones: [nueva] });
    });

    it("exige permiso de escritura, también si el proyecto es público", () => {
        for (const userId of ["leo", "extraño"]) {
            expect(conectar(proyecto("publica"), userId, canalPublico, []).ok).toBe(false);
        }
    });

    it("no saca un proyecto no público a un destino público ni a la capa colectiva", () => {
        for (const visibilidad of ["privada", "compartida"] as const) {
            expect(conectar(proyecto(visibilidad), "ana", canalPublico, []).ok).toBe(false);
            expect(conectar(proyecto(visibilidad), "ana", { ...cerebro, capa: "colectiva" }, []).ok).toBe(false);
        }
        expect(conectar(proyecto("publica"), "ana", canalPublico, []).ok).toBe(true);
    });

    it("no da escritura a un destino público", () => {
        expect(conectar(proyecto("publica"), "ana", { ...canalPublico, permiso: "write" }, []).ok).toBe(false);
    });
});

describe("desconectar", () => {
    it("quita solo ese destino y solo con permiso de escritura", () => {
        const actuales = [cerebro, canalPublico];
        expect(desconectar(proyecto(), "eva", cerebro.destino, actuales)).toEqual({ ok: true, conexiones: [canalPublico] });
        expect(desconectar(proyecto(), "leo", cerebro.destino, actuales).ok).toBe(false);
    });
});

describe("loQueSeComparte", () => {
    it("nunca entrega la lista de participantes a un destino público", () => {
        expect(loQueSeComparte(proyecto("publica"), canalPublico)).toEqual(["ficha", "hitos"]);
        expect(loQueSeComparte(proyecto(), cerebro)).toEqual(["ficha", "participantes"]);
    });

    it("deja de compartir si el proyecto se vuelve privado o se archiva", () => {
        expect(loQueSeComparte(proyecto(), canalPublico)).toEqual([]);
        expect(loQueSeComparte({ ...proyecto(), archivado: true }, cerebro)).toEqual([]);
    });
});

describe("ruta de proyectos", () => {
    const url = "http://local/api/creacion/proyectos";
    const enviar = (body: object) => POST(new NextRequest(url, { method: "POST", body: JSON.stringify(body) }));
    const leer = async () => (await (await GET(new NextRequest(`${url}?accion=conexiones&proyectoId=p`))).json()).data;

    it("conecta, entrega solo lo que se comparte hoy y desconecta", async () => {
        memoria.p = proyecto("publica");
        expect((await enviar({ accion: "conectar", proyectoId: "p", conexion: canalPublico })).status).toBe(200);
        expect(await leer()).toEqual([{ ...canalPublico, comparte: ["ficha", "hitos"] }]);
        expect((memoria.p as Proyecto).ajustes?.calendario).toBe(true);

        memoria.p = { ...(memoria.p as Proyecto), visibilidad: "privada" };
        expect(await leer()).toEqual([{ ...canalPublico, comparte: [] }]);

        await enviar({ accion: "desconectar", proyectoId: "p", destino: canalPublico.destino });
        expect(await leer()).toEqual([]);
    });

    it("rechaza lo que incumple las reglas o llega incompleto", async () => {
        memoria.p = proyecto();
        expect((await enviar({ accion: "conectar", proyectoId: "p", conexion: canalPublico })).status).toBe(400);
        expect((await enviar({ accion: "conectar", proyectoId: "p", conexion: {} })).status).toBe(400);
        expect(await leer()).toEqual([]);
    });
});
