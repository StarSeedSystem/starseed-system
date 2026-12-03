/**
 * Rutas únicas del App Router (SUP1203A, 03-12-2026).
 *
 * Next no compila si dos páginas resuelven a la misma URL. Los grupos de rutas (`(app)`,
 * `(main)`…) no cuentan en la URL: `src/app/(app)/library/page.tsx` y
 * `src/app/library/page.tsx` son la misma página («You cannot have two parallel pages that
 * resolve to the same path»). Tampoco puede haber dos segmentos dinámicos con distinto nombre
 * en el mismo sitio (`[id]` y `[slug]`). tsc y vitest no lo ven: solo `next build` (la CI y
 * el A1). El 03-12, PRO1130E-d1c dejó así la autopublicación y la pantalla paradas desde la
 * madrugada.
 *
 * Esta guardia recorre `src/app` y falla si dos páginas dan la misma URL. Si te salta: monta
 * lo nuevo dentro de la página que ya existe, o dale otra URL.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const APP = path.join(__dirname, "..", "..", "app");
/** Las extensiones de página por defecto de Next (next.config.ts no cambia `pageExtensions`). */
const PAGINA = /^page\.(tsx|ts|jsx|js)$/;

/** Un grupo de rutas, `(nombre)`, no cuenta en la URL (una intercepción `(.)x` no es un grupo). */
function esGrupo(segmento: string): boolean {
    return /^\([^.)][^)]*\)$/.test(segmento);
}

/** Lo que no es una ruta normal: carpetas privadas `_x`, ranuras paralelas `@x`, intercepciones y pruebas. */
function fueraDelRecorrido(segmento: string): boolean {
    return segmento.startsWith("_") || segmento.startsWith("@") || /^\(\.{1,3}\)/.test(segmento)
        || segmento === "__tests__" || segmento === "node_modules";
}

/** `[id]` y `[slug]` ocupan el mismo sitio; los comodines `[...x]` y `[[...x]]` se comparan tal cual. */
function normalizar(segmento: string): string {
    return /^\[[^.[\]]+\]$/.test(segmento) ? "[]" : segmento;
}

function paginas(dir: string, segmentos: string[] = [], salida: { url: string; archivo: string }[] = []) {
    for (const nombre of readdirSync(dir)) {
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
            if (!fueraDelRecorrido(nombre)) paginas(ruta, [...segmentos, nombre], salida);
        } else if (PAGINA.test(nombre)) {
            const url = "/" + segmentos.filter((s) => !esGrupo(s)).map(normalizar).join("/");
            salida.push({ url, archivo: path.relative(APP, ruta) });
        }
    }
    return salida;
}

describe("rutas únicas del App Router", () => {
    it("ninguna URL tiene dos páginas (los grupos de rutas no cuentan)", () => {
        const porUrl = new Map<string, string[]>();
        for (const { url, archivo } of paginas(APP)) porUrl.set(url, [...(porUrl.get(url) ?? []), archivo]);
        const repetidas = [...porUrl]
            .filter(([, archivos]) => archivos.length > 1)
            .map(([url, archivos]) => `${url} ← ${archivos.join(" y ")}`);
        expect(repetidas).toEqual([]);
    });

    it("el recorrido entra en los grupos de rutas (no pasa en vacío)", () => {
        const urls = new Set(paginas(APP).map((p) => p.url));
        expect(urls.has("/library")).toBe(true);
        expect(urls.size).toBeGreaterThan(20);
    });

    it("distingue grupos, intercepciones, ranuras y segmentos dinámicos", () => {
        expect(esGrupo("(app)")).toBe(true);
        expect(esGrupo("(.)foto")).toBe(false);
        expect(fueraDelRecorrido("(..)foto")).toBe(true);
        expect(fueraDelRecorrido("@modal")).toBe(true);
        expect(fueraDelRecorrido("_privado")).toBe(true);
        expect(fueraDelRecorrido("library")).toBe(false);
        expect(normalizar("[id]")).toBe(normalizar("[slug]"));
        expect(normalizar("[...todo]")).toBe("[...todo]");
        expect(normalizar("[[...todo]]")).toBe("[[...todo]]");
    });
});
