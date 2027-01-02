import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// PRB0102: antes se exigía en el layout raíz y otra guardia lo exigía en AppGlobals; con los dos montados,
// abrir una herramienta «en ventana» creaba dos ventanas iguales.
describe("HostVentanasCreacion se monta una sola vez (CRE1218c, PRB0102)", () => {
  const leer = (r: string) => readFileSync(resolve(process.cwd(), r), "utf8");
  const layout = leer("src/app/layout.tsx");
  const globales = leer("src/app/(app)/app-globals.tsx");

  it("una sola vez entre el layout raíz y AppGlobals", () => {
    expect(`${layout}\n${globales}`.match(/<HostVentanasCreacion\b/g)).toHaveLength(1);
  });

  it("vive en AppGlobals y se carga a demanda", () => {
    expect(globales).toMatch(/HostVentanasCreacion = dynamic\(/);
    expect(layout).not.toContain("HostVentanasCreacion");
  });

  it("«Estilo completo» y «Mis temas» tienen sitio en Cuenta", () => {
    expect(leer("src/app/(app)/cuenta/page.tsx")).toContain("<SeccionTemas");
  });
});
