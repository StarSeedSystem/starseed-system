import { describe, expect, it } from "vitest";

import { AYUDA_SERVIDOR, aplicarSugerencia, direccionRevision, revisarTexto } from "../languagetool";

const TEXTO = "Ola a todos";
const RESPUESTA = {
    language: { code: "es" },
    matches: [
        {
            offset: 0,
            length: 3,
            message: "¿Quería decir «Hola»?",
            shortMessage: "Ortografía",
            replacements: [{ value: "Hola" }, { value: "Ole" }],
            rule: { id: "OLA_HOLA", issueType: "misspelling" },
        },
    ],
};

/** Doble de `fetch`: guarda lo enviado y responde sin tocar la red. */
function servidorFalso(cuerpo: unknown, estado = 200) {
    const envios: { url: string; init?: RequestInit }[] = [];
    const pedir = async (url: string, init?: RequestInit) => {
        envios.push({ url, init });
        return new Response(JSON.stringify(cuerpo), { status: estado });
    };
    return { envios, pedir };
}

describe("privacidad", () => {
    it.each([
        ["", "sin-servidor"],
        [undefined, "sin-servidor"],
        ["ftp://mi-casa", "direccion-no-valida"],
        ["https://api.languagetool.org/v2", "servidor-publico"],
        ["api.languagetoolplus.com.", "servidor-publico"],
    ])("con la dirección %s no envía nada", async (servidor, motivo) => {
        const { envios, pedir } = servidorFalso(RESPUESTA);
        const resultado = await revisarTexto(TEXTO, { servidor, pedir });
        expect(resultado).toMatchObject({ ok: false, motivo });
        expect(envios).toHaveLength(0);
    });

    it("explica cuánto ocupa el servidor propio", () => {
        expect(AYUDA_SERVIDOR).toContain("250 MB");
    });
});

describe("direccionRevision", () => {
    it.each(["localhost:8081", "http://localhost:8081/", "http://localhost:8081/v2", "http://localhost:8081/v2/check"])(
        "completa %s",
        (servidor) => {
            expect(direccionRevision(servidor)).toEqual({ ok: true, url: "http://localhost:8081/v2/check" });
        },
    );
});

describe("revisarTexto", () => {
    it("envía el texto al servidor propio y devuelve los errores", async () => {
        const { envios, pedir } = servidorFalso(RESPUESTA);
        const resultado = await revisarTexto(TEXTO, { servidor: "https://lt.mi-casa.net", pedir });

        expect(envios[0].url).toBe("https://lt.mi-casa.net/v2/check");
        expect(String(envios[0].init?.body)).toBe("text=Ola+a+todos&language=auto");
        expect(envios[0].init?.redirect).toBe("error");
        expect(resultado).toEqual({
            ok: true,
            idioma: "es",
            errores: [
                {
                    inicio: 0,
                    longitud: 3,
                    fragmento: "Ola",
                    explicacion: "¿Quería decir «Hola»?",
                    resumen: "Ortografía",
                    sugerencias: ["Hola", "Ole"],
                    regla: "OLA_HOLA",
                    tipo: "misspelling",
                },
            ],
        });
    });

    it.each([
        [{}, 200, "respuesta-no-valida"],
        [{ matches: [{ offset: 50, length: 3 }] }, 200, "respuesta-no-valida"],
        [RESPUESTA, 500, "sin-respuesta"],
    ])("no finge que el texto está bien si el servidor falla (%#)", async (cuerpo, estado, motivo) => {
        const { pedir } = servidorFalso(cuerpo, estado);
        const resultado = await revisarTexto(TEXTO, { servidor: "localhost:8081", pedir });
        expect(resultado).toMatchObject({ ok: false, motivo });
    });
});

describe("aplicarSugerencia", () => {
    const error = { inicio: 0, longitud: 3, fragmento: "Ola" };

    it("sustituye solo el fragmento señalado", () => {
        expect(aplicarSugerencia(TEXTO, error, "Hola")).toBe("Hola a todos");
    });

    it("no cambia nada si el texto ya no coincide", () => {
        expect(aplicarSugerencia("Adiós a todos", error, "Hola")).toBe("Adiós a todos");
    });
});
