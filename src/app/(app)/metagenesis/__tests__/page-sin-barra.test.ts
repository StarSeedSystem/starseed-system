import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("/metagenesis", () => {
    it("ya no monta la barra de pasos de diseño en la cabecera (vive en el canal Audiovisual y diseño)", () => {
        const fuente = readFileSync(join(__dirname, "..", "page.tsx"), "utf8");
        expect(fuente).not.toContain("BarraHerramientasDisenoAbierto");
        const canal = readFileSync(join(__dirname, "../../../../components/mando/panel-chat-especializado.tsx"), "utf8");
        expect(canal).toContain("BarraHerramientasDisenoAbierto");
    });
});
