// Comprueba que las ventanas de creación están CONECTADAS: el host está montado
// en los globales de la app y el Centro de Creación emite el evento.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf8");

describe("ventanas de creación · conexión", () => {
  it("AppGlobals monta HostVentanasCreacion", () => {
    const src = leer("src/app/(app)/app-globals.tsx");
    expect(src).toContain("@/components/creacion/host-ventanas-creacion");
    expect(src).toContain("<HostVentanasCreacion />");
  });

  it("el Centro de Creación emite abrirHerramientaCreacion con ventana", () => {
    const src = leer("src/components/creation/creation-center.tsx");
    expect(src).toContain("abrirHerramientaCreacion");
    expect(src).toMatch(/dispatchEvent\(abrirHerramientaCreacion\(a\.id, \{ ventana: true \}\)\)/);
  });
});
