/**
 * Cómo se conecta /metagenesis al motor (2026-10-10): en la Mac nada cambia; fuera, sesión y
 * membresía primero, y el estado sale de SONDEAR el motor, no de lo que diga la fila.
 */
import { describe, expect, it, vi } from "vitest";
import { comprobarConexion, motivoSinConsola, type DepsConexion } from "../conexion";
import type { FilaMotor, SondaMotor, MotorCandidato } from "../remoto";

const AHORA = Date.parse("2026-10-10T12:00:00Z");
const MOTOR = "https://ala-bosque-rio.trycloudflare.com";
const PAGINA = "https://starseed-os.vercel.app";
const A1 = "https://a1-estrella.trycloudflare.com";

function fila(c: Partial<FilaMotor> = {}): FilaMotor {
    return {
        url: MOTOR,
        encendido: true,
        ultimo_latido: new Date(AHORA - 20_000).toISOString(),
        arrancado_en: null,
        maquina: "Mac-de-Alex",
        motivo: null,
        ...c,
    };
}

function deps(c: Partial<DepsConexion> & { sondas?: Record<string, SondaMotor> } = {}): DepsConexion {
    const sondas = c.sondas ?? { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: true } };
    return {
        hostname: "starseed-os.vercel.app",
        origenPagina: PAGINA,
        hostsExtra: [],
        token: async () => "token",
        acceso: async () => ({ miembro: true }),
        leerMotor: async () => ({ ok: true, fila: fila() }),
        leerMotores: async () => ({ ok: false, sinTabla: true, motivo: "tabla nueva no existe" }),
        sondear: async (base) => sondas[base] ?? { ok: false, tipo: "sin-respuesta" },
        ahora: () => AHORA,
        ...c,
    };
}

