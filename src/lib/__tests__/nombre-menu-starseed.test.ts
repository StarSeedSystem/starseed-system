/**
 * La guardia del menú StarSeed: recorre `src/` y falla si un texto o comentario
 * vuelve a decir «menú Trinity», «menú Trinidad», «botón Trinity», «Dock Trinity» o
 * «Trinity tácil». NO mira identificadores de código: tipos, interfaces, routes
 * (`/trinity`, `?tab=trinity`) y la marca «Trinity Liquid Crystal» siguen siendo
 * necesarias a propósito (cambiarlos rompería configuraciones guardadas, migraciones
 * y el enjambre).
 *
 * Si te salta: cambia los textos visibles por su equivalente «Menú StarSeed»
 * («menú Trinity» → «Menú StarSeed», «botón Trinity» → «botón del Menú StarSeed»,
 * «Dock Trinity» → «Dock», «Trinity tácil» → «Menú StarSeed tácil»).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..");
const ESTE = path.relative(SRC, __filename);
const PERMITIDOS = new Set([
  "lib/settings-sync.ts",
  "lib/ui/fullscreen-modal.ts",
  "components/messages/rico/editor-mensaje-rico.tsx",
  "components/dashboard/apps/media/media-mini-dock.tsx",
  "app/(main)/qa-dock/page.tsx",
]);

function esTipoIdentificador(texto: string): boolean {
  return (
    texto.includes("os.trinity.") ||
    /(type|interface)\s+\w+|\b\w+\s*:\s*\w+|<\s*\w+\b|"\w+"\s*:/.test(texto)
  );
}

function recursar(dir: string, salida: string[] = []): string[] {
    for (const nombre of readdirSync(dir)) {
        if (nombre === "node_modules") continue;
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
            if (nombre !== "__tests__") recursar(ruta, salida);
        } else if (/\.(tsx?|css|json|md)$/.test(nombre)) salida.push(ruta);
    }
    return salida;
}

const NOMBRE_VIEJO = /menú\s+Trinity|menú\s+Trinidad|botón\s+Trinity|Dock\s+Trinity|Trinity\s+táctil/gi;

function apariciones(texto: string): string[] {
    return [...texto.matchAll(NOMBRE_VIEJO)].map((m) => m[0]);
}

describe("el menú se llama Menú StarSeed", () => {
    it("ningún texto de src/ dice «menú Trinity», «menú Trinidad», «botón Trinity», «Dock Trinity» o «Trinity tácil»", () => {
        const fallos: string[] = [];
        for (const archivo of recursar(SRC)) {
            const relativo = path.relative(SRC, archivo);
            if (relativo === ESTE || PERMITIDOS.has(relativo.split(path.sep).join("/"))) continue;
            const lineas = readFileSync(archivo, "utf8").split("\n");
            lineas.forEach((linea, i) => {
                if (esTipoIdentificador(linea)) return;
                if (apariciones(linea).length) fallos.push(`src/${relativo}:${i + 1}: ${linea.trim().slice(0, 120)}`);
            });
        }
        expect(fallos, `Cambia los textos visibles por «Menú StarSeed»:\n${fallos.join("\n")}`).toEqual([]);
    });

    it("la guardia no confunde identificadores ni rutas con el nombre del menú", () => {
        expect(apariciones("type TrinityLiquidCrystal = string")).toEqual([]);
        expect(apariciones("import { TrinityInterface } from '@/lib/layout/trinity-interface'")).toEqual([]);
        expect(apariciones("fetch('/api/trinity/estado');")).toEqual([]);
        expect(apariciones("?tab=trinity")).toEqual([]);
        expect(apariciones("«Trinity Liquid Crystal»")).toEqual([]);
        expect(apariciones("Sistema Trinity")).toEqual([]);
        expect(apariciones("Marca Trinity Liquid Crystal")).toEqual([]);
        expect(apariciones("«No tienes permiso en este Trinity.»")).toEqual([]);
        expect(apariciones("menú Trinity")).toEqual(["menú Trinity"]);
    });
});