/**
 * GRP1222A · orden de llamada de GRUPO del banco: forma de la orden, ejecución y la llamada en la app de la Mac.
 */
import { describe, expect, it } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, MAX_GRUPO_ORDEN, type MundoMalla, type OrdenMalla, type ResultadoGrupoMundo } from "../ordenes-malla";
import { ESPERA_GRUPO_MS, llamadaGrupoDeBanco, quienFalta, type EstadoGrupoBanco, type IoGrupoBanco } from "../llamada-grupo-banco";

const MAC = "62d50afc-6354-414c-9835-028f525b9d4a";
const PHONE = "2f497ab2-7abc-4e2e-9b94-ff3337e6984b";
const TAB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";
const BOX = "9a543488-7ba5-4a78-aba4-932b0c2aab5f";

function orden(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { v: 1, tipo: "prueba-llamada", id: "GR-01-x", origen: MAC, destino: PHONE, caduca_ms: 9e15, duracion_ms: 60_000, grupo: [TAB], ...extra };
}

describe("GRP1222A · la orden de grupo", () => {
    it("acepta una llamada con grupo y lo guarda en minúsculas", () => {
        const o = leerOrdenMalla(orden({ grupo: [TAB.toUpperCase()] }));
        expect(o && o.tipo === "prueba-llamada" ? o.grupo : null).toEqual([TAB]);
    });
    it("rechaza grupo vacío, repetido, con el destino, demasiado grande o en otra prueba", () => {
        expect(leerOrdenMalla(orden({ grupo: [] }))).toBeNull();
        expect(leerOrdenMalla(orden({ grupo: [TAB, TAB] }))).toBeNull();
        expect(leerOrdenMalla(orden({ grupo: [PHONE] }))).toBeNull();
        expect(leerOrdenMalla(orden({ grupo: ["no-es-neurona"] }))).toBeNull();
        const muchos = Array.from({ length: MAX_GRUPO_ORDEN }, (_, i) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`);
        expect(leerOrdenMalla(orden({ grupo: muchos }))).toBeNull();
        expect(leerOrdenMalla({ ...orden(), tipo: "prueba-mensaje" })).toBeNull();
    });
    it("no va por relevo ni con testigo: la malla completa usa enlaces directos", () => {
        expect(leerOrdenMalla(orden({ via: "rele", relevo: BOX.slice(0, 8) }))).toBeNull();
        expect(leerOrdenMalla(orden({ testigo: true }))).toBeNull();
    });
});

function mundo(g: Partial<ResultadoGrupoMundo> | null, extra: Partial<MundoMalla> = {}): MundoMalla & { pedidos: string[][] } {
    const pedidos: string[][] = [];
    return {
        pedidos,
        carrilDisponible: () => true,
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "x", ms: 1 }),
        enviarArchivo: async () => ({ ok: true, huellaOrigen: "", huellaDestino: "", kbps: 0, via: "x" }) as never,
        hacerLlamada: async () => ({ ok: true, medio: "enlace-datos", audio: true, video: true, reanudacionMs: 0 }),
        ...(g
            ? {
                  hacerLlamadaGrupo: async (d: string[]) => {
                      pedidos.push(d);
                      return { ok: true, medio: "enlace-datos" as const, audio: true, video: true, reanudacionMs: 0, presentes: d.length, faltan: [], ...g };
                  },
              }
            : {}),
        ...extra,
    };
}

describe("GRP1222A · ejecutar la orden de grupo", () => {
    const o = leerOrdenMalla(orden()) as OrdenMalla;
    it("verde con todas dentro; la línea dice grupo y presentes", async () => {
        const m = mundo({});
        const r = await ejecutarOrdenMalla(o, m);
        expect(r.ok).toBe(true);
        expect(m.pedidos).toEqual([[PHONE, TAB]]);
        const l = lineaFinMalla(o, r);
        expect(l).toContain("grupo=3");
        expect(l).toContain("presentes=2/2");
    });
    it("rojo si falta una, y dice cuál", async () => {
        const r = await ejecutarOrdenMalla(o, mundo({ presentes: 1, faltan: [TAB] }));
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("faltan-1");
        expect(lineaFinMalla(o, r)).toContain(`faltan=${TAB.slice(0, 8)}`);
    });
    it("sin soporte en el mundo: «grupo-sin-soporte», nunca la 1 a 1", async () => {
        let unoAUno = false;
        const r = await ejecutarOrdenMalla(o, mundo(null, { hacerLlamada: async () => ((unoAUno = true), { ok: true, medio: "enlace-datos", audio: true, video: true, reanudacionMs: 0 }) }));
        expect(r.motivo).toBe("grupo-sin-soporte");
        expect(unoAUno).toBe(false);
    });
    it("con carril pedido, lo comprueba con CADA neurona del grupo", async () => {
        const og = leerOrdenMalla(orden({ via: "lan-tcp" })) as OrdenMalla;
        const r = await ejecutarOrdenMalla(og, mundo({}, { carrilDisponible: (_v, d) => d !== TAB }));
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe(`carril-no-disponible:${TAB.slice(0, 8)}`);
    });
    it("todas deben ser de mi cuenta", async () => {
        const r = await ejecutarOrdenMalla(o, mundo({}, { esDeMiCuenta: async (n) => n !== TAB }));
        expect(r.motivo).toBe("otra-cuenta");
    });
});

function io(guion: (t: number) => EstadoGrupoBanco, opc: { invitadas?: string[]; noMarca?: string; contestar?: (n: string) => { ok: boolean; motivo?: string } } = {}) {
    let t = 0;
    const lineas: string[] = [];
    const contestar: string[] = [];
    let colgadas = 0;
    const x: IoGrupoBanco & { lineas: string[]; contestar: string[]; colgadas: () => number } = {
        lineas,
        contestar,
        colgadas: () => colgadas,
        empezar: async (p) => (opc.noMarca ? { ok: false, motivo: opc.noMarca, invitadas: [] } : { ok: true, invitadas: opc.invitadas ?? p }),
        pedirContestar: async (n) => {
            contestar.push(n);
            return opc.contestar ? opc.contestar(n) : { ok: true };
        },
        estado: async () => guion(t),
        colgar: async () => {
            colgadas += 1;
        },
        ahora: () => t,
        dormir: async (ms) => {
            t += ms;
        },
        anotar: (d) => lineas.push(d),
    };
    return x;
}

describe("GRP1222A · la llamada de grupo en la Mac", () => {
    it("entran las dos: ok, presentes=2, con vídeo, y cuelga al acabar", async () => {
        const x = io((t) => ({ activa: true, otros: t >= 4000 ? 2 : t >= 2000 ? 1 : 0, camara: true }));
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 60_000);
        expect(r).toMatchObject({ ok: true, presentes: 2, faltan: [], video: null }); // PSP1224A: sin contadores, sin medir
        expect(x.contestar.sort()).toEqual([PHONE, TAB].sort());
        expect(x.colgadas()).toBe(1);
    });
    it("sin enlace con una: no se la invita y sale en «faltan»", async () => {
        const x = io(() => ({ activa: true, otros: 1, camara: true }), { invitadas: [PHONE] });
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 30_000);
        expect(r.faltan).toEqual([TAB]);
        expect(x.contestar).toEqual([PHONE]);
        expect(x.lineas.join(" ")).toContain(`sin-enlace=${TAB.slice(0, 8)}`);
    });
    it("una no acepta la orden de contestar y no entra: es ella la que falta", async () => {
        const x = io(() => ({ activa: true, otros: 1 }), { contestar: (n) => (n === TAB ? { ok: false, motivo: "rechazada" } : { ok: true }) });
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 90_000);
        expect(r.presentes).toBe(1);
        expect(r.faltan).toEqual([TAB]);
    });
    it("nadie entra en la espera: «nadie-contesto» y cuelga", async () => {
        const x = io(() => ({ activa: true, otros: 0 }));
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 120_000);
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("nadie-contesto");
        expect(x.colgadas()).toBe(1);
    });
    it("no marca: «sin-marcar:<porqué>»", async () => {
        const r = await llamadaGrupoDeBanco(io(() => ({ activa: false, otros: 0 }), { noMarca: "sin-enlace-local vivos=0" }), [PHONE, TAB], 60_000);
        expect(r.motivo).toBe("sin-marcar:sin-enlace-local-vivos-0");
    });
    it("se corta en mitad: «se-corto» con lo que se vio", async () => {
        const x = io((t) => ({ activa: t < 20_000, otros: 2 }));
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 60_000);
        expect(r).toMatchObject({ ok: false, motivo: "se-corto", presentes: 2 });
    });
    it("la espera a que entren no pasa de ESPERA_GRUPO_MS", async () => {
        const x = io(() => ({ activa: true, otros: 1 }));
        const r = await llamadaGrupoDeBanco(x, [PHONE, TAB], 10_000);
        expect(x.ahora()).toBeGreaterThanOrEqual(ESPERA_GRUPO_MS);
        expect(r.faltan.length).toBe(1);
    });
    it("quienFalta reparte la duda entre las que no aceptaron la orden primero", () => {
        expect(quienFalta({ pedidas: [PHONE, TAB, BOX], invitadas: new Set([PHONE, TAB]), sinOrden: new Set([TAB]), maxOtros: 1 })).toEqual([BOX, TAB]);
        expect(quienFalta({ pedidas: [PHONE, TAB], invitadas: new Set([PHONE, TAB]), sinOrden: new Set(), maxOtros: 2 })).toEqual([]);
    });
});

describe("GRP1223A · grupo por el transporte de neurona", () => {
    it("un enlace neurona:<id> por neurona pedida, con mi uid; Bluetooth solo con ble-*", async () => {
        const { enlacesNeuronaGrupoBanco } = await import("../app");
        const e = enlacesNeuronaGrupoBanco(["2F497AB2-7abc-4e2e-9b94-ff3337e6984b", "2f497ab2-7abc-4e2e-9b94-ff3337e6984b", "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"], "u1", "");
        expect(e.map((x) => x.id)).toEqual(["neurona:2f497ab2-7abc-4e2e-9b94-ff3337e6984b", "neurona:e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"]);
        expect(e.every((x) => x.uid === "u1" && x.abierto && !x.esBluetooth)).toBe(true);
        expect(enlacesNeuronaGrupoBanco(["e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"], "u1", "ble-l2cap")[0].esBluetooth).toBe(true);
    });
});
