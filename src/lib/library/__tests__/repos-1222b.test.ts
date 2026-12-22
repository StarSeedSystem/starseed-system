// @vitest-environment node
/** REP1222A · Magnitude en la Librería: una ficha, sembrada, con sus releases del CLI. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { validarPatronTag } from "../actualizaciones";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";
import { allPackages } from "../packages";
import { IDS_SIEMBRA_1222B, TANDA_1222B_FICHAS } from "../repos-1222b";

const ID = "lib-magnitudedev-magnitude";

describe("Biblioteca · Magnitude", () => {
    it("está una sola vez, se siembra y llama.cpp no se duplica", () => {
        expect(IDS_SIEMBRA_1222B).toEqual([ID]);
        expect(RECOMMENDED_PACKAGE_IDS).toContain(ID);
        // La ficha «próximamente» de la tanda 1020c deja paso a esta.
        expect(allPackages().filter((p) => p.payload?.externalUrl === "https://github.com/magnitudedev/magnitude").map((p) => p.id)).toEqual([ID]);
        // llama.cpp ya tenía ficha en la tanda 1213 (carga perezosa): aquí no se repite.
        expect(TANDA_1222B_FICHAS.map((f) => f.repo)).not.toContain("ggml-org/llama.cpp");
        expect(readFileSync("config/repos-libreria-1213.json", "utf8")).toMatch(/"repo": "ggml-org\/llama\.cpp"/);
    });
    it("sigue solo las etiquetas del CLI y dice que no reparte entre máquinas", () => {
        const f = TANDA_1222B_FICHAS[0];
        const { patron } = validarPatronTag(f.patron_tag);
        expect(patron?.test("@magnitudedev/cli@0.3.48")).toBe(true);
        expect(patron?.test("@magnitudedev/sdk@1.0.0")).toBe(false);
        expect(f.nota).toMatch(/No reparte entre máquinas/);
        expect(readFileSync("src/app/api/library/actualizaciones/route.ts", "utf8")).toMatch(/\.\.\.FICHAS_REPOS_1222B,/);
    });
});