describe("comprobarConexion", () => {
    it("en la Mac: local, sin preguntar nada", async () => {
        const token = vi.fn(async () => "t");
        expect(await comprobarConexion(deps({ hostname: "localhost", token }))).toEqual({ fase: "local" });
        expect(token).not.toHaveBeenCalled();
    });

    it("la app de escritorio en su servidor local (127.0.0.1:47610) NO es la Mac: pregunta y va por el túnel", async () => {
        const token = vi.fn(async () => "t");
        expect((await comprobarConexion(deps({ hostname: "127.0.0.1", puerto: "47610", token }))).fase).not.toBe("local");
        expect(token).toHaveBeenCalled();
    });

    it("sin sesión → sin-sesion; no miembro → no-miembro (y no se lee el motor)", async () => {
        expect((await comprobarConexion(deps({ token: async () => null }))).fase).toBe("sin-sesion");
        const leerMotor = vi.fn();
        expect((await comprobarConexion(deps({ acceso: async () => ({ miembro: false }), leerMotor }))).fase).toBe("no-miembro");
        expect(leerMotor).not.toHaveBeenCalled();
    });

    it("miembro con la Mac encendida → conectado por el túnel (tabla vieja, compatibilidad)", async () => {
        const r = await comprobarConexion(deps());
        expect(r).toMatchObject({ fase: "conectado", base: MOTOR, desde: "tunel", maquina: "Mac-de-Alex" });
    });

    it("si la propia página la sirve la Mac, conecta al mismo origen sin leer la fila", async () => {
        const leerMotor = vi.fn();
        const r = await comprobarConexion(deps({ origenPagina: "http://192.168.1.5:9002", hostname: "192.168.1.5", sondas: { "http://192.168.1.5:9002": { ok: true } }, leerMotor }));
        expect(r).toMatchObject({ fase: "conectado", base: "http://192.168.1.5:9002", desde: "esta-pagina" });
        expect(leerMotor).not.toHaveBeenCalled();
    });

    it("túnel publicado que no contesta → mac-apagada con el último latido (tabla vieja)", async () => {
        const r = await comprobarConexion(deps({ sondas: { [MOTOR]: { ok: false, tipo: "sin-respuesta", estado: 530 } } }));
        expect(r).toMatchObject({ fase: "mac-apagada", latidoHaceMs: 20_000 });
    });

    it("la fila dice apagada → mac-apagada con su motivo, sin sondear ninguna URL", async () => {
        const sondear = vi.fn(async (): Promise<SondaMotor> => ({ ok: false, tipo: "no-es-motor", estado: 404 }));
        const r = await comprobarConexion(deps({ leerMotor: async () => ({ ok: true, fila: fila({ encendido: false, url: null, motivo: "la Mac paró el túnel" }) }), sondear }));
        expect(r).toMatchObject({ fase: "mac-apagada", motivo: "la Mac paró el túnel" });
        expect(sondear).toHaveBeenCalledTimes(1); // solo la del mismo origen
    });

    it("una URL publicada que no es de túnel admitido nunca recibe el token", async () => {
        const sondear = vi.fn(async (): Promise<SondaMotor> => ({ ok: false, tipo: "no-es-motor", estado: 404 }));
        await comprobarConexion(deps({ leerMotor: async () => ({ ok: true, fila: fila({ url: "https://evil.example.com" }) }), sondear }));
        expect(sondear.mock.calls.map((c) => (c as unknown[])[0])).toEqual([PAGINA]);
    });

    it("el motor rechaza la sesión → rechazado; sin tabla → sin-tabla", async () => {
        expect(await comprobarConexion(deps({ sondas: { [MOTOR]: { ok: false, tipo: "rechazado", estado: 403 } } }))).toEqual({ fase: "rechazado", estado: 403 });
        expect((await comprobarConexion(deps({ leerMotor: async () => ({ ok: false, sinTabla: true, motivo: "falta" }) }))).fase).toBe("sin-tabla");
    });

    it("app nativa en la Mac (127.0.0.1:47610) conecta al motor local :9002 aun con el túnel apagado", async () => {
        const leerMotor = vi.fn(async () => ({ ok: true as const, fila: fila({ encendido: false, url: null }) }));
        const r = await comprobarConexion(
            deps({
                hostname: "127.0.0.1",
                puerto: "47610",
                origenPagina: "http://127.0.0.1:47610",
                sondas: { "http://127.0.0.1:9002": { ok: true } },
                leerMotor,
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: "http://127.0.0.1:9002", desde: "motor-local" });
        expect(leerMotor).not.toHaveBeenCalled();
    });

    it("app nativa en otro dispositivo (sin :9002 local) cae al túnel de la Mac", async () => {
        const r = await comprobarConexion(
            deps({
                hostname: "127.0.0.1",
                puerto: "47610",
                origenPagina: "http://127.0.0.1:47610",
                sondas: {
                    "http://127.0.0.1:47610": { ok: false, tipo: "no-es-motor", estado: 404 },
                    "http://127.0.0.1:9002": { ok: false, tipo: "sin-respuesta" },
                    "http://localhost:9002": { ok: false, tipo: "sin-respuesta" },
                    [MOTOR]: { ok: true },
                },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: MOTOR, desde: "tunel" });
    });

    it("sin túnel de la Mac, conecta a un motor alterno (Oracle/externo) declarado", async () => {
        const ALT = "https://oracle-a1.starseed.example";
        const r = await comprobarConexion(
            deps({
                hostsExtra: ["oracle-a1.starseed.example"],
                motoresAlternativos: [{ base: ALT, maquina: "Oracle A1" }],
                leerMotor: async () => ({ ok: true, fila: fila({ encendido: false, url: null }) }),
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [ALT]: { ok: true } },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: ALT, desde: "entorno-alterno", maquina: "Oracle A1" });
    });

    // --- Nuevas pruebas para la tabla de motores múltiples ---

    it("dos motores en la tabla nueva, uno caído → conecta por el que contesta", async () => {
        const leerMotores = vi.fn(async () => ({
            ok: true as const,
            candidatos: [
                { maquina: "Mac-de-Alex", url: MOTOR, tipo: "mac" as const, ultimo_latido: new Date(AHORA - 20_000).toISOString() },
                { maquina: "A1", url: A1, tipo: "a1" as const, ultimo_latido: new Date(AHORA - 60_000).toISOString() },
            ] as MotorCandidato[],
        }));
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila({ encendido: false, url: null }) }),
                leerMotores,
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: false, tipo: "sin-respuesta" }, [A1]: { ok: true } },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: A1, desde: "motor-local", maquina: "A1" });
    });

    it("dos motores en la tabla nueva, los dos caídos → sin-motor con los dos", async () => {
        const leerMotores = vi.fn(async () => ({
            ok: true as const,
            candidatos: [
                { maquina: "Mac-de-Alex", url: MOTOR, tipo: "mac" as const, ultimo_latido: new Date(AHORA - 20_000).toISOString() },
                { maquina: "A1", url: A1, tipo: "a1" as const, ultimo_latido: new Date(AHORA - 60_000).toISOString() },
            ] as MotorCandidato[],
        }));
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila({ encendido: false, url: null }) }),
                leerMotores,
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: false, tipo: "sin-respuesta" }, [A1]: { ok: false, tipo: "sin-respuesta" } },
            }),
        );
        expect(r.fase).toBe("sin-motor");
        if (r.fase === "sin-motor") {
            expect(r.probados).toHaveLength(2);
            expect(r.probados.map((p) => p.maquina).sort()).toEqual(["A1", "Mac-de-Alex"]);
        }
    });

    it("el que estaba en uso cae → pasa al otro (empate de latido: el más reciente gana)", async () => {
        // Mac latió hace 10s, A1 latió hace 5s → A1 debería ganar si ambos contestan
        // Pero Mac no contesta, A1 sí → conecta por A1
        const leerMotores = vi.fn(async () => ({
            ok: true as const,
            candidatos: [
                { maquina: "Mac-de-Alex", url: MOTOR, tipo: "mac" as const, ultimo_latido: new Date(AHORA - 10_000).toISOString() },
                { maquina: "A1", url: A1, tipo: "a1" as const, ultimo_latido: new Date(AHORA - 5_000).toISOString() },
            ] as MotorCandidato[],
        }));
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila({ encendido: false, url: null }) }),
                leerMotores,
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: false, tipo: "sin-respuesta" }, [A1]: { ok: true } },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: A1, desde: "motor-local", maquina: "A1" });
    });

    it("tabla nueva ausente → comportamiento como hoy (tabla vieja)", async () => {
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila() }),
                leerMotores: async () => ({ ok: false, sinTabla: true, motivo: "no existe" }),
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: true } },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: MOTOR, desde: "tunel", maquina: "Mac-de-Alex" });
    });

    it("tabla nueva vacía → cae a tabla vieja", async () => {
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila() }),
                leerMotores: async () => ({ ok: true, candidatos: [] }),
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: true } },
            }),
        );
        expect(r).toMatchObject({ fase: "conectado", base: MOTOR, desde: "tunel", maquina: "Mac-de-Alex" });
    });

    it("cada fase sin consola dice su motivo: con varios motores caídos, cuáles; con rechazo, la sesión", () => {
        expect(motivoSinConsola({ fase: "mac-apagada", latidoHaceMs: 1, motivo: "El túnel de la Mac no contesta.", maquina: "Mac" })).toBe("El túnel de la Mac no contesta.");
        expect(
            motivoSinConsola({
                fase: "sin-motor",
                probados: [
                    { maquina: "Mac", latidoHaceMs: 60_000, motivo: "Sin respuesta" },
                    { maquina: "A1", latidoHaceMs: null, motivo: "Rechazado (401)" },
                ],
            }),
        ).toBe("Ningún motor responde: Mac (Sin respuesta); A1 (Rechazado (401)).");
        expect(motivoSinConsola({ fase: "rechazado", estado: 401 })).toBe("El motor no acepta la sesión.");
    });

    it("solo existe la Mac (tabla vieja) y no contesta → mac-apagada (compatibilidad)", async () => {
        const r = await comprobarConexion(
            deps({
                leerMotor: async () => ({ ok: true, fila: fila() }),
                leerMotores: async () => ({ ok: false, sinTabla: true, motivo: "no existe" }),
                sondas: { [PAGINA]: { ok: false, tipo: "no-es-motor", estado: 404 }, [MOTOR]: { ok: false, tipo: "sin-respuesta" } },
            }),
        );
        expect(r).toMatchObject({ fase: "mac-apagada", latidoHaceMs: 20_000 });
    });
});
