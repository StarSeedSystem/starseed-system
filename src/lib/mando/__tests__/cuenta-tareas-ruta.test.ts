/** POT1223C · Lo que decide `GET /api/mando/cuenta-tareas`: qué sale por la red y cuándo se vuelve a contar. */
import { describe, expect, it } from "vitest";

import { leerCuentaTareas } from "../cuenta-tareas";
import { crearRecontador, ESPERA_TRAS_INTENTO_MS, motivoDeFallo, RECUENTO_VIEJO_MS, recuentoPublico } from "../cuenta-tareas-ruta";

const RUTA = "/Users/persona/secreto";
const CLASES = {
    publicada: 5, solo_en_la_mac: 1, integrada_sin_sha: 0, informe: 2,
    sustituida: 0, no_aplicada: 0, abierta: 1, sin_clasificar: 0,
};
const JSON_BUENO = {
    total: 9, clases: CLASES, fuera_de_colas: 2, estados_desconocidos: {},
    colas_ilegibles: [] as string[], ramas_sin_leer: [] as string[], generado: "2026-12-23T11:55:00-0600",
};
const AHORA = Date.parse("2026-12-23T18:00:00Z");

/** Un trabajo que acaba cuando lo dice la prueba. */
function trabajoManual() {
    const fines: Array<{ bien: () => void; mal: (e: unknown) => void }> = [];
    const lanzar = () => new Promise<void>((bien, mal) => { fines.push({ bien, mal }); });
    return { fines, lanzar };
}
const asentar = () => new Promise<void>((r) => { setTimeout(r, 0); });

describe("recuentoPublico", () => {
    it("deja pasar un recuento bueno y la tarjeta lo entiende", () => {
        const cuenta = leerCuentaTareas(recuentoPublico(JSON_BUENO), AHORA);
        expect(cuenta).toMatchObject({ medida: true, total: 9, edad: "hace 5 min" });
    });

    it("nunca saca rutas ni nombres de archivo, estén donde estén", () => {
        const publico = recuentoPublico({
            ...JSON_BUENO,
            raiz: RUTA,
            clases: { ...CLASES, [RUTA]: 1, publicada: RUTA },
            estados_desconocidos: { [RUTA]: 3 },
            colas_ilegibles: [`${RUTA}/cola-a.json`, "cola-b.json"],
            ramas_sin_leer: [RUTA, "main"],
            generado: RUTA,
            total: RUTA,
        });
        const texto = JSON.stringify(publico);
        expect(texto).not.toContain("secreto");
        expect(texto).not.toContain(".json");
        expect(publico).toMatchObject({ ramas_sin_leer: ["main"] });
        expect(publico?.colas_ilegibles).toHaveLength(2);
    });

    it("no inventa lo que falta: la tarjeta dirá «sin medir»", () => {
        const publico = recuentoPublico({ ...JSON_BUENO, ramas_sin_leer: undefined });
        expect(leerCuentaTareas(publico, AHORA)).toMatchObject({ medida: false });
    });

    it("lo que no es un recuento es null", () => {
        for (const dato of [null, undefined, "9", [], 7]) expect(recuentoPublico(dato)).toBeNull();
    });
});

describe("crearRecontador", () => {
    it("con un dato reciente no lanza nada", () => {
        const { fines, lanzar } = trabajoManual();
        expect(crearRecontador(lanzar).pedir(RECUENTO_VIEJO_MS, AHORA)).toBe(false);
        expect(fines).toHaveLength(0);
    });

    it.each([["viejo", RECUENTO_VIEJO_MS + 1], ["que falta", null], ["del futuro", -3_600_000]])(
        "con un dato %s lanza uno solo, aunque pregunten varios", (_caso, edad) => {
            const { fines, lanzar } = trabajoManual();
            const recontador = crearRecontador(lanzar);
            expect(recontador.pedir(edad, AHORA)).toBe(true);
            expect(recontador.pedir(edad, AHORA + ESPERA_TRAS_INTENTO_MS * 2)).toBe(true);
            expect(fines).toHaveLength(1);
        });

    it("si falla, lo dice, espera antes de repetir y se recupera", async () => {
        const { fines, lanzar } = trabajoManual();
        const recontador = crearRecontador(lanzar);
        recontador.pedir(null, AHORA);
        fines[0].mal({ code: 1 });
        await asentar();
        expect(recontador.aviso()).toBe(motivoDeFallo({ code: 1 }));
        expect(recontador.pedir(null, AHORA + ESPERA_TRAS_INTENTO_MS - 1)).toBe(false);
        expect(recontador.pedir(null, AHORA + ESPERA_TRAS_INTENTO_MS)).toBe(true);
        fines[1].bien();
        await asentar();
        expect(recontador.aviso()).toBeNull();
    });

    it("un lanzamiento que revienta al arrancar no deja el turno cogido", async () => {
        let veces = 0;
        const recontador = crearRecontador(() => { veces += 1; throw new Error(RUTA); });
        recontador.pedir(null, AHORA);
        await asentar();
        expect(recontador.aviso()).not.toContain("secreto");
        recontador.pedir(null, AHORA + ESPERA_TRAS_INTENTO_MS);
        expect(veces).toBe(2);
    });
});

describe("motivoDeFallo", () => {
    it("distingue el fallo del medio del fallo del recuento, sin copiar el error", () => {
        const tarde = motivoDeFallo({ killed: true, code: null, message: RUTA });
        const recuento = motivoDeFallo({ code: 1, stderr: RUTA });
        const arranque = motivoDeFallo({ code: "ENOENT", path: RUTA });
        expect(new Set([tarde, recuento, arranque]).size).toBe(3);
        // 126 y 127: el envoltorio de Python no encontró su intérprete; el guion ni empezó.
        expect(motivoDeFallo({ code: 126 })).toBe(arranque);
        expect(motivoDeFallo({ code: 127 })).toBe(arranque);
        expect(`${tarde}${recuento}${arranque}`).not.toContain("secreto");
    });
});
