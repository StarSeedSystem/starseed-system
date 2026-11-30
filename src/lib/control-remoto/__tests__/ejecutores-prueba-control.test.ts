/**
 * PRU1129A · la prueba de control cuenta los cuadros RECIBIDOS durante toda su duración, no la
 * ventana instantánea del último instante (que a 1 cuadro/s suele estar vacía y decía «sin-cuadros»).
 *
 * Camino falso: entrega cuadros repartidos mientras se espera y deja la ventana instantánea a cero al
 * final. Sin `node:*`, sin `vi.mock` y sin importar un `route.ts`; `{ describe, it, expect }` de vitest.
 */

import { describe, it, expect } from "vitest";
import { ejecutarPruebaControlCon, esperarPrimerCuadro, type CaminoControlPrueba } from "../ejecutores";

const DESTINO = "9a543488-7ba5-4a78-aba4-932b0c2aab5f";

interface OpcionesCamino {
    baseline?: number;
    anotadas?: string[];
}

/** Camino falso: `acumulado` solo crece; `ventana` es la foto del instante y caduca a cero al final. */
function caminoReparte(total: number, o: OpcionesCamino = {}) {
    const anotadas = o.anotadas ?? [];
    const baseline = o.baseline ?? 0;
    let acumulado = baseline;
    let ventana = 0;
    let porRepartir = total;
    let tarea: (() => Promise<void>) | null = null;
    const camino: CaminoControlPrueba = {
        permisoEncendido: true,
        llamadaEnCurso: false,
        id: () => "id1129",
        abrir: async () => ({ ok: true, cuadros: baseline, latenciaMs: 0 }),
        esperar: async (ms) => {
            if (porRepartir > 0) {
                const nuevos = ms >= 1000 ? porRepartir : Math.min(porRepartir, Math.max(1, Math.round(ms / 1000)));
                acumulado += nuevos;
                ventana += nuevos;
                porRepartir -= nuevos;
            }
            if (porRepartir === 0) ventana = 0;
        },
        // `medir(desde)` = final − principio; sin `desde` solo se ve la ventana de ese instante.
        medir: (desde?: number) =>
            typeof desde === "number" && Number.isFinite(desde)
                ? { cuadros: Math.max(0, acumulado - desde), latenciaMs: 4 }
                : { cuadros: ventana, latenciaMs: 4 },
        cerrar: async () => undefined,
        anotar: (l) => anotadas.push(l),
        enSegundoPlano: (t) => {
            tarea = t;
        },
    };
    return { camino, tarea: () => tarea, anotadas };
}

function orden(duracionMs = 10_000) {
    return { destino: DESTINO, duracionMs, fuente: "auto" };
}

describe("PRU1129A · la prueba cuenta los cuadros recibidos, no la ventana del último instante", () => {
    it("11 cuadros repartidos y la ventana instantánea a cero al final: ok con cuadros=11", async () => {
        const { camino, tarea, anotadas } = caminoReparte(11);
        const resp = await ejecutarPruebaControlCon(orden(), camino);
        expect(resp.estado).toBe("aceptada");
        await (tarea() as () => Promise<void>)();
        const fin = anotadas.find((l) => l.startsWith("prueba-fin"));
        expect(fin).toBeDefined();
        expect(fin).toContain("resultado=ok");
        expect(fin).toContain("motivo=ok");
        expect(fin).toContain("cuadros=11");
        expect(fin).toContain("fps=");
    });

    it("sin un solo cuadro sigue siendo fallo:sin-cuadros", async () => {
        const { camino, tarea, anotadas } = caminoReparte(0);
        await ejecutarPruebaControlCon(orden(), camino);
        await (tarea() as () => Promise<void>)();
        const fin = anotadas.find((l) => l.startsWith("prueba-fin"));
        expect(fin).toContain("resultado=fallo");
        expect(fin).toContain("motivo=fallo:sin-cuadros");
        expect(fin).toContain("cuadros=0");
    });

    it("descuenta lo que ya había al abrir: cuenta lo recibido DURANTE la prueba", async () => {
        const { camino, tarea, anotadas } = caminoReparte(11, { baseline: 100 });
        await ejecutarPruebaControlCon(orden(), camino);
        await (tarea() as () => Promise<void>)();
        const fin = anotadas.find((l) => l.startsWith("prueba-fin"));
        expect(fin).toContain("resultado=ok");
        expect(fin).toContain("cuadros=11");
    });
});

describe("PRU1129A · el primer cuadro mira el acumulado", () => {
    it("llega el primer cuadro aunque la ventana instantánea esté siempre a cero", async () => {
        let acumulado = 0;
        const camino: CaminoControlPrueba = {
            permisoEncendido: true,
            llamadaEnCurso: false,
            id: () => "id1129",
            abrir: async () => ({ ok: true, cuadros: 0, latenciaMs: 0 }),
            esperar: async () => {
                if (acumulado < 5) acumulado += 1;
            },
            medir: (desde?: number) =>
                typeof desde === "number" && Number.isFinite(desde)
                    ? { cuadros: Math.max(0, acumulado - desde), latenciaMs: 1 }
                    : { cuadros: 0, latenciaMs: 1 },
            cerrar: async () => undefined,
            anotar: () => undefined,
            enSegundoPlano: () => undefined,
        };
        expect(await esperarPrimerCuadro(camino, 0)).toEqual({ llego: true, esperadoMs: 500 });
    });
});
