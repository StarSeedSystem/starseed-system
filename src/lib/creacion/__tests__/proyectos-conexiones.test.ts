import { describe, it, expect } from "vitest";
import { conectar, desconectar, loQueSeComparte, type Conexion } from "../proyectos-conexiones";
import { crearProyectoPuro, type VisibilidadProyecto } from "../proyectos-puro";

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
