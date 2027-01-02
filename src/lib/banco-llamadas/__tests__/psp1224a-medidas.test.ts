/** PSP1224A · medir el sonido y la imagen, la descarga por varias neuronas y la VPN. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { abrirSesionDescarga, ARCHIVO_GRANDE_PRUEBA, cerrarSesionDescarga, quitarDeDescarga, sesionDescargaPara } from "@/lib/malla/puerta/prueba-internet";
import { MINIMO_BYTES } from "@/lib/malla/internet-gratuito/descarga-trozos";
import type { EstadoVpnAparato } from "@/lib/network/vpn-aparato";
import { descargarQuitandoUna } from "../descarga-banco";
import { enTodos, leerLecturaMedios, medirMedios, recepcionEntre, sumarMedios, type LecturaMedios } from "../medios-llamada";
import { pruebaVpn, type IoVpn } from "../vpn-banco";

const L = (voz: number, video: number): LecturaMedios => ({ enLlamada: true, pares: 1, voz, video });

describe("medios de la llamada", () => {
    it("llega si el contador sube; sin llamada, sin lectura o reiniciado, sin medir", () => {
        expect(recepcionEntre(L(1, 1), L(9, 1))).toEqual({ audio: true, video: false });
        expect(recepcionEntre(null, L(9, 1))).toEqual({ audio: null, video: null });
        expect(recepcionEntre(L(5, 1), L(2, 4))).toEqual({ audio: null, video: true });
        expect(recepcionEntre(sumarMedios(null), L(2, 4))).toEqual({ audio: null, video: null });
        expect(enTodos([true, null])).toBeNull();
        expect(enTodos([true, false])).toBe(false);
    });
    it("lo que viene de otra neurona se comprueba", () => {
        expect(leerLecturaMedios({ ...L(1, 2) })).toEqual(L(1, 2));
        expect(leerLecturaMedios({ enLlamada: true, pares: 1, voz: "9", video: 0 })).toBeNull();
        expect(leerLecturaMedios(undefined)).toBeNull();
    });
    it("espera a que llegue la imagen y se para en cuanto está todo", async () => {
        let t = 0;
        const r = await medirMedios({ leer: async () => [L(t, t >= 10_000 ? t : 0), null], ahora: () => t, dormir: async (ms) => void (t += ms) }, 60_000);
        expect(r[0]).toEqual({ audio: true, video: true });
        expect(r[1]).toEqual({ audio: null, video: null });
        expect(t).toBe(20_000);
    });
});

describe("PSP0102D · por qué no sale la imagen", () => {
    it("viaja con la lectura, limpio, y queda el último", () => {
        const a = sumarMedios([{ voz: 1, video: 0, envio: "ble:sin-codec" }]);
        const b = leerLecturaMedios({ ...a, voz: 2, envio: "ble:pausa-suelo x=<1>" });
        expect(a.envio).toBe("ble:sin-codec");
        expect(recepcionEntre(a, b)).toEqual({ audio: true, video: false, envio: "ble:pausa-suelo-x-1-" });
        expect(leerLecturaMedios({ ...L(1, 2), envio: 7 })).toEqual(L(1, 2));
    });
});

describe("descarga por varias neuronas", () => {
    const datos = new Uint8Array(1000).map((_, i) => i % 251);
    const huella = async (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
    const archivo = { bytes: 1000, sha256: createHash("sha256").update(datos).digest("hex") };
    /** Dos neuronas que se turnan; al quitar una, solo sigue la otra. */
    async function correr(x: { puertas?: string[]; bytes?: Uint8Array; corta?: boolean; reparto?: string[] } = {}) {
        const s = abrirSesionDescarga(Date.now() + 1000);
        const cerradas: string[] = [];
        for (const p of x.puertas ?? ["aaaaaaaa-1", "bbbbbbbb-2"]) {
            const t = { puerta: p, cerrar: () => void (cerradas.push(p), s.abiertos.delete(t)) };
            s.abiertos.add(t);
        }
        const todo = x.bytes ?? datos;
        let i = 0;
        const cuerpo = new ReadableStream<Uint8Array>({
            pull(c) {
                if (i >= todo.length) return c.close();
                if (x.corta && i > 500) return c.error(new Error("red"));
                const vivos = [...s.abiertos];
                const toca = x.reparto?.[i / 100];
                const p = (vivos.find((t) => t.puerta === toca) ?? vivos[(i / 100) % vivos.length | 0]).puerta;
                s.usadas.set(p, (s.usadas.get(p) ?? 0) + 100);
                c.enqueue(todo.slice(i, (i += 100)));
            },
        });
        const r = await descargarQuitandoUna({ sesion: s, pedir: async () => new Response(cuerpo), quitar: (p) => quitarDeDescarga(s, p), huella, ahora: () => 0 }, archivo);
        cerrarSesionDescarga(s);
        return { r, s, cerradas };
    }
    it("se quita una a mitad y llega igual", async () => {
        const { r, s, cerradas } = await correr();
        expect(r).toMatchObject({ ok: true, motivo: "ok", bytes: 1000, huellaIgual: true });
        expect(r.quitada?.en).toBeGreaterThanOrEqual(400);
        expect(cerradas).toHaveLength(1);
        expect([...s.excluir]).toEqual(cerradas);
        expect(r.puertas).toHaveLength(2);
    });
    it("PSP0102H · quita la lenta, no la que lleva casi todo", async () => {
        const [rapida, lenta] = ["aaaaaaaa-1", "bbbbbbbb-2"];
        const { r, cerradas } = await correr({ reparto: [rapida, lenta, ...Array<string>(8).fill(rapida)] });
        expect(r).toMatchObject({ ok: true, quitada: { id: "bbbbbbbb" } });
        expect(cerradas).toEqual([lenta]);
    });
    it("con una sola neurona no cuenta como buena, aunque llegue", async () => {
        expect((await correr({ puertas: ["aaaaaaaa-1"] })).r).toMatchObject({ ok: false, motivo: "una-sola-puerta", huellaIgual: true, quitada: null });
    });
    it("distinto, corto, largo o cortado: fallo con su motivo", async () => {
        const otro = datos.slice();
        otro[7] ^= 1;
        expect((await correr({ bytes: otro })).r).toMatchObject({ ok: false, motivo: "huella-distinta", huellaIgual: false });
        expect((await correr({ bytes: datos.slice(0, 900) })).r.motivo).toBe("tamano-distinto");
        expect((await correr({ bytes: new Uint8Array(1200) })).r.motivo).toBe("tamano-distinto");
        expect((await correr({ corta: true })).r.motivo).toBe("descarga-cortada");
    });
    it("la sesión solo vale con su token, su sitio y mientras dura", () => {
        const s = abrirSesionDescarga(1000);
        expect(sesionDescargaPara(s.host, s.token, 500)).toBe(s);
        expect(sesionDescargaPara("example.com", s.token, 500)).toBeNull();
        expect(sesionDescargaPara(s.host, "otro", 500)).toBeNull();
        expect(sesionDescargaPara(s.host, s.token, 1001)).toBeNull();
        cerrarSesionDescarga(s);
        expect(sesionDescargaPara(s.host, s.token, 500)).toBeNull();
    });
    it("el archivo publicado sigue siendo el de la prueba y es de los que bajan a trozos", () => {
        const b = readFileSync(path.join(process.cwd(), "public", ARCHIVO_GRANDE_PRUEBA.ruta));
        expect(b.length).toBe(ARCHIVO_GRANDE_PRUEBA.bytes);
        expect(createHash("sha256").update(b).digest("hex")).toBe(ARCHIVO_GRANDE_PRUEBA.sha256);
        expect(b.length).toBeGreaterThan(MINIMO_BYTES);
    });
});

