/** PSP0102J · la llamada de grupo de prueba no deja a nadie dentro, y nunca cuelga la de una persona. */
import { describe, expect, it } from "vitest";
import { ejecutarDentro, esLlamadaDePrueba, leerOrdenDentro, type OrdenDentro, type VentanaInicio } from "../ordenes-dentro";
import { llamadaGrupoDeBanco, type EstadoGrupoBanco } from "../llamada-grupo-banco";

const PHONE = "2f497ab2-7abc-4e2e-9b94-ff3337e6984b";
const TAB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";
const base = { v: 1, tipo: "prueba-colgar", id: "x", origen: "direccion", destino: TAB, caduca_ms: 9e15 };

describe("PSP0102J · qué llamada es de prueba", () => {
    it("si la neurona lo dice, manda eso", () => {
        expect(esLlamadaDePrueba({ prueba: true, inicio: null }, null)).toBe(true);
        expect(esLlamadaDePrueba({ prueba: false, inicio: 1000 }, { de: 0, a: 2000 })).toBe(false);
    });
    it("una web anterior: solo si empezó en la ventana de la prueba", () => {
        expect(esLlamadaDePrueba({ inicio: 1000 }, { de: 0, a: 2000 })).toBe(true);
        expect(esLlamadaDePrueba({ inicio: 3000 }, { de: 0, a: 2000 })).toBe(false);
        expect(esLlamadaDePrueba({ inicio: null }, { de: 0, a: 2000 })).toBe(false);
        expect(esLlamadaDePrueba({ inicio: 1000 }, null)).toBe(false);
        expect(esLlamadaDePrueba(null, { de: 0, a: 2000 })).toBe(false);
    });
});

describe("PSP0102J · la orden colgar", () => {
    it("forma estricta", () => {
        expect(leerOrdenDentro({ ...base, inicio_ms: 5 })).toMatchObject({ tipo: "prueba-colgar", inicio_ms: 5 });
        expect(leerOrdenDentro({ ...base, desde: TAB })).toBeNull();
        expect(leerOrdenDentro({ ...base, inicio_ms: "5" })).toBeNull();
        expect(leerOrdenDentro({ ...base, tipo: "prueba-descarga", inicio_ms: 5 })).toBeNull();
    });
    it("pasa la ventana y devuelve el motivo", async () => {
        const vistas: Array<VentanaInicio | null> = [];
        const m = { soltarPrueba: async (_: string, v: VentanaInicio | null) => (vistas.push(v), { ok: false, motivo: "no-es-de-prueba" }) };
        expect(await ejecutarDentro(leerOrdenDentro({ ...base, inicio_ms: 500_000 }) as OrdenDentro, m)).toMatchObject({ ok: false, motivo: "no-es-de-prueba" });
        await ejecutarDentro(leerOrdenDentro(base) as OrdenDentro, m);
        expect(vistas).toEqual([{ de: 380_000, a: 620_000 }, null]);
    });
});

describe("PSP0102J · la prueba de grupo suelta a las demás", () => {
    async function correr(guion: (t: number) => EstadoGrupoBanco) {
        let t = 7;
        const pasos: string[] = [];
        const r = await llamadaGrupoDeBanco(
            {
                empezar: async (p) => (pasos.push("marca"), { ok: true, invitadas: p }),
                pedirContestar: async () => ({ ok: true }),
                soltar: async (n, desde) => void pasos.push(`suelta ${n.slice(0, 4)} ${desde}`),
                estado: async () => guion(t),
                colgar: async () => void pasos.push("cuelga"),
                ahora: () => t,
                dormir: async (ms) => void (t += ms),
            },
            [PHONE, TAB],
            30_000,
        );
        return { r, pasos };
    }
    const entero = ["suelta 2f49 null", "suelta e0b9 null", "marca", "cuelga", "suelta 2f49 7", "suelta e0b9 7"];
    it("antes de marcar y después de colgar", async () => {
        const { r, pasos } = await correr(() => ({ activa: true, otros: 2 }));
        expect(r.ok).toBe(true);
        expect(pasos).toEqual(entero);
    });
    it("también si la llamada se corta o nadie entra", async () => {
        expect((await correr((t) => ({ activa: t < 10_000, otros: 2 }))).pasos.slice(-2)).toEqual(entero.slice(-2));
        expect((await correr(() => ({ activa: false, otros: 0 }))).pasos.slice(-2)).toEqual(entero.slice(-2));
    });
});
