// DIR1121C: la cuarentena 20261209-212120 era basura (un comentario TODO) y se descarta entera.
// Una prueba por cada punto de la revisión. Solo mira archivos.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ruta = (...partes: string[]) => path.join(process.cwd(), ...partes);

describe("descarte de la cuarentena DIR1121C", () => {
  it("el TODO del parche no entra en src/", () => {
    const codigo = readFileSync(ruta("src/lib/blender3d/accion-render.ts"), "utf8");
    expect(codigo).not.toContain("DIR1121C");
  });

  it("el archivo ajeno sigue en su sitio", () => {
    expect(existsSync(ruta("render_assets_scene.blend.tar.gz"))).toBe(true);
  });

  it("no quedan rutas con etiquetas sueltas", () => {
    expect(readdirSync(process.cwd()).filter((n) => n.startsWith("<"))).toEqual([]);
  });

  it("no quedan temporales de la cuarentena", () => {
    expect(existsSync(ruta("MANIFIESTO.json"))).toBe(false);
    expect(existsSync(ruta(".starseed/cuarentena/20261209-212120"))).toBe(false);
  });
});
