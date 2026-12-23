/** POT1223B · La cuenta honesta de tareas: del JSON de `cuenta_tareas.py` a filas legibles. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TarjetaCuentaTareas } from "@/components/mando/cuenta-tareas";
import { EXPLICACION_PUBLICADA, leerCuentaTareas, type CuentaMedida } from "../cuenta-tareas";

const AHORA = Date.parse("2026-12-23T18:00:00Z");
const CLASES = {
    publicada: 724, solo_en_la_mac: 3, integrada_sin_sha: 40, informe: 725,
    sustituida: 12, no_aplicada: 1, abierta: 90, sin_clasificar: 0,
};
/** La fecha va como la escribe Python con `%z`: desfase sin dos puntos. */
const JSON_BUENO = {
    total: 1595, clases: CLASES, fuera_de_colas: 800, estados_desconocidos: {},
    colas_ilegibles: [] as string[], ramas_sin_leer: [] as string[], generado: "2026-12-23T11:55:00-0600",
};

function medida(cambios: Record<string, unknown> = {}): CuentaMedida {
    const cuenta = leerCuentaTareas({ ...JSON_BUENO, ...cambios }, AHORA);
    if (!cuenta.medida) throw new Error(`debía estar medida: ${cuenta.motivo}`);
    return cuenta;
}
const texto = (cuenta: CuentaMedida, clase: string) => cuenta.filas.find((f) => f.clase === clase)?.texto;

describe("leerCuentaTareas", () => {
    it("convierte cada clase en una frase clara", () => {
        const cuenta = medida();
        expect(cuenta.total).toBe(1595);
        expect(cuenta.filas).toHaveLength(8);
        expect(texto(cuenta, "publicada")).toBe("724 con código publicado");
        expect(texto(cuenta, "solo_en_la_mac")).toBe("3 solo en la Mac");
        expect(texto(cuenta, "informe")).toBe("725 informes");
        expect(texto(cuenta, "no_aplicada")).toBe("1 no aplicada");
        expect(cuenta.avisos).toEqual([]);
    });

    it("dice la edad del dato y marca el que pasa de un día", () => {
        expect(medida()).toMatchObject({ edad: "hace 5 min", viejo: false });
        expect(medida({ generado: "2026-12-20T18:00:00+0000" })).toMatchObject({ edad: "hace 3 d", viejo: true });
    });

    it("«publicada» no promete que funcione en cada aparato", () => {
        expect(EXPLICACION_PUBLICADA).toContain("GitHub");
        expect(EXPLICACION_PUBLICADA).toContain("no prueba que funcione en cada aparato");
    });

    it("sin poder leer la rama publicada no afirma «0 publicadas»", () => {
        const clases = { ...CLASES, publicada: 0, solo_en_la_mac: 0, integrada_sin_sha: 767 };
        const cuenta = medida({ clases, ramas_sin_leer: ["origin/main"] });
        expect(texto(cuenta, "publicada")).toBe("Con código publicado: sin medir");
        expect(texto(cuenta, "solo_en_la_mac")).toBe("Solo en la Mac: sin medir");
        expect(texto(cuenta, "integrada_sin_sha")).toBe("767 integradas sin commit comprobable");
        expect(cuenta.avisos).toHaveLength(1);
    });

    it("sin la rama local solo queda sin medir lo que falta publicar", () => {
        const clases = { ...CLASES, solo_en_la_mac: 0, integrada_sin_sha: 43 };
        const cuenta = medida({ clases, ramas_sin_leer: ["main"] });
        expect(texto(cuenta, "publicada")).toBe("724 con código publicado");
        expect(texto(cuenta, "solo_en_la_mac")).toBe("Solo en la Mac: sin medir");
    });

    it("avisa de las colas ilegibles sin enseñar sus nombres", () => {
        const { avisos } = medida({ colas_ilegibles: ["cola-privada.json"] });
        expect(avisos).toHaveLength(1);
        expect(avisos[0]).toContain("1 cola");
        expect(avisos[0]).not.toContain("cola-privada");
    });

    it.each([
        ["falta", null],
        ["no es un objeto", "724"],
        ["es una lista", []],
        ["sin clases", { ...JSON_BUENO, clases: undefined }],
        ["falta una clase", { ...JSON_BUENO, clases: { ...CLASES, informe: undefined } }],
        ["una cifra negativa", { ...JSON_BUENO, clases: { ...CLASES, abierta: -1 } }],
        ["una cifra como texto", { ...JSON_BUENO, clases: { ...CLASES, abierta: "90" } }],
        ["la suma no es el total", { ...JSON_BUENO, total: 9999 }],
        ["sin fecha", { ...JSON_BUENO, generado: undefined }],
        ["fecha ilegible", { ...JSON_BUENO, generado: "ayer" }],
        ["fecha del futuro", { ...JSON_BUENO, generado: "2026-12-24T18:00:00+0000" }],
        ["sin decir qué ramas leyó", { ...JSON_BUENO, ramas_sin_leer: undefined }],
    ])("sin medir cuando %s", (_caso, dato) => {
        const cuenta = leerCuentaTareas(dato, AHORA);
        expect(cuenta).toMatchObject({ medida: false, texto: "sin medir" });
        expect(cuenta).not.toHaveProperty("total");
    });
});

describe("TarjetaCuentaTareas", () => {
    const pintar = (dato: unknown) => renderToStaticMarkup(createElement(TarjetaCuentaTareas, { dato, ahoraMs: AHORA }));

    it("pinta las filas, la edad y la explicación de «publicada»", () => {
        const html = pintar(JSON_BUENO);
        for (const trozo of ["724 con código publicado", "725 informes", "hace 5 min", EXPLICACION_PUBLICADA]) {
            expect(html).toContain(trozo);
        }
    });

    it("sin dato dice «sin medir» y no enseña cifras", () => {
        const html = pintar(null);
        expect(html).toContain("sin medir");
        expect(html).not.toContain("con código publicado");
    });
});
