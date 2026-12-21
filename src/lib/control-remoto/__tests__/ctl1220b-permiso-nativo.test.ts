/**
 * CTL1220B · el permiso «Permitir el control en este aparato» sobrevive a que se pierda
 * `localStorage` (relevo caliente, cambio de origen o migración): el interruptor nativo manda.
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
    respuesta: { ok: true, valor: { interruptor: true } } as { ok: boolean; valor?: { interruptor?: unknown } },
    cambios: 0,
    leidos: [] as boolean[],
    oyente: null as null | ((m: { cuerpo: unknown }) => void),
    /** 1221: el apagado del interruptor nativo; null = termina al momento. */
    apagando: null as null | Promise<void>,
}));

vi.mock("@/lib/nativa/puente", () => ({
    puenteNativo: () => ({ llamar: async (cmd: string) => (cmd === "control_neuronas_estado" ? estado.respuesta : { ok: false, motivo: "no" }) }),
}));
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "cuenta-alex" }));
vi.mock("@/lib/neurons/neurons", () => ({ thisDeviceId: () => "aaaa0002-0000-4000-8000-000000000003" }));
vi.mock("@/ai/astraura/mesh/recipient-crypto", () => ({ decryptEnvelopeFor: async () => null, encryptEnvelopeFor: async () => null }));
vi.mock("../nativo", () => ({
    puenteNativoControl: async () => ({ disponible: () => false, abrir: async () => ({ ok: false }), orden: async () => ({ ok: false }), anotar: () => undefined, parar: async () => undefined }),
    alPararNativo: async () => () => undefined,
    apagarInterruptorNativo: () => estado.apagando ?? Promise.resolve(),
    prepararIndicadorNativo: async () => undefined,
}));
vi.mock("../aviso-peticion", () => ({ crearAvisador: () => () => "si" }));
vi.mock("../aviso-peticion-salidas", () => ({ SALIDAS_REALES: {}, resolverLocal: () => null }));
vi.mock("../pantalla-origen", () => ({ registrarPuerta: () => undefined, revisarOrigen: () => undefined }));
vi.mock("@/lib/malla/transporte-universal", () => ({
    alRecibirMensaje: (_canal: string, f: (m: { cuerpo: unknown }) => void) => {
        estado.oyente = f;
        return () => undefined;
    },
    enviarMensaje: async () => undefined,
}));
vi.mock("../sesion", async (orig) => {
    const real = await orig<typeof import("../sesion")>();
    class PuertaEspia {
        constructor(private readonly d: { leerPermiso: () => { encendido: boolean } }) {
            estado.leidos.push(d.leerPermiso().encendido);
        }
        sesionActiva() {
            return null;
        }
    }
    return { ...real, PuertaControl: PuertaEspia };
});

import { CLAVE_PERMISO, EVENTO_CAMBIO, guardarPermisoLocal, iniciarCanalControl, leerPermisoLocal, pararCanalControl, sincronizarPermisoNativo } from "../canal";

const CTRL = {
    huella: "a".repeat(64),
    spki: "spki",
    cuenta: "cuenta-alex",
    nombre: "Tableta",
    neurona: "bbbb0001-0000-4000-8000-000000000004",
    desde: "2026-12-20T23:00:00Z",
};

function escribirLocal(encendido: boolean) {
    window.localStorage.setItem(CLAVE_PERMISO, JSON.stringify({ encendido, nivel: "ver", controladores: [CTRL], pendientes: [] }));
}

const oirCambio = () => window.addEventListener(EVENTO_CAMBIO, escucha);
const escucha = () => void (estado.cambios += 1);

beforeEach(() => {
    window.localStorage.clear();
    estado.respuesta = { ok: true, valor: { interruptor: true } };
    estado.cambios = 0;
    estado.leidos.length = 0;
    estado.apagando = null;
});

afterEach(() => {
    window.removeEventListener(EVENTO_CAMBIO, escucha);
    pararCanalControl();
});

describe("CTL1220B · el permiso web se reconcilia con el interruptor nativo", () => {
    it("si localStorage se perdió el encendido y el nativo sigue encendido, lo restaura sin borrar lo demás", async () => {
        escribirLocal(false);
        oirCambio();
        await sincronizarPermisoNativo();
        const p = leerPermisoLocal();
        expect(p.encendido).toBe(true);
        expect(p.nivel).toBe("ver");
        expect(p.controladores).toEqual([CTRL]);
        expect(estado.cambios).toBe(1);
    });

    it("si el nativo se apagó, el permiso local no sigue diciendo encendido; si ya coinciden no avisa de más", async () => {
        escribirLocal(true);
        estado.respuesta = { ok: true, valor: { interruptor: false } };
        oirCambio();
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(false);
        expect(estado.cambios).toBe(1);
        await sincronizarPermisoNativo();
        expect(estado.cambios).toBe(1);
    });

    it("sin app nativa o sin estado con interruptor no toca el permiso local", async () => {
        escribirLocal(true);
        estado.respuesta = { ok: false };
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(true);
        estado.respuesta = { ok: true, valor: {} };
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(true);
    });

    it("el canal lo sincroniza ANTES de crear la puerta que leerá el permiso", async () => {
        escribirLocal(false);
        await iniciarCanalControl();
        expect(estado.leidos).toEqual([true]);
    });

    it("con el canal ya arrancado, volver a iniciarlo reconcilia igualmente el permiso perdido", async () => {
        await iniciarCanalControl();
        window.localStorage.clear();
        expect(leerPermisoLocal().encendido).toBe(false);
        await iniciarCanalControl();
        expect(leerPermisoLocal().encendido).toBe(true);
    });
});

describe("1221 · restaurar el permiso desde el nativo no sube el nivel ni reenciende un apagado en curso", () => {
    it("sin copia web (se perdió todo) restaura encendido con el nivel más bajo, «ver», no el de fábrica", async () => {
        await sincronizarPermisoNativo();
        const p = leerPermisoLocal();
        expect(p.encendido).toBe(true);
        expect(p.nivel).toBe("ver");
    });

    it("con copia web conserva su nivel (no lo cambia por el de fábrica)", async () => {
        window.localStorage.setItem(CLAVE_PERMISO, JSON.stringify({ encendido: false, nivel: "ver", controladores: [], pendientes: [] }));
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().nivel).toBe("ver");
    });

    it("si la persona lo acaba de apagar y el nativo aún dice encendido, no lo vuelve a encender", async () => {
        let terminar = () => undefined as void;
        estado.apagando = new Promise<void>((r) => { terminar = r; });
        window.localStorage.setItem(CLAVE_PERMISO, JSON.stringify({ encendido: true, nivel: "ver", controladores: [], pendientes: [] }));
        guardarPermisoLocal({ encendido: false, nivel: "ver", controladores: [], pendientes: [] });
        // El nativo todavía no se enteró del apagado.
        estado.respuesta = { ok: true, valor: { interruptor: true } };
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(false);
        // Ni tras recargar la página a mitad del apagado (la marca vive en el almacenamiento).
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(false);
        // Cuando el nativo confirma el apagado, la marca se quita y manda otra vez el nativo.
        estado.respuesta = { ok: true, valor: { interruptor: false } };
        terminar();
        await new Promise((r) => setTimeout(r, 0));
        await sincronizarPermisoNativo();
        expect(leerPermisoLocal().encendido).toBe(false);
        expect(window.localStorage.getItem(`${CLAVE_PERMISO}.apagando`)).toBeNull();
    });
});
