// @vitest-environment-options {"url": "https://starseed-os.vercel.app/metagenesis"}
/**
 * Relevo de MetaGenesis cuando la Mac no contesta (2026-12-12 · MGX1212G).
 *
 * Con `fetch` inyectado se cubren los tres casos medidos: Mac lenta (contesta igual), Mac
 * caída con el A1 vivo (la consola sigue por el servidor siempre encendido) y los dos
 * caídos (se dice con claridad, sin callejón sin salida). Nada toca red ni Supabase real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const MAC = "https://mac-genesis.example";
const A1 = "https://a1-genesis.example";

const estado = vi.hoisted(() => ({
    miembro: true,
    nueva: [] as Array<{ maquina: string; url: string; tipo: "mac" | "a1" | null; ultimo_latido: string | null }>,
    vieja: null as null | { url: string; encendido: boolean; ultimo_latido: string | null; arrancado_en: null; maquina: string; motivo: null },
}));
const ponerModoRemoto = vi.hoisted(() => vi.fn());

vi.mock("@/lib/metagenesis/accesos", () => ({
    miAccesoMetaGenesis: async () => ({ miembro: estado.miembro, dueno: false }),
}));
vi.mock("@/lib/metagenesis/motor", () => ({
    proveedorTokenDeLaSesion: () => async () => "token-de-prueba",
    leerMotor: async () => ({ ok: true, fila: estado.vieja }),
    leerMotores: async () => ({ ok: true, candidatos: estado.nueva }),
    sondearMotor: async (base: string) => {
        try {
            const r = await (globalThis.fetch)(`${base}/api/mando/latido`, { cache: "no-store" });
            if (r.status >= 200 && r.status < 300) return { ok: true };
            if (r.status === 401 || r.status === 403) return { ok: false, tipo: "rechazado", estado: r.status };
            return { ok: false, tipo: "sin-respuesta", estado: r.status };
        } catch {
            return { ok: false, tipo: "sin-respuesta" };
        }
    },
}));
vi.mock("@/lib/mando/guardia-fetch", () => ({
    ponerModoRemoto,
    fetchSinGuardia: () => globalThis.fetch,
}));

import { AppearanceProvider } from "@/context/appearance-context";
import { MetaGenesisRemoto } from "../metagenesis-remoto";

function motor(maquina: string, url: string, tipo: "mac" | "a1", latido: string | null = null) {
    return { maquina, url, tipo, ultimo_latido: latido };
}

/** `fetch` inyectado: cada URL responde lo que diga el plan, con su retardo. */
function inyectarFetch(plan: Record<string, { estado: number; retardoMs?: number }>) {
    globalThis.fetch = vi.fn(async (entrada: RequestInfo | URL) => {
        const url = String(entrada);
        const clave = Object.keys(plan).find((base) => url.startsWith(base));
        const respuesta = clave ? plan[clave] : { estado: 404 };
        if (respuesta.retardoMs) await new Promise((listo) => setTimeout(listo, respuesta.retardoMs));
        return new Response(null, { status: respuesta.estado });
    }) as typeof fetch;
}

function pintar() {
    return render(
        <AppearanceProvider>
            <MetaGenesisRemoto>
                <p>consola</p>
            </MetaGenesisRemoto>
        </AppearanceProvider>,
    );
}

describe("relevo de MetaGenesis sin la Mac", () => {
    const fetchOriginal = globalThis.fetch;

    beforeEach(() => {
        estado.miembro = true;
        estado.vieja = null;
        estado.nueva = [];
        ponerModoRemoto.mockClear();
    });
    afterEach(() => {
        globalThis.fetch = fetchOriginal;
    });

    it("Mac lenta: espera su respuesta y pinta la consola en vez de darla por apagada", async () => {
        estado.nueva = [motor("Mac", MAC, "mac", new Date().toISOString())];
        inyectarFetch({ [MAC]: { estado: 200, retardoMs: 250 } });
        pintar();
        const aviso = await screen.findByTestId("metagenesis-remoto-conectado");
        expect(aviso).toHaveTextContent("Conectado a MetaGenesis en la Mac");
        expect(screen.getByText("consola")).toBeInTheDocument();
        expect(screen.queryByText(/está apagada o sin túnel/)).toBeNull();
    });

    it("Mac caída con el A1 vivo: releva al servidor siempre encendido y lo dice", async () => {
        const ahora = new Date().toISOString();
        estado.nueva = [motor("Mac", MAC, "mac", ahora), motor("A1", A1, "a1", ahora)];
        inyectarFetch({ [MAC]: { estado: 530 }, [A1]: { estado: 200 } });
        pintar();
        const relevo = await screen.findByTestId("metagenesis-remoto-relevo");
        expect(relevo).toHaveTextContent(/no contesta; sigues con el servidor siempre encendido/i);
        expect(screen.getByTestId("metagenesis-remoto-conectado")).toHaveTextContent("Conectado a MetaGenesis en A1");
        expect(screen.getByText("consola")).toBeInTheDocument();
        expect(ponerModoRemoto).toHaveBeenCalledWith(expect.objectContaining({ base: A1 }));
    });

    it("los dos caídos: dice que la Mac y el servidor siempre encendido no contestan y no pinta la consola", async () => {
        const ahora = new Date().toISOString();
        estado.nueva = [motor("Mac", MAC, "mac", ahora), motor("A1", A1, "a1", ahora)];
        inyectarFetch({ [MAC]: { estado: 530 }, [A1]: { estado: 530 } });
        pintar();
        expect(await screen.findByText("La Mac no contesta y el servidor siempre encendido tampoco.")).toBeInTheDocument();
        expect(screen.getByText(/Mac \(Sin respuesta/)).toBeInTheDocument();
        expect(screen.getByText(/A1 \(Sin respuesta/)).toBeInTheDocument();
        expect(screen.queryByText("consola")).toBeNull();
    });
});
