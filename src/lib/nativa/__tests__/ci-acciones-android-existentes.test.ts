import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// DIR1205I (05-12) · un agente «fijó» `android-actions/setup-android@v3.3.0`, una versión que no existe.
// El job de Android de la CI murió en 2 s en cada push de la tarde («Unable to resolve action») y el de
// native-build habría muerto igual al pedir una compilación. Sin red: solo se lee el texto de los flujos.
const FLUJOS = [".github/workflows/ci.yml", ".github/workflows/native-build.yml"];

/** Versiones que EXISTEN de android-actions/setup-android (etiquetas del repositorio, vistas el 05-12). */
const EXISTEN = new Set([
  "v3", "v3.0.0", "v3.1.0", "v3.2.0", "v3.2.1", "v3.2.2",
  "v4", "v4.0.0", "v4.0.1", "v4.0.2", "v4.0.3", "v4.0.4",
]);

describe("CI · la acción de Android apunta a una versión que existe", () => {
  for (const flujo of FLUJOS) {
    it(`${flujo} usa setup-android en una versión conocida`, () => {
      const texto = readFileSync(join(process.cwd(), flujo), "utf8");
      const usos = [...texto.matchAll(/^\s*uses:\s*android-actions\/setup-android@(\S+)/gm)].map((m) => m[1]);
      expect(usos.length).toBeGreaterThan(0);
      for (const version of usos) {
        expect(EXISTEN.has(version), `setup-android@${version} no está entre las versiones que existen`).toBe(true);
      }
    });
  }

  it("la versión inventada no vuelve en ningún `uses`", () => {
    for (const flujo of FLUJOS) {
      const texto = readFileSync(join(process.cwd(), flujo), "utf8");
      expect(texto).not.toMatch(/^\s*uses:\s*android-actions\/setup-android@v3\.3\.0/m);
    }
  });
});
