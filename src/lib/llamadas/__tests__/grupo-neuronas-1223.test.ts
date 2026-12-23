/**
 * GRP1223B · la llamada de grupo por Bluetooth o red local nativa, de punta a punta con un transporte en memoria: quien no
 * tiene enlace WebRTC local suena por su neurona, la respuesta vuelve por ella y nadie llama en nombre de otro.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";

interface Presente {
    id: string;
}
type Oyente = (m: { cuerpo: unknown; origen: { enlaceId: string } }) => void;

const h = vi.hoisted(() => {
    const motores: MotorFalso[] = [];
    class MotorFalso {
        colgado: string | null = null;
        avisos: string[] = [];
        oyentes = new Set<(e: { fase: string }) => void>();
        constructor(public opc: { canalesDirectos: () => unknown[]; vozDatos?: (par: string) => { neurona?: string | null; escalarWifi?: unknown } | null }) {
            motores.push(this);
        }
        async prepararMedios() {
            return { audio: true, error: null };
        }
        avisar(t: string | null) {
            if (t) this.avisos.push(t);
        }
        entrar() {
            this.opc.canalesDirectos();
            return true;
        }
        estado() {
            return { fase: "esperando", contestada: false };
        }
        suscribir(cb: (e: { fase: string }) => void) {
            this.oyentes.add(cb);
            return () => this.oyentes.delete(cb);
        }
        colgar(m: string) {
            this.colgado = m;
            for (const cb of Array.from(this.oyentes)) cb({ fase: "terminada" });
        }
        get cerrada() {
            return !!this.colgado;
        }
    }
    return {
        motores,
        MotorFalso,
        disponibles: [] as unknown[],
        enviados: [] as Array<{ a: unknown; cuerpo: { t: string; [k: string]: unknown } }>,
        /** Neurona → por qué no sale lo que se le manda. */
        fallan: new Map<string, string>(),
        oyentes: new Set<unknown>(),
        presencia: new Map<string, (p: Presente[]) => void>(),
    };
});

vi.mock("@/lib/malla/transporte-universal", () => ({
    enlacesDisponibles: async () => h.disponibles,
    enviarMensaje: async (a: { neuronDeviceId: string }, _canal: string, cuerpo: { t: string }) => {
        const falla = h.fallan.get(a.neuronDeviceId);
        if (falla) return { ok: false, intentos: [{ enlaceId: "ble:x", tipo: "ble", ok: false, detalle: falla }] };
        h.enviados.push({ a, cuerpo });
        return { ok: true };
    },
    alRecibirMensaje: (_canal: string, cb: unknown) => {
        h.oyentes.add(cb);
        return () => h.oyentes.delete(cb);
    },
}));
vi.mock("@/lib/network/malla-neuronas", () => ({ snapshotMallaNeuronas: () => ({ misDispositivos: [{ neuronId: "n-tab" }] }) }));
vi.mock("@/lib/llamadas/identidad", () => ({
    miIdentidad: async () => ({ base: "u-yo", uid: "u-yo", nombre: "Yo", avatar: null, invitado: false }),
    clavePestana: (b: string) => `${b}:tab`,
}));
vi.mock("@/lib/llamadas/acciones", () => ({
    hayLlamadaEnCurso: () => false,
    activarLlamada: () => undefined,
    extrasDeNeurona: async (neurona: string) => ({
        neurona,
        abrirCanal: () => ({
            onPresencia: (cb: (p: Presente[]) => void) => {
                h.presencia.set(neurona, cb);
                return () => undefined;
            },
        }),
        voz: { neurona, escalarWifi: () => undefined },
    }),
}));
vi.mock("@/lib/llamadas/medios", () => ({
    soportaLlamadas: () => true,
    obtenerMedios: async () => ({ stream: { id: "s" }, aviso: null, error: null }),
    pararStream: () => undefined,
}));
vi.mock("@/lib/llamadas/motor", () => ({ MotorLlamada: h.MotorFalso }));

