// @vitest-environment jsdom
/** CTL1129R-d2 · el «no-autorizado» de abrir-sesion vuelve al controlador en menos de 2 s. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Enviada { nombre: string; nonce: string; args: Record<string, unknown> }
interface Resp { ok: boolean; motivo: string; resultado?: unknown }

const estado = vi.hoisted(() => ({
    oyente: null as null | ((m: { cuerpo: unknown }) => void),
    pendiente: null as null | Enviada,
    enviados: [] as Enviada[],
    colas: {} as Record<string, Resp[]>,
    respuestas: new Map<string, unknown>(),
    spki: "SPKI-CTL1129R" as string | null,
    crearClave: 0,
}));

function decidir(p: Enviada): Resp {
    const cola = estado.colas[p.nombre] ?? [];
    return cola.length ? cola.shift()! : { ok: true, motivo: "ok" };
}

vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "cuenta-magga" }));
vi.mock("@/lib/neurons/neurons", () => ({ thisDeviceId: () => "2f497ab2-b6d8-44c2-9d6c-a99f000178f7" }));
vi.mock("./nombre-propio", () => ({ nombreNeuronaPropia: () => "Teléfono" }));
vi.mock("@/lib/neurons/color-publico-ajuste", () => ({ colorPublicoPropio: () => "#3c9fdd" }));
vi.mock("@/lib/llamadas/voz-datos/diagnostico", () => ({ anotarLlamada: () => undefined }));
vi.mock("@/lib/nativa/puente", () => ({ puenteNativo: () => ({ disponible: false, llamar: async () => ({ ok: false }) }) }));
vi.mock("@/ai/astraura/mesh/recipient-crypto", () => ({ encryptEnvelopeFor: async () => ({ t: "env" }), decryptEnvelopeFor: async () => null }));
vi.mock("@/lib/malla/archivo-seguro-real", () => ({ destinatariosReales: async () => [{ pub: {} }] }));
vi.mock("../aviso-peticion", () => ({ crearAvisador: () => () => "si" }));
vi.mock("../aviso-peticion-salidas", () => ({ SALIDAS_REALES: {}, resolverLocal: () => null }));
vi.mock("../pantalla-origen", () => ({ registrarPuerta: () => undefined, revisarOrigen: () => undefined }));
vi.mock("../nativo", () => ({
    puenteNativoControl: async () => ({ disponible: () => false, abrir: async () => ({ ok: false }), orden: async () => ({ ok: false }), anotar: () => undefined, parar: async () => undefined }),
    alPararNativo: async () => () => undefined,
    capacidadesNativas: async () => ({ falta: [] }),
}));
vi.mock("@/lib/chats-genesis/firma-aparato", async (orig) => {
    const real = await orig<typeof import("@/lib/chats-genesis/firma-aparato")>();
    return {
        ...real,
        spkiDelAparato: async () => estado.spki,
        crearClaveAparato: async () => { estado.crearClave += 1; estado.spki = "SPKI-CREADA"; return { aparato: {} as never, spki: "SPKI-CREADA" }; },
        firmarOrdenControl: async (construir: (b: { cuenta: string; de: string; seq: number }) => unknown) => {
            const carga = construir({ cuenta: "cuenta-magga", de: "f".repeat(64), seq: estado.enviados.length + 1 });
            return { v: 1, carga: Buffer.from(JSON.stringify(carga)).toString("base64url"), firma: "firma" };
        },
    };
});
vi.mock("../sellado", () => ({
    esRespuestaSellada: (x: unknown) => !!x && (x as { t?: unknown }).t === "control.respuesta",
    sellarOrden: async (orden: unknown) => {
        const c = JSON.parse(Buffer.from((orden as { carga: string }).carga, "base64url").toString("utf8")) as { nonce: string; accion: { nombre: string; args: Record<string, unknown> } };
        estado.pendiente = { nombre: c.accion.nombre, nonce: c.nonce, args: c.accion.args };
        estado.enviados.push(estado.pendiente);
        return { mensaje: { t: "control.sellado", v: 1, s: {} }, kr: new Uint8Array(32) };
    },
    abrirRespuesta: async (msg: { n?: string }, _kr: Uint8Array, nonce: string) => (msg.n === nonce && estado.respuestas.get(nonce)) || null,
    sellarRespuesta: async () => null,
}));
vi.mock("@/lib/malla/transporte-universal", () => ({
    alRecibirMensaje: (_c: string, f: (m: { cuerpo: unknown }) => void) => { estado.oyente = f; return () => undefined; },
    enviarMensaje: async () => {
        const p = estado.pendiente!;
        estado.respuestas.set(p.nonce, { tipo: "respuesta", nonce: p.nonce, ...decidir(p) });
        queueMicrotask(() => estado.oyente?.({ cuerpo: { t: "control.respuesta", v: 1, n: p.nonce, iv: "", ct: "" } }));
        return { ok: true, enlace: null };
    },
}));
vi.mock("../medio-estado", () => ({
    enviarOrdenPorMedio: async (t: { enviarMensaje: (d: unknown, c: string, b: unknown) => Promise<{ ok?: boolean }> }, para: string, canal: string, cuerpo: unknown) => {
        const r = await t.enviarMensaje({ neuronDeviceId: para }, canal, cuerpo);
        return { ok: r.ok !== false };
    },
}));

import { conPresentacionDeAparato, mandarOrden, neuronaParaResponder, pararCanalControl } from "../canal";
import { permisoDeFabrica, type PermisoControl } from "../sesion";

const DESTINO = "62d50afc-6354-414c-9835-028f525b9d4a";
const TELEFONO = "2f497ab2-b6d8-44c2-9d6c-a99f000178f7";

beforeEach(() => {
    estado.oyente = null;
    estado.pendiente = null;
    estado.enviados.length = 0;
    estado.colas = {};
    estado.respuestas.clear();
    estado.spki = "SPKI-CTL1129R";
    estado.crearClave = 0;
});
afterEach(() => pararCanalControl());

describe("CTL1129R-d2 · el rechazo de abrir-sesion vuelve al controlador", () => {
    it("la orden lleva spki y neurona, y el «no-autorizado» termina en menos de 2 s", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "no-autorizado" }];
        const t0 = Date.now();
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(r).toMatchObject({ ok: false, motivo: "no-autorizado" });
        expect(Date.now() - t0).toBeLessThan(2000);
        expect(estado.enviados).toHaveLength(1);
        expect(estado.enviados[0].args).toMatchObject({ spki: "SPKI-CTL1129R", neurona: TELEFONO });
    });
    it("contra un validador anterior («argumentos») reintenta una vez sin la presentación", async () => {
        estado.colas["abrir-sesion"] = [
            { ok: false, motivo: "argumentos" },
            { ok: true, motivo: "ok", resultado: { sesion: "a".repeat(32), nivel: "controlar" } },
        ];
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(r.ok).toBe(true);
        expect(estado.enviados).toHaveLength(2);
        expect(estado.enviados[0].args.spki).toBe("SPKI-CTL1129R");
        expect(estado.enviados[1].args.spki).toBeUndefined();
    });
    it("sin clave, la crea una sola vez, reintenta y devuelve el motivo tal cual", async () => {
        estado.spki = null;
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "no-autorizado" }];
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(estado.crearClave).toBe(1);
        expect(r.motivo).toBe("no-autorizado");
        expect(estado.enviados[0].args.spki).toBe("SPKI-CREADA");
    });
});

describe("CTL1129R-d2 · piezas puras del camino de vuelta", () => {
    it("solo abrir-sesion se enriquece y nunca pisa lo que ya trae", () => {
        expect(conPresentacionDeAparato("abrir-sesion", {}, "S", "N")).toEqual({ spki: "S", neurona: "N" });
        expect(conPresentacionDeAparato("abrir-sesion", { spki: "otra" }, "S", "N")).toEqual({ spki: "otra", neurona: "N" });
        expect(conPresentacionDeAparato("leer-estado", {}, "S", "N")).toEqual({});
        expect(conPresentacionDeAparato("abrir-sesion", {}, null, "N")).toEqual({});
    });
    it("la respuesta va a la neurona del controlador pendiente; presentarse puede decir la suya", () => {
        const p: PermisoControl = {
            ...permisoDeFabrica(),
            pendientes: [{ huella: "h", spki: "s", cuenta: "c", nombre: "Tel", neurona: TELEFONO, desde: "2026-11-30T04:20:27Z" }],
        };
        expect(neuronaParaResponder(p, "abrir-sesion", {}, "h")).toBe(TELEFONO);
        expect(neuronaParaResponder(p, "presentarse", { neurona: "otra-neurona" }, "desconocida")).toBe("otra-neurona");
        expect(neuronaParaResponder(p, "abrir-sesion", { neurona: "otra-neurona" }, "desconocida")).toBeNull();
    });
});
