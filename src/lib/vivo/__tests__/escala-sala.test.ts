import { describe, expect, it } from "vitest";
import {
    MAX_HABLANTES,
    MAX_CON_VIDEO,
    type Rol,
    type Participante,
    modoDeSala,
    asignarRoles,
    darLaPalabra,
    levantarMano,
    manosLevantadas,
    textoModo,
} from "@/lib/vivo/escala-sala";

describe("constantes", () => {
    it("define MAX_HABLANTES = 4 y MAX_CON_VIDEO = 8", () => {
        expect(MAX_HABLANTES).toBe(4);
        expect(MAX_CON_VIDEO).toBe(8);
    });
});

describe("modoDeSala", () => {
    it("retorna 'reunion' cuando n <= 8", () => {
        expect(modoDeSala(1)).toBe("reunion");
        expect(modoDeSala(8)).toBe("reunion");
    });
    it("retorna 'evento' cuando n > 8", () => {
        expect(modoDeSala(9)).toBe("evento");
        expect(modoDeSala(20)).toBe("evento");
    });
});

describe("asignarRoles", () => {
    it("en reunión: todos pueden hablar (hasta 8), nadie es forzado a 'mira'", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: true },
            { id: "beto", rol: "habla", conVideo: true },
            { id: "clo", rol: "habla", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        expect(resultado.every(p => p.rol === "habla")).toBe(true);
    });

    it("en evento: anfitrión y existentes hablantes se conservan, límite 4 hablantes", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: true, levantoMano: 100 },
            { id: "beto", rol: "habla", conVideo: false },
            { id: "clo", rol: "mira", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        expect(resultado.find(p => p.id === "ana")?.rol).toBe("habla");
        expect(resultado.find(p => p.id === "beto")?.rol).toBe("habla");
        expect(resultado.filter(p => p.rol === "habla")).toHaveLength(2);
    });

    it("en evento: sobrantes pasan a 'mira' por orden de llegada inverso", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: false },
            { id: "beto", rol: "habla", conVideo: false },
            { id: "clo", rol: "habla", conVideo: false },
            { id: "diana", rol: "habla", conVideo: false },
            { id: "enzo", rol: "habla", conVideo: false },
            { id: "ferna", rol: "habla", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        const hablantes = resultado.filter(p => p.rol === "habla");
        const miras = resultado.filter(p => p.rol === "mira");
        expect(hablantes).toHaveLength(4);
        expect(hablantes.map(p => p.id)).toEqual(["ferna", "enzo", "diana", "clo"]);
        expect(miras.map(p => p.id)).toEqual(["ana", "beto"]);
    });

    it("conVideo solo para quienes hablan y nunca más de MAX_CON_VIDEO", () => {
        const ps: readonly Participante[] = Array.from({ length: 10 }, (_, i) => ({
            id: `p${i}`,
            rol: "habla",
            conVideo: true,
        }));
        const resultado = asignarRoles(ps, "p0");
        const conVideo = resultado.filter(p => p.conVideo);
        expect(conVideo).toHaveLength(4);
    });

    it("mantiene el rol existente si no es un evento o ya hay menos de 4 hablantes", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: true, levantoMano: 100 },
            { id: "beto", rol: "mira", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        expect(resultado.find(p => p.id === "beto")?.rol).toBe("mira");
    });

    it("en reunión con 8 personas, todos pueden hablar", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: true },
            { id: "beto", rol: "habla", conVideo: true },
            { id: "clo", rol: "habla", conVideo: true },
            { id: "diana", rol: "habla", conVideo: true },
            { id: "enzo", rol: "habla", conVideo: true },
            { id: "ferna", rol: "habla", conVideo: false },
            { id: "gigi", rol: "habla", conVideo: false },
            { id: "hugo", rol: "habla", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        expect(resultado.every(p => p.rol === "habla")).toBe(true);
    });

    it("en reunión, conVideo solo para los primeros 8 que hablan", () => {
        const ps: readonly Participante[] = Array.from({ length: 10 }, (_, i) => ({
            id: `p${i}`,
            rol: "habla" as Rol,
            conVideo: true,
        }));
        const resultado = asignarRoles(ps, "p0");
        const conVideo = resultado.filter(p => p.conVideo);
        expect(conVideo).toHaveLength(8);
    });

    it("convierte los primeros 4 que hablan a 'habla' con video si hablan 5 o más", () => {
        const ps: readonly Participante[] = [
            { id: "ana", rol: "habla", conVideo: false },
            { id: "beto", rol: "habla", conVideo: false },
            { id: "clo", rol: "habla", conVideo: false },
            { id: "diana", rol: "habla", conVideo: false },
            { id: "enzo", rol: "habla", conVideo: false },
        ];
        const resultado = asignarRoles(ps, "ana");
        expect(resultado.filter(p => p.conVideo)).toHaveLength(4);
    });
});