import { __vaciarRegistroEnlacesLocales } from "@/lib/malla/registro-enlaces-locales";
import { __reiniciarLlamadas, leerLlamadas } from "@/lib/llamadas/store";
import { salaGrupoMalla } from "@/lib/llamadas/grupo-malla";
import {
    empezarLlamadaGrupoMalla,
    enlacesNeuronaParaGrupo,
    enlacesParaContestar,
    iniciarGrupoMalla,
    rechazarGrupoMalla,
    unirseAGrupoMalla,
} from "@/lib/llamadas/grupo-malla-motor";

function disponible(id: string, tipo: "ble" | "nativo" | "cuenta", neuronDeviceId?: string, uid?: string, abierto = true): EnlaceDisponible {
    return {
        id,
        tipo,
        etiqueta: id,
        abierto,
        sinInternet: true,
        alcanza: { ...(neuronDeviceId ? { neuronDeviceId } : {}), ...(uid ? { uid } : {}) },
        admite: { mensaje: true, archivo: true },
    } as unknown as EnlaceDisponible;
}
const llega = (enlaceId: string, cuerpo: unknown) => h.oyentes.forEach((cb) => (cb as Oyente)({ cuerpo, origen: { enlaceId } }));
const esperar = () => new Promise((r) => setTimeout(r, 20));
const a = (n: string) => h.enviados.filter((e) => (e.a as { neuronDeviceId: string }).neuronDeviceId === n).map((e) => e.cuerpo);

let parar: () => void = () => undefined;
beforeEach(async () => {
    __vaciarRegistroEnlacesLocales();
    __reiniciarLlamadas();
    h.motores.length = 0;
    h.enviados.length = 0;
    h.presencia.clear();
    h.fallan.clear();
    // La tableta es mía y su enlace no dice la cuenta: la da la lista de mis aparatos.
    h.disponibles = [disponible("ble:tab", "ble", "n-tab"), disponible("nativo:10.0.0.2", "nativo", "n-ana", "u-ana")];
    parar = iniciarGrupoMalla();
    await esperar();
});
afterEach(() => parar());

describe("enlacesNeuronaParaGrupo", () => {
    it("un enlace por neurona, la red local gana a Bluetooth, y lo cerrado, lo de internet o lo anónimo no entra", () => {
        const e = enlacesNeuronaParaGrupo([
            disponible("ble:1", "ble", "n-1", "u-1"),
            disponible("nativo:1", "nativo", "n-1", "u-1"),
            disponible("ble:2", "ble", "n-2", "u-2"),
            disponible("ble:3", "ble", "n-3", "u-3", false),
            disponible("cuenta:4", "cuenta", "n-4", "u-4"),
            disponible("ble:5", "ble"),
        ]);
        expect(e.map((x) => [x.id, !!x.esBluetooth])).toEqual([["neurona:n-1", false], ["neurona:n-2", true]]);
    });
});

