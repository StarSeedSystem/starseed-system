/**
 * PSP0101C · quien llamaba cuelga mientras aquí se abre la cámara: no se entra a una llamada vacía con la cámara encendida.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ alPreparar: () => {}, colgar: vi.fn(), entrar: vi.fn() }));
vi.mock("@/lib/llamadas/motor", () => ({
    MotorLlamada: class {
        async prepararMedios() {
            h.alPreparar();
            return { audio: true, error: null };
        }
        colgar = h.colgar;
        entrar = h.entrar;
        avisar() {}
        suscribir() {
            return () => {};
        }
        estado() {
            return { fase: "en-curso" };
        }
    },
}));
vi.mock("@/lib/llamadas/medios", async (o) => ({ ...(await o<object>()), soportaLlamadas: () => true }));
vi.mock("@/lib/llamadas/ice", async (o) => ({ ...(await o<object>()), obtenerIceServidores: async () => ({ iceServers: [], turn: false, fuente: "stun" }) }));

import { unirseALlamada } from "../acciones";
import { __reiniciarLlamadas, colgarTimbre, leerLlamadas } from "../store";

const entrar = (unoAUno: boolean) =>
    unirseALlamada({
        sesionId: "s1", tipo: "video", hiloId: null, titulo: "Maggaboard", unoAUno, nodo: undefined,
        identidad: { base: "u1", uid: "u1", nombre: "Yo", avatar: null } as never,
        token: "t",
        neurona: "n1",
    });

describe("PSP0101C · entrar en una llamada que ya colgaron", () => {
    beforeEach(() => {
        __reiniciarLlamadas();
        h.colgar.mockClear();
        h.entrar.mockClear();
        h.alPreparar = () => {};
    });
    it("colgaron mientras se abría la cámara: se sueltan los medios y no queda llamada", async () => {
        h.alPreparar = () => void colgarTimbre("s1");
        expect(await entrar(true)).toBe("Quien llamaba ya ha colgado.");
        expect(h.colgar).toHaveBeenCalledOnce();
        expect(h.entrar).not.toHaveBeenCalled();
        expect(leerLlamadas().activa).toBeNull();
    });
    it("si siguen ahí, se entra", async () => {
        expect(await entrar(true)).toBeNull();
        expect(h.entrar).toHaveBeenCalledOnce();
        expect(leerLlamadas().activa?.sesionId).toBe("s1");
    });
});
