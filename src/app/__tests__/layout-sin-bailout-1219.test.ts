import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * (SUP1219E, 2026-12-19) Lo que monta el layout raíz está por encima de TODAS las páginas. Si ahí alguien llama a
 * `useSearchParams()` sin su `<Suspense>`, `next build` muere al prerenderizar la primera página estática
 * («useSearchParams() should be wrapped in a suspense boundary at page "/404"»). Ni tsc ni las pruebas de cada tarea lo
 * ven: DCK1217B entró en main y solo se supo cuando falló el build. Regla: quien lo llama se envuelve en su archivo.
 */
const SRC = resolve(__dirname, "../..");
const LAYOUT = join(SRC, "app/layout.tsx");
const IMPORTA = /(?:^|\n)\s*(?:import|export)\s(?!type\s)[^;]*?from\s+["'](@\/[^"']+|\.{1,2}\/[^"']+)["']/g;

function archivo(especificador: string, desde: string): string | null {
  const base = especificador.startsWith("@/") ? join(SRC, especificador.slice(2)) : resolve(dirname(desde), especificador);
  for (const fin of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    if (existsSync(base + fin) && statSync(base + fin).isFile()) return base + fin;
  }
  return null;
}

/** Todo lo que el layout importa de forma estática, con quién lo trajo. */
function montadoPorElLayout(): Map<string, string | null> {
  const visto = new Map<string, string | null>([[LAYOUT, null]]);
  for (const actual of visto.keys()) {
    if (!/\.tsx?$/.test(actual)) continue;
    for (const [, especificador] of readFileSync(actual, "utf8").matchAll(IMPORTA)) {
      const destino = archivo(especificador, actual);
      if (destino && !visto.has(destino)) visto.set(destino, actual);
    }
  }
  return visto;
}

describe("lo que monta el layout raíz no impide prerenderizar", () => {
  const montado = montadoPorElLayout();

  it("sigue las importaciones de verdad", () => {
    const rutas = [...montado.keys()].map((f) => relative(SRC, f));
    expect(rutas).toContain("components/navegacion/registro-de-rutas.tsx");
    expect(rutas).toContain("components/layout/global-entity-creator.tsx");
  });

  it("quien llama a useSearchParams() lleva su Suspense en el mismo archivo", () => {
    const culpables = [...montado.keys()]
      .filter((f) => {
        const texto = readFileSync(f, "utf8");
        return /\buseSearchParams\s*\(/.test(texto) && !/<(?:React\.)?Suspense\b/.test(texto);
      })
      .map((f) => {
        const cadena: string[] = [];
        for (let x: string | null | undefined = f; x; x = montado.get(x)) cadena.push(relative(SRC, x));
        return cadena.join(" ← ");
      });
    expect(culpables).toEqual([]);
  });
});
