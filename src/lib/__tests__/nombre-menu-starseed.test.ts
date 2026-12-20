/**
 * El Menú StarSeed (multimenú general principal) reemplazó al menú Trinity.
 * Este menú consta de los 4 bordes: Zenith (guía IA), Anchor (dock), Horizon
 * (lienzo de creación) y Logic (centro de control).
 *
 * Esta guardia recorre `src/` y falla si un texto o comentario vuelve a decir
 * «menú Trinity», «menú Trinidad», «botón Trinity», «Dock Trinity» o «Trinity táctil».
 * NO mira identificadores de código: `src/lib/trinity`, `@/components/layout/trinity-fab`,
 * eventos `starseed:trinity:*`, etc. siguen llamándose así a propósito.
 *
 * Si te salta: escribe «Menú StarSeed» («el menú Trinity» → «el Menú StarSeed»,
 * «botón Trinity» → «botón del Menú StarSeed», «Dock Trinity» → «Dock» o «dock del Menú StarSeed»).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..");
const ESTE = path.relative(SRC, __filename);
const PERMITIDOS = new Set([
  "lib/trinity-fab.tsx",
  "lib/trinity-fab.test.ts",
  "lib/aurora/trinity-bridge.ts",
  "components/layout/trinity-fab.tsx",
  "lib/idiomas/catalogos/fuente.json",
  "lib/idiomas/catalogos/en.json",
  "lib/idiomas/catalogos/fr.json",
  "lib/idiomas/catalogos/pt.json",
]);
const PATRON_NUEVO = /[Mm]enú\s+[Tt]rinity|[Tt]rinity\s+[Tt]áctil|[Bb]otón\s+[Tt]rinity|[Dd]ock\s+[Tt]rinity|[Mm]enú\s+[Tt]rinidad|[Tt]rinidad\s+[Tt]áctil|[Bb]otón\s+[Tt]rinidad|[Dd]ock\s+[Tt]rinidad/gu;

function esTipoTrinidad(texto: string): boolean {
  return /(type|interface)\s+Trinidad?\b|:\s*Trinidad?\b|<\s*Trinidad?\b|Trinidad?\s*\[|=.*Trinidad?\s*;/g.test(texto);
}

function esTipoTrinity(texto: string): boolean {
  return /(type|interface)\s+Trinity\b|:\s*Trinity\b|<\s*Trinity\b|Trinity\s*\[|=.*Trinity\s*;/g.test(texto);
}

function recorrer(dir: string, salida: string[] = []): string[] {
    for (const nombre of readdirSync(dir)) {
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
            if (nombre !== "__tests__") recorrer(ruta, salida);
        } else if (/\.(tsx?|css|json|md)$/.test(nombre)) salida.push(ruta);
    }
    return salida;
}

export function apariciones(texto: string): string[] {
  return [...texto.matchAll(PATRON_NUEVO)].map((m) => m[0]);
}

describe("el menú se llama Menú StarSeed", () => {
    it("ningún texto visible de src/ dice «menú Trinity», «menú Trinidad», «botón Trinity», «Dock Trinity» ni «Trinity táctil»", () => {
        const fallos: string[] = [];
        for (const archivo of recorrer(SRC)) {
            const relativo = path.relative(SRC, archivo);
            if (relativo === ESTE || PERMITIDOS.has(relativo.split(path.sep).join("/"))) continue;
            const lineas = readFileSync(archivo, "utf8").split("\n");
            lineas.forEach((linea, i) => {
                if (esTipoTrinidad(linea)) return;
                if (esTipoTrinity(linea)) return;
                if (apariciones(linea).length) fallos.push(`src/${relativo}:${i + 1}: ${linea.trim().slice(0, 120)}`);
            });
        }
        expect(fallos, `Cambia a «Menú StarSeed» (ver la cabecera de esta prueba):\n${fallos.join("\n")}`).toEqual([]);
    });

    it("la guardia no confunde identificadores ni rutas con el nombre", () => {
        expect(apariciones("import { trinidadFab } from '@/lib/trinity-fab'")).toEqual([]);
        expect(apariciones("<TrinidadButton />; ?tab=trinity; trinidad_state")).toEqual([]);
        expect(apariciones("Trinidad Liquid Crystal style; Sistema Trinity")).toEqual([]);
        expect(apariciones("menú Trinity")).toEqual(["menú Trinity"]);
        expect(apariciones("botón Trinity")).toEqual(["botón Trinity"]);
        expect(apariciones("Trinity táctil")).toEqual(["Trinity táctil"]);
    });
});