describe("darLaPalabra", () => {
    it("cuando hay 4 hablantes, el más antiguo (posición menor) pasa a 'mira'", () => {
        const ps: Participante[] = [
            { id: "ana", rol: "habla", conVideo: true },
            { id: "beto", rol: "habla", conVideo: true },
            { id: "clo", rol: "habla", conVideo: true },
            { id: "diana", rol: "habla", conVideo: true },
        ];
        const resultado = darLaPalabra(ps, "enzo", "ana");
        expect(resultado.cedeA).toBe("ana");
        expect(resultado.ps.find(p => p.id === "enzo")?.rol).toBe("habla");
    });

    it("el anfitrión nunca es desplazado", () => {
        const ps: Participante[] = [
            { id: "ana", rol: "habla", conVideo: true },
            { id: "beto", rol: "habla", conVideo: true },
            { id: "clo", rol: "habla", conVideo: true },
            { id: "diana", rol: "habla", conVideo: true },
        ];
        const resultado = darLaPalabra(ps, "ana", "ana");
        expect(resultado.cedeA).toBeUndefined();
        expect(resultado.ps.filter(p => p.rol === "habla")).toHaveLength(4);
    });

    it("añade al nuevo hablante con conVideo = false si ya hay 4", () => {
        const ps: Participante[] = [
            { id: "ana", rol: "habla", conVideo: true },
            { id: "beto", rol: "habla", conVideo: true },
            { id: "clo", rol: "habla", conVideo: true },
            { id: "diana", rol: "habla", conVideo: true },
        ];
        const resultado = darLaPalabra(ps, "enzo", "ana");
        expect(resultado.ps.find(p => p.id === "enzo")?.conVideo).toBe(false);
    });
});

describe("levantarMano y manosLevantadas", () => {
    it("levantarMano asigna un número secuencial basado en timestamp", () => {
        const ps: Participante[] = [{ id: "ana", rol: "mira", conVideo: false }];
        const resultado1 = levantarMano(ps, "ana", 100);
        expect(resultado1.find(p => p.id === "ana")?.levantoMano).toBe(1);
        
        const resultado2 = levantarMano(resultado1, "ana", 200);
        expect(resultado2.find(p => p.id === "ana")?.levantoMano).toBe(2);
    });

    it("manosLevantadas devuelve IDs en orden de llegada", () => {
        const ps: Participante[] = [
            { id: "ana", rol: "mira", conVideo: false, levantoMano: 100 },
            { id: "beto", rol: "mira", conVideo: false, levantoMano: 50 },
        ];
        const orden = manosLevantadas(ps);
        expect(orden).toEqual(["beto", "ana"]);
    });
});

describe("textoModo", () => {
    it("para reunión muestra 'Reunión de N.'", () => {
        expect(textoModo(6)).toBe("Reunión de 6.");
        expect(textoModo(8)).toBe("Reunión de 8.");
    });
    it("para evento muestra 'Evento: hablan 4, el resto mira.'", () => {
        expect(textoModo(9)).toBe("Evento: hablan 4, el resto mira.");
        expect(textoModo(20)).toBe("Evento: hablan 4, el resto mira.");
    });
});