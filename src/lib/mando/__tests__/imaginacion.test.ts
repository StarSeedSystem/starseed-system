/**
 * Medidor de Imaginación (Ola 1102 · IMG1102Db): la línea compacta que enseña lo que el filtro de
 * entrada de Astraura descartó hoy y por qué. Sale del resumen REAL que deja el director en
 * `propuestas.json → filtro_astraura`; nunca se rehace la cuenta en el navegador. Funciones puras.
 */
import { describe, expect, it } from "vitest";

import { etiquetaFiltradasAstraura, type FiltroAstraura } from "@/lib/mando/imaginacion-tipos";

const base: FiltroAstraura = {
    fecha: "2026-11-04",
    tope_dia: 3,
    ventana_dias: 7,
    vistas: 15,
    entran: 0,
    filtradas: { "familia repetida": 5, "tipo de archivo": 10, tope: 0, credenciales: 2 },
    autorizacion_inventada: 1,
};

describe("etiquetaFiltradasAstraura (IMG1102Db)", () => {
    it("pinta la línea compacta con el total y el desglose por motivo", () => {
        expect(etiquetaFiltradasAstraura(base, "2026-11-04")).toBe(
            "Filtradas de Astraura hoy: 15 (familia 5 · tipo 10 · tope 0) · 2 por credenciales · 1 con autorización inventada",
        );
    });

    it("el total son las descartadas (vistas − entran), no una suma que se infla", () => {
        const f: FiltroAstraura = { ...base, vistas: 690, entran: 8, autorizacion_inventada: 0, filtradas: { "familia repetida": 303, "tipo de archivo": 320, tope: 59 } };
        expect(etiquetaFiltradasAstraura(f, "2026-11-04")).toBe("Filtradas de Astraura hoy: 682 (familia 303 · tipo 320 · tope 59)");
    });

    it("un día distinto se dice con su fecha, y sin credenciales ni inventadas no añade coletilla", () => {
        const ayer: FiltroAstraura = { ...base, fecha: "2026-11-03", autorizacion_inventada: 0, filtradas: { "familia repetida": 1, "tipo de archivo": 2, tope: 3 } };
        expect(etiquetaFiltradasAstraura(ayer, "2026-11-04")).toBe("Filtradas de Astraura el 2026-11-03: 15 (familia 1 · tipo 2 · tope 3)");
    });

    it("sin resumen → null (el panel no inventa una línea)", () => {
        expect(etiquetaFiltradasAstraura(null, "2026-11-04")).toBeNull();
        expect(etiquetaFiltradasAstraura(undefined, "2026-11-04")).toBeNull();
    });

    it("cifras ausentes o inválidas cuentan 0 y el total nunca es negativo", () => {
        const raro = { fecha: "", vistas: 3, entran: 9 } as unknown as FiltroAstraura;
        expect(etiquetaFiltradasAstraura(raro, "2026-11-04")).toBe("Filtradas de Astraura el último ciclo: 0 (familia 0 · tipo 0 · tope 0)");
        const sinFiltradas = { ...base, filtradas: undefined } as unknown as FiltroAstraura;
        expect(etiquetaFiltradasAstraura(sinFiltradas, "2026-11-04")).toContain("15 (familia 0 · tipo 0 · tope 0)");
    });
});
