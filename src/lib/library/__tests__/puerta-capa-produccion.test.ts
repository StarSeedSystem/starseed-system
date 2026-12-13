/**
 * Test de `exigirDuenoCapaProduccion` (BIB1213-A1)
 * ─────────────────────────────────────────────────────────────────────────────
 * La puerta de dueño de la capa privada «Producción StarSeed» solo deja pasar
 * al usuario configurado en STARSEED_CAPA_PRODUCCION_DUENOS. En desarrollo y
 * en despliegue local no exige dueño.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { exigirDuenoCapaProduccion } from "../puerta-capa-produccion";

function peticionConHost(host: string): Request {
    return new Request(`http://${host}/api/library/produccion`, {
        headers: { host },
    });
}

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("exigirDuenoCapaProduccion", () => {
    it("NODE_ENV=development → null (pasa sin dueño)", async () => {
        vi.stubEnv("NODE_ENV", "development");
        const req = peticionConHost("localhost:9002");
        const res = await exigirDuenoCapaProduccion(req);
        expect(res).toBeNull();
    });

    it("producción + VERCEL=1 + sin usuario → 401", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("VERCEL", "1");
        const req = peticionConHost("starseed-os.vercel.app");
        const res = await exigirDuenoCapaProduccion(req, {
            obtenerUsuarioId: async () => null,
        });
        expect(res).not.toBeNull();
        expect(res!.status).toBe(401);
        const json = await res!.json();
        expect(json.error).toBe("Inicia sesión para ver tu capa privada");
    });

    it("producción + VERCEL=1 + usuario u-2 con DUENOS=u-1, u-3 → 403", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("VERCEL", "1");
        vi.stubEnv("STARSEED_CAPA_PRODUCCION_DUENOS", "u-1, u-3");
        const req = peticionConHost("starseed-os.vercel.app");
        const res = await exigirDuenoCapaProduccion(req, {
            obtenerUsuarioId: async () => "u-2",
        });
        expect(res).not.toBeNull();
        expect(res!.status).toBe(403);
        const json = await res!.json();
        expect(json.error).toBe("Esta capa es privada");
    });

    it("DUENOS vacío → 403", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("VERCEL", "1");
        vi.stubEnv("STARSEED_CAPA_PRODUCCION_DUENOS", "");
        const req = peticionConHost("starseed-os.vercel.app");
        const res = await exigirDuenoCapaProduccion(req, {
            obtenerUsuarioId: async () => "u-1",
        });
        expect(res).not.toBeNull();
        expect(res!.status).toBe(403);
    });

    it("usuario u-3 con DUENOS=u-1, u-3 → null (pasa)", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("VERCEL", "1");
        vi.stubEnv("STARSEED_CAPA_PRODUCCION_DUENOS", "u-1, u-3");
        const req = peticionConHost("starseed-os.vercel.app");
        const res = await exigirDuenoCapaProduccion(req, {
            obtenerUsuarioId: async () => "u-3",
        });
        expect(res).toBeNull();
    });

    it("producción sin VERCEL con host localhost:9002 → null (despliegue local)", async () => {
        vi.stubEnv("NODE_ENV", "production");
        // VERCEL no está definido
        const req = peticionConHost("localhost:9002");
        const res = await exigirDuenoCapaProduccion(req, {
            obtenerUsuarioId: async () => "u-999",
        });
        expect(res).toBeNull();
    });
});