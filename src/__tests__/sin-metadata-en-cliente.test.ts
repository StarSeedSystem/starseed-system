// (2026-12-22, SUP1222A) `next build` falla si un archivo de src/app con "use client" exporta `metadata`
// (o `generateMetadata`). El 22-12 /recordatorios lo hizo y la CI quedó en rojo seis veces (06:18–10:55);
// tsc y vitest no lo ven y en la Mac no se compila. Esta guardia lo ve sin compilar.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(__dirname, "..", "..");

function* walk(dir: string): Generator<string> {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const ruta = join(dir, e.name);
        if (e.isDirectory()) {
            if (!e.name.startsWith(".") && e.name !== "node_modules") yield* walk(ruta);
        } else if (/\.(tsx|ts|jsx|js)$/.test(e.name)) {
            yield ruta;
        }
    }
}

export function esClienteConMetadata(fuente: string): boolean {
    const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const primera = sinComentarios.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
    const cliente = /^["']use client["'];?$/.test(primera);
    return cliente && /export\s+(const|async\s+function|function)\s+(metadata|generateMetadata)\b/.test(sinComentarios);
}

describe("sin metadata en componentes de cliente (next build)", () => {
    it("detecta el caso", () => {
        expect(esClienteConMetadata('// x\n"use client";\nexport const metadata = { title: "a" };')).toBe(true);
        expect(esClienteConMetadata('export const metadata = { title: "a" };')).toBe(false);
        expect(esClienteConMetadata('"use client";\nexport default function P() { return null; }')).toBe(false);
    });

    it("ningún archivo de src/app con \"use client\" exporta metadata", () => {
        const malos: string[] = [];
        for (const archivo of walk(join(RAIZ, "src", "app"))) {
            if (esClienteConMetadata(readFileSync(archivo, "utf8"))) malos.push(relative(RAIZ, archivo));
        }
        expect(malos).toEqual([]);
    });
});