describe("quien llama", () => {
    const llamar = () => empezarLlamadaGrupoMalla({ hiloId: "h", tipoChat: "grupo", tipo: "video", titulo: "T", miembros: ["u-ana"] });

    it("invita a cada neurona por su id y baja a voz por el Bluetooth", async () => {
        expect((await llamar()).ok).toBe(true);
        expect(a("n-tab")).toHaveLength(1);
        expect(a("n-ana")[0]).toMatchObject({ t: "llg.inv", video: false });
    });

    it("si a una no le llega, sigue con la otra e insiste hasta que le llegue", async () => {
        h.fallan.set("n-tab", "el cifrado aún no está listo");
        vi.useFakeTimers();
        try {
            const p = llamar();
            await vi.advanceTimersByTimeAsync(100);
            expect((await p).ok).toBe(true);
            expect(a("n-tab")).toHaveLength(0);
            h.fallan.clear();
            await vi.advanceTimersByTimeAsync(2_000);
            expect(a("n-tab").map((c) => c.t)).toEqual(["llg.inv"]);
        } finally {
            vi.useRealTimers();
        }
    });

    it("si no le llega a nadie, cuelga y dice por qué, sin mandar el aviso de fin", async () => {
        h.fallan.set("n-tab", "el otro aparato no contesta").set("n-ana", "el otro aparato no contesta");
        vi.useFakeTimers();
        try {
            const p = llamar();
            await vi.advanceTimersByTimeAsync(20_000);
            const r = await p;
            expect(r.ok).toBe(false);
            expect(h.motores[0].colgado).toMatch(/ningún enlace sin internet: el otro aparato no contesta\.$/);
            expect(h.enviados).toHaveLength(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it("la voz por datos de cada par sale por la neurona de SU canal, aunque compartan cuenta", async () => {
        h.disponibles = [disponible("ble:tab", "ble", "n-tab", "u-yo"), disponible("ble:mov", "ble", "n-mov", "u-yo")];
        await llamar();
        h.presencia.get("n-tab")?.([{ id: "u-yo:tab" }, { id: "u-yo:t2" }]);
        h.presencia.get("n-mov")?.([{ id: "u-yo:t3" }]);
        const voz = h.motores[0].opc.vozDatos;
        expect(voz?.("u-yo:t2")?.neurona).toBe("n-tab");
        expect(voz?.("u-yo:t3")?.neurona).toBe("n-mov");
        expect(voz?.("u-yo:tab")).toBeNull();
        expect(voz?.("u-yo:t2")?.escalarWifi).toBeUndefined();
    });

    it("cuenta los «no» que vuelven por la neurona y al colgar deja de sonar en quien no contestó", async () => {
        const r = await llamar();
        llega("nativo:10.0.0.2", { t: "llg.res", v: 1, s: r.sala, si: false, de: { uid: "u-ana", nombre: "Ana" }, alcanza: [] });
        await esperar();
        expect(h.motores[0].avisos.at(-1)).toMatch(/^Ana no puede atender/);
        h.motores[0].colgar("fin");
        await esperar();
        expect(a("n-tab").map((m) => m.t)).toEqual(["llg.inv", "llg.fin"]);
        expect(a("n-ana").map((m) => m.t)).toEqual(["llg.inv"]);
    });
});

describe("quien recibe", () => {
    const sala = salaGrupoMalla("h", "x");
    const inv = (uid = "u-ana") => ({ t: "llg.inv", v: 1, s: sala, h: "h", tc: "grupo", tipo: "audio", video: false, de: { uid, nombre: "Ana" }, miembros: ["u-ana", "u-yo"], ts: Date.now() });

    it("suena, se acepta por la misma neurona y contesta que sí", async () => {
        llega("nativo:10.0.0.2", inv());
        await esperar();
        const t = leerLlamadas().timbres[0];
        expect(t.malla?.enlaceId).toBe("neurona:n-ana");
        expect((await unirseAGrupoMalla(t)).ok).toBe(true);
        expect(h.presencia.has("n-ana")).toBe(true);
        expect(a("n-ana")).toEqual([expect.objectContaining({ t: "llg.res", si: true, s: sala })]);
    });

    it("rechazar contesta a esa neurona, y el fin de quien llama quita el timbre", async () => {
        llega("nativo:10.0.0.2", inv());
        await esperar();
        await rechazarGrupoMalla(leerLlamadas().timbres[0]);
        expect(a("n-ana")).toEqual([expect.objectContaining({ t: "llg.res", si: false })]);
        llega("nativo:10.0.0.2", { t: "llg.fin", v: 1, s: sala, de: { uid: "u-ana" } });
        await esperar();
        expect(leerLlamadas().timbres).toHaveLength(0);
    });

    it("no suena si el aparato es de otra cuenta o no se sabe de quién es", async () => {
        h.disponibles = [disponible("ble:luis", "ble", "n-luis", "u-luis"), disponible("ble:x", "ble", "n-x")];
        llega("ble:luis", inv());
        llega("ble:x", inv());
        llega("ble:desconocido", inv());
        await esperar();
        expect(leerLlamadas().timbres).toHaveLength(0);
    });
});

describe("enlacesParaContestar", () => {
    const n = { id: "neurona:n1", nombre: "n", abierto: true, uid: "u", neurona: "N1" };
    const l = { id: "local:1", nombre: "l", abierto: true, uid: "u", neurona: "n1" };
    it("se contesta por el camino por el que sonó", () => {
        expect(enlacesParaContestar([l, n], n.id).map((e) => e.id)).toEqual([n.id]);
        expect(enlacesParaContestar([n, l], l.id).map((e) => e.id)).toEqual([l.id]);
        expect(enlacesParaContestar([{ ...l, neurona: undefined }, n], n.id).map((e) => e.id)).toEqual([n.id]);
    });
});