describe("VPN: se prueba y queda como estaba", () => {
    const e = (x: Partial<EstadoVpnAparato> = {}): EstadoVpnAparato => ({ plataforma: "linux", disponible: true, motivo: null, nombre: "a1", fase: "apagada", automatica: false, recibidos: 0, enviados: 0, error: null, vieja: false, ...x });
    function aparato(ini: EstadoVpnAparato | null, x: { noEnciende?: boolean; apagaA?: number; sinInternet?: boolean; revienta?: boolean } = {}) {
        let t = 0;
        let s = ini;
        let intentos = 0;
        const hechas: string[] = [];
        const marca: boolean[] = [];
        const io: IoVpn = {
            ver: async () => s,
            encender: async () => {
                hechas.push("encender");
                if (x.revienta) throw new Error("no");
                if (!x.noEnciende) s = { ...s!, fase: "encendida" };
            },
            apagar: async () => {
                hechas.push("apagar");
                if (++intentos >= (x.apagaA ?? 1)) s = { ...s!, fase: "apagada" };
            },
            internet: async () => !x.sinInternet,
            pendiente: (si) => void marca.push(si),
            ahora: () => t,
            dormir: async (ms) => {
                t += ms;
                if (s?.fase === "encendida") s = { ...s, recibidos: (s.recibidos ?? 0) + ms, enviados: (s.enviados ?? 0) + ms };
            },
        };
        return { io, hechas, marca, fase: () => s?.fase };
    }
    it("apagada: enciende, mide y apaga", async () => {
        const a = aparato(e());
        expect(await pruebaVpn(a.io, 20_000)).toMatchObject({ ok: true, antes: "apagada", despues: "apagada", restaurada: true, internet: true, recibidos: 20_000 });
        expect(a.hechas).toEqual(["encender", "apagar"]);
        expect(a.marca).toEqual([true, false]);
    });
    it("PSP0102B · si la primera petición cae en el cambio de red, insiste y dice cuánto tardó", async () => {
        const a = aparato(e());
        let n = 0;
        expect(await pruebaVpn({ ...a.io, internet: async () => ++n > 2 }, 20_000)).toMatchObject({ ok: true, internet: true, msInternet: 4_000 });
    });
    it("ya encendida: mide y no la toca", async () => {
        const a = aparato(e({ fase: "encendida" }));
        expect(await pruebaVpn(a.io, 20_000)).toMatchObject({ ok: true, despues: "encendida", restaurada: null });
        expect(a.hechas).toEqual([]);
    });
    it("lo que falle, la apaga igual", async () => {
        for (const x of [{ sinInternet: true }, { noEnciende: true }, { revienta: true }]) {
            const a = aparato(e(), x);
            const r = await pruebaVpn(a.io, 10_000);
            expect(r.ok).toBe(false);
            expect(r.restaurada).toBe(true);
            expect(a.hechas.at(-1)).toBe("apagar");
        }
    });
    it("insiste al apagar; si no puede, lo dice y deja la marca", async () => {
        expect((await pruebaVpn(aparato(e(), { apagaA: 3 }).io, 10_000)).ok).toBe(true);
        const a = aparato(e(), { apagaA: 99 });
        expect(await pruebaVpn(a.io, 10_000)).toMatchObject({ ok: false, motivo: "vpn-no-se-apaga", restaurada: false });
        expect(a.marca).toEqual([true]);
    });
    it("sin poner, sin permiso, vieja o sin app: no toca nada", async () => {
        for (const [x, motivo] of [
            [null, "sin-vpn-en-la-app"],
            [e({ fase: "sin-poner" }), "vpn-sin-poner"],
            [e({ disponible: false }), "vpn-no-disponible"],
            [e({ vieja: true }), "vpn-parte-vieja"],
            [e({ plataforma: "android", permiso: "no-concedido" }), "falta-permiso-vpn"],
        ] as const) {
            const a = aparato(x);
            expect(await pruebaVpn(a.io, 10_000)).toMatchObject({ ok: false, motivo, restaurada: null });
            expect(a.hechas).toEqual([]);
        }
    });
});
