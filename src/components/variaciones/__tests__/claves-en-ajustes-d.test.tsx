import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..", "..", "..");

function read(file: string): string {
    return readFileSync(join(ROOT, file), "utf8");
}

describe("Claves de ajuste en paneles de Apariencia", () => {
    it("background-settings.tsx importa ConClave y claveDeAjuste y usa claveDeAjuste('fondo')", () => {
        const content = read("src/components/settings/appearance/background-settings.tsx");
        expect(content).toContain("import { ConClave } from \"@/components/variaciones/con-clave\"");
        expect(content).toContain("import { claveDeAjuste } from \"@/lib/variaciones/claves-ajustes\"");
        expect(content).toContain("claveDeAjuste(\"fondo\")");
    });

    it("widgets-design-settings.tsx importa ConClave y claveDeAjuste y usa claveDeAjuste('interfaz-widgets')", () => {
        const content = read("src/components/settings/appearance/widgets-design-settings.tsx");
        expect(content).toContain("import { ConClave } from \"@/components/variaciones/con-clave\"");
        expect(content).toContain("import { claveDeAjuste } from \"@/lib/variaciones/claves-ajustes\"");
        expect(content).toContain("claveDeAjuste(\"interfaz-widgets\")");
    });
});
