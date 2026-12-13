import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
    __reiniciarCacheAlmacen,
    leerManifiestoAlmacen,
    type ManifiestoCapa,
} from "../produccion-capa-almacen";

const manifiesto: ManifiestoCapa = {
    actualizado: "2026-09-01T00:00:00.000Z",
    items: [
        { nombre: "2 · Explicativos", tipo: "folder", ruta: "2 · Explicativos" },
    ],
};

const CLAVES = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "STARSEED_CAPA_PRODUCCION_BUCKET",
    "STARSEED_CAPA_PRODUCCION_OBJETO",
] as const;

let guardadas: Partial<Record<(typeof CLAVES)[number], string | undefined>> = {};

function guardarEntorno(): void {
    guardadas = {};
    for (const k of CLAVES) guardadas[k] = process.env[k];
}

function restaurarEntorno(): void {
    for (const k of CLAVES) {
        if (guardadas[k] === undefined) delete process.env[k];
        else process.env[k] = guardadas[k];
    }
}

/** Respuesta mínima tipo fetch con un manifiesto válido. */
function respuestaOk(): Response {
    return new Response(JSON.stringify(manifiesto), {
        status: 200,
        headers: { "Content-Type": "application/json" },
    });
}

describe("produccion-capa-almacen · leerManifiestoAlmacen", () => {
    beforeEach(() => {
        guardarEntorno();
        __reiniciarCacheAlmacen();
        process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proyecto.supabase.co";
        process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-de-prueba";
        delete process.env.SUPABASE_URL;
        delete process.env.STARSEED_CAPA_PRODUCCION_BUCKET;
        delete process.env.STARSEED_CAPA_PRODUCCION_OBJETO;
    });

    afterEach(() => {
        restaurarEntorno();
        __reiniciarCacheAlmacen();
        vi.restoreAllMocks();
    });

    it("devuelve el manifiesto y la segunda llamada dentro de 60 s no repite fetch", async () => {
        let llamadas = 0;
        const fetchFalso = vi.fn(async () => {
            llamadas += 1;
            return respuestaOk();
        });
        let momento = 1_000_000;
        const ahora = () => momento;

        const primero = await leerManifiestoAlmacen({ fetchFn: fetchFalso as unknown as typeof fetch, ahora });
        expect(primero).toEqual(manifiesto);
        expect(llamadas).toBe(1);

        momento += 30_000;
        const segundo = await leerManifiestoAlmacen({ fetchFn: fetchFalso as unknown as typeof fetch, ahora });
        expect(segundo).toEqual(manifiesto);
        expect(llamadas).toBe(1);
    });

    it("sin clave de servicio devuelve null sin llamar a fetch", async () => {
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
        let llamadas = 0;
        const fetchFalso = vi.fn(async () => {
            llamadas += 1;
            return respuestaOk();
        });
        const resultado = await leerManifiestoAlmacen({
            fetchFn: fetchFalso as unknown as typeof fetch,
        });
        expect(resultado).toBeNull();
        expect(llamadas).toBe(0);
    });

    it("respuesta 404 devuelve null", async () => {
        const fetchFalso = vi.fn(async () => new Response("no", { status: 404 }));
        const resultado = await leerManifiestoAlmacen({
            fetchFn: fetchFalso as unknown as typeof fetch,
        });
        expect(resultado).toBeNull();
    });

    it("pide la URL del objeto por defecto con la cabecera Authorization", async () => {
        let urlPedida = "";
        let cabeceras: Record<string, string> = {};
        const fetchFalso = vi.fn(async (entrada: unknown, init?: unknown) => {
            urlPedida = String(entrada);
            cabeceras = ((init as { headers?: Record<string, string> })?.headers ?? {}) as Record<string, string>;
            return respuestaOk();
        });
        await leerManifiestoAlmacen({ fetchFn: fetchFalso as unknown as typeof fetch });
        expect(urlPedida).toContain(
            "/storage/v1/object/capas-privadas/maggasukha/produccion-starseed/manifiesto.json",
        );
        expect(cabeceras.Authorization).toBe("Bearer clave-de-prueba");
        expect(cabeceras.apikey).toBe("clave-de-prueba");
    });
});
