/**
 * LAB1220F · el canal de órdenes universales se arranca con el mundo REAL del banco (`mundoMallaReal`, LAB1220A) y un
 * fallo al arrancar no rompe nada: se dice (devuelve false), no se lanza. Sin `vi.mock`: las costuras se inyectan.
 */
import { describe, it, expect } from "vitest";
import { arrancarOrdenUniversalReal } from "../orden-universal-real";
import type { MundoMalla } from "../ordenes-malla";
// @ts-ignore · importación en bruto de Vite (como pestana-en-secciones.test.tsx)
import fuenteBanda from "@/components/control-remoto/banda-control.tsx?raw";

const MUNDO = { marca: "mundo-real" } as unknown as MundoMalla;

describe("arrancarOrdenUniversalReal", () => {
    it("arranca el oyente con el mundo real del banco", async () => {
        const recibidos: unknown[] = [];
        const ok = await arrancarOrdenUniversalReal({
            mundo: async () => MUNDO,
            iniciar: async (m) => {
                recibidos.push(m);
                return {} as never;
            },
        });
        expect(ok).toBe(true);
        expect(recibidos).toEqual([MUNDO]);
    });

    it("si el mundo o el arranque fallan, devuelve false y no lanza", async () => {
        await expect(arrancarOrdenUniversalReal({ mundo: async () => Promise.reject(new Error("sin app")), iniciar: async () => ({}) as never })).resolves.toBe(false);
        await expect(arrancarOrdenUniversalReal({ mundo: async () => MUNDO, iniciar: async () => Promise.reject(new Error("sin transporte")) })).resolves.toBe(false);
        // Sin ventana ni crypto (servidor), iniciar devuelve null: tampoco es un arranque.
        await expect(arrancarOrdenUniversalReal({ mundo: async () => MUNDO, iniciar: async () => null })).resolves.toBe(false);
    });
});

describe("banda-control arranca el canal de órdenes universales", () => {
    it("junto a iniciarCanalControl, con carga perezosa (import() dentro del efecto) y sin romper si falla", () => {
        const f = fuenteBanda as string;
        // Nada estático: el layout no carga el banco ni el canal.
        expect(f).not.toMatch(/^import[^\n]*orden-universal-real/m);
        const i = f.indexOf("iniciarCanalControl()");
        const j = f.indexOf('import("@/lib/banco-llamadas/orden-universal-real")');
        expect(i).toBeGreaterThan(-1);
        expect(j).toBeGreaterThan(-1);
        // En el mismo efecto (cerca del arranque del canal de control) y con su .catch.
        expect(Math.abs(j - i)).toBeLessThan(600);
        expect(f.slice(j, j + 200)).toMatch(/arrancarOrdenUniversalReal\(\)[\s\S]*\.catch\(/);
    });
});
