import { describe, it, expect } from "vitest";
import { esperarPrimerCuadro, ejecutarPruebaControlCon, PRIMER_CUADRO_MAX_MS, type CaminoControlPrueba } from "../ejecutores";

/** Camino falso con reloj propio: `esperar` solo suma; el primer cuadro llega a los `llegaEnMs`. */
function camino(llegaEnMs: number, anotadas: string[] = []) {
    let reloj = 0;
    const c: CaminoControlPrueba = {
        permisoEncendido: true,
        llamadaEnCurso: false,
        id: () => "id1128",
        abrir: async () => ({ ok: true, cuadros: 0, latenciaMs: 0 }),
        esperar: async (ms) => { reloj += ms; },
        medir: () => ({ cuadros: reloj >= llegaEnMs ? 5 : 0, latenciaMs: 10 }),
        cerrar: async () => undefined,
        anotar: (l) => { anotadas.push(l); },
        enSegundoPlano: () => undefined,
    };
    return { c, reloj: () => reloj };
}

describe("CTL1128L · primer cuadro tardío", () => {
    it("un primer cuadro a los 18 s llega dentro del plazo", async () => {
        const { c } = camino(18_000);
        const r = await esperarPrimerCuadro(c, 0);
        expect(r.llego).toBe(true);
        expect(r.esperadoMs).toBe(18_000);
    });

    it("si ya hay cuadros no espera", async () => {
        const { c, reloj } = camino(0);
        expect(await esperarPrimerCuadro(c, 3)).toEqual({ llego: true, esperadoMs: 0 });
        expect(reloj()).toBe(0);
    });

    it("si nunca llega, para en el plazo de 30 s", async () => {
        const { c } = camino(999_999);
        const r = await esperarPrimerCuadro(c, 0);
        expect(r.llego).toBe(false);
        expect(r.esperadoMs).toBe(PRIMER_CUADRO_MAX_MS);
    });

    it("la prueba-control contesta al instante y mide después del primer cuadro tardío", async () => {
        const notas: string[] = [];
        const { c } = camino(18_000, notas);
        let tarea: (() => Promise<void>) | null = null;
        c.enSegundoPlano = (t) => { tarea = t; };
        const resp = await ejecutarPruebaControlCon({ destino: "9a543488-7ba5-4a78-aba4-932b0c2aab5f", fuente: "auto", duracionMs: 30_000 }, c);
        expect(resp.estado).toBe("aceptada");
        expect(tarea).not.toBeNull();
        await (tarea as unknown as () => Promise<void>)();
        expect(notas.some((n) => n.includes("primer-cuadro llego=si espera_ms=18000"))).toBe(true);
        expect(notas.some((n) => n.startsWith("prueba-fin") && n.includes("resultado=ok"))).toBe(true);
    });
});
