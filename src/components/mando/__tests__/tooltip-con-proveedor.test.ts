import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * (DIR1206B) /genesis no tiene un TooltipProvider global: un componente del Mando que use el Tooltip sin traer el
 * suyo tumba la página entera en cuanto se pinta (así se caía el canal de diseño, CTL1126D).
 * Sin red: solo se leen fuentes del repositorio.
 */
function fuentes(carpeta: string): string[] {
    const salida: string[] = [];
    for (const nombre of readdirSync(carpeta)) {
        if (nombre === "__tests__" || nombre === "node_modules") continue;
        const ruta = join(carpeta, nombre);
        if (statSync(ruta).isDirectory()) salida.push(...fuentes(ruta));
        else if (nombre.endsWith(".tsx")) salida.push(ruta);
    }
    return salida;
}

describe("Tooltip sin proveedor (DIR1206B)", () => {
    it("ningún componente del Mando usa el Tooltip sin traer su TooltipProvider", () => {
        const raiz = join(process.cwd(), "src/components/mando");
        const culpables = fuentes(raiz)
            .filter((ruta) => {
                const texto = readFileSync(ruta, "utf8");
                return texto.includes('from "@/components/ui/tooltip"') && !texto.includes("TooltipProvider");
            })
            .map((ruta) => ruta.slice(raiz.length + 1));
        expect(culpables).toEqual([]);
    });
});
