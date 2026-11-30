// @vitest-environment jsdom
/**
 * CTL1129R-d3 · el motivo del rechazo llega al controlador y este termina con ese motivo.
 *
 * Antes: el aparato controlado SÍ contestaba con su motivo (p. ej. «no-autorizado»),
 * pero la contestación no llegaba (o no se atendía) y el controlador se quedaba
 * esperando hasta agotar el tiempo («sin-respuesta»).
 * Ahora: el controlador recibe el motivo terminal y termina en < 2 s con ese motivo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RespuestaOrden } from "../orden";
import type { Args } from "../niveles";
import type { PermisoControl } from "../sesion";

interface Enviada {
    nombre: string;
    nonce: string;
    args: Record<string, unknown>;
}
interface Resp {
    ok: boolean;
    motivo: string;
    resultado?: unknown;
}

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

import { mandarOrden, crearClaveYPedirControl, presentarmeA, neuronaParaResponder, conPresentacionDeAparato, pararCanalControl } from "../canal";
import { permisoDeFabrica } from "../sesion";
import { MOTIVOS_TERMINALES, palabrasMotivo } from "../palabras";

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

describe("CTL1129R-d3 · el controlador recibe el motivo del rechazo y termina con él", () => {
    it("abrir-sesion: el «no-autorizado» llega al controlador en < 2 s y termina con ese motivo", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "no-autorizado" }];
        const t0 = Date.now();
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        const duracion = Date.now() - t0;
        expect(r).toMatchObject({ ok: false, motivo: "no-autorizado" });
        expect(duracion).toBeLessThan(2000);
        expect(estado.enviados).toHaveLength(1);
        expect(estado.enviados[0].args).toMatchObject({ spki: "SPKI-CTL1129R", neurona: TELEFONO });
    });

    it("abrir-sesion: el «permiso-apagado» llega al controlador en < 2 s", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "permiso-apagado" }];
        const t0 = Date.now();
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(r).toMatchObject({ ok: false, motivo: "permiso-apagado" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });

    it("abrir-sesion: el «otra-cuenta» llega al controlador en < 2 s", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "otra-cuenta" }];
        const t0 = Date.now();
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });

    it("abrir-sesion: el «sin-indicador-nativo» llega al controlador en < 2 s", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "sin-indicador-nativo" }];
        const t0 = Date.now();
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(r).toMatchObject({ ok: false, motivo: "sin-indicador-nativo" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });

    it("cualquier motivo terminal de MOTIVOS_TERMINALES hace terminar al controlador", async () => {
        for (const motivo of MOTIVOS_TERMINALES) {
            estado.colas["abrir-sesion"] = [{ ok: false, motivo }];
            const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
            expect(r.motivo).toBe(motivo);
            estado.enviados.length = 0;
        }
    });

    it("el texto del motivo viene de palabras.ts (no códigos crudos en la cara de la persona)", async () => {
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "no-autorizado" }];
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        const texto = palabrasMotivo(r.motivo);
        expect(texto).toBeDefined();
        expect(texto).not.toBe(`Motivo: ${r.motivo}`);
        expect(texto).toContain("todavía no te ha aceptado");
    });
});

describe("CTL1129R-d3 · sin-aparato: se crea la clave una vez, reintenta y devuelve el motivo tal cual", () => {
    it("sin clave previa: la crea una vez y devuelve el motivo del primer intento (el reintento solo ocurre con 'argumentos')", async () => {
        estado.spki = null;
        estado.colas["abrir-sesion"] = [{ ok: false, motivo: "no-autorizado" }];
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(estado.crearClave).toBe(1);
        expect(r.motivo).toBe("no-autorizado");
        expect(estado.enviados).toHaveLength(1);
        expect(estado.enviados[0].args.spki).toBe("SPKI-CREADA");
    });

    it("con 'argumentos' en el primer intento: reintenta una vez sin presentación y devuelve el motivo del segundo intento", async () => {
        estado.spki = null;
        estado.colas["abrir-sesion"] = [
            { ok: false, motivo: "argumentos" }, // primer intento (con presentación) - validador anterior no admite esos campos
            { ok: false, motivo: "no-autorizado" }, // segundo intento (sin presentación)
        ];
        const r = await mandarOrden(DESTINO, "abrir-sesion", {}, { esperaMs: 5000 });
        expect(estado.crearClave).toBe(1);
        expect(r.motivo).toBe("no-autorizado");
        expect(estado.enviados).toHaveLength(2);
        expect(estado.enviados[0].args.spki).toBe("SPKI-CREADA");
        expect(estado.enviados[1].args.spki).toBeUndefined();
    });

    it("crearClaveYPedirControl: crea la clave una vez, presentarse y devuelve el motivo", async () => {
        estado.spki = null;
        estado.colas["presentarse"] = [{ ok: false, motivo: "no-autorizado" }];
        const { respuesta, claveCreada } = await crearClaveYPedirControl(DESTINO, "presentarse", "Teléfono", "cuenta-magga");
        expect(claveCreada).toBe(true);
        expect(respuesta.motivo).toBe("no-autorizado");
        expect(estado.crearClave).toBe(1);
    });

    it("crearClaveYPedirControl: si la clave ya existe, no la vuelve a crear", async () => {
        estado.spki = "SPKI-EXISTENTE";
        estado.colas["presentarse"] = [{ ok: false, motivo: "no-autorizado" }];
        const { respuesta, claveCreada } = await crearClaveYPedirControl(DESTINO, "presentarse", "Teléfono", "cuenta-magga");
        expect(claveCreada).toBe(false);
        expect(respuesta.motivo).toBe("no-autorizado");
        expect(estado.crearClave).toBe(0);
    });
});

describe("CTL1129R-d3 · piezas puras del camino de vuelta (regresión)", () => {
    it("conPresentacionDeAparato solo enriquece abrir-sesion y nunca pisa lo que ya trae", () => {
        expect(conPresentacionDeAparato("abrir-sesion", {}, "S", "N")).toEqual({ spki: "S", neurona: "N" });
        expect(conPresentacionDeAparato("abrir-sesion", { spki: "otra" }, "S", "N")).toEqual({ spki: "otra", neurona: "N" });
        expect(conPresentacionDeAparato("leer-estado", {}, "S", "N")).toEqual({});
        expect(conPresentacionDeAparato("abrir-sesion", {}, null, "N")).toEqual({});
        expect(conPresentacionDeAparato("abrir-sesion", {}, "S", null)).toEqual({});
    });

    it("neuronaParaResponder devuelve la neurona del pendiente para abrir-sesion; presentarse puede decir la suya", () => {
        const p: PermisoControl = {
            ...permisoDeFabrica(),
            pendientes: [{ huella: "h", spki: "s", cuenta: "c", nombre: "Tel", neurona: TELEFONO, desde: "2026-11-30T04:20:27Z" }],
        };
        expect(neuronaParaResponder(p, "abrir-sesion", {}, "h")).toBe(TELEFONO);
        expect(neuronaParaResponder(p, "presentarse", { neurona: "otra-neurona" }, "desconocida")).toBe("otra-neurona");
        expect(neuronaParaResponder(p, "abrir-sesion", { neurona: "otra-neurona" }, "desconocida")).toBeNull();
        expect(neuronaParaResponder(p, "abrir-sesion", {}, "otra-huella")).toBeNull();
    });

    it("MOTIVOS_TERMINALES contiene los motivos que no se arreglan pidiendo otra vez", () => {
        expect(MOTIVOS_TERMINALES.has("no-autorizado")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("permiso-apagado")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("permiso-apagado-avisado")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("otra-cuenta")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("otro-destino")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("parada-nativa")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("a-mano")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("terminado-por-el-dueno")).toBe(true);
        expect(MOTIVOS_TERMINALES.has("parada-nativa-persona")).toBe(true);
        // Motivos que NO son terminales (se pueden reintentar)
        expect(MOTIVOS_TERMINALES.has("sin-respuesta")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("sin-enlace")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("caducada")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("repetida")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("limite")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("nivel")).toBe(false);
        expect(MOTIVOS_TERMINALES.has("argumentos")).toBe(false);
    });
});

describe("CTL1129R-d3 · presentarse también entrega el rechazo al controlador", () => {
    it("presentarse con «no-autorizado» termina en < 2 s", async () => {
        estado.colas["presentarse"] = [{ ok: false, motivo: "no-autorizado" }];
        const t0 = Date.now();
        const r = await presentarmeA(DESTINO, "Teléfono");
        expect(r).toMatchObject({ ok: false, motivo: "no-autorizado" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });

    it("presentarse con «otra-cuenta» termina en < 2 s", async () => {
        estado.colas["presentarse"] = [{ ok: false, motivo: "otra-cuenta" }];
        const t0 = Date.now();
        const r = await presentarmeA(DESTINO, "Teléfono");
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });
});